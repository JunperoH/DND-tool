import type {CharacterRecord} from './character-document.js';
import type {CombatState,RollRecord} from './combat.js';
import {CharacterRuntimeError,type CharacterRuntimeState} from './character-runtime.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {spendReaction} from './reaction.js';
import {combatProficiency} from './combat-character.js';
import {activeConditions} from './conditions.js';
import {balanceSchema,type BalanceSelection} from './restore-balance-state.js';
export const RESTORE_BALANCE='clockwork-soul--restore-balance--lvl1';
export function resolveBalance(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:BalanceSelection,id:string,die:(n:number)=>number,tabletop=false){
 const s=balanceSchema.parse(input),state=combat.classState.sorcerer.balance??={used:0,records:[]};let summary:string,summaryEn:string;
 if(s.ability==='restore-balance'){
  if(!ownsSorcererOriginFeature(c,'clockwork-soul',1,RESTORE_BALANCE))throw new CharacterRuntimeError('Restore Balance requires Clockwork Soul level 1');
  if(state.used>=combatProficiency(c))throw new CharacterRuntimeError('Restore Balance uses are spent until a long rest');
  if(s.originalMode==='advantage'&&activeConditions(c,combat).has('charmed')&&!s.targetNotCharmer)throw new CharacterRuntimeError('Confirm the target is not charming you');
  const pending=state.records.filter(r=>!r.applied&&(!tabletop||r.roll===null));if(pending.length>=40)throw new CharacterRuntimeError('Resolve pending Restore Balance rolls first');
  spendReaction(c,current,combat);state.used++;
  state.records=[{id,at:new Date().toISOString(),target:s.target,kind:s.kind,context:s.context,originalMode:s.originalMode,roll:null,manual:false,applied:false},...pending,...state.records.filter(r=>!pending.includes(r))].slice(0,40);
  summary=`反应：${s.target}的${s.context}不受优势或劣势影响，仅掷1d20；剩余${Math.max(0,combatProficiency(c)-state.used)}次`;summaryEn=`Reaction: ${s.target}'s ${s.context} is unaffected by advantage or disadvantage; roll only 1d20. ${Math.max(0,combatProficiency(c)-state.used)} uses remain`;
 }else{
  const record=state.records.find(r=>r.id===s.id);if(!record||record.applied)throw new CharacterRuntimeError('This Restore Balance roll is unavailable');
  if(s.ability==='balance-roll'){
   if(record.roll!==null)throw new CharacterRuntimeError('This d20 has already been rolled');
   const raw=s.roll??die(20);if(!Number.isInteger(raw)||raw<1||raw>20)throw new CharacterRuntimeError('Invalid d20 result');record.roll=raw;record.manual=s.roll!==undefined;
   const rolled:RollRecord={id,at:new Date().toISOString(),name:'恢复平衡',nameEn:'Restore Balance',kind:'attack',purpose:record.kind==='save'?'save':'check',mode:'normal',critical:false,manual:record.manual,formula:'1d20',total:raw,rows:[{name:record.context,nameEn:record.context,damageType:'',dice:[raw],bonus:0,total:raw}]};combat.history=[rolled,...combat.history].slice(0,20);
   summary=`${record.target}的${record.context}：正常1d20 = ${raw}；将此原骰用于原检定，保留加值与自然骰规则`;summaryEn=`${record.target}'s ${record.context}: normal 1d20 = ${raw}; use this raw die in the original roll with its modifiers and natural-die rules`;
  }else{
   if(record.roll===null)throw new CharacterRuntimeError('Roll the single d20 first');record.applied=true;summary=`${record.target}的${record.context}已使用原骰${record.roll}结算`;summaryEn=`${record.target}'s ${record.context} resolved using the raw die ${record.roll}`;
  }
 }
 return {runtime:current,name:'恢复平衡',nameEn:'Restore Balance',summary,summaryEn};
}
