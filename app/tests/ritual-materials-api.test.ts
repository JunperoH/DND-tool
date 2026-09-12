import assert from 'node:assert/strict';
import { readCombatState } from '../shared/combat.js';
import { RITUAL_MATERIALS } from '../shared/ritual-materials.js';
import type { ClassCombatSelection } from '../shared/class-combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated test stack');
const ids:number[]=[];
const req=(path:string,method='GET',body?:unknown)=>fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(record:{combat_state_json:string})=>readCombatState(record.combat_state_json);
const latest=(record:{combat_state_json:string})=>combat(record).classState.wizardRituals[0];
async function action(id:number,selection:ClassCombatSelection,status=200){const before=await read(id),command={type:'resolveClassAction',requestId:crypto.randomUUID(),expectedRevision:before.revision,selection};const response=await req(`/characters/${id}/actions`,'POST',command);assert.equal(response.status,status,await response.clone().text());
 if(status!==200){const after=await read(id);for(const field of ['revision','combat_state_json','gold','spell_slots_used_json'])assert.equal(after[field],before[field],field);assert.deepEqual(after.inventory,before.inventory);}
 return {record:await response.json(),command};}
async function put(id:number,body:unknown){const response=await req(`/characters/${id}`,'PUT',body);assert.equal(response.status,200,await response.clone().text());return read(id);}
async function runtime(id:number,body:unknown){const response=await req(`/characters/${id}/actions`,'POST',body);assert.equal(response.status,200,await response.clone().text());return read(id);}
async function create(){const response=await req('/characters','POST',{name:'Ritual material acceptance',race_id:'human',class_id:'wizard',level:7,max_hp:40,current_hp:40,
 _classes:[{class_id:'wizard',level:7}],_features:[{feature_id:'spellcasting-wizard',name:'Spellcasting'}],_spells:[...Object.keys(RITUAL_MATERIALS),'identify'].map(spell_id=>({spell_id,spellcasting_source:'wizard',is_prepared:0})),
 _inventory:[{custom_name:'Components A',quantity:2,notes:'Actual component value confirmed at use'},{custom_name:'Components B',quantity:3},{custom_name:'Reusable brazier',quantity:1}],gold:100});
 assert.equal(response.status,201,await response.clone().text());const id=(await response.json()).id;ids.push(id);return id;}
