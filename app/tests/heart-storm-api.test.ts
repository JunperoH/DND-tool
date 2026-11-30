import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=7,extra={}){const r=await req('/characters','POST',{name:'Dragon Wings acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'storm-sorcery',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level}],_features:['storm-sorcery--heart-of-the-storm--lvl6','spellcasting-sorcerer'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','fireball','chromatic-orb'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}


const burst={triggerType:'thunder',damageType:'lightning',visibleWithin10:true,targets:[{name:'Guard',resistant:true},{name:'Ogre',vulnerable:true},{name:'Elemental',immune:true}]};
const cast={ability:'cast-spell',spellId:'thunderwave',pool:'regular',slotLevel:1,heartStorm:burst};
const receipt=(r:{combat_state_json:string})=>combat(r).classState.spellCasts[0];
try{
 const id=await create();await act(id,{ability:'receive-damage',amount:11,damageType:'lightning',resistant:true});assert.equal((await read(id)).current_hp,95);
 await act(id,{ability:'receive-damage',amount:11,damageType:'thunder'});assert.equal((await read(id)).current_hp,90);await act(id,{ability:'receive-damage',amount:11,damageType:'fire'});assert.equal((await read(id)).current_hp,79);
 await act(id,{...cast,heartStorm:{...burst,visibleWithin10:false}},400);await act(id,{...cast,spellId:'fireball',slotLevel:3},400);await act(id,{ability:'cast-spell',spellId:'fire-bolt',heartStorm:burst},400);
 const first=await act(id,cast),heart=receipt(first.after).heartStorm!;assert.equal(heart.baseDamage,3);assert.deepEqual(heart.targets.map(t=>t.damage),[1,6,0]);assert.equal(heart.damageType,'lightning');
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal(JSON.parse((await read(id)).spell_slots_used_json)[0],1);
 await act(id,{...cast,heartStorm:{...burst,targets:[{name:'Guard'},{name:'guard'}]}},400);
 const copy=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(receipt(copy).heartStorm,heart);
 const doc=await (await req(`/characters/${id}/export`)).json(),imported=await (await req('/characters/import','POST',doc)).json();assert.ok(imported.id);ids.push(imported.id);assert.deepEqual(receipt(imported).heartStorm,heart);
 const orb=await create();await act(orb,{...cast,spellId:'chromatic-orb',heartStorm:{...burst,triggerType:'lightning'}});const os=combat(await read(orb)).classState.spellRolls[0];assert.deepEqual(os.profile.damageChoices,['lightning']);
 await act(orb,{ability:'spell-roll-attack',castId:os.cast.id,index:0,target:'Guard',rolls:[20]});await act(orb,{ability:'spell-roll-damage',castId:os.cast.id,index:0,damageType:'fire',rolls:[[1,1,1,1,1,1]]},400);
 for(const bad of [await create(5),await create(7,{_classes:[{class_id:'sorcerer',subclass_id:'draconic',level:7}]}),await create(7,{_features:[{feature_id:'storm-sorcery--heart-of-the-storm--lvl6',name:'Fake',is_custom:1}]})])await act(bad,cast,400);
 const trans=await create(7,{_features:['storm-sorcery--heart-of-the-storm--lvl6','spellcasting-sorcerer','font-of-magic','metamagic-1','tcoe2020--sorcerer-metamagic-transmuted-spell'].map(feature_id=>({feature_id,name:feature_id})),_rule_choices:[{choice_id:'choice--core--metamagic--3',owner_type:'class_feature',owner_id:'metamagic-1',option_type:'class_feature',option_id:'tcoe2020--sorcerer-metamagic-transmuted-spell',class_id:'sorcerer',level:3}]});
 await act(trans,{...cast,spellId:'fireball',slotLevel:3,metamagic:'transmuted',damageConversion:{from:'fire',to:'lightning'},heartStorm:{...burst,triggerType:'lightning'}});assert.equal(receipt(await read(trans)).heartStorm!.baseDamage,3);
 const mixed=await create(10,{_classes:[{class_id:'sorcerer',subclass_id:'storm-sorcery',level:6},{class_id:'wizard',level:4}],_spells:[{spell_id:'thunderwave',spellcasting_source:'wizard',is_prepared:1}]});await act(mixed,{...cast,castingClass:'wizard'});assert.equal(receipt(await read(mixed)).heartStorm!.baseDamage,3,'use sorcerer level, not total level');
 const immune=await create(18,{_features:[{feature_id:'storm-sorcery--wind-soul--lvl18',name:'Wind Soul'}]});for(const damageType of ['lightning','thunder'])await act(immune,{ability:'receive-damage',amount:50,damageType,vulnerable:true});assert.equal((await read(immune)).current_hp,100);
 const below=await create(17,{_features:[{feature_id:'storm-sorcery--wind-soul--lvl18',name:'Wind Soul'}]});await act(below,{ability:'receive-damage',amount:11,damageType:'lightning'});assert.equal((await read(below)).current_hp,95,'level 17 retains Heart resistance, not Wind Soul immunity');
 const novice=await create(5);await act(novice,{ability:'receive-damage',amount:11,damageType:'lightning'});assert.equal((await read(novice)).current_hp,89);
 console.log('PASS Heart of the Storm: resistance/immunity gates, actual spell/source, fixed eruption and target reductions, choice locking, replay/rollback, copy/import');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
