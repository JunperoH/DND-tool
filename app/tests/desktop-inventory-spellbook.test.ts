import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { CharacterRecord } from '../shared/character-document.js';
import { readCombatState } from '../shared/combat.js';
import { newPreset } from '../shared/combat-rolls.js';
import { surgeSheepForm } from '../shared/polymorph-form.js';
import { spellCastingSaveDC } from '../shared/spell-save-rules.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-pack-'));
process.env.CHARACTERS_DB_PATH = join(directory, 'characters.db');
const { initDatabases, closeDatabases, getDnd5eDb } = await import('../server/db.js');
const { getWildShapeForm } = await import('../server/wild-shape-catalog.js');
const { desktopRouter, desktopCombatView } = await import('../server/desktop-routes.js');
const { apiRouter } = await import('../server/api-router.js');
const { dispatchDesktopCall } = await import('../server/desktop-transport.js');
const app = express();
app.use(express.json());
app.use('/api/desktop', desktopRouter);
app.use('/api', apiRouter());

type EquipmentDisplay = { summary: string[][]; calculation: string };
type InventoryView = {
  revision: number; totalWeight: number; capacity: number;
  equipmentDisplay: Record<number, { zh: EquipmentDisplay; en: EquipmentDisplay }>;
  spellDc: Record<number, { status: string; bonus: number }>;
};
type Position = { id: string; remaining: number };
type PreparationView = {
  open: boolean; rests: number; selected: string[]; always: string[]; limit: number;
  spells: Array<{id?: string; spell_id?: string; level: number}>;
  last?: {minutes: number; focus: {itemKey: string}};
};
type SpellbookView = {
  profileProjection: ReturnType<typeof desktopCombatView>['profileProjection'];
  spells: Array<{ id: string; spellId: string; quickSlotIds: string[] | null; slots: Position[] }>;
  spellbook: ReturnType<typeof desktopCombatView>['spellbook'];
  sorceryPointUses: { casting: string[]; conversion: string[] };
  actions: Array<{ id: string; classAbility?: string }>;
  resources: Position[];
  preparations: Record<string, PreparationView>;
  spellCasting: {focus: Array<{itemKey: string; held: boolean}>};
};

async function request<T = CharacterRecord>(method: 'GET' | 'POST', path: string, body?: unknown, status = 200) {
  const response = await dispatchDesktopCall(app, { method, path: '/api' + path, body });
  assert.equal(response.status, status, path + ' ' + JSON.stringify(response.body).slice(0, 600));
  return response.body as T;
}

