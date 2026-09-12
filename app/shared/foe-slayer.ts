import {spellAttackD20} from './spell-roll-state.js';
import { replaceGlimmerAttack } from './infiltrator-glimmer.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState,RollRecord } from './combat.js';
import type { MarkAttackSnapshot } from './mark-attack-state.js';
import { hasCombatFeature,combatAbilityModifier } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { activeEnemies,matchFavoredEnemy } from './ranger-enemies.js';
import { ownsFavoredFoe } from './favored-foe.js';
import { FAVORED_FOE } from './ranger-feature-choice.js';
import { FOE_SLAYER,foeSlayerChoiceSchema,type FoeSlayerChoice,type FoeSlayerEvidence,type FoeSlayerSpellSource } from './foe-slayer-state.js';
export const ownsFoeSlayer=(c:CharacterRecord)=>hasCombatFeature(c,'ranger',20,FOE_SLAYER);
const fail=(message:string):never=>{throw new CharacterRuntimeError(message);};
export function planFoeSlayer(c:CharacterRecord,combat:CombatState,input:FoeSlayerChoice|undefined,attack:MarkAttackSnapshot,kind:'attack'|'damage',newMark=false):FoeSlayerEvidence|undefined{
 if(!input)return undefined;const choice=foeSlayerChoiceSchema.parse(input);
 if(!ownsFoeSlayer(c)||cannotAct(c,combat))return fail('Foe Slayer requires the real ranger level 20 feature and a conscious character');
 if(!combat.classState.ownTurn||!attack.foe?.ownTurn||attack.foe.turn!==combat.classState.turn)return fail('Use Foe Slayer on an attack made during this own turn');
 if(combat.classState.usedThisTurn.includes(FOE_SLAYER))return fail('Foe Slayer attack and damage share one use on your turn');
 if(!attack.creature||!attack.target)return fail('Foe Slayer requires the actual creature target of this attack');
 const result:FoeSlayerEvidence={turn:combat.classState.turn,kind,bonus:combatAbilityModifier(c,'wis'),target:attack.target,timing:'before'};
 if(choice.source==='enemy'){
  if(choice.enemy.target!==attack.target)return fail('Keep the actual attack target for Foe Slayer');
  const enemy=matchFavoredEnemy(c,combat,choice.enemy);if(!enemy)return fail('The target does not match a current Favored Enemy choice');result.enemy=enemy;
 }else{
  const mark=combat.classState.favoredFoe;
  if(newMark&&kind==='damage'&&ownsFavoredFoe(c)){/* The same transaction assigns the new mark identity after damage validation. */}
  else if(ownsFavoredFoe(c)&&mark?.state==='active'&&mark.target===attack.target&&mark.remainingSeconds>0&&combat.concentration===FAVORED_FOE&&combat.concentrationCastId===mark.id&&attack.foe.markId===mark.id){result.markId=mark.id;}
  else return fail('Use the Favored Foe mark recorded for this attack; a new hit mark cannot improve its attack roll');
 }
 return result;
}
export function spendFoeSlayer(combat:CombatState,evidence:FoeSlayerEvidence|undefined){if(evidence){if(combat.classState.usedThisTurn.includes(FOE_SLAYER))fail('Foe Slayer was already used this turn');combat.classState.usedThisTurn.push(FOE_SLAYER);}}
export function rememberFoeSlayerRoll(c:CharacterRecord,combat:CombatState,record:RollRecord,attack:MarkAttackSnapshot,weaponId:string,attackId:string|null,spell?:FoeSlayerSpellSource){
 if(record.kind==='damage'&&attackId)for(const window of combat.classState.foeSlayerWindows)if(window.roll.id===attackId)window.closed=true;
 if(!ownsFoeSlayer(c)||!attack.target||!attack.creature)return;
 if(spell)for(const window of combat.classState.foeSlayerWindows)if(window.spell?.castId===spell.castId&&window.spell.index===spell.index&&window.roll.kind===record.kind)window.closed=true;
 const captured=structuredClone(attack);
 if(record.favoredFoe?.marked&&captured.foe)captured.foe.markId=record.favoredFoe.id;
 const old=combat.classState.foeSlayerWindows.filter(window=>window.attack.foe?.turn===combat.classState.turn).slice(-39);
 combat.classState.foeSlayerWindows=[...old,{spell,roll:structuredClone(record),attack:captured,enemies:structuredClone(activeEnemies(c,combat)),closed:!!record.foeSlayer||!!record.targetDamage,adjustmentId:null,weaponId,attackId}];
}
export function planFoeSlayerAfter(c:CharacterRecord,combat:CombatState,rollId:string,choice:FoeSlayerChoice){
 const window=combat.classState.foeSlayerWindows.find(row=>row.roll.id===rollId);
 if(!window||window.closed||window.adjustmentId)return fail('This Foe Slayer roll window is closed or already adjusted');
 const original=window.roll;
 const state=combat.classState;
 const strikes=[...(state.attacks.action?.strikes??[]),state.attacks.magic?.strike,state.attacks.priest?.strike,...(state.monk.sequence?.strikes??[]),state.monk.missile,state.twoWeapon];
 if(original.kind==='attack'&&(combat.history.some(row=>row.weaponDamageOf===original.id)||strikes.some(row=>row?.attackId===original.id&&row.damageId)||state.druid.weaponHits.some(row=>row.id===original.id&&row.completed)))return fail('The attack effects have already been resolved');
 let spellInstance;
 if(window.spell){
  const source=window.spell,session=state.spellRolls.find(row=>row.cast.id===source.castId);
  spellInstance=session?.instances[source.index];
  if(!session||session.profile.kind!=='attack'||!spellInstance)return fail('This spell attack record is closed');
  const current=original.kind==='attack'?spellInstance.attack:spellInstance.damage;
  if(!current||current.id!==source.rollId)return fail('This spell result was replaced');
  if(original.kind==='attack'&&spellInstance.damage)return fail('The spell attack effects have already been resolved');
  if(original.kind==='damage'&&(spellInstance.damage!.revision!==source.revision||spellInstance.damage!.locked||spellInstance.damage!.applied||spellInstance.damage!.healingApplied))return fail('This spell damage changed or its effects were already resolved');
 }
 const evidence=planFoeSlayer(c,combat,choice,window.attack,original.kind)!;
 if(window.spell)evidence.spell={castId:window.spell.castId,index:window.spell.index};
 if(evidence.enemy&&!window.enemies.some(row=>row.id===evidence.enemy!.choiceId))return fail('Use the Favored Enemy choice that existed when this roll was made');
 return {window,evidence,spellInstance};
}
export function resolveFoeSlayerAfter(c:CharacterRecord,combat:CombatState,rollId:string,choice:FoeSlayerChoice,requestId:string){
 const {window,evidence,spellInstance}=planFoeSlayerAfter(c,combat,rollId,choice);
 const original=window.roll;
 const record=structuredClone(original);record.id=requestId;record.adjustmentOf=original.id;record.at=new Date().toISOString();record.name=('屠灭众敌 · '+original.name).slice(0,180);record.nameEn=('Foe Slayer · '+(original.nameEn??original.name)).slice(0,180);
 record.foeSlayer={...evidence,timing:'after',originalTotal:original.total};
 const base=record.rows[0];if(!base||original.purpose||base.damageType==='healing')return fail('Choose an attack roll or its damage');
 const total=original.kind==='damage'?Math.max(0,base.total+evidence.bonus):base.total+evidence.bonus;
 base.bonus+=evidence.bonus;record.total+=total-base.total;base.total=total;record.formula+=` ${evidence.bonus<0?'-':'+'} ${Math.abs(evidence.bonus)}`;
 if(spellInstance){
  if(original.kind==='attack'){
   replaceGlimmerAttack(combat, original.id, record);
   const attack=spellInstance.attack!;attack.id=requestId;attack.at=record.at;attack.bonus+=evidence.bonus;attack.total=record.total;attack.foeSlayer=record.foeSlayer;
   const raw=spellAttackD20(attack);
   spellInstance.outcome=raw===20?'critical':raw===1?'miss':'pending';
  }else{
   const damage=spellInstance.damage!,part=damage.parts[0];part.bonus+=evidence.bonus;part.total=base.total;
   damage.total=damage.parts.reduce((sum,part)=>sum+part.total,0);damage.revision++;damage.foeSlayer=record.foeSlayer;
  }
 }
 spendFoeSlayer(combat,evidence);window.adjustmentId=requestId;window.closed=true;
 // A positive damage adjustment is still the same hit, and consumes that hit's
 // first-damage opportunity even if Favored Foe's rider was not selected.
 const foe=combat.classState.favoredFoe;
 if(original.kind==='damage'&&record.rows.some(row=>row.damageType!=='healing'&&row.total>0)&&foe?.state==='active'&&foe.id===window.attack.foe?.markId&&foe.target===window.attack.target){foe.firstDamageTurn=combat.classState.turn;if(!combat.classState.usedThisTurn.includes(FAVORED_FOE))combat.classState.usedThisTurn.push(FAVORED_FOE);}
 combat.history=[record,...combat.history].slice(0,20);
 return record;
}
export function closeFoeSlayerRoll(combat:CombatState,rollId:string){const window=combat.classState.foeSlayerWindows.find(row=>row.roll.id===rollId);if(!window||window.closed)fail('This Foe Slayer roll window is already closed');else window.closed=true;}

/** Sheet edits cannot reopen or change a spell result bound to Foe Slayer. */
export function preserveFoeSlayerSpellEvidence(before:CombatState,edited:CombatState){
 const ids=new Set(before.classState.foeSlayerWindows.flatMap(window=>window.spell?[window.spell.castId]:[]));
 for(const session of before.classState.spellRolls)if(session.instances.some(instance=>instance.attack?.foeSlayer||instance.damage?.foeSlayer))ids.add(session.cast.id);
 edited.classState.spellRolls=[...edited.classState.spellRolls.filter(session=>!ids.has(session.cast.id)),...structuredClone(before.classState.spellRolls.filter(session=>ids.has(session.cast.id)))];
 for(const session of edited.classState.spellRolls)if(!ids.has(session.cast.id))for(const instance of session.instances){if(instance.attack)instance.attack.foeSlayer=undefined;if(instance.damage)instance.damage.foeSlayer=undefined;}
}
