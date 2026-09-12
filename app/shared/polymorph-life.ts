import {CharacterRuntimeError,applyCharacterRuntimeAction,advanceWildShapeLife,revertWildShapeLife,type CharacterRuntimeState,type OriginalFormLife,type WildShapeLife} from './character-runtime.js';
import type {PolymorphForm} from './polymorph-form.js';
type Body=OriginalFormLife&{wildShape?:WildShapeLife};
export interface PolymorphLife {
 runtime:CharacterRuntimeState;
 effect:{id:string;formId:string;remainingSeconds:number;original:Body}|null;
 ended?:'zero-hp'|'expired'|'dispelled'|'dead';
}
function body(runtime:CharacterRuntimeState):Body{
 const {maxHp,currentHp,lifeStatus,deathSaveSuccesses,deathSaveFailures,hitDiceTotal,hitDiceUsed,hitDicePools,constitutionModifier,wildShape}=runtime;
 return structuredClone({maxHp,currentHp,deathSaveSuccesses,deathSaveFailures,hitDiceTotal,hitDiceUsed,...(lifeStatus===undefined?{}:{lifeStatus}),...(hitDicePools===undefined?{}:{hitDicePools}),...(constitutionModifier===undefined?{}:{constitutionModifier}),...(wildShape===undefined?{}:{wildShape})});
}
function originalRuntime(state:PolymorphLife):CharacterRuntimeState{
 if(!state.effect)return structuredClone(state.runtime);
 const runtime={...structuredClone(state.runtime),...structuredClone(state.effect.original)};
 for(const key of ['lifeStatus','hitDicePools','constitutionModifier','wildShape'] as const)if(!Object.hasOwn(state.effect.original,key))delete runtime[key];
 return runtime;
}
export function assumePolymorphLife(current:CharacterRuntimeState,form:PolymorphForm,id:string,seconds=3600):PolymorphLife{
 if(current.polymorph)throw new CharacterRuntimeError('An active Polymorph must be resolved before replacing its life pool');
 if(current.currentHp<=0||current.lifeStatus==='dead')throw new CharacterRuntimeError('Polymorph has no effect at zero HP or on a dead creature');
 if(!Number.isInteger(seconds)||seconds<=0||seconds>3600)throw new CharacterRuntimeError('Invalid Polymorph duration');
 if(form.type!=='beast'||form.maxHp<=0)throw new CharacterRuntimeError('Polymorph requires a living beast form');
 const runtime=structuredClone(current),original=body(current);
 delete runtime.wildShape;
 Object.assign(runtime,{maxHp:form.maxHp,currentHp:form.maxHp,lifeStatus:'alive',deathSaveSuccesses:0,deathSaveFailures:0,
 hitDiceTotal:form.hitDice.count,hitDiceUsed:0,hitDicePools:{[`polymorph:${id}`]:{die:form.hitDice.sides,total:form.hitDice.count,used:0}},constitutionModifier:Math.floor((form.abilityScores.con-10)/2)});
 return {runtime,effect:{id,formId:form.id,remainingSeconds:seconds,original}};
}
/** Only the body's vitals return. Spent temporary HP and runtime resource changes are never refunded. */
export function endPolymorphLife(current:PolymorphLife,reason:NonNullable<PolymorphLife['ended']>):PolymorphLife{
 if(!current.effect)return structuredClone(current);
 let runtime=originalRuntime(current);
 if(reason==='dead'){runtime=revertWildShapeLife(runtime);runtime.currentHp=0;runtime.lifeStatus='dead';runtime.deathSaveSuccesses=0;runtime.deathSaveFailures=3;delete runtime.wildShape;}
 return {runtime,effect:null,ended:reason};
}
/** Damage is already mitigated by the caller. Temporary HP is consumed once across both bodies. */
export function damagePolymorphLife(current:PolymorphLife,amount:number,critical=false):PolymorphLife{
 if(!Number.isInteger(amount)||amount<=0)throw new CharacterRuntimeError('Damage must be a positive integer');
 const state=structuredClone(current);
 if(!state.effect)return {...state,runtime:applyCharacterRuntimeAction(state.runtime,{type:'takeDamage',amount,critical})};
 const absorbed=Math.min(state.runtime.tempHp,amount),remaining=amount-absorbed;
 if(remaining<state.runtime.currentHp)return {...state,runtime:applyCharacterRuntimeAction(state.runtime,{type:'takeDamage',amount,critical})};
 state.runtime.tempHp-=absorbed;if(state.runtime.tempHp===0)delete state.runtime.tempHpSource;
 const overflow=remaining-state.runtime.currentHp,ended=endPolymorphLife(state,'zero-hp');
 if(overflow>0)ended.runtime=applyCharacterRuntimeAction(ended.runtime,{type:'takeDamage',amount:overflow,critical});
 return ended;
}
export function healPolymorphLife(current:PolymorphLife,amount:number):PolymorphLife{
 return {...structuredClone(current),runtime:applyCharacterRuntimeAction(current.runtime,{type:'heal',amount})};
}
/** Both the polymorph and any underlying Wild Shape keep their own elapsed time. */
export function advancePolymorphLife(current:PolymorphLife,seconds:number):PolymorphLife{
 if(!Number.isInteger(seconds)||seconds<0)throw new CharacterRuntimeError('Elapsed seconds must be a nonnegative integer');
 const state=structuredClone(current);if(seconds===0)return state;
 if(!state.effect){state.runtime=advanceWildShapeLife(state.runtime,seconds);return state;}
 const underlying=advanceWildShapeLife(originalRuntime(state),seconds);state.effect.original=body(underlying);
 state.effect.remainingSeconds=Math.max(0,state.effect.remainingSeconds-seconds);
 return state.effect.remainingSeconds===0?endPolymorphLife(state,'expired'):state;
}
