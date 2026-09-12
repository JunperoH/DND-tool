import {z} from 'zod';
import {reincarnationSourceReview} from '../shared/reincarnation-action.js';
export {reincarnationSourceReview} from '../shared/reincarnation-action.js';
import type {CharacterRecord} from '../shared/character-document.js';
import {CharacterRuntimeError} from '../shared/character-runtime.js';
import {readCombatState} from '../shared/combat.js';
import {activeEnemies} from '../shared/ranger-enemies.js';
import {nonracialReincarnationChoices,type ReincarnationBuildBasis} from '../shared/reincarnation-build.js';
import {buildCharacter} from '../src/engine/character-builder.js';
import {liveCharacterInput} from './character-derivation.js';
import {parseJson,type RuleDataProvider} from '../src/engine/types.js';
import {reviewReincarnationSpells} from './reincarnation-spells.js';

const ids=z.array(z.string().min(1).max(160)).max(200);
const scores=z.object({str:z.number().int().positive(),dex:z.number().int().positive(),con:z.number().int().positive(),int:z.number().int().positive(),wis:z.number().int().positive(),cha:z.number().int().positive()});
const savedSource=z.object({raceId:z.string(),subraceId:z.string().optional(),classes:z.array(z.object({classId:z.string(),subclassId:z.string().optional(),level:z.number()})),skillProficiencies:ids.optional(),baseAbilityScores:scores.optional(),abilityScoresAreFinal:z.boolean().optional(),racialBonusMode:z.string().optional(),customRacialBonuses:z.array(z.object({ability:z.enum(['str','dex','con','int','wis','cha']),bonus:z.number().int().positive()})).optional()});
type SelectionSets={skills:string[];tools:string[];languages:string[];spells:string[]};
const unique=(values:Iterable<string>)=>[...new Set(values)].sort();

/** Strip only ancestry sources while using the same class/background engine. */
function withoutAncestry(provider:RuleDataProvider):RuleDataProvider{
 return new Proxy(provider,{get(target,key){
  if(key==='getRace')return async(id:string)=>({...await target.getRace(id),id:'reincarnation-neutral-race',ability_bonuses_json:'[]',languages_json:'[]',traits_json:'[]',subraces_json:'[]',choices:[],grants:[],effects:[]});
  if(key==='getSubrace')return async(id:string)=>({...await target.getSubrace(id),id:'reincarnation-neutral-subrace',ability_bonuses_json:'[]',traits_json:'[]',choices:[],grants:[],effects:[]});
  const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
 }});
}
/** Prepare a reviewable basis from a real stored record without persisting any changes. */
export async function prepareReincarnationBasis(character:CharacterRecord,provider:RuleDataProvider,rawReview?:z.input<typeof reincarnationSourceReview>){
 const review=rawReview?reincarnationSourceReview.parse(rawReview):undefined,input=liveCharacterInput(character),nonracial=nonracialReincarnationChoices(input);
 const stored=savedSource.safeParse(parseJson<unknown>(character.input_json,null));
 const signature=(classes:Array<{classId:string;subclassId?:string;level:number}>)=>JSON.stringify(classes.map(cls=>[cls.classId,cls.subclassId||null,cls.level]));
 const saved=stored.success&&stored.data.raceId===input.raceId&&(stored.data.subraceId||null)===(input.subraceId||null)&&signature(stored.data.classes)===signature(input.classes)?stored.data:null;
 // Empty legacy customization arrays mean that no allocation was saved, not a zero racial bonus.
 if(saved?.racialBonusMode==='tasha'&&saved.customRacialBonuses?.length)input.racialAbilityBonuses=saved.customRacialBonuses;
 const current:SelectionSets={skills:unique(parseJson<string[]>(character.skill_prof_json,[])),tools:unique(parseJson<string[]>(character.tool_prof_json,[])),languages:unique(parseJson<string[]>(character.language_json,[])),spells:unique(character.spells.map(spell=>spell.spell_id))};
 const selected=(type:string)=>nonracial.ruleChoices.filter(choice=>choice.optionType===type).map(choice=>choice.optionId);
 const declaredSkills=(saved?.skillProficiencies??[]).filter(id=>current.skills.includes(id));
 const classLanguages=activeEnemies(character,readCombatState(character.combat_state_json)).flatMap(row=>row.speaks&&row.language?[row.language]:[]);
 const neutral=await buildCharacter({...input,ruleChoices:nonracial.ruleChoices,selectedFeatIds:nonracial.selectedFeatIds,skillProficiencies:unique([...declaredSkills,...selected('skill')]),toolProficiencies:selected('tool'),languages:unique([...selected('language'),...classLanguages]),spells:[]},withoutAncestry(provider));
 const known:SelectionSets={skills:unique(neutral.skillProfs),tools:unique(neutral.toolProfs),languages:unique(neutral.languages),spells:[]},removedSpells:string[]=[];
 const classIds=new Set(input.classes.map(cls=>cls.classId));
 for(const spell of character.spells){
  const racial=['race','subrace','race_trait'].includes(spell.grant_owner_type??'')||(spell.grant_owner_type==='feat'&&nonracial.removedFeats.has(spell.grant_owner_id??''));
  if(spell.casting_origin==='class'||(!racial&&((spell.spellcasting_source&&classIds.has(spell.spellcasting_source))||(spell.casting_origin==='feature'&&spell.grant_owner_type))))known.spells.push(spell.spell_id);
  else if(racial)removedSpells.push(spell.spell_id);
 }
 known.spells=unique(known.spells);
 const uncertain:SelectionSets={skills:current.skills.filter(id=>!known.skills.includes(id)),tools:current.tools.filter(id=>!known.tools.includes(id)),languages:current.languages.filter(id=>!known.languages.includes(id)),spells:current.spells.filter(id=>!known.spells.includes(id)&&!removedSpells.includes(id))};
 if(review)for(const key of ['skills','tools','languages','spells'] as const){if(new Set(review[key]).size!==review[key].length||review[key].some(id=>!uncertain[key].includes(id)))throw new CharacterRuntimeError(`Only unresolved stored ${key} can be confirmed as additional nonracial sources`);}
 const spellReview=await reviewReincarnationSpells(character,provider,nonracial.removedFeats,neutral.grantedSpells,review);
 const ready=(!!review||Object.values(uncertain).every(values=>values.length===0))&&spellReview.ready;
 const retained={skills:unique([...known.skills,...review?.skills??[]]),tools:unique([...known.tools,...review?.tools??[]]),languages:unique([...known.languages,...review?.languages??[]]),spells:character.spells.filter(spell=>known.spells.includes(spell.spell_id)||review?.spells.includes(spell.spell_id)).map(spell=>{const migrated=spellReview.migrated.get(spell.spell_id)??spell;return {spellId:spell.spell_id,isPrepared:!!migrated.is_prepared,isAlwaysPrepared:!!migrated.is_always_prepared};})};
 const basis:ReincarnationBuildBasis={input,retained,legacyBaseScores:review?.legacyBaseScores??(saved?.abilityScoresAreFinal===false?saved.baseAbilityScores:undefined)};
 return {revision:character.revision,ready,known,uncertain,removedSpells:unique(removedSpells),sharedSpells:spellReview.sharedSpells,migratedSpells:spellReview.migrated,basis,review:review??null};
}
