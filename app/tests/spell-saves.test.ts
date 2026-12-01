import { spellSavingThrow } from '../shared/spell-save-rules.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { castMetamagicProfiles as M, prepareCastMetamagic } from '../shared/spell-metamagic.js';
import { type CastMetamagic } from '../shared/spell-cast-state.js';
import { SORCERER_FEATURES as F, SORCERY_POINTS } from '../shared/sorcerer-combat.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, emptyCombatState, readCombatState, rollKindLabel } from '../shared/combat.js';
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
    combat_state_json: JSON.stringify({ ...emptyCombatState(), turnMode: 'tracked' }),
    max_hp: 100, current_hp: 100, proficiency_bonus: 6, spellcasting_ability_id: 'wis', ability_scores_json: '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}',
    saving_throw_prof_json: '["str","con"]', weapon_prof_json: '["simple","martial"]',
    spell_slots_total_json: '[4,3,2]', spell_slots_used_json: '[0,0,0]', computed_snapshot_json: '{"pactSlots":2,"pactLevel":3}',
    _classes: classes, _features: ['channel-divinity-1-rest', ...features].map((feature_id) => ({ feature_id, name: feature_id })),
    _spells: ['dragon-breath', 'illusory-dragon', 'contact-other-plane','tenser-transformation','hold-person','hypnotic-pattern','web','hex','shield','healing-word','thunderwave','vicious-mockery','fire-bolt','mage-hand','mending','misty-step','fireball','cure-wounds','mage-armor','haste','invisibility','counterspell','chromatic-orb', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration'].map((spell_id) => ({ spell_id, is_prepared: 1 })),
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


const picks = (options: CastMetamagic[]) => options.map((option, i) => {
  const level = i < 2 ? 3 : i === 2 ? 10 : 17;
  return { choice_id: `choice--core--metamagic--${level}`, owner_type: 'class_feature', owner_id: `metamagic-${i < 2 ? 1 : i === 2 ? 2 : 3}`,
    class_id: 'sorcerer', option_type: 'class_feature', option_id: M[option].feature, level };
});
const opts: CastMetamagic[] = ['careful', 'heightened'];
const features = [...Object.values(F), 'metamagic-1', 'metamagic-2', 'metamagic-3', ...opts.map((option) => M[option].feature)];
const c = (level = 20, options = opts, extra = {}) => fixture([{ class_id: 'sorcerer', level }], features, { _rule_choices: picks(options), ...extra });
const cast = (spellId: string, metamagic?: CastMetamagic, slotLevel?: number, pool: 'regular' | 'pact' | 'created' = 'regular'): Extract<ClassCombatSelection, { ability: 'cast-spell' }> => ({ ability: 'cast-spell', spellId, metamagic, ...(slotLevel ? { slotLevel, pool } : {}) });
const used = (f: ReturnType<typeof c>) => f.runtime.featureResources[SORCERY_POINTS]?.used ?? 0;
const next = (f: ReturnType<typeof c>) => { f.resolve({ ability: 'next-turn' }); f.resolve({ ability: 'start-own-turn' }); };


const choice = (names: string[], careful = false) => ({ targets: names.map((name) => ({ name, metamagic: true })), eligibleTargets: true, carefulSavesNow: careful, targetNotCharmer: false });
const session = (f: ReturnType<typeof c>) => f.combat.classState.spellSaves.at(-1)!;
const result = (f: ReturnType<typeof c>, index = 0) => session(f).targets[index].saves.at(-1)!;
const apply = (f: ReturnType<typeof c>, index = 0) => f.resolve({ ability: 'spell-save-applied', castId: session(f).cast.id, index, saveId: result(f, index).id });
const save = (f: ReturnType<typeof c>, index = 0, extra = {}): ClassCombatSelection => ({ ability: 'spell-target-save', castId: session(f).cast.id, index,
  number: (session(f).targets[index].saves.at(-1)?.number ?? 0) + 1, saveAbility: session(f).profile.ability, result: 'roll', rolls: [19, 3], bonus: 2, ...extra });

// A story item raises new spell DCs only while equipped and, if required, attuned.
for (const item of [
  { equipped: 1, attuned: true, bonus: 1, dc: 17 },
  { equipped: 0, attuned: true, bonus: 1, dc: 16 },
  { equipped: 1, attuned: false, bonus: 1, dc: 16 },
  { equipped: 1, attuned: true, bonus: undefined, dc: 16 },
]) {
  const f = c(6, opts, { combat_state_json: JSON.stringify(emptyCombatState()), _inventory: [{ equipment_id: null, custom_name: 'Dragon orb fragment', notes: 'Spell save DC +1',
    quantity: 2, is_equipped: item.equipped, item_details_json: JSON.stringify({ requiresAttunement: true, attuned: item.attuned, spellSaveDcBonus: item.bonus }) }] });
  f.resolve({ ...cast('hold-person', undefined, 2), targets: { ...choice(['Enemy']), targets: [{ name: 'Enemy', metamagic: false }] } });
  assert.equal(session(f).profile.dc, item.dc);
  f.resolve(cast('fire-bolt'));
  assert.equal(f.combat.classState.spellRolls.at(-1)?.profile.attackBonus, 8, 'DC only; spell attack stays the same');
}

// Ownership, targeting and insufficient costs are atomic failures.
for (const level of [1, 2]) assert.throws(() => c(level).resolve({ ...cast('fireball', 'careful', 3), targets: choice(['Ally'], true) }), /eligible Metamagic/);
assert.throws(() => c().resolve(cast('fireball', 'careful', 3)), /Name the targets/);
assert.throws(() => c().resolve({ ...cast('fire-bolt', 'careful'), targets: choice(['Ally'], true) }), /no identified saving throw/);
assert.throws(() => c().resolve({ ...cast('fireball', 'careful', 3), targets: choice(['A', 'B', 'C'], true) }), /Charisma modifier/);
assert.throws(() => c().resolve({ ...cast('fireball', 'careful', 3), targets: choice([' Ally ', 'ally'], true) }), /distinct name/);
assert.throws(() => c().resolve({ ...cast('hold-person', 'heightened', 2), targets: choice(['A', 'B']) }), /exactly one/);
assert.throws(() => c().resolve({ ...cast('fireball', 'careful', 3), targets: choice(['Ally']) }), /casting turn|turn the spell is cast/);
assert.throws(() => c().resolve({ ...cast('fireball', 'careful', 3), targets: { ...choice(['Ally'], true), eligibleTargets: false } }), /Confirm the creatures/);
const poor = c(); poor.runtime.featureResources[SORCERY_POINTS].used = 18;
assert.throws(() => poor.resolve({ ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) }), /No feature resource/);
assert.equal(poor.combat.classState.spellSaves.length, 0);

