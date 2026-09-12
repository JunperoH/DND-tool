import assert from 'node:assert/strict';
import { readCombatState } from '../shared/combat.js';
const base=process.env.API_BASE!;
if(!base || /:3001(?:\/|$)/.test(base)) throw Error('Use isolated stack');
const ids:number[]=[];
const req=(path:string,method='GET',body?:unknown,revision?:number)=>fetch(base+path,{method,headers:{'Content-Type':'application/json',...(revision?{'If-Match':String(revision)}:{})},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const ledger=(c:{combat_state_json:string})=>readCombatState(c.combat_state_json).classState.sorcerer.learning!;
const spells=(normal:string[],gift='cure-wounds')=>[...normal.map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),{spell_id:gift,spellcasting_source:'sorcerer',casting_origin:'feature',grant_owner_id:'divine-soul--option--good'}];
const original=['shield','mage-armor','sleep','magic-missile'];
async function update(id:number,body:unknown,status=200){
 const before=await read(id),r=await req(`/characters/${id}`,'PUT',body,before.revision);
 assert.equal(r.status,status,await r.clone().text());
 const after=await read(id);
 if(status!==200){assert.equal(after.revision,before.revision);assert.equal(after.combat_state_json,before.combat_state_json);assert.deepEqual(after.spells,before.spells);}
 return after;
}
try{
 const r=await req('/characters','POST',{name:'Sorcerer learning acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'divine-soul',level:3,max_hp:20,current_hp:20,
 _classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:3}],
 _features:['divine-soul--divine-magic--lvl1','divine-soul--option--good'].map(feature_id=>({feature_id,name:feature_id})),_spells:spells(original)});
 assert.equal(r.status,201,await r.clone().text());const {id}=await r.json();ids.push(id);
 assert.equal(ledger(await read(id)).slots.length,4);
 await update(id,{_spells:spells(['shield','mage-armor','blur','magic-missile'])},400);
 await update(id,{_spells:spells(original.filter(x=>x!=='sleep'))});
 await update(id,{_spells:spells(['shield','mage-armor','blur','magic-missile'])},400);
 await update(id,{_spells:spells(original)});
 const normal=[...original,'mirror-image'];
 let c=await update(id,{level:4,_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:4}],_spells:spells(normal,'aid')});
 assert.deepEqual(ledger(c).replacedLevels,[4]);
 await update(id,{_spells:spells(normal.map(x=>x==='sleep'?'blur':x),'aid')},400);
 const forged=readCombatState(c.combat_state_json);forged.classState.sorcerer.learning=null;
 await update(id,{combat_state_json:JSON.stringify(forged),_spells:spells(normal.map(x=>x==='sleep'?'blur':x),'aid')},400);
 const copyResponse=await req(`/characters/${id}/copy`,'POST');assert.equal(copyResponse.status,201,await copyResponse.clone().text());const copy=await copyResponse.json();ids.push(copy.id);
 const document=await (await req(`/characters/${id}/export`)).json();
 const importedResponse=await req('/characters/import','POST',document);assert.equal(importedResponse.status,201,await importedResponse.clone().text());const imported=await importedResponse.json();ids.push(imported.id);
 for(const other of [copy.id,imported.id]){assert.deepEqual(ledger(await read(other)).replacedLevels,[4]);await update(other,{_spells:spells(normal.map(x=>x==='sleep'?'blur':x),'aid')},400);}
 c=await update(id,{level:5,_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:5}],_spells:spells([...normal,'fireball'],'aid')});
 assert.deepEqual(ledger(c).pendingLevels,[5]);
 const rest=await req(`/characters/${id}/actions`,'POST',{type:'longRest'});assert.equal(rest.status,200,await rest.clone().text());
 assert.deepEqual(ledger(await read(id)).pendingLevels,[]);
 await update(id,{_spells:spells([...normal.map(x=>x==='sleep'?'blur':x),'fireball'],'aid')},400);
 console.log('PASS sorcerer learning API: save rollback, deletion, shared gift replacement, forged state, copy/import and rest closure');
}finally{for(const id of ids.reverse())await req(`/characters/${id}`,'DELETE');}
