import {surgeNecroticChoice,surgeNecroticSelections} from './surge-necrotic-state.js';
import {z} from 'zod';
import type {CombatState} from './combat.js';
import type {CharacterRecord} from './character-document.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {resolveIncomingDamage} from './incoming-damage.js';
export function createSurgeNecrotic(combat:CombatState,input:z.input<typeof surgeNecroticChoice>,sourceId:string,id:string,die:(n:number)=>number){
 const choice=surgeNecroticChoice.parse(input),state=combat.classState.sorcerer.surge??={records:[]},records=state.necrotic??[],pending=records.filter(r=>r.healing===null);
 if(pending.length>=40)throw new CharacterRuntimeError('Resolve pending necrotic surges first');
 if(new Set(choice.others.map(t=>t.name.toLowerCase())).size!==choice.others.length)throw new CharacterRuntimeError('List each other creature only once');
 const roll=choice.roll??die(10);
 state.necrotic=[{id,sourceId,roll,others:choice.others.map(t=>({...t,damage:null,note:''})),selfDamage:null,healing:null},...pending,...records.filter(r=>r.healing!==null)].slice(0,40);
 return {summary:`浪涌暗蚀：共享1d10=${roll}；自己及${choice.others.length}个其他生物待结算，之后按实际伤害治疗`,summaryEn:`Surge necrotic damage: shared 1d10=${roll}; resolve yourself and ${choice.others.length} other creature(s), then heal from damage dealt`};
}
export function resolveSurgeNecrotic(character:CharacterRecord,combat:CombatState,input:z.input<typeof surgeNecroticSelections[number]>,runtime:CharacterRuntimeState,id:string,die:(n:number)=>number){
 const s=z.discriminatedUnion('ability',surgeNecroticSelections).parse(input),r=combat.classState.sorcerer.surge?.necrotic?.find(r=>r.id===s.id);
 if(!r||r.healing)throw new CharacterRuntimeError('This necrotic surge is complete or unavailable');
 if(s.ability==='wild-surge-necrotic-self-record'){
  if(runtime.lifeStatus!=='dead')throw new CharacterRuntimeError('Living characters must resolve self damage through the damage controls');
  if(r.selfDamage!==null)throw new CharacterRuntimeError('Self damage was already resolved');
  r.selfDamage=s.finalDamage;r.selfDamageNote=s.note;
  return {runtime,summary:`已补录桌面实际暗蚀伤害${s.finalDamage}：${s.note}；本卡生命未变`,summaryEn:`Recorded ${s.finalDamage} necrotic damage resolved at the table: ${s.note}; sheet HP unchanged`};
 }
 if(s.ability==='wild-surge-necrotic-self'){
  if(r.selfDamage!==null)throw new CharacterRuntimeError('Self damage was already resolved');
  const result=resolveIncomingDamage(character,runtime,combat,{ability:'receive-damage',amount:r.roll,damageType:'necrotic',...s.options},id,die);
  r.selfDamage=result.amount;return result;
 }
 if(s.ability==='wild-surge-necrotic-target'){
  const target=r.others[s.index];if(!target||target.damage!==null)throw new CharacterRuntimeError('Target damage was already resolved or unavailable');
  if(s.finalDamage!==r.roll&&!s.note)throw new CharacterRuntimeError('Explain the target damage adjustment');
  target.damage=s.finalDamage;target.note=s.note;
  return {runtime,summary:`${target.name}：实际造成${s.finalDamage}暗蚀伤害，目标卡已落实`,summaryEn:`${target.name}: ${s.finalDamage} necrotic damage dealt and applied on target sheet`};
 }
 if(r.selfDamage===null||r.others.some(t=>t.damage===null))throw new CharacterRuntimeError('Resolve all damage before healing');
 const total=r.selfDamage+r.others.reduce((sum,t)=>sum+t.damage!,0),before=runtime.currentHp,dead=runtime.lifeStatus==='dead';
 if(total>0&&!dead)runtime=applyCharacterRuntimeAction(runtime,{type:'heal',amount:total});
 r.healing={total,restored:runtime.currentHp-before,dead};
 return {runtime,summary:`浪涌治疗：实际伤害总和${total}，恢复${r.healing.restored}生命${dead?'；死亡不能由此复活':''}`,summaryEn:`Surge healing: ${total} damage dealt, ${r.healing.restored} HP restored${dead?'; this cannot revive the dead':''}`};
}
