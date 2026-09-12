import type {CharacterRecord,CharacterSpellDocument} from '../shared/character-document.js';
import {CharacterRuntimeError} from '../shared/character-runtime.js';
import type {ReincarnationReview,ReincarnationSources} from '../shared/reincarnation-action.js';
import {castingSources} from '../shared/spell-source.js';
import type {ComputedCharacter,RuleDataProvider} from '../src/engine/types.js';

/** A shared class spell survives, but its old ancestry grant is not a casting source. */
export async function reviewReincarnationSpells(character:CharacterRecord,provider:RuleDataProvider,removedFeats:Set<string>,nonracialGrants:ComputedCharacter['grantedSpells'],review?:ReincarnationReview){
 const sharedSpells:ReincarnationSources['sharedSpells']=[];
 const migrated=new Map<string,CharacterSpellDocument>();
 const rows=character.spells.filter(spell=>spell.casting_origin==='class'&&(['race','subrace','race_trait'].includes(spell.grant_owner_type??'')||(spell.grant_owner_type==='feat'&&removedFeats.has(spell.grant_owner_id??''))));
 if(!rows.length){
  if(review?.sharedSpells?.length)throw new CharacterRuntimeError('Only unresolved shared spells can receive a source review');
  return {sharedSpells,migrated,ready:true};
 }
 const classes=character.classes.length?character.classes:[{class_id:character.class_id??'',subclass_id:character.subclass_id,level:character.level}];
 const classOwners=new Map<string,string>();
 for(const cls of classes){
  const features=[...await provider.getClassFeatures(cls.class_id,cls.level),...cls.subclass_id?await provider.getSubclassFeatures(cls.subclass_id,cls.level):[]];
  for(const feature of features)classOwners.set(feature.id,cls.class_id);
 }
 for(const spell of rows){
  const data=await provider.getSpell(spell.spell_id);
  const listed=await provider.getSpellClasses?.(spell.spell_id)??spell.listed_classes??[];
  const grants=nonracialGrants.filter(grant=>grant.id===spell.spell_id).map(grant=>({...grant,source:grant.spellcastingSource??classOwners.get(grant.grantOwnerId)??null}));
  const cleared={...spell,level:data.level,spellcasting_source:null,grant_owner_type:null,grant_owner_id:null};
  const classIds=[...new Set([...castingSources(character,cleared,listed),...(spell.spellcasting_source?[spell.spellcasting_source]:[]),...grants.flatMap(grant=>grant.source?[grant.source]:[])])].filter(id=>classes.some(cls=>cls.class_id===id)).sort();
  sharedSpells.push({spellId:spell.spell_id,classIds,level:data.level});
  const choice=review?.sharedSpells?.find(row=>row.spellId===spell.spell_id);
  if(!choice)continue;
  if(choice.classId===null?classIds.length>0||choice.prepared:!classIds.includes(choice.classId))throw new CharacterRuntimeError('Choose an available nonracial class source for each shared spell');
  const grant=grants.find(grant=>grant.source===choice.classId&&grant.prepared)??grants.find(grant=>grant.source===choice.classId);
  migrated.set(spell.spell_id,{spell_id:spell.spell_id,casting_origin:'class',spellcasting_source:choice.classId,grant_owner_type:grant?.grantOwnerType??null,grant_owner_id:grant?.grantOwnerId??null,is_prepared:choice.prepared||grant?.prepared?1:0,is_always_prepared:grant?.prepared?1:0});
 }
 const choices=review?.sharedSpells??[];
 if(new Set(choices.map(row=>row.spellId)).size!==choices.length||choices.some(row=>!sharedSpells.some(spell=>spell.spellId===row.spellId)))throw new CharacterRuntimeError('Only unresolved shared spells can receive a source review');
 return {sharedSpells,migrated,ready:sharedSpells.every(spell=>migrated.has(spell.spellId))};
}
