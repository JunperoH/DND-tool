import { assertHttpStatus } from './http-test-response.js';
import {knowsAdeptMetamagic,ADEPT_CHOICE,hasMetamagicAdept,adeptSpellcastingPrerequisite} from '../shared/metamagic-points.js';
import assert from 'node:assert/strict';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()},r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200)for(const k of ['revision','combat_state_json','feature_resources_json','spell_slots_used_json'])assert.equal(after[k],before[k],k);return {after,command};}
async function create(level=18,extra={}){const r=await req('/characters','POST',{name:'Tides acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'wild-magic',level,max_hp:100,current_hp:100,ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',_classes:[{class_id:'sorcerer',subclass_id:'wild-magic',level}],_features:['font-of-magic','wild-magic--tides-of-chaos--lvl1'].map(feature_id=>({feature_id,name:feature_id})),_spells:['thunderwave','fire-bolt','misty-step'].map(spell_id=>({spell_id,spellcasting_source:'sorcerer'})),...extra});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);return id;}



const racial=(custom=false)=>({choice_id:custom?'choice--race--tcoe2020-custom-lineage--0--2':'choice--subrace--variant-human--0--3',owner_type:custom?'race':'subrace',owner_id:custom?'tcoe2020-custom-lineage':'variant-human',option_type:'feat',option_id:'metamagic-adept',level:0});
const picks=['metamagic-subtle-spell','metamagic-empowered-spell'].map(option_id=>({choice_id:ADEPT_CHOICE,owner_type:'feat',owner_id:'metamagic-adept',option_type:'class_feature',option_id,level:0}));
const pool=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)['rule:feat:metamagic-adept'];
try{
 for(const custom of [false,true]){
  const id=await create(1,{race_id:custom?'tcoe2020-custom-lineage':'human',subrace_id:custom?null:'variant-human',_classes:[{class_id:'sorcerer',level:1}],_features:[],_rule_choices:[racial(custom),...picks]});let r=await read(id);assert.equal(pool(r).max,2);assert.equal(knowsAdeptMetamagic(r,'metamagic-subtle-spell'),true);
  for(const c of [{...r,race_id:'elf'},{...r,ruleChoices:[...r.ruleChoices,r.ruleChoices[0]]},{...r,ruleChoices:r.ruleChoices.map((row:{choice_id:string})=>row.choice_id===ADEPT_CHOICE?{...row,class_id:'sorcerer',level:1}:row)}])assert.equal(knowsAdeptMetamagic(c,'metamagic-subtle-spell'),false);
  for(const class_id of ['fighter','rogue','paladin','ranger']){
   const laterCaster={...r,class_id,classes:[{class_id,subclass_id:class_id==='fighter'?'eldritch-knight':class_id==='rogue'?'arcane-trickster':null,level:4},{class_id:'sorcerer',level:1}]};
   assert.equal(adeptSpellcastingPrerequisite(laterCaster),true);
   assert.equal(hasMetamagicAdept(laterCaster),false,'Later Spellcasting cannot qualify a level-one racial feat');
   assert.equal(knowsAdeptMetamagic(laterCaster,'metamagic-subtle-spell'),false);
  }
  const lateId=await create(5,{class_id:'fighter',subclass_id:null,race_id:custom?'tcoe2020-custom-lineage':'human',subrace_id:custom?null:'variant-human',_classes:[{class_id:'fighter',level:4},{class_id:'sorcerer',level:1}],_features:[],_spells:[],_rule_choices:[racial(custom),...picks]});
  const late=await read(lateId);assert.equal(pool(late),undefined);assert.equal(hasMetamagicAdept(late),false);
  r=(await act(id,{ability:'cast-spell',spellId:'fire-bolt',metamagic:'subtle'})).after;assert.equal(pool(r).used,1);assert.equal(JSON.parse(r.feature_resources_json)['rule:sorcerer:font-of-magic'],undefined);
  const copy=await(await req(`/characters/${id}/copy`,'POST')).json();ids.push(copy.id);assert.equal(knowsAdeptMetamagic(copy,'metamagic-subtle-spell'),true);assert.equal(pool(copy).used,1);
 }
 const noncaster=await create(4,{class_id:'fighter',_classes:[{class_id:'fighter',level:4}],_level_choices:[{class_id:'fighter',level:4,choice_type:'feat',feat_id:'metamagic-adept'}],_rule_choices:picks});const r=await read(noncaster);assert.equal(hasMetamagicAdept(r),false);assert.equal(pool(r),undefined);
 for(const [class_id,subclass_id,level,expected] of [['paladin',null,1,false],['paladin',null,2,true],['ranger',null,1,false],['ranger',null,2,true],['fighter','eldritch-knight',2,false],['fighter','eldritch-knight',3,true],['rogue','arcane-trickster',3,true],['rogue','thief',4,false],['warlock',null,1,true],['artificer',null,1,true]] as const)assert.equal(adeptSpellcastingPrerequisite({...r,classes:[{class_id,subclass_id,level}]}),expected);
 console.log('PASS Adept racial grants: variant human/custom lineage, level-one caster, source metadata and duplicate gates, real cast without Font, copy, Spellcasting/Pact prerequisite and subclass thresholds');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
