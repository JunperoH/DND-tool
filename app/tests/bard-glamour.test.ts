import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne } from '../server/db.js';
import { resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';
import { MANTLE_INSPIRATION, ENTHRALLING_PERFORMANCE, MANTLE_MAJESTY, UNBREAKABLE_MAJESTY } from '../shared/bard-glamour.js';
import { MAJESTY_FOCUS } from '../shared/glamour-state.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  equipment: (id) => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id = ?', [id]) as unknown as EquipmentData | null,
  spell: (id) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
};
function fixture(classId: string, level: number, features: string[], charisma = 18) {
  const id = createCharacterRecord(db, { name: 'Effects rules', class_id: classId, level,
    max_hp: 100, current_hp: 100, ability_scores_json: JSON.stringify({ str: 14, dex: 18, con: 14, int: 10, wis: 16, cha: charisma }),
    proficiency_bonus: 2 + Math.floor((level - 1) / 4), weapon_prof_json: '["simple","martial"]',
    _classes: [{ class_id: classId, level }], _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1 }],
    _spells: [...['mage-armor', 'light', 'shield', 'healing-word', 'bless'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
      { spell_id: 'thunderwave', is_prepared: 1, spellcasting_source: 'bard' }],
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: 100, currentHp: 100, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: level, hitDiceUsed: 0, spellSlotsTotal: [2, 1], spellSlotsUsed: [], pactSlotsTotal: 1, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return { get character() { return character; }, get runtime() { return runtime; }, get combat() { return readCombatState(character.combat_state_json); },
    resolve(selection: ClassCombatSelection, die: (sides: number) => number = () => 2) {
      const command = { type: 'resolveClassAction' as const, selection, expectedRevision: character.revision!, requestId: crypto.randomUUID() };
      const before = JSON.stringify({ character, runtime });
      let result;
      try { result = resolveClassCombat(character, runtime, command, die, rules); }
      catch (error) { assert.equal(JSON.stringify({ character, runtime }), before, 'failed effect, roll or cure leaves all state unchanged'); throw error; }
      assert.ok(combatStateSchema.safeParse(result.combat).success);
      runtime = result.runtime;
      character = { ...character, revision: character.revision! + 1, current_hp: runtime.currentHp, temp_hp: runtime.tempHp, life_status: runtime.lifeStatus,
        combat_state_json: JSON.stringify(result.combat), feature_resources_json: JSON.stringify(runtime.featureResources) };
      return command.requestId;
    },
  };
}

const features = ['bardic-inspiration-d6', MANTLE_INSPIRATION, ENTHRALLING_PERFORMANCE, MANTLE_MAJESTY, UNBREAKABLE_MAJESTY];
const command = (target = 'Guard'): ClassCombatSelection => ({ ability: 'mantle-of-majesty', target, word: 'halt', visibleWithin60: true, canCastVerbal: true, spellTimingConfirmed: true, understands: true, undead: false, directlyHarmful: false });
for (const [level, hp] of [[3,5],[4,5],[5,8],[9,8],[10,11],[14,11],[15,14],[20,14]]) {
  const bard = fixture('bard', level, features);
  bard.resolve({ ability: 'mantle-of-inspiration', targets: [{ name: bard.character.name, self: true }], visibleWithin60: true });
  assert.equal(bard.runtime.tempHp, hp); assert.equal(bard.runtime.featureResources['rule:bard:bardic-inspiration'].used, 1);
  assert.equal(bard.combat.classState.bard.grants.length, 0, 'no Bardic Inspiration die is granted');
}
const bard = fixture('bard', 14, features);
bard.character.computed_snapshot_json = '{"armorClass":14,"speed":30}';
bard.runtime.tempHp = 20;
const gift = bard.resolve({ ability: 'mantle-of-inspiration', targets: [{ name: bard.character.name, self: true, accept: false }, { name: 'Ally' }], visibleWithin60: true });
assert.equal(bard.runtime.tempHp, 20);
assert.throws(() => bard.resolve({ ability: 'glamour-move', grantId: gift, target: bard.character.name, move: true, reactionAndMovementAvailable: true }), /no longer available/);
bard.resolve({ ability: 'glamour-move', grantId: gift, target: 'Ally', move: true, reactionAndMovementAvailable: true });
assert.equal(bard.combat.classState.reactionUsed, false, 'ally movement does not spend bard reaction');
const selfGift = bard.resolve({ ability: 'mantle-of-inspiration', targets: [{ name: bard.character.name, self: true }, { name: 'Other' }], visibleWithin60: true });
assert.equal(bard.runtime.tempHp, 11, 'player may replace a larger old amount; HP never stacks');
bard.resolve({ ability: 'glamour-move', grantId: selfGift, target: bard.character.name, move: true, reactionAndMovementAvailable: true });
assert.equal(bard.combat.classState.reactionUsed, true);
bard.resolve({ ability: 'bard-social-time', minutes: 1 });
assert.throws(() => bard.resolve({ ability: 'glamour-move', grantId: selfGift, target: 'Other', move: true, reactionAndMovementAvailable: true }), /no longer available/);
assert.equal(bard.runtime.tempHp, 11, 'elapsed minute does not expire temporary HP');
assert.throws(() => bard.resolve({ ability: 'mantle-of-inspiration', targets: [{ name: 'Ally' }, { name: 'ally' }], visibleWithin60: true }), /unique/);
const performance = bard.resolve({ ability: 'enthralling-performance', targets: [{ name: 'Guard' }, { name: 'Noble', save: 'passed' }, { name: 'Elf', save: 'immune' }], watchedAndHeardMinute: true });
assert.equal(bard.combat.classState.bard.glamour.enthralled.length, 1);
bard.resolve({ ability: 'bard-social-time', minutes: 5 });
bard.resolve({ ability: 'enthralling-save', effectId: performance, target: 'Guard', result: 'failed' });
assert.equal(bard.combat.classState.bard.glamour.enthralled[0].secondsLeft, 3300);
const firstCommand = bard.resolve(command());
assert.equal(bard.combat.classState.bard.glamour.commands[0].automatic, true);
assert.equal(bard.combat.concentration, MAJESTY_FOCUS);
assert.deepEqual(bard.runtime.spellSlotsUsed, [], 'Mantle does not use slots or require knowing Command');
assert.throws(() => bard.resolve(command()), /bonus action spell/);
assert.throws(() => bard.resolve({ ability: 'cast-spell', spellId: 'mage-armor', pool: 'regular', slotLevel: 1 }), /bonus action spell/);
assert.throws(() => bard.resolve({ ability: 'cast-spell', spellId: 'shield', pool: 'regular', slotLevel: 1 }), /bonus action spell/);
bard.resolve({ ability: 'cast-spell', spellId: 'light' });
bard.resolve({ ability: 'end-mantle-majesty' });
assert.equal(bard.combat.classState.bard.glamour.commands[0].id, firstCommand, 'ending Mantle does not cancel an already-cast Command');
bard.resolve({ ability: 'end-majesty-command', effectId: firstCommand, reason: 'completed' });
bard.resolve({ ability: 'next-turn' }); bard.resolve({ ability: 'start-own-turn' });
assert.throws(() => bard.resolve(command()), /remaining|available|exhaust|enough/i);
const timing = fixture('bard', 6, [MANTLE_MAJESTY]);
timing.resolve({ ability: 'cast-spell', spellId: 'mage-armor', pool: 'regular', slotLevel: 1 });
assert.throws(() => timing.resolve(command()), /bonus action spell/);
timing.resolve({ ability: 'next-turn' }); timing.resolve({ ability: 'start-own-turn' });
timing.resolve(command());
assert.equal(timing.combat.classState.bard.glamour.majestySeconds, 60);
timing.resolve({ ability: 'next-turn' }); timing.resolve({ ability: 'start-own-turn' });
timing.resolve(command('Second'));
assert.equal(timing.runtime.featureResources['rule:bard:mantle-of-majesty'].used, 1);
assert.equal(timing.combat.classState.bard.glamour.majestySeconds, 54, 'continued casting does not refresh duration');
timing.resolve({ ability: 'next-turn' }); timing.resolve({ ability: 'start-own-turn' });
timing.resolve({ ability: 'cast-spell', spellId: 'bless', pool: 'regular', slotLevel: 1 });
assert.equal(timing.combat.classState.bard.glamour.majestySeconds, 0, 'another concentration spell ends Mantle');
assert.equal(timing.combat.concentration, 'bless');
for (const overrides of [{ understands: false }, { undead: true }, { directlyHarmful: true }]) {
  const invalidTarget = fixture('bard', 6, [MANTLE_MAJESTY]);
  invalidTarget.resolve({ ...command(), ...overrides, charmedByMe: true } as ClassCombatSelection);
  assert.equal(invalidTarget.combat.classState.bard.glamour.commands.length, 0);
  assert.equal(invalidTarget.runtime.featureResources['rule:bard:mantle-of-majesty'].used, 1);
}
const ward = fixture('bard', 14, [UNBREAKABLE_MAJESTY]);
ward.resolve({ ability: 'unbreakable-majesty' });
const attacker = ward.resolve({ ability: 'unbreakable-attack', target: 'Ogre', firstAttackThisTurn: true });
ward.resolve({ ability: 'unbreakable-save', effectId: attacker, result: 'passed' });
assert.throws(() => ward.resolve({ ability: 'unbreakable-attack', target: 'ogre', firstAttackThisTurn: true }), /already has/);
assert.throws(() => ward.resolve({ ability: 'unbreakable-spell-save', target: 'Ogre', againstMySpell: true, bonus: 2, rolls: [4,18] }), /No Unbreakable/);
ward.resolve({ ability: 'next-turn' });
ward.resolve({ ability: 'unbreakable-attack', target: 'Ogre', firstAttackThisTurn: true, save: 'failed' });
assert.equal(ward.combat.classState.bard.glamour.attackers[0].result, 'failed');
ward.resolve({ ability: 'start-own-turn' });
ward.resolve({ ability: 'unbreakable-spell-save', target: 'Ogre', againstMySpell: true, bonus: 2, rolls: [4,18] });
assert.equal(ward.combat.history[0].total, 6);
ward.resolve({ ability: 'unbreakable-spell-save', target: 'Ogre', againstMySpell: true, bonus: 2, advantage: true, rolls: [18] });
assert.equal(ward.combat.history[0].total, 20);
const wave = ward.resolve({ ability: 'cast-spell', spellId: 'thunderwave', pool: 'regular', slotLevel: 1, castingClass: 'bard',
  targets: { eligibleTargets: true, targets: [{ name: 'Ogre', metamagic: false }, { name: 'Other', metamagic: false }] } });
ward.resolve({ ability: 'spell-target-save', castId: wave, index: 0, number: 1, saveAbility: 'con', result: 'roll', rolls: [4, 18] });
ward.resolve({ ability: 'spell-target-save', castId: wave, index: 1, number: 1, saveAbility: 'con', result: 'roll', rolls: [18] });
const waveSave = ward.combat.classState.spellSaves.find(session => session.cast.id === wave)!;
assert.deepEqual(waveSave.targets.map(target => [target.saves[0].mode, target.saves[0].total]), [['disadvantage', 4], ['normal', 18]]);
ward.resolve({ ability: 'next-turn' });
assert.equal(ward.combat.classState.bard.glamour.vulnerable.length, 0);
ward.resolve({ ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
assert.equal(ward.combat.classState.bard.glamour.unbreakableSeconds, 0);
const incapacitated = fixture('bard', 14, features);
incapacitated.resolve({ ability: 'unbreakable-majesty' });
incapacitated.resolve({ ability: 'next-turn' }); incapacitated.resolve({ ability: 'start-own-turn' });
incapacitated.resolve(command());
incapacitated.resolve({ ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
assert.equal(incapacitated.combat.concentration, '');
assert.equal(incapacitated.combat.classState.bard.glamour.majestySeconds, 0);
assert.equal(incapacitated.combat.classState.bard.glamour.commands.length, 1);
const interruptedWard = fixture('bard', 14, [UNBREAKABLE_MAJESTY]);
interruptedWard.resolve({ ability: 'unbreakable-majesty' });
interruptedWard.resolve({ ability: 'next-turn' });
interruptedWard.resolve({ ability: 'unbreakable-attack', target: 'Passed', firstAttackThisTurn: true, save: 'passed' });
interruptedWard.resolve({ ability: 'unbreakable-attack', target: 'Failed', firstAttackThisTurn: true, save: 'failed' });
const pendingAttacker = interruptedWard.resolve({ ability: 'unbreakable-attack', target: 'Pending', firstAttackThisTurn: true });
interruptedWard.resolve({ ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
assert.equal(interruptedWard.combat.classState.bard.glamour.unbreakableSeconds, 0);
assert.deepEqual(interruptedWard.combat.classState.bard.glamour.attackers.map((entry) => entry.result), ['passed', 'failed'], 'ending the ward removes pending checks without erasing already-resolved turn restrictions');
assert.throws(() => interruptedWard.resolve({ ability: 'unbreakable-save', effectId: pendingAttacker, result: 'passed' }), /expired|resolved/);
interruptedWard.resolve({ ability: 'start-own-turn' });
assert.deepEqual(interruptedWard.combat.classState.bard.glamour.vulnerable, [{ target: 'Passed', stage: 'current' }], 'already-applied next-turn penalty survives the ward ending');
assert.equal(interruptedWard.combat.classState.bard.glamour.attackers.length, 0);
const longNames = fixture('bard', 14, features, 30);
longNames.resolve({ ability: 'enthralling-performance', targets: Array.from({length:10}, (_,i) => ({name: `${i}${'长'.repeat(99)}`,save:'failed' as const})), watchedAndHeardMinute: true });
assert.equal(longNames.combat.classState.bard.glamour.enthralled.length, 10);
assert.ok(longNames.combat.classState.events[0].summary.length <= 500);
assert.equal(longNames.combat.classState.requests.length, 1, 'long summary cannot reset the whole combat state on read');
assert.throws(() => fixture('bard', 5, [MANTLE_MAJESTY]).resolve(command()), /does not have/);
console.log('Glamour rules: scaling and temporary HP choices, target reactions, performance lifecycle, free Command/concentration/spell timing, per-turn wards and next-turn save dice passed');
