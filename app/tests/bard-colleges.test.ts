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
import { BLADE_FLOURISH, MASTER_FLOURISH, PSYCHIC_BLADES, bardCombatStats } from '../shared/bard-weapons.js';
import { UNSETTLING_WORDS, INFECTIOUS_INSPIRATION } from '../shared/bard-colleges.js';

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
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: 100, currentHp: 100, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: level, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0,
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
      character = { ...character, revision: character.revision! + 1, current_hp: runtime.currentHp, life_status: runtime.lifeStatus,
        combat_state_json: JSON.stringify(result.combat), feature_resources_json: JSON.stringify(runtime.featureResources) };
      return command.requestId;
    },
  };
}


const flourish = (kind: 'defensive' | 'slashing' | 'mobile' = 'defensive', master = false): ClassCombatSelection => ({
  ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'damage', options: { flourish: { kind, master } }, hit: true,
  bard: { target: 'Orc', attackAction: true }, manual: [8, 3],
});
const swords = fixture('bard', 14, ['bardic-inspiration-d10', BLADE_FLOURISH, MASTER_FLOURISH]);
swords.character.computed_snapshot_json = '{"armorClass":15,"speed":30}';
swords.resolve({ ability: 'swords-attack-action', attackAction: true });
assert.equal(bardCombatStats(swords.character, swords.combat).speed, 40);
swords.resolve({ ability: 'swords-attack-action', attackAction: true });
assert.equal(bardCombatStats(swords.character, swords.combat).speed, 40, 'speed is not stacked');
swords.resolve({ ...flourish(), options: { flourish: { kind: 'defensive', master: false }, critical: true }, manual: [14, 3, 5] });
assert.equal(swords.combat.history[0].total, 22);
assert.equal(swords.combat.classState.bard.flourishAc, 3, 'critical damage does not inflate AC');
assert.equal(bardCombatStats(swords.character, swords.combat).armorClass, 18);
assert.equal(swords.runtime.featureResources['rule:bard:bardic-inspiration'].used, 1);
assert.throws(() => swords.resolve(flourish()), /already used this turn/);
swords.resolve({ ability: 'next-turn' });
assert.equal(bardCombatStats(swords.character, swords.combat).speed, 30);
assert.equal(bardCombatStats(swords.character, swords.combat).armorClass, 18);
assert.throws(() => swords.resolve(flourish()), /own turn/);
swords.resolve({ ability: 'start-own-turn' }); assert.equal(bardCombatStats(swords.character, swords.combat).armorClass, 15);
swords.runtime.featureResources['rule:bard:bardic-inspiration'].used = 4;
swords.resolve(flourish('slashing', true), () => 6);
assert.equal(swords.runtime.featureResources['rule:bard:bardic-inspiration'].used, 4, 'Master Flourish works with no BI remaining');
swords.resolve({ ability: 'next-turn' }); swords.resolve({ ability: 'start-own-turn' });
assert.throws(() => swords.resolve({ ...flourish('slashing', true), bard: { target: 'Orc', attackAction: true, slashingTargets: ['Orc'] } }), /distinct nearby/);
assert.throws(() => swords.resolve({ ...flourish('slashing', true), manual: [8, 7] }), /raw Flourish/);
swords.resolve({ ...flourish('slashing', true), options: { flourish: { kind: 'slashing', master: true }, critical: true },
  bard: { target: 'Orc', attackAction: true, slashingTargets: ['Goblin', 'Ogre'] }, manual: [10, 2, 6] });
