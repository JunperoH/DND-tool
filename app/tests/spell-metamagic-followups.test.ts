const advanceTestTurn=(actor:{resolve:(selection:{ability:'next-turn'|'start-own-turn'})=>unknown})=>{actor.resolve({ability:'next-turn'});actor.resolve({ability:'start-own-turn'});};
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';
import { SORCERY_POINTS } from '../shared/sorcerer-combat.js';
import { prepareCastMetamagic, knowsSeekingSpell, knowsCastMetamagic } from '../shared/spell-metamagic.js';
import { transmutableDamageTypes } from '../shared/spell-transmutation.js';
import { spellRollSessionSchema } from '../shared/spell-roll-state.js';
import { spellCastRecordSchema } from '../shared/spell-cast-state.js';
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
    _spells: ['scorching-ray', 'eldritch-blast', 'disintegrate', 'dragon-breath', 'illusory-dragon', 'contact-other-plane','tenser-transformation','hold-person','hypnotic-pattern','web','hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball','cure-wounds','mage-armor','haste','invisibility','counterspell','chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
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




const seeking = 'tcoe2020--sorcerer-metamagic-seeking-spell', transmuted = 'tcoe2020--sorcerer-metamagic-transmuted-spell';
const options = [seeking, transmuted, 'metamagic-empowered-spell'];
const features = ['font-of-magic', 'metamagic-1', 'metamagic-2', ...options];
const picks = options.map((option_id, i) => ({ choice_id: `choice--core--metamagic--${i < 2 ? 3 : 10}`, owner_type: 'class_feature',
  owner_id: i < 2 ? 'metamagic-1' : 'metamagic-2', class_id: 'sorcerer', option_type: 'class_feature', option_id, level: i < 2 ? 3 : 10 }));
const c = (extra = {}) => fixture([{ class_id: 'sorcerer', level: 20 }], features, { _rule_choices: picks, custom_ability_scores_json: '{"cha":20}', ...extra });
const session = (f: ReturnType<typeof c>) => f.combat.classState.spellRolls.at(-1)!;
const instance = (f: ReturnType<typeof c>, index = 0) => session(f).instances[index];
const used = (f: ReturnType<typeof c>) => f.runtime.featureResources[SORCERY_POINTS]?.used ?? 0;
const cast = (f: ReturnType<typeof c>, spellId = 'scorching-ray', level = 2, extra = {}) => f.resolve({ ability: 'cast-spell', spellId, ...(level ? { pool: 'regular' as const, slotLevel: level } : {}), ...extra });
const attack = (f: ReturnType<typeof c>, index = 0, rolls = [12], extra = {}) => f.resolve({ ability: 'spell-roll-attack', castId: session(f).cast.id, index, target: 'Enemy', rolls, ...extra });
const outcome = (f: ReturnType<typeof c>, result: 'hit' | 'miss' = 'miss', index = 0) => f.resolve({ ability: 'spell-roll-outcome', castId: session(f).cast.id, index, attackId: instance(f, index).attack!.id, outcome: result });
const seek = (f: ReturnType<typeof c>, roll = 15, dieIndex = 0, index = 0) => f.resolve({ ability: 'spell-seek', castId: session(f).cast.id, index, attackId: instance(f, index).attack!.id, dieIndex, roll });
const hurt = (f: ReturnType<typeof c>, index = 0, rolls = [[1, 2]], extra = {}) => f.resolve({ ability: 'spell-roll-damage', castId: session(f).cast.id, index, rolls, ...extra });
const conversion = { metamagic: 'transmuted', damageConversion: { from: 'fire', to: 'cold' } };

// Actual ownership, selection group and level are required for either new option.
assert.ok(knowsSeekingSpell(c().character)); assert.ok(knowsCastMetamagic(c().character, 'transmuted'));
for (const extra of [{ _rule_choices: [] }, { _classes: [{ class_id: 'sorcerer', level: 2 }] },
  { _rule_choices: picks.map(p => ({ ...p, owner_id: 'wrong-owner' })) },
  { _rule_choices: [...picks, { ...picks[0], option_id: 'metamagic-careful-spell' }] },
  { _features: features.map(feature_id => ({ feature_id, name: feature_id, is_custom: 1 })) }]) {
  const f = c(extra); assert.equal(knowsSeekingSpell(f.character), false); assert.equal(knowsCastMetamagic(f.character, 'transmuted'), false);
  assert.throws(() => cast(f, 'scorching-ray', 2, conversion), /eligible Metamagic/);
  cast(f); attack(f); outcome(f); assert.throws(() => seek(f), /eligible conscious/);
}
const later = c({ _features: [...features, 'metamagic-3'].map(feature_id => ({ feature_id, name: feature_id })),
  _rule_choices: [{ ...picks[0], level: 17, owner_id: 'metamagic-3', choice_id: 'choice--core--metamagic--17' }] });
assert.equal(knowsSeekingSpell(later.character), true);
const tooEarly = c({ _classes: [{ class_id: 'sorcerer', level: 16 }], _rule_choices: later.character.ruleChoices });
assert.equal(knowsSeekingSpell(tooEarly.character), false);

// One failed attack is replaced, with the old immutable roll retained and stale decisions rejected.
const rays = c(); cast(rays); attack(rays);
assert.throws(() => seek(rays), /missed attack/); outcome(rays);
const original = instance(rays).attack!, oldHistory = rays.combat.history.find(h => h.id === original.id)!;
assert.throws(() => seek(rays, 15, 1), /one original d20/);
seek(rays, 5); assert.equal(used(rays), 2); assert.deepEqual(instance(rays).attack!.dice, [5]);
assert.equal(instance(rays).attack!.total, original.bonus + 5, 'the lower replacement is mandatory');
assert.equal(session(rays).seeking!.attackId, original.id); assert.notEqual(instance(rays).attack!.id, original.id);
assert.deepEqual(rays.combat.history.find(h => h.id === original.id), oldHistory);
assert.equal(rays.combat.history[0].adjustmentOf, original.id);
assert.throws(() => hurt(rays), /hit before/);
assert.throws(() => rays.resolve({ ability: 'spell-roll-outcome', castId: session(rays).cast.id, index: 0, attackId: original.id, outcome: 'hit' }), /no longer pending/);
outcome(rays, 'hit'); hurt(rays);
attack(rays, 1, [1]); assert.throws(() => seek(rays, 20, 0, 1), /already used/); assert.equal(used(rays), 2);
assert.equal(rays.runtime.spellSlotsUsed[1], 1);

// With advantage/disadvantage the player picks exactly one die; mode and cast modifier are frozen.
for (const mode of ['advantage', 'disadvantage'] as const) {
  const f = c(); cast(f); attack(f, 0, [8, 12], { mode }); outcome(f);
  const bonus = instance(f).attack!.bonus;
  f.character.custom_ability_scores_json = '{"cha":8}';
  seek(f, 2, 1); assert.deepEqual(instance(f).attack!.dice, [8, 2]);
  assert.equal(instance(f).attack!.mode, mode); assert.equal(instance(f).attack!.bonus, bonus);
  assert.equal(instance(f).attack!.total, bonus + (mode === 'advantage' ? 8 : 2));
}
for (const raw of [1, 20]) {
  const f = c(); cast(f); attack(f); outcome(f); seek(f, raw);
  assert.equal(instance(f).outcome, raw === 20 ? 'critical' : 'miss');
  if (raw === 20) { hurt(f, 0, [[1,2,3,4]]); assert.equal(instance(f).damage!.total, 10); }
}
const automatic = c(); cast(automatic); attack(automatic); outcome(automatic);
automatic.resolve({ ability: 'spell-seek', castId: session(automatic).cast.id, index: 0, attackId: instance(automatic).attack!.id, dieIndex: 0 }, sides => { assert.equal(sides, 20); return 19; });
assert.equal(instance(automatic).attack!.manual, false); assert.deepEqual(instance(automatic).attack!.dice, [19]);
const poor = c(); cast(poor); attack(poor); outcome(poor); poor.runtime.featureResources[SORCERY_POINTS].used = 19;
assert.throws(() => seek(poor), /No feature resource/); assert.equal(session(poor).seeking, null);
const unconscious = c(); cast(unconscious); attack(unconscious); outcome(unconscious); unconscious.setHp(0);
assert.throws(() => seek(unconscious), /eligible conscious/);

// Transmuted is decided during casting, costs one point, and fixes only the chosen elemental type.
const area = c(); cast(area, 'fireball', 3, conversion);
assert.deepEqual(session(area).cast.damageConversion, { from: 'fire', to: 'cold' });
assert.equal(session(area).profile.parts[0].type, 'cold'); assert.equal(used(area), 1); assert.equal(area.runtime.spellSlotsUsed[2], 1);
hurt(area, 0, [Array(8).fill(2)]); assert.equal(instance(area).damage!.parts[0].type, 'cold');
assert.equal(instance(area).damage!.total, 16); assert.equal(rules.spell('fireball')!.damage_json?.includes('fire'), true);
const orb = c(); cast(orb, 'chromatic-orb', 1, conversion); assert.deepEqual(session(orb).profile.damageChoices, []);
attack(orb); outcome(orb, 'hit'); assert.throws(() => hurt(orb, 0, [[1,2,3]], { damageType: 'thunder' }), /fixed damage type/);
hurt(orb, 0, [[1,2,3]]); assert.equal(instance(orb).damage!.parts[0].type, 'cold');
for (const extra of [{ metamagic: 'transmuted' }, { damageConversion: conversion.damageConversion },
  { metamagic: 'transmuted', damageConversion: { from: 'cold', to: 'fire' } }]) {
  const f = c(); assert.throws(() => cast(f, 'fireball', 3, extra)); assert.equal(used(f), 0); assert.deepEqual(f.runtime.spellSlotsUsed, [0,0,0]);
}
assert.equal(prepareCastMetamagic(c().character, rules.spell('fireball')!, 'transmuted', { damageConversion: { to: 'cold' } }).error, null);
for (const [spellId, type] of [['eldritch-blast', 'force'], ['inflict-wounds', 'necrotic'], ['cure-wounds', 'radiant']] as const) {
  assert.deepEqual(transmutableDamageTypes(rules.spell(spellId)!), []);
  assert.equal(prepareCastMetamagic(c().character, rules.spell(spellId)!, 'transmuted', { damageConversion: { to: 'cold' } }).error, 'transmutationType', type);
}
assert.equal(prepareCastMetamagic(c().character, rules.spell('fireball')!, 'transmuted', {
  damageConversion: { from: 'fire', to: 'cold' }, targets: { targets: [{ name: 'Enemy', metamagic: true }], eligibleTargets: true },
}).error, 'selection', 'cast preview rejects invalid target markers before payment');
assert.equal(prepareCastMetamagic(c().character, rules.spell('fireball')!, 'transmuted', { damageConversion: { from: 'fire', to: 'fire' } }).error, 'transmutationChoice');
assert.deepEqual(transmutableDamageTypes({ damage_json: 'not json' }), []);
assert.deepEqual(transmutableDamageTypes({ damage_json: '{"damage_type":{"index":"poison"}}' }), ['poison']);
for (const [spellId, types] of [['ice-knife', ['cold']], ['meteor-swarm', ['fire']], ['dragon-breath', ['acid','cold','fire','lightning','poison']], ['illusory-dragon', ['acid','cold','fire','lightning','poison']]] as const) {
  const original = rules.spell(spellId)!; assert.ok(original, spellId); assert.deepEqual(transmutableDamageTypes(original), types);
}

// Converted damage flows into target reductions, while unrelated damage parts retain their types.
const mixed = c({ _spells: [{ spell_id: 'meteor-swarm', spellcasting_source: 'sorcerer' }] });
mixed.runtime.spellSlotsTotal = [4,3,3,3,3,3,3,3,1]; mixed.runtime.spellSlotsUsed = Array(9).fill(0);
cast(mixed, 'meteor-swarm', 9, { ...conversion, targets: { targets: [{ name: 'Enemy', metamagic: false }], eligibleTargets: true } });
const mixedCast = mixed.combat.classState.spellSaves[0].cast.id;
mixed.resolve({ ability: 'spell-target-save', castId: mixedCast, index: 0, number: 1, saveAbility: 'dex', result: 'passed', resolvedWithRequiredMode: true });
const saveId = mixed.combat.classState.spellSaves[0].targets[0].saves[0].id;
assert.throws(() => mixed.resolve({ ability: 'spell-save-damage', castId: mixedCast, index: 0, saveId, mode: 'base', damageUsesThisSave: true, groups: [{ type: 'fire', amount: 40 }] }), /transmuted damage type/);
mixed.resolve({ ability: 'spell-save-damage', castId: mixedCast, index: 0, saveId, mode: 'base', damageUsesThisSave: true, groups: [{ type: 'cold', amount: 40, resistant: true }, { type: 'bludgeoning', amount: 40 }] });
assert.equal(mixed.combat.classState.spellSaves[0].targets[0].saves[0].damage!.total, 30);
assert.deepEqual(session(mixed).profile.parts.map(part => part.type), ['cold', 'bludgeoning'], 'the audited Meteor Swarm profile preserves mixed damage types');

// Transmuted + Seeking + Empowered share one actual cast; Hex is a separate spell's necrotic damage.
const combo = c({ _classes: [{ class_id: 'sorcerer', level: 17 }, { class_id: 'warlock', level: 3 }] }); cast(combo, 'hex', 1, { castingClass: 'warlock', targetMark: { target: 'Enemy', eligibleCreature: true, hexAbility: 'wis' } }); combo.resolve({ ability: 'next-turn' }); combo.resolve({ ability: 'start-own-turn' });
cast(combo, 'scorching-ray', 2, { ...conversion, castingClass: 'sorcerer' }); attack(combo); outcome(combo); seek(combo, 15); outcome(combo, 'hit'); hurt(combo, 0, [[1,2],[3]], { hex: true });
const damage = instance(combo).damage!;
combo.resolve({ ability: 'spell-empower', castId: session(combo).cast.id, index: 0, damageId: damage.id, expectedDamageRevision: damage.revision, dice: [{ part: 0, die: 0 }], rolls: [6] });
assert.deepEqual(instance(combo).damage!.parts.map(p => [p.type, p.total]), [['cold', 8], ['necrotic', 3]]);
assert.equal(used(combo), 4); assert.equal(combo.runtime.spellSlotsUsed[1], 1);
const frozen = session(combo); for (let i = 0; i < 70; i++) {advanceTestTurn(combo);cast(combo, 'mage-hand', 0, { castingClass: 'sorcerer' });}
assert.deepEqual(session(combo), frozen, 'full records survive history and receipt pruning');
const legacyCast = spellCastRecordSchema.parse({ ...frozen.cast, damageConversion: undefined }); assert.equal(legacyCast.damageConversion, null);
const legacySession = spellRollSessionSchema.parse({ ...frozen, seeking: undefined }); assert.equal(legacySession.seeking, null);
console.log('Seeking/Transmuted: ownership, atomic costs, one die/one cast, mandatory replacement, frozen attack identity, type eligibility, mixed reductions, combined Metamagic and legacy persistence passed');
