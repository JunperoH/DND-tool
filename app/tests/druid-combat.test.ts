import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
import { resolveClassCombat, type ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { DRUID_FEATURES as F, WILD_SHAPE_RESOURCE } from '../shared/wild-shape-forms.js';
import { loadDruidRuntime } from '../shared/druid-runtime.js';
import { wildShapeSpellIssue } from '../shared/druid-spells.js';
import { combatAbilityModifier, combatSaveBonus } from '../shared/combat-character.js';
import { abilityCheckBonus } from '../shared/ability-checks.js';
import { activeConditions } from '../shared/conditions.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import { projectDruidCharacter, originalDruidCharacter, druidMovement } from '../shared/druid-view.js';
import { venomProfiles } from '../shared/druid-rider-state.js';
import { druidHitProfiles } from '../shared/druid-hit-state.js';
import { naturalAttackDamage, naturalTargetMode } from '../shared/druid-hit-effects.js';
import { naturalDamage } from '../shared/druid-attacks.js';

const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const moon = [F.wildShape, F.circleForms, F.combatWildShape, F.elementalShape];
function fixture(level = 6, features: string[] = moon, extraClasses: { class_id: string; level: number }[] = []) {
  const id = createCharacterRecord(db, { name: 'Druid resolution', class_id: 'druid', level, max_hp: 30, current_hp: 21,
    ability_scores_json: '{"str":8,"dex":10,"con":14,"int":14,"wis":18,"cha":12}', proficiency_bonus: 3,
    saving_throw_prof_json: '["wis"]', skill_prof_json: '["athletics"]',
    _classes: [{ class_id: 'druid', level }, ...extraClasses], _features: features.map(feature_id => ({ feature_id, name: feature_id })) });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: 30, currentHp: 21, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: level, hitDiceUsed: 1, hitDicePools: { druid: { die: 8, total: level, used: 1 } }, constitutionModifier: 2,
    spellSlotsTotal: [4, 3, 3], spellSlotsUsed: [0, 0, 0], pactSlotsTotal: 0, pactSlotsUsed: 0,
    featureResources: { [WILD_SHAPE_RESOURCE]: { max: 2, used: 0, reset: 'short' }, 'rule:fighter:action-surge': { max: 1, used: 0, reset: 'short' } } };
  function act(selection: ClassCombatSelection) {
    const beforeCharacter = structuredClone(character), beforeRuntime = structuredClone(runtime);
    let result;
    try { result = resolveClassCombat(character, runtime, { type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: character.revision!, selection }, () => 4,
      { form: id => getWildShapeForm(rules, id), equipment: () => null, spell: () => null }); }
    finally { assert.deepEqual(character, beforeCharacter); assert.deepEqual(runtime, beforeRuntime); }
    runtime = result.runtime;
    const body = runtime.wildShape?.original ?? runtime;
    character = { ...character, revision: character.revision! + 1, current_hp: body.currentHp, life_status: body.lifeStatus!, combat_state_json: JSON.stringify(result.combat) };
    return result;
  }
  return { act, get character() { return character; }, get runtime() { return runtime; } };
}
const turn = (f: ReturnType<typeof fixture>) => { f.act({ ability: 'next-turn' }); f.act({ ability: 'start-own-turn' }); };
const transform = (formId = 'wolf', timing: 'action' | 'bonus' = 'bonus'): ClassCombatSelection => ({ ability: 'wild-shape', formId, timing, seen: true, mergeEquipment: true });
const wolf = fixture(); wolf.act(transform());
assert.deepEqual([wolf.runtime.currentHp, wolf.character.current_hp, wolf.runtime.featureResources[WILD_SHAPE_RESOURCE].used], [11, 21, 1]);
assert.deepEqual([combatAbilityModifier(wolf.character, 'str'), combatAbilityModifier(wolf.character, 'dex'), combatAbilityModifier(wolf.character, 'wis')], [1, 2, 4]);
assert.equal(combatSaveBonus(wolf.character, 'wis'), 7);
assert.equal(abilityCheckBonus(wolf.character, 'str', 'athletics').bonus, 4);
assert.equal(abilityCheckBonus(wolf.character, 'wis', 'perception').bonus, 7, 'retain mental score and gain beast proficiency');
assert.equal(abilityCheckBonus(wolf.character, 'dex', 'stealth').bonus, 5);
wolf.act({ ability: 'receive-damage', amount: 6 });
assert.equal(wolf.runtime.currentHp, 5);
assert.throws(() => wolf.act({ ability: 'combat-wild-shape-healing', pool: 'regular', slotLevel: 2, rolls: [4, 5] }), /bonus action/);
turn(wolf);
wolf.act({ ability: 'combat-wild-shape-healing', pool: 'regular', slotLevel: 2, rolls: [4, 5] });
assert.equal(wolf.runtime.currentHp, 11); assert.equal(wolf.runtime.spellSlotsUsed[1], 1);
assert.equal(readCombatState(wolf.character.combat_state_json).history[0].total, 9, 'rolled healing is not truncated to the HP cap');
turn(wolf);
assert.throws(() => wolf.act({ ability: 'combat-wild-shape-healing', pool: 'regular', slotLevel: 2, rolls: [8] }), /one d8/);
wolf.act({ ability: 'receive-damage', amount: 14 });
assert.equal(wolf.runtime.currentHp, 18); assert.equal(wolf.runtime.wildShape, undefined);
assert.match(readCombatState(wolf.character.combat_state_json).classState.events[0].summaryEn, /Form ended; original HP 21 → 18/);
assert.throws(() => wolf.act({ ability: 'end-wild-shape' }), /not active/);

for (const invalid of [fixture(1), fixture(6, []), fixture(6, ['wild-shape-homebrew'])]) assert.throws(() => invalid.act(transform()), /not available|does not have/);
const land = fixture(2, [F.wildShape]);
assert.throws(() => land.act(transform()), /Bonus-action/);
assert.throws(() => land.act({ ...transform('wolf', 'action'), seen: false }), /seen/);
for (const form of ['brown-bear', 'crocodile', 'giant-eagle', 'air-elemental', 'swarm-of-bats', '__proto__']) assert.throws(() => land.act(transform(form, 'action')));
land.act(transform('wolf', 'action'));
assert.throws(() => land.act({ ability: 'combat-wild-shape-healing', pool: 'regular', slotLevel: 1 }), /Combat Wild Shape/);
land.act({ ability: 'next-turn' });
assert.throws(() => land.act({ ability: 'end-wild-shape' }), /own turn/);
land.act({ ability: 'start-own-turn' });
land.act({ ability: 'wild-shape-time', seconds: 3600 });
assert.equal(land.runtime.wildShape, undefined);

const stunned = fixture(); stunned.act(transform()); turn(stunned);
stunned.act({ ability: 'apply-self-effect', name: 'Paralysis', kind: 'other', conditions: ['paralyzed'] });
assert.ok(stunned.runtime.wildShape, 'incapacitation alone does not revert');
assert.throws(() => stunned.act({ ability: 'end-wild-shape' }), /ability to act/);
stunned.act({ ability: 'extend-wild-shape' });
stunned.act({ ability: 'apply-self-effect', name: 'Sleep', kind: 'other', conditions: ['unconscious'] });
assert.equal(stunned.runtime.wildShape, undefined);
assert.match(readCombatState(stunned.character.combat_state_json).classState.events[0].summaryEn, /unconscious: reverted/);

const fire = fixture(10); fire.act(transform('fire-elemental'));
assert.equal(fire.runtime.featureResources[WILD_SHAPE_RESOURCE].used, 2);
fire.act({ ability: 'receive-damage', amount: 20, damageType: 'fire' }); assert.equal(fire.runtime.currentHp, 102);
fire.act({ ability: 'receive-damage', amount: 11, damageType: 'slashing', nonmagicalWeapon: true }); assert.equal(fire.runtime.currentHp, 97);
fire.act({ ability: 'receive-damage', amount: 11, damageType: 'slashing' }); assert.equal(fire.runtime.currentHp, 86, 'conditional resistance cannot apply to unknown weapon magic');
fire.act({ ability: 'apply-self-effect', name: 'Sleep', kind: 'spell', conditions: ['unconscious'] });
assert.ok(fire.runtime.wildShape); assert.equal(activeConditions(fire.character).has('unconscious'), false);
turn(fire); fire.act({ ability: 'end-wild-shape' }); assert.equal(activeConditions(fire.character).has('unconscious'), true, 'the original effect is not erased by immunity');
const earth = fixture(10); earth.act(transform('earth-elemental'));
const hp = earth.runtime.currentHp;
earth.act({ ability: 'receive-damage', amount: 5, damageType: 'thunder' }); assert.equal(earth.runtime.currentHp, hp - 10);

