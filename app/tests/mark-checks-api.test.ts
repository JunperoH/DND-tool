import assert from 'node:assert/strict';
import type { ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';

const base = process.env.API_BASE!;
if (!base || /:3001(?:\/|$)/.test(base)) throw Error('Use the isolated test stack');
const ids: number[] = [];
async function req(path: string, method = 'GET', body?: unknown, revision?: number) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(revision ? { 'If-Match': String(revision) } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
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

try {
  for (const spell of ['hex','hunters-mark']) {
    const cls=spell==='hex'?'warlock':'ranger', level=spell==='hex'?3:5;
    const response=await req('/characters','POST',{name:'Mark check API acceptance',race_id:'human',class_id:cls,level,max_hp:50,current_hp:50,
      ability_scores_json:'{"str":14,"dex":14,"con":14,"int":10,"wis":18,"cha":18}',_classes:[{class_id:cls,level}],_features:[],
      _spells:[{spell_id:spell,spellcasting_source:cls,is_prepared:1}]});
    assert.equal(response.status,201,await response.clone().text());const id=(await response.json()).id;ids.push(id);
    const cast=await action(id,{ability:'cast-spell',spellId:spell,pool:spell==='hex'?'pact':'regular',slotLevel:spell==='hex'?2:1,
      targetMark:{target:'Guard',eligibleCreature:true,...(spell==='hex'?{hexAbility:'wis' as const}:{})}});
    const castId=cast.command.requestId;
    const selection:ClassCombatSelection=spell==='hex'?{ability:'roll-hex-target-check',castId,target:'Guard',attribute:'wis',targetModifier:3,targetCanCheck:true,rolls:[2,17],dc:12}
      :{ability:'roll-ability-check',attribute:'wis',skill:'perception',markSearch:{castId,target:'Guard',findingTarget:true},rolls:[2,17],dc:12};
    await action(id,{...selection,rolls:[12]},400);
    const checked=await action(id,selection), check=combat(checked.record).classState.abilityChecks.at(-1)!;
    assert.equal(check.mode,spell==='hex'?'disadvantage':'advantage');
    assert.equal(check.original.total,spell==='hex'?5:21);assert.equal(check.markEvidence?.castId,castId);
    assert.equal(checked.record.pact_slots_used,cast.record.pact_slots_used);
    assert.equal(checked.record.spell_slots_used_json,cast.record.spell_slots_used_json);
    const replay=await req(`/characters/${id}/actions`,'POST',checked.command);
    assert.equal(replay.status,200);assert.equal((await replay.json()).revision,checked.record.revision);
    assert.equal((await req(`/characters/${id}/actions`,'POST',{...checked.command,requestId:crypto.randomUUID()})).status,409);
    const exported=await (await req(`/characters/${id}/export`)).json();
    const imported=await req('/characters/import','POST',exported);assert.equal(imported.status,201,await imported.clone().text());
    const copy=(await imported.json()).id;ids.push(copy);
    assert.deepEqual(combat(await read(copy)).classState.abilityChecks.at(-1),check);
    const rest=await req(`/characters/${copy}/actions`,'POST',{type:'shortRest'});assert.equal(rest.status,200,await rest.clone().text());
    assert.equal(combat(await read(copy)).classState.targetMark?.state,'ended');
    await action(copy,selection,400);
    assert.equal(combat(await read(copy)).classState.abilityChecks.at(-1)!.original.total,check.original.total,'rest preserves past evidence');
    await action(copy,{ability:'close-ability-check',checkId:check.id,resolvedOrCancelled:true});
    assert.equal(combat(await read(copy)).classState.abilityChecks.length,0);
  }
  console.log('PASS mark check API: both spells, typed subjects, target modifiers, dice rollback, unchanged costs, replay/conflict, import/reload, rest expiry and historic checks');
} finally { for(const id of ids) assert.equal((await req(`/characters/${id}`,'DELETE')).status,200); }
