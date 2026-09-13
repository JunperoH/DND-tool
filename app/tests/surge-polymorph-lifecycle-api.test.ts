import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200,finalize=true){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);assert.equal(r.status,status,await r.clone().text());let after=await read(id);const pending=combat(after).classState.sorcerer.surge?.polymorphs?.find(r=>r.outcome==='pending-save');if(status===200&&finalize&&pending){after=(await act(id,{ability:'wild-surge-polymorph-resolve',castId:pending.cast.id,rollId:pending.save!.id},200,false)).after;}if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function pending(roll:number,spellId='misty-step'){const r=await req('/characters','POST',{name:'Sheep acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:3,max_hp:30,current_hp:21,ability_scores_json:JSON.stringify({str:14,dex:14,con:14,int:10,wis:10,cha:18}),_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:3}],_features:['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}],_spells:['misty-step','invisibility','shield','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;ids.push(id);
 await act(id,{ability:'cast-spell',spellId,pool:'regular',slotLevel:2});const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;
 await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;
 await act(id,{ability:'wild-surge-roll',id:source,rolls:[roll]});return {id,source};}
const choice={componentsAvailable:true,shapechanger:false,rolls:[1]};
async function runtime(id:number,body:unknown,status=200){const r=await req(`/characters/${id}/actions`,'POST',body);assert.equal(r.status,status,await r.clone().text());return read(id);}
async function sheep(){const p=await pending(77);await act(p.id,{ability:'wild-surge-effect',id:p.source,polymorph:choice});return p.id;}
try{
 const healed=await sheep();
 await runtime(healed,{type:'gainTempHp',amount:5});
 await runtime(healed,{type:'takeDamage',amount:6});
 assert.equal(combat(await read(healed)).classState.polymorph!.currentHp,2);
 assert.equal((await read(healed)).temp_hp,0);assert.equal((await read(healed)).current_hp,21);
 await runtime(healed,{type:'heal',amount:50});assert.equal(combat(await read(healed)).classState.polymorph!.currentHp,3);
 await runtime(healed,{type:'spendHitDie',classId:'sorcerer',roll:3},400);
 await runtime(healed,{type:'gainTempHp',amount:7});
 const castId=combat(await read(healed)).classState.sorcerer.surge!.polymorphs![0].cast.id;
 await act(healed,{ability:'wild-surge-polymorph-dispelled',castId,dispelResolved:true});
 assert.equal((await read(healed)).current_hp,21);assert.equal((await read(healed)).temp_hp,7,'unspent temporary HP survives reversion');
 for(const type of ['shortRest','longRest']){
  const id=await sheep(),before=await read(id);await runtime(id,{type});const after=await read(id),c=combat(after);
  assert.equal(c.classState.polymorph,undefined);assert.equal(after.current_hp,type==='shortRest'?21:30);
  assert.equal(c.classState.sorcerer.surge!.polymorphs![0].outcome,'transformed');
  if(type==='shortRest')assert.equal(after.spell_slots_used_json,before.spell_slots_used_json);
 }
 const sleeping=await sheep();await act(sleeping,{ability:'apply-self-effect',name:'Magical sleep',kind:'spell',conditions:['unconscious']});
 assert.equal(combat(await read(sleeping)).classState.polymorph!.currentHp,3,'unconsciousness does not end Polymorph');
 await act(sleeping,{ability:'wild-surge-time',seconds:3600,elapsedInGame:true});
 assert.equal(combat(await read(sleeping)).classState.polymorph,undefined);assert.equal((await read(sleeping)).current_hp,21);
 assert(combat(await read(sleeping)).selfEffects.some(e=>e.conditions.includes('unconscious')),'reversion does not cure external sleep');
 for(const [amount,status] of [[24,'dying'],[54,'dead']] as const){
  const id=await sheep();await runtime(id,{type:'takeDamage',amount});const after=await read(id);
  assert.equal(after.life_status,status);assert.equal(after.current_hp,0);assert.equal(combat(after).classState.polymorph,undefined);
  assert.equal(combat(after).classState.sorcerer.surge!.polymorphs![0].outcome,'transformed');
 }
 const lost=await sheep(),before=await read(lost),form=combat(before).classState.polymorph;
 const changed=await req(`/characters/${lost}`,'PUT',{class_id:'fighter',subclass_id:null,_classes:[{class_id:'fighter',level:3}],_features:[]});assert.equal(changed.status,200,await changed.clone().text());
 assert.deepEqual(combat(await read(lost)).classState.polymorph,form,'loss of casting source does not undo an already cast spell');
 await act(lost,{ability:'wild-surge-time',seconds:3600,elapsedInGame:true});assert.equal(combat(await read(lost)).classState.polymorph,undefined);assert.equal((await read(lost)).current_hp,21);
 console.log('PASS actual Surge Polymorph lifecycle: healing, temporary HP, own hit dice rejection, rests, unconsciousness, lethal overflow and source loss');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