const cannotProtectSelf = c(); assert.throws(() => cannotProtectSelf.resolve({ ...cast('fireball', 'careful', 3), targets: choice([cannotProtectSelf.character.name], true) }), /other creatures/);
const careful = c(); careful.resolve({ ...cast('fireball', 'careful', 3), targets: choice(['Ally A', 'Ally B'], true) });
assert.equal(used(careful), 1); assert.equal(careful.runtime.spellSlotsUsed[2], 1); assert.equal(careful.combat.history.length, 0);
assert.equal(session(careful).profile.dc, 16); assert.equal(session(careful).targets.length, 2);
assert.equal(result(careful).metamagic, 'careful'); assert.equal(result(careful).result, 'passed'); assert.equal(result(careful).total, null);
assert.throws(() => careful.resolve(save(careful)), /previous target result/);
const damage = { ability: 'spell-save-damage' as const, castId: session(careful).cast.id, index: 0, saveId: result(careful).id, mode: 'base' as const,
  groups: [{ type: 'fire' as const, amount: 63, resistant: true, vulnerable: true }], damageUsesThisSave: true as const };
careful.resolve(damage); assert.equal(result(careful).damage!.total, 30); assert.equal(careful.runtime.currentHp, 100);
assert.throws(() => careful.resolve(damage), /already recorded/); apply(careful); assert.equal(result(careful).applied, true);
next(careful); assert.throws(() => careful.resolve(save(careful, 0, { rolls: [1], bonus: 0 })), /only once/); assert.equal(result(careful).metamagic, 'careful'); assert.equal(result(careful).result, 'passed');
assert.equal(used(careful), 1);
const weak = c(20, opts, { custom_ability_scores_json: '{"cha":8}' });
weak.resolve({ ...cast('hypnotic-pattern', 'careful', 3), targets: choice(['One'], true) }); assert.equal(session(weak).targets.length, 1);
assert.throws(() => weak.resolve({ ...cast('hypnotic-pattern', 'careful', 3), targets: choice(['One', 'Two'], true) }), /Charisma modifier/);

