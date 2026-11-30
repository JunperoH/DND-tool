import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { desktopCombatView } from '../server/desktop-routes.js';
import type { desktopWizardOptions } from '../server/desktop-wizard.js';
import type { CharacterRecord, CharacterSaveDocument } from '../shared/character-document.js';
import type { WizardSnapshot } from '../src/stores/character-creation.js';
import { CLOCKWORK_MAGIC } from '../shared/clockwork-spells.js';
import { PSIONIC_SPELLS } from '../shared/psionic-spells.js';
import { FAVORED_BY_GODS } from '../shared/sorcerer-favored.js';
import type { DesktopCall } from '../server/desktop-transport.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-sorcerer-'));
process.env.CHARACTERS_DB_PATH = join(directory, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
const { desktopRouter } = await import('../server/desktop-routes.js');
const { apiRouter } = await import('../server/api-router.js');
const { dispatchDesktopCall } = await import('../server/desktop-transport.js');
const app = express();
app.use(express.json());
app.use('/api/desktop', desktopRouter);
app.use('/api', apiRouter());

type CombatView = ReturnType<typeof desktopCombatView>;

async function call<T = CharacterRecord>(method: DesktopCall['method'], path: string, body?: unknown, status = 200) {
  const result = await dispatchDesktopCall(app, {method, path: `/api${path}`, body});
  assert.equal(result.status, status, JSON.stringify(result.body));
  return result.body as T;
}

const abilityScores = {str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 18};
const classRow = (level: number, subclass?: string) => ({class_id: 'sorcerer', subclass_id: subclass, level});
async function create(subclass: string, feature: string, spell_id = 'thunderwave') {
  return call('POST', '/characters', {
    name: `${subclass} desktop learning`, class_id: 'sorcerer', subclass_id: subclass, race_id: 'human',
    background_id: 'sage', level: 1, max_hp: 8, current_hp: 8, ability_scores_json: JSON.stringify(abilityScores),
    _classes: [classRow(1, subclass)], _features: [feature].map(feature_id => ({feature_id, name: feature_id})),
    _spells: [{spell_id, spellcasting_source: 'sorcerer'}],
  }, 201);
}

async function advance(id: number, subclass: string, level: number) {
  await call('PUT', `/characters/${id}`, {level, _classes: [classRow(level, subclass)]});
}

async function action(id: number, selection: Record<string, unknown>, status = 200) {
  const {revision} = await call('GET', `/characters/${id}`);
  return call('POST', `/characters/${id}/actions`, {
    type: 'resolveClassAction', expectedRevision: revision, requestId: crypto.randomUUID(), selection,
  }, status);
}

const combat = (id: number) => call<CombatView>('GET', `/desktop/combat/${id}`);
const spellIds = (rows: {id: string}[]) => rows.map(row => row.id);

try {
  await initDatabases();

  const psionic = await create('aberrant-mind', PSIONIC_SPELLS);
  let view = (await combat(psionic.id)).sorcererLearning;
  assert.deepEqual(view.psionic.pending, []);
  assert.equal(view.clockwork, undefined);
  await advance(psionic.id, 'aberrant-mind', 3);
  view = (await combat(psionic.id)).sorcererLearning;
  assert.deepEqual(view.psionic.pending, [2, 3]);
  const [hadar, whispers, sliver, calm] = view.psionic.rows;
  assert.deepEqual(calm.levels, [3]);
  assert.ok(spellIds(hadar.candidates).includes('charm-person'));
  assert.ok(spellIds(sliver.candidates).includes('friends'));
  assert.ok(!spellIds(hadar.candidates).includes('burning-hands'));
  assert.ok(!spellIds(hadar.candidates).includes(whispers.current));
  assert.ok(!spellIds(hadar.candidates).includes('detect-thoughts'));
  const replace = {ability: 'psionic-replace', at: 3, slot: sliver.spell, spell: 'friends'};
  await action(psionic.id, replace);
  view = (await combat(psionic.id)).sorcererLearning;
  assert.deepEqual(view.psionic.pending, [2]);
  assert.deepEqual(view.ordinary.pending, [2, 3]);
  const oldCantrip = view.psionic.rows.find((row: {spell: string}) => row.spell === 'mind-sliver');
  assert.equal(oldCantrip.current, 'friends');
  assert.deepEqual(oldCantrip.levels, []);
  const edit = await call<{ draft: WizardSnapshot }>('GET', `/desktop/wizard/${psionic.id}`);
  const wizard = await call<ReturnType<typeof desktopWizardOptions>>('POST', `/desktop/wizard/options?id=${psionic.id}`, edit.draft);
  assert.ok(spellIds(wizard.bonusSpells).includes('friends'));
  assert.ok(!spellIds(wizard.bonusSpells).includes('mind-sliver'));
  assert.ok(!spellIds(wizard.casters[0].spells).includes('friends'));
  assert.ok(!wizard.groups.some((group: Record<string, string>) => group.owner_id === PSIONIC_SPELLS && group.choice_type === 'Spell'));

  const newWizard = await call<{ draft: WizardSnapshot }>('GET', '/desktop/wizard');
  const clockworkDraft = {
    ...newWizard.draft, characterName: 'Clockwork wizard build', raceId: 'human', backgroundId: 'sage',
    abilityMode: 'manual', baseAbilityScores: abilityScores, skillProficiencies: ['deception', 'persuasion'],
    classes: [{classId: 'sorcerer', subclassId: 'clockwork-soul', level: 1}],
    selectedSpells: ['fire-bolt', 'mage-hand', 'minor-illusion', 'prestidigitation', 'thunderwave', 'magic-missile', 'alarm'],
  };
  const clockworkOptions = await call<ReturnType<typeof desktopWizardOptions>>('POST', '/desktop/wizard/options', clockworkDraft);
  assert.ok(spellIds(clockworkOptions.bonusSpells).includes('alarm'));
  assert.ok(!spellIds(clockworkOptions.casters[0].spells).includes('alarm'));
  const clockworkPayload = await call<CharacterSaveDocument>('POST', '/desktop/wizard/payload', {draft: clockworkDraft});
  const clockwork = await call('POST', '/characters', clockworkPayload, 201);
  assert.equal(clockwork.spells.find((row: {spell_id: string}) => row.spell_id === 'alarm')?.grant_owner_id, CLOCKWORK_MAGIC);
  const clockworkEdit = await call<{ draft: WizardSnapshot }>('GET', `/desktop/wizard/${clockwork.id}`);
  assert.ok(!clockworkEdit.draft.selectedSpells.includes('alarm'));
  const upgraded = {
    ...clockworkEdit.draft, classes: clockworkEdit.draft.classes.map((row: object) => ({...row, level: 2})),
    selectedSpells: [...clockworkEdit.draft.selectedSpells, 'mage-armor'],
  };
  const upgradedPayload = await call<CharacterSaveDocument>('POST', '/desktop/wizard/payload', {draft: upgraded, id: clockwork.id});
  await call('PUT', `/characters/${clockwork.id}`, upgradedPayload);
  view = (await combat(clockwork.id)).sorcererLearning;
  assert.equal(view.psionic, undefined);
  const alarm = view.clockwork.rows.find((row: {spell: string}) => row.spell === 'alarm');
  assert.ok(spellIds(alarm.candidates).includes('shield'));
  assert.ok(!spellIds(alarm.candidates).includes('charm-person'));
  await action(clockwork.id, {ability: 'clockwork-manifestation', choice: 6});
  view = (await combat(clockwork.id)).sorcererLearning;
  assert.equal(view.clockwork.manifestation, 6);
  assert.deepEqual(view.clockwork.pending, [2]);
  await action(clockwork.id, {ability: 'clockwork-replace', at: 2, slot: 'alarm', spell: 'shield'});
  const after = await combat(clockwork.id);
  assert.deepEqual(after.sorcererLearning.clockwork.pending, []);
  assert.deepEqual(after.sorcererLearning.ordinary.pending, [2]);
  assert.ok(after.spells.some((row: {spellId: string}) => row.spellId === 'shield'));
  assert.ok(!after.spells.some((row: {spellId: string}) => row.spellId === 'alarm'));

  await action(clockwork.id, {ability: 'apply-self-effect', kind: 'other', name: 'Poison', conditions: ['poisoned']});
  await action(clockwork.id, {ability: 'cast-spell', spellId: 'fire-bolt'});
  const balanced = (await combat(clockwork.id)).casts[0];
  assert.equal(balanced.attackOptions.balanceAvailable, 2);
  assert.equal(balanced.attackOptions.balanceModes['normal/false/false/false'], 'disadvantage');
  assert.equal(balanced.attackOptions.balanceModes['advantage/false/false/false'], 'normal');
  const restore = {ability: 'spell-roll-attack', castId: balanced.id, index: 0, target: 'Guard', restoreBalance: {visible: true}, rolls: [12]};
  await action(clockwork.id, {...restore, mode: 'advantage'}, 400);
  await action(clockwork.id, restore);
  const balancedAfter = (await combat(clockwork.id)).casts[0];
  // Manual combat delegates reaction timing to the table while still spending uses.
  assert.equal(balancedAfter.attackOptions.balanceAvailable, 1);
  assert.equal(balancedAfter.rolls.instances[0].attack.mode, 'normal');
  assert.ok(balancedAfter.rolls.instances[0].attack.restoreBalanceId);

  const divine = await create('divine-soul', FAVORED_BY_GODS, 'fire-bolt');
  await action(divine.id, {ability: 'cast-spell', spellId: 'fire-bolt'});
  const castId = (await combat(divine.id)).casts[0].id;
  await action(divine.id, {ability: 'spell-roll-attack', castId, index: 0, target: 'Guard', rolls: [10]});
  const attack = (await combat(divine.id)).casts[0].rolls.instances[0].attack;
  await action(divine.id, {ability: 'spell-roll-outcome', castId, index: 0, attackId: attack.id, outcome: 'miss'});
  const missed = (await combat(divine.id)).casts[0];
  assert.equal(missed.attackOptions.favoredRemaining, 1);
  await action(divine.id, {ability: 'favored-by-gods-spell-attack', castId, index: 0,
    attackId: attack.id, stillResolving: true, rolls: [3, 4]});
  const favored = (await combat(divine.id)).casts[0];
  assert.equal(favored.attackOptions.favoredRemaining, 0);
  const updatedAttack = favored.rolls.instances[0];
  assert.equal(updatedAttack.outcome, 'pending');
  assert.equal(updatedAttack.attack.total, attack.total + 7);
  assert.equal(updatedAttack.attack.favoredByGods.originalId, attack.id);

  const legacy = await call('POST', '/characters', {
    name: 'Legacy multiclass learner', class_id: 'sorcerer', race_id: 'human', level: 7, max_hp: 38, current_hp: 38,
    ability_scores_json: JSON.stringify(abilityScores),
    _classes: [classRow(5), {class_id: 'warlock', subclass_id: 'hexblade', level: 2}],
    _spells: ['shield', 'feather-fall', 'magic-missile', 'mirror-image', 'misty-step', 'fireball', 'enemies-abound', 'hex']
      .map(spell_id => ({spell_id, casting_origin: 'class'})),
  }, 201);
  const record = (await combat(legacy.id)).sorcererLearning.ordinary;
  assert.equal(record.level, 5);
  assert.equal(record.maxKnown, 6);
  assert.ok(record.review.length);
  const reviewSpells = record.reviewSpells as {id: string; sources: {id: string}[]}[];
  assert.deepEqual(spellIds(reviewSpells.find(spell => spell.id === 'fireball')!.sources), ['sorcerer']);
  assert.ok(!spellIds(reviewSpells).includes('hex'));
  const selections = Object.fromEntries(reviewSpells.map(spell => [spell.id, spell.id === 'enemies-abound' ? null : 'sorcerer']));
  const repair = `/characters/${legacy.id}/sorcerer-learning/repair`;
  await call('POST', repair, {expectedRevision: legacy.revision + 1, selections}, 409);
  const repaired = await call('POST', repair, {expectedRevision: legacy.revision, selections});
  assert.ok(repaired.spells.some((spell: {spell_id: string}) => spell.spell_id === 'hex'));
  assert.ok(!repaired.spells.some((spell: {spell_id: string}) => spell.spell_id === 'enemies-abound'));
  assert.deepEqual((await combat(legacy.id)).sorcererLearning.ordinary.review, []);

  const artificer = await call('POST', '/characters', {
    name: 'Artificer and sorcerer cantrips', class_id: 'artificer', race_id: 'human', level: 10, max_hp: 42, current_hp: 42,
    _classes: [{class_id: 'artificer', level: 9}, classRow(1)],
    _spells: [{spell_id: 'mage-hand', spellcasting_source: 'artificer'},
      {spell_id: 'fire-bolt', spellcasting_source: 'sorcerer'}],
  }, 201);
  const cantrips = async () => (await combat(artificer.id)).artificerCantrips;
  const learning = (spells: string[], expectedLevel: number) => ({
    ability: 'learn-artificer-cantrips', confirmed: true, expectedLevel, spells,
  });
  const initial = await cantrips();
  assert.deepEqual(initial.slots, ['mage-hand', null]);
  assert.equal(initial.replacements, 0);
  assert.ok(spellIds(initial.catalog).includes('fire-bolt'));
  assert.ok(!spellIds(initial.catalog).includes('eldritch-blast'));
  await action(artificer.id, learning(['mage-hand', 'fire-bolt'], 9));
  await call('PUT', `/characters/${artificer.id}`, {level: 11, _classes: [{class_id: 'artificer', level: 10}, classRow(1)]});
  const beforeLevelTen = await cantrips();
  assert.deepEqual(beforeLevelTen.pending, [10]);
  assert.deepEqual(beforeLevelTen.slots, ['mage-hand', 'fire-bolt', null]);
  await action(artificer.id, learning(['ray-of-frost', 'light', 'guidance'], 10), 400);
  await action(artificer.id, learning(['ray-of-frost', 'fire-bolt', 'guidance'], 10));
  const afterLevelTen = await cantrips();
  assert.deepEqual(afterLevelTen.slots, ['ray-of-frost', 'fire-bolt', 'guidance']);
  assert.equal(afterLevelTen.replacements, 0);
  assert.deepEqual(afterLevelTen.receipt.forgotten, ['mage-hand']);
  assert.deepEqual(afterLevelTen.receipt.usedLevels, [10]);
  const updated = await call('GET', `/characters/${artificer.id}`);
  assert.equal(updated.spells.find((row: {spell_id: string}) => row.spell_id === 'fire-bolt').spellcasting_source, 'sorcerer');
  console.log('Desktop spell learning: sorcerer wizard and bonus spells, legacy repair, artificer cantrip advancement, Restore Balance and Favored by the Gods passed');
} finally {
  closeDatabases();
  rmSync(directory, {recursive: true, force: true});
}
