import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import initSqlJs from 'sql.js';
import { combatStateSchema, emptyCombatState, readCombatState } from '../shared/combat.js';
import { characterPayloadSchema } from '../shared/character-schema.js';

import { buildCombatActions, newPreset, resolvePreset, rollAction, partFormula } from '../src/lib/combat-presets.js';
import { combatSlots, spendCombatSlot, combatResource } from '../src/lib/combat-costs.js';

// Store edits reconcile rule-backed equipment. Initialize that dependency in a
// private temporary database, before dynamically importing the store/database.
const fixtureDir = mkdtempSync(join(tmpdir(), 'dnd-combat-presets-'));
const priorDatabasePath = process.env.CHARACTERS_DB_PATH;
process.env.CHARACTERS_DB_PATH = join(fixtureDir, 'characters.db');
const { initDatabases, closeDatabases } = await import('../server/db.js');
try {
await initDatabases();
const { createCharacterRecord, loadCharacterRecord, updateCharacterRecord, toPortablePayload, makeExportDocument } = await import('../server/character-store.js');
const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const characterId = createCharacterRecord(db, {
  name: 'Combat test', level: 5, max_hp: 30, current_hp: 30, proficiency_bonus: 3, spellcasting_ability_id: 'cha',
  ability_scores_json: JSON.stringify({ str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 18 }),
  _features: [{ feature_id: 'eldritch-invocation-agonizing-blast', name: 'Agonizing Blast' }],
  _spells: [{ spell_id: 'eldritch-blast' }, { spell_id: 'fire-bolt' }, { spell_id: 'hex' }, { spell_id: 'sacred-flame' }],
});
const character = loadCharacterRecord(db, characterId, false)!;
const slotCharacter = { ...character, computed_snapshot_json: '{"pactSlots":2,"pactLevel":1}', spell_slots_total_json: '[4,2]', spell_slots_used_json: '[4,0]', pact_slots_used: 1 };
assert.deepEqual(combatSlots(slotCharacter, 1).map((slot) => [slot.id, slot.remaining]), [['regular:1', 0], ['regular:2', 2], ['pact', 1]]);
assert.deepEqual(combatSlots(slotCharacter, 2).map((slot) => slot.id), ['regular:2']);
assert.deepEqual(spendCombatSlot(combatSlots(slotCharacter, 1)[2]), { type: 'spendSpellSlot', pool: 'pact' });
assert.deepEqual(spendCombatSlot(combatSlots(slotCharacter, 2)[0]), { type: 'spendSpellSlot', pool: 'regular', level: 2 });
let actions = buildCombatActions(character);
const blast = actions.find((a) => a.sourceId === 'eldritch-blast')!;
const counterCharacter = { ...character, feature_resources_json: '{"rule:fighter:second-wind":{"sourceId":"second-wind","max":1,"used":0,"reset":"short"}}' };
assert.equal(combatResource(counterCharacter, { ...blast, sourceType: 'feature', sourceId: 'second-wind' })?.remaining, 1);
assert.equal(combatResource(counterCharacter, blast), undefined, 'a spell cannot consume an unrelated feature counter');
assert.equal(combatResource(counterCharacter, { ...blast, sourceType: 'feature', sourceId: 'unknown' }), undefined);
const fire = actions.find((a) => a.sourceId === 'fire-bolt')!;
assert.equal(blast.beams, 2, 'level 5 adds a separate beam');
assert.equal(blast.parts[0].count, 1);
assert.equal(fire.parts[0].count, 2, 'fire bolt grows dice, not beams');
assert.equal(fire.parts[0].ability, 'none', 'casting ability is not a default damage modifier');
const options = { kind: 'damage' as const, mode: 'normal' as const, critical: true, enabled: ['hex'], zh: true, die: () => 3 };
const crit = rollAction(blast, character, options);
assert.deepEqual(crit.rows.map((r) => ({ count: r.dice.length, bonus: r.bonus, total: r.total })), [{ count: 2, bonus: 4, total: 10 }]);
assert.equal(crit.total, 10, 'critical doubles eligible dice, not the +4');
assert.equal(rollAction(blast, character, { ...options, critical: false, enabled: [] }).total, 7, 'merely knowing Hex never creates automatic mark damage');
const advantageDice = [2, 19];
const attack = rollAction(blast, character, { ...options, kind: 'attack', mode: 'advantage', die: () => advantageDice.shift()! });
assert.equal(attack.total, 26);
assert.equal(attack.rows.length, 1, 'an attack result never includes damage');
const custom = { ...newPreset(), name: 'Large explicit modifier', attack: true, attackAbility: 'cha' as const, attackBonus: 1000 };
const customRoll = rollAction(resolvePreset(custom, [], character), character, { ...options, kind: 'attack' });
assert.equal(customRoll.rows[0].bonus, 1004);
assert.ok(combatStateSchema.safeParse({ ...emptyCombatState(), history: [customRoll] }).success, 'history accepts the combined modifier');
const manual = rollAction(blast, character, { ...options, manual: [12] });
assert.equal(manual.total, 12);
assert.deepEqual(manual.rows.map((r) => r.dice), [[]]);
assert.throws(() => rollAction(blast, character, { ...options, manual: [12, 5] }), /Invalid manual/);
assert.throws(() => rollAction(blast, character, { ...options, manual: [12, NaN] }), /Invalid manual/);
const preset = { ...newPreset(blast), name: 'Blast', enabledParts: [] };
const state = { ...emptyCombatState(), presets: [preset], favorites: [`preset:${preset.id}`], history: [crit] };
assert.ok(combatStateSchema.safeParse(state).success);
assert.ok(characterPayloadSchema.safeParse({ combat_state_json: JSON.stringify(state) }).success);
updateCharacterRecord(db, characterId, { combat_state_json: JSON.stringify(state) });
const saved = loadCharacterRecord(db, characterId, false)!;
assert.deepEqual(readCombatState(saved.combat_state_json), state);
const copyId = createCharacterRecord(db, toPortablePayload(saved));
assert.deepEqual(readCombatState(loadCharacterRecord(db, copyId, false)!.combat_state_json), state);
assert.equal(makeExportDocument(saved).character.combat_state_json, saved.combat_state_json);
character.ability_scores_json = JSON.stringify({ str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 20 });
actions = buildCombatActions(character);
const updated = resolvePreset(preset, actions, character);
assert.equal(partFormula(updated.parts[0], character), '1d10 +5', 'new rolls use current values');
assert.equal(crit.rows[0].bonus, 4, 'old history remains a snapshot');
assert.equal(updated.parts.some((p) => p.id === 'hex'), false, 'built-in mark dice require an actual paid target binding');
const missing = resolvePreset(preset, [], character);
assert.equal(missing.unavailable, true);
assert.throws(() => rollAction(missing, character, options), /Unavailable source/);
const saveSpell = actions.find((a) => a.sourceId === 'sacred-flame')!;
assert.equal(saveSpell.attackBonus, undefined);
assert.equal(saveSpell.parts[0].critical, false);
assert.equal(rollAction(saveSpell, character, options).rows[0].dice.length, 2, 'save damage does not critical');
assert.equal(combatStateSchema.safeParse({ ...state, presets: [preset, preset] }).success, false);
assert.equal(combatStateSchema.safeParse({ ...state, history: Array(21).fill(crit) }).success, false);
assert.equal(characterPayloadSchema.safeParse({ combat_state_json: '{"version":1,"presets":"bad"}' }).success, false);
assert.equal(characterPayloadSchema.safeParse({ combat_state_json: JSON.stringify({ ...state, presets: [{ ...preset, parts: [{ ...blast.parts[0], count: -1 }] }] }) }).success, false);
db.close();
console.log('PASS combat dice: criticals, separate beams, scaling, manual entry, source validation, dynamic values, history snapshots and portable persistence');

} finally {
  closeDatabases();
  if (priorDatabasePath === undefined) delete process.env.CHARACTERS_DB_PATH;
  else process.env.CHARACTERS_DB_PATH = priorDatabasePath;
  assert.equal(dirname(resolve(fixtureDir)), resolve(tmpdir()));
  assert.ok(basename(fixtureDir).startsWith('dnd-combat-presets-'));
  rmSync(fixtureDir, {recursive: true, force: true});
}
