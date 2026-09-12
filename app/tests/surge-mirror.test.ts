import {advanceMirrorTime,activeMirror,startMirrorImage} from '../shared/surge-mirror-state.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import type {CharacterRecord} from '../shared/character-document.js';
import type {SpellData} from '../src/engine/types.js';
import {castSurgeMirror} from '../shared/wild-surge-casting.js';
import {resolveSurgeMirror} from '../shared/surge-mirror.js';
const combat=readCombatState(null),source=crypto.randomUUID(),castId=crypto.randomUUID();
combat.concentration='Existing spell';combat.classState.sorcerer.surge={records:[],nextSave:{sourceId:crypto.randomUUID(),seconds:60},nextDamage:{sourceId:crypto.randomUUID(),seconds:60},invisibility:{sourceId:crypto.randomUUID(),seconds:60}};
castSurgeMirror(combat,source,castId,{id:'mirror-image',level:2,name_en:'Mirror Image',duration:'1 minute',range:'Self',components:'V, S',concentration:false} as SpellData);
assert.equal(combat.concentration,'Existing spell');assert.equal(combat.classState.sorcerer.surge.nextDamage!.seconds,60);assert.equal(combat.classState.sorcerer.surge.nextSave!.seconds,60);assert.equal(combat.classState.sorcerer.surge.invisibility!.seconds,0);
const character={name:'Test',classes:[],features:[],class_id:'sorcerer',level:3,current_hp:0,ability_scores_json:'{"dex":18}',combat_state_json:JSON.stringify(combat)} as CharacterRecord;
const attack={ability:'wild-surge-mirror-attack' as const,castId,attackKey:'First',attackAgainstYou:true as const,bypass:'none' as const,attackRoll:13,attackBonus:0};
resolveSurgeMirror(character,combat,attack,crypto.randomUUID(),n=>{assert.equal(n,20);return 6;});assert.equal(combat.classState.sorcerer.surge.mirror!.duplicates,3);assert.equal(combat.classState.sorcerer.surge.mirror!.attacks[0].ac,14,'Image AC uses Dexterity, not armor');
const before=JSON.stringify(combat);assert.throws(()=>resolveSurgeMirror(character,combat,attack,crypto.randomUUID(),()=>1),/already resolved/);assert.equal(JSON.stringify(combat),before);
assert.throws(()=>resolveSurgeMirror(character,combat,{ability:'wild-surge-mirror-dismiss',castId,actionAvailable:true},crypto.randomUUID(),()=>1),/ability to act/);
assert.deepEqual(readCombatState(JSON.stringify(combat)).classState.sorcerer.surge,combat.classState.sorcerer.surge);
console.log('PASS surge mirror: concentration and preparation preserved, invisibility ends, Dexterity AC, unconscious defense, replay and serialization');

const oldCast=combat.classState.spellCasts[0],legacy=readCombatState(JSON.stringify(combat));delete legacy.classState.sorcerer.surge!.mirrors;advanceMirrorTime(legacy,6);assert.equal(legacy.classState.sorcerer.surge!.mirror!.seconds,54,'Legacy single record advances once');
const multi=readCombatState(null);startMirrorImage(multi,oldCast);advanceMirrorTime(multi,6);const extended={...oldCast,id:crypto.randomUUID(),surgeCasting:undefined,metamagic:'extended' as const};startMirrorImage(multi,extended);assert.equal(activeMirror(multi)!.seconds,120);advanceMirrorTime(multi,30);assert.deepEqual(multi.classState.sorcerer.surge!.mirrors!.map(m=>m.seconds),[90,24],'Alias does not double time advancement');
console.log('PASS ordinary mirror: extended duration, independent timers and legacy migration');

const external={ability:'mirror-image-ended' as const,castIds:[oldCast.id],reason:'dispelled' as const,note:'Resolved Dispel Magic',resolvedAtTable:true as const};
const beforeEnd=JSON.stringify(multi);assert.throws(()=>resolveSurgeMirror(character,multi,{...external,castIds:[oldCast.id,crypto.randomUUID()]},crypto.randomUUID(),()=>1),/Every selected/);assert.equal(JSON.stringify(multi),beforeEnd);
resolveSurgeMirror(character,multi,external,crypto.randomUUID(),()=>1);assert.equal(activeMirror(multi)!.castId,extended.id);assert.equal(activeMirror(multi)!.seconds,90);assert.equal(multi.classState.sorcerer.surge!.mirrors![1].ended,'dispelled');
resolveSurgeMirror(character,multi,{...external,castIds:[extended.id]},crypto.randomUUID(),()=>1);assert.equal(activeMirror(multi)!.seconds,0);assert.deepEqual(readCombatState(JSON.stringify(multi)).classState.sorcerer.surge,multi.classState.sorcerer.surge);
console.log('PASS mirror external endings: inactive source selection, atomic failure, no time advance, unconscious bookkeeping and preserved receipts');
