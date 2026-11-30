import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatAbilityFor, classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState, type DicePreset } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { DOMAIN_FEATURES as F } from '../shared/cleric-domain-effects.js';
import { makePart, newPreset } from '../shared/combat-rolls.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';
import { DIVINE_STRIKE, divineStrikeDomains } from '../shared/cleric-weapons.js';
import { planWeaponRoll } from '../shared/weapon-combat.js';
import { buildCombatActions } from '../src/lib/combat-presets.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(process.env.DND5E_DB_PATH ?? new URL('../../data/generated/dnd5e.db', import.meta.url)));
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
    _spells: ['hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball'].map((spell_id) => ({ spell_id })),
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

type Fixture = ReturnType<typeof fixture>;
const c = (level: number, features: string[], extra = {}) => fixture([{ class_id: 'cleric', level }], features, extra);
type StrikeType = NonNullable<NonNullable<DicePreset['weaponOptions']>['divineStrike']>['damageType'];
const damage = (featureId: string, damageType: StrikeType = 'radiant', extra = {}): ClassCombatSelection => ({
  ability: 'weapon-roll', weaponId: 'rapier', kind: 'damage', hit: true, divineStrikeCreature: true,
  options: { divineStrike: { featureId, damageType } }, ...extra,
});
const row = (f: Fixture) => f.combat.history[0].rows.find((entry) => entry.nameEn?.startsWith('Divine Strike'))!;
const used = (f: Fixture) => f.combat.classState.usedThisTurn.includes(DIVINE_STRIKE);
assert.deepEqual(divineStrikeDomains.map((domain) => domain.featureId).sort(), queryAll(ruleDb, "SELECT id FROM class_features WHERE id LIKE '%divine-strike%'").map((entry) => String(entry.id)).sort(), 'every installed Divine Strike is covered');
for (const domain of divineStrikeDomains) {
  const source = String(queryOne(ruleDb, 'SELECT description_en FROM class_features WHERE id=?', [domain.featureId])!.description_en);
  const expectedTypes = source.includes('same type dealt by the weapon') ? ['weapon'] : ['radiant', 'cold', 'fire', 'lightning', 'thunder', 'poison', 'psychic', 'necrotic'].filter((type) => new RegExp(`\\b${type}\\b`).test(source));
  assert.deepEqual([...domain.types].sort(), expectedTypes.sort(), 'damage types agree with the installed English rules');
  for (const level of [8, 13, 14, 20]) for (const type of domain.types) {
    const f = c(level, [domain.featureId]);
    assert.equal(classCombatAbilityFor(f.character, domain.featureId), DIVINE_STRIKE);
    assert.equal(buildCombatActions(f.character).find((action) => action.sourceId === domain.featureId)!.category, 'other');
    const selection = damage(domain.featureId, type);
    f.resolve({ ...selection, kind: 'attack' } as ClassCombatSelection);
    assert.equal(used(f), false, 'attack rolls do not consume Divine Strike');
    f.resolve(selection);
    assert.equal(row(f).damageType, type === 'weapon' ? 'piercing' : type);
    assert.equal(row(f).dice.length, level >= 14 ? 2 : 1);
    assert.equal(used(f), true);
    assert.throws(() => f.resolve(selection), /already used/);
    f.resolve({ ability: 'weapon-roll', weaponId: 'rapier', kind: 'damage', options: {} });
    f.resolve({ ability: 'next-turn' });
    assert.throws(() => f.resolve(selection), /own turn/);
    f.resolve({ ability: 'next-turn' });
    assert.throws(() => f.resolve(selection), /own turn/);
    f.resolve({ ability: 'start-own-turn', sameRound: true });
    f.resolve(selection); assert.equal(used(f), true, 'an extra own turn refreshes the use');
  }
  const low = fixture([{ class_id: 'cleric', level: 7 }, { class_id: 'fighter', level: 13 }], [domain.featureId]);
  assert.equal(classCombatAbilityFor(low.character, domain.featureId), undefined);
  assert.throws(() => low.resolve(damage(domain.featureId, domain.types[0])), /cleric level 8/);
}
assert.equal(queryOne(ruleDb, 'SELECT name_zh FROM class_features WHERE id=?', ['twilight--divine-strike--lvl8'])!.name_zh, '神圣打击（暮光）');
const twilightText = String(queryOne(ruleDb, 'SELECT description_zh FROM class_features WHERE id=?', ['twilight--divine-strike--lvl8'])!.description_zh);
assert.ok(twilightText.includes('光耀')); assert.ok(!twilightText.includes('心灵'));
assert.ok(String(queryOne(ruleDb, 'SELECT description_zh FROM class_features WHERE id=?', [DIVINE_STRIKE])!.description_zh).includes('一次'));
function translation(data: unknown, id: string): Record<string, unknown> | undefined {
  if (data && typeof data === 'object') {
    if ('id' in data && data.id === id) return data as Record<string, unknown>;
    for (const value of Object.values(data)) { const found = translation(value, id); if (found) return found; }
  }
}
const expansionSeed = JSON.parse(readFileSync(new URL('../../data/seeds/expansion_translations.json', import.meta.url), 'utf8'));
assert.equal(translation(expansionSeed, 'twilight--divine-strike--lvl8')!.description_zh, twilightText);
assert.equal(translation(expansionSeed, 'twilight--divine-strike--lvl8')!.name_zh, '神圣打击（暮光）');

