import { requireConcentrationResolved } from '../shared/concentration-checks.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne, queryAll } from '../server/db.js';
import { resolveClassCombat, classCombatCommandSchema, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { emptyCombatState, readCombatState, combatStateSchema } from '../shared/combat.js';
import { manualActionState } from '../shared/manual-combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  spellClasses: id => queryAll(ruleDb, 'SELECT class_id FROM spell_classes WHERE spell_id=?', [id]).map(row => String(row.class_id)),
  spell: id => queryOne(ruleDb, 'SELECT * FROM spells WHERE id=?', [id]) as unknown as SpellData | null,
  equipment: id => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id=?', [id]) as unknown as EquipmentData | null,
};
const id = createCharacterRecord(db, {
  name: 'DM manual mode', level: 5, max_hp: 40, current_hp: 10, proficiency_bonus: 3,
  ability_scores_json: '{"str":16,"dex":14,"con":14,"int":10,"wis":12,"cha":18}',
  _classes: [{ class_id: 'sorcerer', level: 3 }, { class_id: 'fighter', level: 2 }],
  _features: ['second-wind','action-surge-1-use'].map(feature_id => ({ feature_id, name: feature_id })),
  _spells: ['shield','misty-step','thunderwave','fire-bolt'].map(spell_id => ({ spell_id, is_prepared: 1 })),
  _inventory: [{ equipment_id: 'longsword', quantity: 1 }],
});
let character = loadCharacterRecord(db, id, false)!;
let runtime: CharacterRuntimeState = { maxHp: 40, currentHp: 10, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
  hitDiceTotal: 5, hitDiceUsed: 0, spellSlotsTotal: [4, 3], spellSlotsUsed: [0, 0], pactSlotsTotal: 0, pactSlotsUsed: 0,
  featureResources: JSON.parse(character.feature_resources_json!) };