const high = fixture(20, [...moon, F.archdruid, F.beastSpells]);
for (let n = 0; n < 4; n++) { turn(high); high.act(transform('fire-elemental')); }
assert.equal(high.runtime.featureResources[WILD_SHAPE_RESOURCE].used, 0);
assert.equal(wildShapeSpellIssue(high.character, { components: '["V","S"]', material: null }, 'druid'), null);
assert.equal(wildShapeSpellIssue(high.character, { components: '["V","M"]', material: 'a blade of grass' }, 'druid'), null);
for (const material of ['diamonds worth 300 gp', 'a leaf, which the spell consumes', null]) assert.ok(wildShapeSpellIssue(high.character, { components: '["M"]', material }, 'druid'));
assert.ok(wildShapeSpellIssue(high.character, { components: '["V"]', material: null }, 'wizard'));
const beastSpells = fixture(18, [...moon, F.beastSpells]); beastSpells.act(transform());
assert.equal(wildShapeSpellIssue(beastSpells.character, { components: '["V","S"]', material: null }, 'druid'), null);
assert.ok(wildShapeSpellIssue(beastSpells.character, { components: '["M"]', material: 'a leaf' }, 'druid'));
assert.ok(wildShapeSpellIssue(fire.character, { components: '["V"]', material: null }, 'druid') === null, 'spell restriction ends on reversion');
assert.equal(loadDruidRuntime(high.character, { ...high.runtime, wildShape: undefined, lifeStatus: 'dead', currentHp: 0 }).wildShape, undefined, 'an imported dead body cannot continue transforming');
const current = (f: ReturnType<typeof fixture>) => readCombatState(f.character.combat_state_json);
const formAction = (f: ReturnType<typeof fixture>, name: string) => current(f).classState.druid.shape!.form.actions.find(a => a.nameEn === name)!;
function natural(f: ReturnType<typeof fixture>, name: string, kind: 'attack' | 'damage', rolls: number[], extra = {}) {
  const pending = current(f).classState.druid.singleAttacks.find(attack => attack.actionId === formAction(f, name).id && attack.shapeId === current(f).classState.druid.shape!.id && attack.turn === current(f).classState.turn && !attack.damageId);
  return f.act({ ...(kind === 'damage' && pending && !('sequenceId' in extra) && !('bonusId' in extra) ? { singleId: pending.id } : {}), ability: 'wild-shape-roll', shapeId: current(f).classState.druid.shape!.id, actionId: formAction(f, name).id, kind, hit: true, target: 'Ogre', rolls, ...extra });
}
const bear = fixture(6, [...moon, F.primalStrike]); bear.act(transform('brown-bear'));
const attack = natural(bear, 'Bite', 'attack', [10]).combat.history[0];
assert.deepEqual([attack.total, attack.rows[0].bonus, attack.magicalAttack], [15, 5, true]);
assert.throws(() => natural(bear, 'Bite', 'damage', [9]), /raw dice/);
assert.throws(() => natural(bear, 'Bite', 'damage', [4, 4]), /number of physical dice/);
natural(bear, 'Bite', 'damage', [3]);
turn(bear);
const critical = natural(bear, 'Claws', 'damage', [1, 2, 3, 4], { critical: true }).combat.history[0];
assert.deepEqual([critical.formula, critical.total, critical.rows[0].bonus], ['4d6+4', 14, 4], 'double dice, not the flat modifier');
turn(bear);
const multi = bear.act({ ability: 'wild-shape-multiattack', shapeId: current(bear).classState.druid.shape!.id, actionId: formAction(bear, 'Multiattack').id }).combat.classState.druid.sequence!;
assert.equal(multi.strikes.length, 2);
assert.equal(current(bear).classState.attacks.normalUsed, true);
natural(bear, 'Bite', 'attack', [20], { sequenceId: multi.id, index: 0 });
assert.throws(() => natural(bear, 'Bite', 'attack', [12], { sequenceId: multi.id, index: 0 }), /once/);
assert.throws(() => natural(bear, 'Bite', 'damage', [2, 3], { sequenceId: multi.id, index: 0, target: 'Different ogre' }), /target/);
assert.throws(() => natural(bear, 'Claws', 'damage', [2, 3], { sequenceId: multi.id, index: 0 }), /listed action/);
const forcedCritical = natural(bear, 'Bite', 'damage', [2, 3], { sequenceId: multi.id, index: 0 }).combat.history[0];
assert.deepEqual([forcedCritical.total, forcedCritical.critical], [9, true]);
assert.throws(() => natural(bear, 'Bite', 'damage', [2, 3], { sequenceId: multi.id, index: 0 }), /no longer available/);
natural(bear, 'Claws', 'attack', [1], { sequenceId: multi.id, index: 1 });
assert.throws(() => natural(bear, 'Claws', 'damage', [2, 3], { sequenceId: multi.id, index: 1 }), /natural 1/);
bear.act({ ability: 'wild-shape-miss', shapeId: current(bear).classState.druid.shape!.id, sequenceId: multi.id, index: 1 });
turn(bear);
assert.throws(() => natural(bear, 'Bite', 'attack', [10], { sequenceId: multi.id, index: 0 }), /no longer available/);
const actionBear = fixture(); actionBear.act(transform('brown-bear', 'action'));
assert.throws(() => actionBear.act({ ability: 'wild-shape-multiattack', shapeId: current(actionBear).classState.druid.shape!.id, actionId: formAction(actionBear, 'Multiattack').id }), /action is not available/);

for (const [formId, profile] of Object.entries(venomProfiles)) {
  const f = fixture(12); f.act(transform(formId));
  const baseDamage = formAction(f, profile.action).damage[0].formula;
  const count = Number(baseDamage.match(/^(\d+)d/)?.[1] ?? 0) * 2;
  natural(f, profile.action, 'damage', Array(count).fill(2), { critical: true });
  const venom = current(f).classState.druid.venom[0];
  assert.deepEqual([venom.formula, venom.dc], [profile.formula, profile.dc]);
  const poisonCount = Number(profile.formula.split('d')[0]);
  assert.throws(() => f.act({ ability: 'wild-shape-venom', id: venom.id, outcome: 'failed', rolls: Array(poisonCount * 2).fill(2) }));
  turn(f); f.act({ ability: 'end-wild-shape' });
  const result = f.act({ ability: 'wild-shape-venom', id: venom.id, outcome: 'passed', rolls: profile.half ? Array(poisonCount).fill(3) : [], resistant: true });
  assert.equal(result.combat.classState.druid.venom[0].result?.damage, profile.half ? Math.floor(Math.floor(poisonCount * 3 / 2) / 2) : 0);
  assert.equal(result.combat.history[0].critical, false);
  assert.throws(() => f.act({ ability: 'wild-shape-venom', id: venom.id, outcome: 'failed' }), /already been resolved/);
  f.act({ ability: 'wild-shape-venom-applied', id: venom.id });
  assert.throws(() => f.act({ ability: 'wild-shape-venom-applied', id: venom.id }), /before applying/);
  f.act({ ability: 'close-wild-shape-venom', id: venom.id });
  assert.equal(current(f).classState.druid.venom.length, 0);
}
const spider = fixture(); spider.act(transform('giant-spider'));
natural(spider, 'Bite', 'damage', [3]);
const venomId = current(spider).classState.druid.venom[0].id;
spider.act({ ability: 'wild-shape-venom', id: venomId, outcome: 'failed', rolls: [4, 5] });
assert.equal(spider.act({ ability: 'wild-shape-venom-applied', id: venomId, reducedToZero: true }).combat.classState.druid.venom[0].reducedToZero, true);
turn(spider); natural(spider, 'Web', 'attack', [1]);
assert.throws(() => natural(spider, 'Web', 'attack', [20]), /recharge/);
const recharge = (roll: number): ClassCombatSelection => ({ ability: 'wild-shape-recharge', shapeId: current(spider).classState.druid.shape!.id, actionId: formAction(spider, 'Web').id, roll });
assert.throws(() => spider.act(recharge(6)), /later turn/);
turn(spider); spider.act(recharge(4));
assert.throws(() => spider.act(recharge(6)), /once/);
turn(spider); assert.equal(spider.act(recharge(5)).combat.history[0].total, 5);
natural(spider, 'Web', 'attack', [12]);
const snake = fixture(8); snake.act(transform('flying-snake'));
const flat = natural(snake, 'Bite', 'damage', [1, 2, 3, 4, 1, 3], { critical: true }).combat.history[0];
assert.deepEqual(flat.rows.map(row => row.total), [1, 14], 'unconditional poison doubles but static piercing stays 1');
assert.equal(current(snake).classState.druid.venom.length, 0, 'no additional saving throw for this poison');

