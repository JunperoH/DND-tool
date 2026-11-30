import { assertHttpStatus } from './http-test-response.js';
import {surgeFlightSpeed} from '../shared/surge-flight.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Wild Surge acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','flexible-casting-creating-spell-slots','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step','shield'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const surge=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.surge!;
async function cast(id:number){await act(id,{ability:'cast-spell',spellId:'misty-step',pool:'regular',slotLevel:2});return surge(await read(id)).window!.castId;}
const check=(castId:string,extra={})=>({ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1,...extra});
try{
 for(const [roll,targetRoll,willing] of [[87,1,true],[88,2,true],[87,2,false]] as const){
  const subject=await create(3);await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id:source,rolls:[roll]});
  const candidates=[{name:'Self',self:true,feet:0,willing:true},{name:'Companion',self:false,feet:60,willing}],flight={candidates,targetRoll,allCreaturesInRange:true},selection={ability:'wild-surge-effect',id:source,flight};
  await act(subject,{...selection,flight:undefined},400);await act(subject,{...selection,flight:{...flight,allCreaturesInRange:false}},400);await act(subject,{...selection,flight:{...flight,targetRoll:3}},400);await act(subject,{...selection,flight:{...flight,candidates:[{...candidates[0],feet:1},candidates[1]]}},400);
  await act(subject,{...selection,flight:{...flight,candidates:[candidates[0],{...candidates[1],name:'Wild Surge acceptance'}]}},400);
  const before=await read(subject),result=await act(subject,selection),entry=surge(result.after).flights![0];
  assert.equal(entry.targetRoll,targetRoll);assert.equal(entry.affected,willing);assert.equal(entry.seconds,willing?600:0);assert.equal(entry.cast.castLevel,3);assert.equal(entry.cast.effective.concentration,false);assert.equal(entry.cast.pool,null);
  assert.equal(result.after.spell_slots_used_json,before.spell_slots_used_json);assert.equal(result.after.feature_resources_json,before.feature_resources_json);assert.deepEqual(combat(result.after).classState.attacks,combat(before).classState.attacks);
  assert.equal(surgeFlightSpeed(result.after,combat(result.after)),targetRoll===1?60:null);
  assert.equal((await req(`/characters/${subject}/actions`,'POST',result.command)).status,200);await act(subject,selection,400);
  const doc=await(await req(`/characters/${subject}/export`)).json(),imported=await(await req('/characters/import','POST',doc)).json();ids.push(imported.id);assert.deepEqual(surge(imported).flights,[entry]);
  const applied={ability:'wild-surge-flight-applied',castId:entry.cast.id,appliedOnTarget:true};await act(subject,applied,targetRoll===2&&willing?200:400);await act(subject,applied,400);
  const land={ability:'wild-surge-flight-land',castId:entry.cast.id,outcome:'fall',note:'Landed on bridge',distance:20,rolls:targetRoll===1?[3,4]:undefined,resolvedInScene:true};await act(subject,land,400);
  if(!willing)continue;
  const restrained=combat(result.after);restrained.selfEffects.push({id:'flight-test',name:'Restrained',nameEn:'Restrained',kind:'other',fromSpell:false,conditions:['restrained'],expiry:null});if(targetRoll===1)assert.equal(surgeFlightSpeed(result.after,restrained),0);
  await act(subject,{ability:'wild-surge-time',seconds:600,elapsedInGame:true});assert.equal(surge(await read(subject)).flights![0].ended,'expired');
  if(targetRoll===1)await act(subject,{...land,rolls:[3]},400);else await act(subject,{...land,rolls:[3,4]},400);
  const landed=await act(subject,land);assert.equal(landed.after.current_hp,before.current_hp-(targetRoll===1?7:0));assert.equal(surge(landed.after).flights![0].landing!.damage,targetRoll===1?7:0);assert.equal(combat(landed.after).selfEffects.some(e=>e.conditions.includes('prone')),targetRoll===1);await act(subject,land,400);
  await req(`/characters/${imported.id}/actions`,'POST',{type:'takeDamage',amount:100});
  await act(imported.id,{ability:'wild-surge-flight-dispelled',castId:entry.cast.id,dispelResolved:true});await act(imported.id,{...land,outcome:'supported',note:'Caught by companion',distance:0,rolls:undefined});
 }
 const subject=await create(3);await act(subject,check(await cast(subject)));const source=surge(await read(subject)).records[0].id;await act(subject,{ability:'wild-surge-roll',id:source,rolls:[88]});await act(subject,{ability:'wild-surge-effect',id:source,flight:{candidates:[{name:'Self',self:true,feet:0,willing:true}],allCreaturesInRange:true}});assert.equal(surge(await read(subject)).flights![0].targetRoll,1);

 const flightEntry=surge(await read(subject)).flights![0];
 for(const mode of ['concentration','zero','cap','overlap','levitate','resistance','slow'] as const){
  const seed=readCombatState(null),entry=structuredClone(flightEntry);entry.seconds=0;entry.ended='expired';
  seed.classState.sorcerer.surge={records:[],flights:[entry]};
  if(mode==='concentration')seed.concentration='Existing focus';
  if(mode==='resistance')seed.classState.sorcerer.surge.resistance={sourceId:crypto.randomUUID(),seconds:60};
  if(mode==='overlap')seed.classState.sorcerer.surge.flights.push({...structuredClone(flightEntry),cast:{...flightEntry.cast,id:crypto.randomUUID()},seconds:600});
  if(mode==='levitate')seed.classState.sorcerer.surge.aerial=[{cast:{...entry.cast,spellId:'levitate',baseLevel:2,castLevel:2},seconds:600,location:'Above bridge',weight:100,heightChange:20,affected:true,moves:[]}];
  const extra=mode==='slow'?{_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3},{class_id:'monk',level:4}],level:7,_features:[{feature_id:'slow-fall',name:'Slow Fall'}]}:{};
  const id=await create(3,{combat_state_json:JSON.stringify(seed),...extra});
  const landed={ability:'wild-surge-flight-land',castId:entry.cast.id,outcome:'fall',note:'Bridge ground',distance:mode==='zero'?9:mode==='cap'?1000:20,rolls:mode==='zero'?[]:mode==='cap'?Array(20).fill(1):[3,4],slowFall:mode==='slow',resolvedInScene:true};
  if(mode==='overlap'||mode==='levitate'){await act(id,landed,400);await act(id,{...landed,outcome:'supported',distance:0,rolls:undefined});continue;}
  if(mode!=='slow'&&mode!=='zero')await act(id,{...landed,slowFall:true},400);
  const after=(await act(id,landed)).after,expected=mode==='zero'||mode==='slow'?0:mode==='cap'?20:mode==='resistance'?3:7;
  assert.equal(after.current_hp,100-expected,mode);assert.equal(combat(after).selfEffects.some(e=>e.conditions.includes('prone')),expected>0,mode);
  if(mode==='concentration'){assert.equal(combat(after).concentration,'Existing focus');assert.equal(combat(after).classState.concentrationChecks[0].damage,7);}
  if(mode==='slow')assert.equal(combat(after).classState.reactionUsed,true);
 }
 console.log('PASS surge Fly API: full candidates, random target, willingness, fixed casting, no fees, speed, expiry, damage, prone, replay and persistence');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
