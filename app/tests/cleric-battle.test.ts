import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { DOMAIN_FEATURES } from '../shared/cleric-domain-effects.js';
import { CLERIC_BATTLE_FEATURES as F } from '../shared/cleric-battle.js';
import { reconcileFeatureResources } from '../shared/character-resources.js';
import { newPreset } from '../shared/combat-rolls.js';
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

const c = (level: number, features: string[], extra = {}) => fixture([{ class_id: 'cleric', level }], features, extra);
const spent = (f: ReturnType<typeof fixture>, key: string) => f.runtime.featureResources[`rule:cleric:${key}`].used;
const war = (extra = {}): ClassCombatSelection => ({ ability: 'war-priest', afterAttack: true, bonusAvailable: true, weaponId: 'rapier', kind: 'attack', options: {}, ...extra });
const storm = (extra = {}): ClassCombatSelection => ({ ability: 'wrath-of-the-storm', target: 'Orc', visibleAttackerHitWithin5: true, reactionAvailable: true, damageType: 'lightning', damage: 15, ...extra });
const sentinel = (extra = {}): ClassCombatSelection => ({ ability: 'sentinel-death-door', self: true, criticalHit: true, reactionAvailable: true, normalDamage: 13, ...extra });
const soul = (extra = {}): ClassCombatSelection => ({ ability: 'keeper-of-souls', enemy: 'Orc', enemyDiedVisibleWithin60: true, hitDice: 12, self: true, ...extra });
const turn = (f: ReturnType<typeof fixture>) => { f.resolve({ ability: 'next-turn' }); f.resolve({ ability: 'start-own-turn' }); };
const priestDamage = (f: ReturnType<typeof fixture>, extra = {}): ClassCombatSelection => ({ ability: 'sequence-strike', source: 'priest', sequenceId: f.combat.classState.attacks.priest!.id, index: 0,
  weaponId: 'rapier', kind: 'damage', options: {}, hit: true, ...extra });

// Resource limits use WIS and their own minimum class levels, independently of CHA.
for (const wis of [-2, 0, 3, 5]) {
  const resources = reconcileFeatureResources([{ class_id: 'cleric', level: 6 }, { class_id: 'bard', level: 1 }], [...Object.values(F), 'bardic-inspiration-d6'], { cha: 4, wis }, {});
  for (const key of ['war-priest', 'wrath-of-the-storm', 'sentinel-death-door']) {
    assert.equal(resources[`rule:cleric:${key}`].max, Math.max(1, wis)); assert.equal(resources[`rule:cleric:${key}`].reset, 'long');
  }
  assert.equal(resources['rule:bard:bardic-inspiration'].max, 4);
  assert.equal(resources['rule:cleric:keeper-of-souls'], undefined);
}
assert.equal(reconcileFeatureResources([{ class_id: 'cleric', level: 5 }], Object.values(F), { cha: 5, wis: 5 }, {})['rule:cleric:sentinel-death-door'], undefined);
for (const [key, feature] of Object.entries(F)) {
  const selection = key === 'war-priest' ? war() : key === 'wrath-of-the-storm' ? storm() : key === 'sentinel-death-door' ? sentinel() : soul();
  const minimum = key === 'keeper-of-souls' ? 17 : key === 'sentinel-death-door' ? 6 : 1;
  const low = minimum === 1 ? fixture([{ class_id: 'fighter', level: 20 }], [feature]) : fixture([{ class_id: 'cleric', level: minimum - 1 }, { class_id: 'fighter', level: 21 - minimum }], [feature]);
  assert.throws(() => low.resolve(selection), /class ability|unavailable/);
  const missing = c(20, []); assert.throws(() => missing.resolve(selection), /class ability|unavailable/);
  const custom = c(20, [], { _features: [{ feature_id: feature, name: 'Custom', is_custom: 1 }] }); assert.throws(() => custom.resolve(selection), /class ability|unavailable/);
}

