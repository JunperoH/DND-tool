import { assertHttpStatus } from './http-test-response.js';
import assert from 'node:assert/strict';
import {readCombatState} from '../shared/combat.js';
import {FAVORED_BY_GODS,FAVORED_BY_GODS_RESOURCE} from '../shared/sorcerer-favored.js';
const base=process.env.API_BASE!;if(!base||/:3001(?:\/|$)/.test(base))throw Error('Use isolated stack');
const ids:number[]=[];
const req=(p:string,method='GET',body?:unknown)=>fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
const read=async(id:number)=>(await req(`/characters/${id}`)).json();
const combat=(r:{combat_state_json:string})=>readCombatState(r.combat_state_json);
const check=(r:{combat_state_json:string})=>combat(r).classState.concentrationChecks.at(-1)!;
async function act(id:number,selection:unknown,status=200){const before=await read(id),command={type:'resolveClassAction',selection,expectedRevision:before.revision,requestId:crypto.randomUUID()};const r=await req(`/characters/${id}/actions`,'POST',command);await assertHttpStatus(r, status);const after=await read(id);if(status!==200){assert.equal(after.revision,before.revision);assert.equal(after.combat_state_json,before.combat_state_json);assert.equal(after.feature_resources_json,before.feature_resources_json);}return after;}
async function create(genius=false,fighter=false){const classes=[{class_id:'sorcerer',subclass_id:'divine-soul',level:3},...(genius?[{class_id:'artificer',level:7}]:[]),...(fighter?[{class_id:'fighter',level:9}]:[])];
const r=await req('/characters','POST',{name:'Favored concentration acceptance',race_id:'human',class_id:'sorcerer',subclass_id:'divine-soul',level:classes.reduce((sum,c)=>sum+c.level,0),max_hp:80,current_hp:80,_classes:classes,_spells:[{spell_id:'bless',spellcasting_source:'sorcerer'}],_features:[FAVORED_BY_GODS,'divine-soul--divine-magic--lvl1','spellcasting-sorcerer',...(genius?['artificer--flash-of-genius--lvl7']:[]),...(fighter?['indomitable-1-use']:[])].map(feature_id=>({feature_id,name:feature_id}))});await assertHttpStatus(r, 201);const id=(await r.json()).id;ids.push(id);await act(id,{ability:'cast-spell',spellId:'bless',castingClass:'sorcerer',pool:'regular',slotLevel:1});return id;}
const favor=(r:{combat_state_json:string},rolls=[4,4])=>({ability:'favored-concentration-save',checkId:check(r).id,resultId:check(r).result!.id,stillResolving:true,rolls});
try{
 for(const genius of [false,true]){
 const id=await create(genius),before=await read(id);const damage=await act(id,{ability:'receive-damage',amount:1});const failed=await act(id,{ability:'roll-concentration-save',checkId:check(damage).id,rolls:[1],genius});assert.equal(check(failed).status,'decision');
 const passed=await act(id,favor(failed));assert.equal(check(passed).status,'passed');assert.equal(combat(passed).concentration,'bless');assert.equal(combat(passed).concentrationCastId,combat(before).concentrationCastId);assert.equal(passed.current_hp,before.current_hp-1);
 assert.deepEqual(check(passed).result!.dice,[1]);assert.equal(check(passed).result!.total,check(failed).result!.total+8);assert.equal(JSON.parse(passed.feature_resources_json)[FAVORED_BY_GODS_RESOURCE].used,1);
 assert.deepEqual(combat(passed).history[0].rows.find(row=>row.name==='众神眷恩')?.dice,[4,4]);await act(id,favor(failed),400);
 const next=await act(id,{ability:'receive-damage',amount:1});const nextFailed=await act(id,{ability:'roll-concentration-save',checkId:check(next).id,rolls:[1]});await act(id,favor(nextFailed),400);
 await act(id,{ability:'end-concentration-check',checkId:check(nextFailed).id,endConcentration:true});assert.equal(combat(await read(id)).concentration,'');
 }
 const id=await create();const damage=await act(id,{ability:'receive-damage',amount:30});const failed=await act(id,{ability:'roll-concentration-save',checkId:check(damage).id,rolls:[1]});const stillFailed=await act(id,favor(failed,[1,1]));assert.equal(check(stillFailed).status,'decision');assert.equal(combat(stillFailed).concentration,'bless');await act(id,favor(stillFailed),400);
 await act(id,{ability:'end-concentration-check',checkId:check(stillFailed).id,endConcentration:true});assert.equal(combat(await read(id)).concentration,'');
 const fighter=await create(false,true);const hit=await act(fighter,{ability:'receive-damage',amount:30});const failure=await act(fighter,{ability:'roll-concentration-save',checkId:check(hit).id,rolls:[1]});const boosted=await act(fighter,favor(failure,[1,1]));assert.equal(check(boosted).status,'decision');
 const rerolled=await act(fighter,{ability:'reroll-concentration-save',checkId:check(boosted).id,resultId:check(boosted).result!.id,method:'indomitable',roll:20,acceptNewResult:true});assert.equal(check(rerolled).status,'passed');assert.equal(check(rerolled).result!.total,20+check(boosted).result!.bonus);assert.deepEqual(check(rerolled).result!.favoredByGods?.dice,[1,1]);
 console.log('PASS favored concentration: actual Bless retained, damage not reapplied, Genius-first rescue, exhaustion, stale rejection, failed result and explicit ending');
}finally{for(const id of ids)await req(`/characters/${id}`,'DELETE');}
