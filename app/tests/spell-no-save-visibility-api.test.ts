import { assertHttpStatus } from './http-test-response.js';
import { trackedCreationBody } from './tracked-api-fixture.js';
import {readFileSync} from 'node:fs';
import initSqlJs from 'sql.js';
import {queryOne} from '../server/db.js';
import {desktopCombatView} from '../server/desktop-routes.js';
import type {SpellData} from '../src/engine/types.js';
import {visibleNoSaveTargetSpells} from '../shared/spell-visible-targets.js';
import {spellTargetsError,spellSavingThrow} from '../shared/spell-save-rules.js';
import {activeSurgeFog} from '../shared/surge-visibility.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(trackedCreationBody(p, method, body))});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200,finalize=true){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);let after=await read(id);const pending=combat(after).classState.sorcerer.surge?.polymorphs?.find(r=>r.outcome==='pending-save');if(status===200&&finalize&&pending){after=(await act(id,{ability:'wild-surge-polymorph-resolve',castId:pending.cast.id,rollId:pending.save!.id},200,false)).after;}if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json','pact_slots_used'])assert.equal(after[k],before[k],k);return {after,command};}
async function pending(roll:number,spellId='misty-step'){const r=await req('/characters','POST',{name:'Visible target acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level:6,max_hp:30,current_hp:21,ability_scores_json:JSON.stringify({str:14,dex:14,con:14,int:10,wis:10,cha:18}),_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level:6}],_features:['font-of-magic','metamagic-1','metamagic-twinned-spell','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_inventory:[{equipment_id:'dagger',quantity:1,is_equipped:1}],_rule_choices:[{choice_id:'choice--core--metamagic--3',option_type:'class_feature',option_id:'metamagic-twinned-spell',owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',level:3}],_spells:['haste','magic-missile','fireball','hold-person','misty-step','invisibility','shield','fire-bolt'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'}))});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);
 await act(id,{ability:'cast-spell',spellId,pool:'regular',slotLevel:2});const castId=combat(await read(id)).classState.sorcerer.surge!.window!.castId;
 await act(id,{ability:'wild-magic-surge',castId,reason:'check',dmRequires:true,roll:1});const source=combat(await read(id)).classState.sorcerer.surge!.records[0].id;
 await act(id,{ability:'wild-surge-roll',id:source,rolls:[roll]});return {id,source};}