const priest = c(8, [F['war-priest'], 'war--divine-strike--lvl8']);
assert.throws(() => priest.resolve(war({ afterAttack: false }))); assert.equal(spent(priest, 'war-priest'), 0);
assert.throws(() => priest.resolve(war({ weaponId: 'missing' }))); assert.equal(priest.combat.classState.attacks.priest, null);
priest.resolve({ ability: 'start-attack-action', source: 'normal', actionAvailable: true });
priest.resolve(war(), () => 20);
assert.equal(spent(priest, 'war-priest'), 1); assert.equal(priest.combat.classState.attacks.bonusUsed, true);
assert.equal(priest.combat.classState.attacks.priest!.strike.natural, 20);
assert.throws(() => priest.resolve(priestDamage(priest)), /critical/);
assert.throws(() => priest.resolve(priestDamage(priest, { weaponId: 'longbow', options: { critical: true } })), /original weapon/);
priest.resolve(priestDamage(priest, { options: { critical: true, divineStrike: { featureId: 'war--divine-strike--lvl8', damageType: 'weapon' } }, divineStrikeCreature: true, manual: [12, 8] }));
assert.equal(spent(priest, 'war-priest'), 1); assert.equal(priest.combat.history[0].total, 20);
assert.equal(priest.combat.classState.usedThisTurn.includes('divine-strike'), true);
assert.throws(() => priest.resolve(priestDamage(priest)), /already resolved/);
assert.throws(() => priest.resolve(war()), /bonus action/);
turn(priest); assert.equal(priest.combat.classState.attacks.priest, null);
priest.resolve(war({ kind: 'damage', hit: true, manual: [9] })); assert.equal(spent(priest, 'war-priest'), 2);
turn(priest); assert.throws(() => priest.resolve(war()), /resource|remaining|exhausted/i);
const missed = c(1, [F['war-priest']]); missed.resolve(war(), () => 1);
assert.throws(() => missed.resolve(priestDamage(missed)), /natural 1/);
missed.resolve({ ...priestDamage(missed), kind: 'miss' } as ClassCombatSelection); assert.equal(spent(missed, 'war-priest'), 1);
const martial = fixture([{ class_id: 'cleric', level: 1 }, { class_id: 'monk', level: 2 }], [F['war-priest'], 'ki', 'patient-defense']);
martial.resolve(war()); assert.throws(() => martial.resolve({ ability: 'patient-defense' }), /bonus action/); assert.equal(martial.runtime.featureResources['rule:monk:ki'].used, 0);
const failedSmite = fixture([{ class_id: 'cleric', level: 1 }, { class_id: 'paladin', level: 2 }], [F['war-priest'], 'divine-smite']);
assert.throws(() => failedSmite.resolve(war({ kind: 'damage', hit: true, options: { smite: { pool: 'regular', level: 9 } } })), /slot/i);
assert.equal(spent(failedSmite, 'war-priest'), 0); assert.equal(failedSmite.combat.classState.attacks.priest, null);
const preset = { ...newPreset(), name: 'War bow', sourceType: 'weapon' as const, sourceId: 'longbow', parts: [] };
const ranged = c(1, [F['war-priest']], { combat_state_json: JSON.stringify({ ...readCombatState(null), presets: [preset] }) });
ranged.resolve(war({ weaponId: 'longbow', presetId: preset.id }));
ranged.resolve(priestDamage(ranged, { weaponId: 'longbow', presetId: preset.id })); assert.equal(spent(ranged, 'war-priest'), 1);

