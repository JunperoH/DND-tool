import { trackedCreationBody } from './tracked-api-fixture.js';
import {currentMovement} from '../shared/movement-budget.js';
import {recordedMarkAttack} from '../shared/mark-attack.js';
import {manualConfusionTurnBoundary,selfConfusionActive,selfConfusionTurnIssue,selfConfusionMovementIssue} from '../shared/self-confusion.js';
import {spellTimingError} from '../shared/spell-timing.js';
import {confusionTurnSchema} from '../shared/confusion-turn-state.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {desktopSpellSettlement} from '../server/desktop-spell-settlement.js';
import {manualActionState} from '../shared/manual-combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);return id;}



const surge=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.surge!;
async function cast(id:number){await act(id,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});return surge(await read(id)).window!.castId;}
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
const check=(castId:string,extra={})=>({ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1,...extra});
try{
 {
  const subject = await create(3);
  const setup = combat(await read(subject));
  setup.turnMode = 'manual';
  assert.equal((await req(`/characters/${subject}`, 'PUT', {combat_state_json: JSON.stringify(setup)})).status, 200);
  await act(subject, check(await cast(subject)));
  const source = surge(await read(subject)).records[0].id;
  await act(subject, {ability: 'wild-surge-roll', id: source, rolls: [13]});
  await act(subject, {ability: 'wild-surge-effect', id: source, area: {location: 'Manual board'}});
  const castId = surge(await read(subject)).areas![0].cast.id;
  const desktopView = (record: Awaited<ReturnType<typeof read>>) => desktopSpellSettlement(record,
    manualActionState(combat(record)), surge(record).areas!.find(area => area.cast.id === castId)!.cast);
  const baseSave = {ability: 'spell-target-save', castId, index: 0, saveAbility: 'wis'};
  const first = await act(subject, {...baseSave, number: 1, result: 'failed'});
  const firstSave = (await act(subject, {ability: 'spell-save-applied', castId, index: 0, saveId: first.command.requestId})).after;
  assert.equal(manualConfusionTurnBoundary(combat(firstSave)), 'start');
  assert.equal(desktopView(firstSave).confusionManualBoundary, 'start');
  await act(subject, {...baseSave, number: 2, result: 'failed'}, 400);
  const start = await act(subject, {ability: 'manual-effect', effect: 'new-turn'});
  const turnId = combat(start.after).classState.turn;
  assert.equal(turnId, setup.classState.turn + 1);
  assert.equal(manualConfusionTurnBoundary(combat(start.after)), null);
  assert.equal(desktopView(start.after).saves?.targets[0].confusion?.canRoll, true);
  const wander = await act(subject, {ability: 'spell-confusion-turn', castId, index: 0, saveId: first.command.requestId,
    targetTurn: 1, startOfTargetTurn: true, candidates: [], allCreaturesInReach: true, roll: 1, direction: 3});
  const finish = {ability: 'manual-effect', effect: 'confusion-own-end'};
  await act(subject, finish, 400);
  const prior = {mode: 'walk', locomotion: 'walk', budget: 30, feet: 10, cost: 10, route: 'East to entry', basis: 'Walking speed 30 ft'};
  const move = await act(subject, {ability: 'spell-confusion-move', castId, index: 0, behaviorId: wander.command.requestId, direction: 3,
    mode: 'walk', locomotion: 'walk', budget: 20, feet: 10, cost: 20, route: 'East through rubble', basis: 'Difficult terrain', obstacle: '',
    allMovementAccounted: true, priorSegments: [prior]});
  assert.equal(currentMovement(combat(move.after)).spent, 30);
  assert.equal(desktopView(move.after).confusionMovement?.spent, 30);
  await act(subject, {ability: 'spell-confusion-applied', castId, index: 0, behaviorId: wander.command.requestId, resolvedAtTable: true});
  assert.equal(manualConfusionTurnBoundary(combat(await read(subject))), 'end');
  const ended = await act(subject, finish);
  assert.equal(surge(ended.after).areas![0].selfSaveDue!.saveId, first.command.requestId);
  assert.equal(desktopView(ended.after).saves?.targets[0].issue, null);
  await act(subject, finish, 400);
  const second = await act(subject, {...baseSave, number: 2, result: 'failed'});
  await act(subject, {ability: 'spell-save-applied', castId, index: 0, saveId: second.command.requestId});
  const next = await act(subject, {ability: 'manual-effect', effect: 'new-turn'});
  assert.equal(combat(next.after).classState.turn, turnId + 1);
  assert.equal(currentMovement(combat(next.after)).spent, 0);
 }
 // Ended areas still anchor pending target work, even after many newer castings.
 {
  const subject=await create(3);await act(subject,check(await cast(subject)));
  const source=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id:source,rolls:[19]});
  await act(subject,{ability:'wild-surge-effect',id:source,area:{location:'Pending Grease'}});
  await act(subject,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});
  await turn(subject);await act(subject,check(await cast(subject)));
  const nextSource=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id:nextSource,rolls:[63]});
  const seed=combat(await read(subject)),old=seed.classState.sorcerer.surge!.areas![0];
  const filler=Array.from({length:39},()=>({...structuredClone(old),cast:{...old.cast,id:crypto.randomUUID(),spellId:'fog-cloud',baseLevel:1,castLevel:1},greaseSelf:undefined,selfTargetIndex:null}));
  seed.classState.sorcerer.surge!.areas=[...filler,old];
  const clone=await create(3,{combat_state_json:JSON.stringify(seed)});
  const selection={ability:'wild-surge-effect',id:nextSource,area:{location:'New fog'}};
  const after=(await act(clone,selection)).after;
  assert.equal(surge(after).areas!.length,40);
  assert.ok(surge(after).areas!.some(a=>a.cast.id===old.cast.id),'ended Grease remains bound to its pending save');
  await act(clone,{ability:'spell-target-save',castId:old.cast.id,index:0,number:1,saveAbility:'dex',result:'failed',resolvedWithRequiredMode:true});
  assert.equal(surge(await read(clone)).areas!.find(a=>a.cast.id===old.cast.id)!.greaseSelf!.events[0].saveId!==undefined,true);
  for(const area of filler)area.seconds=60;
  const full=await create(3,{combat_state_json:JSON.stringify(seed)});
  await act(full,selection,400);
  await act(full,{ability:'close-spell-saves',castId:old.cast.id,resolvedOrCancelled:true});
  await act(full,selection);
  assert.ok(!surge(await read(full)).areas!.some(a=>a.cast.id===old.cast.id),'explicitly closed ended area can be retired');
 }
 for(const ending of ['save','expired','dispelled']){
  const subject=await create(3);await act(subject,check(await cast(subject)));
  const source=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id:source,rolls:[13]});
  await act(subject,{ability:'wild-surge-effect',id:source,area:{location:'Self test'}});
  const castId=surge(await read(subject)).areas![0].cast.id;
  const failed=await act(subject,{ability:'spell-target-save',castId,index:0,number:1,saveAbility:'wis',result:'failed'});
  const state=combat(failed.after);assert.equal(selfConfusionActive(state),true);
  assert.equal(spellTimingError(state,1,'1 reaction'),'Confusion prevents reactions');
  const snapshot=readCombatState(JSON.stringify(state));snapshot.classState.spellSaves=[];
  assert.equal(selfConfusionActive(snapshot),true,'snapshot survives missing target record');
  await act(subject,{ability:'close-spell-saves',castId,resolvedOrCancelled:true},400);
  await act(subject,{ability:'spell-save-applied',castId,index:0,saveId:state.classState.spellSaves[0].targets[0].saves[0].id});
  const behavior={ability:'spell-confusion-turn',castId,index:0,saveId:state.classState.spellSaves[0].targets[0].saves[0].id,targetTurn:1,startOfTargetTurn:true,candidates:[],allCreaturesInReach:true,roll:ending==='save'?1:ending==='expired'?2:9};
  if(ending==='save')for(const floating of [false,true]){
   const seed=combat(await read(subject));
   if(floating)seed.classState.sorcerer.surge!.aerial=[{cast:{...seed.classState.spellSaves[0].cast,id:crypto.randomUUID(),spellId:'levitate',name:'Levitate',nameEn:'Levitate',baseLevel:2,castLevel:2},seconds:600,location:'Unchanged tower ledge',weight:100,heightChange:20,affected:true,moves:[]}];
   if(floating)seed.classState.sorcerer.umbral={id:crypto.randomUUID(),at:new Date().toISOString(),remaining:60,insideObject:true,ended:null};
   const surprised=await create(floating?18:3,{...(floating?{subclass_id:'shadow-magic',_classes:[{class_id:'sorcerer',subclass_id:'shadow-magic',level:18}],_features:[{feature_id:'shadow-magic--umbral-form--lvl18',name:'Umbral Form'}]}:{}),combat_state_json:JSON.stringify(seed)});await act(surprised,{ability:'roll-initiative',newCombat:true,surprised:true,rolls:[10]});await act(surprised,{ability:'start-own-turn'});await act(surprised,{...behavior,roll:1,direction:1});
   const current=combat(await read(surprised)),wander=current.classState.spellSaves[0].targets[0].confusionTurns![0],move={ability:'spell-confusion-move',castId,index:0,behaviorId:wander.id,direction:1,mode:floating?'umbral':'walk',...(floating?{endsInsideObject:false}:{}),locomotion:'walk',budget:0,feet:0,cost:0,route:'Remain at current position',basis:'Surprised on first turn',obstacle:'Surprise prevents movement',allMovementAccounted:true};
   await act(surprised,{...move,budget:30,feet:1,cost:1,locomotion:floating?'climb':'walk',fixedSupport:true},400);await act(surprised,{...move,obstacle:''},400);
   const settled=await act(surprised,move);assert.equal(combat(settled.after).classState.movement!.spent,0);if(floating){assert.equal(surge(settled.after).aerial![0].location,'Unchanged tower ledge');assert.equal(combat(settled.after).classState.sorcerer.umbral!.insideObject,true);}assert.equal((await req(`/characters/${surprised}/actions`,'POST',settled.command)).status,200);
   await act(surprised,{ability:'spell-confusion-applied',castId,index:0,behaviorId:wander.id,resolvedAtTable:true});
  }
  await act(subject,behavior,400);
  await turn(subject);
  assert.equal(selfConfusionTurnIssue(combat(await read(subject))),'Resolve your start-of-turn Confusion behavior first');
  await act(subject,{ability:'cast-spell',spellId:'fire-bolt'},400);
  const rolled=await act(subject,behavior),record=combat(rolled.after).classState.spellSaves[0].targets[0].confusionTurns![0];
  await act(subject,{ability:'ordinary-move',feet:5,locomotion:'walk',difficult:false,route:'Chosen route',pathConfirmed:true},ending==='dispelled'?200:400);
  assert.equal(record.ownTurn,combat(rolled.after).classState.turn);
  assert.equal(selfConfusionMovementIssue(combat(rolled.after)),ending==='dispelled'?null:ending==='save'?'Resolve all movement in the recorded Confusion direction':'Confusion prevents movement this turn');
  for(const form of ['shadow','flesh']){
   const seed=combat(rolled.after),subclass=form==='shadow'?'shadow-magic':'aberrant-mind',feature=form==='shadow'?'shadow-magic--umbral-form--lvl18':'aberrant-mind--revelation-in-flesh--lvl14';
   if(form==='shadow')seed.classState.sorcerer.umbral={id:crypto.randomUUID(),at:new Date().toISOString(),remaining:60,insideObject:false,ended:null};
   else seed.classState.sorcerer.flesh=[{id:crypto.randomUUID(),at:new Date().toISOString(),remaining:600,benefits:['pliable']}];
   const other=await create(18,{subclass_id:subclass,_classes:[{class_id:'sorcerer',subclass_id:subclass,level:18}],_features:[{feature_id:feature,name:feature}],combat_state_json:JSON.stringify(seed)});
   await act(other,form==='shadow'?{ability:'umbral-move',feet:5,route:'Through wall',movementAvailable:true,endsInsideObject:false}:{ability:'flesh-move',feet:5,spaceInches:1,route:'Through gap',movementAvailable:true},ending==='dispelled'?200:400);
  }
  if(record.behavior==='wander'){
   const move={ability:'spell-confusion-move',castId,index:0,behaviorId:record.id,direction:record.direction,mode:'walk',budget:30,feet:15,cost:30,route:'Through mud toward the rolled direction',basis:'Walking speed 30; difficult terrain',obstacle:'',allMovementAccounted:true};
   await act(subject,{ability:'spell-confusion-applied',castId,index:0,behaviorId:record.id,resolvedAtTable:true},400);
   await act(subject,{...move,direction:record.direction===1?2:1},400);
   await act(subject,{...move,cost:31},400);
   await act(subject,{...move,cost:15},400);
   await act(subject,{...move,budget:300,feet:300,cost:300},400);
   await act(subject,{...move,budget:15,feet:15,cost:15},400);
   await act(subject,{...move,mode:'other',locomotion:'fly'},400);
   await act(subject,{...move,locomotion:'swim',feet:30,cost:30},400);
   await act(subject,{...move,mode:'umbral',endsInsideObject:false},400);
   // A saved simultaneous Levitate effect must constrain this real pending Confusion behavior.
   const lifted=combat(rolled.after),liftCast={...lifted.classState.spellSaves[0].cast,id:crypto.randomUUID(),spellId:'levitate',name:'Levitate',nameEn:'Levitate',baseLevel:2,castLevel:2};
   lifted.classState.sorcerer.surge!.aerial=[{cast:liftCast,seconds:600,location:'At wall',weight:100,heightChange:20,affected:true,moves:[]}];
   const floating=await create(3,{combat_state_json:JSON.stringify(lifted)});
   await act(floating,move,400);await act(floating,{...move,locomotion:'climb'},400);await act(floating,{...move,locomotion:'fly',fixedSupport:true},400);
   const longRoute='North along the fixed wall: '+'x'.repeat(200);
   const supported=await act(floating,{...move,route:longRoute,locomotion:'climb',fixedSupport:true,basis:'Pushing against fixed support; ordinary climbing cost'});assert.equal(combat(supported.after).classState.movement!.spent,30);assert.equal(surge(supported.after).aerial![0].location,longRoute,'retain the latest full movement description');
   // The same pending own-turn behavior must use the current speed and existing shared spend.
   for(const flying of [false,true]){
    const seed=combat(rolled.after);seed.classState.movement={turn:seed.classState.turn,spent:10,dashes:[],entries:[]};
    const other=await create(18,{combat_state_json:JSON.stringify(seed),...(flying?{subclass_id:'storm-sorcery',_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level:18}],_features:[{feature_id:'storm-sorcery--wind-soul--lvl18',name:'Wind Soul'}]}:{})});
    const locomotion=flying?'fly':'walk',budget=flying?50:20;
    await act(other,{...move,locomotion,budget:budget+10,cost:budget+10,feet:budget+10},400);
    const completed=await act(other,{...move,locomotion,budget,cost:budget,feet:budget});
    assert.equal(combat(completed.after).classState.movement!.spent,flying?60:30);
    await act(other,{ability:'wild-surge-area-ended',castId,reason:'dispelled',note:'Dispel resolved after movement',resolvedAtTable:true});
    assert.equal(combat(await read(other)).classState.movement!.spent,flying?60:30,'ending Confusion does not refund movement');
   }
   // Mixed routes validate every speed transition and commit only after the last segment succeeds.
   const segment=(locomotion:string,budget:number,feet:number,cost=feet)=>({mode:'walk',locomotion,budget,feet,cost,route:'North segment '+locomotion,basis:'Recorded speed and terrain'});
   for(const flying of [false,true]){
    const mixed=await create(18,{combat_state_json:JSON.stringify(combat(rolled.after)),...(flying?{subclass_id:'storm-sorcery',_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level:18}],_features:[{feature_id:'storm-sorcery--wind-soul--lvl18',name:'Wind Soul'}]}:{})});
    const priorSegments=flying?[segment('fly',60,20),segment('walk',10,10)]:[segment('walk',30,10)];
    const final=flying?segment('fly',30,30):segment('swim',20,10,20);
    const mixedMove={...move,...final,priorSegments};
    await act(mixed,{...mixedMove,budget:final.budget+10},400);
    await act(mixed,{...mixedMove,priorSegments:[{...priorSegments[0],budget:999},...priorSegments.slice(1)]},400);
    await act(mixed,{...mixedMove,cost:final.cost+1},400);
    const done=await act(mixed,mixedMove),saved=combat(done.after),receipt=saved.classState.spellSaves[0].targets[0].confusionTurns![0].movement!;
    assert.equal(saved.classState.movement!.spent,flying?60:30);assert.equal(receipt.priorSegments!.length,priorSegments.length);
    assert.equal(saved.classState.movement!.entries.filter(e=>e.id===done.command.requestId).length,1);
    assert.equal((await req(`/characters/${mixed}/actions`,'POST',done.command)).status,200);
    const withoutLedger=structuredClone(saved);delete withoutLedger.classState.movement;assert.equal(currentMovement(withoutLedger).spent,flying?60:30);
    const copy=await create(18,{combat_state_json:JSON.stringify(saved)});assert.deepEqual(combat(await read(copy)).classState.spellSaves[0].targets[0].confusionTurns![0].movement,receipt);
    await act(copy,mixedMove,400);
   }
   const floatingMixed=await create(3,{combat_state_json:JSON.stringify(lifted)}),supportedPart={...segment('climb',30,5,10),fixedSupport:true};
   await act(floatingMixed,{...move,locomotion:'climb',fixedSupport:true,budget:20,feet:10,cost:20,priorSegments:[{...supportedPart,fixedSupport:false}]},400);
   const fixedMixed=await act(floatingMixed,{...move,locomotion:'climb',fixedSupport:true,budget:20,feet:10,cost:20,priorSegments:[supportedPart]});assert.equal(combat(fixedMixed.after).classState.movement!.spent,30);
   const moved=await act(subject,move);assert.equal((await req(`/characters/${subject}/actions`,'POST',moved.command)).status,200);
   const receipt=combat(moved.after).classState.spellSaves[0].targets[0].confusionTurns![0].movement!;
   assert.equal(receipt.cost,30);assert.equal(receipt.feet,15);assert.equal(receipt.direction,record.direction);
   assert.equal(combat(moved.after).classState.movement!.spent,30);
   const legacy=combat(moved.after);delete legacy.classState.movement;
   legacy.classState.sorcerer.umbral={id:crypto.randomUUID(),at:new Date().toISOString(),remaining:60,insideObject:false,ended:null};
   const restored=await create(18,{combat_state_json:JSON.stringify(legacy),subclass_id:'shadow-magic',_classes:[{class_id:'sorcerer',subclass_id:'shadow-magic',level:18}],_features:[{feature_id:'shadow-magic--umbral-form--lvl18',name:'Umbral Form'}]});
   await act(restored,{ability:'wild-surge-area-ended',castId,reason:'dispelled',note:'Dispel resolved',resolvedAtTable:true});
   await act(restored,{ability:'umbral-move',feet:1,route:'Through a wall after Confusion',movementAvailable:true,endsInsideObject:false},400);
   await act(subject,move,400);
  }

  await act(subject,{ability:'spell-confusion-applied',castId,index:0,behaviorId:record.id,resolvedAtTable:true});
  await act(subject,{...behavior,targetTurn:2},400);
  assert.equal(selfConfusionTurnIssue(combat(await read(subject))),ending==='dispelled'?null:'Confusion prevents actions this turn');
  if(ending==='dispelled')await act(subject,{ability:'cast-spell',spellId:'fire-bolt'});
  else await act(subject,{ability:'cast-spell',spellId:'fire-bolt'},400);
  await act(subject,{ability:'cast-spell',spellId:'shield',pool:'regular',slotLevel:1},400);
  assert.equal(combat(await read(subject)).classState.reactionUsed,false);
  if(ending==='save'){
   const repeat={ability:'spell-target-save',castId,index:0,number:2,saveAbility:'wis',result:'failed'};
   await act(subject,{...repeat,result:'passed'},400);
   await act(subject,{ability:'next-turn'});
   const due=surge(await read(subject)).areas![0].selfSaveDue!;
   assert.equal(due.saveId,state.classState.spellSaves[0].targets[0].saves[0].id);
   assert.deepEqual(readCombatState(JSON.stringify(combat(await read(subject)))).classState.sorcerer.surge!.areas![0].selfSaveDue,due);
   const repeatResult=await act(subject,repeat);
   assert.equal((await req(`/characters/${subject}/actions`,'POST',repeatResult.command)).status,200);
   assert.equal(surge(repeatResult.after).areas![0].selfSaveDue,undefined);
   const secondSave=combat(repeatResult.after).classState.spellSaves[0].targets[0].saves.at(-1)!;
   await act(subject,{ability:'spell-save-applied',castId,index:0,saveId:secondSave.id});
   await act(subject,{...repeat,number:3},400);
   await act(subject,{ability:'next-turn'});
   await act(subject,{...repeat,number:3},400);
   await act(subject,{ability:'start-own-turn'});
   await act(subject,{...repeat,number:3},400);
   await act(subject,{ability:'next-turn'});
   await act(subject,{...repeat,number:3,result:'passed'});
  }
  else if(ending==='expired')await act(subject,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});
  else await act(subject,{ability:'wild-surge-area-ended',castId,reason:'dispelled',note:'Dispelled at table',resolvedAtTable:true});
  assert.equal(selfConfusionActive(combat(await read(subject))),false);
  await act(subject,{ability:'close-spell-saves',castId,resolvedOrCancelled:true});
  await act(subject,{ability:'cast-spell',spellId:'shield',pool:'regular',slotLevel:1});
 }

 for(const [natural,miss] of [[1,false],[10,true],[10,false],[20,false]] as const){
  const subject=await create(3,{_inventory:[{equipment_id:'dagger',quantity:1},{equipment_id:'shortbow',quantity:1}]});
  await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id:source,rolls:[13]});
  await act(subject,{ability:'wild-surge-effect',id:source,area:{location:'Attack test'}});
  const castId=surge(await read(subject)).areas![0].cast.id;
  const failed=await act(subject,{ability:'spell-target-save',castId,index:0,number:1,saveAbility:'wis',result:'failed'}),saveId=combat(failed.after).classState.spellSaves[0].targets[0].saves[0].id;
  await act(subject,{ability:'spell-save-applied',castId,index:0,saveId});await turn(subject);
  const behavior=await act(subject,{ability:'spell-confusion-turn',castId,index:0,saveId,targetTurn:1,startOfTargetTurn:true,candidates:['Random A','Random B'],allCreaturesInReach:true,roll:miss?8:7});
  const entry=combat(behavior.after).classState.spellSaves[0].targets[0].confusionTurns![0],target=entry.candidates[entry.chosen!];
  const apply={ability:'spell-confusion-applied',castId,index:0,behaviorId:entry.id,resolvedAtTable:true};
  await act(subject,apply,400);
  const attack={ability:'weapon-roll',weaponId:'dagger',kind:'attack',confusion:{castId,behaviorId:entry.id,targetInReach:true},options:{delivery:'melee'},context:{attackTarget:{target,creature:true},targetNotCharmer:true},rolls:[natural]};
  await act(subject,{ability:'cast-spell',spellId:'fire-bolt'},400);
  await act(subject,{ability:'start-attack-action',source:'normal',actionAvailable:true},400);
  await act(subject,{...attack,confusion:undefined},400);
  await act(subject,{...attack,context:{attackTarget:{target:'Changed target',creature:true}}},400);
  await act(subject,{...attack,options:{delivery:'ranged'}},400);
  await act(subject,{...attack,weaponId:'shortbow',options:{delivery:'ranged'}},400);
  await act(subject,{...attack,kind:'damage',rolls:undefined,hit:true},400);
  const hit=await act(subject,attack);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',hit.command)).status,200);
  assert.equal(combat(hit.after).classState.attacks.normalUsed,true);
  assert.equal(combat(hit.after).classState.attacks.completedAction,false,'not an Attack action');
  if(natural===20){
   const edited=combat(hit.after);edited.classState.spellSaves=[];
   const response=await req(`/characters/${subject}`,'PUT',{combat_state_json:JSON.stringify(edited)});assert.equal(response.status,200,await response.clone().text());
   const kept=combat(await read(subject)).classState.spellSaves[0];assert.equal(kept.targets[0].saves[0].result,'failed');assert.equal(kept.targets[0].confusionTurns![0].strike!.attackId,hit.command.requestId);
  }
  const snapshot=readCombatState(hit.after.combat_state_json);snapshot.history=[];
  const strike=snapshot.classState.spellSaves[0].targets[0].confusionTurns![0].strike!;
  assert.equal(recordedMarkAttack(snapshot,strike.attackId!)!.target,target,'target evidence outlives display history');
  await act(subject,attack,400);
  if(natural===1){await act(subject,{...attack,kind:'damage',rolls:undefined,hit:true},400);await act(subject,apply);}
  else if(miss){await act(subject,{...apply,attackMiss:true});}
  else{
   const damage={...attack,kind:'damage',rolls:undefined,hit:true,options:{delivery:'melee',critical:natural===20}};
   if(natural===20){await act(subject,{...apply,attackMiss:true},400);await act(subject,{...damage,options:{delivery:'melee'}},400);}
   await act(subject,{...damage,weaponId:'unarmed-strike'},400);
   const dealt=await act(subject,damage);assert.ok(combat(dealt.after).classState.spellSaves[0].targets[0].confusionTurns![0].damageTotal!>=1);
   await act(subject,damage,400);await act(subject,apply);
  }
  await act(subject,attack,400);await act(subject,{ability:'cast-spell',spellId:'fire-bolt'},400);
  await act(subject,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});
 }

 for(const standing of [true,false]){
  const subject=await create(3);await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id:source,rolls:[19]});await act(subject,{ability:'wild-surge-effect',id:source,area:{location:'Self Grease',casterStandingInGrease:standing}});
  const castId=surge(await read(subject)).areas![0].cast.id;
  if(!standing){
   assert.equal(surge(await read(subject)).areas![0].selfTargetIndex,null);
   await act(subject,{ability:'spell-save-add-target',castId,name:'Other creature',eligibleTarget:true});
   const external=await act(subject,{ability:'spell-target-save',castId,index:0,number:1,saveAbility:'dex',result:'failed'});
   assert.equal(combat(external.after).selfEffects.some(e=>e.conditions.includes('prone')),false);
   await act(subject,{ability:'spell-save-add-target',castId,name:'Wild Surge acceptance',selfTarget:true,eligibleTarget:true});
  }
  const index=standing?0:1;assert.equal(surge(await read(subject)).areas![0].selfTargetIndex,index);
  await act(subject,{ability:'spell-save-add-target',castId,name:'Wild Surge acceptance',selfTarget:true,eligibleTarget:true},400);
  const renamed=await req(`/characters/${subject}`,'PUT',{name:'Renamed grease caster'});assert.equal(renamed.status,200);
  const failed=await act(subject,{ability:'spell-target-save',castId,index,number:1,saveAbility:'dex',result:'failed'}),save=combat(failed.after).classState.spellSaves[0].targets[index].saves[0];
  assert.equal(save.selfConsequence,'prone');assert.equal(combat(failed.after).selfEffects.filter(e=>e.conditions.includes('prone')).length,1);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',failed.command)).status,200);
  await act(subject,{ability:'close-spell-saves',castId,resolvedOrCancelled:true},400);
  const attack={ability:'weapon-roll',weaponId:'unarmed-strike',kind:'attack',options:{},context:{targetNotCharmer:true}};
  await act(subject,{...attack,rolls:[10]},400);const hit=await act(subject,{...attack,rolls:[10,12]});assert.equal(combat(hit.after).history[0].mode,'disadvantage');
  await act(subject,{ability:'spell-save-applied',castId,index,saveId:save.id});
  await act(subject,{ability:'spell-target-save',castId,index,number:2,saveAbility:'dex',result:'failed'},400);
  await act(subject,{ability:'spell-grease-position',castId,position:'entered',positionConfirmed:true},400);
  await act(subject,{ability:'next-turn'});
  const second=await act(subject,{ability:'spell-target-save',castId,index,number:2,saveAbility:'dex',result:'failed'}),save2=combat(second.after).classState.spellSaves[0].targets[index].saves.at(-1)!;
  assert.equal(save2.selfConsequence,'already-prone');assert.equal(combat(second.after).selfEffects.filter(e=>e.conditions.includes('prone')).length,1);
  await act(subject,{ability:'spell-save-applied',castId,index,saveId:save2.id});
  assert.equal(save2.greaseTrigger,'turn-end');
  await act(subject,{ability:'spell-target-save',castId,index,number:3,saveAbility:'dex',result:'passed'},400);
  await act(subject,{ability:'next-turn'});
  await act(subject,{ability:'spell-target-save',castId,index,number:3,saveAbility:'dex',result:'passed'},400);
  await act(subject,{ability:'spell-grease-position',castId,position:'left',positionConfirmed:true});
  await act(subject,{ability:'spell-grease-position',castId,position:'entered',positionConfirmed:true});
  const entrySave=await act(subject,{ability:'spell-target-save',castId,index,number:3,saveAbility:'dex',result:'passed'});
  assert.equal(combat(entrySave.after).classState.spellSaves[0].targets[index].saves.at(-1)!.greaseTrigger,'entered');
  if(!standing){
   const old=combat(entrySave.after);old.selfEffects=[];const oldArea=old.classState.sorcerer.surge!.areas![0];oldArea.selfTargetIndex=undefined;oldArea.greaseSelf=undefined;
   const legacy=await create(3,{combat_state_json:JSON.stringify(old)}),last=old.classState.spellSaves[0].targets[index].saves.at(-1)!;
   await act(legacy,{ability:'spell-save-applied',castId,index,saveId:last.id});
   await act(legacy,{ability:'spell-grease-identify-self',castId,index,targetIsSelf:true,inside:false,positionConfirmed:true});
   assert.equal(combat(await read(legacy)).selfEffects.length,0,'linking legacy identity does not replay previous falls');
   await act(legacy,{ability:'spell-grease-identify-self',castId,index,targetIsSelf:true,inside:true,positionConfirmed:true},400);
   await act(legacy,{ability:'start-own-turn'});await act(legacy,{ability:'next-turn'});
   assert.equal(surge(await read(legacy)).areas![0].greaseSelf!.events.length,0,'ending a turn outside grants no save');
   await act(legacy,{ability:'spell-target-save',castId,index,number:4,saveAbility:'dex',result:'failed'},400);
   await act(legacy,{ability:'spell-grease-position',castId,position:'entered',positionConfirmed:true});
   await act(legacy,{ability:'spell-grease-position',castId,position:'left',positionConfirmed:true});
   await act(legacy,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});
   const deferred=await act(legacy,{ability:'spell-target-save',castId,index,number:4,saveAbility:'dex',result:'failed'});
   assert.equal(combat(deferred.after).selfEffects.length,1,'record the entry that occurred before the area ended');
   const result=combat(deferred.after).classState.spellSaves[0].targets[index].saves.at(-1)!;assert.equal(result.greaseTrigger,'entered');
   await act(legacy,{ability:'spell-save-applied',castId,index,saveId:result.id});
   await act(legacy,{ability:'spell-target-save',castId,index,number:5,saveAbility:'dex',result:'failed'},400);
  }

  assert.equal(combat(await read(subject)).selfEffects.filter(e=>e.conditions.includes('prone')).length,1);
  await act(subject,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});
  await act(subject,{ability:'close-spell-saves',castId,resolvedOrCancelled:true});
  const effect=combat(await read(subject)).selfEffects.find(e=>e.conditions.includes('prone'))!;assert.equal(effect.expiry,null);assert.equal(effect.fromSpell,false);
  await act(subject,{ability:'end-self-effect',effectId:effect.id});assert.equal(combat(await read(subject)).selfEffects.some(e=>e.conditions.includes('prone')),false);
 }

 for(const [percentile,spellId,level,seconds] of [[13,'confusion',4,60],[14,'confusion',4,60],[19,'grease',1,60],[20,'grease',1,60],[63,'fog-cloud',1,3600],[64,'fog-cloud',1,3600]] as const){
  const seed=readCombatState(null);seed.concentration='Existing concentration';seed.classState.sorcerer.surge={records:[],nextSave:{sourceId:crypto.randomUUID(),seconds:60},nextDamage:{sourceId:crypto.randomUUID(),seconds:60}};
  const subject=await create(3,{combat_state_json:JSON.stringify(seed)});await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;
  await act(subject,{ability:'wild-surge-roll',id:source,rolls:[percentile]});
  const selection={ability:'wild-surge-effect',id:source,area:{location:'Bridge center',casterStandingInGrease:percentile!==20}};
  await act(subject,{...selection,area:undefined},400);const before=await read(subject),done=await act(subject,selection),after=combat(done.after),area=surge(done.after).areas![0];
  assert.equal(area.cast.spellId,spellId);assert.equal(area.cast.castLevel,level);assert.equal(area.seconds,seconds);assert.equal(area.location,'Bridge center');assert.equal(area.cast.pool,null);assert.equal(area.cast.metamagic,null);assert.equal(area.cast.effective.concentration,false);assert.equal(after.concentration,'Existing concentration');
  assert.equal(done.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(done.after.feature_resources_json,before.feature_resources_json);assert.deepEqual(after.classState.attacks,combat(before).classState.attacks);
  assert.equal(surge(done.after).nextDamage!.seconds,60);assert.equal(surge(done.after).nextSave!.seconds,spellId==='fog-cloud'?60:0);assert.equal(!!area.cast.surgeSaveId,spellId!=='fog-cloud');
  assert.equal((await req(`/characters/${subject}/actions`,'POST',done.command)).status,200);await act(subject,selection,400);
  const save=after.classState.spellSaves.find(s=>s.cast.id===area.cast.id);
  if(spellId==='fog-cloud')assert.equal(save,undefined);
  else{
   assert.ok(save);assert.equal(save.profile.ability,spellId==='grease'?'dex':'wis');assert.equal(save.targets.length,percentile===20?0:1);
   if(spellId==='confusion'){
    const immune=await act(subject,{ability:'spell-target-save',castId:area.cast.id,index:0,number:1,saveAbility:'wis',result:'immune'});
    const immuneSave=combat(immune.after).classState.spellSaves.find(s=>s.cast.id===area.cast.id)!.targets[0].saves[0];
    await act(subject,{ability:'spell-save-applied',castId:area.cast.id,index:0,saveId:immuneSave.id});
    await act(subject,{ability:'spell-target-save',castId:area.cast.id,index:0,number:2,saveAbility:'wis',result:'failed',resolvedWithRequiredMode:true},400);
   }

   await act(subject,{ability:'spell-save-add-target',castId:area.cast.id,name:'Nearby creature',eligibleTarget:true});
   const index=save.targets.length;
   const saved=await act(subject,{ability:'spell-target-save',castId:area.cast.id,index,number:1,saveAbility:save.profile.ability,result:'failed',resolvedWithRequiredMode:true});
   if(spellId==='confusion')assert.equal(selfConfusionActive(combat(saved.after)),false,'another creature does not block caster reactions');
   const result=combat(saved.after).classState.spellSaves.find(s=>s.cast.id===area.cast.id)!.targets[index].saves[0];
   await act(subject,{ability:'spell-save-applied',castId:area.cast.id,index,saveId:result.id,note:'Applied target effect'});
   if(spellId==='confusion'){
    const baseBehavior={ability:'spell-confusion-turn',castId:area.cast.id,index,saveId:result.id,startOfTargetTurn:true,allCreaturesInReach:true,candidates:['Near A','Near B']};
    await act(subject,{...baseBehavior,targetTurn:2,roll:1},400);
    await act(subject,{...baseBehavior,targetTurn:1,roll:11},400);
    await act(subject,{...baseBehavior,targetTurn:1,roll:2,direction:1},400);
    await act(subject,{...baseBehavior,targetTurn:1,roll:7,candidates:['Same','same']},400);
    for(const [i,roll] of [1,2,6,7,8,9,10].entries()){
     const selection={...baseBehavior,targetTurn:i+1,roll,direction:roll===1?4:undefined,candidates:roll===8?[]:baseBehavior.candidates};
     const behavior=await act(subject,selection),entry=combat(behavior.after).classState.spellSaves.find(s=>s.cast.id===area.cast.id)!.targets[index].confusionTurns!.at(-1)!;
     if(roll===1)assert.equal(confusionTurnSchema.safeParse({...entry,direction:null}).success,false);
     assert.equal(entry.roll,roll);assert.equal(entry.direction,roll===1?4:null);assert.equal(entry.behavior,roll===1?'wander':roll<=6||roll===8?'idle':roll===7?'attack':'normal');
     if(roll===7)assert.ok(entry.chosen===0||entry.chosen===1);
     assert.equal((await req(`/characters/${subject}/actions`,'POST',behavior.command)).status,200);await act(subject,selection,400);
     await act(subject,{...baseBehavior,targetTurn:i+2,roll:9},400);
     await act(subject,{ability:'spell-confusion-applied',castId:area.cast.id,index,behaviorId:entry.id,resolvedAtTable:true});
     await act(subject,selection,400);
    }
   }
   const second=await act(subject,{ability:'spell-target-save',castId:area.cast.id,index,number:2,saveAbility:save.profile.ability,result:'passed',resolvedWithRequiredMode:true,note:'Next qualifying save'});
   const secondSave=combat(second.after).classState.spellSaves.find(s=>s.cast.id===area.cast.id)!.targets[index].saves.at(-1)!;
   await act(subject,{ability:'spell-save-applied',castId:area.cast.id,index,saveId:secondSave.id});
   if(spellId==='confusion')await act(subject,{ability:'spell-target-save',castId:area.cast.id,index,number:3,saveAbility:'wis',result:'failed',resolvedWithRequiredMode:true},400);
   if(spellId==='confusion')await act(subject,{ability:'spell-confusion-turn',castId:area.cast.id,index,saveId:secondSave.id,targetTurn:8,startOfTargetTurn:true,allCreaturesInReach:true,candidates:[],roll:9},400);

  }
  const doc=await(await req(`/characters/${subject}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).areas,surge(await read(subject)).areas);assert.deepEqual(combat(imported).classState.spellSaves,combat(await read(subject)).classState.spellSaves);
  const ending={ability:'wild-surge-area-ended',castId:area.cast.id,reason:'wind',windMph:10,note:'Wind dispersed cloud',resolvedAtTable:true};
  if(spellId==='fog-cloud'){
   await act(subject,{...ending,windMph:9},400);await act(subject,{...ending,windMph:undefined},400);const ended=await act(subject,ending);assert.equal(surge(ended.after).areas![0].seconds,0);assert.equal(surge(ended.after).areas![0].ending!.id,ended.command.requestId);await act(subject,ending,400);
  }else{await act(subject,ending,400);await act(subject,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});assert.equal(surge(await read(subject)).areas![0].seconds,0);}
  if(spellId==='grease'){
   const targets=combat(await read(subject)).classState.spellSaves.find(s=>s.cast.id===area.cast.id)!.targets;
   await act(subject,{ability:'spell-target-save',castId:area.cast.id,index:targets.length-1,number:3,saveAbility:'dex',result:'failed',resolvedWithRequiredMode:true},400);
  }
  await turn(imported.id);assert.equal(surge(await read(imported.id)).areas![0].seconds,seconds-6);
  await req(`/characters/${imported.id}/actions`,'POST',{type:'takeDamage',amount:100});
  await act(imported.id,{...ending,reason:'dispelled',windMph:undefined,note:'Dispel Magic resolved'});assert.equal(surge(await read(imported.id)).areas![0].seconds,0);
 }
 console.log('PASS surge areas API: six table results, fixed levels/durations, preserved fees/actions/concentration, save sessions including empty ground area, wind validation, timeout, unconscious endings, replay and portability');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
