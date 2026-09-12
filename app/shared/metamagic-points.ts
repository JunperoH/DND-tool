import type {CharacterRecord} from './character-document.js';
import {applyCharacterRuntimeAction,CharacterRuntimeError,type CharacterRuntimeState} from './character-runtime.js';
export const ADEPT_POINTS='rule:feat:metamagic-adept';
export const CLASS_POINTS='rule:sorcerer:font-of-magic';
/** ASI feat grants must belong to an attained class level, not a same-named custom feature. */
export function hasAsiMetamagicAdept(c:CharacterRecord){
 return c.levelChoices.some(choice=>{
  const cls=c.classes.find(row=>row.class_id===choice.class_id);
  const levels=choice.class_id==='fighter'?[4,6,8,12,14,16,19]:choice.class_id==='rogue'?[4,8,10,12,16,19]:[4,8,12,16,19];
  return choice.choice_type==='feat'&&choice.feat_id==='metamagic-adept'&&!!cls&&cls.level>=choice.level&&levels.includes(choice.level);
 });
}
/** Spellcasting or Pact Magic, rather than merely a racial spell or a named custom feature. */
export function adeptSpellcastingPrerequisite(c:CharacterRecord){
 return c.classes.some(cls=>{
  if(['bard','cleric','druid','sorcerer','wizard','warlock','artificer'].includes(cls.class_id))return cls.level>=1;
  if(['paladin','ranger'].includes(cls.class_id))return cls.level>=2;
  return cls.level>=3&&((cls.class_id==='fighter'&&cls.subclass_id==='eldritch-knight')||(cls.class_id==='rogue'&&cls.subclass_id==='arcane-trickster'));
 });
}
export function hasRacialMetamagicAdept(c:CharacterRecord){
 // Racial feats are acquired at character level one. Later multiclassing or
 // subclass Spellcasting cannot retroactively satisfy their prerequisite.
 const startingClass=c.classes.find(cls=>cls.class_id===c.class_id);
 if(!startingClass||!adeptSpellcastingPrerequisite({...c,classes:[{...startingClass,level:1}]}))return false;
 const source=c.race_id==='human'&&c.subrace_id==='variant-human'?{id:'choice--subrace--variant-human--0--3',type:'subrace',owner:'variant-human'}:c.race_id==='tcoe2020-custom-lineage'?{id:'choice--race--tcoe2020-custom-lineage--0--2',type:'race',owner:'tcoe2020-custom-lineage'}:null;
 if(!source)return false;
 const selected=c.ruleChoices.filter(row=>row.choice_id===source.id);
 return selected.length===1&&selected[0].owner_type===source.type&&selected[0].owner_id===source.owner&&selected[0].option_type==='feat'&&selected[0].option_id==='metamagic-adept'&&selected[0].level===0&&!selected[0].class_id;
}
export const hasMetamagicAdept=(c:CharacterRecord)=>adeptSpellcastingPrerequisite(c)&&(hasAsiMetamagicAdept(c)||hasRacialMetamagicAdept(c));
export function metamagicPointPools(c:Pick<CharacterRecord,'feature_resources_json'>){
 const resources=JSON.parse(c.feature_resources_json||'{}') as CharacterRuntimeState['featureResources'];
 const left=(id:string)=>resources[id]?.inactive?0:Math.max(0,(resources[id]?.max??0)-(resources[id]?.used??0));
 return {class:left(CLASS_POINTS),adept:left(ADEPT_POINTS)};
}
export function availableMetamagicPoints(c:Pick<CharacterRecord,'feature_resources_json'>){const pools=metamagicPointPools(c);return pools.class+pools.adept;}
/** Spend restricted points first; unrestricted points remain usable for class features. */
export function spendMetamagicPoints(current:CharacterRuntimeState,amount:number){
 if(!Number.isInteger(amount)||amount<0)throw new CharacterRuntimeError('Invalid Metamagic cost');
 const pool=current.featureResources[ADEPT_POINTS];
 const adept=Math.min(amount,pool&&!pool.inactive?Math.max(0,pool.max-pool.used):0);
 let runtime=current;
 if(adept)runtime=applyCharacterRuntimeAction(runtime,{type:'useFeatureResource',resourceId:ADEPT_POINTS,amount:adept});
 if(amount>adept)runtime=applyCharacterRuntimeAction(runtime,{type:'useFeatureResource',resourceId:CLASS_POINTS,amount:amount-adept});
 return runtime;
}

export const ADEPT_CHOICE='choice--feat--metamagic-adept--0--1';
export const ADEPT_OPTIONS=[...['careful','distant','empowered','extended','heightened','quickened','subtle','twinned'].map(name=>`metamagic-${name}-spell`),...['seeking','transmuted'].map(name=>`tcoe2020--sorcerer-metamagic-${name}-spell`)];
export function knowsAdeptMetamagic(c:CharacterRecord,feature:string){
 if(!hasMetamagicAdept(c)||!ADEPT_OPTIONS.includes(feature))return false;
 const selected=c.ruleChoices.filter(row=>row.choice_id===ADEPT_CHOICE);
 if(selected.length!==2||new Set(selected.map(row=>row.option_id)).size!==2)return false;
 if(selected.some(row=>row.owner_type!=='feat'||row.owner_id!=='metamagic-adept'||row.option_type!=='class_feature'||!ADEPT_OPTIONS.includes(row.option_id)||!(row.level===0&&!row.class_id?hasRacialMetamagicAdept(c):hasAsiMetamagicAdept({...c,levelChoices:c.levelChoices.filter(grant=>grant.class_id===row.class_id&&grant.level===row.level)}))))return false;
 return selected.some(row=>row.option_id===feature);
}