const heightened = c(); heightened.resolve({ ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) });
assert.equal(used(heightened), 3); assert.equal(heightened.combat.concentration, 'hold-person'); assert.equal(session(heightened).targets[0].saves.length, 0);
const command = save(heightened); heightened.resolve(command); assert.equal(result(heightened).mode, 'disadvantage'); assert.equal(result(heightened).total, 5);
assert.equal(result(heightened).metamagic, 'heightened'); assert.equal(result(heightened).result, 'failed');
const savedRoll = heightened.combat.history[0];
assert.equal(savedRoll.purpose, 'save');
assert.equal(rollKindLabel(savedRoll, true), '豁免'); assert.equal(rollKindLabel(savedRoll, false), 'Saving throw');
assert.throws(() => heightened.resolve({ ...damage, castId: session(heightened).cast.id, saveId: result(heightened).id }), /no damage/);
assert.throws(() => heightened.resolve(command), /already resolved/); apply(heightened);
heightened.character.custom_ability_scores_json = '{"cha":30}'; next(heightened);
heightened.resolve(save(heightened, 0, { rolls: [14], bonus: 2 })); assert.equal(result(heightened).total, 16); assert.equal(result(heightened).result, 'passed');
assert.equal(result(heightened).metamagic, null); assert.equal(session(heightened).profile.dc, 16); assert.equal(used(heightened), 3);
const advantage = c(); advantage.resolve({ ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) });
assert.throws(() => advantage.resolve(save(advantage, 0, { advantage: true })), /Enter 1 d20/);
advantage.resolve(save(advantage, 0, { advantage: true, rolls: [14] })); assert.equal(result(advantage).mode, 'normal'); assert.equal(result(advantage).result, 'passed');
const external = c(); external.resolve({ ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) });
assert.throws(() => external.resolve(save(external, 0, { result: 'passed', rolls: undefined })), /Confirm the external save/);
external.resolve(save(external, 0, { result: 'passed', rolls: undefined, resolvedWithRequiredMode: true })); assert.equal(result(external).dice.length, 0);
const immune = c(); immune.resolve({ ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) });
immune.resolve(save(immune, 0, { result: 'immune', rolls: undefined })); assert.equal(session(immune).targets[0].savesMade, 0); apply(immune);
assert.throws(() => immune.resolve(save(immune)), /already ended or never affected/);

// The first-save marker survives the bounded per-target history as well.
const history = c();
history.resolve({ ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) });
history.resolve(save(history));
for (let i = 0; i < 45; i++) { apply(history); history.resolve(save(history, 0, { rolls: [1], bonus: 0 })); }
apply(history); history.resolve(save(history, 0, { rolls: [1], bonus: 20 }));
assert.equal(session(history).targets[0].saves.length, 40); assert.equal(session(history).targets[0].savesMade, 47);
assert.equal(result(history).metamagic, null); assert.equal(result(history).result, 'failed');
assert.equal(session(history).targets[0].saves.some((entry) => entry.metamagic === 'heightened'), false);
assert.ok(result(history).total! >= session(history).profile.dc, 'a kept natural 1 fails despite the modifier');
apply(history); history.resolve(save(history, 0, { rolls: [20], bonus: -20 }));
assert.ok(result(history).total! < session(history).profile.dc);
assert.equal(result(history).result, 'passed', 'a kept natural 20 succeeds despite the modifier');
apply(history); assert.throws(() => history.resolve(save(history, 0, {rolls: [1]})), /already ended/);

// Actual spell source sets DC, independent of the sorcerer's Charisma target budget.
const mixed = c(20, opts, { _classes: [{ class_id: 'sorcerer', level: 3 }, { class_id: 'wizard', level: 17 }], custom_ability_scores_json: '{"int":20}', custom_overrides_json: '{"proficiencyBonus":7}' });
assert.throws(() => mixed.resolve({ ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) }), /which class/);
mixed.resolve({ ...cast('hold-person', 'heightened', 2), castingClass: 'wizard', targets: choice(['Enemy']) });
assert.equal(session(mixed).profile.dc, 20); assert.equal(session(mixed).profile.castingAbility, 'int');
const self = c(); assert.throws(() => self.resolve({ ...cast('contact-other-plane', 'careful', 5), targets: choice([self.character.name], true) }), /caster/);
assert.equal(prepareCastMetamagic(self.character, rules.spell('contact-other-plane')!, 'heightened', { targets: choice(['Someone else']) }).error, 'selfSave');

