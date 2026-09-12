import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryAll, queryOne } from '../server/db.js';
import { emptyCombatState, readCombatState } from '../shared/combat.js';
import { ARTIFICER_SPELL_GRANTS } from '../shared/artificer-spell-grants.js';
import { artificerAlwaysPrepared, artificerPreparationLimit, artificerSpellLevel, prepareArtificerSpells, isArtificerPrepared } from '../shared/artificer-preparation.js';
import type { SpellData } from '../src/engine/types.js';
const SQL = await initSqlJs(), db = new SQL.Database(), ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const rules = {spell: (id: string) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id=?', [id]) as unknown as SpellData | null,
  spellClasses: (id: string) => queryAll(ruleDb, 'SELECT class_id FROM spell_classes WHERE spell_id=?', [id]).map(row => String(row.class_id))};
for (const grant of ARTIFICER_SPELL_GRANTS) {
  const row = queryOne(ruleDb, "SELECT * FROM feature_grants WHERE owner_id=? AND granted_id=? AND lower(granted_type)='spell'", [grant.feature, grant.spell]);
  assert.ok(row); assert.equal(row.level, grant.level); assert.ok(rules.spell(grant.spell));
}
function character(level: number, int = 14, subclass = 'alchemist') {
  return loadCharacterRecord(db, createCharacterRecord(db, {name: 'Preparation rules', class_id: 'artificer', level, current_hp: 40, max_hp: 40,
    ability_scores_json: JSON.stringify({str: 13, dex: 14, con: 14, int, wis: 13, cha: 14}),
    _classes: [{class_id: 'artificer', level, subclass_id: subclass}],
    _features: [...new Set(ARTIFICER_SPELL_GRANTS.map(g => g.feature))].map(feature_id => ({feature_id, name: feature_id})),
    _inventory: [{equipment_id: 'thieves-tools', quantity: 1}]}, ruleDb), false)!;
}
for (let level = 1; level <= 20; level++) for (const int of [1, 8, 14, 20, 30]) {
  const c = character(level, int);
  assert.equal(artificerPreparationLimit(c), Math.max(1, Math.floor((int - 10) / 2) + Math.floor(level / 2)));
  assert.equal(artificerSpellLevel(c), Math.ceil(level / 4));
  assert.equal(artificerAlwaysPrepared(c).length, level < 3 ? 0 : 2 * [3, 5, 9, 13, 17].filter(n => n <= level).length);
}
for (const subclass of ['alchemist', 'armorer', 'artillerist', 'battle-smith']) {
  const c = character(20, 14, subclass); assert.equal(artificerAlwaysPrepared(c).length, 10);
  for (const id of artificerAlwaysPrepared(c)) {assert.ok(c.spells.some(spell => spell.spell_id === id)); assert.ok(isArtificerPrepared(c, id, undefined, rules));}
  c.features.forEach(f => {f.is_custom = 1;}); assert.equal(artificerAlwaysPrepared(c).length, 0);
}
const c = character(5), combat = emptyCombatState(), focus = {itemKey: c.inventory[0].instance_id!, held: true as const};
const select = (spells: string[]) => ({ability: 'prepare-artificer-spells' as const, spells, expectedRest: 0, tinkered: true as const, focus});
for (const ids of [['fireball'], ['cure-wounds', 'cure-wounds'], ['fire-bolt'], ['missing']]) {
  const before = JSON.stringify(combat); assert.throws(() => prepareArtificerSpells(c, combat, select(ids), crypto.randomUUID(), rules)); assert.equal(JSON.stringify(combat), before);
}
const result = prepareArtificerSpells(c, combat, select(['web', 'cure-wounds', 'healing-word']), crypto.randomUUID(), rules);
assert.deepEqual(result, {count: 2, minutes: 3}); assert.ok(isArtificerPrepared(c, 'web', combat, rules));
assert.ok(isArtificerPrepared(c, 'healing-word', combat, rules)); assert.equal(isArtificerPrepared(c, 'fireball', combat, rules), false);
assert.throws(() => prepareArtificerSpells(c, combat, select([]), crypto.randomUUID(), rules), /long rest/);
c.classes[0].level = 1; assert.equal(isArtificerPrepared(c, 'web', combat, rules), false); assert.equal(isArtificerPrepared(c, 'healing-word', combat, rules), false);
combat.classState.artificer.preparation.open = true; c.current_hp = 0;
assert.throws(() => prepareArtificerSpells(c, combat, select([]), crypto.randomUUID(), rules), /conscious/);
// Malformed legacy flag lists are reviewable; they must not invalidate the entire combat document.
const legacySpells = queryAll(ruleDb, "SELECT s.id FROM spells s JOIN spell_classes sc ON sc.spell_id=s.id WHERE sc.class_id='artificer' AND s.level>0").map(row => ({spell_id: String(row.id), spellcasting_source: 'artificer', is_prepared: 1}));
assert.ok(legacySpells.length > 30);
const legacy = loadCharacterRecord(db, createCharacterRecord(db, {name: 'Over-limit legacy sheet', class_id: 'artificer', level: 5, _spells: legacySpells}, ruleDb), false)!;
assert.equal(readCombatState(legacy.combat_state_json).classState.artificer.preparation.prepared!.length, legacySpells.length);
assert.equal(isArtificerPrepared(legacy, 'web', undefined, rules), false);
console.log('PASS artificer preparation: 40 installed grants, every class level and INT boundaries, all four subclass ownership checks, catalog/level/count/timing and pure failure checks');
db.close(); ruleDb.close();
