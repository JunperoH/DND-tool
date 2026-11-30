import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import type { desktopSpellSettlement } from '../server/desktop-spell-settlement.js';
import type { DesktopCall } from '../server/desktop-transport.js';
import type { CharacterRecord, CharacterSaveDocument } from '../shared/character-document.js';
import type { WizardSnapshot } from '../src/stores/character-creation.js';
import { EYES_OF_THE_DARK } from '../shared/shadow-magic.js';
import { HEART_STORM } from '../shared/heart-storm.js';
import { PSIONIC_SPELLS } from '../shared/psionic-spells.js';
import { castMetamagicProfiles } from '../shared/spell-metamagic.js';
import { TEMPESTUOUS_MAGIC } from '../shared/tempestuous-magic.js';
import { emptyCombatState } from '../shared/combat.js';

const directory = mkdtempSync(join(tmpdir(), 'dnd5e-desktop-sorcery-'));
process.env.CHARACTERS_DB_PATH = join(directory, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
const { desktopRouter } = await import('../server/desktop-routes.js');
const { apiRouter } = await import('../server/api-router.js');
const { dispatchDesktopCall } = await import('../server/desktop-transport.js');
const app = express();
app.use(express.json());
app.use('/api/desktop', desktopRouter);
app.use('/api', apiRouter());

type SorceryView = {
  casts: ReturnType<typeof desktopSpellSettlement>[];
  concentration: string;
  eyesOfTheDark: { active?: { remainingSeconds: number }; last?: unknown };
  spells: Array<{ spellId: string; sources: string[]; tempestuous?: { issue: string | null }; heartStormBase?: number; psionicMaterial?: string }>;
  spellCasting: { baseSorceryPoints: number; inventory: Array<{ retained: boolean; itemKey: string }> };
  classActions: { sorcerer: { alliedHealing: {
    ready: boolean; spells: Record<string, { targets?: number; count?: number }>;
    records: Array<{ original: number[]; values: number[]; id: string; applied: boolean }>;
  } } };
};
type WizardOptions = {
  automaticSpellIds: string[];
  bonusSpells: Array<{ replaceable: boolean }>;
  casters: Array<{ spells: Array<{ id: string; level: number }>; cantrips: number; known: number }>;
};

async function call<T = CharacterRecord>(method: DesktopCall['method'], path: string, body?: unknown, status = 200) {
  const result = await dispatchDesktopCall(app, {method, path: `/api${path}`, body});
  assert.equal(result.status, status, JSON.stringify(result.body));
  return result.body as T;
}

const abilityScores = {str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 16};
const sorcererClass = (subclass_id: string, level: number) => ({class_id: 'sorcerer', subclass_id, level});
const combat = (id: number) => call<SorceryView>('GET', `/desktop/combat/${id}`);
const wizard = (path = '/desktop/wizard') => call<{ draft: WizardSnapshot }>('GET', path);
function spell(view: SorceryView, id: string) {
  const record = view.spells.find(row => row.spellId === id);
  assert.ok(record, `Missing spell ${id}`);
  return record;
}

async function create(subclass: string, level: number, features: readonly string[], spells: string[], details = {}) {
  return call('POST', '/characters', {
    name: `${subclass} spell acceptance`, class_id: 'sorcerer', subclass_id: subclass, race_id: 'human',
    background_id: 'sage', level, max_hp: 50, current_hp: 50, ability_scores_json: JSON.stringify(abilityScores),
    _classes: [sorcererClass(subclass, level)],
    _features: ['spellcasting-sorcerer', 'font-of-magic', ...features].map(feature_id => ({feature_id, name: feature_id})),
    _spells: spells.map(spell_id => ({spell_id, spellcasting_source: 'sorcerer'})), ...details,
  }, 201);
}

async function action(id: number, selection: Record<string, unknown>, status = 200) {
  const {revision} = await call('GET', `/characters/${id}`);
  const castId = crypto.randomUUID();
  const record = await call('POST', `/characters/${id}/actions`, {
    type: 'resolveClassAction', expectedRevision: revision, requestId: castId, selection,
  }, status);
  return {castId, record};
}

try {
  await initDatabases();
  const twinned = castMetamagicProfiles.twinned.feature;
  const storm = await create('storm-sorcery', 6, [TEMPESTUOUS_MAGIC, HEART_STORM, 'metamagic-1', twinned], ['chromatic-orb', 'misty-step', 'fire-bolt'], {
    _rule_choices: [{choice_id: 'choice--core--metamagic--3', owner_type: 'class_feature', owner_id: 'metamagic-1',
      option_type: 'class_feature', option_id: twinned, class_id: 'sorcerer', level: 3}],
  });
  const known = await combat(storm.id);
  assert.deepEqual(spell(known, 'chromatic-orb').tempestuous, {issue: null});
  assert.ok(spell(known, 'misty-step').tempestuous?.issue);
  assert.equal(spell(known, 'fire-bolt').tempestuous, undefined);
  assert.equal(spell(known, 'chromatic-orb').heartStormBase, 3);
  const orb = {ability: 'cast-spell', spellId: 'chromatic-orb', pool: 'regular', slotLevel: 1};
  const tempestuous = {timing: 'before', feet: 8.5, route: 'Ground to steps', movementAvailable: true};
  const pre = await action(storm.id, {...orb, tempestuous});
  assert.deepEqual((await combat(storm.id)).casts[0].tempestuous, tempestuous);
  const {castId} = await action(storm.id, {...orb, heartStorm: {
    triggerType: 'lightning', damageType: 'thunder', visibleWithin10: true,
    targets: [{name: 'Guard', resistant: true}, {name: 'Ogre', vulnerable: true}],
  }});
  let view = await combat(storm.id), cast = view.casts.find((row: {id: string}) => row.id === castId);
  assert.ok(cast?.heartStorm && cast.rolls);
  assert.deepEqual(cast.heartStorm.targets.map((row: {damage: number}) => row.damage), [1, 6]);
  assert.deepEqual(cast.rolls.profile.damageChoices, ['lightning']);
  assert.equal(cast.canTempestuousAfterCast, true);
  await action(storm.id, {ability: 'tempestuous-after-cast', castId: pre.castId, feet: 4, route: 'Steps to floor',
    movementAvailable: true, immediatelyAfterCasting: true}, 400);
  await action(storm.id, {ability: 'tempestuous-after-cast', castId, feet: 4, route: 'Steps to floor',
    movementAvailable: true, immediatelyAfterCasting: true});
  view = await combat(storm.id); cast = view.casts.find((row: {id: string}) => row.id === castId);
  assert.ok(cast);
  assert.equal(cast.tempestuous?.timing, 'after');
  assert.equal(cast.canTempestuousAfterCast, false);
  const twin = await action(storm.id, {...orb, metamagic: 'twinned', twin: {targets: ['Guard', 'Mage'], eligibleCreatures: true}});
  await action(storm.id, {ability: 'tempestuous-after-cast', castId: twin.castId, feet: 6, route: 'Floor to stairs',
    movementAvailable: true, immediatelyAfterCasting: true});
  cast = (await combat(storm.id)).casts[0];
  assert.equal(cast.twin?.cast.tempestuous?.feet, 6);
  assert.deepEqual(cast.twin?.cast.tempestuous, cast.rolls?.cast.tempestuous);
  const late = await action(storm.id, orb);
  assert.equal((await combat(storm.id)).casts[0].canTempestuousAfterCast, true);
  await action(storm.id, {ability: 'cast-spell', spellId: 'fire-bolt'});
  assert.equal((await combat(storm.id)).casts.find(row => row.id === late.castId)?.canTempestuousAfterCast, false);

  const shadow = await create('shadow-magic', 3, [EYES_OF_THE_DARK], ['blur']);
  assert.deepEqual((await combat(shadow.id)).eyesOfTheDark, {enabled: true});
  const darkness = {ability: 'cast-spell', spellId: 'darkness', slotLevel: 2};
  await action(shadow.id, {...darkness, pool: 'regular'});
  assert.deepEqual((await combat(shadow.id)).eyesOfTheDark, {enabled: true});
  const eyes = await action(shadow.id, {...darkness, shadowDarkness: true});
  view = await combat(shadow.id);
  assert.equal(view.concentration, 'darkness');
  assert.deepEqual(view.eyesOfTheDark.active, {castId: eyes.castId, remainingSeconds: 600});
  assert.deepEqual(view.eyesOfTheDark.last, {castId: eyes.castId, points: 2, level: 2});
  await action(shadow.id, {ability: 'shadow-darkness-time', seconds: 60, elapsedInGame: true});
  assert.equal((await combat(shadow.id)).eyesOfTheDark.active?.remainingSeconds, 540);

  const initial = (await wizard()).draft;
  const darkDraft = {...initial, abilityMode: 'manual', baseAbilityScores: abilityScores, characterName: 'Shadow wizard build', raceId: 'human',
    backgroundId: 'sage', classes: [{classId: 'sorcerer', subclassId: 'shadow-magic', level: 3}],
    selectedSpells: ['fire-bolt', 'mage-hand', 'minor-illusion', 'prestidigitation', 'thunderwave', 'magic-missile', 'shield', 'misty-step', 'darkness']};
  const darkOptions = await call<WizardOptions>('POST', '/desktop/wizard/options', darkDraft);
  assert.deepEqual(darkOptions.automaticSpellIds, ['darkness']);
  assert.equal(darkOptions.bonusSpells[0].replaceable, false);
  const document = await call<CharacterSaveDocument>('POST', '/desktop/wizard/payload', {draft: darkDraft});
  const built = await call('POST', '/characters', document, 201);
  assert.equal(built.spells.find(row => row.spell_id === 'darkness')?.grant_owner_id, EYES_OF_THE_DARK);
  assert.ok(!(await wizard(`/desktop/wizard/${built.id}`)).draft.selectedSpells.includes('darkness'));
  const multiclass = {...darkDraft, classes: [...darkDraft.classes, {classId: 'warlock', subclassId: 'fiend', level: 3}]};
  const multiclassOptions = await call<WizardOptions>('POST', '/desktop/wizard/options', multiclass);
  const [sorcerer, warlock] = multiclassOptions.casters;
  assert.ok(!multiclassOptions.automaticSpellIds.includes('darkness'));
  assert.ok(warlock.spells.some((row: {id: string}) => row.id === 'darkness'));
  function exclusive(caster: {spells: {id: string; level: number}[]}, other: {spells: {id: string}[]}, cantrips: boolean, count: number) {
    const otherIds = new Set(other.spells.map(spell => spell.id));
    return caster.spells.filter(spell => spell.id !== 'darkness' && (spell.level === 0) === cantrips && !otherIds.has(spell.id))
      .slice(0, count).map(spell => spell.id);
  }
  multiclass.selectedSpells = ['darkness', ...exclusive(sorcerer, warlock, true, sorcerer.cantrips),
    ...exclusive(sorcerer, warlock, false, sorcerer.known), ...exclusive(warlock, sorcerer, true, warlock.cantrips),
    ...exclusive(warlock, sorcerer, false, warlock.known - 1)];
  const multiclassDocument = await call<CharacterSaveDocument>('POST', '/desktop/wizard/payload', {draft: multiclass});
  const both = await call('POST', '/characters', multiclassDocument, 201);
  assert.equal(both.spells.find(row => row.spell_id === 'darkness')?.spellcasting_source, 'warlock');
  assert.deepEqual(spell(await combat(both.id), 'darkness').sources, ['sorcerer', 'warlock']);
  await action(shadow.id, {ability: 'shadow-darkness-time', seconds: 540, elapsedInGame: true});
  view = await combat(shadow.id);
  assert.equal(view.concentration, '');
  assert.equal(view.eyesOfTheDark.active, undefined);

  const psionic = await create('aberrant-mind', 9, [PSIONIC_SPELLS, 'aberrant-mind--psionic-sorcery--lvl6'], [], {
    _inventory: [{equipment_id: 'rations-1-day', custom_name: 'Incense worth 250 gp', quantity: 2}],
  });
  await call('PUT', `/characters/${psionic.id}`, {level: 10, _classes: [sorcererClass('aberrant-mind', 10)]});
  await action(psionic.id, {ability: 'psionic-replace', at: 10, slot: 'telekinesis', spell: 'legend-lore'});
  view = await combat(psionic.id);
  assert.match(spell(view, 'legend-lore').psionicMaterial ?? '', /incense/);
  assert.equal(view.spellCasting.baseSorceryPoints, 10);
  const stack = view.spellCasting.inventory[0];
  assert.equal(stack.retained, true);
  const paid = await action(psionic.id, {ability: 'cast-spell', spellId: 'legend-lore', psionicSorcery: true,
    castingClass: 'sorcerer', slotLevel: 5, psionicMaterials: {requirementsConfirmed: true, items: [{itemKey: stack.itemKey, quantity: 1}]}});
  assert.equal(paid.record.inventory[0].quantity, 1);
  assert.equal((await combat(psionic.id)).casts[0].psionicMaterials?.[0].quantity, 1);
  const healer = await create('divine-soul', 6, ['divine-soul--empowered-healing--lvl6', 'divine-soul--divine-magic--lvl1'], ['cure-wounds'], {
    combat_state_json: JSON.stringify({...emptyCombatState(), turnMode: 'tracked'}),
  });
  const healingPlan = async () => (await combat(healer.id)).classActions.sorcerer.alliedHealing;
  const initialPlan = await healingPlan();
  assert.equal(initialPlan.ready, true);
  assert.equal(Object.keys(initialPlan.spells).length, 8);
  assert.equal(initialPlan.spells['mass-cure-wounds'].targets, 6);
  assert.equal(initialPlan.spells['prayer-of-healing'].count, 2);
  const result = await action(healer.id, {ability: 'empower-allied-healing', sourceRollId: crypto.randomUUID(), caster: 'Bard',
    spellId: 'mass-cure-wounds', level: 5, targets: ['Guard', 'Scout'], bonus: 4, original: [7, 2, 5], selected: [1],
    withinFiveFeet: true, spellDiceNow: true, eligibleTargets: true});
  const saved = await healingPlan();
  assert.equal(saved.ready, false);
  assert.deepEqual(saved.records[0].original, [7, 2, 5]);
  assert.equal(saved.records[0].values[0], 7);
  assert.equal(saved.records[0].values[2], 5);
  assert.equal(saved.records[0].id, result.castId);
  await action(healer.id, {ability: 'apply-allied-healing', id: result.castId, appliedOnTargets: true});
  assert.equal((await healingPlan()).records[0].applied, true);
  console.log('Desktop sorcery spells: pre/post-cast flight, storm eruption, Eyes of the Dark, psionic materials and allied healing passed');
} finally {
  closeDatabases();
  rmSync(directory, {recursive: true, force: true});
}