const nature = c(8, ['nature--divine-strike--lvl8']);
assert.throws(() => nature.resolve(damage('nature--divine-strike--lvl8', 'radiant')), /domain damage type/);
assert.throws(() => nature.resolve(damage(DIVINE_STRIKE)), /its feature/);
assert.throws(() => c(8, []).resolve(damage(DIVINE_STRIKE)), /its feature/);
const invalid = c(8, [DIVINE_STRIKE]);
assert.throws(() => invalid.resolve(damage(DIVINE_STRIKE, 'radiant', { hit: false })), /hit a creature/);
assert.throws(() => invalid.resolve(damage(DIVINE_STRIKE, 'radiant', { divineStrikeCreature: false })), /hit a creature/);
assert.throws(() => invalid.resolve(damage(DIVINE_STRIKE, 'radiant', { weaponId: 'not-owned' })), /weapon/i);
assert.throws(() => invalid.resolve(damage(DIVINE_STRIKE, 'radiant', { manual: [8, 9] })), /range/);
assert.equal(used(invalid), false);
const custom = c(8, [], { _features: [{ feature_id: DIVINE_STRIKE, name: 'Custom', is_custom: 1 }] });
assert.throws(() => custom.resolve(damage(DIVINE_STRIKE)), /its feature/);

// Preview does not spend; saved combinations recalculate dice by cleric level.
const multiclass = fixture([{ class_id: 'cleric', level: 8 }, { class_id: 'fighter', level: 12 }], [DIVINE_STRIKE]);
const preview = planWeaponRoll(multiclass.character, multiclass.combat, rules.equipment('rapier')!, damage(DIVINE_STRIKE) as Extract<ClassCombatSelection, { ability: 'weapon-roll' }>);
assert.equal(preview.parts.at(-1)!.count, 1); assert.equal(used(multiclass), false);
const preset = { ...newPreset(), name: 'Divine combination', sourceType: 'weapon' as const, sourceId: 'rapier',
  weaponOptions: { mode: 'normal' as const, critical: false, sneak: false, allyNearby: false, psychic: false, stunning: false, divineStrike: { featureId: DIVINE_STRIKE, damageType: 'radiant' as const } }, parts: [makePart({ damageType: 'fire', die: 4 })] };
const saved = c(14, [DIVINE_STRIKE], { combat_state_json: JSON.stringify({ ...readCombatState(null), presets: [preset] }) });
saved.resolve(damage(DIVINE_STRIKE, 'radiant', { presetId: preset.id, manual: [8, 16, 4] }));
assert.equal(saved.combat.history[0].total, 28); assert.equal(row(saved).total, 16);

// 2014 weapon attacks include ranged weapons and unarmed strikes.
const ranged = c(8, ['war--divine-strike--lvl8']);
ranged.resolve(damage('war--divine-strike--lvl8', 'weapon', { weaponId: 'longbow' }));
assert.equal(row(ranged).damageType, 'piercing');
const unarmed = c(8, [DIVINE_STRIKE]);
unarmed.resolve(damage(DIVINE_STRIKE, 'radiant', { weaponId: 'unarmed-strike' }));
assert.equal(unarmed.combat.history[0].rows[0].damageType, 'bludgeoning'); assert.equal(row(unarmed).total, 2);

const crit = fixture([{ class_id: 'cleric', level: 14 }, { class_id: 'rogue', level: 1 }, { class_id: 'paladin', level: 2 }], [DIVINE_STRIKE, 'sneak-attack', 'divine-smite']);
crit.resolve(damage(DIVINE_STRIKE, 'radiant', { options: { critical: true, divineStrike: { featureId: DIVINE_STRIKE, damageType: 'radiant' }, sneak: true, allyNearby: true, smite: { pool: 'regular', level: 1 } } }));
assert.equal(row(crit).dice.length, 4); assert.equal(crit.runtime.spellSlotsUsed[0], 1);
assert.equal(crit.combat.history[0].rows[0].bonus, 4, 'ability modifier is not doubled');
assert.equal(crit.combat.classState.usedThisTurn.includes('sneak-attack'), true);

