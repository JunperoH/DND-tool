import assert from 'node:assert/strict';
import {emptyCombatState} from '../shared/combat.js';
import {planDimensionDoor} from '../shared/dimension-door.js';
import {creatureSizes} from '../shared/creature-size.js';
const combat=emptyCombatState();combat.classState.sorcerer.surge={records:[],planarPosition:{plane:'Astral',location:'Origin',eventId:crypto.randomUUID(),reason:'astral-departure'}};
const context={rangeFeet:500 as const,casterSize:'Medium' as const,carryingCapacity:150},choice={to:'Behind wall',feet:500,destinationPlane:'星界',destinationMethod:'distance-direction' as const,destinationOccupied:false,carriedWeight:150};
const before=structuredClone(combat);let rolled=0;const die=(sides:number)=>{assert.equal(sides,6);rolled++;return 3;};
for(const method of ['seen','visualized','distance-direction'] as const){const result=planDimensionDoor(combat,{...choice,destinationMethod:method},context,die);assert.equal(result.failed,false);assert.equal(result.forceDamage,0);assert.equal(result.plane,'Astral');}assert.equal(rolled,0);
for(const bad of [{feet:501},{carriedWeight:151},{destinationPlane:'Material'},{destinationPlane:undefined},{failureDice:[1,2,3,4]},{feet:NaN}])assert.throws(()=>planDimensionDoor(combat,{...choice,...bad},context,die));assert.equal(rolled,0);
assert.equal(planDimensionDoor(combat,{...choice,feet:1000},{...context,rangeFeet:1000},die).failed,false);
const companion={name:'Ally',size:'Small' as const,feet:5,willing:true as const,gearWeight:80,carryingCapacity:80};
for(const size of creatureSizes){const input={...choice,companion:{...companion,size}};if(creatureSizes.indexOf(size)>2)assert.throws(()=>planDimensionDoor(combat,input,context,die));else assert.equal(planDimensionDoor(combat,input,context,die).companion!.size,size);}
for(const change of [{feet:5.1},{gearWeight:81}])assert.throws(()=>planDimensionDoor(combat,{...choice,companion:{...companion,...change}},context,die));
const failed=planDimensionDoor(combat,{...choice,companion,destinationOccupied:true},context,die);assert.equal(failed.failed,true);assert.equal(failed.forceDamage,12);assert.deepEqual(failed.failureDice,[3,3,3,3]);assert.equal(rolled,4);
assert.equal(planDimensionDoor(combat,{...choice,destinationOccupied:true,failureDice:[1,2,3,4]},context,die).forceDamage,10);assert.equal(rolled,4);assert.deepEqual(combat,before);
assert.equal(planDimensionDoor(emptyCombatState(),{...choice,destinationPlane:undefined},context,die).plane,undefined);
console.log('PASS Dimension Door planning: range, destination methods, capacity, one smaller willing companion, occupied failure dice and no state mutation');
