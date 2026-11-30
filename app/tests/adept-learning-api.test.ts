import { assertHttpStatus } from './http-test-response.js';
import {knowsAdeptMetamagic,ADEPT_CHOICE} from '../shared/metamagic-points.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Tides acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const feat=[{class_id:'wizard',level:4,choice_type:'feat',feat_id:'metamagic-adept'}];
const picks=['metamagic-subtle-spell','metamagic-empowered-spell'].map(option_id=>({choice_id:ADEPT_CHOICE,owner_type:'feat',owner_id:'metamagic-adept',option_type:'class_feature',option_id,class_id:'wizard',level:4}));
const pool=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)['rule:feat:metamagic-adept'];
try{
 const id=await create(4,{class_id:'wizard',subclass_id:null,_classes:[{class_id:'wizard',level:4}],_level_choices:feat,_rule_choices:picks,_features:[{feature_id:'spellcasting-wizard',name:'Spellcasting'}],_spells:[{spell_id:'fire-bolt',spellcasting_source:'wizard'}]});let r=await read(id);assert.equal(knowsAdeptMetamagic(r,'metamagic-subtle-spell'),true);assert.equal(knowsAdeptMetamagic(r,'metamagic-empowered-spell'),true);assert.equal(knowsAdeptMetamagic(r,'metamagic-quickened-spell'),false);
 for(const rows of [[picks[0]],[picks[0],picks[0]],[...picks,{...picks[0],option_id:'metamagic-quickened-spell'}],picks.map(p=>({...p,owner_type:'class_feature'})),picks.map(p=>({...p,level:3})),picks.map(p=>({...p,class_id:'sorcerer'}))])assert.equal(knowsAdeptMetamagic({...r,ruleChoices:rows},'metamagic-subtle-spell'),false);
 await act(id,{ability:'cast-spell',spellId:'fire-bolt',metamagic:'quickened'},400);
 const first=await act(id,{ability:'cast-spell',spellId:'fire-bolt',metamagic:'subtle'});r=first.after;assert.equal(pool(r).used,1);assert.equal(combat(r).classState.spellCasts[0].metamagic,'subtle');assert.equal(JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'],undefined);
 assert.equal((await req(`/characters/${id}/actions`,'POST',first.command)).status,200);assert.equal((await read(id)).revision,r.revision);
 const copied=await(await req(`/characters/${id}/copy`,'POST')).json();ids.push(copied.id);assert.equal(knowsAdeptMetamagic(copied,'metamagic-subtle-spell'),true);assert.equal(pool(copied).used,1);
 console.log('PASS Adept learning: wizard without sorcerer levels, two distinct selected feat options, metadata/level gates, actual cast restricted payment, unknown option rollback, replay and copy');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
