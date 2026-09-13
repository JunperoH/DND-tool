import {DRUID_FEATURES as F} from '../shared/wild-shape-forms.js';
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
async function sheep(){const p=await pending(77);await act(p.id,{ability:'wild-surge-effect',id:p.source,polymorph:choice});return p.id;}
try{
 for(const [formId,damageType,nonmagicalWeapon,secondDamage] of [
  ['air-elemental','poison',false,0],['air-elemental','slashing',true,2],['water-elemental','cold',false,5],
 ] as const){
  const source=await sheep(),response=await req('/characters','POST',{name:'Covered elemental',race_id:'human',class_id:'druid',subclass_id:'moon',level:10,max_hp:30,current_hp:21,
   ability_scores_json:'{"str":10,"dex":10,"con":14,"int":10,"wis":18,"cha":10}',_classes:[{class_id:'druid',subclass_id:'moon',level:10}],
   _features:[F.wildShape,F.circleForms,F.combatWildShape,F.elementalShape].map(feature_id=>({feature_id,name:feature_id}))});
  assert.equal(response.status,201,await response.clone().text());const original=(await response.json()).id;ids.push(original);
  await act(original,{ability:'wild-shape',formId,timing:'bonus',seen:true,mergeEquipment:true});
  const exported=await(await req(`/characters/${original}/export`)).json(),body=combat(exported.character),originalForm=body.classState.druid.shape!;
  body.classState.polymorph=combat(await read(source)).classState.polymorph;exported.character.combat_state_json=JSON.stringify(body);
  const imported=await req('/characters/import','POST',exported);assert.equal(imported.status,201,await imported.clone().text());const id=(await imported.json()).id;ids.push(id);
  const selection={ability:'receive-damage',amount:5,damageType,nonmagicalWeapon};
  const hit=await act(id,selection),after=combat(hit.after);
  assert.equal(after.classState.polymorph,undefined,`${damageType}: sheep must not inherit the covered elemental defense`);
  assert.equal(after.classState.druid.shape!.currentHp,originalForm.currentHp-2,'only the excess crosses bodies, without applying the next body resistance again');
  assert.equal(after.classState.druid.shape!.freeze,null,'cold striking a sheep must not freeze its covered water elemental');
  assert.equal(hit.after.current_hp,21);
  assert.equal((await req(`/characters/${id}/actions`,'POST',hit.command)).status,200);assert.equal(combat(await read(id)).classState.druid.shape!.currentHp,originalForm.currentHp-2);
  const next=await act(id,selection),current=combat(next.after).classState.druid.shape!;
  assert.equal(current.currentHp,originalForm.currentHp-2-secondDamage,'the restored elemental uses its defenses on the next hit');
  assert.equal(!!current.freeze,formId==='water-elemental');
 }
 console.log('PASS Polymorph current-body defenses: covered elemental poison immunity, weapon resistance and cold freezing do not leak; restored body defenses return on next hit');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