assert.equal(swords.combat.history[0].total, 18);
assert.deepEqual(swords.combat.classState.bard.lastFlourish!.nearby, ['Goblin', 'Ogre']);
assert.equal(swords.combat.classState.bard.lastFlourish!.roll, 2, 'nearby damage excludes extra critical die');
swords.resolve({ ability: 'next-turn' }); swords.resolve({ ability: 'start-own-turn' });
swords.resolve({ ...flourish('mobile', true), bard: { target: 'Orc', attackAction: true, move: true } });
assert.equal(swords.combat.classState.reactionUsed, true);
assert.ok(swords.combat.classState.events[0].summary.includes('8 尺'));
swords.resolve({ ability: 'next-turn' }); swords.resolve({ ability: 'start-own-turn' });
const held = swords.resolve({ ability: 'apply-self-effect', name: 'Grappled', kind: 'other', conditions: ['grappled'] });
assert.equal(bardCombatStats(swords.character, swords.combat).speed, 0);
assert.throws(() => swords.resolve({ ...flourish('mobile', true), bard: { target: 'Orc', attackAction: true, move: true } }), /movement available/);
swords.resolve({ ability: 'end-self-effect', effectId: held });
assert.throws(() => swords.resolve({ ...flourish('defensive', true), bard: { target: 'Orc' } }), /Attack action/);
assert.throws(() => fixture('bard', 3, ['bardic-inspiration-d6', BLADE_FLOURISH, MASTER_FLOURISH]).resolve(flourish('defensive', true)), /bard level 14/);
assert.throws(() => swords.resolve({ ...flourish('defensive', true), weaponId: 'unarmed-strike' }), /weapon in the Attack/);
for (const [level, count] of [[3,2],[4,2],[5,3],[9,3],[10,5],[14,5],[15,8],[20,8]]) {
  const whispers = fixture('bard', level, ['bardic-inspiration-d6', PSYCHIC_BLADES]);
  const attack: ClassCombatSelection = { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'damage', options: { psychic: true, critical: true }, hit: true, bard: { target: 'Orc' } };
  whispers.resolve(attack, () => 2);
  assert.equal(whispers.combat.history[0].rows[1].dice.length, count * 2);
  assert.equal(whispers.runtime.featureResources['rule:bard:bardic-inspiration'].used, 1);
  assert.throws(() => whispers.resolve(attack), /already used this round/);
  whispers.resolve({ ability: 'next-turn' }); assert.throws(() => whispers.resolve(attack), /own turn/);
  whispers.resolve({ ability: 'start-own-turn', sameRound: true });
  assert.throws(() => whispers.resolve(attack), /already used this round/);
  whispers.resolve({ ability: 'next-turn' }); whispers.resolve({ ability: 'start-own-turn' });
  whispers.resolve({ ...attack, weaponId: 'unarmed-strike', options: { psychic: true } }, () => 2);
}
const multi = fixture('bard', 20, ['bardic-inspiration-d6', PSYCHIC_BLADES]); multi.character.classes[0].level = 3;
multi.resolve({ ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'damage', options: { psychic: true }, bard: { target: 'Orc' }, hit: true });
assert.equal(multi.combat.history[0].rows[1].dice.length, 2, 'psychic dice use bard level, not total');
const eloquence = fixture('bard', 14, ['bardic-inspiration-d10', UNSETTLING_WORDS, INFECTIOUS_INSPIRATION, 'eloquence--unfailing-inspiration--lvl6']);
const first = eloquence.resolve({ ability: 'unsettling-words', target: 'Orc', visibleWithin60: true, roll: 8 });
eloquence.resolve({ ability: 'unsettling-words', target: 'orc', visibleWithin60: true, roll: 3 });
assert.equal(eloquence.combat.classState.bard.unsettled[0].penalty, 8);
assert.throws(() => eloquence.resolve({ ability: 'unsettling-save', effectId: first, base: 20 }), /expired or was used/);
const current = eloquence.combat.classState.bard.unsettled[0].id;
eloquence.resolve({ ability: 'unsettling-save', effectId: current, base: 15 });
assert.ok(eloquence.combat.classState.events[0].summary.includes('15 − 8 = 7'));
assert.equal(eloquence.combat.classState.bard.unsettled.length, 0);
eloquence.resolve({ ability: 'unsettling-words', target: 'Ogre', visibleWithin60: true });
eloquence.resolve({ ability: 'next-turn' }); eloquence.resolve({ ability: 'next-turn' });
assert.equal(eloquence.combat.classState.bard.unsettled.length, 1);
eloquence.resolve({ ability: 'start-own-turn' }); assert.equal(eloquence.combat.classState.bard.unsettled.length, 0);
const gift = eloquence.resolve({ ability: 'bardic-inspiration', target: 'Ally', eligibleTarget: true });
const roll = eloquence.resolve({ ability: 'use-inspiration', grantId: gift, purpose: 'check', base: 12, roll: 8, timingConfirmed: true });
const triggerId = eloquence.resolve({ ability: 'inspiration-outcome', grantId: gift, rollId: roll, succeeded: true });
assert.equal(eloquence.combat.classState.bard.infectious!.id, triggerId);
const used = eloquence.runtime.featureResources['rule:bard:bardic-inspiration'].used;
assert.throws(() => eloquence.resolve({ ability: 'infectious-inspiration', triggerId, target: 'Ally', eligibleTargets: true }), /different creature/);
const newGift = eloquence.resolve({ ability: 'infectious-inspiration', triggerId, target: 'New ally', eligibleTargets: true });
assert.equal(eloquence.runtime.featureResources['rule:bard:infectious-inspiration'].used, 1);
assert.equal(eloquence.runtime.featureResources['rule:bard:bardic-inspiration'].used, used);
assert.equal(eloquence.combat.classState.reactionUsed, true);
assert.equal(eloquence.combat.classState.bard.grants[0].id, newGift);
assert.throws(() => eloquence.resolve({ ability: 'infectious-inspiration', triggerId, target: 'Third', eligibleTargets: true }), /current successful/);
const secondRoll = eloquence.resolve({ ability: 'use-inspiration', grantId: newGift, purpose: 'save', base: 15, roll: 6, timingConfirmed: true });
const trigger2 = eloquence.resolve({ ability: 'inspiration-outcome', grantId: newGift, rollId: secondRoll, succeeded: true });
assert.throws(() => eloquence.resolve({ ability: 'infectious-inspiration', triggerId: trigger2, target: 'Third', eligibleTargets: true }), /Reaction/);
eloquence.resolve({ ability: 'next-turn' }); assert.equal(eloquence.combat.classState.bard.infectious, null, 'cannot save trigger for a later reaction');
console.log('Bard colleges rules: Flourish damage/effects/criticals, Master cost, psychic rounds/scaling, Unsettling save lifecycle and Infectious reaction grants passed');