try {
  await initDatabases();
  let character = await request('POST', '/characters', {
    name: '法术簿与背包验收', race_id: 'human', class_id: 'sorcerer', level: 5,
    max_hp: 36, current_hp: 36,
    ability_scores_json: '{"str":8,"dex":12,"con":14,"int":16,"wis":10,"cha":16}',
    _classes: [
      {class_id: 'sorcerer', level: 3, spellcasting_ability: 'cha'},
      {class_id: 'warlock', level: 1, spellcasting_ability: 'cha'},
      {class_id: 'wizard', level: 1, spellcasting_ability: 'int'},
    ],
    _features: [
      ...['font-of-magic', 'flexible-casting-creating-spell-slots', 'metamagic-1', 'metamagic-subtle-spell'].map(feature_id => ({feature_id, name: feature_id})),
      {name: '授予法术表', source_type: 'class:sorcerer', description: '法术环位\n法术\n1环\n魔法飞弹\n2环\n迷踪步', is_custom: 1},
    ],
    _rule_choices: [{choice_id: 'choice--core--metamagic--3', owner_type: 'class_feature',
      owner_id: 'metamagic-1', option_type: 'class_feature', option_id: 'metamagic-subtle-spell', class_id: 'sorcerer', level: 3}],
    _spells: [
      {spell_id: 'fire-bolt', spellcasting_source: 'wizard'},
      {spell_id: 'detect-magic', spellcasting_source: 'wizard', is_prepared: 0},
      {spell_id: 'magic-missile', spellcasting_source: 'wizard', is_prepared: 1},
      {spell_id: 'arms-of-hadar', spellcasting_source: 'warlock', is_prepared: 1},
      {spell_id: 'hex', spellcasting_source: 'warlock', is_prepared: 1},
    ],
  }, 201);
  const charPath = '/characters/' + character.id;
  const viewPath = '/desktop/inventory/' + character.id;
  const combatPath = '/desktop/combat/' + character.id;
  const bareSpellbook = await request<SpellbookView>('GET', combatPath);
  async function send(action: object) {
    character = await request('POST', charPath + '/actions', {
      ...action, requestId: crypto.randomUUID(), expectedRevision: character.revision,
    });
  }
  const grab = async () => ({character, view: await request<InventoryView>('GET', viewPath)});

  await send({type: 'setCurrency', gold: 1, silver: 0, copper: 0});
  await send({type: 'addInventory', equipmentId: 'shield', quantity: 1});
  await send({type: 'addInventory', customName: 'DM 星辉护符', customWeight: 1.25, quantity: 2,
    notes: '每晚由 DM 检查星光触发。',
    itemDetails: {magical: true, rarity: 'rare', requiresAttunement: true, attuned: false,
      spellSaveDcBonus: 2, charges: {max: 3, current: 2, recharge: '黎明恢复'}}});
  const shield = character.inventory.find(item => item.equipment_id === 'shield');
  const talisman = character.inventory.find(item => item.custom_name === 'DM 星辉护符');
  assert.ok(shield && typeof shield.weight === 'number' && talisman?.item_details_json);
  const initial = await grab();
  assert.equal(initial.view.revision, character.revision);
  assert.equal(initial.view.totalWeight, shield.weight + 2.5);
  assert.equal(initial.view.capacity, 120);
  assert.deepEqual(initial.view.equipmentDisplay[shield.id].zh.summary, [
    ['装备后的 AC 贡献', '提供 AC +2'], ['基础盾牌 AC', '+2'], ['额外 AC', '+0'],
  ]);
  assert.match(initial.view.equipmentDisplay[shield.id].zh.calculation, /未装备/);

  await send({type: 'adjustCurrency', direction: 'expense', gold: 0, silver: 1, copper: 2});
  const spent = await grab();
  assert.deepEqual([character.gold, character.silver, character.copper], [0, 8, 8]);
  await send({type: 'updateInventory', itemId: shield.id, isEquipped: true});
  const equipped = await grab();
  const preview = await request<{ revision: number; armorClass: number }>('GET', charPath + '/inventory/' + shield.id + '/preview?equipmentId=enhanced%3Ashield%3A1');
  assert.equal(preview.revision, character.revision);
  assert.equal(preview.armorClass, equipped.character.derived.snapshot.armorClass + 1);
  await send({type: 'updateInventory', itemId: shield.id, equipmentId: 'enhanced:shield:1', customName: '绿盾'});
  const enhanced = await grab();
  assert.equal(character.derived.snapshot.armorClass, preview.armorClass);
  assert.deepEqual(enhanced.view.equipmentDisplay[shield.id].en.summary, [
    ['Equipped AC contribution', 'AC contribution +3'], ['Base shield AC', '+2'], ['Extra AC', '+1'],
  ]);
  assert.match(enhanced.view.equipmentDisplay[shield.id].en.calculation, /including extra AC/);
  await send({type: 'updateInventory', itemId: talisman.id, isEquipped: true});
  const unattuned = await grab();
  assert.equal(unattuned.view.spellDc[talisman.id].status, 'unattuned');
  await send({type: 'updateInventory', itemId: talisman.id, itemDetails: {
    ...JSON.parse(talisman.item_details_json), attuned: true,
  }});
  const attuned = await grab();
  assert.equal(attuned.view.spellDc[talisman.id].status, 'active');
  assert.equal(attuned.view.spellDc[talisman.id].bonus, 2);
  const before = spellCastingSaveDC(unattuned.character, 'warlock');
  const after = spellCastingSaveDC(attuned.character, 'warlock');
  assert.ok(before && after);
  assert.equal(after.dc, before.dc + 2);
  const activeSpellbook = await request<SpellbookView>('GET', combatPath);
  const profileCasting = activeSpellbook.profileProjection.spellcasting;
  assert.deepEqual(profileCasting.map(row => row.castingAbility), ['cha', 'int']);
  assert.deepEqual(profileCasting[0], { ...after, equipmentBonus: 2 });
  assert.deepEqual(activeSpellbook.spellbook.stats, profileCasting);
  assert.equal(bareSpellbook.profileProjection.spellcasting.find(row => row.castingAbility === 'cha')?.equipmentBonus, 0);
  const savedDetails = character.inventory.find(item => item.id === talisman.id)?.item_details_json;
  assert.ok(savedDetails);
  assert.deepEqual(JSON.parse(savedDetails).charges,
    {max: 3, current: 2, recharge: '黎明恢复'});

  await send({type: 'resolveClassAction', selection: {ability: 'create-spell-slot', level: 1, bonusAvailable: true}});
  const spellbook = await request<SpellbookView>('GET', combatPath);
  assert.ok(spellbook.spellbook.stats.some((row: {castingAbility:string; dc:number}) =>
    row.castingAbility === 'cha' && row.dc === after.dc));
  assert.ok(spellbook.spellbook.pact.zh.length > 0);
  assert.equal(spellbook.spellbook.entries.find(row => row.spellId === 'detect-magic')?.prepared, false);
  assert.equal(spellbook.spellbook.entries.find(row => row.spellId === 'magic-missile')?.prepared, true);
  const hadar = bareSpellbook.spells.find(row => row.spellId === 'arms-of-hadar');
  const hex = bareSpellbook.spells.find(row => row.spellId === 'hex');
  assert.ok(hadar?.quickSlotIds?.includes('pact'));
  assert.ok(hex);
  assert.equal(hex.quickSlotIds, null);
  assert.ok(hex.slots.some(row => row.id === 'pact'));
  function missile(view: SpellbookView) {
    const spell = view.spellbook.entries.find(row => row.spellId === 'magic-missile');
    assert.ok(spell);
    return spell;
  }
  assert.ok(spellbook.sorceryPointUses.casting.includes(missile(spellbook).id));
  assert.ok(spellbook.sorceryPointUses.conversion.some((id: string) =>
    spellbook.actions.some((action: {id: string; classAbility?: string}) => action.id === id && action.classAbility === 'create-spell-slot')));
  assert.equal(missile(spellbook).book.zh.castingTime, '1个动作');
  assert.ok(missile(spellbook).book.specialMethods.some(([zh]) => zh.includes('临时')));
  function castingMethod(view: SpellbookView, kind: string) {
    const method = missile(view).book.methods.find(row => row.kind === kind);
    assert.ok(method);
    return method;
  }
  function slot(view: SpellbookView, id: string) {
    const resource = view.resources.find(row => row.id === id);
    assert.ok(resource);
    return resource;
  }
  for (const [id, pool] of [['regular:1', 'regular'], ['pact', 'pact'], ['created:1', 'created']]) {
    assert.ok(slot(spellbook, id).remaining > 0, id);
    const payment = {pool, ...(pool === 'pact' ? {} : {level: 1})};
    await send({type: 'spendSpellSlot', ...payment});
    const used = await request<SpellbookView>('GET', combatPath);
    if (pool !== 'created') assert.equal(castingMethod(used, pool).remaining, castingMethod(spellbook, pool).remaining - 1);
    for (const key of ['regular:1', 'pact', 'created:1']) {
      assert.equal(slot(used, key).remaining, slot(spellbook, key).remaining - Number(key === id), key);
    }
    await send({type: 'returnSpellSlot', ...payment});
    const restored = await request<SpellbookView>('GET', combatPath);
    assert.equal(slot(restored, id).remaining, slot(spellbook, id).remaining);
  }
  const catalog = await request<unknown>('GET', '/equipment?includeMagic=true');
  const roster = await request<unknown>('GET', '/characters?view=status');
  const names = ['张行', '赵行', '王行'];
  for (const name of names) await request('POST', '/characters', {name, level: 1}, 201);
  const rosterRows = await request<Array<{id: number; name: string; classNames: Array<{id: string}>; nameOrder: Record<'zh' | 'en', number>}>>('GET', '/characters?view=status');
  assert.deepEqual(rosterRows.find(row => row.id === character.id)?.classNames.map(row => row.id), ['sorcerer', 'warlock', 'wizard']);
  const namedRows = rosterRows.filter(row => names.includes(row.name));
  assert.deepEqual([...namedRows].sort((a, b) => a.nameOrder.zh - b.nameOrder.zh).map(row => row.name), ['王行', '张行', '赵行']);
  assert.deepEqual([...namedRows].sort((a, b) => a.nameOrder.en - b.nameOrder.en).map(row => row.name), ['张行', '王行', '赵行']);
  const features = await request<Array<{
    name: string; group: string; sourceLabels: {zh: string}; blocks: {zh: Array<{kind: string; rows?: string[][]}>};
  }>>('GET', '/desktop/features/' + character.id);
  const table = features.find(row => row.name === '授予法术表');
  assert.ok(table);
  assert.equal(table.group, 'class');
  assert.match(table.sourceLabels.zh, /术士/);
  assert.deepEqual(table.blocks.zh[0].rows, [['1环', '魔法飞弹'], ['2环', '迷踪步']]);
  const wizardOpen = spellbook.preparations.wizard;
  assert.equal(wizardOpen.open, true);
  assert.ok(wizardOpen.spells.some(row => row.spell_id === 'detect-magic'));
  const originalCharacter = character;

  const scene = readCombatState(originalCharacter.combat_state_json);
  const preset = { ...newPreset(), name: '飞弹战斗预设', sourceType: 'spell' as const, sourceId: 'magic-missile', parts: [] };
  scene.presets.push(preset);
  const withPreset = desktopCombatView({...originalCharacter, combat_state_json: JSON.stringify(scene)});
  assert.ok(withPreset.spells.some(row => row.id === `preset:${preset.id}`));
  assert.deepEqual(withPreset.spellbook.entries.map(row => row.id), originalCharacter.spells.map(spell => `spell:${spell.spell_id}`));

  const goat = getWildShapeForm(getDnd5eDb(), 'goat');
  assert.ok(goat);
  const sheep = surgeSheepForm(goat);
  scene.classState.polymorph = {id: crypto.randomUUID(), sourceId: crypto.randomUUID(), form: sheep,
    currentHp: sheep.maxHp, hitDiceUsed: 0, remainingSeconds: 3600};
  const polymorphed = desktopCombatView({...originalCharacter, combat_state_json: JSON.stringify(scene)});
  assert.equal(polymorphed.profileProjection.form, 'polymorph');
  assert.deepEqual(polymorphed.profileProjection.spellcasting, []);
  assert.equal(polymorphed.spells.length, 0);
  assert.deepEqual(polymorphed.spellbook.entries.map(row => row.id), withPreset.spellbook.entries.map(row => row.id));
  assert.deepEqual(polymorphed.spellbook.resources, withPreset.spellbook.resources);
  await send({type:'resolveClassAction', selection:{
    ability:'prepare-wizard-spells', spells:['detect-magic'], expectedRest:wizardOpen.rests, studied:true,
  }});
  const wizardClosed = (await request<SpellbookView>('GET', combatPath)).preparations.wizard;
  assert.equal(wizardClosed.open, false);
  assert.deepEqual(wizardClosed.selected, ['detect-magic']);

  const artificer = await request('POST', '/characters', {
    name:'奇械师准备验收', race_id:'human', class_id:'artificer', level:3, max_hp:22, current_hp:22,
    ability_scores_json:'{"str":8,"dex":12,"con":14,"int":16,"wis":10,"cha":10}',
    _classes:[{class_id:'artificer',level:3}],
    _inventory:[{equipment_id:'thieves-tools',quantity:1}],
  },201);
  const artPath = '/desktop/combat/' + artificer.id;
  const artOpened = await request<SpellbookView>('GET',artPath);
  const artificerOpen = artOpened.preparations.artificer;
  const focusItems = artOpened.spellCasting.focus.filter(item => item.held);
  assert.equal(artificerOpen.open, true);
  assert.ok(artificerOpen.spells.some(row => row.id === 'cure-wounds'));
  assert.equal(focusItems.length, 1);
  await request('POST','/characters/' + artificer.id + '/actions',{
    type:'resolveClassAction', requestId:crypto.randomUUID(), expectedRevision:artificer.revision, selection:{
      ability:'prepare-artificer-spells', spells:['cure-wounds'], expectedRest:artificerOpen.rests, tinkered:true,
      focus:{itemKey:focusItems[0].itemKey,held:true},
    },
  });
  const artificerClosed = (await request<SpellbookView>('GET',artPath)).preparations.artificer;
  assert.equal(artificerClosed.open, false);
  assert.equal(artificerClosed.last?.minutes, 1);
  assert.equal(artificerClosed.last?.focus.itemKey, focusItems[0].itemKey);

  const legacyArtificer = await request('POST', '/characters', {
    name: '奇械师戏法待核对', class_id: 'artificer', level: 1, current_hp: 8, max_hp: 8,
    _classes:[{class_id:'artificer', level:1}],
    _spells: ['fire-bolt', 'mage-hand', 'light'].map(spell_id => ({spell_id, spellcasting_source: 'artificer'})),
  }, 201);
  const review = await request<SpellbookView>('GET', `/desktop/combat/${legacyArtificer.id}`);
  assert.equal(review.spells.length, 0);
  assert.deepEqual(review.spellbook.entries.map(row => row.spellId).sort(), ['fire-bolt', 'light', 'mage-hand']);
  assert.ok(review.spellbook.entries.every(row => row.unavailable));

  const path = process.env.DND_FLUTTER_INVENTORY_FIXTURE;
  if (path) writeFileSync(path, JSON.stringify({
    initial, spent, equipped, enhanced, unattuned, attuned, preview, spellbook, bareSpellbook, catalog, features, roster,
    character:originalCharacter, withPreset, polymorphed, review,
    preparation:{wizardOpen,wizardClosed,artificerOpen,artificerClosed,focusItems},
  }));
  console.log('Desktop inventory and spellbook verified for weight, attunement, charge persistence, AC preview, currency and independent slot pools.');
} finally {
  closeDatabases();
  rmSync(directory, {recursive: true, force: true});
}
