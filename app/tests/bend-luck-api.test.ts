import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Bend Luck acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','wild-magic--bend-luck--lvl6'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const luck=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.bendLuck??[];
const spent=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'].used;
const use={ability:'bend-luck',target:'Guard',kind:'attack',original:15,direction:'bonus',otherVisibleCreature:true,beforeEffects:true,roll:4};
async function turn(id:number){await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});}
try{
 const viewer=await create(6,{_spells:['thunderwave','hold-person'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),_rule_choices:[{choice_id:'choice--core--metamagic--3',option_type:'class_feature',option_id:'metamagic-twinned-spell',owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',level:3}],_features:['font-of-magic','metamagic-1','metamagic-twinned-spell','wild-magic--bend-luck--lvl6','wild-magic--wild-magic-surge--lvl1'].map(feature_id=>({feature_id,name:feature_id}))});
 await act(viewer,{...use,surgeSight:{sourceId:crypto.randomUUID(),lineOfSight:true}},400);
 await act(viewer,{ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1});const castId=combat(await read(viewer)).classState.sorcerer.surge!.window!.castId;
 await act(viewer,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const sourceId=combat(await read(viewer)).classState.sorcerer.surge!.records[0].id;
 await act(viewer,{ability:'wild-surge-roll',id:sourceId,rolls:[3]});await act(viewer,{ability:'wild-surge-effect',id:sourceId});
 const sightUse={...use,surgeSight:{sourceId,lineOfSight:true}};
 await act(viewer,{...use,surgeSight:{sourceId,lineOfSight:false}},400);await act(viewer,{...use,surgeSight:{sourceId:crypto.randomUUID(),lineOfSight:true}},400);
 const blind=await act(viewer,{ability:'apply-self-effect',name:'Blinded',kind:'other',conditions:['blinded']});
 await act(viewer,sightUse,400);assert.equal(spent(await read(viewer)),0);assert.equal(combat(await read(viewer)).classState.reactionUsed,false);
 await act(viewer,{ability:'end-self-effect',effectId:combat(blind.after).selfEffects.find(e=>e.name==='Blinded')!.id});
 const sightSpell={ability:'cast-spell',spellId:'hold-person',pool:'regular',slotLevel:2,targets:{targets:[{name:'Invisible guard',metamagic:false,surgeSight:{sourceId,lineOfSight:true}}],eligibleTargets:true}};
 const twinSightSpell={ability:'cast-spell',spellId:'hold-person',pool:'regular',slotLevel:2,metamagic:'twinned',twin:{targets:['Invisible guard','Visible guard'],eligibleCreatures:true,surgeSight:[{sourceId,lineOfSight:true},null]}};
 await turn(viewer);
 const blindAgain=await act(viewer,{ability:'apply-self-effect',name:'Second blind',kind:'other',conditions:['blinded']});await act(viewer,sightSpell,400);await act(viewer,twinSightSpell,400);
 await act(viewer,{ability:'end-self-effect',effectId:combat(blindAgain.after).selfEffects.find(e=>e.name==='Second blind')!.id});
 const spellResult=await act(viewer,sightSpell);const savedSession=combat(spellResult.after).classState.spellSaves.at(-1)!;
 assert.equal(savedSession.cast.spellId,'hold-person');assert.equal(savedSession.targets[0].surgeSightSourceId,sourceId);
 await turn(viewer);
 await act(viewer,{...twinSightSpell,twin:{...twinSightSpell.twin,surgeSight:[{sourceId:crypto.randomUUID(),lineOfSight:true},null]}},400);
 const twinSaved=await act(viewer,twinSightSpell);assert.equal(spent(twinSaved.after),2);assert.deepEqual(combat(twinSaved.after).classState.spellCasts[0].twinSightSources,[sourceId,null]);
 assert.equal((await req(`/characters/${viewer}/actions`,'POST',twinSaved.command)).status,200);assert.equal(spent(await read(viewer)),2);
 const sightResult=await act(viewer,sightUse);assert.equal(luck(sightResult.after)[0].surgeSightSourceId,sourceId);assert.equal(spent(sightResult.after),4);
 assert.equal((await req(`/characters/${viewer}/actions`,'POST',sightResult.command)).status,200);assert.equal(spent(await read(viewer)),4);
 await turn(viewer);await act(viewer,{ability:'wild-surge-time',seconds:60,elapsedInGame:true});await act(viewer,sightUse,400);await act(viewer,sightSpell,400);await act(viewer,twinSightSpell,400);
 await act(viewer,{ability:'spell-target-save',castId:savedSession.cast.id,index:0,number:1,saveAbility:'wis',result:'roll',rolls:[10],bonus:0});
 const sightDoc=await(await req(`/characters/${viewer}/export`)).json(),sightImported=await(await req('/characters/import','POST',sightDoc)).json();ids.push(sightImported.id);assert.equal(luck(sightImported)[0].surgeSightSourceId,sourceId);assert.deepEqual(combat(sightImported).classState.spellCasts[0].twinSightSources,[sourceId,null]);assert.equal(combat(sightImported).classState.spellSaves.find(s=>s.cast.id===savedSession.cast.id)!.targets[0].surgeSightSourceId,sourceId);
 await act(viewer,{ability:'bend-luck-applied',id:luck(sightResult.after)[0].id,appliedToRoll:true});

 const id=await create(6);for(const bad of [{otherVisibleCreature:false},{beforeEffects:false},{roll:5},{roll:0},{kind:'damage'}])await act(id,{...use,...bad},400);
 const first=await act(id,use);assert.equal(spent(first.after),2);assert.equal(luck(first.after)[0].total,19);assert.ok(combat(first.after).classState.reactionUsed);assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal(spent(await read(id)),2);await act(id,use,400);
 await act(id,{ability:'bend-luck-applied',id:luck(first.after)[0].id,appliedToRoll:true});await act(id,{ability:'bend-luck-applied',id:luck(first.after)[0].id,appliedToRoll:true},400);
 await turn(id);await act(id,{ability:'next-turn'});const second=await act(id,{...use,kind:'saving-throw',direction:'penalty',original:2});assert.equal(luck(second.after)[0].total,-2);assert.equal(spent(second.after),4);
 await act(id,{ability:'start-own-turn'});await act(id,{...use,kind:'ability-check',roll:1});assert.equal(spent(await read(id)),6);await turn(id);await act(id,use,400);assert.equal(combat(await read(id)).classState.reactionUsed,false);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(luck(copy),luck(await read(id)));const doc=await (await req(`/characters/${id}/export`)).json(),imp=await (await req('/characters/import','POST',doc)).json();ids.push(imp.id);assert.deepEqual(luck(imp),luck(await read(id)));
 const edit=combat(await read(id));edit.classState.sorcerer.bendLuck=[];await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(edit)});assert.equal(luck(await read(id)).length,3);
 for(const bad of [await create(5),await create(6,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:6}]}),await create(6,{_features:[{feature_id:'wild-magic--bend-luck--lvl6',name:'Fake',is_custom:1},{feature_id:'font-of-magic',name:'Font'}]})])await act(bad,use,400);
 const down=await create(6);await act(down,use);await req(`/characters/${down}/actions`,'POST',{type:'takeDamage',amount:100});await act(down,{ability:'bend-luck-applied',id:luck(await read(down))[0].id,appliedToRoll:true});await act(down,use,400);
 const charmed=await create(6);await act(charmed,{ability:'apply-self-effect',name:'Charmed',kind:'other',conditions:['charmed']});await act(charmed,{...use,direction:'penalty'},400);await act(charmed,use);await turn(charmed);await act(charmed,{...use,direction:'penalty',targetNotCharmer:true});
 console.log('PASS Bend Luck: source, visibility/timing gates, 3 roll kinds, bonus/penalty, SP/reaction, off-turn, replay, exhaustion rollback, charm, downed bookkeeping, persistence/copy/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
