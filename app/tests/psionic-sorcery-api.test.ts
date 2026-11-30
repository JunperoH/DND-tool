import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {castMetamagicProfiles as M} from '../shared/spell-metamagic.js';
import {inventoryItemKey} from '../shared/inventory-identity.js';
import {PSIONIC_SPELLS} from '../shared/psionic-spells.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Telepathic Speech acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'aberrant-mind',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'aberrant-mind',level}],_features:['font-of-magic',PSIONIC_SPELLS,'aberrant-mind--psionic-sorcery--lvl6'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k]);return {after,command};}
const cast=(spellId='arms-of-hadar',slotLevel=1)=>({ability:'cast-spell',spellId,slotLevel,psionicSorcery:true,castingClass:'sorcerer'});
const used=(c:{feature_resources_json:string})=>JSON.parse(c.feature_resources_json)['rule:sorcerer:font-of-magic'].used;
try{
 // Imported ongoing effect: this does not grant a second sorcerer origin.
 const mutedState=readCombatState(null);mutedState.classState.sorcerer.surge={records:[],mute:{sourceId:crypto.randomUUID(),seconds:60}};
 const muted=await create(6,{combat_state_json:JSON.stringify(mutedState)});assert.equal(combat(await read(muted)).classState.sorcerer.surge?.mute?.seconds,60);
 await act(muted,{ability:'cast-spell',spellId:'arms-of-hadar',pool:'regular',slotLevel:1,castingClass:'sorcerer'},400);
 const silent=await act(muted,cast());assert.equal(used(silent.after),1);assert.deepEqual(JSON.parse(combat(silent.after).classState.spellCasts[0].effective.components!),[]);
 const id=await create(6),before=await read(id);await act(id,{...cast(),pool:'regular'},400);await act(id,cast('arms-of-hadar',2),400);await act(id,cast('mind-sliver',1),400);await act(id,cast('thunderwave'),400);
 const result=await act(id,cast()),receipt=combat(result.after).classState.spellCasts[0];assert.equal(used(result.after)-used(before),1);assert.deepEqual(JSON.parse(result.after.spell_slots_used_json),Array(9).fill(0));assert.equal(receipt.psionicSorcery,true);assert.equal(receipt.pool,null);assert.deepEqual(JSON.parse(receipt.effective.components!),[]);assert.equal(receipt.effective.material,null);assert.equal((await req(`/characters/${id}/actions`,'POST',result.command)).status,200);assert.equal(used(await read(id)),used(result.after));
 const meta=await create(6,{_features:['font-of-magic',PSIONIC_SPELLS,'aberrant-mind--psionic-sorcery--lvl6','metamagic-1',M.quickened.feature,M.subtle.feature].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:['quickened','subtle'].map(option=>({choice_id:'choice--core--metamagic--3',option_type:'class_feature',option_id:M[option as 'quickened'|'subtle'].feature,owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',level:3}))});
 const quick=await act(meta,{...cast(),metamagic:'quickened'});assert.equal(used(quick.after),3);assert.equal(combat(quick.after).classState.spellCasts[0].sorceryPoints,3);
 const empty=await create(6);await req(`/characters/${empty}/actions`,'POST',{type:'useFeatureResource',resourceId:'rule:sorcerer:font-of-magic',amount:6});await act(empty,cast(),400);
 const low=await create(5);await act(low,cast(),400);
 const costly=await create(7);const pricey=await act(costly,cast('summon-aberration',4));assert.equal(used(pricey.after),4);assert.equal(combat(pricey.after).classState.spellCasts[0].effective.material,null);assert.ok(combat(pricey.after).concentration);
 const material=await create(9,{_inventory:[{equipment_id:'rations-1-day',custom_name:'Incense worth 250 gp',quantity:2}]});const r=await req(`/characters/${material}`,'PUT',{level:10,_classes:[{class_id:'sorcerer',subclass_id:'aberrant-mind',level:10}]});await assertHttpStatus(r, 200);await act(material,{ability:'psionic-replace',at:10,slot:'telekinesis',spell:'legend-lore'});await act(material,cast('legend-lore',5),400);
 const inventory=(await read(material)).inventory;const itemKey=inventoryItemKey(inventory[0],0);
 const paid=await act(material,{...cast('legend-lore',5),psionicMaterials:{requirementsConfirmed:true,items:[{itemKey,quantity:1}]}});assert.equal(paid.after.inventory[0].quantity,1);assert.equal(used(paid.after),5);const record=combat(paid.after).classState.spellCasts[0];assert.deepEqual(JSON.parse(record.effective.components!),['M']);assert.ok(!record.effective.material?.includes('ivory'));assert.equal(record.psionicMaterials?.length,1);
 await act(material,{ability:'next-turn'});await act(material,{ability:'start-own-turn'});await req(`/characters/${material}/actions`,'POST',{type:'useFeatureResource',resourceId:'rule:sorcerer:font-of-magic',amount:5});const unchanged=(await read(material)).inventory[0].quantity;
 await act(material,{...cast('legend-lore',5),psionicMaterials:{requirementsConfirmed:true,items:[{itemKey,quantity:1}]}},400);assert.equal((await read(material)).inventory[0].quantity,unchanged);
 console.log('PASS Psionic Sorcery: source/base-level gates, point payment, replay, no slot, waived expensive materials, concentration, consumed-material atomic payment');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
