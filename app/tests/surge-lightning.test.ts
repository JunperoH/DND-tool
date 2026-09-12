import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {createSurgeLightning,applySurgeLightning,surgeLightningDamage} from '../shared/surge-lightning.js';
const combat=readCombatState(null),state=combat.classState.sorcerer.surge={records:[]} as NonNullable<typeof combat.classState.sorcerer.surge>;
state.nextDamage={sourceId:crypto.randomUUID(),seconds:60};state.nextSave={sourceId:crypto.randomUUID(),seconds:60};
const choice={targets:[{name:'Enemy',feet:30}],creaturesInRange:true as const,rolls:[1,2,3,4]};
for(let i=0;i<40;i++)createSurgeLightning(state,choice,crypto.randomUUID(),crypto.randomUUID(),()=>{throw Error('Physical dice should be used');});
assert.equal(state.nextDamage.seconds,60);assert.equal(state.nextSave.seconds,60,'Surge damage is not a spell and consumes neither prepared spell effect');
const before=JSON.stringify(state),pending=state.lightning!.map(r=>r.id);
assert.throws(()=>createSurgeLightning(state,choice,crypto.randomUUID(),crypto.randomUUID(),()=>1),/Resolve pending/);assert.equal(JSON.stringify(state),before);
applySurgeLightning(state,{ability:'wild-surge-lightning-applied',id:pending[0],index:0,resistant:true,appliedOnTarget:true});
assert.equal(state.lightning![0].targets[0].finalDamage,5);
createSurgeLightning(state,choice,crypto.randomUUID(),crypto.randomUUID(),()=>1);
assert.equal(state.lightning!.length,40);for(const id of pending.slice(1))assert.ok(state.lightning!.some(r=>r.id===id),'Pending target records are never discarded');
assert.equal(surgeLightningDamage(11,{resistant:true,vulnerable:true}),10);assert.equal(surgeLightningDamage(11,{resistant:true,vulnerable:true,immune:true}),0);
assert.deepEqual(readCombatState(JSON.stringify(combat)).classState.sorcerer.surge!.lightning,state.lightning);

const adjusted:typeof state={records:[]},recordId=crypto.randomUUID();createSurgeLightning(adjusted,choice,crypto.randomUUID(),recordId,()=>1);
const adjustment={ability:'wild-surge-lightning-applied' as const,id:recordId,index:0,mode:'final' as const,finalAmount:7,adjustmentNote:'Ward absorbed 3',appliedOnTarget:true as const};
for(const bad of [{adjustmentNote:''},{finalAmount:undefined},{resistant:true},{immune:true},{mode:'calculated' as const}]){
 const before=JSON.stringify(adjusted);assert.throws(()=>applySurgeLightning(adjusted,{...adjustment,...bad}));assert.equal(JSON.stringify(adjusted),before);
}
applySurgeLightning(adjusted,adjustment);assert.equal(adjusted.lightning![0].base,10);assert.equal(adjusted.lightning![0].targets[0].finalDamage,7);assert.equal(adjusted.lightning![0].targets[0].adjustmentNote,'Ward absorbed 3');
assert.throws(()=>applySurgeLightning(adjusted,adjustment),/unavailable/);
console.log('PASS surge lightning: capacity, persistence, calculated and final damage, adjustment validation, and no spell-effect consumption');
