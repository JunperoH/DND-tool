import {readFileSync} from 'node:fs';
import initSqlJs from 'sql.js';
import {createCharacterRecord,loadCharacterRecord} from '../server/character-store.js';
import {getWildShapeForm} from '../server/wild-shape-catalog.js';
import {SqlRuleDataProvider} from '../server/character-derivation.js';
import {druidStateSchema} from '../shared/druid-state.js';
import {polymorphStateSchema} from '../shared/polymorph-state.js';
import {surgeSheepForm} from '../shared/polymorph-form.js';
import {castSurgeLevitate,resolveAerial} from '../shared/surge-aerial.js';
import assert from 'node:assert/strict';
import {emptyCombatState,combatStateSchema} from '../shared/combat.js';
import {currentMovement,spendMovement,grantMovementDash} from '../shared/movement-budget.js';
const combat=emptyCombatState();
const spend=(source:string,cost:number,speed=30)=>spendMovement(combat,{id:crypto.randomUUID(),source,cost,speed});
assert.deepEqual(currentMovement(combat),{turn:1,spent:0,dashes:[],entries:[]});assert.equal(combat.classState.movement,undefined);
spend('umbral',20);spend('levitate-vertical',10);const before=structuredClone(combat);assert.throws(()=>spend('flesh',1),/Not enough movement/);assert.deepEqual(combat,before);
const dash=crypto.randomUUID();grantMovementDash(combat,dash);assert.throws(()=>grantMovementDash(combat,dash),/already recorded/);spend('levitate-support',30);assert.equal(currentMovement(combat).spent,60);assert.throws(()=>spend('umbral',1));
assert.throws(()=>spend('slower-body',1,20),'a slower current body cannot reuse a faster body’s spent movement');
spend('faster-body',20,40);assert.equal(currentMovement(combat).spent,80);assert.equal(combatStateSchema.parse(combat).classState.movement?.spent,80);
combat.classState.turn++;assert.equal(currentMovement(combat).spent,0);assert.equal(currentMovement(combat).dashes.length,0);spend('new-turn',5);assert.equal(currentMovement(combat).spent,5);
for(const cost of [-1,NaN,Infinity])assert.throws(()=>spend('invalid',cost));
console.log('PASS shared movement: cross-entry spending, Dash, speed changes, turn reset, schema persistence and rejection without mutation');

const SQL=await initSqlJs(),db=new SQL.Database(),rules=new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db',import.meta.url)));
try{
 db.run(readFileSync(new URL('../schema/characters_schema.sql',import.meta.url),'utf8'));
 const spider=getWildShapeForm(rules,'spider')!,sheep=surgeSheepForm(getWildShapeForm(rules,'goat')!),shaped=emptyCombatState();
 shaped.classState.druid=druidStateSchema.parse({shape:{id:crypto.randomUUID(),form:spider,currentHp:spider.maxHp,hitDiceUsed:0,remainingSeconds:3600,equipment:'merged'}});
 const castId=crypto.randomUUID();castSurgeLevitate(shaped,crypto.randomUUID(),castId,await new SqlRuleDataProvider(rules).getSpell('levitate'),{weight:100,rise:20,location:'Pillar',spaceConfirmed:true});
 const id=createCharacterRecord(db,{name:'Climber covered by sheep',race_id:'human',class_id:'druid',level:2,current_hp:20,max_hp:20,ability_scores_json:'{"str":10,"dex":10,"con":10,"int":10,"wis":14,"cha":10}',computed_snapshot_json:'{"speed":30}',_classes:[{class_id:'druid',level:2}]});
 const character=loadCharacterRecord(db,id,false)!;
 const support=(feet:number)=>({ability:'wild-surge-levitate-support' as const,castId,feet,location:'Along pillar',fixedSupport:true as const,movementAvailable:true as const,pathClear:true as const});
 character.combat_state_json=JSON.stringify(shaped);resolveAerial(character,shaped,support(16),crypto.randomUUID());assert.equal(currentMovement(shaped).spent,16,'the active spider has a climbing speed');
 shaped.classState.turn++;shaped.classState.polymorph=polymorphStateSchema.parse({id:crypto.randomUUID(),sourceId:crypto.randomUUID(),form:sheep,currentHp:3,hitDiceUsed:0,remainingSeconds:3600});character.combat_state_json=JSON.stringify(shaped);
 const original=structuredClone(shaped);assert.throws(()=>resolveAerial(character,shaped,support(16),crypto.randomUUID()),/Not enough movement/);assert.deepEqual(shaped,original);
 resolveAerial(character,shaped,support(15),crypto.randomUUID());assert.equal(currentMovement(shaped).spent,30,'sheep does not inherit the underlying spider climbing speed');
 delete shaped.classState.movement;assert.equal(currentMovement(shaped).spent,30,'legacy same-turn aerial receipts seed the shared ledger');grantMovementDash(shaped,crypto.randomUUID());character.combat_state_json=JSON.stringify(shaped);resolveAerial(character,shaped,support(15),crypto.randomUUID());assert.equal(currentMovement(shaped).spent,60,'imported receipts are counted once, not once per read');
 console.log('PASS current-body climbing and legacy movement receipts: spider vs sheep, terrain cost, rejection rollback, Dash and no double accounting');
}finally{db.close();rules.close();}
