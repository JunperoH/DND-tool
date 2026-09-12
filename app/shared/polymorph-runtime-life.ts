import {applyCharacterRuntimeAction,type CharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {advancePolymorphLife,damagePolymorphLife,endPolymorphLife,type PolymorphLife} from './polymorph-life.js';

/** The frame representation isolates the saved body from generic resource bookkeeping. */
export function polymorphLifeFrame(current:CharacterRuntimeState):PolymorphLife{
 const runtime=structuredClone(current),effect=runtime.polymorph??null;delete runtime.polymorph;
 return {runtime,effect};
}
export function polymorphRuntime(frame:PolymorphLife):CharacterRuntimeState{
 const runtime=structuredClone(frame.runtime);delete runtime.polymorph;
 if(frame.effect)runtime.polymorph=structuredClone(frame.effect);
 return runtime;
}
export function advancePolymorphRuntime(current:CharacterRuntimeState,seconds:number):CharacterRuntimeState{
 return polymorphRuntime(advancePolymorphLife(polymorphLifeFrame(current),seconds));
}
export function endPolymorphRuntime(current:CharacterRuntimeState,reason:NonNullable<PolymorphLife['ended']>):CharacterRuntimeState{
 return polymorphRuntime(endPolymorphLife(polymorphLifeFrame(current),reason));
}
/** Every HP entry uses the same overflow calculation; other actions change only the active pool/resources. */
export function applyPolymorphRuntimeAction(current:CharacterRuntimeState,action:CharacterRuntimeAction):CharacterRuntimeState{
 const frame=polymorphLifeFrame(current);
 if(action.type==='takeDamage')return polymorphRuntime(damagePolymorphLife(frame,action.amount,action.critical));
 // A completed rest is at least one hour, so this one-hour spell has ended before recovery.
 // Let the ordinary rest advance the underlying Wild Shape exactly once.
 if(action.type==='shortRest'||action.type==='longRest')return applyCharacterRuntimeAction(endPolymorphLife(frame,'expired').runtime,action);
 frame.runtime=applyCharacterRuntimeAction(frame.runtime,action);
 return polymorphRuntime(frame);
}
