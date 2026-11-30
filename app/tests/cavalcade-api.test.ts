import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {cavalcadeSelfSpells} from '../shared/cavalcade-spells.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','current_hp','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Restore Balance acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'clockwork-soul',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level}],_features:['font-of-magic','clockwork-soul--clockwork-cavalcade--lvl18'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}
const start={ability:'clockwork-cavalcade',cube:'East from my square',cubeFromYou:true,allDamagedObjectsIncluded:true,allSpellsIncluded:true};
const cstate=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.cavalcade!;
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 // Seed a persisted grant to verify source handling independently of origin eligibility.
 const granted=readCombatState(null),grantId=crypto.randomUUID();
 granted.classState.ownTurn=false;granted.classState.attacks.normalUsed=true;granted.classState.attacks.surgeAvailable=true;
 granted.classState.sorcerer.surge={records:[],actions:[{sourceId:grantId,turn:granted.classState.turn,expired:false,used:null}]};
 const extraAction=await create(18,{combat_state_json:JSON.stringify(granted)});
 await act(extraAction,{...start,wildActionId:crypto.randomUUID()},400);
 await act(extraAction,start,400);
 const grantedUse=await act(extraAction,{...start,wildActionId:grantId}),gc=combat(grantedUse.after);
 assert.equal(gc.classState.ownTurn,false);
 assert.equal(gc.classState.attacks.normalUsed,true);
 assert.equal(gc.classState.attacks.surgeAvailable,true);
 assert.deepEqual(gc.classState.sorcerer.surge!.actions![0].used,{id:grantedUse.command.requestId,kind:'other'});
 assert.equal(JSON.parse(grantedUse.after.feature_resources_json)['rule:sorcerer:font-of-magic'].used,0);
 assert.equal((await req(`/characters/${extraAction}/actions`,'POST',grantedUse.command)).status,200);
 await act(extraAction,{...start,wildActionId:grantId},400);
 const id=await create(18,{current_hp:20});
 for(const [name,kind] of [['Bless','spell'],['Curse','spell'],['High spell','spell'],['Poison','poison']])await act(id,{ability:'apply-self-effect',name,kind,conditions:[]});
 await act(id,{ability:'apply-self-effect',name:'Aftereffect',kind:'poison',fromSpell:true,conditions:[]});
 const effects=combat(await read(id)).selfEffects.filter(e=>e.kind==='spell'||e.fromSpell),selfSpells=effects.map((e,i)=>({effectId:e.id,level:[1,6,7][i],ongoing:e.name!=='Aftereffect'}));
 const input={...start,selfHealing:40,selfInCube:true,selfDispel:true,selfSpells,targets:[{name:'Ally',kind:'creature',healing:60,dispel:true,spells:[{name:'Haste',level:3},{name:'High blessing',level:7}],inCube:true},{name:'Door',kind:'object',healing:0,dispel:true,spells:[{name:'Arcane lock',level:2}],inCube:true}],objects:['Door','Chest']};
 await act(id,{...input,selfHealing:41},400);await act(id,{...input,selfSpells:selfSpells.slice(1)},400);await act(id,{...input,selfInCube:false},400);await act(id,{...input,allSpellsIncluded:false},400);await act(id,{...input,source:'surge'},400);await act(id,{...input,targets:[{...input.targets[1],healing:1}]},400);
 const first=await act(id,input);let r=first.after;assert.equal(r.current_hp,60);assert.equal(cstate(r).used,true);assert.equal(cstate(r).records[0].points,0);assert.equal(cstate(r).records[0].selfRestored,40);assert.deepEqual(cstate(r).records[0].selfEnded.map(s=>s.level),[1,6]);assert.deepEqual(combat(r).selfEffects.map(e=>e.name),['High spell','Poison','Aftereffect']);assert.equal(cstate(r).records[0].targets[0].applied,false);assert.equal(cstate(r).records[0].targets[0].spells[1].level,7);assert.equal(combat(r).classState.attacks.normalUsed,true);assert.equal(JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used,0);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal((await read(id)).revision,r.revision);await act(id,start,400);
 const receiptId=cstate(r).records[0].id;await act(id,{ability:'apply-self-effect',name:'Stunned',kind:'other',conditions:['stunned']});
 for(const kind of ['target','object'])for(let index=0;index<2;index++)await act(id,{ability:'cavalcade-applied',id:receiptId,kind,index,appliedInScene:true});
 await act(id,{ability:'cavalcade-applied',id:receiptId,kind:'target',index:0,appliedInScene:true},400);
 const stun=combat(await read(id)).selfEffects.find(e=>e.name==='Stunned')!;await act(id,{ability:'end-self-effect',effectId:stun.id});await turn(id);
 r=(await act(id,{...start,selfHealing:100,selfInCube:true})).after;assert.equal(r.current_hp,100);assert.equal(cstate(r).records[0].selfRestored,40);assert.equal(cstate(r).records[0].selfHealing,100);assert.equal(cstate(r).records[0].points,7);
 await turn(id);await act(id,start);await turn(id);await act(id,start,400);r=await read(id);assert.equal(JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used,14);assert.equal(combat(r).classState.attacks.normalUsed,false);
 const original=cstate(r),forged=combat(r);forged.classState.sorcerer.cavalcade!.used=false;forged.classState.sorcerer.cavalcade!.records=[];await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(forged)});assert.deepEqual(cstate(await read(id)),original);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(cstate(copy),original);
 await req(`/characters/${id}/actions`,'POST',{type:'shortRest'});assert.equal(cstate(await read(id)).used,true);await req(`/characters/${id}/actions`,'POST',{type:'longRest'});r=await read(id);assert.equal(cstate(r).used,false);assert.equal(cstate(r).records.length,3);await act(id,start);assert.equal(cstate(await read(id)).records[0].points,0);
 const surge=await create(20,{_classes:[{class_id:'sorcerer',subclass_id:'clockwork-soul',level:18},{class_id:'fighter',level:2}],_features:['font-of-magic','clockwork-soul--clockwork-cavalcade--lvl18','action-surge-1-use'].map(feature_id=>({feature_id,name:feature_id}))});await act(surge,start);await act(surge,{ability:'action-surge'});r=(await act(surge,{...start,source:'surge'})).after;assert.equal(cstate(r).records[0].points,7);assert.equal(combat(r).classState.attacks.surgeAvailable,false);assert.equal(combat(r).classState.attacks.normalUsed,true);await act(surge,{...start,source:'surge'},400);
 const low=await create(17);await act(low,start,400);const fake=await create(18,{_features:[{feature_id:'clockwork-soul--clockwork-cavalcade--lvl18',name:'Fake',is_custom:1}]});await act(fake,start,400);
 const images=await create(18,{_spells:[{spell_id:'mirror-image',spellcasting_source:'sorcerer'}]});
 for(const slotLevel of [2,7]){await act(images,{ability:'cast-spell',spellId:'mirror-image',pool:'regular',slotLevel});await turn(images);}
 const imageCombat=combat(await read(images)),entries=cavalcadeSelfSpells(imageCombat);
 assert.deepEqual(imageCombat.classState.sorcerer.surge!.mirrors!.map(m=>m.castLevel),[7,2]);
 const imageInput={...start,selfInCube:true,selfDispel:true,selfSpells:entries.map(e=>({effectId:e.id,level:e.level,ongoing:true}))};
 await act(images,{...imageInput,selfSpells:[]},400);
 await act(images,{...imageInput,selfSpells:imageInput.selfSpells.map(e=>({...e,level:2}))},400);
 await act(images,{...imageInput,selfSpells:imageInput.selfSpells.map(e=>({...e,ongoing:false}))},400);
 const cleared=await act(images,imageInput),remaining=combat(cleared.after).classState.sorcerer.surge!;
 assert.equal(remaining.mirrors![0].seconds,54);assert.equal(remaining.mirrors![0].ended,undefined);
 assert.equal(remaining.mirrors![1].seconds,0);assert.equal(remaining.mirrors![1].ended,'dispelled');assert.equal(remaining.mirrors![1].ending!.id,cleared.command.requestId);
 assert.deepEqual(cstate(cleared.after).records[0].selfEnded.map(e=>e.level),[2]);
 assert.equal((await req(`/characters/${images}/actions`,'POST',cleared.command)).status,200);
 const imageDoc=await(await req(`/characters/${images}/export`)).json(),imageImport=await(await req('/characters/import','POST',imageDoc)).json();ids.push(imageImport.id);
 assert.deepEqual(combat(imageImport).classState.sorcerer.surge!.mirrors,remaining.mirrors);
 // Legacy mirror records keep unknown cast levels unknown after their history is trimmed.
 const legacy=readCombatState(JSON.stringify(imageCombat));legacy.classState.spellCasts=[];
 for(const m of legacy.classState.sorcerer.surge!.mirrors!)delete m.castLevel;
 delete legacy.classState.sorcerer.surge!.mirror!.castLevel;
 const legacyId=await create(18,{combat_state_json:JSON.stringify(legacy)}),legacyEntries=cavalcadeSelfSpells(combat(await read(legacyId)));
 assert.ok(legacyEntries.every(e=>e.level===undefined));
 const legacyInput={...start,selfInCube:true,selfDispel:true,selfSpells:legacyEntries.map(e=>({effectId:e.id,ongoing:true}))};
 await act(legacyId,legacyInput,400);
 await act(legacyId,{...legacyInput,selfSpells:legacyInput.selfSpells.map(e=>({...e,level:1}))},400);
 await act(legacyId,{...legacyInput,selfSpells:legacyInput.selfSpells.map((e,i)=>({...e,level:i===0?7:2}))});
 assert.equal(combat(await read(legacyId)).classState.sorcerer.surge!.mirrors![0].ended,undefined);
 assert.equal(combat(await read(legacyId)).classState.sorcerer.surge!.mirrors![1].ended,'dispelled');
 console.log('PASS Cavalcade mirrors: actual cast levels, all active castings required, preserve level 7, legacy missing levels, rollback, ending identity, replay and export/import');
 console.log('PASS Cavalcade: 100-point allocation, actual capped self healing, exhaustive self spell levels, preserve level7 and nonspells, creature/object distinctions, action and 7 SP reuse, replay, receipts after incapacity, resource failure rollback, rest/copy/forgery and eligibility');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