// Missing structured damage must not hide audited breath damage or invent control damage.
for (const id of ['beacon-of-hope', 'gaseous-form', 'haste', 'intellect-fortress']) {
  assert.equal(spellSavingThrow(rules.spell(id)!), null, id);
  assert.equal(prepareCastMetamagic(c().character, rules.spell(id)!, 'heightened', { targets: choice(['Enemy']) }).error, 'save', id);
}
assert.throws(() => c().resolve({ ...cast('haste', 'heightened', 3), targets: choice(['Enemy']) }), /no identified saving throw/);
assert.equal(spellSavingThrow(rules.spell('tenser-transformation')!)!.hasDamage, false);
for (const id of ['hold-person', 'hypnotic-pattern', 'elemental-bane', 'control-winds', 'enemies-abound']) {
  assert.equal(spellSavingThrow(rules.spell(id)!)!.hasDamage, false, id);
}
assert.equal(rules.spell('dragon-breath')!.damage_json, null);
const breath = c(); breath.resolve({ ...cast('dragon-breath', 'heightened', 2), targets: choice(['Enemy']) });
breath.resolve(save(breath, 0, { rolls: [19, 18] }));
breath.resolve({ ...damage, castId: session(breath).cast.id, saveId: result(breath).id, groups: [{ type: 'cold', amount: 25, resistant: true }] });
assert.equal(result(breath).damage!.total, 6); assert.equal(used(breath), 3);
const illusion = c(20, opts, { _classes: [{ class_id: 'sorcerer', level: 3 }, { class_id: 'wizard', level: 17 }] });
illusion.runtime.spellSlotsTotal = [4, 3, 3, 3, 2, 1, 1, 1, 1]; illusion.runtime.spellSlotsUsed = Array(9).fill(0);
illusion.resolve({ ...cast('illusory-dragon', 'heightened', 8), castingClass: 'wizard', targets: choice(['Enemy']) });
assert.equal(session(illusion).profile.ability, 'wis'); assert.deepEqual(session(illusion).profile.damageSaves, { int: 'half' });
illusion.resolve(save(illusion));
assert.throws(() => illusion.resolve({ ...damage, mode: 'final', castId: session(illusion).cast.id, saveId: result(illusion).id }), /no damage/);
apply(illusion); illusion.resolve(save(illusion, 0, { saveAbility: 'int', rolls: [19] }));
assert.equal(result(illusion).metamagic, null); assert.equal(result(illusion).result, 'passed');
illusion.resolve({ ...damage, castId: session(illusion).cast.id, saveId: result(illusion).id, groups: [{ type: 'fire', amount: 25, resistant: true }] });
assert.equal(result(illusion).damage!.total, 6); assert.equal(used(illusion), 3);

// Unselected and later-added targets never gain Metamagic after its cost was paid.
const separate = c(); separate.resolve({ ...cast('fireball', 'heightened', 3), targets: { ...choice(['Chosen']), targets: [{ name: 'Chosen', metamagic: true }, { name: 'Other', metamagic: false }] } });
separate.resolve(save(separate, 1, { rolls: [19] })); assert.equal(result(separate, 1).metamagic, null);
separate.resolve({ ability: 'spell-save-add-target', castId: session(separate).cast.id, name: 'New', eligibleTarget: true });
assert.equal(session(separate).targets[2].metamagic, null);
assert.throws(() => separate.resolve({ ability: 'spell-save-add-target', castId: session(separate).cast.id, name: 'chosen', eligibleTarget: true }), /only once/);

// Pending saves survive history trimming and no longer require their source or a conscious caster.
const pending = c(); pending.resolve({ ...cast('hold-person', 'heightened', 2), targets: choice(['Enemy']) });
const castId = session(pending).cast.id;
for (let i = 0; i < 70; i++) {next(pending);pending.resolve(cast('mage-hand'));}
assert.equal(pending.combat.classState.spellCasts.some((entry) => entry.id === castId), false);
assert.equal(session(pending).cast.id, castId); pending.character.features = []; pending.character.spells = []; pending.setHp(0);
pending.resolve(save(pending)); assert.equal(result(pending).metamagic, 'heightened');
pending.resolve({ ability: 'close-spell-saves', castId, resolvedOrCancelled: true }); assert.equal(pending.combat.classState.spellSaves.length, 0); assert.equal(used(pending), 3);
assert.throws(() => pending.resolve({ ...command, castId }), /unavailable/);
assert.equal(combatStateSchema.parse({ ...careful.combat, classState: { ...careful.combat.classState, spellSaves: undefined } }).classState.spellSaves.length, 0);
console.log('Spell saves: Careful/Heightened ownership, target counts, casting-turn protection, first-save disadvantage and cancellation, frozen class DC, typed damage, persistence, history retention and atomic failures passed');
