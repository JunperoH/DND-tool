import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { CharacterRecord } from '../shared/character-document.js';
import { readCombatState } from '../shared/combat.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-tools-'));
process.env.CHARACTERS_DB_PATH = join(directory, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
const { desktopRouter } = await import('../server/desktop-routes.js');
const { apiRouter } = await import('../server/api-router.js');
const { dispatchDesktopCall } = await import('../server/desktop-transport.js');
const app = express();
app.use(express.json());
app.use('/api/desktop', desktopRouter);
app.use('/api', apiRouter());

type WorkspaceView = {
  armorNotice: {
    spellIssue: string | null;
    spellIssueEn: string | null;
    stealth: Array<{name: string; nameEn: string}>;
  };
  concentration: string;
  concentrationTracker: { canChange: boolean; options: Array<{ id: string }> };
  selfEffects: { records: Array<{ id: string }> };
  savingThrows: { latest: { id: string; total: number } };
  history: Array<{ geniusSaveWindow: { dc: number | null } }>;
  damageOptions: { latest: { id: string } };
  concentrationCheck: { castId?: string; pending: boolean };
  rest: { revision: number };
};

async function request<T = CharacterRecord>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown, status = 200, revision?: number) {
  const response = await dispatchDesktopCall(app, { method, path: '/api' + path, body, revision });
  assert.equal(response.status, status, path + ' ' + JSON.stringify(response.body).slice(0, 600));
  return response.body as T;
}

try {
  await initDatabases();
  let character = await request('POST', '/characters', {
    name: '中央工作区验收', race_id: 'human', class_id: 'sorcerer', level: 3,
    max_hp: 24, current_hp: 24,
    _classes: [{class_id: 'sorcerer', level: 3}],
    _spells: ['witch-bolt', 'fog-cloud'].map(spell_id => ({spell_id, spellcasting_source: 'sorcerer'})),
    ability_scores_json: '{"str":10,"dex":12,"con":14,"int":10,"wis":10,"cha":16}',
  }, 201);
  const charPath = '/characters/' + character.id;
  async function grab() {
    return {character, view: await request<WorkspaceView>('GET', '/desktop/combat/' + character.id)};
  }
  async function send(action: object) {
    const id = crypto.randomUUID();
    character = await request('POST', charPath + '/actions', {requestId: id, expectedRevision: character.revision, ...action});
    return id;
  }
  const act = (ability: string, selection: object = {}) =>
    send({type: 'resolveClassAction', selection: {ability, ...selection}});

  const cast = await act('cast-spell', {spellId: 'witch-bolt', pool: 'regular', slotLevel: 1, castingClass: 'sorcerer'});
  const effect = await act('apply-self-effect', {name: '战术烟雾', nameEn: 'Tactical smoke', kind: 'other', conditions: ['poisoned']});
  const initial = await grab();
  assert.equal(initial.view.concentration, 'witch-bolt');
  assert.ok(initial.view.concentrationTracker.canChange);
  assert.ok(initial.view.concentrationTracker.options.some((row: {id: string}) => row.id === 'fog-cloud'));
  assert.ok(initial.view.selfEffects.records.some((row: {id: string}) => row.id === effect));

  await act('end-self-effect', {effectId: effect});
  const ended = await grab();
  assert.equal(ended.view.selfEffects.records.length, 0);
  const save = await act('roll-saving-throw', {
    save: 'dex', saveMode: 'normal', visibleEffect: false, otherModifier: -3, context: '滑石地面', rolls: [11],
  });
  const saved = await grab();
  assert.equal(saved.view.savingThrows.latest.id, save);
  assert.equal(saved.view.savingThrows.latest.total, 9);
  assert.equal(saved.view.history[0].geniusSaveWindow.dc, null);

  const damage = await act('receive-damage', {amount: 8, damageType: 'fire', resistant: true});
  const damaged = await grab();
  assert.equal(damaged.character.current_hp, saved.character.current_hp - 4);
  assert.equal(damaged.view.damageOptions.latest.id, damage);
  assert.equal(damaged.view.concentrationCheck.castId, cast);
  assert.equal(damaged.view.concentrationCheck.pending, true);

  character = await request('PUT', charPath, {
    combat_state_json: JSON.stringify({...readCombatState(character.combat_state_json), concentration: 'fog-cloud'}),
  }, 200, character.revision);
  const focused = await grab();
  assert.equal(focused.view.concentration, 'fog-cloud');
  assert.equal(focused.view.concentrationCheck.pending, false);
  assert.equal(readCombatState(character.combat_state_json).concentrationCastId, null);

  await send({type: 'shortRest'});
  const rested = await grab();
  assert.ok(rested.view.rest.revision > focused.view.rest.revision);
  assert.equal(rested.character.current_hp, focused.character.current_hp);
  const path = process.env.DND_FLUTTER_TOOLS_FIXTURE;
  if (path) writeFileSync(path, JSON.stringify({initial, ended, saved, damaged, focused, rested, ids: {cast, effect, save, damage}}));
  const noArmorNotice = {spellIssue: null, spellIssueEn: null, stealth: []};
  assert.deepEqual(rested.view.armorNotice, noArmorNotice);
  await send({type: 'addInventory', equipmentId: 'padded-armor', quantity: 1});
  const armor = character.inventory.find(item => item.equipment_id === 'padded-armor');
  assert.ok(armor);
  await send({type: 'updateInventory', itemId: armor.id, isEquipped: true});
  const worn = (await grab()).view.armorNotice;
  assert.match(worn.spellIssue ?? '', /未熟练穿戴/);
  assert.match(worn.spellIssueEn ?? '', /without proficiency/);
  assert.deepEqual(worn.stealth, [{name: armor.name_zh, nameEn: armor.name_en}]);
  await send({type: 'updateInventory', itemId: armor.id, isEquipped: false});
  assert.deepEqual((await grab()).view.armorNotice, noArmorNotice);
  const fighter = await request('POST', '/characters', {
    name: '护甲熟练验收', race_id: 'human', class_id: 'fighter', level: 1,
    max_hp: 12, current_hp: 12,
    _classes: [{class_id: 'fighter', level: 1}],
    _inventory: [{equipment_id: 'padded-armor', quantity: 1, is_equipped: 1}],
  }, 201);
  const trained = await request<WorkspaceView>('GET', '/desktop/combat/' + fighter.id);
  assert.deepEqual(trained.armorNotice, {...noArmorNotice, stealth: worn.stealth});
  console.log('Desktop workspace applies effects, offline saves, typed damage, concentration replacement, short rest and equipment restrictions with live save revisions.');
} finally {
  closeDatabases();
  rmSync(directory, {recursive: true, force: true});
}
