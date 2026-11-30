import { assertHttpStatus } from './http-test-response.js';
import {dicePresetSchema} from '../shared/combat.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {SORCERY_POINTS} from '../shared/sorcerer-combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=6,extra={}){const r=await req('/characters','POST',{name:'Elemental affinity acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'draconic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":10,"dex":14,"con":14,"int":14,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'draconic',level}],_features:['spellcasting-sorcerer','font-of-magic','dragon-ancestor','elemental-affinity','metamagic-1','metamagic-empowered-spell'].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[{choice_id:'choice--class-feature--dragon-ancestor--1--1',owner_type:'class_feature',owner_id:'dragon-ancestor',option_type:'class_feature',option_id:'draconic--option--red-dragon',class_id:'sorcerer',level:1},{choice_id:'choice--core--metamagic--3',owner_type:'class_feature',owner_id:'metamagic-1',option_type:'class_feature',option_id:'metamagic-empowered-spell',class_id:'sorcerer',level:3}],_spells:['fireball','scorching-ray','chromatic-orb','wall-of-fire','wish'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}
const session=(r:{combat_state_json:string})=>combat(r).classState.spellRolls.at(-1)!;
const affinity={partId:'spell-base',spellDamageNow:true,resistance:true};
const used=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)[SORCERY_POINTS].used;
async function cast(id:number,spell='fireball',slot=3){await act(id,{ability:'cast-spell',spellId:spell,pool:'regular',slotLevel:slot});return session(await read(id)).cast.id;}
async function hit(id:number,castId:string,index:number,roll=10){await act(id,{ability:'spell-roll-attack',castId,index,target:'Ogre',rolls:[roll]});if(roll!==20)await act(id,{ability:'spell-roll-outcome',castId,index,attackId:session(await read(id)).instances[index].attack!.id,outcome:'hit'});}
try{
 const id=await create(),castId=await cast(id);
 const roll={ability:'spell-roll-damage',castId,index:0,rolls:[[1,1,1,1,1,1,1,1]],elementalAffinity:affinity};
 await act(id,{...roll,elementalAffinity:{...affinity,partId:'hex'}},400);
 const paid=await act(id,roll);assert.equal(session(paid.after).instances[0].damage!.total,12);assert.equal(used(paid.after),1);assert.ok(combat(paid.after).history[0].rows.some(r=>r.nameEn?.includes('Elemental Affinity +4')));
 assert.equal(combat(paid.after).classState.sorcerer.affinityResistance!.remainingSeconds,3600);
 assert.equal((await req(`/characters/${id}/actions`,'POST',paid.command)).status,200);assert.equal(used(await read(id)),1);
 await act(id,{ability:'receive-damage',amount:11,damageType:'fire',resistant:true});assert.equal((await read(id)).current_hp,95,'resistance does not stack');
 await act(id,{ability:'receive-damage',amount:11,damageType:'cold'});assert.equal((await read(id)).current_hp,84);
 const original=session(await read(id)).instances[0].damage!;
 await act(id,{ability:'spell-empower',castId,index:0,damageId:original.id,expectedDamageRevision:1,dice:[{part:0,die:0}],rolls:[2]});assert.equal(session(await read(id)).instances[0].damage!.total,13);assert.equal(used(await read(id)),2);
 const before=await read(id),edited=combat(before);edited.classState.spellRolls[0].affinityUsed=undefined;edited.classState.sorcerer.affinityResistance=undefined;
 const patch=await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(edited)});assert.equal(patch.status,200);assert.ok(session(await read(id)).affinityUsed);assert.ok(combat(await read(id)).classState.sorcerer.affinityResistance);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(session(copy).affinityUsed,session(before).affinityUsed);
 const doc=await (await req(`/characters/${id}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();assert.ok(imported.id);ids.push(imported.id);assert.deepEqual(session(imported).affinityUsed,session(before).affinityUsed);
 await act(id,{ability:'advance-affinity-time',seconds:3599,elapsedInGame:true});assert.equal(combat(await read(id)).classState.sorcerer.affinityResistance!.remainingSeconds,1);
 await act(id,{ability:'advance-affinity-time',seconds:1,elapsedInGame:true});assert.equal(combat(await read(id)).classState.sorcerer.affinityResistance,undefined);
 await act(id,{ability:'receive-damage',amount:11,damageType:'fire'});assert.equal((await read(id)).current_hp,73);
 const rays=await create(),rayCast=await cast(rays,'scorching-ray',2);await hit(rays,rayCast,0,20);
 await act(rays,{ability:'spell-roll-damage',castId:rayCast,index:0,rolls:[[1,1,1,1]],elementalAffinity:{...affinity,resistance:false}});assert.equal(session(await read(rays)).instances[0].damage!.total,8);assert.equal(used(await read(rays)),0);
 await hit(rays,rayCast,1);await act(rays,{ability:'spell-roll-damage',castId:rayCast,index:1,rolls:[[1,1]],elementalAffinity:affinity},400);
 await act(rays,{ability:'spell-roll-damage',castId:rayCast,index:1,rolls:[[1,1]]});assert.equal(session(await read(rays)).instances[1].damage!.total,2);
 for(const bad of [await create(5),await create(6,{_rule_choices:[]}),await create(6,{_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level:6}]})]){const badCast=await cast(bad);await act(bad,{...roll,castId:badCast},400);}
 const poor=await create(),poorCast=await cast(poor);await req(`/characters/${poor}/actions`,'POST',{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:6});await act(poor,{...roll,castId:poorCast},400);await act(poor,{...roll,castId:poorCast,elementalAffinity:{...affinity,resistance:false}});assert.equal(session(await read(poor)).instances[0].damage!.total,12);
 const orb=await create(),orbCast=await cast(orb,'chromatic-orb',1);await hit(orb,orbCast,0);await act(orb,{ability:'spell-roll-damage',castId:orbCast,index:0,damageType:'cold',rolls:[[1,1,1]],elementalAffinity:affinity},400);
 await act(orb,{ability:'spell-roll-damage',castId:orbCast,index:0,damageType:'fire',rolls:[[1,1,1]],elementalAffinity:affinity});assert.equal(session(await read(orb)).instances[0].damage!.total,7);
 await req(`/characters/${orb}/actions`,'POST',{type:'shortRest'});assert.equal(combat(await read(orb)).classState.sorcerer.affinityResistance,undefined);
 const manual=await create(7),manualCast=await cast(manual,'wall-of-fire',4);assert.equal(session(await read(manual)).profile.kind,'manual');
 await act(manual,{ability:'spell-manual-damage',castId:manualCast,index:0,effect:'Ogre entered wall: one damage roll before affinity',damageTriggered:true,groups:[{type:'fire',amount:10}],elementalAffinity:{...affinity,partId:'manual:0'}});assert.equal(session(await read(manual)).instances[0].damage!.total,14);
 await act(manual,{ability:'spell-manual-next',castId:manualCast,expectedCount:1});await act(manual,{ability:'spell-manual-damage',castId:manualCast,index:1,effect:'Later wall damage',damageTriggered:true,groups:[{type:'fire',amount:10}],elementalAffinity:{...affinity,partId:'manual:0'}},400);
 const frozen=await create(),frozenCast=await cast(frozen);await req(`/characters/${frozen}`,'PUT',{custom_ability_scores_json:'{"cha":30}'});
 await act(frozen,{...roll,castId:frozenCast,elementalAffinity:{...affinity,resistance:false}});assert.equal(session(await read(frozen)).instances[0].damage!.total,12,'use cast-time Charisma');
 const negative=await create(6,{ability_scores_json:'{"str":10,"dex":14,"con":14,"int":14,"wis":10,"cha":8}'}),negativeCast=await cast(negative);
 await act(negative,{...roll,castId:negativeCast,elementalAffinity:{...affinity,resistance:false}});assert.equal(session(await read(negative)).instances[0].damage!.total,7,'negative Charisma is not clamped to +1');
 const preset=await create(20),presetState=combat(await read(preset));presetState.presets=[dicePresetSchema.parse({id:'wish-fire',name:'Wish duplicates fire damage',sourceType:'spell',sourceId:'wish',category:'action',attack:false,attackAbility:'none',attackProficiency:false,attackBonus:0,parts:[{id:'fire',name:'Duplicated spell damage',count:2,die:6,bonus:0,ability:'none',damageType:'fire',optional:false,enabled:true,critical:false,condition:''}]})];
 assert.equal((await req(`/characters/${preset}`,'PUT',{combat_state_json:JSON.stringify(presetState)})).status,200);
 await act(preset,{ability:'cast-spell',spellId:'wish',pool:'regular',slotLevel:9,presetId:'wish-fire'});const presetCast=session(await read(preset)).cast.id;
 await act(preset,{ability:'spell-manual-damage',castId:presetCast,index:0,effect:'Wish duplicates one fire damage roll',damageTriggered:true,groups:[{type:'force',amount:0}],presetRolls:[[2,3]],elementalAffinity:{...affinity,partId:'preset:fire'}});assert.equal(session(await read(preset)).instances[0].damage!.total,9);
 const off=await create(),offCast=await cast(off);await req(`/characters/${off}`,'PUT',{_features:[{feature_id:'font-of-magic',name:'Font'}]});await act(off,{...roll,castId:offCast},400);
 for(const [color,type] of Object.entries({black:'acid',blue:'lightning',red:'fire',green:'poison',white:'cold'})){
  const typed=await create(6,{_rule_choices:[{choice_id:'choice--class-feature--dragon-ancestor--1--1',owner_type:'class_feature',owner_id:'dragon-ancestor',option_type:'class_feature',option_id:`draconic--option--${color}-dragon`,class_id:'sorcerer',level:1}]}),typedCast=await cast(typed,'chromatic-orb',1);await hit(typed,typedCast,0);
  await act(typed,{ability:'spell-roll-damage',castId:typedCast,index:0,damageType:type,rolls:[[1,1,1]],elementalAffinity:affinity});assert.equal(session(await read(typed)).instances[0].damage!.total,7);
  await act(typed,{ability:'receive-damage',amount:11,damageType:type});assert.equal((await read(typed)).current_hp,95);
 }
 const transmutedFeature='tcoe2020--sorcerer-metamagic-transmuted-spell';
 const transmuted=await create(6,{_features:['font-of-magic','spellcasting-sorcerer','dragon-ancestor','elemental-affinity','metamagic-1',transmutedFeature].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[{choice_id:'choice--class-feature--dragon-ancestor--1--1',owner_type:'class_feature',owner_id:'dragon-ancestor',option_type:'class_feature',option_id:'draconic--option--white-dragon',class_id:'sorcerer',level:1},{choice_id:'choice--core--metamagic--3',owner_type:'class_feature',owner_id:'metamagic-1',option_type:'class_feature',option_id:transmutedFeature,class_id:'sorcerer',level:3}]});
 await act(transmuted,{ability:'cast-spell',spellId:'fireball',pool:'regular',slotLevel:3,metamagic:'transmuted',damageConversion:{from:'fire',to:'cold'}});
 await act(transmuted,{...roll,castId:session(await read(transmuted)).cast.id});assert.equal(session(await read(transmuted)).instances[0].damage!.parts[0].type,'cold');assert.equal(session(await read(transmuted)).instances[0].damage!.total,12);assert.equal(used(await read(transmuted)),2);
 console.log('PASS Elemental Affinity: source, once-per-cast, critical modifier, multi-ray, manual damage, rerolls, choice type, resistance/nonstacking/expiry/rest, resource rollback, edit protection and portability');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
