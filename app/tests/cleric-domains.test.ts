import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { DOMAIN_FEATURES as F } from '../shared/cleric-domain-effects.js';
import { makePart, newPreset } from '../shared/combat-rolls.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  spellClasses: (id) => queryAll(ruleDb, 'SELECT class_id FROM spell_classes WHERE spell_id = ?', [id]).map((row) => String(row.class_id)),
  equipment: (id) => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id = ?', [id]) as unknown as EquipmentData | null,
  spell: (id) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
};
function fixture(classes: Array<{ class_id: string; level: number }>, features: string[], extra: Record<string, unknown> = {}) {
  const id = createCharacterRecord(db, { name: 'Weapon rules', level: classes.reduce((sum, cls) => sum + cls.level, 0),
    max_hp: 100, current_hp: 100, proficiency_bonus: 6, spellcasting_ability_id: 'wis', ability_scores_json: '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}',
    saving_throw_prof_json: '["str","con"]', weapon_prof_json: '["simple","martial"]',
    spell_slots_total_json: '[4,3,2]', spell_slots_used_json: '[0,0,0]', computed_snapshot_json: '{"pactSlots":2,"pactLevel":3}',
    _classes: classes, _features: ['channel-divinity-1-rest', ...features].map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
    _inventory: ['rapier', 'greataxe', 'greatsword', 'dagger', 'longbow', 'longsword', 'shortsword', 'quarterstaff', 'shield'].map((equipment_id) => ({ equipment_id, quantity: 1 })),
    ...extra,
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: character.max_hp!, currentHp: character.current_hp!, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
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

const used = (f: ReturnType<typeof fixture>) => f.runtime.featureResources['rule:channel-divinity'].used;
const weapon = { ability: 'weapon-roll' as const, weaponId: 'rapier', kind: 'attack' as const, options: {} };
const c = (level: number, ids: string[], extra = {}) => fixture([{ class_id: 'cleric', level }], ids, extra);
for (const [ability, id] of Object.entries(F)) {
  const low = c(ability === 'war-god-blessing' ? 5 : 1, [id]);
  const selection: ClassCombatSelection = ability === 'path-to-grave' ? { ability, target: 'Orc', visibleWithin30: true }
    : ability === 'destructive-wrath' ? { ability, actionId: 'spell:thunderwave' }
    : ability === 'war-god-blessing' ? { ability, sourceId: crypto.randomUUID(), self: false, target: 'Ally', total: 10, beforeOutcome: true, within30: true, reactionAvailable: true }
    : { ability: 'guided-strike', sourceId: crypto.randomUUID(), beforeOutcome: true };
  assert.throws(() => low.resolve(selection));
}
{
  const f = c(6, [F['guided-strike'], F['war-god-blessing']]);
  f.resolve(weapon, () => 7); const attack = f.combat.history[0];
  f.resolve({ ability: 'guided-strike', sourceId: attack.id, beforeOutcome: true });
  assert.equal(f.combat.history[0].total, attack.total + 10);
  assert.deepEqual(f.combat.history.find((row) => row.id === attack.id), attack, 'original attack stays immutable');
  assert.equal(used(f), 1); assert.equal(f.combat.classState.reactionUsed, false);
  assert.throws(() => f.resolve({ ability: 'guided-strike', sourceId: attack.id, beforeOutcome: true }));
  f.resolve({ ability: 'war-god-blessing', sourceId: attack.id, self: true, within30: true, reactionAvailable: true, beforeOutcome: true });
  assert.equal(f.combat.history[0].total, attack.total + 20, 'different applicable bonuses share the resource pool');
  assert.equal(used(f), 2); assert.equal(f.combat.classState.reactionUsed, true);
}
for (const natural of [1, 20]) {
  const f = c(2, [F['guided-strike']]); f.resolve(weapon, () => natural);
  f.resolve({ ability: 'guided-strike', sourceId: f.combat.history[0].id, beforeOutcome: true });
  assert.equal(f.combat.classState.cleric.domains.war[0].natural, natural);
}
{
  const f = c(6, [F['war-god-blessing'], F['guided-strike']]);
  f.resolve({ ability: 'next-turn' });
  const id = crypto.randomUUID();
  f.resolve({ ability: 'war-god-blessing', self: false, target: 'Ally', total: 8, natural: 1, sourceId: id, within30: true, reactionAvailable: true, beforeOutcome: true });
  assert.equal(f.combat.history[0].total, 18);
  assert.throws(() => f.resolve({ ability: 'guided-strike', sourceId: f.combat.history[0].id, beforeOutcome: true }), 'ally result is not own attack');
  assert.throws(() => f.resolve({ ability: 'war-god-blessing', self: false, target: 'Ally', total: 8, sourceId: crypto.randomUUID(), within30: true, reactionAvailable: true, beforeOutcome: true }));
  f.resolve({ ability: 'start-own-turn' });
  assert.throws(() => f.resolve({ ability: 'war-god-blessing', self: false, target: 'Ally', total: 8, sourceId: id, within30: true, reactionAvailable: true, beforeOutcome: true }), 'same external attack cannot gain this bonus twice');
}
{
  const f = c(6, [F['guided-strike']]); f.resolve(weapon); const old = f.combat.history[0].id;
  f.resolve({ ...weapon, kind: 'damage' });
  assert.throws(() => f.resolve({ ability: 'guided-strike', sourceId: old, beforeOutcome: true }));
  f.resolve(weapon); const next = f.combat.history[0].id; f.resolve({ ability: 'next-turn' });
  assert.throws(() => f.resolve({ ability: 'guided-strike', sourceId: next, beforeOutcome: true }));
}
{
  const f = c(6, [F['destructive-wrath']], {_spells:[{spell_id:'thunderwave',spellcasting_source:'cleric',is_prepared:1}]});
  assert.throws(() => f.resolve({ ability: 'destructive-wrath', actionId: 'spell:thunderwave', slotLevel: 3 }), /paid damage session/);
  f.resolve({ability:'cast-spell',spellId:'thunderwave',castingClass:'cleric',pool:'regular',slotLevel:3});
  f.resolve({ability:'spell-roll-damage',castId:f.combat.classState.spellRolls.at(-1)!.cast.id,index:0,destructiveWrath:true}, () => { throw Error('maximized dice must not roll'); });
  assert.equal(f.combat.history[0].total, 32); assert.equal(used(f), 1);
  assert.equal(f.combat.history[0].rows[0].maximized, true);
  assert.throws(() => f.resolve({ ability: 'destructive-wrath', actionId: 'spell:fire-bolt', hit: true }));
  assert.throws(() => f.resolve({ ability: 'destructive-wrath', actionId: 'spell:thunderwave', critical: true }));
  assert.equal(used(f), 1);
}
{
  const preset = { ...newPreset(), attack: true, parts: [makePart({ id: 'lightning', damageType: 'lightning', count: 2, die: 6, ability: 'wis' }), makePart({ id: 'fire', damageType: 'fire', die: 8, bonus: 1 })] };
  preset.name = 'Mixed damage';
  const f = c(6, [F['destructive-wrath']], { combat_state_json: JSON.stringify({ ...readCombatState(null), presets: [preset] }) });
  assert.throws(() => f.resolve({ ability: 'destructive-wrath', actionId: `preset:${preset.id}`, hit: true, critical: true }), /pending custom attack/);
  f.resolve({ ability: 'custom-preset-attack', presetId: preset.id, target: 'Ogre', rolls: [20] });
  const firstId = f.combat.classState.customAttacks![0].attackId;
  f.resolve({ ability: 'custom-preset-result', attackId: firstId, outcome: 'critical', cleric: { maximize: true } }, () => 3);
  assert.equal(f.combat.history[0].total, 33, '4d6+2 maximized, 2d8+1 rolled');
  assert.equal(f.combat.history[0].rows[1].maximized, undefined);
  f.resolve({ ability: 'next-turn' }); f.resolve({ ability: 'start-own-turn' });
  f.resolve({ ability: 'custom-preset-attack', presetId: preset.id, target: 'Ogre', rolls: [10] });
  const secondId = f.combat.classState.customAttacks![0].attackId;
  assert.throws(() => f.resolve({ ability: 'custom-preset-result', attackId: secondId, outcome: 'hit', cleric: { maximize: true }, rolls: [[6, 6], [3]] }));
  assert.equal(used(f), 1);
  f.resolve({ ability: 'custom-preset-result', attackId: secondId, outcome: 'hit', cleric: { maximize: true }, rolls: [[], [3]] });
  assert.equal(f.combat.history[0].total, 18); assert.equal(used(f), 2);
  f.resolve({ ability: 'next-turn' }); f.resolve({ ability: 'start-own-turn' });
  f.resolve({ ability: 'custom-preset-attack', presetId: preset.id, target: 'Ogre', rolls: [10] });
  assert.throws(() => f.resolve({ ability: 'custom-preset-result', attackId: f.combat.classState.customAttacks![0].attackId, outcome: 'hit', cleric: { maximize: true } }), /No feature resource/);
  assert.equal(f.combat.classState.customAttacks![0].damage, null);
}
const curse = (f: ReturnType<typeof fixture>) => { f.resolve({ ability: 'path-to-grave', target: 'Orc', visibleWithin30: true }); return f.combat.classState.cleric.domains.graves.at(-1)!.id; };
{
  const f = fixture([{ class_id: 'cleric', level: 6 }, { class_id: 'paladin', level: 2 }, { class_id: 'rogue', level: 3 }], [F['path-to-grave'], 'divine-smite', 'sneak-attack']);
  const graveId = curse(f);
  const damage = { ...weapon, kind: 'damage' as const, hit: true, options: { critical: true, sneak: true, allyNearby: true, smite: { pool: 'regular' as const, level: 1 } }, cleric: { graveId, firstHit: true, modifiers: [{ type: 'piercing', resistant: true }] } };
  assert.throws(() => f.resolve({ ...damage, cleric: { graveId } }));
  assert.equal(f.runtime.spellSlotsUsed[0], 0);
  f.resolve(damage, () => 1);
  const record = f.combat.history[0];
  assert.equal(record.targetDamage!.groups.find((group) => group.type === 'piercing')!.base, 10);
  assert.equal(record.targetDamage!.groups.find((group) => group.type === 'radiant')!.total, 8);
  assert.equal(record.total, 18); assert.equal(f.runtime.spellSlotsUsed[0], 1); assert.equal(used(f), 1);
  assert.throws(() => f.resolve(damage));
}
{
  const f = c(6, [F['path-to-grave']]); const id = curse(f);
  assert.throws(() => f.resolve({ ability: 'cleric-domain-damage', actionId: 'spell:thunderwave', hit: true, choice: { graveId: id, firstHit: true } }), 'AoE saves never consume attack vulnerability');
  f.resolve(weapon, () => 1); const attackId = f.combat.history[0].id;
  assert.throws(() => f.resolve({ ...weapon, kind: 'damage', hit: true, cleric: { graveId: id, firstHit: true, attackId } }), 'natural 1 stays a miss');
  f.resolve({ ...weapon, kind: 'damage', hit: true, cleric: { graveId: id, firstHit: true, modifiers: [{ type: 'piercing', immune: true }] } });
  assert.equal(f.combat.history[0].total, 0); assert.equal(f.combat.classState.cleric.domains.graves[0].status, 'resolved');
}
{
  const f = c(6, [F['path-to-grave']]); const id = curse(f), attackId = crypto.randomUUID();
  f.resolve({ ability: 'grave-hit', graveId: id, self: false, attacker: 'Ally', attackId, firstAlliedHit: true });
  f.resolve({ ability: 'cleric-time', minutes: 1 }); f.setHp(0);
  assert.equal(f.combat.classState.cleric.domains.graves[0].status, 'hit', 'already-hit damage receipt survives expiry and caster KO');
  assert.throws(() => f.resolve({ ability: 'grave-hit', graveId: id, self: false, attacker: 'Other ally', attackId, firstAlliedHit: true }));
  f.resolve({ ability: 'grave-external-damage', graveId: id, attackId, parts: [{ type: 'piercing', total: 5 }, { type: 'piercing', total: 4 }, { type: 'radiant', total: 7 }], modifiers: [{ type: 'piercing', resistant: true }, { type: 'radiant', immune: true }] });
  assert.equal(f.combat.history[0].total, 8, 'aggregate the type before resistance rounding, then double; immunity stays zero');
  assert.equal(f.runtime.currentHp, 0, 'external damage does not change own HP');
}
{
  const f = c(6, [F['path-to-grave']]); curse(f); f.resolve({ ability: 'next-turn' });
  assert.equal(f.combat.classState.cleric.domains.graves[0].status, 'active');
  f.resolve({ ability: 'start-own-turn' }); assert.equal(f.combat.classState.cleric.domains.graves[0].status, 'active');
  f.resolve({ ability: 'next-turn' }); assert.equal(f.combat.classState.cleric.domains.graves[0].status, 'expired');
}
{
  const preset = { ...newPreset(), sourceType: 'weapon' as const, sourceId: 'rapier', name: 'Thunder and smite', parts: [makePart({ id: 'thunder', damageType: 'thunder', die: 6 })] };
  const f = fixture([{ class_id: 'cleric', level: 2 }, { class_id: 'paladin', level: 2 }], [F['destructive-wrath'], 'divine-smite'], { combat_state_json: JSON.stringify({ ...readCombatState(null), presets: [preset] }) });
  const selection = { ...weapon, kind: 'damage' as const, presetId: preset.id, hit: true, options: { smite: { pool: 'regular' as const, level: 1 } }, cleric: { maximize: true }, manual: [5, 8, 6] };
  assert.throws(() => f.resolve({ ...selection, manual: [5, 8, 5] }));
  assert.equal(f.runtime.spellSlotsUsed[0], 0); assert.equal(used(f), 0);
  f.resolve(selection); assert.equal(f.combat.history[0].total, 19);
  assert.equal(f.runtime.spellSlotsUsed[0], 1); assert.equal(used(f), 1);
}
{
  const f = c(6, [F['path-to-grave'], F['guided-strike']]); const graveId = curse(f);
  f.resolve(weapon); const attackId = f.combat.history[0].id;
  f.resolve({ ability: 'grave-hit', graveId, self: true, attacker: 'Self', attackId, firstAlliedHit: true });
  assert.throws(() => f.resolve({ ability: 'guided-strike', sourceId: attackId, beforeOutcome: true }), 'claiming a hit closes the before-outcome window');
  f.resolve({ ability: 'cleric-time', minutes: 1 });
  f.character.combat_state_json = JSON.stringify({ ...f.combat, history: [] });
  const damage = { ...weapon, kind: 'damage' as const, hit: true, cleric: { graveId, attackId }, manual: [7] };
  assert.throws(() => f.resolve({ ...damage, weaponId: 'longsword' }), 'pending curse damage stays bound to the original attack source');
  f.resolve(damage); assert.equal(f.combat.history[0].total, 14); assert.equal(used(f), 1);
}
{
  const f = c(6, [F['path-to-grave'], F['guided-strike']], { name: 'A'.repeat(200) });
  const graveId = curse(f); f.resolve(weapon, () => 20); const attackId = f.combat.history[0].id;
  f.resolve({ ability: 'guided-strike', sourceId: attackId, beforeOutcome: true });
  assert.equal(f.combat.classState.cleric.domains.war[0].target.length, 200);
  f.resolve({ ability: 'grave-hit', graveId, self: true, attacker: f.character.name, attackId, firstAlliedHit: true });
  f.character.combat_state_json = JSON.stringify({ ...f.combat, history: [] });
  const damage = { ...weapon, kind: 'damage' as const, hit: true, cleric: { graveId, attackId }, manual: [7] };
  assert.throws(() => f.resolve(damage), 'natural 20 remains critical even after the history entry is pruned');
  f.resolve({ ...damage, options: { critical: true } });
  assert.equal(f.combat.history[0].total, 14);
}
console.log('Cleric domains: typed maximum damage, immutable +10, shared uses/reactions, next-hit curses, mixed resistance/critical riders, rollback and expiry passed');

