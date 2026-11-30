import { assertHttpStatus } from './http-test-response.js';
import {ADEPT_CHOICE} from '../shared/metamagic-points.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Tides acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const feat=[{class_id:'wizard',level:4,choice_type:'feat',feat_id:'metamagic-adept'}];
const picks=(names:string[])=>names.map(option_id=>({choice_id:ADEPT_CHOICE,owner_type:'feat',owner_id:'metamagic-adept',option_type:'class_feature',option_id,class_id:'wizard',level:4}));
const original=['metamagic-subtle-spell','metamagic-empowered-spell'];
async function edit(id:number,body:unknown,status=200){const before=await read(id);const response=await req(`/characters/${id}`,'PUT',body);await assertHttpStatus(response, status);if(status!==200)assert.equal((await read(id)).revision,before.revision);return read(id);}
const ledger=(r:{combat_state_json:string})=>combat(r).classState.sorcerer.adeptLearning!;
try{
 const id=await create(4,{class_id:'wizard',subclass_id:null,_classes:[{class_id:'wizard',level:4}],_level_choices:feat,_rule_choices:picks(original),_features:[],_spells:[]});assert.deepEqual(ledger(await read(id)).options,original);
 await edit(id,{_rule_choices:picks(['metamagic-distant-spell',original[1]])},400);
 await edit(id,{level:8,_classes:[{class_id:'wizard',level:8}],_rule_choices:picks(['metamagic-distant-spell','metamagic-careful-spell'])},400);
 let r=await edit(id,{level:8,_classes:[{class_id:'wizard',level:8}],_rule_choices:picks(['metamagic-distant-spell',original[1]])});assert.deepEqual(ledger(r).used,['wizard:8']);
 await req(`/characters/${id}/actions`,'POST',{type:'longRest'});await edit(id,{_rule_choices:picks(original)},400);
 await edit(id,{level:4,_classes:[{class_id:'wizard',level:4}]});await edit(id,{level:8,_classes:[{class_id:'wizard',level:8}],_rule_choices:picks(original)},400);
 await edit(id,{_level_choices:[]});await edit(id,{_level_choices:feat,_rule_choices:picks(original)},400);await edit(id,{_level_choices:feat});
 r=await edit(id,{level:12,_classes:[{class_id:'wizard',level:12}]});assert.deepEqual(ledger(r).pending,['wizard:12']);r=await edit(id,{_rule_choices:picks(original)});assert.deepEqual(ledger(r).used,['wizard:8','wizard:12']);
 const copy=await(await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.deepEqual(ledger(copy),ledger(r));await edit(copy.id,{_rule_choices:picks(['metamagic-careful-spell',original[1]])},400);
 const multi=await create(4,{class_id:'wizard',subclass_id:null,_classes:[{class_id:'wizard',level:4}],_level_choices:feat,_rule_choices:picks(original),_features:[],_spells:[]});
 r=await edit(multi,{level:8,_classes:[{class_id:'wizard',level:4},{class_id:'fighter',level:4}],_rule_choices:picks(['metamagic-distant-spell',original[1]])});assert.deepEqual(ledger(r).used,['fighter:4']);
 await edit(multi,{level:9,_classes:[{class_id:'wizard',level:4},{class_id:'fighter',level:5}],_rule_choices:picks(original)},400);
 r=await edit(multi,{level:12,_classes:[{class_id:'wizard',level:4},{class_id:'fighter',level:8}],_rule_choices:picks(['metamagic-careful-spell','metamagic-quickened-spell'])});assert.deepEqual(ledger(r).used,['fighter:4','fighter:6','fighter:8']);assert.deepEqual(ledger(r).pending,[]);
 console.log('PASS Adept advancement: no same-level replacement, one per new ASI, atomic double-change rejection, deferred selection, rest/down-up/removal no refund, copy retains ledger, multiclass Fighter 4/6/8 opportunities and non-ASI rejection');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