async function recurring(id:number,result:number){
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});
 const record=combat(await read(id)).classState.sorcerer.surge!.records.find(r=>r.reason==='recurring'&&!r.rolls.length)!;assert(record);
 await act(id,{ability:'wild-surge-roll',id:record.id,rolls:[result]});return record.id;
}
async function area(percentile:number){const {id,source}=await pending(1);await act(id,{ability:'wild-surge-effect',id:source});const a=await recurring(id,percentile);await act(id,{ability:'wild-surge-effect',id:a,area:{location:'Courtyard'}});return id;}
try{
 const id=await area(63);
 const evidence=async(target:string)=>{const c=await read(id);return {observerId:id,revision:c.revision,target,targetInvisible:false,otherObstruction:false,fog:activeSurgeFog(combat(c)).map(f=>({...f,relation:'clear' as const}))};};
 const fogScene=await read(id);
 const view=desktopCombatView(fogScene),scene=view.spellCasting.targetVisibility;
 assert.deepEqual(scene,{observerId:id,revision:fogScene.revision,fog:activeSurgeFog(combat(fogScene)),sightSourceId:undefined,canSee:true});
 const visibility=(spellId:string)=>view.spells.find(row=>row.spellId===spellId)?.targetVisibility;
 assert.deepEqual(visibility('magic-missile'),{visibleTarget:true,fogRequired:true,surgeSave:false});
 assert.deepEqual(visibility('hold-person'),{visibleTarget:true,fogRequired:true,surgeSave:false});
 assert.deepEqual(visibility('fireball'),{visibleTarget:false,fogRequired:false,surgeSave:false});
 const SQL=await initSqlJs(),db=new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db',import.meta.url))),snapshot=await read(id),visual=await evidence('Guard');
 for(const spellId of visibleNoSaveTargetSpells){
  const spell=queryOne(db,'SELECT * FROM spells WHERE id=?',[spellId]) as unknown as SpellData;assert(spell);assert.equal(spellSavingThrow(spell),null,spellId);
  const choice={targets:[{name:'Guard',metamagic:false,visual}],eligibleTargets:true,carefulSavesNow:false,targetNotCharmer:false};
  assert.equal(spellTargetsError(snapshot,spell,undefined),'targets',spellId);assert.equal(spellTargetsError(snapshot,spell,undefined,choice),null,spellId);
  assert.equal(spellTargetsError(snapshot,spell,'careful',choice),'save',spellId);assert.equal(spellTargetsError(snapshot,spell,'heightened',choice),'save',spellId);
 }
 db.close();
 const cast={ability:'cast-spell',spellId:'magic-missile',pool:'regular',slotLevel:1},choice=(proof?:unknown)=>({targets:[{name:'Guard',metamagic:false,visual:proof}],eligibleTargets:true});
 await act(id,cast,400);await act(id,{...cast,targets:choice()},400);
 for(const patch of [{revision:visual.revision-1},{target:'Other'},{targetInvisible:true},{fog:[]},{otherObstruction:true},{fog:visual.fog.map(f=>({...f,relation:'crosses'}))}])await act(id,{...cast,targets:choice({...visual,...patch})},400);
 const first=await act(id,{...cast,targets:choice(visual)}),receipt=combat(first.after).classState.spellCasts[0];assert.deepEqual(receipt.visualTargets,[{name:'Guard',visual}]);assert.equal(combat(first.after).classState.spellSaves.some(s=>s.cast.id===receipt.id),false);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal((await read(id)).spell_slots_used_json,first.after.spell_slots_used_json);
 await act(id,{ability:'next-turn'});await act(id,{ability:'start-own-turn'});const left=await evidence('First'),right=await evidence('Second');
 const twin=(a:unknown,b:unknown)=>({ability:'cast-spell',spellId:'haste',pool:'regular',slotLevel:3,metamagic:'twinned',twin:{targets:['First','Second'],eligibleCreatures:true,visual:[a,b]}});
 await act(id,twin(left,null),400);await act(id,twin(left,left),400);await act(id,twin(left,{...right,otherObstruction:true}),400);
 const after=(await act(id,twin(left,right))).after,twinCast=combat(after).classState.spellCasts[0];assert.deepEqual(twinCast.twinVisual,[left,right]);assert.equal(twinCast.sorceryPoints,3);assert.equal(combat(after).classState.spellSaves.some(s=>s.cast.id===twinCast.id),false);assert.equal(combat(after).classState.spellTwins.some(s=>s.cast.id===twinCast.id),true);
 await act(id,{ability:'wild-surge-area-ended',castId:visual.fog[0].castId,reason:'wind',windMph:10,note:'Fog dispersed',resolvedAtTable:true});
 const doc=await(await req(`/characters/${id}/export`)).json(),response=await req('/characters/import','POST',doc);await assertHttpStatus(response, 201);const imported=await response.json();ids.push(imported.id);assert.deepEqual(combat(imported).classState.spellCasts.find(c=>c.id===receipt.id)!.visualTargets,[{name:'Guard',visual}]);assert.deepEqual(combat(imported).classState.spellCasts[0].twinVisual,[left,right]);
 const viewer=await area(64),sourceId=await recurring(viewer,3);await act(viewer,{ability:'wild-surge-effect',id:sourceId});
 const viewed=await read(viewer),sightVisual={observerId:viewer,revision:viewed.revision,target:'Invisible guard',targetInvisible:true,otherObstruction:false,surgeSightSourceId:sourceId,fog:activeSurgeFog(combat(viewed)).map(f=>({...f,relation:'clear' as const}))};
 assert.equal(desktopCombatView(viewed).spellCasting.targetVisibility.sightSourceId,sourceId);
 const sightCast={...cast,targets:{targets:[{name:'Invisible guard',metamagic:false,surgeSight:{sourceId,lineOfSight:true,visual:sightVisual}}],eligibleTargets:true}};
 await act(viewer,{...sightCast,targets:{...sightCast.targets,targets:[{...sightCast.targets.targets[0],surgeSight:{sourceId,lineOfSight:true}}]}},400);
 const sightResult=(await act(viewer,sightCast)).after,sightReceipt=combat(sightResult).classState.spellCasts[0];assert.deepEqual(sightReceipt.visualTargets,[{name:'Invisible guard',visual:sightVisual}]);assert.equal(combat(sightResult).classState.spellSaves.some(s=>s.cast.id===sightReceipt.id),false);
 await act(viewer,{ability:'next-turn'});await act(viewer,{ability:'start-own-turn'});const twinObserver=await read(viewer),invisible={...sightVisual,revision:twinObserver.revision,target:'Invisible ally'},visible={...invisible,target:'Visible ally',targetInvisible:false,surgeSightSourceId:undefined};
 const mixed={ability:'cast-spell',spellId:'haste',pool:'regular',slotLevel:3,metamagic:'twinned',twin:{targets:['Invisible ally','Visible ally'],eligibleCreatures:true,surgeSight:[{sourceId,lineOfSight:true,visual:invisible},null],visual:[null,visible]}};
 await act(viewer,{...mixed,twin:{...mixed.twin,visual:[null,null]}},400);const mixedResult=(await act(viewer,mixed)).after;assert.deepEqual(combat(mixedResult).classState.spellCasts[0].twinSightSources,[sourceId,null]);assert.deepEqual(combat(mixedResult).classState.spellCasts[0].twinVisual,[invisible,JSON.parse(JSON.stringify(visible))]);assert.equal(combat(mixedResult).classState.spellCasts[0].sorceryPoints,3);
 console.log('PASS 11 actual no-save profiles and actual Magic Missile / twinned Haste: fog gates, rollback, costs, independent evidence, no fabricated saves, 03 invisible / mixed twin targets, replay and import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
