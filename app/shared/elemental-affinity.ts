import type {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import type {SpellRollSession,SpellDamageRoll} from './spell-roll-state.js';
import {spellDamagePartTotal} from './spell-damage-stages.js';
import {affinityChoiceSchema,affinitySourceSchema} from './elemental-affinity-state.js';
import {selectedDragonAncestor} from './dragon-ancestor.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {combatAbilityModifier} from './combat-character.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {cannotAct} from './conditions.js';
export function elementalAffinitySource(c:CharacterRecord){
 const ancestor=selectedDragonAncestor(c);
 return ancestor&&ownsSorcererOriginFeature(c,'draconic',6,'elemental-affinity')?affinitySourceSchema.parse({ancestorId:ancestor.id,type:ancestor.type,bonus:combatAbilityModifier(c,'cha')}):undefined;
}
export function applyElementalAffinity(c:CharacterRecord,runtime:CharacterRuntimeState,combat:CombatState,session:SpellRollSession,damage:SpellDamageRoll,index:number,input:z.input<typeof affinityChoiceSchema>|undefined){
 if(!input)return runtime;
 const choice=affinityChoiceSchema.parse(input),source=session.affinitySource,current=elementalAffinitySource(c);
 if(!source||!current||source.ancestorId!==current.ancestorId||session.affinityUsed||cannotAct(c,combat)||runtime.currentHp<=0)
  throw new CharacterRuntimeError('Elemental Affinity requires this cast’s eligible Draconic Bloodline source and one unused damage roll');
 const part=damage.parts.find(p=>p.id===choice.partId);
 if(!part||part.type!==source.type||!(/^(spell-base(?::\d+)?|manual:\d+|preset:.+)$/.test(part.id)))
  throw new CharacterRuntimeError('Choose this spell’s own damage of your ancestor type, excluding other features and riders');
 if(choice.resistance)runtime=applyCharacterRuntimeAction(runtime,{type:'useFeatureResource',resourceId:'rule:sorcerer:font-of-magic',amount:1});
 part.bonus+=source.bonus;
 part.name=((part.name??session.cast.name)+` · 元素亲和 ${source.bonus>=0?'+':''}${source.bonus}`).slice(0,120);
 part.nameEn=((part.nameEn??session.cast.nameEn)+` · Elemental Affinity ${source.bonus>=0?'+':''}${source.bonus}`).slice(0,120);
 part.total=spellDamagePartTotal(part,damage.multiplier);
 damage.total=damage.parts.reduce((sum,p)=>sum+p.total,0);
 session.affinityUsed={...source,index,damageId:damage.id,partId:part.id,resistance:choice.resistance};
 if(choice.resistance)combat.classState.sorcerer.affinityResistance={castId:session.cast.id,type:source.type,remainingSeconds:3600};
 return runtime;
}
export function advanceAffinityTime(combat:CombatState,seconds:number){const r=combat.classState.sorcerer.affinityResistance;if(r){r.remainingSeconds=Math.max(0,r.remainingSeconds-seconds);if(!r.remainingSeconds)combat.classState.sorcerer.affinityResistance=undefined;}}
export function preserveAffinityEvidence(before:CombatState,edited:CombatState){
 edited.classState.sorcerer.affinityResistance=structuredClone(before.classState.sorcerer.affinityResistance);
 const ids=new Set(before.classState.spellRolls.filter(s=>s.affinitySource||s.affinityUsed).map(s=>s.cast.id));
 edited.classState.spellRolls=[...edited.classState.spellRolls.filter(s=>!ids.has(s.cast.id)),...structuredClone(before.classState.spellRolls.filter(s=>ids.has(s.cast.id)))];
 for(const s of edited.classState.spellRolls)if(!ids.has(s.cast.id)){s.affinitySource=undefined;s.affinityUsed=undefined;}
}