const choice=(itemKey:string,quantity=1)=>({items:[{itemKey,quantity}],requirementConfirmed:true as const});
const begin=(spellId:string,materials?:ReturnType<typeof choice>):ClassCombatSelection=>({ability:'start-wizard-ritual',spellId,bookAndComponents:true,materials});
const finish=(ritualId:string):ClassCombatSelection=>({ability:'finish-wizard-ritual',ritualId,maintainedCasting:true});
try{
 for(const spellId of Object.keys(RITUAL_MATERIALS)){
  const id=await create(),before=await read(id),key=before.inventory[0].instance_id;
  await action(id,begin(spellId),400);await action(id,begin(spellId,choice('foreign-key')),400);await action(id,begin(spellId,choice(key,3)),400);
  const duplicate=choice(key);duplicate.items.push({itemKey:key,quantity:1});await action(id,begin(spellId,duplicate),400);
  const begun=await action(id,begin(spellId,choice(key,2)));assert.deepEqual(begun.record.inventory,before.inventory);assert.equal(latest(begun.record).materials!.minimumGp,RITUAL_MATERIALS[spellId].minimumGp);
  const done=await action(id,finish(latest(begun.record).id));assert.equal(done.record.inventory.length,2);assert.equal(done.record.inventory.find((i:{custom_name:string})=>i.custom_name==='Reusable brazier').quantity,1);assert.equal(done.record.gold,before.gold);
  assert.equal(latest(done.record).materials!.consumedBy,done.command.requestId);assert.ok(latest(done.record).materials!.consumedAt);
  assert.equal((await req(`/characters/${id}/actions`,'POST',done.command)).status,200);assert.deepEqual((await read(id)).inventory,done.record.inventory);assert.equal((await read(id)).revision,done.record.revision);
  await action(id,finish(latest(begun.record).id),400);await action(id,begin(spellId,choice(key)),400);
  const forged=combat(await read(id));forged.classState.wizardRituals[0].materials!.consumedBy=null;forged.classState.wizardRituals[0].materials!.items[0].quantity=999;const protectedRecord=await put(id,{combat_state_json:JSON.stringify(forged)});assert.deepEqual(latest(protectedRecord).materials,latest(done.record).materials);
  await runtime(id,{type:'longRest'});assert.deepEqual((await read(id)).inventory,done.record.inventory);
 }
 const id=await create(),before=await read(id),[a,b]=before.inventory.map((item:{instance_id:string})=>item.instance_id),both=choice(a,1);both.items.push({itemKey:b,quantity:2});
 const begun=await action(id,begin('find-familiar',both)),ritualId=latest(begun.record).id;
 await runtime(id,{type:'updateInventory',itemId:before.inventory[1].id,quantity:1});await action(id,finish(ritualId),400);assert.equal((await read(id)).inventory[0].quantity,2,'first stack was not partially consumed');
 await runtime(id,{type:'updateInventory',itemId:before.inventory[1].id,quantity:3,notes:'Substituted components'});await action(id,finish(ritualId),400);
 await runtime(id,{type:'updateInventory',itemId:before.inventory[1].id,notes:null});const done=await action(id,finish(ritualId));assert.deepEqual(done.record.inventory.map((i:{quantity:number})=>i.quantity),[1,1,1]);
 const early=await action(id,begin('magic-mouth',choice(a))),earlyId=latest(early.record).id;
 const paid=await action(id,{ability:'consume-wizard-ritual-materials',ritualId:earlyId,actuallyConsumed:true});assert.equal(paid.record.inventory.length,2);
 await action(id,{ability:'consume-wizard-ritual-materials',ritualId:earlyId,actuallyConsumed:true},400);
 await action(id,finish(earlyId));assert.deepEqual((await read(id)).inventory,paid.record.inventory,'completion does not consume early payment twice');
 const interrupted=await action(id,begin('divination',choice(b))),interruptedId=latest(interrupted.record).id;await action(id,{ability:'cancel-wizard-ritual',ritualId:interruptedId});assert.equal((await read(id)).inventory[0].quantity,1);
 await action(id,{ability:'consume-wizard-ritual-materials',ritualId:interruptedId,actuallyConsumed:true});assert.equal((await read(id)).inventory.length,1);
 await action(id,finish(interruptedId),400);
 const portable=await create(),p=await read(portable),pending=await action(portable,begin('illusory-script',choice(p.inventory[0].instance_id)));
 const exported=await(await req(`/characters/${portable}/export`)).json(),imported=await req('/characters/import','POST',exported);assert.equal(imported.status,201);const copy=(await imported.json()).id;ids.push(copy);
 await action(copy,finish(latest(pending.record).id));assert.equal((await read(copy)).inventory[0].quantity,1);assert.equal((await read(portable)).inventory[0].quantity,2);
 // Existing unbound, in-progress records can supply components on completion, without restarting their timer.
 const legacyDoc=structuredClone(exported);const legacyState=JSON.parse(legacyDoc.character.combat_state_json);delete legacyState.classState.wizardRituals[0].materials;legacyDoc.character.combat_state_json=JSON.stringify(legacyState);
 const legacyResponse=await req('/characters/import','POST',legacyDoc);assert.equal(legacyResponse.status,201,await legacyResponse.clone().text());const legacy=(await legacyResponse.json()).id;ids.push(legacy);
 await action(legacy,finish(latest(pending.record).id),400);const legacyDone=await action(legacy,{...finish(latest(pending.record).id),materials:choice((await read(legacy)).inventory[0].instance_id)});assert.equal(legacyDone.record.inventory[0].quantity,1);
 const retained=await create(),retainedBefore=await read(retained),identify=await action(retained,begin('identify'));await action(retained,finish(latest(identify.record).id));assert.deepEqual((await read(retained)).inventory,retainedBefore.inventory,'non-consumed requirements are not automatically deducted');
 console.log('PASS Ritual materials API: all four consumed-component rituals, explicit stack/value attestation, atomic multi-stack consumption, availability/tamper failures, replay, early and interrupted use, no coin substitution/refund, retained implements, import and legacy completion');
}finally{for(const id of ids)assert.equal((await req(`/characters/${id}`,'DELETE')).status,200);}