const wrath = c(1, [F['wrath-of-the-storm'], F['sentinel-death-door']]);
assert.throws(() => wrath.resolve(storm({ visibleAttackerHitWithin5: false }))); assert.equal(spent(wrath, 'wrath-of-the-storm'), 0);
assert.throws(() => wrath.resolve(storm({ damage: 17 })));
wrath.resolve(storm({ save: 'passed', resistant: true, vulnerable: true }));
assert.equal(wrath.combat.classState.cleric.battle.storms[0].damage, 6, 'halve for save, halve resistance, then double vulnerability');
assert.equal(wrath.runtime.currentHp, 100, 'Wrath damages the attacker, not its user');
assert.equal(wrath.combat.classState.cleric.battle.storms[0].dc, 16);
assert.equal(wrath.combat.classState.reactionUsed, true);
wrath.resolve({ ability: 'next-turn' }); assert.throws(() => wrath.resolve(storm()), /reaction/);
wrath.resolve({ ability: 'start-own-turn' }); wrath.resolve(storm({ damage: 9 }));
const pending = wrath.combat.classState.cleric.battle.storms[0].id;
assert.throws(() => wrath.resolve({ ability: 'cleric-battle-receipt', kind: 'storm', id: pending, mode: 'applied' }), /save/);
wrath.setHp(0); wrath.resolve({ ability: 'storm-save', id: pending, save: 'failed' });
assert.equal(wrath.combat.classState.cleric.battle.storms[0].damage, 9); assert.equal(spent(wrath, 'wrath-of-the-storm'), 2);
assert.throws(() => wrath.resolve({ ability: 'storm-save', id: pending, save: 'passed' }), /pending/);
wrath.resolve({ ability: 'cleric-battle-receipt', kind: 'storm', id: pending, mode: 'applied' });
wrath.resolve({ ability: 'cleric-battle-receipt', kind: 'storm', id: pending, mode: 'dismiss' });
assert.equal(wrath.combat.classState.cleric.battle.storms.length, 1);
const maximum = c(2, [F['wrath-of-the-storm'], DOMAIN_FEATURES['destructive-wrath']]);
assert.throws(() => maximum.resolve(storm({ maximize: true, damage: 15 })), /maximized/);
assert.equal(spent(maximum, 'wrath-of-the-storm'), 0); assert.equal(maximum.runtime.featureResources['rule:channel-divinity'].used, 0);
maximum.resolve(storm({ maximize: true, damage: undefined, save: 'passed', immune: true }), () => { throw Error('No die should be rolled'); });
assert.equal(maximum.combat.history[0].total, 16); assert.equal(maximum.combat.history[0].critical, false);
assert.equal(maximum.combat.classState.cleric.battle.storms[0].damage, 0); assert.equal(maximum.runtime.featureResources['rule:channel-divinity'].used, 1);
const charmedState = readCombatState(null); charmedState.selfEffects.push({ id: 'charm', name: 'Charm', nameEn: 'Charm', kind: 'spell', fromSpell: true, conditions: ['charmed'], expiry: null });
const charmed = c(1, [F['wrath-of-the-storm']], { combat_state_json: JSON.stringify(charmedState) });
assert.throws(() => charmed.resolve(storm()), /charming/); charmed.resolve(storm({ targetNotCharmer: true }));

