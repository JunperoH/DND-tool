import assert from 'node:assert/strict';
import {emptyCombatState,combatStateSchema} from '../shared/combat.js';
import {spellCastRecordSchema} from '../shared/spell-cast-state.js';
import {activeHaste,hasteLethargy,advanceHasteTime,finishHasteTurn,reconcileHasteConcentration} from '../shared/haste-state.js';
import {receiveHaste,endRecordedHaste,consumeHasteAction,hasteActionAvailable} from '../shared/haste.js';
const scene={caster:'Scene caster',remainingSeconds:60,willingSelfAndSpellResolved:true as const,concentrationMaintained:true as const};
function ownCast(extended=false){
 const c=emptyCombatState(),id=crypto.randomUUID(),properties={castingTime:'1 action',range:'30 feet',duration:extended?'2 minutes':'1 minute',components:'V, S, M',material:null,concentration:true};
 const cast=spellCastRecordSchema.parse({id,at:new Date().toISOString(),turn:c.classState.turn,spellId:'haste',name:'加速术',nameEn:'Haste',castingClass:'sorcerer',availableSources:['sorcerer'],baseLevel:3,castLevel:3,pool:'regular',metamagic:extended?'extended':null,sorceryPoints:extended?1:0,original:properties,effective:properties});
 c.classState.spellCasts=[cast];c.concentration='haste';c.concentrationCastId=id;c.classState.ownTurn=true;return {c,id};
}
const {c,id}=ownCast();c.concentrationElapsedSeconds=10;
assert.equal(hasteActionAvailable(c),false);assert.throws(()=>consumeHasteAction(c));
for(const input of [{...scene,remainingSeconds:61},{...scene,castId:crypto.randomUUID()},{...scene,castId:id,remainingSeconds:51,extended:true}]){
 const before=structuredClone(c);assert.throws(()=>receiveHaste(c,input,crypto.randomUUID()));assert.deepEqual(c,before);
}
const own=receiveHaste(c,{...scene,castId:id,remainingSeconds:50},crypto.randomUUID());
assert.equal(activeHaste(c),true);assert.equal(hasteActionAvailable(c),true);consumeHasteAction(c);assert.equal(c.classState.attacks.hasteUsed,true);assert.equal(c.classState.attacks.normalUsed,false);assert.equal(c.classState.reactionUsed,false);assert.throws(()=>consumeHasteAction(c));
assert.throws(()=>receiveHaste(c,{...scene,castId:id,remainingSeconds:50},crypto.randomUUID()));assert.throws(()=>receiveHaste(c,scene,own.id));
const other=receiveHaste(c,scene,crypto.randomUUID());assert.equal(hasteActionAvailable(c),false,'recasting cannot reset the action');
const startTurn=c.classState.turn;endRecordedHaste(c,own.id,'dispelled');assert.equal(activeHaste(c),true);assert.equal(hasteLethargy(c),true,'another Haste does not remove lethargy');assert.equal(c.concentrationCastId,id,'ending this target effect does not cancel concentration on other targets');assert.deepEqual(c.selfEffects,[],'lethargy does not introduce an incapacitating condition');
finishHasteTurn(c);assert.equal(hasteLethargy(c),true,'the current turn is not the next turn');
c.classState.turn=startTurn+1;c.classState.ownTurn=false;finishHasteTurn(c);assert.equal(hasteLethargy(c),true,'another creature ending a turn does not clear it');
c.classState.ownTurn=true;c.classState.attacks.hasteUsed=false;assert.equal(hasteActionAvailable(c),false);finishHasteTurn(c);assert.equal(hasteLethargy(c),false);consumeHasteAction(c);
endRecordedHaste(c,other.id,'concentration-ended');assert.equal(activeHaste(c),false);assert.throws(()=>endRecordedHaste(c,other.id,'dispelled'));assert.deepEqual(combatStateSchema.parse(JSON.parse(JSON.stringify(c))).classState.haste,JSON.parse(JSON.stringify(c.classState.haste)));
for(const elapsed of [0,1,59,60,61,71,72,120,10000]){
 const combat=emptyCombatState(),record=receiveHaste(combat,scene,crypto.randomUUID());advanceHasteTime(combat,elapsed);
 assert.equal(record.seconds,Math.max(0,60-elapsed));assert.equal(hasteLethargy(combat),elapsed>=60&&elapsed<72);
 if(elapsed>=60)assert.equal(record.ended,'expired');
 const before=structuredClone(combat);for(const invalid of [-1,0.5,NaN]){assert.throws(()=>advanceHasteTime(combat,invalid));assert.deepEqual(combat,before);}
}
const concentration=ownCast(true);concentration.c.concentrationElapsedSeconds=30;
receiveHaste(concentration.c,{...scene,castId:concentration.id,remainingSeconds:90},crypto.randomUUID());receiveHaste(concentration.c,scene,crypto.randomUUID());
concentration.c.concentrationCastId=crypto.randomUUID();reconcileHasteConcentration(concentration.c);
assert.equal(activeHaste(concentration.c),true);assert.equal(hasteLethargy(concentration.c),true);assert.equal(concentration.c.classState.haste!.find(e=>e.castId)?.ended,'concentration-ended');
const reconciled=structuredClone(concentration.c);reconcileHasteConcentration(concentration.c);assert.deepEqual(concentration.c,reconciled,'reconciliation does not restart lethargy');
advanceHasteTime(concentration.c,3600);assert.equal(activeHaste(concentration.c),false);assert.equal(hasteLethargy(concentration.c),false);
const capacity=emptyCombatState();for(let i=0;i<40;i++)receiveHaste(capacity,scene,crypto.randomUUID());const full=structuredClone(capacity);assert.throws(()=>receiveHaste(capacity,scene,crypto.randomUUID()));assert.deepEqual(capacity,full);advanceHasteTime(capacity,72);receiveHaste(capacity,scene,crypto.randomUUID());assert.equal(capacity.classState.haste!.length,1);
console.log('PASS Haste core: source and duration, concentration loss, overlap, independent lethargy, own-turn boundary, elapsed time, one action, replay guards and persistence');
