import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {resolveAlteration} from '../shared/surge-alteration.js';
const combat=readCombatState(null);
for(let roll=1;roll<=10;roll++){
 resolveAlteration(combat,'height',{current:72,confirmedCurrent:true,roll},crypto.randomUUID(),crypto.randomUUID(),()=>{throw Error('Physical dice should be retained');});
 assert.equal(combat.classState.sorcerer.surge!.alterations![0].after,72+(roll%2?-roll:roll));
 resolveAlteration(combat,'age',{current:5,confirmedCurrent:true,roll},crypto.randomUUID(),crypto.randomUUID(),()=>1);
 assert.equal(combat.classState.sorcerer.surge!.alterations![0].after,Math.max(1,5+(roll%2?-roll:roll)));
}
const before=JSON.stringify(combat);assert.throws(()=>resolveAlteration(combat,'age',{current:2.5,confirmedCurrent:true,roll:1},crypto.randomUUID(),crypto.randomUUID(),()=>1),/whole years/);assert.equal(JSON.stringify(combat),before);
resolveAlteration(combat,'height',{current:72,confirmedCurrent:true},crypto.randomUUID(),crypto.randomUUID(),sides=>{assert.equal(sides,10);return 7;});assert.equal(combat.classState.sorcerer.surge!.alterations![0].after,65);
assert.deepEqual(readCombatState(JSON.stringify(combat)).classState.sorcerer.surge,combat.classState.sorcerer.surge);
console.log('PASS surge alterations: every d10 parity, age floor, physical/random die, invalid age atomicity and serialization');
