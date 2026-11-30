import { assertHttpStatus } from './http-test-response.js';
import {dicePresetSchema} from '../shared/combat.js';
import {castMetamagicProfiles} from '../shared/spell-metamagic.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {SORCERY_POINTS} from '../shared/sorcerer-combat.js';
import {desktopSpellSettlement} from '../server/desktop-spell-settlement.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=6,twin=false){const r=await req('/characters','POST',{name:'Healing API',race_id:'human',class_id:'sorcerer',subclass_id:'divine-soul',level,max_hp:40,current_hp:30,ability_scores_json:'{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'divine-soul',level}],_spells:['wish','cure-wounds','healing-word',...(level>=9?['mass-cure-wounds','mass-healing-word']:[])].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),_rule_choices:twin?[{choice_id:'choice--core--metamagic--3',option_type:'class_feature',option_id:castMetamagicProfiles.twinned.feature,owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',level:3}]:[],_features:[...(twin?['metamagic-1',castMetamagicProfiles.twinned.feature]:[]),'divine-soul--empowered-healing--lvl6','divine-soul--divine-magic--lvl1','spellcasting-sorcerer','font-of-magic'].map(feature_id=>({feature_id,name:feature_id}))});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}
const damage=(r:{combat_state_json:string})=>combat(r).classState.spellRolls[0].instances[0].damage!;
try{
 const id=await create(20),state=combat(await read(id));state.presets=[dicePresetSchema.parse({id:'wish-heal',name:'Wish: duplicate Cure Wounds',sourceType:'spell',sourceId:'wish',category:'action',attack:false,attackAbility:'none',attackProficiency:false,attackBonus:0,parts:[{id:'heal',name:'Duplicated healing',count:2,die:8,bonus:4,ability:'none',damageType:'healing',optional:false,enabled:true,critical:false,condition:''}]})];
 const installed=await req(`/characters/${id}`,'PUT',{combat_state_json:JSON.stringify(state)});assert.equal(installed.status,200);
 const casted=(await act(id,{ability:'cast-spell',spellId:'wish',castingClass:'sorcerer',slotLevel:9,pool:'regular',presetId:'wish-heal'})).after,castId=combat(casted).classState.spellRolls[0].cast.id;
 const staged={ability:'spell-stage-damage',castId,index:0,stageId:'preset',damageTriggered:true};
 await act(id,{...staged,presetRolls:[[7,2]]},400);
 const rolled=(await act(id,staged)).after,original=damage(rolled);
 const liveView = desktopSpellSettlement(rolled, combat(rolled), combat(rolled).classState.spellRolls[0].cast);
 assert.deepEqual(liveView.presetHealingEmpower, [true]);
 const [first,second]=original.healing![0].dice;
 assert.equal(original.total,0);assert.equal(original.manual,false);assert.equal(original.healing![0].total,first.value+second.value+4);
 const command={ability:'empower-preset-healing',castId,index:0,damageId:original.id,expectedHealingRevision:1,spellHealingDice:true,stillResolving:true,dice:[{part:0,die:0}],rolls:[1]};
 await act(id,{...command,spellHealingDice:false},400);await act(id,{...command,rolls:[9]},400);await act(id,{...command,dice:[{part:1,die:0}]},400);
 const changed=await act(id,command),updated=damage(changed.after);assert.equal(updated.healing![0].total,second.value+5);assert.equal(updated.healing![0].dice[0].original,first.value);assert.equal(updated.healing![0].dice[0].value,1);assert.equal(updated.healingRevision,2);assert.equal(updated.revision,original.revision);assert.equal(updated.total,original.total);assert.deepEqual(updated.parts,original.parts);assert.equal(combat(changed.after).history[0].adjustmentOf,original.healingId);assert.equal(JSON.parse(changed.after.feature_resources_json)[SORCERY_POINTS].used,1);
 const changedView = desktopSpellSettlement(changed.after, combat(changed.after), combat(changed.after).classState.spellRolls[0].cast);
 assert.notEqual(changedView.presetHealingEmpower?.[0], true);
 assert.equal(changedView.rolls?.instances[0].damage?.healingRevision, 2);
 assert.equal((await req(`/characters/${id}/actions`,'POST',changed.command)).status,200);await act(id,command,400);
 const applied={ability:'spell-preset-healing-applied',castId,index:0,damageId:original.id,target:'Ally',appliedOnTarget:true};await act(id,applied,400);await act(id,{...applied,expectedHealingRevision:2});await act(id,{...command,expectedHealingRevision:2},400);
 const copied=await (await req(`/characters/${id}/copy`,'POST')).json();ids.push(copied.id);assert.deepEqual(damage(copied).healing,updated.healing);
 console.log('PASS preset healing: actual Wish cast/preset, selected lower reroll, separate healing revision, damage unchanged, proof/version rejection, locked application and copy');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
