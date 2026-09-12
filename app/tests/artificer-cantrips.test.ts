import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryAll, queryOne } from '../server/db.js';
import { readCombatState } from '../shared/combat.js';
import { activeArtificerCantrips, artificerCantripCount, reconcileArtificerCantrips, learnArtificerCantrips, planArtificerCantrips } from '../shared/artificer-cantrips.js';
import { getCantripCount } from '../src/engine/spell-slots.js';
import type { SpellData } from '../src/engine/types.js';
const SQL = await initSqlJs(), db = new SQL.Database(), ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const rules = {spell: (id: string) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id=?', [id]) as unknown as SpellData | null,
  spellClasses: (id: string) => queryAll(ruleDb, 'SELECT class_id FROM spell_classes WHERE spell_id=?', [id]).map(row => String(row.class_id))};
const grants = queryAll(ruleDb, "SELECT level,choose_count FROM feature_choices WHERE owner_id='artificer--spellcasting--lvl1' AND name_en='Cantrip, Artificer'");
for (let level = 0; level <= 20; level++) {
  const count = grants.filter(row => Number(row.level) <= level).reduce((sum, row) => sum + Number(row.choose_count), 0);
  assert.equal(artificerCantripCount(level), count); assert.equal(getCantripCount('artificer', level), count);
}
function character(level = 1, spells = ['fire-bolt', 'mage-hand']) {
  return loadCharacterRecord(db, createCharacterRecord(db, {name: 'Artificer cantrip rules', class_id: 'artificer', level, current_hp: 40, max_hp: 40,
    _classes: [{class_id: 'artificer', level}], _spells: spells.map(spell_id => ({spell_id, spellcasting_source: 'artificer'}))}, ruleDb), false)!;
}
const c = character(), combat = readCombatState(c.combat_state_json);
const select = (spells: string[]) => ({ability: 'learn-artificer-cantrips' as const, spells, expectedLevel: c.classes[0].level, confirmed: true as const});
const level = (n: number) => {c.classes[0].level = n; c.level = n; reconcileArtificerCantrips(c, combat, rules);};
const learn = (spells: string[]) => learnArtificerCantrips(c, combat, select(spells), crypto.randomUUID(), rules);
for (const spells of [['ray-of-frost', 'mage-hand'], ['fire-bolt'], ['fire-bolt', 'fire-bolt'], ['web', 'mage-hand'], ['eldritch-blast', 'mage-hand']]) {
  const before = JSON.stringify(combat); assert.throws(() => learn(spells)); assert.equal(JSON.stringify(combat), before);
}
level(2); assert.deepEqual(learn(['ray-of-frost', 'mage-hand']).usedLevels, [2]); assert.throws(() => learn(['fire-bolt', 'mage-hand']));
level(1); level(2); assert.equal(combat.classState.artificer.cantrips!.pendingLevels.length, 0); assert.throws(() => learn(['fire-bolt', 'mage-hand']));
level(9); combat.classState.artificer.cantrips!.pendingLevels = []; level(10);
const up = learn(['fire-bolt', 'mage-hand', 'guidance']); assert.deepEqual(up.usedLevels, [10]); assert.deepEqual(up.forgotten, ['ray-of-frost']);
assert.deepEqual(combat.classState.artificer.cantrips!.slots, ['fire-bolt', 'mage-hand', 'guidance']);
level(9); assert.deepEqual(activeArtificerCantrips(c, combat), ['fire-bolt', 'mage-hand']); level(10);
assert.deepEqual(activeArtificerCantrips(c, combat), ['fire-bolt', 'mage-hand', 'guidance']); assert.throws(() => learn(['fire-bolt', 'mage-hand', 'light']));
level(14); const leap = learn(['ray-of-frost', 'mending', 'guidance', 'light']); assert.deepEqual(leap.usedLevels, [11, 12]);
assert.equal(combat.classState.artificer.cantrips!.slots.length, 4); assert.deepEqual(combat.classState.artificer.cantrips!.pendingLevels, [13, 14]);
level(0); assert.deepEqual(activeArtificerCantrips(c, combat), []); level(14); assert.equal(activeArtificerCantrips(c, combat).length, 4);
assert.throws(() => learn(['fire-bolt', 'mending', 'guidance', 'light']));
const bad = character(1, ['fire-bolt', 'mage-hand', 'light']), badCombat = readCombatState(bad.combat_state_json);
assert.equal(badCombat.classState.artificer.cantrips!.review!.length, 3); assert.deepEqual(activeArtificerCantrips(bad, badCombat), []);
const repair = {ability: 'learn-artificer-cantrips' as const, expectedLevel: 1, confirmed: true as const, spells: ['fire-bolt', 'mage-hand']};
assert.throws(() => planArtificerCantrips(bad, badCombat, {...repair, spells: ['fire-bolt', 'mending']}, rules));
const fixed = learnArtificerCantrips(bad, badCombat, repair, crypto.randomUUID(), rules); assert.equal(fixed.repaired, true); assert.equal(fixed.reviewedFrom!.length, 3);
assert.deepEqual(activeArtificerCantrips(bad, badCombat), repair.spells);
console.log('PASS artificer cantrip rules: installed 1/10/14 grants, all levels, original learning slots, one replacement per new level, skipped levels, capacity loss/return, atomic errors and legacy repair');
db.close(); ruleDb.close();