const projected = projectDruidCharacter(bear.character), bodyBefore = structuredClone(bear.character);
assert.equal(originalDruidCharacter(projected), bear.character); assert.equal(projectDruidCharacter(projected), projected);
assert.deepEqual(JSON.parse(projected.ability_scores_json!), { str: 19, dex: 10, con: 16, int: 14, wis: 18, cha: 12 });
assert.deepEqual([projected.current_hp, projected.max_hp, bear.character.current_hp, bear.character.max_hp], [34, 34, 21, 30]);
assert.equal(abilityCheckBonus(projected, 'str', 'athletics').bonus, abilityCheckBonus(bear.character, 'str', 'athletics').bonus);
assert.deepEqual(bear.character, bodyBefore, 'projection leaves the stored body unchanged');
const monk = { ...bear.character, classes: [...bear.character.classes, { class_id: 'monk', level: 6 }], features: [...bear.character.features, { feature_id: 'monk-unarmored-defense' }, { feature_id: 'unarmored-movement-1' }] } as typeof bear.character;
const monkView = projectDruidCharacter(monk), monkSnapshot = JSON.parse(monkView.computed_snapshot_json!);
assert.equal(monkSnapshot.armorClass, 14); assert.deepEqual(druidMovement(monk), { walk: 55, climb: 45, swim: 0, fly: 0, burrow: 0 });
const targetEffects = (f: ReturnType<typeof fixture>) => current(f).classState.druid.targets;
// Check every explicit on-hit profile against the installed source, then exercise the resulting receipt.
for (const [formId, actions] of Object.entries(druidHitProfiles)) {
  for (const [actionName, profile] of Object.entries(actions)) {
    const f = fixture(18); f.act(transform(formId)); turn(f);
    const action = formAction(f, actionName); assert.ok(action, `${formId} ${actionName} exists in the pinned catalog`);
    const form = current(f).classState.druid.shape!.form;
    const sourceText = profile.charge ? form.traits.find(trait => /^(Charge|Pounce|Trampling Charge)$/.test(trait.name))!.desc : action.descriptionEn;
    if (profile.proneDC) assert.ok(sourceText.includes(`DC ${profile.proneDC} Strength`), `${formId} save DC comes from its own source`);
    if (profile.grapple) assert.ok(sourceText.includes(`escape DC ${profile.grapple.dc}`));
    if (profile.charge?.damage) assert.ok(sourceText.includes(`(${profile.charge.damage})`));
    if (profile.web) continue;
    const parts = naturalAttackDamage(form, action, !!profile.charge).map(part => naturalDamage(part.formula, true));
    natural(f, actionName, 'damage', parts.flatMap(part => Array(part.count).fill(2)), { critical: true, charge: !!profile.charge, targetProne: !!profile.requiresProne });
    assert.equal(current(f).history[0].total, parts.reduce((sum, part) => sum + part.count * 2 + part.bonus, 0));
    if (profile.proneDC) {
      const effect = targetEffects(f)[0]; assert.deepEqual([effect.kind, effect.status, effect.dc], ['prone', 'pending', profile.proneDC]);
      f.act({ ability: 'wild-shape-target-save', id: effect.id, outcome: 'failed' });
      f.act({ ability: 'wild-shape-target-apply', id: effect.id });
      if (profile.charge?.bonusAction) {
        const followup = targetEffects(f)[0].bonus!;
        const bonusAction = form.actions.find(action => action.nameEn === profile.charge!.bonusAction)!;
        assert.equal(followup.actionId, bonusAction.id);
        const rolls = bonusAction.damage.flatMap(part => Array(naturalDamage(part.formula).count).fill(2));
        natural(f, bonusAction.nameEn, 'damage', rolls, { bonusId: effect.id, targetProne: true });
        assert.equal(current(f).classState.attacks.bonusUsed, true);
        assert.throws(() => natural(f, bonusAction.nameEn, 'damage', rolls, { bonusId: effect.id, targetProne: true }), /no longer available/);
      }
    } else if (profile.grapple) assert.deepEqual([targetEffects(f)[0].status, targetEffects(f)[0].dc, targetEffects(f)[0].restrained], ['active', profile.grapple.dc, profile.grapple.restrained]);
  }
}
const charging = fixture(); charging.act(transform('boar'));
natural(charging, 'Tusk', 'damage', [3]); assert.equal(targetEffects(charging).length, 0, 'a plain hit does not qualify as a charge');
turn(charging); natural(charging, 'Tusk', 'damage', [3, 4], { charge: true, creature: false }); assert.equal(targetEffects(charging).length, 0, 'object takes charge damage but does not make a prone save');
assert.throws(() => natural(charging, 'Tusk', 'attack', [10], { creature: false, targetProne: true }), /prone target must be a creature/);
const objectClaw = fixture(); objectClaw.act(transform('lion'));
natural(objectClaw, 'Claw', 'damage', [3], { creature: false });
assert.equal(targetEffects(objectClaw).length, 0, 'ordinary claws can damage objects without triggering Pounce');
assert.throws(() => natural(objectClaw, 'Claw', 'damage', [3], { creature: false, charge: true }), /Pounce requires a creature/);
const trip = fixture(); trip.act(transform('wolf'));
natural(trip, 'Bite', 'damage', [2, 3]); const tripId = targetEffects(trip)[0].id;
trip.act({ ability: 'wild-shape-target-save', id: tripId, mode: 'advantage', rolls: [2, 12], bonus: -2 });
assert.equal(targetEffects(trip)[0].status, 'active'); assert.equal(current(trip).history[0].total, 10);
assert.throws(() => trip.act({ ability: 'wild-shape-target-save', id: tripId, outcome: 'passed' }), /already been resolved/);
turn(trip); trip.act({ ability: 'end-wild-shape' }); assert.equal(targetEffects(trip)[0].status, 'active', 'prone persists after reversion');
trip.act({ ability: 'wild-shape-target-end', id: tripId, reason: 'stood-up' });
trip.act({ ability: 'close-wild-shape-target', id: tripId });