const tempest = c(14, ['tempest--divine-strike--lvl8', F['destructive-wrath']]);
tempest.resolve(damage('tempest--divine-strike--lvl8', 'thunder', { cleric: { maximize: true }, options: { critical: true, divineStrike: { featureId: 'tempest--divine-strike--lvl8', damageType: 'thunder' } } }));
assert.equal(row(tempest).total, 32); assert.equal(row(tempest).maximized, true);
assert.deepEqual(tempest.combat.history[0].rows[0].dice, [2, 2]);
assert.equal(tempest.runtime.featureResources['rule:channel-divinity'].used, 1);
const rollback = c(8, ['tempest--divine-strike--lvl8', F['destructive-wrath']]);
assert.throws(() => rollback.resolve(damage('tempest--divine-strike--lvl8', 'thunder', { cleric: { maximize: true }, manual: [8, 7] })), /maximized/);
assert.equal(used(rollback), false); assert.equal(rollback.runtime.featureResources['rule:channel-divinity'].used, 0);

const grave = c(8, [DIVINE_STRIKE, F['path-to-grave']]);
grave.resolve({ ability: 'path-to-grave', target: 'Ogre', visibleWithin30: true });
const graveId = grave.combat.classState.cleric.domains.graves[0].id;
grave.resolve(damage(DIVINE_STRIKE, 'radiant', { manual: [11, 7], cleric: { graveId, firstHit: true, modifiers: [{ type: 'piercing', resistant: true }] } }));
assert.equal(grave.combat.history[0].total, 24); assert.equal(used(grave), true);

// An additional Attack action shares the same use; natural 1/20 keep their rules.
const sequence = fixture([{ class_id: 'cleric', level: 8 }, { class_id: 'fighter', level: 5 }], [DIVINE_STRIKE, 'extra-attack-1', 'action-surge-1-use']);
const start = () => sequence.resolve({ ability: 'start-attack-action', source: 'normal', actionAvailable: true });
start();
const strike = (index: number, kind: 'attack' | 'damage', options = {}): ClassCombatSelection => ({ ...damage(DIVINE_STRIKE), ability: 'sequence-strike', sequenceId: sequence.combat.classState.attacks.action!.id, source: 'action', index, kind, ...options });
sequence.resolve(strike(0, 'attack'), () => 1);
assert.throws(() => sequence.resolve(strike(0, 'damage')), /natural 1/); assert.equal(used(sequence), false);
sequence.resolve({ ...strike(0, 'attack'), kind: 'miss' } as ClassCombatSelection);
sequence.resolve(strike(1, 'attack'), () => 20);
assert.throws(() => sequence.resolve(strike(1, 'damage')), /critical/);
sequence.resolve(strike(1, 'damage', { options: { critical: true, divineStrike: { featureId: DIVINE_STRIKE, damageType: 'radiant' } } }));
assert.equal(row(sequence).dice.length, 2);
sequence.resolve({ ability: 'action-surge' });
sequence.resolve({ ability: 'start-attack-action', source: 'surge', actionAvailable: true });
assert.throws(() => sequence.resolve(strike(0, 'damage')), /already used/);

// Multiclass bonus strikes and reaction returns cannot gain another use.
const monk = fixture([{ class_id: 'cleric', level: 8 }, { class_id: 'monk', level: 3 }], [DIVINE_STRIKE, 'martial-arts', 'ki', 'flurry-of-blows', 'deflect-missiles']);
monk.resolve({ ability: 'flurry-of-blows', afterAttack: true });
const flurry: ClassCombatSelection = { ...damage(DIVINE_STRIKE), ability: 'monk-strike', sequenceId: monk.combat.classState.monk.sequence!.id, index: 0, kind: 'damage', hit: true, divineStrikeCreature: true, options: { divineStrike: { featureId: DIVINE_STRIKE, damageType: 'radiant' } } };
monk.resolve(flurry); assert.equal(used(monk), true);
assert.throws(() => monk.resolve({ ...flurry, index: 1 }), /already used/);
monk.resolve({ ...flurry, index: 1, options: {} });
assert.equal(monk.runtime.featureResources['rule:monk:ki'].used, 1);
const missile = fixture([{ class_id: 'cleric', level: 8 }, { class_id: 'monk', level: 3 }], [DIVINE_STRIKE, 'ki', 'deflect-missiles']);
missile.resolve({ ability: 'next-turn' });
missile.resolve({ ability: 'receive-damage', amount: 2, mitigation: { kind: 'deflect-missiles', rangedWeaponHit: true, roll: 10, catchMissile: true } });
const returned: ClassCombatSelection = { ...damage(DIVINE_STRIKE), ability: 'return-missile', missileId: missile.combat.classState.monk.missile!.id, weaponId: 'dagger', kind: 'damage', hit: true, divineStrikeCreature: true, options: { divineStrike: { featureId: DIVINE_STRIKE, damageType: 'radiant' } } };
assert.throws(() => missile.resolve(returned), /own turn/);
assert.equal(missile.runtime.featureResources['rule:monk:ki'].used, 0, 'failed return does not spend ki');
assert.equal(missile.combat.classState.monk.missile!.weaponId, null, 'caught missile is still pending');
db.close(); ruleDb.close();
console.log(`Divine Strike: all ${divineStrikeDomains.length} domains, level boundaries, own-turn limit, source/type/creature gates, ranged/unarmed, critical combinations, typed maximization, Grave and attack sequences passed`);
