import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { CharacterRecord } from '../shared/character-document.js';
import { spellCastingSaveDC } from '../shared/spell-save-rules.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-pack-'));
process.env.CHARACTERS_DB_PATH = join(directory, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
const { desktopRouter } = await import('../server/desktop-routes.js');
const { apiRouter } = await import('../server/api-router.js');
const { dispatchDesktopCall } = await import('../server/desktop-transport.js');
const app = express();
app.use(express.json());
app.use('/api/desktop', desktopRouter);
app.use('/api', apiRouter());

async function request(method: 'GET' | 'POST', path: string, body?: unknown, status = 200) {
  const response = await dispatchDesktopCall(app, { method, path: '/api' + path, body });
  assert.equal(response.status, status, path + ' ' + JSON.stringify(response.body).slice(0, 600));
  return response.body as Record<string, any>;
}

try {
  await initDatabases();
  let character = await request('POST', '/characters', {
    name: '法术簿与背包验收', race_id: 'human', class_id: 'sorcerer', level: 5,
    max_hp: 36, current_hp: 36,
    ability_scores_json: '{"str":8,"dex":12,"con":14,"int":16,"wis":10,"cha":16}',
    _classes: [{class_id: 'sorcerer', level: 3}, {class_id: 'warlock', level: 1}, {class_id: 'wizard', level: 1}],
    _features: [
      ...['font-of-magic', 'flexible-casting-creating-spell-slots'].map(feature_id => ({feature_id, name: feature_id})),
      {name: '授予法术表', source_type: 'class:sorcerer', description: '法术环位\n法术\n1环\n魔法飞弹\n2环\n迷踪步', is_custom: 1},
    ],
    _spells: [
      {spell_id: 'fire-bolt', spellcasting_source: 'wizard'},
      {spell_id: 'detect-magic', spellcasting_source: 'wizard', is_prepared: 0},
      {spell_id: 'magic-missile', spellcasting_source: 'wizard', is_prepared: 1},
      {spell_id: 'arms-of-hadar', spellcasting_source: 'warlock', is_prepared: 1},
    ],
  }, 201);
  const charPath = '/characters/' + character.id;
  const viewPath = '/desktop/inventory/' + character.id;
  const combatPath = '/desktop/combat/' + character.id;
  async function send(action: object) {
    character = await request('POST', charPath + '/actions', {
      ...action, requestId: crypto.randomUUID(), expectedRevision: character.revision,
    });
  }
  const grab = async () => ({character, view: await request('GET', viewPath)});

  await send({type: 'setCurrency', gold: 1, silver: 0, copper: 0});
  await send({type: 'addInventory', equipmentId: 'shield', quantity: 1});
  await send({type: 'addInventory', customName: 'DM 星辉护符', customWeight: 1.25, quantity: 2,
    notes: '每晚由 DM 检查星光触发。',
    itemDetails: {magical: true, rarity: 'rare', requiresAttunement: true, attuned: false,
      spellSaveDcBonus: 2, charges: {max: 3, current: 2, recharge: '黎明恢复'}}});
  const shield = character.inventory.find((item: {equipment_id: string}) => item.equipment_id === 'shield');
  const talisman = character.inventory.find((item: {custom_name: string}) => item.custom_name === 'DM 星辉护符');
  const initial = await grab();
  assert.equal(initial.view.revision, character.revision);
  assert.equal(initial.view.totalWeight, shield.weight + 2.5);
  assert.equal(initial.view.capacity, 120);

  await send({type: 'adjustCurrency', direction: 'expense', gold: 0, silver: 1, copper: 2});
  const spent = await grab();
  assert.deepEqual([character.gold, character.silver, character.copper], [0, 8, 8]);
  await send({type: 'updateInventory', itemId: shield.id, isEquipped: true});
  const equipped = await grab();
  const preview = await request('GET', charPath + '/inventory/' + shield.id + '/preview?equipmentId=enhanced%3Ashield%3A1');
  assert.equal(preview.revision, character.revision);
  assert.equal(preview.armorClass, equipped.character.derived.snapshot.armorClass + 1);
  await send({type: 'updateInventory', itemId: shield.id, equipmentId: 'enhanced:shield:1', customName: '绿盾'});
  const enhanced = await grab();
  assert.equal(character.derived.snapshot.armorClass, preview.armorClass);
  await send({type: 'updateInventory', itemId: talisman.id, isEquipped: true});
  const unattuned = await grab();
  assert.equal(unattuned.view.spellDc[talisman.id].status, 'unattuned');
  await send({type: 'updateInventory', itemId: talisman.id, itemDetails: {
    ...JSON.parse(talisman.item_details_json), attuned: true,
  }});
  const attuned = await grab();
  assert.equal(attuned.view.spellDc[talisman.id].status, 'active');
  assert.equal(attuned.view.spellDc[talisman.id].bonus, 2);
  const before = spellCastingSaveDC(unattuned.character as CharacterRecord, 'warlock');
  const after = spellCastingSaveDC(attuned.character as CharacterRecord, 'warlock');
  assert.ok(before && after);
  assert.equal(after.dc, before.dc + 2);
  assert.deepEqual(JSON.parse(character.inventory.find((item: {id: number}) => item.id === talisman.id).item_details_json).charges,
    {max: 3, current: 2, recharge: '黎明恢复'});

  await send({type: 'resolveClassAction', selection: {ability: 'create-spell-slot', level: 1, bonusAvailable: true}});
  const spellbook = await request('GET', combatPath);
  assert.ok(spellbook.spellbook.stats.some((row: {castingAbility:string; dc:number}) =>
    row.castingAbility === 'cha' && row.dc === after.dc));
  assert.ok(spellbook.spellbook.pact.zh.length > 0);
  assert.ok(spellbook.spells.find((row: {spellId: string}) => row.spellId === 'detect-magic').prepared === false);
  assert.ok(spellbook.spells.find((row: {spellId: string}) => row.spellId === 'magic-missile').prepared === true);
  const slot = (view: Record<string, any>, id: string) => view.resources.find((row: {id: string}) => row.id === id);
  for (const [id, pool] of [['regular:1', 'regular'], ['pact', 'pact'], ['created:1', 'created']]) {
    assert.ok(slot(spellbook, id).remaining > 0, id);
    const payment = {pool, ...(pool === 'pact' ? {} : {level: 1})};
    await send({type: 'spendSpellSlot', ...payment});
    const used = await request('GET', combatPath);
    for (const key of ['regular:1', 'pact', 'created:1']) {
      assert.equal(slot(used, key).remaining, slot(spellbook, key).remaining - Number(key === id), key);
    }
    await send({type: 'returnSpellSlot', ...payment});
    const restored = await request('GET', combatPath);
    assert.equal(slot(restored, id).remaining, slot(spellbook, id).remaining);
  }
  const catalog = await request('GET', '/equipment?includeMagic=true');
  const roster = await request('GET', '/characters?view=status');
  const features = await request('GET', '/desktop/features/' + character.id) as unknown as Array<{
    name: string; group: string; sourceLabels: {zh: string}; blocks: {zh: Array<{kind: string; rows?: string[][]}>};
  }>;
  const table = features.find(row => row.name === '授予法术表');
  assert.ok(table);
  assert.equal(table.group, 'class');
  assert.match(table.sourceLabels.zh, /术士/);
  assert.deepEqual(table.blocks.zh[0].rows, [['1环', '魔法飞弹'], ['2环', '迷踪步']]);
  const path = process.env.DND_FLUTTER_INVENTORY_FIXTURE;
  if (path) writeFileSync(path, JSON.stringify({
    initial, spent, equipped, enhanced, unattuned, attuned, preview, spellbook, catalog, features, roster, character,
  }));
  console.log('Desktop inventory and spellbook verified for weight, attunement, charge persistence, AC preview, currency and independent slot pools.');
} finally {
  closeDatabases();
  rmSync(directory, {recursive: true, force: true});
}
