import { trackedCreationBody } from './tracked-api-fixture.js';
import { FAVORED_FOE as FF, FAVORED_FOE_CHOICE, FAVORED_FOE_RESOURCE as RESOURCE } from '../shared/ranger-feature-choice.js';
import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(trackedCreationBody(path, method, body)) });
}
const read = async (id: number) => (await req(`/characters/${id}`)).json();
const combat = (record: { combat_state_json: string }) => readCombatState(record.combat_state_json);
async function action(id: number, selection: ClassCombatSelection, status = 200) {
  const before = await read(id), command = { type: 'resolveClassAction', selection, expectedRevision: before.revision, requestId: crypto.randomUUID() };
  const response = await req(`/characters/${id}/actions`, 'POST', command);
  assert.equal(response.status, status, await response.clone().text());
  if (status !== 200) {
    const after = await read(id);
    for (const field of ['revision', 'combat_state_json', 'current_hp', 'feature_resources_json', 'spell_slots_used_json', 'pact_slots_used']) assert.equal(after[field], before[field], `rollback ${field}`);
  }
  return { record: await response.json(), command };
}

const choice={choice_id:FAVORED_FOE_CHOICE,owner_type:'class_feature',owner_id:FF,option_type:'class_feature',option_id:FF,class_id:'ranger',level:1};
const mark={mode:'mark' as const,addDamage:true,firstHitThisTurn:true};
const weapon=(extra={}):ClassCombatSelection=>({ability:'weapon-roll',weaponId:'rapier',kind:'damage',options:{},hit:true,context:{attackTarget:{target:'Guard',creature:true}},...extra});
const resource=(r:{feature_resources_json:string})=>JSON.parse(r.feature_resources_json)[RESOURCE];
const next=async(id:number)=>{await action(id,{ability:'next-turn'});await action(id,{ability:'start-own-turn'});};
async function create(){
 const response=await req('/characters','POST',{name:'Favored Foe API acceptance',race_id:'human',class_id:'ranger',level:8,max_hp:60,current_hp:60,
 ability_scores_json:'{"str":14,"dex":14,"con":14,"int":12,"wis":18,"cha":18}',_classes:[{class_id:'ranger',level:6},{class_id:'warlock',level:2}],
 _features:[{feature_id:FF,name:'宿怨',name_en:'Favored Foe'}],_rule_choices:[choice],_inventory:[{equipment_id:'rapier',quantity:1}],
 _spells:[{spell_id:'eldritch-blast',spellcasting_source:'warlock',is_prepared:1}]});
 assert.equal(response.status,201,await response.clone().text());const id=(await response.json()).id;ids.push(id);return id;
}
async function put(id:number,patch:unknown){const before=await read(id);const response=await req(`/characters/${id}`,'PUT',patch,before.revision);assert.equal(response.status,200,await response.clone().text());return read(id);}
try {
 const id=await create();assert.equal(resource(await read(id)).max,3);
 const attack=await action(id,{...weapon(),kind:'attack',manual:[20]} as ClassCombatSelection);
 const damage={...weapon({attackId:attack.command.requestId,favoredFoe:mark,options:{critical:true},manual:[8,4]})};
 await action(id,{...damage,favoredFoe:{...mark,firstHitThisTurn:false}} as ClassCombatSelection,400);
 const hit=await action(id,damage), first=combat(hit.record), fid=first.classState.favoredFoe!.id;
 assert.equal(resource(hit.record).used,1);assert.equal(first.history[0].favoredFoe!.die,6);assert.equal(first.history[0].critical,true);assert.match(first.history[0].formula,/2d6/);assert.equal(first.history[0].rows[1].total,4);
 assert.equal((await req(`/characters/${id}/actions`,'POST',hit.command)).status,200);assert.equal((await read(id)).revision,hit.record.revision);
 assert.equal((await req(`/characters/${id}/actions`,'POST',{...hit.command,requestId:crypto.randomUUID()})).status,409);
 await action(id,damage,400);
 const edited=combat(await read(id));edited.classState.favoredFoe!.firstDamageTurn=null;edited.classState.usedThisTurn=[];edited.history[0].favoredFoe!.die=8;
 const kept=await put(id,{combat_state_json:JSON.stringify(edited)});assert.equal(combat(kept).history[0].favoredFoe!.die,6);assert.ok(combat(kept).classState.usedThisTurn.includes(FF));
 await action(id,weapon({favoredFoe:{mode:'damage',markId:fid,firstHitThisTurn:true},manual:[5,3]}),400);
 const exported=await(await req(`/characters/${id}/export`)).json(), imported=await req('/characters/import','POST',exported);assert.equal(imported.status,201,await imported.clone().text());const copy=(await imported.json()).id;ids.push(copy);
 assert.deepEqual(combat(await read(copy)).classState.favoredFoe,first.classState.favoredFoe);assert.equal(resource(await read(copy)).used,1);
 await next(copy);await action(copy,weapon({favoredFoe:{mode:'damage',markId:fid,firstHitThisTurn:true},manual:[5,3]}));assert.equal(resource(await read(copy)).used,1);
 const short=await req(`/characters/${copy}/actions`,'POST',{type:'shortRest'});assert.equal(short.status,200,await short.clone().text());assert.equal(combat(await read(copy)).classState.favoredFoe!.state,'ended');assert.equal(resource(await read(copy)).used,1);
 const long=await req(`/characters/${copy}/actions`,'POST',{type:'longRest'});assert.equal(long.status,200,await long.clone().text());assert.equal(resource(await read(copy)).used,0);
 const old=combat(await read(copy));old.classState.favoredFoe!.state='active';old.classState.favoredFoe!.remainingSeconds=60;old.concentration=FF;old.concentrationCastId=fid;
 const nonResurrected=combat(await put(copy,{combat_state_json:JSON.stringify(old)}));assert.equal(nonResurrected.classState.favoredFoe!.state,'ended');assert.equal(nonResurrected.concentration,'');
 await next(id);await action(id,{ability:'end-favored-foe',markId:fid});assert.equal(combat(await read(id)).concentration,'');assert.equal(resource(await read(id)).used,1);
 await action(id,{ability:'end-favored-foe',markId:fid},400);
 // Source removal cannot leave a usable resource or concentration behind after reload.
 const source=await create();await action(source,weapon({favoredFoe:mark,manual:[4,2]}));const removed=await put(source,{_rule_choices:[]});
 assert.equal(combat(removed).classState.favoredFoe!.endedReason,'source-removed');assert.equal(combat(removed).concentration,'');await action(source,weapon({favoredFoe:mark}),400);
 const restored=await put(source,{_rule_choices:[choice]});assert.equal(combat(restored).classState.favoredFoe!.state,'ended');assert.equal(combat(restored).concentration,'');
 // Spell attack evidence and shared opportunity survive generic sheet edits.
 const caster=await create();await action(caster,{ability:'cast-spell',spellId:'eldritch-blast',castingClass:'warlock'});
 const castId=combat(await read(caster)).classState.spellRolls[0].cast.id;
 await action(caster,{ability:'spell-roll-attack',castId,index:0,target:'Guard',rolls:[20]});
 await action(caster,{ability:'spell-roll-damage',castId,index:0,favoredFoe:mark,rolls:[[2,3],[1,2]]});
 const beforeSpell=combat(await read(caster)), editSpell=structuredClone(beforeSpell);editSpell.classState.spellRolls[0].instances[0].favoredFoe!.die=8;editSpell.classState.spellRolls[0].instances[0].markAttack!.foe!.turn=999;
 const protectedSpell=combat(await put(caster,{combat_state_json:JSON.stringify(editSpell)}));
 assert.deepEqual(protectedSpell.classState.spellRolls[0].instances[0].favoredFoe,beforeSpell.classState.spellRolls[0].instances[0].favoredFoe);
 assert.deepEqual(protectedSpell.classState.spellRolls[0].instances[0].markAttack,beforeSpell.classState.spellRolls[0].instances[0].markAttack);
 await action(caster,weapon({favoredFoe:{mode:'damage',markId:protectedSpell.classState.favoredFoe!.id,firstHitThisTurn:true}}),400);
 console.log('PASS Favored Foe API: actual replacement, critical, rollback, duplicate/conflict, cross-entry turn limit, sheet evidence protection, import/reload, short/long rest, source removal and no resurrection');
} finally {for(const id of ids) assert.equal((await req(`/characters/${id}`,'DELETE')).status,200);}
