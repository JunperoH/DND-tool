import { dicePresetSchema } from '../shared/combat.js';
import { preserveSpellPresetEvidence } from '../shared/spell-preset-evidence.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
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
    _spells: ['scorching-ray', 'eldritch-blast', 'disintegrate', 'dragon-breath', 'illusory-dragon', 'contact-other-plane','tenser-transformation','hold-person','hypnotic-pattern','web','hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball','cure-wounds','mage-armor','haste','invisibility','counterspell','chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
    _inventory: ['rapier', 'greataxe', 'greatsword', 'dagger', 'longbow', 'longsword', 'shortsword', 'quarterstaff', 'shield'].map((equipment_id) => ({ equipment_id, quantity: 1 })),
    ...extra,
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: character.max_hp!, currentHp: character.current_hp!, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: character.level, hitDiceUsed: 0, spellSlotsTotal: [4, 3, 2], spellSlotsUsed: [0, 0, 0], pactSlotsTotal: 2, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return {
    edit(patch: Partial<typeof character>) { character = { ...character, ...patch }; },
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



const picks = ['metamagic-empowered-spell', 'metamagic-careful-spell'].map(option_id => ({
  choice_id: 'choice--core--metamagic--3', owner_type: 'class_feature', owner_id: 'metamagic-1', class_id: 'sorcerer', option_type: 'class_feature', option_id, level: 3,
}));
const features = ['font-of-magic', 'metamagic-1', 'metamagic-empowered-spell', 'metamagic-careful-spell'];
const c = (extra = {}) => fixture([{ class_id: 'sorcerer', level: 20 }], features, { _rule_choices: picks, custom_ability_scores_json: '{"cha":20}', ...extra });
const session = (f: ReturnType<typeof c>) => f.combat.classState.spellRolls.at(-1)!;
const instance = (f: ReturnType<typeof c>, index = 0) => session(f).instances[index];
const cast = (f: ReturnType<typeof c>, spellId: string, level = 0) => f.resolve({ ability: 'cast-spell', spellId, ...(level ? { pool: 'regular' as const, slotLevel: level } : {}) });
const attack = (f: ReturnType<typeof c>, index = 0, rolls = [12], extra = {}) => f.resolve({ ability: 'spell-roll-attack', castId: session(f).cast.id, index, target: 'Enemy', rolls, ...extra });
const hit = (f: ReturnType<typeof c>, index = 0) => f.resolve({ ability: 'spell-roll-outcome', castId: session(f).cast.id, index, attackId: instance(f, index).attack!.id, outcome: 'hit' });
const hurt = (f: ReturnType<typeof c>, index = 0, rolls = [[1, 2]], extra = {}) => f.resolve({ ability: 'spell-roll-damage', castId: session(f).cast.id, index, rolls, ...extra });
const empower = (f: ReturnType<typeof c>, index = 0, dice = [{ part: 0, die: 0 }], rolls = [6]) => f.resolve({ ability: 'spell-empower', castId: session(f).cast.id, index,
  damageId: instance(f, index).damage!.id, expectedDamageRevision: instance(f, index).damage!.revision, dice, rolls });


const group = (id: string, patch = {}) => ({ id, name: id, count: 1, die: 6, bonus: 1, ability: 'cha', damageType: 'cold', optional: true, enabled: true, critical: true, condition: 'After qualifying hit', ...patch });
const savePreset = (f: ReturnType<typeof c>, spellId: string, parts = [group('cold')]) => {
  const state = f.combat;
  state.presets = [dicePresetSchema.parse({ id: 'source-preset', name: 'Frozen combo', sourceType: 'spell', sourceId: spellId, category: 'action', attack: false, attackAbility: 'none', attackProficiency: false, attackBonus: 0, parts })];
  f.edit({ combat_state_json: JSON.stringify(state) });
};
const presetCast = (f: ReturnType<typeof c>, spellId: string, level = 0, extra = {}) => f.resolve({ ability: 'cast-spell', spellId, presetId: 'source-preset', ...(level ? { pool: 'regular' as const, slotLevel: level } : {}), ...extra });
const actor = c(); savePreset(actor, 'scorching-ray', [group('cold'), group('flat', { count: 0, ability: 'none', bonus: 3, optional: false, critical: false, condition: '' }), group('heal', { damageType: 'healing', ability: 'none', critical: true })]);
presetCast(actor, 'scorching-ray', 3);
assert.equal(session(actor).instances.length, 4);
assert.equal(session(actor).cast.preset!.parts[0].resolvedBonus, 6);
assert.equal(actor.runtime.spellSlotsUsed[2], 1);
const frozen = session(actor).cast.preset;
const changed = actor.combat; changed.presets = [];
actor.edit({ combat_state_json: JSON.stringify(changed), custom_ability_scores_json: '{"cha":8}' });
attack(actor, 0, [20]);
assert.throws(() => hurt(actor, 0, [[1, 2, 3, 4]], { presetParts: ['cold'] }), /Confirm/);
assert.throws(() => hurt(actor, 0, [[1, 2, 3, 4]], { presetParts: ['absent'], presetConditionsConfirmed: true }), /optional group/);
assert.throws(() => hurt(actor, 0, [[1, 2, 3, 4]], { presetParts: ['cold', 'cold'], presetConditionsConfirmed: true }), /optional group/);
assert.throws(() => hurt(actor, 0, [[1, 2, 3, 4]], { presetParts: ['flat'], presetConditionsConfirmed: true }), /optional group/);
assert.throws(() => hurt(actor, 0, [[1, 2, 3, 4]], { presetParts: ['cold'], presetConditionsConfirmed: true, presetRolls: [[3], []] }), /2 raw d6/);
hurt(actor, 0, [[1, 2, 3, 4]], { presetParts: ['cold', 'heal'], presetConditionsConfirmed: true, presetRolls: [[2, 3], [], [4]] });
assert.equal(instance(actor).damage!.total, 24, '10 spell + 11 frozen cold + 3 flat; healing is separate');
assert.equal(instance(actor).damage!.healing![0].total, 5);
assert.equal(instance(actor).damage!.healing![0].dice.length, 1, 'healing is never doubled by an attack critical');
assert.equal(actor.combat.history[0].purpose, 'healing');
assert.equal(actor.combat.history[1].rows[1].name, 'cold');
assert.deepEqual(session(actor).cast.preset, frozen);
assert.throws(() => empower(actor, 0, [{ part: 1, die: 0 }]), /belonging to this spell/);
empower(actor, 0, [{ part: 0, die: 0 }], [6]);
assert.equal(instance(actor).damage!.total, 29);
assert.equal(instance(actor).damage!.healing![0].total, 5);
actor.resolve({ ability: 'spell-preset-healing-applied', castId: session(actor).cast.id, index: 0, damageId: instance(actor).damage!.id, target: 'Ally', appliedOnTarget: true });
assert.equal(actor.combat.history[0].target, 'Ally');
assert.throws(() => actor.resolve({ ability: 'spell-preset-healing-applied', castId: session(actor).cast.id, index: 0, damageId: instance(actor).damage!.id, target: 'Ally', appliedOnTarget: true }), /already applied/);
attack(actor, 1); hit(actor, 1); hurt(actor, 1, [[2, 2]], { presetParts: [], presetRolls: [[]] });
assert.equal(instance(actor, 1).damage!.total, 7, 'optional selections do not leak across rays');
assert.equal(actor.runtime.spellSlotsUsed[2], 1);
assert.throws(() => presetCast(actor, 'scorching-ray', 3), /existing preset/);
const edited = actor.combat; edited.classState.spellRolls[0].cast.preset!.parts[0].resolvedBonus = 999;
edited.classState.spellRolls[0].instances[0].damage = null;
preserveSpellPresetEvidence(actor.combat, edited);
assert.deepEqual(edited.classState.spellRolls, actor.combat.classState.spellRolls);

// Save damage retains custom damage types and the chosen spell type does not transmute custom groups.
const orb = c(); savePreset(orb, 'chromatic-orb', [group('cold', { optional: false, condition: '' })]); presetCast(orb, 'chromatic-orb', 1); attack(orb); hit(orb); hurt(orb, 0, [[2, 2, 2]], { damageType: 'fire', presetRolls: [[3]] });
assert.deepEqual(instance(orb).damage!.parts.map(part => part.type), ['fire', 'cold']);
const aoe = c(); savePreset(aoe, 'fireball', [group('cold', { optional: false, condition: '' })]); presetCast(aoe, 'fireball', 3); hurt(aoe, 0, [[1,1,1,1,1,1,1,1]], { presetRolls: [[3]] });
assert.equal(instance(aoe).damage!.total, 17);
assert.equal(instance(aoe).damage!.parts[1].dice.length, 1);
const staged = c(); savePreset(staged, 'illusory-dragon', [group('cold', { optional: false, condition: '' })]);
staged.runtime.spellSlotsTotal[7] = 1; staged.runtime.spellSlotsUsed[7] = 0;
presetCast(staged, 'illusory-dragon', 8);
staged.resolve({ ability: 'spell-manual-damage', castId: session(staged).cast.id, index: 0, effect: 'Guard breath', damageTriggered: true, groups: [{ type: 'fire', amount: 15 }], presetRolls: [[2]] });
assert.equal(instance(staged).damage!.total, 23);
assert.equal(instance(staged).damage!.parts[1].name, 'cold');

// Wrong source, missing source, slot exhaustion and old casts cannot manufacture preset additions.
const wrong = c(); savePreset(wrong, 'fire-bolt'); assert.throws(() => presetCast(wrong, 'scorching-ray', 2), /existing preset/);
wrong.edit({ spells: wrong.character.spells.filter(spell => spell.spell_id !== 'fire-bolt') }); assert.throws(() => presetCast(wrong, 'fire-bolt'), /known spell/);
const empty = c(); savePreset(empty, 'scorching-ray'); empty.runtime.spellSlotsUsed[1] = 3; assert.throws(() => presetCast(empty, 'scorching-ray', 2), /slot/i);
const legacy = c(); cast(legacy, 'fire-bolt'); attack(legacy); hit(legacy); assert.throws(() => hurt(legacy, 0, [[2,2,2,2]], { presetParts: ['cold'] }), /optional group/);
for (const level of [1, 5, 11, 17]) {
  const tier = fixture([{ class_id: 'warlock', level }], []); savePreset(tier, 'eldritch-blast', []); presetCast(tier, 'eldritch-blast');
  assert.equal(session(tier).instances.length, level === 1 ? 1 : level === 5 ? 2 : level === 11 ? 3 : 4);
}
const fixed = c(); savePreset(fixed, 'fire-bolt', [group('fixed', { critical: false, optional: false, condition: '' })]); presetCast(fixed, 'fire-bolt'); attack(fixed, 0, [20]); hurt(fixed, 0, [[1,1,1,1,1,1,1,1]], { presetRolls: [[3]] });
assert.equal(instance(fixed).damage!.parts[1].dice.length, 1, 'non-critical custom dice keep their normal count');
assert.deepEqual(fixed.combat.history[0].spellPreset, { castId: session(fixed).cast.id, id: 'source-preset', name: 'Frozen combo' });
const multi = fixture([{ class_id: 'sorcerer', level: 3 }, { class_id: 'wizard', level: 2 }], []);
savePreset(multi, 'fire-bolt', []); assert.throws(() => presetCast(multi, 'fire-bolt'), /which class/);
presetCast(multi, 'fire-bolt', 0, { castingClass: 'wizard' }); assert.equal(session(multi).cast.castingClass, 'wizard');
console.log('PASS spell source presets: paid snapshot, critical groups, flat bonuses, healing separation, optional per ray, immutable edits, owned Empowered dice, saves/manual damage, invalid rollback and scaling');
ruleDb.close(); db.close();
