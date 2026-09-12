import type {CharacterRecord} from './character-document.js';
import {readCombatState,type CombatState} from './combat.js';
import type {CharacterRuntimeState} from './character-runtime.js';
import {assumePolymorphLife} from './polymorph-life.js';
import {polymorphRuntime,endPolymorphRuntime} from './polymorph-runtime-life.js';

/** Call after reconstructing any underlying Wild Shape from the stored original body. */
export function loadPolymorphRuntime(character:CharacterRecord,body:CharacterRuntimeState):CharacterRuntimeState{
 const form=readCombatState(character.combat_state_json).classState.polymorph;
 if(!form||body.lifeStatus==='dead')return body;
 const runtime=polymorphRuntime(assumePolymorphLife(body,form.form,form.id,form.remainingSeconds));
 runtime.currentHp=form.currentHp;runtime.hitDiceUsed=form.hitDiceUsed;
 runtime.hitDicePools![`polymorph:${form.id}`].used=form.hitDiceUsed;
 return runtime;
}
/** Persist original vitals separately; runtime resources always belong to the current transaction. */
export function originalBodyRuntime(runtime:CharacterRuntimeState):CharacterRuntimeState{
 return runtime.polymorph?endPolymorphRuntime(runtime,'dispelled'):runtime;
}
/** Return the underlying runtime for existing Wild Shape synchronization, without ending Polymorph. */
export function syncPolymorphRuntime(combat:CombatState,runtime:CharacterRuntimeState):CharacterRuntimeState{
 if(!runtime.polymorph){delete combat.classState.polymorph;return runtime;}
 const state=combat.classState.polymorph;
 if(!state||state.id!==runtime.polymorph.id||state.form.id!==runtime.polymorph.formId)throw new Error('Active Polymorph and life pool do not match');
 if(runtime.currentHp<=0||runtime.currentHp>state.form.maxHp||runtime.hitDiceUsed<0||runtime.hitDiceUsed>state.form.hitDice.count)throw new Error('Invalid active Polymorph vitals');
 state.currentHp=runtime.currentHp;state.hitDiceUsed=runtime.hitDiceUsed;state.remainingSeconds=runtime.polymorph.remainingSeconds;
 return originalBodyRuntime(runtime);
}
