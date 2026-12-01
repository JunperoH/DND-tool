import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne } from '../server/db.js';
import { describeActionRoll } from '../server/action-dice.js';
import { savePassed } from '../shared/d20-outcome.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, emptyCombatState, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  equipment: (id) => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id = ?', [id]) as unknown as EquipmentData | null,
  spell: (id) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
};
function fixture(classes: Array<{ class_id: string; level: number }>, features: string[]) {
  const id = createCharacterRecord(db, { name: 'Weapon rules', level: classes.reduce((sum, cls) => sum + cls.level, 0),
    max_hp: 100, current_hp: 100, proficiency_bonus: 6, ability_scores_json: '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}',
    saving_throw_prof_json: '["str","con"]', weapon_prof_json: '["simple","martial"]',
    spell_slots_total_json: '[4,3,2]', spell_slots_used_json: '[0,0,0]', computed_snapshot_json: '{"pactSlots":2,"pactLevel":3}',
    _classes: classes, _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: [{ spell_id: 'hex' }, { spell_id: 'shield' }],
    _inventory: ['rapier', 'greataxe', 'greatsword', 'dagger', 'longbow'].map((equipment_id) => ({ equipment_id, quantity: 1 })),
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: 100, currentHp: 100, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: character.level, hitDiceUsed: 0, spellSlotsTotal: [4, 3, 2], spellSlotsUsed: [0, 0, 0], pactSlotsTotal: 2, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return {
    get character() { return character; }, get runtime() { return runtime; }, get combat() { return readCombatState(character.combat_state_json); },
    setHp(hp: number) { runtime.currentHp = hp; character.current_hp = hp; },
    resolve(selection: ClassCombatSelection, die: (sides: number) => number = () => 2) {
      const command = classCombatCommandSchema.parse({ type: 'resolveClassAction', selection, expectedRevision: character.revision, requestId: crypto.randomUUID() });
      const before = JSON.stringify({ character, runtime });
      let result;
      try { result = resolveClassCombat(character, runtime, command, die, rules); }
      catch (error) { assert.equal(JSON.stringify({ character, runtime }), before, 'failed resolution leaves its inputs unchanged'); throw error; }
      assert.ok(combatStateSchema.safeParse(result.combat).success);
      runtime = result.runtime;
      character = { ...character, revision: character.revision! + 1, current_hp: runtime.currentHp, life_status: runtime.lifeStatus,
        combat_state_json: JSON.stringify(result.combat), spell_slots_used_json: JSON.stringify(runtime.spellSlotsUsed), pact_slots_used: runtime.pactSlotsUsed,
        feature_resources_json: JSON.stringify(runtime.featureResources) };
      return result;
    },
  };
}

for (const [level, feature, threshold] of [
  [3, 'improved-critical', 19],
  [15, 'superior-critical', 18],
] as const) {
  const champion = fixture([{ class_id: 'fighter', level }], [feature]);
  const roll: ClassCombatSelection = { ability: 'weapon-roll', weaponId: 'rapier', kind: 'attack',
    options: { mode: 'disadvantage' }, rolls: [20, threshold] };
  const critical = champion.resolve(roll).combat.history[0];
  assert.equal(critical.critical, true);
  assert.equal(describeActionRoll(critical)?.face, threshold);
  assert.equal(describeActionRoll(critical)?.kind, 'critical-hit');
  const damage: ClassCombatSelection = { ability: 'weapon-roll', weaponId: 'rapier', kind: 'damage',
    attackId: critical.id, hit: true, options: {} };
  assert.throws(() => champion.resolve(damage), /critical hit/);
  assert.equal(champion.resolve({...damage, options: {critical: true}}).combat.history[0].rows[0].dice.length, 2);

  const discarded = champion.resolve({...roll, rolls: [20, threshold - 1]}).combat.history[0];
  assert.equal(discarded.critical, false);
  assert.equal(describeActionRoll(discarded), undefined);
  const miss = champion.resolve({...roll, rolls: [20, 1]}).combat.history[0];
  assert.equal(describeActionRoll(miss)?.kind, 'automatic-miss');
}

const saving = fixture([{ class_id: 'fighter', level: 3 }], []);
const difficultSave = saving.resolve({ability: 'roll-saving-throw', save: 'wis', dc: 50,
  saveMode: 'advantage', rolls: [20, 1]}).combat.history[0];
assert.ok(difficultSave.total < 50);
assert.equal(savePassed(difficultSave, 50), true);
assert.equal(describeActionRoll(difficultSave)?.kind, 'save-success');
const easySave = saving.resolve({ability: 'roll-saving-throw', save: 'con', dc: 2,
  saveMode: 'disadvantage', rolls: [20, 1]}).combat.history[0];
assert.ok(easySave.total >= 2);
assert.equal(savePassed(easySave, 2), false);
assert.equal(describeActionRoll(easySave)?.kind, 'save-failure');

const combination = fixture([{ class_id: 'barbarian', level: 9 }, { class_id: 'rogue', level: 5 }, { class_id: 'paladin', level: 2 }, { class_id: 'wizard', level: 4 }],
  ['rage', 'reckless-attack', 'brutal-critical-1-die', 'sneak-attack', 'divine-smite']);
combination.resolve({ ability: 'cast-spell', spellId: 'hex', pool: 'regular', slotLevel: 1 });
assert.equal(combination.combat.concentration, 'hex');
combination.resolve({ ability: 'rage' });
assert.equal(combination.combat.concentration, '', 'rage ends concentration in the same resolution');
assert.equal(combination.runtime.featureResources['rule:barbarian:rage'].used, 1);
assert.throws(() => combination.resolve({ ability: 'rage' }), /already active/);
assert.throws(() => combination.resolve({ ability: 'cast-spell', spellId: 'shield', pool: 'pact', slotLevel: 3 }), /Cannot cast/);
combination.resolve({ ability: 'reckless-attack', firstAttack: true });
const attack = combination.resolve({ ability: 'weapon-roll', weaponId: 'rapier', kind: 'attack', options: {} });
assert.equal(attack.combat.history[0].mode, 'advantage');
assert.equal(attack.combat.history[0].rows[0].dice.length, 2);
assert.equal(attack.combat.history[0].total, 12, 'current STR and proficiency contribute to the attack');
assert.throws(() => combination.resolve({ ability: 'reckless-attack', firstAttack: true }), /first attack/);
const damage: ClassCombatSelection = { ability: 'weapon-roll', weaponId: 'rapier', kind: 'damage', hit: true,
  options: { critical: true, sneak: true, smite: { pool: 'regular', level: 3 } } };
const result = combination.resolve(damage);
const record = result.combat.history[0];
assert.deepEqual(record.rows.map((row) => row.dice.length), [2, 1, 6, 8]);
assert.deepEqual(record.rows.map((row) => row.bonus), [7, 0, 0, 0]);
assert.equal(record.total, 41, 'weapon + rage + brutal critical + sneak + smite are one result, with fixed modifiers once');
assert.equal(combination.runtime.spellSlotsUsed[2], 1);
assert.throws(() => combination.resolve(damage), /already used/);
assert.equal(combination.runtime.spellSlotsUsed[2], 1, 'a second sneak attack cannot spend another smite slot');
combination.resolve({ ability: 'next-turn' });
assert.ok(combination.combat.classState.effects.rage, 'hostile weapon attacks sustain Rage');
assert.equal(combination.combat.classState.effects.reckless, true, 'defensive cost persists across other creatures’ turns');
assert.throws(() => combination.resolve({ ...damage, options: { sneak: true } }), /conditions/);
combination.resolve({ ...damage, options: { sneak: true, allyNearby: true }, manual: [8, 12] });
assert.equal(combination.combat.history[0].total, 20, 'reaction sneak attack can occur on another creature’s turn');
combination.resolve({ ability: 'start-own-turn' });
assert.equal(combination.combat.classState.effects.reckless, false);
assert.equal(combination.combat.classState.effects.rage?.roundsLeft, 9);
const disadvantage = combination.resolve({ ability: 'weapon-roll', weaponId: 'longbow', kind: 'attack', options: { mode: 'disadvantage' } });
assert.equal(disadvantage.combat.history[0].mode, 'disadvantage');
const thrown = combination.resolve({ ability: 'weapon-roll', weaponId: 'dagger', kind: 'damage', options: { delivery: 'ranged', critical: true } });
assert.deepEqual(thrown.combat.history[0].rows.map((row) => [row.dice.length, row.bonus]), [[2, 4]], 'thrown attack does not receive rage damage or brutal critical');
const dexterity = combination.resolve({ ability: 'weapon-roll', weaponId: 'rapier', kind: 'damage', options: { ability: 'dex' } });
assert.equal(dexterity.combat.history[0].rows[0].bonus, 2, 'DEX melee receives no rage damage');
const greatsword = combination.resolve({ ability: 'weapon-roll', weaponId: 'greatsword', kind: 'damage', options: { critical: true } });
assert.deepEqual(greatsword.combat.history[0].rows.map((row) => row.dice.length), [4, 1], 'greatsword brutal critical adds one die, not one full weapon roll');
assert.throws(() => combination.resolve({ ability: 'weapon-roll', weaponId: 'greatsword', kind: 'damage', options: { delivery: 'ranged' } }), /attack mode/);

const barbarian = fixture([{ class_id: 'barbarian', level: 11 }], ['rage', 'reckless-attack', 'relentless-rage']);
barbarian.resolve({ ability: 'rage' });
barbarian.runtime.tempHp = 3;
barbarian.resolve({ ability: 'receive-damage', amount: 11, damageType: 'slashing', resistant: true });
assert.equal(barbarian.runtime.currentHp, 98);
assert.equal(barbarian.runtime.tempHp, 0, 'one resistance, then temporary HP');
barbarian.resolve({ ability: 'receive-damage', amount: 11, damageType: 'slashing', vulnerable: true });
assert.equal(barbarian.runtime.currentHp, 88, 'resistance rounds down before vulnerability');
barbarian.resolve({ ability: 'receive-damage', amount: 30, damageType: 'fire', immune: true });
assert.equal(barbarian.runtime.currentHp, 88);
barbarian.setHp(2);
barbarian.resolve({ ability: 'receive-damage', amount: 5, damageType: 'fire', relentless: true, relentlessRoll: 2 });
assert.equal(barbarian.runtime.currentHp, 1, 'CON 2 + proficiency 6 + die 2 meets DC 10');
assert.ok(barbarian.combat.classState.effects.rage);
assert.equal(barbarian.combat.classState.effects.relentlessUses, 1);
barbarian.resolve({ ability: 'receive-damage', amount: 5, damageType: 'fire', relentless: true, relentlessRoll: 2 });
assert.equal(barbarian.runtime.currentHp, 0, 'next DC 15 is not met');
assert.equal(barbarian.combat.classState.effects.rage, null);
assert.equal(barbarian.combat.classState.effects.relentlessUses, 2);

const duration = fixture([{ class_id: 'barbarian', level: 20 }], ['rage', 'persistent-rage']);
assert.equal(duration.runtime.featureResources['rule:barbarian:rage'], undefined);
duration.resolve({ ability: 'rage' });
for (let round = 0; round < 10; round++) {
  duration.resolve({ ability: 'next-turn' });
  for (let other = 0; other < 4; other++) duration.resolve({ ability: 'next-turn' });
  assert.equal(duration.combat.classState.effects.rage?.roundsLeft, 10 - round, 'other creatures do not reduce the duration');
  duration.resolve({ ability: 'start-own-turn' });
}
assert.equal(duration.combat.classState.effects.rage, null, 'Rage expires after 10 rounds even with Persistent Rage');
duration.resolve({ ability: 'rage' });
const unsustained = fixture([{ class_id: 'barbarian', level: 1 }], ['rage']);
unsustained.resolve({ ability: 'rage' });
unsustained.resolve({ ability: 'next-turn' });
assert.equal(unsustained.combat.classState.effects.rage, null);
assert.deepEqual(readCombatState(JSON.stringify({ version: 1, presets: [], history: [], favorites: [], concentration: '' })), emptyCombatState(), 'old combat documents gain safe effect defaults');
console.log('PASS weapon and barbarian rules: shared combination, critical dice, attack modes, pools, turns, resistance order, Relentless Rage, duration and migration');
db.close(); ruleDb.close();
