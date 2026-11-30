import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { CharacterExportDocument, CharacterRecord } from '../shared/character-document.js';
import { readCombatState } from '../shared/combat.js';
import { trackedCreationBody } from './tracked-api-fixture.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-rituals-'));
process.env.CHARACTERS_DB_PATH = join(directory, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
const { desktopRouter } = await import('../server/desktop-routes.js');
const { apiRouter } = await import('../server/api-router.js');
const { dispatchDesktopCall } = await import('../server/desktop-transport.js');
const app = express();
app.use(express.json());
app.use('/api/desktop', desktopRouter);
app.use('/api', apiRouter());

type Plan = { source: string; spellId: string; nameEn: string; seconds: number; issue: string | null; materials: Record<string, unknown> };
type RitualView = {
  ritualPlans: Plan[];
  spells: Array<{ spellId: string; rituals: Plan[] }>;
  spellCasting: { inventory: Array<{ itemKey: string; nameEn: string }> };
  rituals: Array<{
    canFinish: boolean; elapsed: number; seconds: number; status: string; consumedBy: string | null;
    materials?: { items: unknown[] }; materialRequirement: { requirementEn?: string };
  }>;
};

async function call<T = CharacterRecord>(method: 'GET' | 'POST', path: string, body?: unknown, status = 200) {
  const result = await dispatchDesktopCall(app, {method, path: '/api' + path, body});
  assert.equal(result.status, status, JSON.stringify(result.body));
  return result.body as T;
}

try {
  await initDatabases();
  let character = await call('POST', '/characters', trackedCreationBody('/characters', 'POST', {
    name: 'Desktop ritual parity', race_id: 'human', class_id: 'artificer', level: 8, max_hp: 45, current_hp: 45,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
    _classes: [{class_id: 'artificer', level: 5}, {class_id: 'wizard', level: 3}],
    _features: ['artificer--spellcasting--lvl1', 'spellcasting-wizard'].map(feature_id => ({feature_id, name: feature_id})),
    _spells: [
      ...['identify', 'magic-mouth'].map(spell_id => ({spell_id, spellcasting_source: 'artificer', is_prepared: 1})),
      ...['find-familiar', 'comprehend-languages'].map(spell_id => ({spell_id, spellcasting_source: 'wizard', is_prepared: 0})),
    ],
    _inventory: [{equipment_id: 'thieves-tools', quantity: 1}, {custom_name: 'Jade dust and honeycomb', quantity: 2},
      {custom_name: 'Pearl and owl feather', quantity: 1}, {custom_name: 'Incense', quantity: 1}, {custom_name: 'Charcoal and herbs', quantity: 1}],
  }), 201);
  const id = character.id;
  character = await call('POST', '/characters/' + id + '/actions', {
    type: 'spendSpellSlot', pool: 'regular', level: 1, expectedRevision: character.revision,
  });
  const initialCharacter = character;
  const view = () => call<RitualView>('GET', '/desktop/combat/' + id);
  const slots = character.spell_slots_used_json;
  const [tools, jade, pearl, incense, charcoal] = character.inventory.map(item => item.instance_id);
  assert.ok(tools && jade && pearl && incense && charcoal);
  const quantity = (key: string) => character.inventory.find(item => item.instance_id === key)?.quantity ?? 0;

  async function act(selection: Record<string, unknown>, status = 200) {
    const requestId = crypto.randomUUID();
    const result = await call('POST', '/characters/' + id + '/actions', {
      type: 'resolveClassAction', expectedRevision: character.revision, requestId, selection,
    }, status);
    if (status === 200) character = result;
    return requestId;
  }
  const artStart = (spellId: string, itemKey: string) => ({
    ability: 'start-artificer-ritual', spellId, componentsReady: true,
    focus: {itemKey: tools, held: true, materials: {requirementsConfirmed: true, items: [{itemKey, quantity: 1}]}},
  });
  const wizardMaterials = {requirementConfirmed: true, items: [{itemKey: incense, quantity: 1}, {itemKey: charcoal, quantity: 1}]};
  const initial = await view();
  const plan = (spell: string) => initial.ritualPlans.find(row => row.spellId === spell)!;
  assert.equal(plan('find-familiar').source, 'wizard');
  assert.equal(plan('find-familiar').nameEn, 'Find Familiar');
  assert.equal(plan('find-familiar').seconds, 4200);
  assert.ok(plan('find-familiar').materials.requirementEn);
  assert.deepEqual(initial.spells.find(row => row.spellId === 'find-familiar')?.rituals, [plan('find-familiar')]);
  assert.equal(plan('magic-mouth').source, 'artificer');
  assert.equal(plan('magic-mouth').materials.consumed, true);
  assert.equal(plan('identify').materials.consumed, false);
  assert.equal(initial.spellCasting.inventory.find(item => item.itemKey === jade)?.nameEn, 'Jade dust and honeycomb');

  const artId = await act(artStart('magic-mouth', jade));
  const artActive = await view();
  assert.equal(artActive.rituals[0].canFinish, true);
  assert.equal(artActive.rituals[0].elapsed, 0);
  await act({ability: 'start-wizard-ritual', spellId: 'find-familiar', bookAndComponents: true, materials: wizardMaterials}, 400);
  await act({ability: 'advance-artificer-ritual', ritualId: artId, seconds: 60, maintainedCasting: true});
  const artAdvanced = await view();
  assert.equal(artAdvanced.rituals[0].elapsed, 60);
  assert.equal(artAdvanced.rituals[0].canFinish, true);
  assert.equal(readCombatState(character.combat_state_json).classState.spellCasts.length, 0);
  await act({ability: 'finish-artificer-ritual', ritualId: artId, maintainedCasting: true});
  assert.equal(quantity(jade), 1);
  assert.equal(character.spell_slots_used_json, slots);
  const artCompleted = await view();
  assert.equal(artCompleted.rituals[0].status, 'completed');
  assert.equal(artCompleted.rituals[0].elapsed, artActive.rituals[0].seconds);
  assert.equal(artCompleted.rituals[0].canFinish, false);

  const interruptedId = await act(artStart('magic-mouth', jade));
  await act({ability: 'cancel-artificer-ritual', ritualId: interruptedId});
  const artInterrupted = await view();
  assert.equal(artInterrupted.rituals[0].status, 'interrupted');
  assert.equal(artInterrupted.rituals[0].consumedBy, null);
  await act({ability: 'consume-artificer-ritual-materials', ritualId: interruptedId, actuallyConsumed: true});
  assert.equal(quantity(jade), 0);
  await act({ability: 'consume-artificer-ritual-materials', ritualId: interruptedId, actuallyConsumed: true}, 400);

  const pricedId = await act(artStart('identify', pearl));
  await act({ability: 'finish-artificer-ritual', ritualId: pricedId, maintainedCasting: true});
  const artRetained = await view();
  assert.equal(quantity(pearl), 1);

  const wizardId = await act({ability: 'start-wizard-ritual', spellId: 'find-familiar', bookAndComponents: true, materials: wizardMaterials});
  const wizardActive = await view();
  assert.equal(wizardActive.rituals[0].canFinish, true);
  assert.equal(wizardActive.rituals[0].materials?.items.length, 2);

  // Older V4 exports may have a running timer without a material binding.
  const legacyDocument = await call<CharacterExportDocument>('GET', '/characters/' + id + '/export');
  assert.ok(legacyDocument.character.combat_state_json);
  const legacyState = JSON.parse(legacyDocument.character.combat_state_json);
  delete legacyState.classState.wizardRituals[0].materials;
  legacyDocument.character.combat_state_json = JSON.stringify(legacyState);
  const legacy = await call('POST', '/characters/import', legacyDocument, 201);
  const legacyView = await call<RitualView>('GET', '/desktop/combat/' + legacy.id);
  assert.equal(legacyView.rituals[0].materials, undefined);
  assert.ok(legacyView.rituals[0].materialRequirement.requirementEn);
  assert.equal(legacyView.rituals[0].canFinish, true);
  const recovered = await call('POST', '/characters/' + legacy.id + '/actions', {
    type: 'resolveClassAction', expectedRevision: legacy.revision, requestId: crypto.randomUUID(),
    selection: {ability: 'finish-wizard-ritual', ritualId: wizardId, maintainedCasting: true, materials: wizardMaterials},
  });
  assert.equal(readCombatState(recovered.combat_state_json).classState.wizardRituals[0].status, 'completed');
  assert.equal(recovered.inventory.some((item: {instance_id:string}) => [incense, charcoal].includes(item.instance_id)), false);

  await act({ability: 'finish-wizard-ritual', ritualId: wizardId, maintainedCasting: true});
  const wizardCompleted = await view();
  assert.equal(wizardCompleted.rituals[0].status, 'completed');
  assert.equal(quantity(incense) + quantity(charcoal), 0);
  assert.equal(character.spell_slots_used_json, slots);
  const resultId = await act({ability: 'record-wizard-ritual-effect', ritualId: wizardId, target: 'Camp', effect: 'Owl familiar appears', appliedOnTarget: true});
  assert.ok(resultId);
  assert.equal((await view()).rituals[0].effect, 'Owl familiar appears');

  const path = process.env.DND_FLUTTER_RITUAL_FIXTURE;
  if (path) writeFileSync(path, JSON.stringify({initialCharacter, initial, artActive, artAdvanced, artCompleted, artInterrupted, artRetained, wizardActive, wizardCompleted,
    legacyView, ids: {tools, jade, pearl, incense, charcoal, artId, interruptedId, wizardId}}));
  console.log('Desktop rituals verified: spellbook and preparation, elapsed time, interruption, priced and consumed components, and outcome recording.');
} finally {
  closeDatabases();
  rmSync(directory, {recursive:true, force:true});
}
