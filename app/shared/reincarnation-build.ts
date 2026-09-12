import {CharacterRuntimeError} from './character-runtime.js';
import {restoreReincarnationAbilities} from './reincarnation-abilities.js';
import {checkFeatPrerequisites,hasClassSpellcastingCapability,normalizedArmorProficiencies} from '../src/lib/feat-prerequisites.js';
import type {ReincarnationBody} from './reincarnation-state.js';
import {buildCharacter} from '../src/engine/character-builder.js';
import {collectRuleSources} from '../src/engine/rule-sources.js';
import {relationCondition,type SelectedRuleOptionData} from '../src/engine/rule-interpreter.js';
import {ABILITY_KEYS,parseJson,type CharacterInput,type RuleDataProvider,type RuleChoiceData,type AbilityBonus,type AbilityScores} from '../src/engine/types.js';

const racial=(type:string|undefined)=>['race','subrace','race_trait'].includes(type??'');
function fail(message:string):never{throw new CharacterRuntimeError(message);}
/** Explicit source selections, before race/background grants were merged into the sheet. */
export interface ReincarnationBuildBasis{
 input:CharacterInput;
 legacyBaseScores?:AbilityScores;
 retained:{skills:string[];tools:string[];languages:string[];spells:NonNullable<CharacterInput['spells']>};
}
export function nonracialReincarnationChoices(input:CharacterInput){
 const choices=input.ruleChoices??[],racialFeats=new Set(choices.filter(option=>racial(option.ownerType)&&option.optionType==='feat').map(option=>option.optionId));
 const retainedFeats=new Set([...input.levelChoices.flatMap(choice=>choice.type==='feat'&&choice.featId?[choice.featId]:[]),...choices.filter(option=>!racial(option.ownerType)&&option.optionType==='feat').map(option=>option.optionId)]);
 const removedFeats=new Set([...racialFeats].filter(id=>!retainedFeats.has(id)));
 return {removedFeats,ruleChoices:choices.filter(option=>!racial(option.ownerType)&&!(option.ownerType==='feat'&&removedFeats.has(option.ownerId??''))),selectedFeatIds:(input.selectedFeatIds??[]).filter(id=>!removedFeats.has(id))};
}
export async function reincarnationRaceChoices(body:ReincarnationBody,provider:RuleDataProvider){
 const race=await provider.getRace(body.raceId),subrace=body.subraceId?await provider.getSubrace(body.subraceId):null;
 if(subrace&&subrace.race_id!==race.id)fail('The Reincarnate subrace does not belong to the selected race');
 const raceTraits=parseJson<string[]>(race.traits_json,[]),subraces=parseJson<string[]>(race.subraces_json,[]);
 if(!subrace&&race.id!=='human'&&subraces.length>0&&(raceTraits.some(id=>/(?:^|-)subrace$/i.test(id))||(!raceTraits.length&&subraces.length>1)))fail('Choose the required subrace for the new body');
 const traits=await Promise.all([...new Set([...raceTraits,...parseJson<string[]>(subrace?.traits_json,[])])].map(id=>provider.getRaceTrait(id)));
 const groups=[...new Map([...(race.choices??[]),...(subrace?.choices??[]),...traits.flatMap(trait=>trait.choices??[])].filter(group=>!['Sub Race','Race Variant'].includes(group.choice_type)).map(group=>[group.id,group])).values()];
 for(const group of groups)group.options=group.options?.length?group.options:await provider.resolveRuleChoiceOptions?.(group.id)??[];
 return {race,subrace,groups};
}
/** Compute the full new ancestry with the ordinary engine; never write a character or restore resources here. */
export async function deriveReincarnationBuild(basis:ReincarnationBuildBasis,body:ReincarnationBody,choices:SelectedRuleOptionData[],provider:RuleDataProvider){
 const restored=await restoreReincarnationAbilities(basis.input,provider,basis.legacyBaseScores),input=restored.input,{race,subrace,groups}=await reincarnationRaceChoices(body,provider);
 const {removedFeats,ruleChoices:retainedChoices,selectedFeatIds}=nonracialReincarnationChoices(input);
 const selected=structuredClone(choices),allGroups=new Map<string,RuleChoiceData>(groups.map(group=>[group.id,group]));
 // A racial feat may itself require choices. Only feat options from a real racial group open those groups.
 for(const choice of selected){
  const parent=allGroups.get(choice.choiceId);
  if(choice.optionType==='feat'&&parent?.options?.some(option=>option.option_type==='feat'&&option.option_id===choice.optionId)){
   const feat=await provider.getFeat(choice.optionId);
   for(const group of feat.choices??[]){group.options=group.options?.length?group.options:await provider.resolveRuleChoiceOptions?.(group.id)??[];allGroups.set(group.id,group);}
  }
 }
 for(const choice of selected){
  const group=allGroups.get(choice.choiceId);
  const option=group?.options?.find(option=>option.option_type===choice.optionType&&option.option_id===choice.optionId);
  if(!group||group.owner_type!==choice.ownerType||group.owner_id!==choice.ownerId||!option)fail('Choose an available option owned by the new race or its selected feat');
  choice.metadataJson=option.metadata_json;choice.level=group.level;delete choice.classId;
 }
 const racialBonuses:AbilityBonus[]=[...(subrace?.id==='variant-human'?[]:parseJson<AbilityBonus[]>(race.ability_bonuses_json,[])),...parseJson<AbilityBonus[]>(subrace?.ability_bonuses_json,[])];
 for(const choice of selected.filter(choice=>racial(choice.ownerType)&&choice.optionType==='ability_score')){
  const ability=ABILITY_KEYS.find(key=>key===choice.optionId);if(!ability)fail('Choose a valid racial ability');racialBonuses.push({ability,bonus:1});
 }
 const selectIds=(type:string)=>selected.filter(choice=>choice.optionType===type).map(choice=>choice.optionId);
 const next:CharacterInput={...input,raceId:body.raceId,subraceId:body.subraceId??undefined,racialAbilityBonuses:racialBonuses,
  selectedFeatIds:[...selectedFeatIds,...selectIds('feat')],ruleChoices:[...retainedChoices,...selected],
  skillProficiencies:[...new Set([...basis.retained.skills,...selectIds('skill')])],toolProficiencies:[...new Set([...basis.retained.tools,...selectIds('tool')])],languages:[...new Set([...basis.retained.languages,...selectIds('language')])],spells:structuredClone(basis.retained.spells)};
 const computed=await buildCharacter(next,provider),sources=await collectRuleSources(next,provider),active=new Set(sources.activeIds);
 const featIssues:Array<{featId:string;name:string;nameEn:string;prerequisite:string;prerequisiteEn:string}>=[];
 for(const featId of new Set(selectIds('feat'))){
  const feat=await provider.getFeat(featId);
  // A newly chosen feat cannot qualify itself with its own ability, armor or spell grant.
  const beforeFeat=await buildCharacter({...next,selectedFeatIds:next.selectedFeatIds?.filter(id=>id!==featId),ruleChoices:next.ruleChoices?.filter(choice=>!(choice.ownerType==='feat'&&choice.ownerId===featId)&&!(choice.optionType==='feat'&&choice.optionId===featId))},provider);
  const classes=new Map(await Promise.all(next.classes.map(async entry=>[entry.classId,await provider.getClass(entry.classId)] as const)));
  const spellcasting=hasClassSpellcastingCapability(next.classes,classes);
  const qualified=checkFeatPrerequisites(feat,{abilityScores:beforeFeat.abilityScores,armorProficiencies:normalizedArmorProficiencies(beforeFeat.armorProfs),canCastSpell:spellcasting||beforeFeat.grantedSpells.length>0,hasSpellcastingFeature:spellcasting,raceIds:[next.raceId,next.subraceId??'']});
  if(!qualified.met||(!feat.prerequisite_en&&!!feat.prerequisite_zh))featIssues.push({featId,name:feat.name_zh||feat.name_en,nameEn:feat.name_en,prerequisite:feat.prerequisite_zh||feat.prerequisite_en||'需要完整的先决条件规则',prerequisiteEn:feat.prerequisite_en||'Complete prerequisite rules are required'});
 }
 for(const grant of computed.ruleInterpretation.grants)if(grant.status==='applied'){active.add(grant.relation.granted_id);if(grant.canonicalId)active.add(grant.canonicalId);}
 for(const choice of next.ruleChoices??[])active.add(choice.optionId);
 const missing:RuleChoiceData[]=[],availableGroups:RuleChoiceData[]=[];
 for(const group of allGroups.values()){
  const chosen=selected.filter(choice=>choice.choiceId===group.id),condition=relationCondition(group.condition_json,active,computed.ruleInterpretation.stats);
  if(condition.met===null)fail(`The new race choice condition needs resolution: ${group.id}`);
  if(!condition.met){if(chosen.length)fail('An inactive racial choice cannot be selected');continue;}
  availableGroups.push(group);
  const unique=new Set(chosen.map(choice=>`${choice.optionType}:${choice.optionId}`));
  if(unique.size!==chosen.length||chosen.length>group.choose_count)fail('Select each racial option once within its allowed count');
  const optional=parseJson<{optional?:boolean|string}>(group.condition_json,{}).optional;
  if(chosen.length!==group.choose_count&&!(chosen.length===0&&(optional===true||optional==='true')))missing.push(group);
 }
 return {input:next,computed,missing,groups:availableGroups,featIssues,removedFeatIds:[...removedFeats],abilityRestoration:restored.evidence};
}