const guard = c(6, [F['sentinel-death-door'], F['wrath-of-the-storm']]); guard.runtime.tempHp = 5;
assert.throws(() => guard.resolve(sentinel({ normalDamage: undefined })), /normal-hit damage/);
assert.throws(() => guard.resolve(sentinel({ self: false, target: 'Ally', visibleWithin30: false })), /30 ft/);
guard.resolve(sentinel({ damageType: 'piercing', resistant: true }));
assert.equal(guard.runtime.tempHp, 0); assert.equal(guard.runtime.currentHp, 99);
assert.equal(guard.combat.classState.cleric.battle.sentinels[0].normalDamage, 13);
assert.equal(guard.combat.classState.cleric.battle.sentinels[0].hpLost, 1); assert.equal(spent(guard, 'sentinel-death-door'), 1);
assert.throws(() => guard.resolve(storm()), /reaction/); assert.equal(spent(guard, 'wrath-of-the-storm'), 0);
turn(guard); guard.resolve(sentinel({ self: false, target: 'Ally', visibleWithin30: true, normalDamage: undefined }));
assert.equal(guard.runtime.currentHp, 99); assert.equal(guard.combat.classState.cleric.battle.sentinels[0].self, false);
const allyReceipt = guard.combat.classState.cleric.battle.sentinels[0].id;
guard.setHp(0); guard.resolve({ ability: 'cleric-battle-receipt', kind: 'sentinel', id: allyReceipt, mode: 'applied' });
const zero = c(6, [F['sentinel-death-door']]); zero.resolve(sentinel({ normalDamage: 0 })); assert.equal(zero.runtime.currentHp, 100); assert.equal(spent(zero, 'sentinel-death-door'), 1);
const purity = fixture([{ class_id: 'cleric', level: 6 }, { class_id: 'monk', level: 10 }], [F['sentinel-death-door'], 'purity-of-body']);
purity.resolve(sentinel({ damageType: 'poison' })); assert.equal(purity.runtime.currentHp, 100, 'existing poison immunity applies');
const rage = fixture([{ class_id: 'cleric', level: 6 }, { class_id: 'barbarian', level: 11 }], [F['sentinel-death-door'], 'rage', 'relentless-rage']);
rage.resolve({ ability: 'rage' }); rage.setHp(5); rage.resolve(sentinel({ normalDamage: 14, damageType: 'slashing', relentless: true, relentlessRoll: 20 }));
assert.equal(rage.runtime.currentHp, 1); assert.equal(rage.combat.classState.effects.relentlessUses, 1); assert.ok(rage.combat.classState.effects.rage);

const keeper = c(17, [F['keeper-of-souls']]); keeper.setHp(95);
assert.throws(() => keeper.resolve(soul({ enemyDiedVisibleWithin60: false }))); assert.throws(() => keeper.resolve(soul({ hitDice: 0 })));
keeper.resolve(soul()); assert.equal(keeper.runtime.currentHp, 100); assert.equal(keeper.combat.classState.cleric.battle.souls[0].healing, 5);
assert.equal(keeper.combat.classState.reactionUsed, false); assert.equal(keeper.combat.history.length, 0, 'no fictitious healing roll');
assert.throws(() => keeper.resolve(soul()), /next turn/);
keeper.resolve({ ability: 'next-turn' }); assert.throws(() => keeper.resolve(soul()), /next turn/);
keeper.resolve({ ability: 'next-turn' }); assert.throws(() => keeper.resolve(soul()), /next turn/);
keeper.resolve({ ability: 'start-own-turn', sameRound: true });
assert.throws(() => keeper.resolve(soul({ self: false, target: 'Ally', recipientWithin60: false })), /60 ft/);
keeper.resolve(soul({ self: false, target: 'Ally', recipientWithin60: true, hitDice: 18 }));
assert.equal(keeper.runtime.currentHp, 100); assert.equal(keeper.combat.classState.cleric.battle.souls[0].healing, 18);
assert.throws(() => keeper.resolve({ ability: 'start-own-turn' }), /already active/); assert.equal(keeper.combat.classState.cleric.battle.keeperUsed, true);
const incapacitatedState = readCombatState(null); incapacitatedState.selfEffects.push({ id: 'stun', name: 'Stunned', nameEn: 'Stunned', kind: 'other', fromSpell: false, conditions: ['stunned'], expiry: null });
const incapable = c(17, Object.values(F), { combat_state_json: JSON.stringify(incapacitatedState) });
for (const action of [war(), storm(), sentinel(), soul()]) assert.throws(() => incapable.resolve(action), /incapacitated|unavailable/i);
db.close(); ruleDb.close();
console.log('Cleric battle: WIS resources/minimum levels, tracked bonus strikes/criticals, shared reaction, pending saves, typed damage/maximum, normal-hit HP/Relentless, Keeper timing and rollback passed');