const grips = fixture(); grips.act(transform('giant-constrictor-snake'));
natural(grips, 'Constrict', 'damage', [2, 3]); const gripId = targetEffects(grips)[0].id;
assert.deepEqual(naturalTargetMode(current(grips), targetEffects(grips)[0].target, false, true, false), { advantage: false, disadvantage: false }, 'an object with a colliding label cannot inherit creature restraint');
assert.throws(() => natural(grips, 'Constrict', 'attack', [10], { target: 'Another ogre' }), /Release a held target/);
turn(grips); const restrainedAttack = natural(grips, 'Constrict', 'attack', [10, 14]).combat.history[0]; assert.equal(restrainedAttack.mode, 'advantage');
grips.act({ ability: 'wild-shape-single-miss', shapeId: current(grips).classState.druid.shape!.id, id: current(grips).classState.druid.singleAttacks.find(attack => !attack.damageId)!.id });
turn(grips); natural(grips, 'Constrict', 'attack', [10], { mode: 'disadvantage' });
natural(grips, 'Constrict', 'damage', [2, 3]); assert.equal(targetEffects(grips).length, 1, 'another hit on the held target does not allocate another grip');
assert.throws(() => grips.act({ ability: 'close-wild-shape-target', id: gripId }), /End or resolve/);
grips.act({ ability: 'wild-shape-target-escape', id: gripId, method: 'acrobatics', actionConfirmed: true, rolls: [12], bonus: 3 });
assert.equal(targetEffects(grips)[0].status, 'active');
grips.act({ ability: 'wild-shape-target-escape', id: gripId, method: 'athletics', actionConfirmed: true, rolls: [12], bonus: 4 });
assert.equal(targetEffects(grips)[0].status, 'ended');
turn(grips); natural(grips, 'Constrict', 'damage', [2, 3], { target: 'Another ogre' });
grips.act({ ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
assert.ok(current(grips).classState.druid.shape); assert.equal(targetEffects(grips)[1].reason, 'incapacitated');
const claws = fixture(9); claws.act(transform('giant-scorpion'));
natural(claws, 'Claw', 'damage', [2]); turn(claws); natural(claws, 'Claw', 'damage', [3], { target: 'Second ogre' });
assert.throws(() => natural(claws, 'Claw', 'damage', [4], { target: 'Third ogre' }), /Release a held target/);
claws.act({ ability: 'wild-shape-target-end', id: targetEffects(claws)[0].id, reason: 'released' });
turn(claws); natural(claws, 'Claw', 'damage', [4], { target: 'Third ogre', grappleImmune: true });
assert.equal(targetEffects(claws).at(-1)?.status, 'immune');
turn(claws); claws.act(transform('giant-scorpion')); assert.equal(targetEffects(claws)[1].reason, 'form-ended', 'same species with a new form instance releases old grips');
const croc = fixture(15); croc.act(transform('giant-crocodile')); natural(croc, 'Bite', 'damage', [2, 3, 4]);
assert.throws(() => natural(croc, 'Tail', 'attack', [10]), /cannot target/);
turn(croc); natural(croc, 'Tail', 'attack', [10], { target: 'Other ogre' });

const pouncing = fixture(); pouncing.act(transform('lion', 'action'));
turn(pouncing); natural(pouncing, 'Claw', 'damage', [3], { charge: true }); const pounceId = targetEffects(pouncing)[0].id;
pouncing.act({ ability: 'wild-shape-target-save', id: pounceId, outcome: 'passed', alreadyProne: true });
assert.throws(() => natural(pouncing, 'Bite', 'attack', [20, 10], { bonusId: pounceId, targetProne: true }), /no longer available/);
pouncing.act({ ability: 'wild-shape-target-apply', id: pounceId });
assert.throws(() => natural(pouncing, 'Bite', 'attack', [20, 10], { bonusId: pounceId, targetProne: true, target: 'Wrong target' }), /target/);
natural(pouncing, 'Bite', 'attack', [20, 10], { bonusId: pounceId, targetProne: true });
assert.throws(() => pouncing.act({ ability: 'close-wild-shape-target', id: pounceId }), /paid bonus attack/);
const bonusCrit = natural(pouncing, 'Bite', 'damage', [2, 3], { bonusId: pounceId, targetProne: true }).combat.history[0];
assert.deepEqual([bonusCrit.total, bonusCrit.critical], [8, true]);
turn(pouncing); natural(pouncing, 'Claw', 'damage', [3], { charge: true }); const stalePounce = targetEffects(pouncing).at(-1)!.id;
pouncing.act({ ability: 'wild-shape-target-save', id: stalePounce, outcome: 'failed' }); pouncing.act({ ability: 'wild-shape-target-apply', id: stalePounce });
turn(pouncing); assert.throws(() => natural(pouncing, 'Bite', 'damage', [3], { bonusId: stalePounce, targetProne: true }), /no longer available/);

const webbing = fixture(); webbing.act(transform('giant-spider'));
natural(webbing, 'Web', 'attack', [20]); const webId = targetEffects(webbing)[0].id;
assert.throws(() => webbing.act({ ability: 'wild-shape-web-hit', id: webId, hit: false }), /natural 20/);
turn(webbing); webbing.act({ ability: 'end-wild-shape' });
webbing.act({ ability: 'wild-shape-web-hit', id: webId, hit: true });
webbing.act({ ability: 'wild-shape-web-damage', id: webId, amount: 99, damageType: 'bludgeoning' }); assert.equal(targetEffects(webbing)[0].webHp, 5);
webbing.act({ ability: 'wild-shape-web-damage', id: webId, amount: 2, damageType: 'fire' }); assert.equal(targetEffects(webbing)[0].webHp, 1);
assert.throws(() => webbing.act({ ability: 'wild-shape-target-escape', id: webId, method: 'acrobatics', actionConfirmed: true, outcome: 'passed' }), /Use STR/);
webbing.act({ ability: 'wild-shape-target-escape', id: webId, method: 'strength', actionConfirmed: true, rolls: [12] }); assert.equal(targetEffects(webbing)[0].reason, 'escaped');
console.log('Druid hit effects: pinned profile matrix, charge critical/object gates, prone saves, grip capacity/release/escape/incapacity, bound Pounce bonus/replay/expiry and persistent webbing passed');
console.log('Druid natural actions: printed bonuses, criticals, Multiattack target/turn guards, 9 separate venom saves, zero-HP rider, Web recharge and transient projection passed');
const specials = (f: ReturnType<typeof fixture>) => current(f).classState.druid.specials;
const applySpecial = (f: ReturnType<typeof fixture>, id: string) => f.act({ ability: 'wild-shape-special-apply', id });
const gulp = fixture(); gulp.act(transform('giant-frog'));
natural(gulp, 'Bite', 'damage', [4], { target: 'Small goblin' }); turn(gulp);
assert.throws(() => natural(gulp, 'Bite', 'attack', [20, 2], { target: 'Small goblin', swallow: true, swallowSize: 'Medium' }), /too large/);
assert.equal(current(gulp).classState.attacks.normalUsed, false);
natural(gulp, 'Bite', 'attack', [20, 2], { target: 'Small goblin', swallow: true, swallowSize: 'Small' });
assert.ok(current(gulp).classState.druid.singleAttacks[0].swallow); assert.ok(current(gulp).classState.attacks.normalUsed);
const gulpHit = natural(gulp, 'Bite', 'damage', [3, 4], { target: 'Small goblin' });
assert.equal(gulpHit.combat.history[0].total, 8); assert.ok(gulpHit.combat.history[0].critical);
const gulpId = specials(gulp)[0].id;
assert.deepEqual([specials(gulp)[0].formula, specials(gulp)[0].blinded, specials(gulp)[0].restrained, targetEffects(gulp)[0].reason], ['2d4', true, true, 'swallowed']);
applySpecial(gulp, gulpId); turn(gulp); const acidTurn = specials(gulp)[0].pendingTurns[0];
assert.throws(() => gulp.act({ ability: 'wild-shape-special-tick', id: gulpId, triggerTurn: acidTurn + 1 }), /oldest pending/);
gulp.act({ ability: 'wild-shape-special-tick', id: gulpId, triggerTurn: acidTurn, damageRolls: [3, 4], resistant: true });
assert.deepEqual([specials(gulp)[0].result!.raw, specials(gulp)[0].result!.total, specials(gulp)[0].result!.stage], [7, 3, 'ongoing']);
applySpecial(gulp, gulpId); turn(gulp); const owedAcidTurn = specials(gulp)[0].pendingTurns[0];
gulp.act({ ability: 'end-wild-shape' }); assert.equal(specials(gulp)[0].status, 'needs-release');
assert.equal(specials(gulp)[0].result!.applied, true, 'ending a condition does not make old damage pending again');
applySpecial(gulp, gulpId);
gulp.act({ ability: 'wild-shape-special-tick', id: gulpId, triggerTurn: owedAcidTurn, damageRolls: [2, 2] });
assert.equal(specials(gulp)[0].result!.total, 4, 'already triggered acid survives reversion');
applySpecial(gulp, gulpId); gulp.act({ ability: 'wild-shape-special-end', id: gulpId, reason: 'source-ended' }); applySpecial(gulp, gulpId);
gulp.act({ ability: 'close-wild-shape-special', id: gulpId }); assert.equal(gulp.runtime.currentHp, 21);

const toad = fixture(); toad.act(transform('giant-toad')); natural(toad, 'Bite', 'damage', [4, 5]); turn(toad);
natural(toad, 'Bite', 'attack', [1, 1], { swallow: true, swallowSize: 'Medium' });
assert.throws(() => natural(toad, 'Bite', 'damage', [3, 4]), /natural 1/);
toad.act({ ability: 'wild-shape-single-miss', shapeId: current(toad).classState.druid.shape!.id, id: current(toad).classState.druid.singleAttacks[0].id });
assert.equal(specials(toad).length, 0); turn(toad);
natural(toad, 'Bite', 'attack', [20, 4], { swallow: true, swallowSize: 'Medium' });
natural(toad, 'Bite', 'damage', [1, 2, 3, 4]); assert.equal(current(toad).history[0].total, 12, 'Swallow includes both printed Bite damage types and their critical dice');
assert.equal(specials(toad)[0].formula, '3d6');
turn(toad); natural(toad, 'Bite', 'damage', [2, 3], { target: 'Second target' });
assert.throws(() => natural(toad, 'Bite', 'attack', [10, 12], { target: 'Second target', swallow: true, swallowSize: 'Small' }), /already has a swallowed/);
toad.act({ ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
assert.equal(specials(toad)[0].status, 'active', 'incapacity alone does not stop digestion or end this form');
const immuneGulp = fixture(); immuneGulp.act(transform('giant-frog')); natural(immuneGulp, 'Bite', 'damage', [3], { restrainedImmune: true }); turn(immuneGulp);
natural(immuneGulp, 'Bite', 'attack', [10], { swallow: true, swallowSize: 'Tiny', swallowBlindImmune: true }); natural(immuneGulp, 'Bite', 'damage', [3]);
assert.deepEqual([specials(immuneGulp)[0].blinded, specials(immuneGulp)[0].restrained], [false, false], 'Swallow respects declared blindness immunity and the held target’s restraint immunity');

const wind = fixture(10); wind.act(transform('air-elemental'));
assert.throws(() => wind.act({ ability: 'wild-shape-area', shapeId: current(wind).classState.druid.shape!.id, kind: 'whirlwind', targets: [{ target: 'Guard', size: 'Medium', inSpace: true }, { target: ' guard ', size: 'Large', inSpace: true }] }), /distinct label/);
wind.act({ ability: 'wild-shape-area', shapeId: current(wind).classState.druid.shape!.id, kind: 'whirlwind', targets: ['A', 'B', 'C'].map(target => ({ target, size: 'Huge', inSpace: true })), damageRolls: [3, 4, 5] });
assert.deepEqual(specials(wind).map(e => e.initial!.raw), [14, 14, 14]); assert.ok(current(wind).classState.attacks.normalUsed);
const [windA, windB, windC] = specials(wind).map(e => e.id);
wind.act({ ability: 'wild-shape-special-save', id: windA, rolls: [20], bonus: -10, proneImmune: true });
assert.equal(specials(wind)[0].check!.passed, false, 'natural 20 is not automatic success on this STR save');
assert.equal(specials(wind)[0].prone, false);
wind.act({ ability: 'wild-shape-special-save', id: windB, outcome: 'passed', resistant: true });
assert.equal(specials(wind)[1].result!.total, 3, 'half the shared base damage, then apply resistance with rounding');
assert.equal(specials(wind)[1].result!.id, current(wind).history[0].id, 'damage receipt is bound to the resolution request, not the source target ID');
assert.equal(new Set(current(wind).history.map(r => r.id)).size, current(wind).history.length, 'save dice and damage have separate history IDs');
applySpecial(wind, windA);
wind.act({ ability: 'wild-shape-whirlwind-impact', id: windA, kind: 'object', distance: 20, direction: 'North', damageRolls: [3, 4], resistant: true });
assert.equal(specials(wind)[0].impact!.result!.total, 3);
assert.throws(() => wind.act({ ability: 'wild-shape-whirlwind-impact', id: windA, kind: 'none', distance: 0, direction: 'None' }), /one collision/);
assert.throws(() => wind.act({ ability: 'wild-shape-area', shapeId: current(wind).classState.druid.shape!.id, kind: 'whirlwind', targets: [{ target: 'D', size: 'Tiny', inSpace: true }] }), /recharge/);
turn(wind); wind.act({ ability: 'wild-shape-recharge', shapeId: current(wind).classState.druid.shape!.id, actionId: formAction(wind, 'Whirlwind').id, roll: 3 });
assert.throws(() => wind.act({ ability: 'wild-shape-recharge', shapeId: current(wind).classState.druid.shape!.id, actionId: formAction(wind, 'Whirlwind').id, roll: 4 }), /once at the start/);
turn(wind); wind.act({ ability: 'wild-shape-recharge', shapeId: current(wind).classState.druid.shape!.id, actionId: formAction(wind, 'Whirlwind').id, roll: 4 });
assert.equal(Object.keys(current(wind).classState.druid.shape!.spentActions).length, 0);
wind.act({ ability: 'end-wild-shape' }); wind.act({ ability: 'wild-shape-special-save', id: windC, outcome: 'failed' }); applySpecial(wind, windC);
wind.act({ ability: 'wild-shape-whirlwind-impact', id: windC, kind: 'creature', target: 'Bystander', distance: 20, direction: 'West', damageRolls: [6, 6], rolls: [12], bonus: 1 });
assert.deepEqual([specials(wind)[2].result!.total, specials(wind)[2].impact!.result!.raw, specials(wind)[2].impact!.result!.total, specials(wind)[2].impact!.prone], [14, 12, 0, false]);
const windProneId = specials(wind)[2].proneId!;
assert.equal(targetEffects(wind).find(e => e.id === windProneId)!.status, 'active', 'knockdown outlives the finished Whirlwind receipt');
applySpecial(wind, windC); assert.equal(targetEffects(wind).find(e => e.id === windProneId)!.applied, true);
wind.act({ ability: 'wild-shape-target-end', id: windProneId, reason: 'stood-up' });
assert.equal(targetEffects(wind).find(e => e.id === windProneId)!.status, 'ended');
assert.equal(wind.runtime.currentHp, 21);

const water = fixture(10); water.act(transform('water-elemental'));
water.act({ ability: 'wild-shape-area', shapeId: current(water).classState.druid.shape!.id, kind: 'whelm', damageRolls: [3, 4], targets: [
  { target: 'Large', size: 'Large', inSpace: true }, { target: 'Small', size: 'Small', inSpace: true }, { target: 'Medium', size: 'Medium', inSpace: true },
  { target: 'Huge', size: 'Huge', inSpace: true }, { target: 'Saved', size: 'Medium', inSpace: true }, { target: 'Immune', size: 'Small', inSpace: true },
] });
const waterIds = Object.fromEntries(specials(water).map(e => [e.target, e.id]));
for (const target of ['Large', 'Small', 'Medium', 'Huge', 'Immune']) {
  water.act({ ability: 'wild-shape-special-save', id: waterIds[target], outcome: 'failed', grappleImmune: target === 'Immune', waterBreathing: target === 'Medium', restrainedImmune: target === 'Medium' }); applySpecial(water, waterIds[target]);
}
water.act({ ability: 'wild-shape-special-save', id: waterIds.Saved, rolls: [15] });
assert.equal(specials(water).find(e => e.target === 'Saved')!.result!.total, 0); assert.equal(specials(water).find(e => e.target === 'Saved')!.reason, 'pushed-out');
assert.equal(specials(water).find(e => e.target === 'Huge')!.status, 'ended'); assert.equal(specials(water).find(e => e.target === 'Immune')!.result!.total, 11);
water.act({ ability: 'wild-shape-whelm-capture', id: waterIds.Small, capture: true });
water.act({ ability: 'wild-shape-whelm-capture', id: waterIds.Medium, capture: true });
assert.throws(() => water.act({ ability: 'wild-shape-whelm-capture', id: waterIds.Large, capture: true }), /one Large/);
water.act({ ability: 'wild-shape-whelm-capture', id: waterIds.Large, capture: false });
const mediumHeld = specials(water).find(e => e.target === 'Medium')!;
assert.deepEqual([mediumHeld.waterBreathing, mediumHeld.restrained, mediumHeld.result!.applied], [true, false, true]);
applySpecial(water, waterIds.Small); applySpecial(water, waterIds.Medium); turn(water);
const crushTurn = specials(water).find(e => e.target === 'Small')!.pendingTurns[0];
assert.throws(() => water.act({ ability: 'wild-shape-whelm-escape', id: waterIds.Small, method: 'pull-strength', actionConfirmed: true, outcome: 'passed' }), /within 5 ft/);
water.act({ ability: 'wild-shape-whelm-escape', id: waterIds.Small, method: 'pull-strength', actionConfirmed: true, helperWithin5: true, rolls: [14] });
assert.equal(specials(water).find(e => e.target === 'Small')!.reason, 'pulled-out'); applySpecial(water, waterIds.Small);
water.act({ ability: 'wild-shape-special-tick', id: waterIds.Small, triggerTurn: crushTurn, damageRolls: [4, 4], immune: true });
assert.deepEqual([specials(water).find(e => e.target === 'Small')!.result!.raw, specials(water).find(e => e.target === 'Small')!.result!.total], [12, 0]);
water.act({ ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
assert.equal(specials(water).find(e => e.target === 'Medium')!.reason, 'incapacitated');
assert.equal(specials(water).find(e => e.target === 'Medium')!.pendingTurns.length, 1, 'already triggered Whelm damage survives release');

const flames = fixture(10); flames.act(transform('fire-elemental'));
natural(flames, 'Touch', 'damage', [3, 4], { target: 'Stone door', creature: false }); assert.equal(specials(flames).length, 0);
turn(flames); natural(flames, 'Touch', 'attack', [20], { target: 'Wooden door', creature: false, flammable: true });
natural(flames, 'Touch', 'damage', [1, 2, 3, 4], { target: 'Wooden door', creature: false });
assert.equal(specials(flames)[0].creature, false, 'the flammable-object choice is frozen with the attack');
assert.equal(specials(flames)[0].formula, '1d10', 'ongoing burning is not doubled by the triggering critical');
const fireShapeId = current(flames).classState.druid.shape!.id;
flames.act({ ability: 'wild-shape-fire-contact', shapeId: fireShapeId, target: 'Guard', cause: 'entered-space', confirmed: true, damageRolls: [9], resistant: true });
const guardFireId = specials(flames).find(e => e.target === 'Guard')!.id;
assert.equal(specials(flames).find(e => e.id === guardFireId)!.result!.total, 4); applySpecial(flames, guardFireId);
assert.throws(() => flames.act({ ability: 'wild-shape-fire-contact', shapeId: fireShapeId, target: ' guard ', cause: 'entered-space', confirmed: true }), /already occurred/);
flames.act({ ability: 'wild-shape-fire-contact', shapeId: fireShapeId, target: 'Contact', cause: 'touched', confirmed: true, damageRolls: [7] });
assert.equal(specials(flames).find(e => e.target === 'Contact')!.status, 'ended');
assert.throws(() => flames.act({ ability: 'wild-shape-special-tick', id: guardFireId, triggerTurn: current(flames).classState.turn, targetTurnConfirmed: true }), /outside your own turn/);
flames.act({ ability: 'next-turn' }); const guardTurn = current(flames).classState.turn;
flames.act({ ability: 'wild-shape-special-tick', id: guardFireId, triggerTurn: guardTurn, targetTurnConfirmed: true, damageRolls: [8] }); applySpecial(flames, guardFireId);
assert.throws(() => flames.act({ ability: 'wild-shape-special-tick', id: guardFireId, triggerTurn: guardTurn, targetTurnConfirmed: true }), /once per recorded turn/);
flames.act({ ability: 'start-own-turn' }); flames.act({ ability: 'end-wild-shape' });
assert.equal(specials(flames).find(e => e.id === guardFireId)!.status, 'active', 'fire persists independently of its original form');
flames.act({ ability: 'next-turn' }); flames.act({ ability: 'wild-shape-special-tick', id: guardFireId, triggerTurn: current(flames).classState.turn, targetTurnConfirmed: true, damageRolls: [10], immune: true });
assert.equal(specials(flames).find(e => e.id === guardFireId)!.result!.total, 0); applySpecial(flames, guardFireId);
assert.throws(() => flames.act({ ability: 'wild-shape-special-end', id: guardFireId, reason: 'doused' }), /use an action/);
flames.act({ ability: 'wild-shape-special-end', id: guardFireId, reason: 'doused', actionConfirmed: true });
assert.equal(specials(flames).find(e => e.id === guardFireId)!.result!.applied, true);
applySpecial(flames, guardFireId); flames.act({ ability: 'close-wild-shape-special', id: guardFireId });
assert.equal(flames.runtime.currentHp, 21);
console.log('Druid special rules: Swallow size/grapple/action/critical gates, source-turn debts, Whelm capacity/escape/air rules, shared Whirlwind saves and collisions, Fire Form entry guards, independent burning and damage confirmations passed');
const freezing = fixture(10); freezing.act(transform('water-elemental'));
freezing.act({ ability: 'receive-damage', amount: 1, damageType: 'cold', immune: true });
assert.equal(current(freezing).classState.druid.shape!.freeze, null);
freezing.act({ ability: 'receive-damage', amount: 2, damageType: 'cold' });
assert.deepEqual([druidMovement(freezing.character)!.walk, druidMovement(freezing.character)!.swim], [10, 70]);
freezing.act({ ability: 'receive-damage', amount: 1, damageType: 'cold' });
assert.equal(druidMovement(freezing.character)!.walk, 10, 'Repeated cold refreshes, without stacking speed loss');
freezing.act({ ability: 'next-turn' }); assert.ok(current(freezing).classState.druid.shape!.freeze);
freezing.act({ ability: 'start-own-turn' }); assert.ok(current(freezing).classState.druid.shape!.freeze);
freezing.act({ ability: 'next-turn' }); assert.equal(current(freezing).classState.druid.shape!.freeze, null);
freezing.act({ ability: 'receive-damage', amount: 2, damageType: 'cold' });
freezing.act({ ability: 'start-own-turn', sameRound: true }); freezing.act({ ability: 'next-turn' });
assert.equal(current(freezing).classState.druid.shape!.freeze, null, 'A cold hit outside your turn expires at the next own-turn end');
freezing.act({ ability: 'receive-damage', amount: 999, damageType: 'cold' }); assert.equal(current(freezing).classState.druid.shape, null);

const soaked = fixture(10); soaked.act(transform('fire-elemental')); const soakedId = current(soaked).classState.druid.shape!.id;
const exposure = { ability: 'wild-shape-water', shapeId: soakedId, cause: 'moved', units: 5, confirmed: true } as const;
soaked.act({ ...exposure, resistant: true }); assert.equal(soaked.runtime.currentHp, 102); assert.equal(current(soaked).history[0].total, 0, 'Each 5-ft. movement trigger is separately resisted');
soaked.act({ ...exposure, cause: 'splashed', resistant: true }); assert.equal(soaked.runtime.currentHp, 100); assert.equal(current(soaked).history[0].total, 2);
soaked.act({ ...exposure, units: 3, immune: true }); assert.equal(soaked.runtime.currentHp, 100);
soaked.act({ ...exposure, cause: 'splashed', units: 105 }); assert.equal(soaked.runtime.currentHp, 16); assert.equal(current(soaked).classState.druid.shape, null);
assert.throws(() => soaked.act(exposure), /current Fire Elemental/);
const walked = fixture(10); walked.act(transform('fire-elemental')); walked.act({ ability: 'receive-damage', amount: 100 });
walked.act({ ...exposure, shapeId: current(walked).classState.druid.shape!.id });
assert.equal(walked.runtime.currentHp, 21, 'Remaining movement cannot trigger elemental-only damage after reversion');
assert.equal(current(walked).history[0].total, 2);

for (const [formId, radius] of [['octopus', 5], ['giant-octopus', 20]] as const) {
  const octo = fixture(10); octo.act(transform(formId)); turn(octo);
  const shapeId = current(octo).classState.druid.shape!.id;
  octo.act({ ability: 'wild-shape-ink', shapeId, underwater: true, location: 'North pool' });
  const ink = current(octo).classState.druid.inkClouds[0];
  assert.deepEqual([ink.radius, ink.remainingSeconds, current(octo).classState.attacks.normalUsed], [radius, 60, true]);
  assert.throws(() => octo.act({ ability: 'wild-shape-ink', shapeId, underwater: true, location: 'Again' }), /recharges/);
  octo.act({ ability: 'wild-shape-ink-dash', id: ink.id }); assert.ok(current(octo).classState.attacks.bonusUsed);
  assert.throws(() => octo.act({ ability: 'end-wild-shape' }), /bonus action/);
  turn(octo); assert.equal(current(octo).classState.druid.inkClouds[0].remainingSeconds, 54);
  assert.throws(() => octo.act({ ability: 'wild-shape-ink-dash', id: ink.id }), /no longer/);
  octo.act({ ability: 'end-wild-shape' }); assert.equal(current(octo).classState.druid.inkClouds[0].active, true);
  octo.act({ ability: 'wild-shape-ink-time', seconds: 54 }); assert.equal(current(octo).classState.druid.inkClouds[0].active, false);
  octo.act({ ability: 'wild-shape-trait-apply', kind: 'ink', id: ink.id }); octo.act({ ability: 'close-wild-shape-trait', kind: 'ink', id: ink.id });
}

const mosquito = fixture(10); mosquito.act(transform('stirge')); turn(mosquito);
natural(mosquito, 'Blood Drain', 'attack', [20], { target: 'Guard' });
natural(mosquito, 'Blood Drain', 'damage', [3, 4], { target: 'Guard' });
const attachment = current(mosquito).classState.druid.drains[0];
assert.equal(current(mosquito).history[0].total, 10); assert.equal(attachment.drained, 0, 'Initial piercing and ongoing HP loss are recorded separately');
assert.throws(() => natural(mosquito, 'Blood Drain', 'attack', [15], { target: 'Other' }), /attached stirge/);
mosquito.act({ ability: 'wild-shape-trait-apply', kind: 'drain', id: attachment.id }); turn(mosquito);
const firstDrainTurn = current(mosquito).classState.druid.drains[0].pendingTurns[0];
mosquito.act({ ability: 'wild-shape-drain-tick', id: attachment.id, triggerTurn: firstDrainTurn, roll: 4 });
assert.equal(current(mosquito).classState.druid.drains[0].result!.total, 7); assert.equal(current(mosquito).history[0].purpose, 'hp-loss');
assert.equal(mosquito.runtime.currentHp, 2, 'Blood loss does not heal the form');
mosquito.act({ ability: 'wild-shape-trait-apply', kind: 'drain', id: attachment.id });
assert.throws(() => mosquito.act({ ability: 'wild-shape-drain-tick', id: attachment.id, triggerTurn: firstDrainTurn, roll: 4 }), /oldest/);
turn(mosquito); const owedDrainTurn = current(mosquito).classState.druid.drains[0].pendingTurns[0];
mosquito.act({ ability: 'end-wild-shape' }); assert.equal(current(mosquito).classState.druid.drains[0].attached, false);
mosquito.act({ ability: 'wild-shape-trait-apply', kind: 'drain', id: attachment.id });
mosquito.act({ ability: 'wild-shape-drain-tick', id: attachment.id, triggerTurn: owedDrainTurn, roll: 3 });
assert.equal(current(mosquito).classState.druid.drains[0].drained, 13, 'Owed HP loss survives reversion and is not capped to 10');
mosquito.act({ ability: 'wild-shape-trait-apply', kind: 'drain', id: attachment.id }); mosquito.act({ ability: 'close-wild-shape-trait', kind: 'drain', id: attachment.id });
assert.equal(mosquito.runtime.currentHp, 21);
console.log('Druid traits: cold Freeze timing/nonstacking/immunity, water damage/resistance/overflow, Ink Cloud sizes/action/bonus/recharge/time/reversion, Blood Drain critical/HP loss/attachment/debt passed');
// Natural weapons use the same finite Attack action and reaction as the rest of the board.
const economy = fixture(); economy.act(transform('brown-bear'));
assert.throws(() => natural(economy, 'Bite', 'attack', [2, 3]), /number of physical dice/);
assert.equal(current(economy).classState.attacks.normalUsed, false, 'Invalid dice do not spend an action');
natural(economy, 'Bite', 'attack', [20]);
const paid = current(economy).classState.druid.singleAttacks[0];
assert.deepEqual(paid.payment, { kind: 'action', id: current(economy).classState.attacks.action!.id, index: 0 });
assert.throws(() => natural(economy, 'Claws', 'damage', [2, 3]), /current attack/);
assert.throws(() => economy.act({ ability: 'sequence-strike', source: 'action', sequenceId: paid.payment!.kind === 'action' ? paid.payment!.id : '', index: 0, weaponId: 'unarmed-strike', kind: 'damage', hit: true, options: {} }), /natural weapon/);
natural(economy, 'Bite', 'damage', [2, 3]);
assert.ok(current(economy).classState.attacks.action!.strikes[0].damageId);
assert.throws(() => natural(economy, 'Claws', 'damage', [2, 3]), /already used/);
assert.throws(() => economy.act({ ability: 'wild-shape-multiattack', shapeId: current(economy).classState.druid.shape!.id, actionId: formAction(economy, 'Multiattack').id }), /not available/);
economy.act({ability:'haste-receive',caster:'Scene caster',remainingSeconds:60,willingSelfAndSpellResolved:true,concentrationMaintained:true});
natural(economy, 'Claws', 'damage', [2, 3], { source: 'haste', actionAvailable: true });
assert.equal(current(economy).classState.attacks.action!.strikes.length, 1);
assert.throws(() => natural(economy, 'Claws', 'damage', [2, 3], { source: 'haste', actionAvailable: true }), /already used/);
economy.act({ ability: 'next-turn' });
assert.throws(() => natural(economy, 'Bite', 'attack', [12]), /own turn/);
assert.throws(() => natural(economy, 'Bite', 'attack', [12], { source: 'reaction' }), /eligible opportunity/);
assert.throws(() => natural(economy, 'Bite', 'attack', [12], { source: 'reaction', opportunityConfirmed: true, creature: false }), /eligible opportunity/);
natural(economy, 'Bite', 'attack', [20], { source: 'reaction', opportunityConfirmed: true });
assert.ok(current(economy).classState.reactionUsed);
assert.equal(current(economy).classState.druid.singleAttacks.at(-1)!.payment!.kind, 'reaction');
natural(economy, 'Bite', 'damage', [3, 4]);
assert.equal(current(economy).history[0].critical, true);
assert.throws(() => natural(economy, 'Claws', 'attack', [10], { source: 'reaction', opportunityConfirmed: true }), /eligible opportunity/);
const ranged = fixture(); ranged.act(transform('giant-spider')); ranged.act({ ability: 'next-turn' });
assert.throws(() => natural(ranged, 'Web', 'attack', [12], { source: 'reaction', opportunityConfirmed: true }), /one melee/);
assert.equal(current(ranged).classState.reactionUsed, false);
for (const [cls, level, feature, count] of [
  ['fighter', 5, 'extra-attack-1', 2], ['fighter', 11, 'extra-attack-2', 3],
  ['monk', 5, 'monk-extra-attack', 2], ['barbarian', 5, 'barbarian-extra-attack', 2],
  ['paladin', 5, 'paladin-extra-attack', 2], ['ranger', 5, 'ranger-extra-attack', 2],
  ['bard', 6, 'valor--extra-attack--lvl6', 2], ['bard', 6, 'swords--extra-attack--lvl6', 2],
  ['artificer', 5, 'armorer--extra-attack--lvl5', 2], ['artificer', 5, 'battle-smith--extra-attack--lvl5', 2], ['wizard', 6, 'bladesinging--extra-attack--lvl6', 2],
] as const) {
  const f = fixture(6, [...moon, feature], [{ class_id: cls, level }]); f.act(transform('brown-bear'));
  for (let i = 0; i < count; i++) natural(f, 'Bite', 'damage', [3]);
  assert.equal(current(f).classState.attacks.action!.strikes.length, count, `${cls} actual Extra Attack count`);
  assert.throws(() => natural(f, 'Bite', 'damage', [3]), /already used/);
}
const hybrid = fixture(6, [...moon, 'extra-attack-1', 'monk-extra-attack', 'action-surge-1-use'], [{ class_id: 'fighter', level: 5 }, { class_id: 'monk', level: 5 }]);
hybrid.act(transform('brown-bear')); turn(hybrid);
natural(hybrid, 'Bite', 'damage', [3]); assert.equal(current(hybrid).classState.attacks.action!.strikes.length, 2, 'Extra Attack features do not stack');
hybrid.act({ ability: 'end-wild-shape' });
let shared = current(hybrid).classState.attacks.action!;
hybrid.act({ ability: 'sequence-maneuver', sequenceId: shared.id, index: 1, maneuver: 'shove', targetSize:'Large', target: 'Ogre', outcome: 'success', resolvedAtTable: true });
assert.ok(current(hybrid).classState.attacks.completedAction, 'Remaining strikes survive a form change and share the same action');
turn(hybrid); hybrid.act(transform('brown-bear')); natural(hybrid, 'Bite', 'attack', [12]);
shared = current(hybrid).classState.attacks.action!;
hybrid.act({ ability: 'finish-attack-action', sequenceId: shared.id });
assert.equal(current(hybrid).classState.druid.singleAttacks.filter(a => !a.damageId).length, 0, 'Forgoing the shared action closes its pending natural hit');
hybrid.act({ ability: 'action-surge' }); natural(hybrid, 'Claws', 'damage', [2, 3], { source: 'surge' });
natural(hybrid, 'Bite', 'damage', [3], { source: 'surge' });
assert.equal(hybrid.runtime.featureResources['rule:fighter:action-surge'].used, 1);
assert.throws(() => natural(hybrid, 'Bite', 'damage', [3], { source: 'surge' }), /Action Surge/);
turn(hybrid); natural(hybrid, 'Bite', 'attack', [12]);
hybrid.act({ ability: 'receive-damage', amount: 34 });
shared = current(hybrid).classState.attacks.action!;
assert.equal(shared.strikes[0].outcome, 'skipped'); assert.equal(shared.strikes[1].damageId, null);
assert.equal(current(hybrid).classState.druid.singleAttacks.length, 0, 'A lost form cannot resolve its old pending hit');
assert.equal(current(hybrid).classState.attacks.normalUsed, true, 'Losing a form never refunds the action');
console.log('Druid action economy: finite shared strikes, actual multiclass Extra Attack matrix/nonstacking, Haste/Surge, melee-only opportunity reaction, paid critical continuation, rollback, forgo and form-change bindings passed');
for (const [traitName, flag] of [['Pack Tactics', 'packTactics'], ['Blood Frenzy', 'bloodFrenzy']] as const) {
  const rows = rules.exec('SELECT form_json FROM wild_shape_forms')[0].values;
  const forms = rows.map(row => JSON.parse(String(row[0]))).filter(form => form.traits.some((t: { name: string }) => t.name === traitName));
  assert.equal(forms.length, flag === 'packTactics' ? 12 : 3);
  for (const form of forms) {
    const f = fixture(18); f.act(transform(form.id));
    const a = form.actions.find((a: { descriptionEn: string; attackBonus?: number }) => a.attackBonus !== undefined && a.descriptionEn.startsWith('Melee'));
    assert.ok(a);
    const advantaged = natural(f, a.nameEn, 'attack', [2, 16], { [flag]: true });
    assert.equal(advantaged.combat.history[0].mode, 'advantage'); assert.equal(advantaged.combat.history[0].total, 16 + a.attackBonus);
    turn(f);
    assert.equal(natural(f, a.nameEn, 'attack', [6], { [flag]: true, mode: 'disadvantage' }).combat.history[0].mode, 'normal', 'Form advantage cancels disadvantage');
  }
}
const fakePack = fixture(); fakePack.act(transform('brown-bear'));
assert.throws(() => natural(fakePack, 'Bite', 'attack', [2, 12], { packTactics: true }), /qualifying creature/);
const packObject = fixture(); packObject.act(transform('wolf'));
assert.throws(() => natural(packObject, 'Bite', 'attack', [2, 12], { packTactics: true, creature: false }), /qualifying creature/);
assert.equal(current(packObject).classState.attacks.normalUsed, false);
const siege = fixture(10); siege.act(transform('earth-elemental'));
const objectDamage = natural(siege, 'Slam', 'damage', [3, 4], { target: 'Gate', creature: false }).combat.history[0];
assert.deepEqual([objectDamage.total, objectDamage.rows[0].dice, objectDamage.rows[0].bonus, objectDamage.formula], [24, [3, 4], 5, '2 × (2d8+5)']);
turn(siege); natural(siege, 'Slam', 'attack', [20], { target: 'Gate', creature: false });
const siegeCritical = natural(siege, 'Slam', 'damage', [1, 2, 3, 4], { target: 'Gate', creature: true }).combat.history[0];
assert.deepEqual([siegeCritical.total, siegeCritical.critical, siegeCritical.formula], [30, true, '2 × (4d8+5)'], 'Frozen object choice doubles the entire critical damage, not the dice count again');
turn(siege); assert.equal(natural(siege, 'Slam', 'damage', [3, 4]).combat.history[0].total, 12);
const relentless = fixture(); relentless.act(transform('boar')); relentless.act({ ability: 'receive-damage', amount: 10 });
relentless.act({ ability: 'receive-damage', amount: 14, resistant: true });
assert.equal(relentless.runtime.currentHp, 1); assert.equal(current(relentless).classState.druid.shape!.relentlessUsed, true);
assert.match(current(relentless).classState.events[0].summaryEn, /Relentless/);
relentless.act({ ability: 'extend-wild-shape' }); assert.equal(current(relentless).classState.druid.shape!.relentlessUsed, true);
relentless.act({ ability: 'receive-damage', amount: 2 }); assert.equal(relentless.runtime.currentHp, 20);
const rampager = fixture(); rampager.act(transform('giant-hyena')); turn(rampager);
assert.throws(() => natural(rampager, 'Bite', 'attack', [12], { source: 'rampage' }), /unused Bite/);
natural(rampager, 'Bite', 'damage', [3, 4]); const rampageHit = current(rampager).classState.druid.rampageHits[0];
assert.throws(() => rampager.act({ ability: 'wild-shape-rampage', hitId: rampageHit.id, reducedToZero: true, movement: 26 }), /half the current speed/);
assert.equal(current(rampager).classState.attacks.bonusUsed, false);
rampager.act({ ability: 'wild-shape-rampage', hitId: rampageHit.id, reducedToZero: true, movement: 25 });
const paidRampage = current(rampager).classState.druid.rampage!;
assert.ok(current(rampager).classState.attacks.bonusUsed); assert.equal(paidRampage.limit, 25);
assert.throws(() => rampager.act({ ability: 'wild-shape-rampage', hitId: rampageHit.id, reducedToZero: true }), /bonus action/);
natural(rampager, 'Bite', 'attack', [20], { source: 'rampage', rampageId: paidRampage.id, target: 'Another ogre' });
const rampageCrit = natural(rampager, 'Bite', 'damage', [1, 2, 3, 4], { target: 'Another ogre' }).combat.history[0];
assert.equal(rampageCrit.critical, true); assert.equal(rampageCrit.total, 13);
assert.throws(() => natural(rampager, 'Bite', 'damage', [2, 3], { source: 'rampage', rampageId: paidRampage.id }), /unused Bite/);
turn(rampager); assert.equal(current(rampager).classState.druid.rampage, null);
assert.throws(() => rampager.act({ ability: 'wild-shape-rampage', hitId: rampageHit.id, reducedToZero: true }), /bonus action/);
natural(rampager, 'Bite', 'damage', [3, 4], { creature: false }); assert.equal(current(rampager).classState.druid.rampageHits.length, 0);
turn(rampager); natural(rampager, 'Bite', 'damage', [3, 4]);
rampager.act({ ability: 'apply-self-effect', name: 'Held', kind: 'other', conditions: ['grappled'] });
const heldHit = current(rampager).classState.druid.rampageHits[0];
assert.throws(() => rampager.act({ ability: 'wild-shape-rampage', hitId: heldHit.id, reducedToZero: true, movement: 1 }), /half the current speed/);
rampager.act({ ability: 'wild-shape-rampage', hitId: heldHit.id, reducedToZero: true });
assert.equal(current(rampager).classState.druid.rampage!.limit, 0);
rampager.act({ ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
assert.equal(current(rampager).classState.druid.rampage, null); assert.ok(current(rampager).classState.attacks.bonusUsed);
console.log('Form battle traits: all Pack Tactics/Blood Frenzy sources, advantage cancellation, invalid object/source rollback, Siege whole critical damage, Relentless mitigation/renewal and paid Rampage/movement/critical/expiry/incapacity passed');
function exhaust(f:ReturnType<typeof fixture>){f.act({ability:'haste-receive',caster:'Scene wizard',remainingSeconds:60,willingSelfAndSpellResolved:true,concentrationMaintained:true});f.act({ability:'haste-end',id:current(f).classState.haste![0].id,reason:'dispelled',resolvedAtTable:true});}
const tired=fixture(6);tired.act(transform('brown-bear'));turn(tired);exhaust(tired);
assert.throws(()=>tired.act({ability:'end-wild-shape'}),/Haste lethargy/);
assert.throws(()=>tired.act({ability:'combat-wild-shape-healing',pool:'regular',slotLevel:1,rolls:[4]}),/Haste lethargy/);
assert.throws(()=>tired.act({ability:'wild-shape-multiattack',shapeId:current(tired).classState.druid.shape!.id,actionId:formAction(tired,'Multiattack').id}),/Haste lethargy/);
assert.throws(()=>natural(tired,'Bite','attack',[10]),/Haste lethargy/);
natural(tired,'Bite','attack',[10],{source:'reaction',opportunityConfirmed:true});natural(tired,'Bite','damage',[3],{source:'reaction'});
const pendingMulti=fixture(6);pendingMulti.act(transform('brown-bear'));turn(pendingMulti);
const pendingSequence=pendingMulti.act({ability:'wild-shape-multiattack',shapeId:current(pendingMulti).classState.druid.shape!.id,actionId:formAction(pendingMulti,'Multiattack').id}).combat.classState.druid.sequence!;
natural(pendingMulti,'Bite','attack',[10],{sequenceId:pendingSequence.id,index:0});exhaust(pendingMulti);
natural(pendingMulti,'Bite','damage',[3],{sequenceId:pendingSequence.id,index:0});
assert.throws(()=>natural(pendingMulti,'Claws','attack',[10],{sequenceId:pendingSequence.id,index:1}),/Haste lethargy/);
assert.throws(()=>natural(pendingMulti,'Claws','damage',[3,4],{sequenceId:pendingSequence.id,index:1}),/Haste lethargy/);
pendingMulti.act({ability:'wild-shape-miss',shapeId:current(pendingMulti).classState.druid.shape!.id,sequenceId:pendingSequence.id,index:1});
const tiredWind=fixture(10);tiredWind.act(transform('air-elemental'));turn(tiredWind);exhaust(tiredWind);
assert.throws(()=>tiredWind.act({ability:'wild-shape-area',shapeId:current(tiredWind).classState.druid.shape!.id,kind:'whirlwind',targets:[{target:'Guard',size:'Medium',inSpace:true}]}),/Haste lethargy/);
const tiredInk=fixture(6);tiredInk.act(transform('giant-octopus'));turn(tiredInk);exhaust(tiredInk);
assert.throws(()=>tiredInk.act({ability:'wild-shape-ink',shapeId:current(tiredInk).classState.druid.shape!.id,location:'Pool',underwater:true}),/Haste lethargy/);
turn(tired);tired.act({ability:'next-turn'});tired.act({ability:'start-own-turn'});tired.act({ability:'end-wild-shape'});
console.log('PASS Haste form restrictions: reversion, healing, Multiattack, unpaid strikes, area actions and Ink Cloud rejected; reaction and recorded damage preserved; turn-end recovery');
rules.close(); db.close();
console.log('Druid combat: transformation gates, immutable life pools, healing dice, overflow, conditions, elemental damage, physical modifiers, spell components and Archdruid passed');
