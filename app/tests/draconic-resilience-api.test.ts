import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];const req=(path:string,method='GET',body?:unknown)=>fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
async function create(subclass='draconic',shield=false,armor='',fighter=false){const response=await req('/characters','POST',{name:'Draconic resilience API',race_id:'human',class_id:'sorcerer',subclass_id:subclass,level:fighter?5:3,max_hp:40,current_hp:30,ability_scores_json:'{"str":14,"dex":16,"con":14,"int":10,"wis":10,"cha":16}',_classes:[{class_id:'sorcerer',subclass_id:subclass,level:3},...(fighter?[{class_id:'fighter',level:2}]:[])],_features:[{feature_id:'draconic-resilience',name:'Draconic Resilience'}],_inventory:[...(shield?[{equipment_id:'shield',quantity:1,is_equipped:1}]:[]),...(armor?[{equipment_id:armor,quantity:1,is_equipped:1}]:[])]});await assertHttpStatus(response, 201);const record=await response.json();ids.push(record.id);return record;}
try{
 const naked=await create();assert.equal(naked.derived.snapshot.armorClass,16);assert.equal(naked.derived.snapshot.maxHp,23);
 const shield=await create('draconic',true);assert.equal(shield.derived.snapshot.armorClass,18,'Draconic AC includes a shield');
 const armored=await create('draconic',true,'leather-armor');assert.equal(armored.derived.snapshot.armorClass,16,'Worn armor excludes the scales formula');assert.equal(armored.derived.snapshot.maxHp,23);
 const other=await create('divine-soul',true);assert.equal(other.derived.snapshot.armorClass,15,'A forged feature does not change the actual subclass');assert.equal(other.derived.snapshot.maxHp,20);
 const mixed=await create('draconic',true,'',true);assert.equal(mixed.derived.snapshot.maxHp,39,'Only the three sorcerer levels add draconic HP');
 const copied=await (await req(`/characters/${shield.id}/copy`,'POST')).json();ids.push(copied.id);assert.equal(copied.derived.snapshot.armorClass,18);
 console.log('PASS Draconic Resilience: native class HP, sorcerer-only multiclass scaling, unarmored AC plus shield, worn armor and actual subclass');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
