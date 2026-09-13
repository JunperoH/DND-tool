import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);return id;}



const surge=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.surge!;
async function cast(id:number){await act(id,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});return surge(await read(id)).window!.castId;}
const check=(castId:string,extra={})=>({ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1,...extra});
try{
 for(const roll of [31,32]){
  const subject=await create(3);await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id:source,rolls:[roll]});
  const own=roll===31;if(!own)await act(subject,{ability:'next-turn'});
  const choice={plane:'Material',location:'Bridge center',transportedInScene:true},selection={ability:'wild-surge-effect',id:source,astral:choice};
  await act(subject,{...selection,astral:undefined},400);await act(subject,{...selection,astral:{...choice,location:''}},400);
  const before=await read(subject),done=await act(subject,selection),r=surge(done.after).astral![0];
  assert.deepEqual(surge(done.after).planarPosition,{plane:'Astral',location:null,eventId:done.command.requestId,reason:'astral-departure'});
  assert.equal(r.ownEnds,own?2:1);assert.equal(done.after.spell_slots_used_json,before.spell_slots_used_json);assert.deepEqual(combat(done.after).classState.attacks,combat(before).classState.attacks);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',done.command)).status,200);await act(subject,selection,400);
  const ret={ability:'wild-surge-astral-return',id:r.id,location:r.location,originalOccupied:false,nearestUnoccupied:true,returnedInScene:true};await act(subject,ret,400);
  if(own)await act(subject,{ability:'next-turn'});
  assert.equal(surge(await read(subject)).astral![0].ownEnds,1);
  await act(subject,{ability:'next-turn'});assert.equal(surge(await read(subject)).astral![0].ownEnds,1,'other creature turns do not advance return');
  await act(subject,{ability:'start-own-turn'});assert.equal(surge(await read(subject)).astral![0].ownEnds,1,'start is not return time');await act(subject,ret,400);
  const doc=await(await req(`/characters/${subject}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).astral,surge(await read(subject)).astral);assert.deepEqual(surge(imported).planarPosition,surge(await read(subject)).planarPosition);
  await act(subject,{ability:'next-turn'});assert.equal(surge(await read(subject)).astral![0].ownEnds,0);
  await act(subject,{...ret,location:'Another location'},400);await act(subject,{...ret,originalOccupied:true},400);
  await req(`/characters/${subject}/actions`,'POST',{type:'takeDamage',amount:100});
  const returned=await act(subject,own?ret:{...ret,location:'Nearest free square',originalOccupied:true});assert.equal(surge(returned.after).astral![0].returned!.id,returned.command.requestId);
  assert.equal(surge(returned.after).planarPosition!.plane,'Material');assert.equal(surge(returned.after).planarPosition!.location,own?r.location:'Nearest free square');
  await act(subject,ret,400);
 }

 for(const plane of ['星界','Astral Plane','  ASTRAL  ']){
  const subject=await create(5);
  async function depart(origin:string,location:string){await act(subject,check(await cast(subject)));const id=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id,rolls:[31]});const selection={ability:'wild-surge-effect',id,astral:{plane:origin,location,transportedInScene:true}};if(origin!=='Material')await act(subject,{...selection,astral:{...selection.astral,plane:'Material'}},400);return act(subject,selection);}
  const first=await depart('Material','Bridge'),older=surge(first.after).astral![0];await act(subject,{ability:'next-turn'});await act(subject,{ability:'start-own-turn'});const second=await depart(plane,'Astral island'),newer=surge(second.after).astral![0];assert.equal(surge(second.after).planarPosition!.plane,'Astral');
  const forged=combat(second.after);forged.classState.sorcerer.surge!.planarPosition!.plane='Forged plane';const edit=await req(`/characters/${subject}`,'PUT',{combat_state_json:JSON.stringify(forged)});assert.equal(edit.status,200);assert.equal(surge(await read(subject)).planarPosition!.plane,'Astral');
  await act(subject,{ability:'next-turn'});await act(subject,{ability:'wild-surge-astral-return',id:older.id,location:'Bridge',originalOccupied:false,nearestUnoccupied:true,returnedInScene:true});assert.equal(surge(await read(subject)).planarPosition!.plane,'Material');assert.equal(surge(await read(subject)).astral!.find(r=>r.id===newer.id)!.ownEnds,1);
  await act(subject,{ability:'start-own-turn'});await act(subject,{ability:'next-turn'});await act(subject,{ability:'wild-surge-astral-return',id:newer.id,location:'Astral island',originalOccupied:false,nearestUnoccupied:true,returnedInScene:true});assert.equal(surge(await read(subject)).planarPosition!.plane,'Astral');assert.equal(surge(await read(subject)).planarPosition!.location,'Astral island');
 }


 for(const roll of [29,43]){
  const subject=await create(5);await act(subject,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});await act(subject,check(surge(await read(subject)).window!.castId));const liftSource=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id:liftSource,rolls:[45]});await act(subject,{ability:'wild-surge-effect',id:liftSource,levitate:{weight:180,rise:10,location:'Original bridge',spaceConfirmed:true}});await act(subject,{ability:'next-turn'});await act(subject,{ability:'start-own-turn'});await act(subject,check(await cast(subject)));let source=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id:source,rolls:[31]});await act(subject,{ability:'wild-surge-effect',id:source,astral:{plane:'Material',location:'Original bridge',transportedInScene:true}});const anchor=surge(await read(subject)).astral![0];
  await act(subject,{ability:'next-turn'});await act(subject,{ability:'start-own-turn'});await act(subject,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});await act(subject,check(surge(await read(subject)).window!.castId));source=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id:source,rolls:[roll]});if(roll===43)await act(subject,{ability:'wild-surge-effect',id:source});
  const teleport=(destinationPlane?:string)=>roll===29?{ability:'wild-surge-effect',id:source,relocation:{from:'Astral arrival',to:'Astral balcony',feet:20,destinationPlane,destinationVisibleUnoccupied:true}}:{ability:'wild-surge-teleport',sourceId:source,from:'Astral arrival',to:'Astral balcony',feet:20,destinationPlane,destinationConfirmed:true};
  await act(subject,teleport(),400);await act(subject,teleport('Material'),400);const moved=await act(subject,teleport('星界'));assert.deepEqual(surge(moved.after).planarPosition,{plane:'Astral',location:'Astral balcony',eventId:moved.command.requestId,reason:'local-teleport'});assert.equal(surge(moved.after).astral![0].location,'Original bridge');assert.equal(surge(moved.after).aerial![0].location,'Astral balcony');assert.equal((roll===29?surge(moved.after).relocation:surge(moved.after).teleport!.last)!.plane,'Astral');assert.equal((await req(`/characters/${subject}/actions`,'POST',moved.command)).status,200);
  const doc=await(await req(`/characters/${subject}/export`)).json(),copy=await(await req('/characters/import','POST',doc)).json();ids.push(copy.id);assert.deepEqual(surge(copy).planarPosition,surge(moved.after).planarPosition);
  await act(subject,{ability:'next-turn'});await act(subject,{ability:'wild-surge-astral-return',id:anchor.id,location:'Original bridge',originalOccupied:false,nearestUnoccupied:true,returnedInScene:true});assert.equal(surge(await read(subject)).planarPosition!.location,'Original bridge');assert.equal(surge(await read(subject)).planarPosition!.plane,'Material');const returnedLift=surge(await read(subject)).aerial![0];assert.equal(returnedLift.location,'Original bridge');assert.equal(returnedLift.heightChange,10);assert.equal(returnedLift.settled,undefined);assert.ok(returnedLift.seconds>0);
 }


 const walker=await create(18,{_features:[{feature_id:'wild-magic--wild-magic-surge--lvl1',name:'Surge'}]});await act(walker,check(await cast(walker)));const walkSource=surge(await read(walker)).records[0].id;await act(walker,{ability:'wild-surge-roll',id:walkSource,rolls:[31]});await act(walker,{ability:'wild-surge-effect',id:walkSource,astral:{plane:'Material',location:'Old bridge',transportedInScene:true}});const returnId=surge(await read(walker)).astral![0].id;
 const changed=await req(`/characters/${walker}`,'PUT',{subclass_id:'shadow-magic',_classes:[{class_id:'sorcerer',subclass_id:'shadow-magic',level:18}],_features:[{feature_id:'shadow-magic--shadow-walk--lvl14',name:'Shadow Walk'}]});assert.equal(changed.status,200,await changed.clone().text());await act(walker,{ability:'next-turn'});await act(walker,{ability:'start-own-turn'});
 const walk={ability:'shadow-walk',from:'Astral shadow',to:'Astral arch',feet:120,originLight:'dim',destinationLight:'darkness',destinationVisibleUnoccupied:true};await act(walker,walk,400);await act(walker,{...walk,destinationPlane:'Material'},400);const walked=await act(walker,{...walk,destinationPlane:'Astral Plane'});assert.equal(surge(walked.after).planarPosition!.location,'Astral arch');assert.equal(combat(walked.after).classState.sorcerer.shadowWalk!.plane,'Astral');assert.equal(surge(walked.after).astral![0].location,'Old bridge');assert.equal((await req(`/characters/${walker}/actions`,'POST',walked.command)).status,200);await act(walker,{ability:'next-turn'});await act(walker,{ability:'wild-surge-astral-return',id:returnId,location:'Old bridge',originalOccupied:false,nearestUnoccupied:true,returnedInScene:true});assert.equal(surge(await read(walker)).planarPosition!.plane,'Material');
 console.log('PASS Astral surge API: both entries, own/off-turn timing, no early return, destination gates, replay, persistence and unconscious return');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