function resolve(selection: ClassCombatSelection, requestId = crypto.randomUUID()) {
  const command = classCombatCommandSchema.parse({ type: 'resolveClassAction', selection, requestId, expectedRevision: character.revision });
  const before = JSON.stringify({ character, runtime });
  let result;
  try { result = resolveClassCombat(character, runtime, command, () => 4, rules); }
  catch (error) { assert.equal(JSON.stringify({ character, runtime }), before); throw error; }
  runtime = result.runtime;
  character = { ...character, revision: character.revision! + 1, current_hp: runtime.currentHp,
    combat_state_json: JSON.stringify(result.combat), spell_slots_used_json: JSON.stringify(runtime.spellSlotsUsed),
    feature_resources_json: JSON.stringify(runtime.featureResources) };
  assert.ok(combatStateSchema.safeParse(result.combat).success);
  return result;
}
assert.equal(readCombatState(character.combat_state_json).turnMode, 'manual');
const saved = emptyCombatState();
saved.classState.turn = 5;
saved.classState.ownTurn = false;
saved.classState.reactionUsed = true;
saved.classState.attacks.normalUsed = true;
saved.classState.usedThisTurn = ['sneak-attack'];
saved.classState.effects.rage = { roundsLeft: 3, sustained: true };
saved.concentration = 'Hex';
const snapshot = JSON.stringify(saved), projected = manualActionState(saved);
assert.equal(JSON.stringify(saved), snapshot, 'projection never mutates saved state');
assert.equal(projected.classState.turn, 5);
assert.deepEqual(projected.classState.effects, saved.classState.effects);
assert.equal(projected.concentration, 'Hex');
assert.equal(projected.classState.reactionUsed, false);
assert.equal(projected.classState.ownTurn, true);
assert.deepEqual(projected.classState.usedThisTurn, []);
saved.classState.effects.rage = null;
saved.concentration = '';
character.combat_state_json = JSON.stringify(saved);
// Old sheets may already have spent their normal action. The new manual UI
// must also be accepted by the backend when casting a cantrip from that state.
resolve({ ability: 'cast-spell', spellId: 'fire-bolt' });
assert.deepEqual(runtime.spellSlotsUsed, [0, 0], 'casting a cantrip is unlocked and spends no slots');
const cantripCast = readCombatState(character.combat_state_json).classState.spellRolls.at(-1)!.cast.id;
resolve({ ability: 'spell-roll-attack', castId: cantripCast, index: 0, rolls: [20] });
resolve({ ability: 'spell-roll-damage', castId: cantripCast, index: 0 });
const unnamed = readCombatState(character.combat_state_json).classState.spellRolls.at(-1)!.instances[0];
assert.equal(unnamed.target, '');
assert.ok(unnamed.damage, 'an omitted target supports the complete attack and damage flow');
const cast: ClassCombatSelection = { ability: 'cast-spell', spellId: 'shield', pool: 'regular', slotLevel: 1 };
const request = crypto.randomUUID();
resolve(cast, request);
assert.equal(runtime.spellSlotsUsed[0], 1);
assert.equal(resolve(cast, request).replay, true);
assert.equal(runtime.spellSlotsUsed[0], 1, 'retry spends nothing');
resolve(cast);
assert.equal(runtime.spellSlotsUsed[0], 2, 'second DM-authorized reaction spends exactly one slot');
resolve({ ability: 'cast-spell', spellId: 'misty-step', pool: 'regular', slotLevel: 2 });
resolve({ ability: 'cast-spell', spellId: 'thunderwave', pool: 'regular', slotLevel: 1 });
assert.deepEqual(runtime.spellSlotsUsed, [3, 1], 'bonus spell does not lock a later DM-authorized spell');
resolve(cast);
assert.throws(() => resolve(cast), /slot|exhaust|remaining|used/i, 'manual mode still enforces resource limits');
resolve({ ability: 'second-wind', roll: 6 });
assert.equal(runtime.currentHp, 18);
assert.throws(() => resolve({ ability: 'second-wind', roll: 6 }), /resource|remaining|exhaust|use/i);
resolve({ ability: 'start-attack-action', source: 'normal', actionAvailable: true });
let combat = readCombatState(character.combat_state_json);
const sequenceId = combat.classState.attacks.action!.id;
assert.throws(() => resolve({ ability: 'start-attack-action', source: 'normal', actionAvailable: true }), /finish|resolve/i);
resolve({ ability: 'finish-attack-action', sequenceId });
resolve({ ability: 'start-attack-action', source: 'normal', actionAvailable: true });
combat = readCombatState(character.combat_state_json);
assert.equal(combat.classState.turn, 5, 'manual operations never advance time');
assert.throws(() => resolve({ ability: 'next-turn' }), /tracking/i);
combat.turnMode = 'tracked';
combat.classState.spellTiming.bonus = true;
character.combat_state_json = JSON.stringify(combat);
assert.equal(manualActionState(combat), combat, 'tracked mode remains unchanged');
assert.throws(() => resolve({ ability: 'cast-spell', spellId: 'misty-step', pool: 'regular', slotLevel: 2 }), /bonus.action spell/i);
resolve({ ability: 'next-turn' });
assert.equal(readCombatState(character.combat_state_json).classState.ownTurn, false);
resolve({ ability: 'start-own-turn' });
assert.equal(readCombatState(character.combat_state_json).classState.ownTurn, true);
const pendingFocus = emptyCombatState();
pendingFocus.classState.concentrationChecks = [{id:'pending',sourceId:'damage',focus:'hex',castId:null,spell:true,damage:9,dc:10,status:'unrolled',reason:'',rollIds:[],rerolls:[],result:null}];
assert.doesNotThrow(() => requireConcentrationResolved(pendingFocus));
assert.equal(pendingFocus.classState.concentrationChecks[0].status, 'unrolled', 'manual mode preserves unresolved notes');
pendingFocus.turnMode = 'tracked';
assert.throws(() => requireConcentrationResolved(pendingFocus), /pending concentration/);
db.close(); ruleDb.close();
console.log('PASS manual combat: DM timing, real costs, idempotency, immutable effects, pending attacks and optional tracker');
