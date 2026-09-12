import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import { classLevel,parseCombatJson } from '../../../shared/combat-character';
import { readCombatState } from '../../../shared/combat';
import { arcaneRecoveryChoiceSchema } from '../../../shared/wizard-state';
import { ownsArcaneRecovery,planArcaneRecovery } from '../../../shared/wizard-recovery';
type Draft = { key: string; enabled: boolean; studied: boolean; values: Record<string,string> };
export function useArcaneRecoveryDraft(character:CharacterRecord){
 const combat=readCombatState(character.combat_state_json),state=combat.classState.wizard;
 const key=JSON.stringify([character.id,state.day,state.arcaneUsedDay]);
 const blank:Draft={key,enabled:false,studied:false,values:{}};
 const [saved,setSaved]=useState<Draft>(blank);
 // Another entry point can complete a rest or advance the game day. Its old
 // study confirmation must not become valid again when this panel is reopened.
 const {enabled,studied,values}=saved.key===key?saved:blank;
 const patch=(change:Partial<Omit<Draft,'key'>>)=>setSaved(previous=>({...(previous.key===key?previous:blank),...change}));
 const setEnabled=(value:boolean)=>patch({enabled:value});
 const setStudied=(value:boolean)=>patch({studied:value});
 const setValues=(value:Record<string,string>)=>patch({values:value});
 const used=parseCombatJson<number[]>(character.spell_slots_used_json,[]),created=combat.classState.sorcerer.createdSlots;
 const totals=parseCombatJson<number[]>(character.spell_slots_total_json,character.derived?.snapshot.spellSlots??parseCombatJson<{spellSlots?:number[]}>(character.computed_snapshot_json,{}).spellSlots??[]);
 const pools=[...used.slice(0,5).map((count,index)=>({pool:'regular' as const,level:index+1,used:count,total:totals[index]??0})),...created.map((slot,index)=>({pool:'created' as const,level:index+1,used:slot.used,total:slot.total}))].filter(slot=>slot.used>0&&slot.total>0);
 const slots=pools.map(slot=>({pool:slot.pool,level:slot.level,count:Number(values[`${slot.pool}:${slot.level}`]??0)})).filter(slot=>slot.count!==0);
 const parsed=arcaneRecoveryChoiceSchema.safeParse({slots,studiedSpellbook:studied});
 let plan:ReturnType<typeof planArcaneRecovery>|undefined;
 if(parsed.success)try{plan=planArcaneRecovery(character,{spellSlotsTotal:totals,spellSlotsUsed:used,createdSpellSlots:created},combat,parsed.data);}catch{/* Keep invalid choices editable. */}
 return {enabled,setEnabled,studied,setStudied,values,setValues,pools,budget:Math.ceil(classLevel(character,'wizard')/2),spent:slots.reduce((sum,slot)=>sum+slot.level*slot.count,0),day:state.day,used:state.arcaneUsedDay===state.day,available:ownsArcaneRecovery(character),choice:enabled&&parsed.success?parsed.data:undefined,valid:!enabled||!!plan};
}
