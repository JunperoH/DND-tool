import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { hasCombatFeature,classLevel } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState } from './character-runtime.js';
import { ARCANE_RECOVERY,arcaneRecoveryChoiceSchema,type ArcaneRecoveryChoice } from './wizard-state.js';
export const ownsArcaneRecovery=(character:CharacterRecord)=>hasCombatFeature(character,'wizard',1,ARCANE_RECOVERY);
const fail=(message:string):never=>{throw new CharacterRuntimeError(message);};
export function planArcaneRecovery(character:CharacterRecord,runtime:Pick<CharacterRuntimeState,'spellSlotsTotal'|'spellSlotsUsed'|'createdSpellSlots'>,combat:CombatState,input:ArcaneRecoveryChoice){
 const choice=arcaneRecoveryChoiceSchema.parse(input),wizardLevel=classLevel(character,'wizard'),budget=Math.ceil(wizardLevel/2);
 if(!ownsArcaneRecovery(character)||cannotAct(character,combat))return fail('Arcane Recovery requires a conscious wizard with the real feature who studied their spellbook');
 if(combat.classState.wizard.arcaneUsedDay===combat.classState.wizard.day)return fail('Arcane Recovery was already used on this game day');
 if(new Set(choice.slots.map(slot=>`${slot.pool}:${slot.level}`)).size!==choice.slots.length)return fail('Choose each spell-slot pool and level once');
 let spent=0;
 for(const slot of choice.slots){
  const total=slot.pool==='regular'?runtime.spellSlotsTotal[slot.level-1]??0:runtime.createdSpellSlots?.[slot.level-1]?.total??0;
  if(total<=0)return fail('The selected spell-slot pool and level are currently unavailable');
  const used=slot.pool==='regular'?runtime.spellSlotsUsed[slot.level-1]??0:runtime.createdSpellSlots?.[slot.level-1]?.used??0;
  if(slot.count>used)return fail('Recover only expended spell slots from the selected pool');
  spent+=slot.level*slot.count;
 }
 if(spent>budget)return fail('Arcane Recovery exceeds half the wizard level rounded up');
 return {choice,wizardLevel,budget,spent};
}
/** Called only inside the transaction that completes the short rest. */
export function resolveArcaneRecovery(character:CharacterRecord,runtime:CharacterRuntimeState,combat:CombatState,input:ArcaneRecoveryChoice,requestId:string){
 const plan=planArcaneRecovery(character,runtime,combat,input);
 let next=runtime;
 for(const slot of plan.choice.slots)for(let n=0;n<slot.count;n++)next=applyCharacterRuntimeAction(next,{type:'returnSpellSlot',pool:slot.pool,level:slot.level});
 const state=combat.classState.wizard,at=new Date().toISOString();state.arcaneUsedDay=state.day;
 state.recoveries=[{id:requestId,day:state.day,wizardLevel:plan.wizardLevel,budget:plan.budget,spent:plan.spent,slots:plan.choice.slots,at},...state.recoveries].slice(0,20);
 const slots=(zh:boolean)=>plan.choice.slots.map(slot=>`${slot.level} × ${slot.count}${slot.pool==='created'?(zh?'（临时）':' (created)'):''}`).join(', ');
 combat.classState.events=[{id:requestId,name:'奥术回想',nameEn:'Arcane Recovery',summary:`第 ${state.day} 游戏日：短休后恢复 ${slots(true)}；使用 ${plan.spent}/${plan.budget} 环级预算`,summaryEn:`Game day ${state.day}: short-rest recovery ${slots(false)}; ${plan.spent}/${plan.budget} slot-level budget used`,at},...combat.classState.events].slice(0,20);
 return next;
}
export function startWizardDay(character:CharacterRecord,combat:CombatState,expectedDay:number){
 if(!ownsArcaneRecovery(character))return fail('An actual wizard with Arcane Recovery is required');
 if(combat.classState.wizard.day!==expectedDay)return fail('The game day changed; reload before confirming a new day');
 combat.classState.wizard.day++;
 return combat.classState.wizard.day;
}
