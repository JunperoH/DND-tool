import { artificerFocusOptions } from '../shared/artificer-focus.js';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

import { automaticSpellDamage, hasSpellDamage } from '../shared/spell-damage-source.js';
import { spellSavingThrow } from '../shared/spell-save-rules.js';
import { spellSaveRepeatRule } from '../shared/spell-save-repeat.js';
import { availableSaveTriggers, spellSaveTriggers } from '../shared/spell-save-triggers.js';
import { spellCastRecordSchema } from '../shared/spell-cast-state.js';
import { recordedSpellSaveDamageRule, spellSaveDamageRule, spellSaveProfileSchema } from '../shared/spell-save-state.js';
import { openSpellRolls, resolveSpellRolls, type SpellRollSelection } from '../shared/spell-rolls.js';
import { openSpellSaves, resolveSpellSaves } from '../shared/spell-saves.js';
import { damageStagesForSession } from '../shared/spell-roll-rules.js';
import { spellStageParts } from '../shared/spell-damage-stages.js';
import { openSpellHealing } from '../shared/spell-healing.js';
import { desktopSpellSettlement } from '../server/desktop-spell-settlement.js';
import { advanceCombatTime } from '../shared/combat-time.js';
import { symbolEffects } from '../shared/spell-symbol.js';
import { isTrackedSummon } from '../shared/spell-summon-state.js';
import { isTrackedWard } from '../shared/spell-ward-state.js';
import { spellWeaponRule } from '../shared/spell-weapon-state.js';
import { faithfulHoundSpellId } from '../shared/spell-faithful-hound-options.js';
import { currentAttack } from '../shared/cleric-domain-effects.js';
import { MAGICAL_GUIDANCE } from '../shared/ability-checks.js';
import { FLASH_OF_GENIUS } from '../shared/artificer-state.js';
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
  }, ruleDb);
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: character.max_hp!, currentHp: character.current_hp!, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: character.level, hitDiceUsed: 0, spellSlotsTotal: [4, 3, 2], spellSlotsUsed: [0, 0, 0], pactSlotsTotal: 2, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return {
    get character() { return character; }, get runtime() { return runtime; }, get combat() { return readCombatState(character.combat_state_json); },
    setHp(hp: number) { runtime.currentHp = hp; character.current_hp = hp; },
    resolve(selection: ClassCombatSelection, die: (sides: number) => number = () => 2, tabletopResults?: true) {
      const command = classCombatCommandSchema.parse({ type: 'resolveClassAction', selection, tabletopResults, expectedRevision: character.revision, requestId: crypto.randomUUID() });
      const before = JSON.stringify({ character, runtime });
      let result;
      try { result = resolveClassCombat(character, runtime, command, die, rules); }
      catch (error) { assert.equal(JSON.stringify({ character, runtime }), before, 'failed resolution leaves its inputs unchanged'); throw error; }
      assert.ok(combatStateSchema.safeParse(result.combat).success);
      runtime = result.runtime;
      character = { ...character, revision: character.revision! + 1, current_hp: runtime.currentHp, temp_hp: runtime.tempHp, life_status: runtime.lifeStatus,
        combat_state_json: JSON.stringify(result.combat), spell_slots_used_json: JSON.stringify(runtime.spellSlotsUsed), pact_slots_used: runtime.pactSlotsUsed,
        feature_resources_json: JSON.stringify(runtime.featureResources) };
      return result;
    },
  };
}




const c = (cls = 'warlock', level = 5, spells = ['arms-of-hadar'], extra = {}) => fixture([{ class_id: cls, level }], [], {
  _spells: spells.map(spell_id => ({ spell_id, spellcasting_source: cls, is_prepared: 1 })), ...extra });
const session = (f: ReturnType<typeof c>) => f.combat.classState.spellRolls.at(-1)!;
const cast = (f: ReturnType<typeof c>, spellId: string, level: number, extra = {}) => {
  f.runtime.spellSlotsTotal = [4,3,3,3,3,3,3,3,3]; f.runtime.spellSlotsUsed = Array(9).fill(0);
  return f.resolve({ ability: 'cast-spell', spellId, ...(level ? { pool: 'regular' as const, slotLevel: level } : {}), ...extra });
};
const damage = (f: ReturnType<typeof c>, rolls: number[][], index = 0) => f.resolve({ ability: 'spell-roll-damage', castId: session(f).cast.id, index, rolls });

{
  const f = c();
  cast(f, 'arms-of-hadar', 1);
  const receipt = session(f).cast;
  const view = () => desktopSpellSettlement(f.character, f.combat, receipt, true);
  const preview = view().nextTableSave!;
  assert.equal(preview.index, 0);
  assert.equal(preview.profile.dc, session(f).profile.savingThrow!.dc);
  const save = { ability: 'spell-target-save', castId: receipt.id, index: preview.index, number: 1,
    tableTarget: '桌上目标', saveAbility: 'str', result: 'failed' } as const;
  assert.throws(() => f.resolve({...save, saveAbility: 'dex'}, undefined, true), /saving throw required by this spell/);
  assert.equal(f.combat.classState.spellSaves.length, 0);
  f.resolve(save, undefined, true);
  const saved = view().saves!.targets[0].saves[0];
  assert.equal(saved.result, 'failed');
  assert.equal(saved.applied, true);
  assert.equal(view().nextTableSave, undefined);
  assert.throws(() => f.resolve(save, undefined, true), /Refresh the current saving throw/);
  damage(f, [[3,4]]);
  assert.equal(session(f).instances[0].damage!.total, 7);
  assert.equal(f.runtime.spellSlotsUsed[0], 1);
  assert.equal(f.runtime.currentHp, 100);
}

{
  const defaultTarget = {targets: {targets: [{name: '桌上目标', metamagic: false}], eligibleTargets: true}};
  const base = c('wizard', 5, ['hold-person']);
  cast(base, 'hold-person', 2, defaultTarget);
  assert.equal(desktopSpellSettlement(base.character, base.combat, base.combat.classState.spellCasts[0], true).nextTableSave, undefined);

  const f = c('wizard', 5, ['hold-person']);
  cast(f, 'hold-person', 3, defaultTarget);
  const receipt = f.combat.classState.spellCasts[0];
  const view = () => desktopSpellSettlement(f.character, f.combat, receipt, true);
  assert.equal(view().nextTableSave?.index, 1);
  f.resolve({ability: 'spell-target-save', castId: receipt.id, index: 1, number: 1,
    tableTarget: '桌上目标 1', saveAbility: 'wis', result: 'failed'}, undefined, true);
  const [first, second] = view().saves!.targets;
  assert.equal(first.saves.length, 0);
  assert.equal(second.saves[0].result, 'failed');
  assert.equal(second.saves[0].applied, true);
  assert.equal(view().nextTableSave, undefined);
  assert.equal(f.runtime.spellSlotsUsed[2], 1);
}

{
  const spellId = 'ravenous-void';
  const f = c('wizard', 17, [spellId, 'detect-magic'], {
    _classes: [{ class_id: 'wizard', subclass_id: 'graviturgy', level: 17 }],
  });
  cast(f, spellId, 9, {castingClass: 'wizard'});
  const receipt = session(f).cast, castId = receipt.id;
  const view = () => desktopSpellSettlement(f.character, f.combat, receipt);
  const pull = { ability: 'spell-target-save', castId, index: 0, number: 1, saveAbility: 'str',
    result: 'passed', trigger: 'void-pull', triggerConfirmed: true } as const;
  const roll = { ability: 'spell-stage-damage', castId, index: 0, target: 'Intruder',
    stageId: 'void-contact', damageTriggered: true } as const;
  assert.equal(view().lateSaveProfile?.ability, 'str');
  f.resolve({ability: 'spell-roll-targets', castId, targets: ['Intruder'], eligibleTargets: true});
  f.resolve(pull);
  const save = view().saves!.targets[0].saves[0];
  assert.equal(save.damageRule, null);
  f.resolve({ability: 'spell-save-applied', castId, index: 0, saveId: save.id});
  assert.throws(() => f.resolve({ability: 'spell-manual-damage', castId, index: 0, effect: 'Sphere',
    damageTriggered: true, groups: [{type: 'force', amount: 1}]}), /confirmed Ravenous Void event/);
  const dice: number[] = [];
  f.resolve(roll, sides => {dice.push(sides); return 6;});
  assert.deepEqual(dice, [10, 10, 10, 10, 10]);
  const damage = session(f).instances[0].damage!;
  assert.equal(damage.total, 30);
  assert.equal(damage.stage?.save, undefined);
  assert.equal(damage.parts[0].type, 'force');
  f.resolve({ability: 'spell-roll-applied', castId, index: 0, damageId: damage.id, expectedDamageRevision: 1});
  assert.equal(view().nextDamage.length, 1);
  f.resolve({ability: 'spell-manual-next', castId, expectedCount: 1});
  const escape = {ability: 'spell-void-escape', castId, index: 0, attempt: 1, actionConfirmed: true} as const;
  f.resolve(escape, sides => {assert.equal(sides, 20); return 1;});
  assert.deepEqual(view().saves!.targets[0].voidEscape, {attempt: 1, helper: 'Intruder', total: 1, passed: false});
  assert.throws(() => f.resolve(escape), /already resolved/);
  const checkFaces = [1, 17];
  f.resolve({...escape, attempt: 2, helper: 'Ally', mode: 'advantage', bonus: 2}, () => checkFaces.shift()!);
  assert.deepEqual(view().saves!.targets[0].voidEscape, {attempt: 2, helper: 'Ally', total: 19, passed: true});
  assert.equal(f.combat.history[0].purpose, 'check');
  assert.equal(view().saves!.targets[0].saves.length, 1);
  assert.equal(f.runtime.spellSlotsUsed[8], 1);
  f.resolve({ability: 'cast-spell', spellId: 'detect-magic', castingClass: 'wizard', pool: 'regular', slotLevel: 1});
  assert.equal(view().saves!.targets[0].voidEscapeAvailable, false);
  assert.deepEqual(view().stages[0].instances[1], []);
  assert.throws(() => f.resolve({...escape, attempt: 3}), /active Ravenous Void/);
  assert.throws(() => f.resolve({...pull, number: 2}), /Ravenous Void has ended/);
  assert.throws(() => f.resolve({...roll, index: 1}), /no longer concentrating/);
}

// The reported spell gets an actual paid-cast damage record and correctly halves a successful STR save.
const hadar = c(); cast(hadar, 'arms-of-hadar', 1);
assert.equal(session(hadar).profile.parts[0].count, 2); assert.equal(session(hadar).profile.parts[0].sides, 6);
assert.equal(session(hadar).profile.parts[0].type, 'necrotic'); assert.equal(session(hadar).profile.savingThrow!.ability, 'str');
assert.equal(session(hadar).profile.savingThrow!.success, 'half'); damage(hadar, [[3,4]]);
const frozenDC = session(hadar).profile.savingThrow!.dc, castId = session(hadar).cast.id;
hadar.character.custom_ability_scores_json = '{"cha":30}';
assert.equal(desktopSpellSettlement(hadar.character, hadar.combat, session(hadar).cast).lateSaveProfile?.dc, frozenDC);
assert.throws(() => hadar.resolve({ ability: 'spell-roll-targets', castId, targets: ['Enemy','enemy'], eligibleTargets: true }), /each target/);
hadar.resolve({ ability: 'spell-roll-targets', castId, targets: ['Success','Failure'], eligibleTargets: true });
assert.equal(hadar.combat.classState.spellSaves[0].profile.dc, frozenDC);
assert.equal(desktopSpellSettlement(hadar.character, hadar.combat, session(hadar).cast).lateSaveProfile, undefined);
for (const index of [0,1]) {
  hadar.resolve({ ability: 'spell-target-save', castId, index, number: 1, saveAbility: 'str', result: index ? 'failed' : 'passed', resolvedWithRequiredMode: true });
  const save = hadar.combat.classState.spellSaves[0].targets[index].saves[0], roll = session(hadar).instances[0].damage!;
  hadar.resolve({ ability: 'spell-save-damage', castId, index, saveId: save.id, mode: 'base', groups: [{ type: 'necrotic', amount: 7 }], sourceRoll: { id: roll.id, revision: 1 }, damageUsesThisSave: true });
}
assert.equal(hadar.combat.classState.spellSaves[0].targets[0].saves[0].damage!.total, 3);
assert.equal(hadar.combat.classState.spellSaves[0].targets[1].saves[0].damage!.total, 7);
assert.equal(hadar.runtime.spellSlotsUsed[0], 1); assert.equal(hadar.runtime.currentHp, 100);
assert.equal(hadar.combat.history.find(row => row.kind === 'damage')!.rows[0].damageType, 'necrotic');
assert.throws(() => hadar.resolve({ ability: 'spell-roll-targets', castId, targets: ['Again'], eligibleTargets: true }), /already has/);
const pact = c(); cast(pact, 'arms-of-hadar', 3, { pool: 'pact' }); damage(pact, [[1,2,3,4]]);
assert.equal(session(pact).instances[0].damage!.total, 10); assert.equal(pact.runtime.pactSlotsUsed, 1); assert.equal(pact.runtime.spellSlotsUsed.every(value => value === 0), true);

// Class-neutral table loading covers actual spell and cantrip levels, including flat modifiers.
for (const [cls, id, level, count, sides, type, bonus] of [
  ['bard','dissonant-whispers',2,4,6,'psychic',0], ['sorcerer','burning-hands',3,5,6,'fire',0],
  ['cleric','finger-of-death',7,7,8,'necrotic',30], ['druid','blight',5,9,8,'necrotic',0],
  ['artificer','acid-splash',0,2,6,'acid',0], ['wizard','poison-spray',0,2,12,'poison',0],
] as const) {
  const f = c(cls,5,[id], cls === 'artificer' ? { _inventory: [{ equipment_id: 'thieves-tools', quantity: 1 }] } : {});
  const focus = cls === 'artificer' ? artificerFocusOptions(f.character)[0] : undefined;
  if (cls === 'artificer') assert.ok(focus, 'a proficient tool is available');
  cast(f,id,level,focus ? { artificerFocus: { itemKey: focus.itemKey, held: true } } : {});
  const part = session(f).profile.parts[0];
  assert.deepEqual([part.count,part.sides,part.type,part.bonus],[count,sides,type,bonus]);
  damage(f,[Array(count).fill(2)]); assert.equal(session(f).instances[0].damage!.total,count*2+bonus);
}
const whip = c('druid',11,['thorn-whip']); cast(whip,'thorn-whip',0);
whip.resolve({ ability: 'spell-roll-attack', castId: session(whip).cast.id, index: 0, target: 'Enemy', rolls: [20] });
damage(whip,[Array(6).fill(1)]); assert.equal(session(whip).instances[0].damage!.parts[0].type,'piercing');

// Mixed damage retains separate types and independently scaled formula parts.
const storm = c('wizard',9,['ice-storm']); cast(storm,'ice-storm',5);
assert.deepEqual(session(storm).profile.parts.map(p => [p.count,p.sides,p.type]),[[3,8,'bludgeoning'],[4,6,'cold']]);
assert.throws(() => damage(storm,[[1,2,3]]),/each damage part/); damage(storm,[[1,2,3],[1,2,3,4]]);
assert.equal(session(storm).instances[0].damage!.total,16);
const meteor = c('wizard',20,['meteor-swarm']); cast(meteor,'meteor-swarm',9); damage(meteor,[Array(20).fill(2),Array(20).fill(3)]);
assert.deepEqual(session(meteor).instances[0].damage!.parts.map(p => [p.type,p.total]),[['fire',40],['bludgeoning',60]]);
assert.equal(spellSavingThrow(rules.spell('ray-of-sickness')!)!.hasDamage,false,'the poison save does not negate attack damage');
assert.equal(spellSavingThrow(rules.spell('heat-metal')!)!.hasDamage,false,'the CON save concerns dropping the item');

// Complex and ongoing effects still have a persistent damage log, without inventing their dice or trigger.
for (const id of ['hunger-of-hadar','magic-missile','ice-knife','spiritual-weapon','moonbeam','chaos-bolt']) {
  const original = rules.spell(id)!; assert.ok(hasSpellDamage(original),id); assert.equal(automaticSpellDamage(original,original.level,20),null,id);
}
const ongoing = c('warlock',5,['hunger-of-hadar']); cast(ongoing,'hunger-of-hadar',3);
assert.equal(session(ongoing).profile.kind,'manual'); assert.throws(() => damage(ongoing,[[3,4]]),/manual damage/);
const event = { ability: 'spell-manual-damage' as const, castId: session(ongoing).cast.id, index: 0, effect: '触发效果'.repeat(50), damageTriggered: true as const, groups: [{ type: 'cold' as const, amount: 7 }] };
ongoing.resolve(event); assert.equal(ongoing.combat.history[0].formula,event.effect);
assert.equal(session(ongoing).instances[0].target,event.effect);
assert.equal(session(ongoing).instances[0].damage!.parts[0].dice.length,0,'a manually entered total does not invent raw dice');
assert.throws(() => ongoing.resolve(event),/not available/);
ongoing.resolve({ ability: 'spell-manual-next', castId: event.castId, expectedCount: 1 });
assert.throws(() => ongoing.resolve({ ability: 'spell-manual-next', castId: event.castId, expectedCount: 2 }),/Finish the current/);
ongoing.resolve({ ...event, index: 1, effect: 'Enemy ends its turn', groups: [{ type: 'acid', amount: 5 }] });
assert.equal(ongoing.runtime.spellSlotsUsed[2],1); assert.equal(session(ongoing).instances.length,2);
for (const id of ['cure-wounds','healing-word','sleep','color-spray','major-image','shield','silence','enhance-ability','control-weather','intellect-fortress']) assert.equal(hasSpellDamage(rules.spell(id)!),false,id);
assert.equal(automaticSpellDamage({ id:'unknown',level:1,duration:'Instantaneous',damage_json:'{bad' },1,1),null);

const rollPhase = (f: ReturnType<typeof c>, index: number, stageId: string, target = 'Target', die = (sides: number) => Math.min(sides, 3)) =>
  f.resolve({ ability: 'spell-stage-damage', castId: session(f).cast.id, index, stageId, target, damageTriggered: true }, die);
const nextPhase = (f: ReturnType<typeof c>) => f.resolve({ ability: 'spell-manual-next', castId: session(f).cast.id, expectedCount: session(f).instances.length });
const missedArrow = c('wizard', 9, ['acid-arrow']); cast(missedArrow, 'acid-arrow', 4);
rollPhase(missedArrow, 0, 'miss');
assert.equal(session(missedArrow).instances[0].damage?.total, 9);
assert.throws(() => nextPhase(missedArrow), /no remaining damage phase/);
const landedArrow = c('wizard', 9, ['acid-arrow']); cast(landedArrow, 'acid-arrow', 4);
assert.throws(() => rollPhase(landedArrow, 0, 'linger'), /available damage trigger/);
rollPhase(landedArrow, 0, 'hit'); nextPhase(landedArrow);
assert.throws(() => rollPhase(landedArrow, 1, 'linger', 'Wrong Target'), /available damage trigger/);
rollPhase(landedArrow, 1, 'linger');
assert.deepEqual(session(landedArrow).instances.map(instance => instance.damage?.total), [18, 12]);
assert.equal(landedArrow.runtime.spellSlotsUsed[3], 1);

const chaos = c('sorcerer', 5, ['chaos-bolt']); cast(chaos, 'chaos-bolt', 1);
rollPhase(chaos, 0, 'hit'); nextPhase(chaos);
assert.throws(() => rollPhase(chaos, 1, 'hit', 'target'), /available damage trigger/);
const results = [2, 3, 4]; rollPhase(chaos, 1, 'hit', 'Other target', () => results.shift()!);
assert.throws(() => nextPhase(chaos), /damage type first/);
const chaosDamage = session(chaos).instances[1].damage!;
const chooseChaos = { ability: 'spell-stage-chaos-type', castId: session(chaos).cast.id, index: 1,
  damageId: chaosDamage.id, expectedDamageRevision: chaosDamage.revision } as const;
assert.throws(() => chaos.resolve({ ...chooseChaos, damageType: 'thunder' }), /two base d8/);
chaos.resolve({ ...chooseChaos, damageType: 'fire' });
assert.ok(session(chaos).instances[1].damage?.parts.every(part => part.type === 'fire'));
assert.throws(() => nextPhase(chaos), /no remaining damage phase/);

const wall = c('wizard', 17, ['wall-of-ice']); cast(wall, 'wall-of-ice', 7);
const wallId = session(wall).cast.id;
wall.resolve({ ability: 'spell-roll-targets', castId: wallId, targets: ['Target'], eligibleTargets: true });
rollPhase(wall, 0, 'appears'); nextPhase(wall);
wall.resolve({ ability: 'spell-target-save', castId: wallId, index: 0, number: 1, saveAbility: 'con', result: 'passed' });
const wallSaveId = wall.combat.classState.spellSaves[0].targets[0].saves[0].id;
function assignWallDamage(index: number) {
  const damage = session(wall).instances[index].damage!;
  wall.resolve({ ability: 'spell-save-damage', castId: wallId, index: 0, saveId: wallSaveId, mode: 'base', damageUsesThisSave: true,
    groups: [{ type: 'cold', amount: damage.total }], sourceRoll: { id: damage.id, revision: damage.revision } });
}
assert.throws(() => assignWallDamage(0), /different saving throw or target/);
rollPhase(wall, 1, 'mist'); assignWallDamage(1);
assert.equal(wall.combat.classState.spellSaves[0].targets[0].saves[0].damage?.total, 9);

const quake = c('druid', 17, ['earthquake']); cast(quake, 'earthquake', 8);
const quakeId = session(quake).cast.id;
quake.resolve({ability: 'spell-roll-targets', castId: quakeId, targets: ['Target'], eligibleTargets: true});
const quakeSave = (trigger: 'tremor' | 'collapse', number: number) => quake.resolve({
  ability: 'spell-target-save', castId: quakeId, index: 0, number, trigger, triggerConfirmed: true,
  saveAbility: 'dex', result: 'failed',
});
const quakeResult = () => quake.combat.classState.spellSaves[0].targets[0].saves.at(-1)!;
const quakeApply = () => quake.resolve({ability: 'spell-save-applied', castId: quakeId, index: 0, saveId: quakeResult().id});
quakeSave('tremor', 1);
assert.throws(() => rollPhase(quake, 0, 'collapse'), /does not match/, 'ground tremor and a collapsing structure are distinct Dex saves');
quakeApply();
quakeSave('collapse', 2);
rollPhase(quake, 0, 'collapse');
const fall = session(quake).instances[0].damage!;
assert.equal(fall.stage?.save?.id, quakeResult().id);
assert.equal(fall.stage?.save?.trigger, 'collapse');
const rubble = (saveId: string) => quake.resolve({ability: 'spell-save-damage', castId: quakeId, index: 0, saveId,
  mode: 'base', damageUsesThisSave: true, sourceRoll: {id: fall.id, revision: fall.revision},
  groups: [{type: 'bludgeoning', amount: fall.total}]});
rubble(quakeResult().id);
assert.equal(quakeResult().damage?.total, 15);
quakeApply();
quakeSave('collapse', 3);
assert.throws(() => rubble(quakeResult().id), /different saving throw or target/, 'a later collapse needs its own damage result');

// Old paid casts can be restored once, without recharging. A deliberate close cannot reset their rerolls.
const legacy = c(); cast(legacy,'arms-of-hadar',2); const old = legacy.combat, receipt = old.classState.spellCasts[0];
old.classState.spellRolls=[]; receipt.rollsOpened=false; legacy.character.combat_state_json=JSON.stringify(old);
legacy.resolve({ ability: 'resume-spell-rolls', castId: receipt.id });
assert.equal(session(legacy).profile.parts[0].count,3); assert.equal(session(legacy).profile.recovered,true); assert.equal(legacy.runtime.spellSlotsUsed[1],1);
assert.throws(() => legacy.resolve({ ability: 'resume-spell-rolls', castId: receipt.id }),/cannot open another/);
legacy.resolve({ ability: 'close-spell-rolls', castId: receipt.id, resolvedOrCancelled: true });
assert.throws(() => legacy.resolve({ ability: 'resume-spell-rolls', castId: receipt.id }),/cannot open another/);

// Installed expansion formulas retain their real upcast behavior; more targets need not mean more dice.
for (const [id,slot,count,sides] of [['catapult',3,5,8],['mind-spike',9,10,8],['raulothim-psychic-lance',9,12,6],['tasha-mind-whip',9,3,6],['earth-tremor',9,9,6],['tidal-wave',9,4,8],['psychic-scream',9,14,6]] as const) {
  const f=c('sorcerer',20,[id]); cast(f,id,slot); assert.deepEqual([session(f).profile.parts[0].count,session(f).profile.parts[0].sides],[count,sides],id);
}
for (const [level,count] of [[1,1],[5,2],[11,3],[17,4]] as const) {
  for (const [id,sides] of [['primal-savagery',10],['frostbite',6],['word-of-radiance',6],['sword-burst',6]] as const) {
    const f=c(id === 'primal-savagery' ? 'druid' : id === 'word-of-radiance' ? 'cleric' : 'sorcerer',level,[id]); cast(f,id,0); assert.deepEqual([session(f).profile.parts[0].count,session(f).profile.parts[0].sides],[count,sides]);
  }
}
const barrage=c('ranger',9,['conjure-barrage']); cast(barrage,'conjure-barrage',3);
assert.throws(() => damage(barrage,[[1,2,3]]),/Choose this spell/);
barrage.resolve({ability:'spell-roll-damage',castId:session(barrage).cast.id,index:0,damageType:'slashing',rolls:[[1,2,3]]});
assert.equal(session(barrage).instances[0].damage!.parts[0].type,'slashing');
for (const [id,slot,rolls] of [['lightning-lure',0,[[2,3]]],['freezing-sphere',8,[Array(12).fill(2)]]] as const) {
  const f=c('sorcerer',5,[id]); cast(f,id,slot);
  assert.throws(() => f.resolve({ability:'spell-roll-damage',castId:session(f).cast.id,index:0}),/damage trigger/);
  f.resolve({ability:'spell-roll-damage',castId:session(f).cast.id,index:0,triggerConfirmed:true,rolls:rolls.map(values => [...values])});
  assert.equal(f.runtime.spellSlotsUsed.filter(value => value>0).length,slot?1:0);
}
const empowered=c('sorcerer',20,['ice-storm'],{_features:['font-of-magic','metamagic-1','metamagic-empowered-spell','tcoe2020--sorcerer-metamagic-transmuted-spell'].map(feature_id=>({feature_id,name:feature_id})),
  _rule_choices:['metamagic-empowered-spell','tcoe2020--sorcerer-metamagic-transmuted-spell'].map(option_id=>({choice_id:'choice--core--metamagic--3',owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',option_type:'class_feature',option_id,level:3}))});
cast(empowered,'ice-storm',4,{metamagic:'transmuted',damageConversion:{from:'cold',to:'fire'}}); damage(empowered,[[1,1],[1,1,1,1]]);
assert.deepEqual(session(empowered).profile.parts.map(part=>part.type),['bludgeoning','fire']);
const mixedDamage=session(empowered).instances[0].damage!;
empowered.resolve({ability:'spell-empower',castId:session(empowered).cast.id,index:0,damageId:mixedDamage.id,expectedDamageRevision:1,dice:[{part:1,die:0}],rolls:[6]});
assert.equal(session(empowered).instances[0].damage!.total,11);
assert.equal(empowered.runtime.featureResources['rule:sorcerer:font-of-magic'].used,2);

// Verify which saving throws can change damage, using the installed spell text and metadata.
for (const id of ['fizban-platinum-shield', 'heroes-feast']) assert.equal(spellSavingThrow(rules.spell(id)!), null, id);
for (const [id, ability, success] of [
  ['enlarge-reduce', 'con', null], ['investiture-of-stone', 'dex', null],
  ['vitriolic-sphere', 'dex', 'half'], ['wall-of-ice', 'con', 'half'],
  ['storm-of-vengeance', 'dex', 'half'], ['storm-of-vengeance', 'con', 'none'],
  ['synaptic-static', 'con', null], ['whirlwind', 'str', null], ['prismatic-wall', 'con', null],
] as const) {
  const profile = spellSaveProfileSchema.parse({ ...spellSavingThrow(rules.spell(id)!), dc: 15, castingAbility: 'cha' });
  assert.equal(spellSaveDamageRule(profile, ability)?.success ?? null, success, id);
}
const synaptic = spellSaveProfileSchema.parse({ ...spellSavingThrow(rules.spell('synaptic-static')!), dc: 15, castingAbility: 'cha' });
assert.equal(spellSaveDamageRule(synaptic, 'int', 1)?.success, 'half');
assert.equal(spellSaveDamageRule(synaptic, 'int', 2), null);

// Exercise settlement for every installed spell with a paid-cast fixture. Casting costs,
// class access and the full V4 interaction are tested separately above and in the UI suite.
const catalog = queryAll(ruleDb, 'SELECT * FROM spells ORDER BY id') as unknown as SpellData[];
const actor = c('sorcerer', 20, []);
const counts = { attack: 0, save: 0, manual: 0, noDamage: 0 };
let checkedStageRolls = 0;
let checkedApplications = 0;
const repeatCoverage = { spells: 0, checks: 0, triggers: 0 };
const saveMismatches = new Set<string>();
const die = (sides: number) => Math.min(3, sides);
const fixturePath = process.env.DND_FLUTTER_SPELL_FIXTURE;
const nativeCases: { spellId: string; phase: string; cast: ReturnType<typeof desktopSpellSettlement>; index?: number; target?: string; units?: number; type?: string }[] = [];
const recordNative = (entry: typeof nativeCases[number]) => nativeCases.push(structuredClone(entry));

{
  const spellId = 'nathair-mischief';
  const f = c('bard', 5, [spellId, 'detect-magic']);
  f.character.combat_state_json = JSON.stringify({...f.combat, turnMode: 'tracked'});
  cast(f, spellId, 2, {castingClass: 'bard'});
  const receipt = f.combat.classState.spellCasts.at(-1)!;
  const castId = receipt.id;
  const view = () => desktopSpellSettlement(f.character, f.combat, receipt);
  const area = () => view().saves!.nathair!;
  const snapshot = (phase: string, type?: string) => {
    if (fixturePath) recordNative({spellId, phase, cast: view(), index: 0, type});
  };
  const roll = (number: number, face: number, event: Extract<ClassCombatSelection, {ability: 'spell-nathair-pulse'}>['event']) =>
    f.resolve({ability: 'spell-nathair-pulse', castId, number, event}, sides => { assert.equal(sides, 4); return face; });
  const target = (number: number, name: string, inCube = true) =>
    f.resolve({ability: 'spell-nathair-target', castId, number, name, inCube, confirmed: true});
  const save = (areaPulse: number, saveAbility: 'wis' | 'dex', result: 'passed' | 'failed', index = 0) =>
    f.resolve({ability: 'spell-target-save', castId, index, areaPulse, saveAbility, result,
      number: view().saves!.targets[index].nextNumber}, sides => {assert.equal(sides, 8); return 6;});
  const apply = (index = 0) => f.resolve({ability: 'spell-save-applied', castId, index, saveId: view().saves!.targets[index].saves.at(-1)!.id});
  const nextTurn = () => {
    f.resolve({ability: 'next-turn'});
    f.resolve({ability: 'start-own-turn'});
  };
  const stay = {kind: 'stay', turnStarted: true} as const;
  const place = {kind: 'place', center: 'North gate', visibleInRange: true} as const;
  assert.equal(view().saves?.targets.length, 0);
  assert.equal(area().canRoll, true);
  snapshot('nathair-place');
  roll(1, 1, place);
  assert.equal(area().effect?.id, 'pie');
  assert.equal(area().canRoll, false);
  assert.throws(() => roll(1, 2, place), /current area saves/);
  snapshot('nathair-register');
  target(1, 'Scout');
  assert.throws(() => target(1, 'scout'), /already recorded/);
  target(1, 'Sentry');
  target(1, 'Sentry', false);
  assert.equal(view().saves!.targets[1].issue, 'nathair-pulse-needed');
  assert.deepEqual(view().saves!.targets[0].triggers.map(phase => phase.id), ['pie']);
  snapshot('target-trigger', 'pie');
  assert.throws(() => save(1, 'dex', 'passed'), /available spell trigger/);
  save(1, 'wis', 'failed');
  assert.throws(() => target(1, 'Scout', false), /without a recorded save/);
  nextTurn();
  assert.throws(() => roll(2, 2, stay), /current area saves/);
  apply();
  snapshot('nathair-move');
  assert.throws(() => roll(2, 2, {kind: 'move', center: 'East stair', feet: 11, turnStarted: true}));
  roll(2, 2, {kind: 'move', center: 'East stair', feet: 10, turnStarted: true});
  assert.equal(area().pulse?.center, 'East stair');
  assert.equal(area().pulse?.movement, 10);
  assert.equal(view().saves!.targets[0].issue, 'nathair-pulse-needed');
  assert.throws(() => target(1, 'Scout'), /current Mischievous Surge/);
  target(2, 'Scout');
  assert.throws(() => save(1, 'dex', 'passed'), /current Mischievous Surge/);
  snapshot('target-trigger', 'flowers');
  save(2, 'dex', 'passed');
  apply();
  nextTurn();
  roll(3, 3, stay);
  assert.equal(area().pulse?.center, 'East stair');
  target(3, 'Scout');
  snapshot('target-trigger', 'giggling');
  save(3, 'wis', 'failed');
  assert.deepEqual(view().saves!.targets[0].saves.at(-1)?.triggerReceipt?.direction, {face: 6, label: ['西南', 'Southwest']});
  snapshot('nathair-direction');
  apply();
  nextTurn();
  roll(4, 4, stay);
  assert.equal(area().effect?.id, 'molasses');
  assert.equal(area().canRegister, false);
  assert.throws(() => target(4, 'Scout'), /current Mischievous Surge/);
  assert.deepEqual(view().saves!.targets[0].triggers, []);
  snapshot('nathair-terrain');
  f.resolve({ability: 'cast-spell', spellId: 'detect-magic', castingClass: 'bard', pool: 'regular', slotLevel: 1});
  assert.equal(area().canRoll, false);
  assert.equal(area().canClose, true);
  assert.equal(f.runtime.spellSlotsUsed[1], 1);
  repeatCoverage.spells++;
  repeatCoverage.checks += 2;
  repeatCoverage.triggers += 3;
}

{
  const spellId = 'reality-break';
  const targets = {targets: [{name: 'Target', metamagic: false}], eligibleTargets: true};
  const caster = () => c('wizard', 17, [spellId, 'detect-magic'], {
    _classes: [{class_id: 'wizard', subclass_id: 'chronurgy', level: 17}],
  });
  const f = caster();
  assert.throws(() => cast(f, spellId, 8, {castingClass: 'wizard', targets: {...targets, targets: [...targets.targets, {name: 'Other', metamagic: false}]}}), /affects one creature/);
  cast(f, spellId, 8, {castingClass: 'wizard', targets});
  const receipt = session(f).cast, castId = receipt.id;
  const view = () => desktopSpellSettlement(f.character, f.combat, receipt);
  const snapshot = (phase: string, index = 0, type?: string) => {
    if (fixturePath) recordNative({spellId, phase, cast: view(), index, type, ...(phase.startsWith('stage:') ? {target: 'Target'} : {})});
  };
  const target = () => view().saves!.targets[0];
  const resolveTarget = (trigger: string, saveAbility: 'wis' | 'dex', result: 'failed' | 'passed' | 'immune') =>
    f.resolve({ability: 'spell-target-save', castId, index: 0, number: target().nextNumber, saveAbility, trigger, triggerConfirmed: true, result});
  const applySave = () => f.resolve({ability: 'spell-save-applied', castId, index: 0, saveId: target().saves.at(-1)!.id});
  const start = {ability: 'spell-reality-break-turn', castId, index: 0, turnStarted: true} as const;
  assert.throws(() => f.resolve({...start, number: 1}), /Finish the previous Reality Break/);
  snapshot('target-save');
  resolveTarget('break-initial', 'wis', 'failed');
  assert.throws(() => f.resolve({...start, number: 1}), /Finish the previous Reality Break/);
  applySave();
  assert.equal(target().issue, 'reality-break-wait');
  assert.throws(() => resolveTarget('break-repeat', 'wis', 'passed'), /available spell trigger/);
  assert.throws(() => f.resolve({ability: 'close-spell-rolls', castId, resolvedOrCancelled: true}), /pending results/);
  snapshot('reality-break-turn');
  repeatCoverage.spells++;
  repeatCoverage.checks++;
  repeatCoverage.triggers++;

  const expected = [
    ['psychic', 6], ['psychic', 6], ['force', 8], ['force', 8], ['force', 8],
    ['force', 10], ['force', 10], ['force', 10], ['cold', 10], ['cold', 10],
  ] as const;
  let instance = 0;
  for (const [offset, [type, count]] of expected.entries()) {
    const face = offset + 1;
    f.resolve({...start, number: face}, sides => {assert.equal(sides, 10); return face;});
    assert.equal(f.combat.history[0].total, face);
    assert.equal(target().realityBreakFlow?.turn?.face, face);
    assert.throws(() => f.resolve({...start, number: face}), /Finish the previous Reality Break/);
    assert.throws(() => resolveTarget('break-repeat', 'wis', 'passed'), /available spell trigger/);
    const turn = target().realityBreakFlow!.turn!;
    if (face >= 3 && face <= 5) {
      assert.deepEqual(view().stages, []);
      if (face === 3) snapshot('target-trigger', 0, 'break-rift');
      resolveTarget('break-rift', 'dex', face === 3 ? 'passed' : face === 4 ? 'failed' : 'immune');
      repeatCoverage.triggers++;
      if (face === 5) {
        applySave();
        assert.deepEqual(view().stages, []);
      } else assert.throws(applySave, /rift damage/);
    }
    if (face >= 6 && face <= 8) {
      assert.deepEqual(view().stages, []);
      if (face === 6) snapshot('reality-break-place');
      const placement = {ability: 'spell-reality-break-destination', castId, index: 0, turnId: turn.id,
        destination: 'East ledge', eligibleSpace: true} as const;
      f.resolve(placement);
      assert.equal(target().realityBreak?.destination, 'East ledge');
      assert.throws(() => f.resolve(placement), /current Reality Break wormhole/);
    }
    if (face !== 5) {
      const [stage] = view().stages;
      assert.equal(stage.id, `break-1-${face}`);
      assert.equal(stage.realityBreak?.saveId, face === 3 || face === 4 ? target().saves.at(-1)!.id : undefined);
      if (instance > 0 && view().nextDamage.length) f.resolve({ability: 'spell-manual-next', castId, expectedCount: instance});
      snapshot(`stage:${stage.id}`, instance);
      const request = {ability: 'spell-stage-damage', castId, index: instance, stageId: stage.id, target: 'Target', damageTriggered: true} as const;
      assert.throws(() => f.resolve({...request, target: 'Other'}), /available damage trigger/);
      f.resolve(request, sides => {assert.equal(sides, 12); return 3;});
      const damage = session(f).instances[instance].damage!;
      assert.deepEqual(damage.parts.map(part => [part.type, part.dice.length, part.sides]), [[type, count, 12]]);
      assert.equal(damage.total, count * 3);
      assert.deepEqual(view().nextDamage, []);
      const applyRoll = {ability: 'spell-roll-applied', castId, index: instance, damageId: damage.id, expectedDamageRevision: damage.revision} as const;
      if (face === 3 || face === 4) {
        const save = target().saves.at(-1)!;
        assert.throws(() => f.resolve(applyRoll), /matching target saving throw/);
        assert.equal(save.damageSourceRequired, true);
        if (face === 3) snapshot('save-damage');
        const request = {ability: 'spell-save-damage', castId, index: 0, saveId: save.id, mode: 'base', damageUsesThisSave: true,
          groups: [{type: 'force', amount: damage.total}]} as const;
        assert.throws(() => f.resolve({...request, groups: [...request.groups]}), /rolled damage/);
        f.resolve({...request, groups: [...request.groups], sourceRoll: {id: damage.id, revision: damage.revision}});
        assert.equal(target().saves.at(-1)!.damage?.total, face === 3 ? 12 : 24);
        if (face === 3) snapshot('save-apply');
        applySave();
      } else {
        if (face === 1) snapshot('damage-apply', instance);
        f.resolve(applyRoll);
      }
      checkedStageRolls++;
      checkedApplications++;
      instance++;
    }
    assert.equal(target().triggers[0].id, 'break-repeat');
    if (face === 1) {
      snapshot('reality-break-skip');
      f.resolve({ability: 'spell-reality-break-skip-save', castId, index: 0, turnId: turn.id, turnEnded: true});
      assert.equal(target().realityBreak?.endSaveSkipped, true);
    } else {
      if (face === 2) snapshot('target-trigger', 0, 'break-repeat');
      resolveTarget('break-repeat', 'wis', face === 10 ? 'passed' : 'failed');
      applySave();
      repeatCoverage.triggers++;
    }
    assert.equal(target().realityBreakFlow?.canRoll, face !== 10);
  }
  assert.equal(target().issue, 'target-ended');
  assert.equal(f.combat.concentrationCastId, null);
  snapshot('target-save-finished');
  assert.throws(() => f.resolve({...start, number: 11}), /Finish the previous Reality Break/);
  assert.equal(f.runtime.spellSlotsUsed[7], 1);

  const tabletop = caster();
  cast(tabletop, spellId, 8, {castingClass: 'wizard', targets});
  const tabletopCast = session(tabletop).cast.id;
  const tabletopTarget = () => tabletop.combat.classState.spellSaves[0].targets[0];
  const rollTabletop = (action: ClassCombatSelection, face = 3) => tabletop.resolve(action, () => face, true);
  const tabletopSave = (number: number, trigger: string, saveAbility: 'wis' | 'dex', result: 'failed' | 'passed'): ClassCombatSelection =>
    ({ability:'spell-target-save', castId:tabletopCast, index:0, number, trigger, saveAbility, result, triggerConfirmed:true});

  rollTabletop(tabletopSave(1, 'break-initial', 'wis', 'failed'));
  assert.equal(tabletopTarget().saves[0].applied, true);
  rollTabletop({...start, castId:tabletopCast, number:1});
  rollTabletop(tabletopSave(2, 'break-rift', 'dex', 'passed'));
  assert.equal(tabletopTarget().saves[1].applied, false, 'a rift save remains pending until its phase is rolled');
  rollTabletop({ability:'spell-stage-damage', castId:tabletopCast, index:0, stageId:'break-1-1', target:'Target', damageTriggered:true});
  assert.equal(tabletopTarget().saves[1].applied, true);
  assert.equal(tabletopTarget().realityBreak?.damageApplied, true);
  const rift = session(tabletop).instances[0].damage!;
  assert.equal(rift.total, 24);
  assert.equal(rift.applied, false, 'reporting a roll does not lock it for Metamagic');
  rollTabletop(tabletopSave(3, 'break-repeat', 'wis', 'passed'));
  assert.equal(tabletop.combat.concentrationCastId, null);
  assert.equal(tabletop.runtime.currentHp, 100);
  assert.ok(combatStateSchema.safeParse(f.combat).success);

  const success = caster();
  cast(success, spellId, 8, {castingClass: 'wizard'});
  const otherCast = session(success).cast;
  success.resolve({ability: 'spell-roll-targets', castId: otherCast.id, targets: ['Target'], eligibleTargets: true});
  success.resolve({ability: 'spell-target-save', castId: otherCast.id, index: 0, number: 1, saveAbility: 'wis', result: 'passed'});
  const first = success.combat.classState.spellSaves[0].targets[0].saves[0];
  success.resolve({ability: 'spell-save-applied', castId: otherCast.id, index: 0, saveId: first.id});
  assert.equal(success.combat.concentrationCastId, null);
  assert.equal(desktopSpellSettlement(success.character, success.combat, otherCast).saves!.targets[0].issue, 'target-ended');
  assert.throws(() => success.resolve({...start, castId: otherCast.id, number: 1}), /Finish the previous Reality Break/);
  repeatCoverage.checks++;

  const interrupted = caster();
  cast(interrupted, spellId, 8, {castingClass: 'wizard', targets});
  const old = interrupted.combat;
  const restored = old.classState.spellCasts.at(-1)!;
  old.classState.spellRolls = [];
  restored.rollsOpened = false;
  interrupted.character.combat_state_json = JSON.stringify(old);
  assert.equal(desktopSpellSettlement(interrupted.character, old, restored).canResumeDamage, true);
  interrupted.resolve({ability: 'resume-spell-rolls', castId: restored.id});
  const resolveOld = (selection: Omit<Extract<ClassCombatSelection, {ability: 'spell-target-save'}>, 'castId' | 'index'>) =>
    interrupted.resolve({...selection, castId: restored.id, index: 0});
  const oldTarget = () => interrupted.combat.classState.spellSaves[0].targets[0];
  resolveOld({ability: 'spell-target-save', number: 1, saveAbility: 'wis', result: 'failed'});
  interrupted.resolve({ability: 'spell-save-applied', castId: restored.id, index: 0, saveId: oldTarget().saves[0].id});
  interrupted.resolve({...start, castId: restored.id, number: 1}, () => 3);
  interrupted.resolve({ability: 'cast-spell', spellId: 'detect-magic', castingClass: 'wizard', pool: 'regular', slotLevel: 1});
  assert.throws(() => interrupted.resolve({...start, castId: restored.id, number: 2}), /Finish the previous Reality Break/);
  resolveOld({ability: 'spell-target-save', number: 2, saveAbility: 'dex', result: 'passed'});
  const pending = desktopSpellSettlement(interrupted.character, interrupted.combat, restored);
  assert.equal(pending.stages[0].save?.trigger, 'break-rift');
  interrupted.resolve({ability: 'spell-stage-damage', castId: restored.id, index: 0, stageId: pending.stages[0].id,
    target: 'Target', damageTriggered: true});
  const damage = interrupted.combat.classState.spellRolls.find(roll => roll.cast.id === restored.id)!.instances[0].damage!;
  const riftSave = oldTarget().saves.at(-1)!;
  interrupted.resolve({ability: 'spell-save-damage', castId: restored.id, index: 0, saveId: riftSave.id, damageUsesThisSave: true,
    mode: 'base', groups: [{type: 'force', amount: damage.total}], sourceRoll: {id: damage.id, revision: damage.revision}});
  interrupted.resolve({ability: 'spell-save-applied', castId: restored.id, index: 0, saveId: riftSave.id});
  assert.equal(oldTarget().saves.at(-1)?.damage?.total, damage.total / 2);
  assert.throws(() => resolveOld({ability: 'spell-target-save', number: 3, saveAbility: 'wis', result: 'roll'}), /Reality Break has ended/);
  assert.equal(interrupted.runtime.spellSlotsUsed[7], 1);
}

{
  const spellId = 'glyph-of-warding';
  const inscription = {medium: 'object', location: 'Archive chest', trigger: 'Open without the passphrase'} as const;
  const f = c('wizard', 17, [spellId, 'fireball', 'hold-person', 'scorching-ray', 'identify', 'web']);
  const stored = (id: string, slotLevel: number, targeting: 'creature' | 'area') => ({
    ...inscription, kind: 'stored' as const, spell: {spellId: id, slotLevel, targeting, castingClass: 'wizard', pool: 'regular' as const, eligibleTargeting: true as const},
  });
  const trigger = (castId: string, target: string, affected?: string[]) => f.resolve({ability: 'spell-glyph-trigger', castId, target, affected, triggerOccurred: true});
  const ward = () => f.combat.classState.spellGlyphs.at(-1)!;
  const native = () => desktopSpellSettlement(f.character, f.combat, ward().cast);
  assert.throws(() => cast(f, spellId, 3), /Choose the Glyph of Warding inscription/);
  assert.throws(() => cast(f, spellId, 3, {glyph: stored('fireball', 4, 'area')}), /no higher/);
  assert.throws(() => cast(f, spellId, 3, {glyph: stored('identify', 1, 'creature')}), /one creature or an area/);
  assert.throws(() => cast(f, spellId, 3, {glyph: stored('fireball', 3, 'creature')}), /one creature or an area/);
  f.runtime.spellSlotsTotal = [4,3,1]; f.runtime.spellSlotsUsed = [0,0,0];
  assert.throws(() => f.resolve({ability: 'cast-spell', spellId, pool: 'regular', slotLevel: 3, glyph: stored('fireball', 3, 'area')}), /spell slot/i);
  assert.equal(f.runtime.spellSlotsUsed[2], 0);
  assert.equal(f.combat.classState.spellGlyphs.length, 0);
  cast(f, spellId, 5, {glyph: stored('fireball', 4, 'area')});
  const storedId = ward().cast.id;
  assert.deepEqual(f.runtime.spellSlotsUsed.slice(2,5), [0,1,1]);
  assert.equal(native().glyph?.state.phase, 'inscribed');
  assert.equal(native().saves, undefined);
  assert.equal(native().rolls, undefined);
  assert.equal(native().canResumeDamage, false);
  assert.equal(f.combat.classState.spellRolls.length, 0);
  assert.equal(f.combat.classState.spellSaves.length, 0);
  f.character.spells.find(row => row.spell_id === 'fireball')!.dc_json = rules.spell('fireball')!.dc_json;
  assert.equal(native().glyph?.storedAreaSave, true);
  if (fixturePath) recordNative({spellId, phase: 'glyph-trigger', cast: native()});
  const paid = [...f.runtime.spellSlotsUsed], originalDC = ward().savedSpell!.caster.dc;
  f.character.custom_ability_scores_json = '{"int":6}';
  trigger(storedId, 'Intruder', ['Intruder','Guard']);
  const fireball = session(f);
  assert.equal(fireball.cast.glyphRelease?.target, 'Intruder');
  assert.equal(fireball.cast.glyphRelease?.targeting, 'area');
  assert.equal(fireball.profile.parts[0].count, 9);
  assert.equal(fireball.profile.savingThrow?.dc, originalDC);
  assert.deepEqual(f.combat.classState.spellSaves[0].targets.map(row => row.name), ['Intruder','Guard']);
  assert.deepEqual(f.runtime.spellSlotsUsed, paid);
  assert.throws(() => trigger(storedId, 'Another'), /already triggered or ended/);
  if (fixturePath) recordNative({spellId, phase: 'glyph-open', cast: native()});

  cast(f, spellId, 4, {glyph: stored('hold-person', 2, 'creature')});
  const controlId = ward().cast.id;
  f.resolve({ability: 'cast-spell', spellId: 'web', pool: 'regular', slotLevel: 2});
  const webConcentration = f.combat.concentrationCastId;
  assert.ok(webConcentration);
  assert.throws(() => trigger(controlId, 'Intruder', ['Bystander']), /only the creature/);
  trigger(controlId, 'Intruder');
  const control = f.combat.classState.spellSaves.at(-1)!;
  assert.equal(control.cast.spellId, 'hold-person');
  assert.equal(control.cast.original.concentration, true);
  assert.equal(control.cast.effective.concentration, false);
  assert.equal(control.cast.effective.duration, '1 minute');
  assert.equal(f.combat.concentrationCastId, webConcentration);
  assert.throws(() => f.resolve({ability: 'spell-save-add-target', castId: control.cast.id, name: 'Another', eligibleTarget: true}), /affected when the glyph triggered/);
  f.resolve({ability: 'spell-target-save', castId: control.cast.id, index: 0, number: 1, result: 'roll', bonus: -100, saveAbility: 'wis'});
  f.resolve({ability: 'spell-save-applied', castId: control.cast.id, index: 0, saveId: f.combat.classState.spellSaves.at(-1)!.targets[0].saves[0].id});
  f.resolve({ability: 'spell-glyph-time', castId: controlId, seconds: 60, elapsedConfirmed: true});
  assert.equal(f.combat.concentrationCastId, webConcentration);
  const ended = f.combat.classState.spellSaves.at(-1)!;
  assert.equal(ended.glyphEffectEnded, true);
  assert.throws(() => f.resolve({ability: 'spell-target-save', castId: control.cast.id, index: 0, number: 2, result: 'roll', saveAbility: 'wis'}), /spell has ended/);

  cast(f, spellId, 3, {glyph: stored('scorching-ray', 2, 'creature')});
  trigger(ward().cast.id, 'Intruder');
  const ray = session(f), attack = {ability: 'spell-roll-attack', castId: ray.cast.id, index: 0, mode: 'normal'} as const;
  assert.equal(ray.instances[0].target, 'Intruder');
  assert.throws(() => f.resolve({...attack, target: 'Another'}), /creature that triggered/);
  f.resolve({...attack, target: 'Intruder'});
  assert.equal(session(f).instances[0].attack?.bonus, ray.cast.glyphRelease?.caster.attackBonus);

  cast(f, spellId, 5, {glyph: {...inscription, kind: 'runes', damageType: 'cold'}});
  const runesId = ward().cast.id;
  assert.equal(native().rolls, undefined);
  trigger(runesId, 'Intruder', ['Intruder','Guard']);
  const runes = native();
  assert.deepEqual(runes.stages[0].parts.map(row => [row.type, row.count, row.sides]), [['cold', 7, 8]]);
  assert.deepEqual(runes.stages[0].instances, [['']]);
  assert.equal(runes.saves?.canAddTarget, false);
  if (fixturePath) recordNative({spellId, phase: 'stage:damage', cast: runes, index: 0});
  f.resolve({ability: 'spell-stage-damage', castId: runesId, index: 0, stageId: 'damage', damageTriggered: true});
  const roll = session(f).instances[0].damage!;
  for (const index of [0, 1]) {
    f.resolve({ability: 'spell-target-save', castId: runesId, index, number: 1, result: 'roll', bonus: index ? 100 : -100, saveAbility: 'dex'});
    const save = f.combat.classState.spellSaves.at(-1)!.targets[index].saves[0];
    f.resolve({ability: 'spell-save-damage', castId: runesId, index, saveId: save.id, mode: 'base', sourceRoll: roll,
      groups: [{type: 'cold', amount: 14}], damageUsesThisSave: true});
    f.resolve({ability: 'spell-save-applied', castId: runesId, index, saveId: save.id});
  }
  assert.deepEqual(f.combat.classState.spellSaves.at(-1)!.targets.map(row => row.saves[0].damage?.total), [14,7]);
  cast(f, spellId, 3, {glyph: {...inscription, kind: 'runes', damageType: 'acid'}});
  const damaged = ward().cast.id;
  f.resolve({ability: 'spell-glyph-end', castId: damaged, reason: 'moved', confirmed: true});
  assert.throws(() => trigger(damaged,'Intruder'), /already triggered or ended/);
}

{
  const glyph = 'glyph-of-warding';
  const wizard = c('wizard', 17, [glyph, 'summon-lesser-demons', 'summon-greater-demon', 'snare', 'summon-fey', 'blade-of-disaster']);
  const record = (f: ReturnType<typeof c>) => f.combat.classState.spellGlyphs.at(-1)!;
  const projected = (f: ReturnType<typeof c>) => desktopSpellSettlement(f.character, f.combat, record(f).cast);
  const inscribe = (f: ReturnType<typeof c>, castingClass: string, spellId: string, slotLevel: number, targeting: 'placement' | 'creature' = 'placement') =>
    cast(f, glyph, Math.max(3, slotLevel), {glyph: {kind: 'stored', medium: 'surface', location: 'Archive wall',
      trigger: 'Cross the passage without the passphrase', spell: {spellId, castingClass, slotLevel, pool: 'regular', targeting, eligibleTargeting: true}}});
  const trigger = (f: ReturnType<typeof c>, affected?: string[], die?: (sides: number) => number) =>
    f.resolve({ability: 'spell-glyph-trigger', castId: record(f).cast.id, target: 'Intruder', affected, triggerOccurred: true}, die);
  const place = (f: ReturnType<typeof c>, summoned?: string, ward?: {location: string; freshHumanoidBlood: true}) =>
    f.resolve({ability: 'spell-glyph-place', castId: record(f).cast.id,
      placement: {location: 'East arch, adjacent to the intruder', nearestConfirmed: true, summoned, ward}});
  const release = (f: ReturnType<typeof c>) => {
    const state = record(f).state;
    assert.equal(state.phase, 'triggered');
    return state.released!;
  };

  assert.throws(() => inscribe(wizard,'wizard','summon-fey',3,'creature'), /one creature or an area/);
  assert.throws(() => inscribe(wizard,'wizard','summon-lesser-demons',3,'creature'), /one creature or an area/);
  inscribe(wizard, 'wizard', 'summon-lesser-demons', 8);
  const paid = [...wizard.runtime.spellSlotsUsed];
  assert.equal(projected(wizard).glyph?.placementKind, 'summon');
  if (fixturePath) recordNative({spellId:glyph, phase:'glyph-placement-trigger', cast:projected(wizard)});
  assert.throws(() => place(wizard, 'Demon group'), /no effect awaiting placement/);
  assert.throws(() => trigger(wizard, ['Bystander']), /before confirming its actual effects/);
  trigger(wizard, [], sides => {assert.equal(sides,6); return 6;});
  assert.deepEqual(record(wizard).state, {phase:'awaiting-placement', target:'Intruder', kind:'summon', formation:{count:24, challenge:0.25, die:6}});
  assert.equal(wizard.combat.history[0].formula, '1d6');
  assert.equal(wizard.combat.history[0].total, 6);
  assert.equal(wizard.combat.classState.spellRolls.length, 0);
  assert.equal(wizard.combat.classState.spellSaves.length, 0);
  assert.equal(wizard.combat.concentrationCastId, null);
  if (fixturePath) recordNative({spellId:glyph, phase:'glyph-place-summon', cast:projected(wizard)});
  assert.throws(() => trigger(wizard), /already triggered or ended/);
  assert.throws(() => place(wizard), /Name the actual creature/);
  assert.throws(() => wizard.resolve({ability:'spell-glyph-close',castId:record(wizard).cast.id,resolvedOrCancelled:true}), /before closing/);
  place(wizard, 'Manes');
  assert.deepEqual(release(wizard).glyphRelease?.placement,
    {kind:'summon', location:'East arch, adjacent to the intruder', nearestConfirmed:true, summoned:'Manes', formation:{count:24, challenge:0.25, die:6}});
  assert.equal(projected(wizard).glyph?.state.phase, 'triggered');
  assert.equal(release(wizard).effective.concentration, false);
  assert.deepEqual(wizard.runtime.spellSlotsUsed, paid);
  assert.throws(() => place(wizard, 'Another group'), /no effect awaiting placement/);
  wizard.resolve({ability:'spell-glyph-time',castId:record(wizard).cast.id,seconds:3600,elapsedConfirmed:true});
  const elapsed = record(wizard).state;
  assert.equal(elapsed.phase === 'triggered' && elapsed.remainingSeconds, 0);

  inscribe(wizard,'wizard','summon-greater-demon',6);
  const legacy = wizard.combat;
  const oldRecord = legacy.classState.spellGlyphs.at(-1)!;
  oldRecord.savedSpell!.targeting = 'creature';
  if (oldRecord.inscription.kind === 'stored') oldRecord.inscription.spell.targeting = 'creature';
  wizard.character.combat_state_json = JSON.stringify(legacy);
  assert.equal(projected(wizard).glyph?.placementKind, 'summon');
  trigger(wizard, [], () => assert.fail('one greater demon uses no quantity die'));
  place(wizard, 'Barlgura', {location:'East of the glyph', freshHumanoidBlood:true});
  const greater = release(wizard), summoned = desktopSpellSettlement(wizard.character,wizard.combat,greater).summon!;
  assert.deepEqual(greater.glyphRelease?.placement?.formation, {count:1, challenge:7});
  assert.equal(summoned.position?.name, 'Barlgura');
  assert.equal(summoned.position?.ward?.location, 'East of the glyph');
  assert.equal(summoned.cast.glyphRelease?.target, 'Intruder');
  assert.equal(summoned.canCommand, false);
  assert.equal(summoned.canDismiss, false);
  assert.equal(wizard.combat.classState.spellSaves.some(row => row.cast.id === greater.id), false);
  assert.throws(() => wizard.resolve({ability:'spell-save-add-target',castId:greater.id,name:'Intruder',eligibleTarget:true}), /unavailable/);
  wizard.resolve({ability:'spell-summon-initiative',castId:greater.id,bonus:2});
  wizard.resolve({ability:'spell-summon-save',castId:greater.id,turnEnded:true,number:1,bonus:20,mode:'normal'});
  const glyphSummon = () => wizard.combat.classState.spellSummons.find(row => row.cast.id === greater.id)!;
  assert.equal(glyphSummon().uncontrolled, true);
  assert.throws(() => wizard.resolve({ability:'spell-summon-dismiss',castId:greater.id,confirmConcentrationEnd:true}), /not your current concentration/);
  wizard.resolve({ability:'spell-summon-loss',castId:greater.id,count:1,zeroHp:true});
  assert.equal(glyphSummon().phase, 'ended');
  const releasedGlyph = record(wizard).state;
  assert.equal(releasedGlyph.phase === 'triggered' && releasedGlyph.remainingSeconds, 0);

  inscribe(wizard,'wizard','snare',1);
  trigger(wizard);
  if (fixturePath) recordNative({spellId:glyph, phase:'glyph-place-trap', cast:projected(wizard)});
  assert.throws(() => place(wizard, 'Bystander'), /Name the actual creature/);
  place(wizard);
  const trap = release(wizard), trapSave = wizard.combat.classState.spellSaves.at(-1)!;
  assert.equal(trap.glyphRelease?.placement?.kind,'trap');
  assert.deepEqual(trapSave.targets, []);
  const trapView = desktopSpellSettlement(wizard.character,wizard.combat,trap);
  assert.equal(trapView.saves, undefined);
  assert.equal(trapView.ward?.phase, 'active');
  assert.equal(trapView.ward?.placement?.location,'East arch, adjacent to the intruder');
  assert.throws(() => wizard.resolve({ability:'spell-save-add-target',castId:trap.id,name:'Intruder',eligibleTarget:true}), /dedicated placement/);
  wizard.resolve({ability:'spell-glyph-time',castId:record(wizard).cast.id,seconds:28800,elapsedConfirmed:true});
  assert.throws(() => wizard.resolve({ability:'spell-ward-trigger',castId:trap.id,event:{kind:'snare-step',target:'Intruder',size:'medium',steppedOnGround:true}}), /Arm the ward/);

  const cleric = c('cleric', 11, [glyph,'spiritual-weapon','guardian-of-faith']);
  inscribe(cleric,'cleric','spiritual-weapon',2);
  trigger(cleric);
  place(cleric);
  const weapon = release(cleric);
  assert.equal(weapon.glyphRelease?.placement?.kind,'weapon');
  const weaponView = desktopSpellSettlement(cleric.character,cleric.combat,weapon);
  assert.equal(weaponView.glyphAttackTarget,'Intruder');
  assert.equal(weaponView.weapon?.position?.location,'East arch, adjacent to the intruder');
  assert.equal(weaponView.weapon?.boundTarget,'Intruder');
  assert.deepEqual(weaponView.stages, []);
  if (fixturePath) recordNative({spellId:glyph, phase:'glyph-weapon-initial', cast:weaponView});
  const activate = {ability:'spell-weapon-initial',castId:weapon.id,targets:[{name:'Intruder',kind:'creature',withinFiveFeet:true}]} as const;
  assert.throws(() => cleric.resolve({...activate,targets:[{...activate.targets[0],name:'Bystander'}]}), /creature that triggered/);
  cleric.resolve({...activate,targets:[...activate.targets]});
  cleric.resolve({ability:'spell-roll-attack',castId:weapon.id,index:0,target:'Intruder'}, sides => {assert.equal(sides,20); return 12;});
  const glyphAttack = session(cleric).instances[0].attack!;
  assert.equal(glyphAttack.total, 12 + weapon.glyphRelease!.caster.attackBonus);
  cleric.resolve({ability:'spell-roll-outcome',castId:weapon.id,index:0,attackId:glyphAttack.id,outcome:'hit'});
  cleric.resolve({ability:'spell-roll-damage',castId:weapon.id,index:0}, sides => {assert.equal(sides,8); return 5;});
  assert.equal(session(cleric).instances[0].target, 'Intruder');
  assert.equal(session(cleric).instances[0].damage?.total, 5 + weapon.glyphRelease!.caster.modifier);

  inscribe(cleric,'cleric','guardian-of-faith',4);
  trigger(cleric); place(cleric);
  const guardian = release(cleric);
  const guardView = desktopSpellSettlement(cleric.character,cleric.combat,guardian).ward!;
  assert.equal(guardView.phase,'active');
  assert.equal(guardView.placement?.location,'East arch, adjacent to the intruder');
  assert.equal(guardView.damageDealt,0);

  const archer = fixture([{class_id:'wizard',level:5},{class_id:'ranger',level:5}], [], {
    _spells:[{spell_id:glyph,spellcasting_source:'wizard',is_prepared:1},
      {spell_id:'cordon-of-arrows',spellcasting_source:'ranger',is_prepared:1}],
  });
  inscribe(archer,'ranger','cordon-of-arrows',3);
  trigger(archer); place(archer);
  const releasedCordon = release(archer);
  const ledger = () => archer.combat.classState.spellSaves.find(row => row.cast.id === releasedCordon.id)!.ward!;
  assert.equal(ledger().phase,'placing');
  const ready = {location:ledger().fixedLocation!,ammunition:'arrow' as const,exempt:[],confirmed:true as const};
  assert.throws(() => archer.resolve({ability:'spell-ward-place',castId:releasedCordon.id,placement:{...ready,location:'A different spot'}}), /confirmed glyph placement/);
  archer.resolve({ability:'spell-ward-place',castId:releasedCordon.id,placement:ready});
  assert.equal(ledger().remainingAmmo,6);
  assert.equal(ledger().phase,'active');
}

{
  const greater = 'summon-greater-demon', lesser = 'summon-lesser-demons';
  const f = c('wizard', 17, [greater, lesser, 'web']);
  const latest = () => f.combat.classState.spellSummons[0];
  const view = () => desktopSpellSettlement(f.character, f.combat, latest().cast);
  const rollSave = (castId: string, number: number, mode: 'normal' | 'advantage', dice: number[]) =>
    f.resolve({ability:'spell-summon-save',castId,number,bonus:3,mode,trueNameSpoken:true,turnEnded:true},
      sides => {assert.equal(sides,20); assert.ok(dice.length); return dice.shift()!;});
  const position = {name:'Shadow demon',location:'South alcove',legalSpaces:true as const,
    ward:{location:'Around the caster',freshHumanoidBlood:true as const}};
  const deploy = (castId: string) => f.resolve({ability:'spell-summon-place',castId,position});
  cast(f, greater, 5);
  const castId = latest().cast.id;
  assert.equal(f.combat.concentrationCastId, castId);
  assert.equal(latest().formation.challenge, 6);
  assert.equal(view().summon?.phase, 'placing');
  assert.equal(view().saves, undefined);
  if (fixturePath) recordNative({spellId:greater,phase:'demon-place',cast:view()});
  assert.throws(() => f.resolve({ability:'spell-summon-initiative',castId,bonus:3}), /not present/);
  deploy(castId);
  assert.throws(() => deploy(castId), /not awaiting placement/);
  assert.deepEqual(latest().position, position);
  assert.throws(() => rollSave(castId,1,'normal',[1,20]), /does not have a pending control save/);
  if (fixturePath) recordNative({spellId:greater,phase:'demon-initiative',cast:view()});
  f.resolve({ability:'spell-summon-initiative',castId,bonus:3}, sides => {assert.equal(sides,20); return 14;});
  assert.equal(latest().initiative?.total, 17);
  assert.throws(() => f.resolve({ability:'spell-summon-initiative',castId,bonus:3}), /already has initiative/);
  f.resolve({ability:'spell-summon-command',castId,text:'Guard the western entrance'});
  assert.equal(latest().command?.demonTurn, 1);
  assert.throws(() => f.resolve({ability:'spell-summon-command',castId,text:'Move away'}), /cannot receive another command/);
  if (fixturePath) recordNative({spellId:greater,phase:'demon-save',cast:view()});
  const originalDc = latest().dc;
  f.character.custom_ability_scores_json = '{"int":30}';
  rollSave(castId,1,'normal',[20,1]);
  assert.equal(latest().saves.at(-1)?.dc, originalDc);
  assert.equal(latest().saves.at(-1)?.mode, 'disadvantage');
  assert.equal(latest().saves.at(-1)?.total, 4);
  assert.equal(latest().uncontrolled, false);
  assert.equal(latest().command, undefined);
  assert.throws(() => rollSave(castId,1,'normal',[20,1]), /does not have a pending control save/);
  if (fixturePath) recordNative({spellId:greater,phase:'demon-command-next',cast:view()});
  f.resolve({ability:'spell-summon-command',castId,text:'Guard the eastern entrance'});
  assert.equal(latest().command?.demonTurn, 2);
  rollSave(castId,2,'advantage',[20]);
  assert.equal(latest().saves.at(-1)?.mode, 'normal');
  assert.equal(latest().uncontrolled, true);
  assert.equal(view().summon?.canSave, false);
  assert.equal(view().summon?.canCommand, false);
  assert.throws(() => rollSave(castId,3,'normal',[20,20]), /does not have a pending control save/);
  cast(f, 'web', 2);
  const webFocus = f.combat.concentrationCastId;
  assert.equal(latest().phase, 'pending-linger');
  if (fixturePath) recordNative({spellId:greater,phase:'demon-linger',cast:view()});
  const afterTime = f.combat;
  advanceCombatTime(afterTime, 6);
  f.character.combat_state_json = JSON.stringify(afterTime);
  f.resolve({ability:'spell-summon-linger',castId}, sides => {assert.equal(sides,6); return 3;});
  assert.equal(latest().remainingSeconds, 12);
  assert.equal(f.combat.concentrationCastId, webFocus);
  assert.throws(() => f.resolve({ability:'spell-summon-linger',castId}), /no pending duration roll/);
  f.resolve({ability:'spell-summon-time',castId,seconds:12,elapsedConfirmed:true});
  assert.equal(latest().phase, 'ended');
  assert.equal(f.combat.concentrationCastId, webFocus);
  f.resolve({ability:'spell-summon-close',castId});
  assert.equal(f.combat.classState.spellSummons.length, 0);

  cast(f, greater, 4);
  const natural = latest().cast.id;
  deploy(natural);
  f.resolve({ability:'spell-summon-initiative',castId:natural,bonus:3});
  f.resolve({ability:'spell-summon-save',castId:natural,number:1,turnEnded:true,bonus:50});
  f.resolve({ability:'spell-summon-time',castId:natural,seconds:3600,elapsedConfirmed:true});
  assert.equal(latest().phase,'ended');
  assert.equal(latest().endedReason,'duration');
  assert.equal(f.combat.concentrationCastId,null);

  f.resolve({ability:'cast-spell',spellId:lesser,pool:'regular',slotLevel:6}, sides => {assert.equal(sides,6);return 4;});
  const crowd = latest().cast.id;
  assert.deepEqual(latest().formation,{count:8,challenge:0.5,die:4});
  assert.equal(f.combat.history[0].formula,'1d6');
  f.resolve({ability:'spell-summon-place',castId:crowd,position:{name:'Dretch group',location:'Unoccupied spaces in the crypt',legalSpaces:true}});
  f.resolve({ability:'spell-summon-initiative',castId:crowd,bonus:0});
  if (fixturePath) recordNative({spellId:lesser,phase:'demon-group-loss',cast:view()});
  assert.throws(() => f.resolve({ability:'spell-summon-loss',castId:crowd,count:9,zeroHp:true}), /actual number/);
  f.resolve({ability:'spell-summon-loss',castId:crowd,count:2,zeroHp:true});
  assert.equal(latest().remainingCreatures,6);
  assert.equal(latest().uncontrolled,true);
  assert.equal(view().summon?.canSave,false);
  f.resolve({ability:'spell-summon-dismiss',castId:crowd,confirmConcentrationEnd:true});
  assert.equal(latest().phase,'ended');
  assert.equal(latest().endedReason,'concentration');
}

{
  const spellId = 'infernal-calling', glyph = 'glyph-of-warding';
  const f = fixture([{class_id:'wizard',level:9},{class_id:'artificer',level:7}], [FLASH_OF_GENIUS], {
    _spells:[spellId, glyph, 'web'].map(spell_id => ({spell_id, spellcasting_source:'wizard',is_prepared:1})),
  });
  const latest = () => f.combat.classState.spellSummons[0];
  const view = () => desktopSpellSettlement(f.character,f.combat,latest().cast);
  const position = {name:'Barbed devil',location:'Empty altar',legalSpaces:true as const};
  const place = (challenge: number, talisman?: true) => f.resolve({ability:'spell-summon-place',castId:latest().cast.id,
    position:{...position, devil:{challenge,rubyConfirmed:true,talisman}}});
  const initiative = () => f.resolve({ability:'spell-summon-initiative',castId:latest().cast.id,bonus:2});
  const order = (method: 'willing' | 'talisman', text: string) =>
    f.resolve({ability:'spell-devil-order',castId:latest().cast.id,order:{method},text}, () => assert.fail('This command needs no dice'));
  const startContest = (text: string, insightBonus: number, dice: number[], trueNameSpoken = false, casterMode: 'normal'|'disadvantage' = 'normal') =>
    f.resolve({ability:'spell-devil-order',castId:latest().cast.id,text,
      order:{method:'contest',skill:'persuasion',insightBonus,trueNameSpoken,casterMode}},
    sides => {assert.equal(sides,20); assert.ok(dice.length); return dice.shift()!;});
  const settle = (resultId?: string) => {
    const {id, result} = view().summon!.devilOptions!.check!;
    return f.resolve({ability:'spell-devil-settle',castId:latest().cast.id,checkId:id,resultId:resultId ?? result.id});
  };
  const nextTurn = () => f.resolve({ability:'spell-devil-next-turn',castId:latest().cast.id,beganOwnTurn:true});
  const snapshot = (phase: string) => { if (fixturePath) recordNative({spellId,phase,cast:view()}); };

  cast(f, spellId,5);
  const castId = latest().cast.id, slots = [...f.runtime.spellSlotsUsed];
  assert.equal(latest().formation.challenge,6);
  assert.equal(view().summon?.devilOptions?.canOrder,false);
  snapshot('devil-place');
  assert.throws(() => f.resolve({ability:'spell-summon-place',castId,position}), /CR and the ruby/);
  assert.throws(() => place(7), /challenge rating exceeds/);
  assert.throws(() => place(8,true), /challenge rating exceeds/);
  place(6);
  assert.throws(() => order('willing','Stay'), /cannot receive another command/);
  initiative();
  assert.throws(() => order('talisman','Stay'), /command method/);
  order('willing','Deliver a letter');
  assert.equal(latest().devil?.task?.status,'active');
  assert.throws(() => order('willing','Stay'), /cannot receive another command/);
  f.resolve({ability:'spell-devil-task-end',castId,status:'completed',confirmed:true});
  assert.equal(latest().devil?.task?.status,'completed');
  nextTurn();
  snapshot('devil-order');
  const casterBonus = view().summon!.devilOptions!.bonuses.find(row => row.id === 'persuasion')!.bonus;
  startContest('Guard the door',casterBonus,[14,4,14],true);
  const pending = view().summon!.devilOptions!.check!;
  assert.equal(pending.mode,'advantage');
  assert.deepEqual(pending.result.dice,[4,14]);
  assert.equal(pending.result.total,14+casterBonus);
  assert.equal(latest().devil?.pending?.insight.total,pending.result.total);
  assert.equal(view().summon?.devilOptions?.canNextTurn,false);
  assert.throws(() => settle(crypto.randomUUID()), /current opposed check/);
  assert.throws(() => f.resolve({ability:'close-ability-check',checkId:pending.id,resolvedOrCancelled:true}), /active Infernal Calling contest/);
  snapshot('devil-settle');
  settle();
  assert.equal(latest().devil?.last?.outcome,'tied');
  assert.equal(latest().devil?.immune,false);
  assert.equal(latest().devil?.task?.status,'completed');
  nextTurn();
  startContest('Scout the crypt',casterBonus,[14,13],true,'disadvantage');
  const beforeGenius = view().summon!.devilOptions!.check!;
  assert.equal(beforeGenius.mode,'normal');
  assert.deepEqual(beforeGenius.result.dice,[13]);
  assert.ok(beforeGenius.geniusBonus! >= 2);
  f.resolve({ability:'flash-of-genius-after',stillResolving:true,source:{kind:'check',checkId:beforeGenius.id,resultId:beforeGenius.result.id}});
  assert.equal(view().summon?.devilOptions?.check?.outcome,'passed');
  assert.throws(() => settle(beforeGenius.result.id), /current opposed check/);
  settle();
  assert.equal(latest().devil?.last?.outcome,'won');
  assert.equal(latest().devil?.task?.text,'Scout the crypt');
  assert.equal(latest().devil?.last?.contest?.caster.total,13+casterBonus+beforeGenius.geniusBonus!);
  nextTurn();
  startContest('Leave immediately',30,[20,1]);
  settle();
  assert.equal(latest().devil?.immune,true);
  nextTurn();
  assert.throws(() => startContest('Leave',0,[20,1]), /immune to verbal commands/);
  order('willing','Leave of your own choice');
  assert.equal(latest().devil?.immune,true);
  assert.deepEqual(f.runtime.spellSlotsUsed,slots);
  cast(f,'web',2);
  assert.equal(latest().phase,'pending-linger');
  assert.equal(latest().devil?.task?.status,'stopped');
  snapshot('devil-linger');
  const running = f.combat;
  advanceCombatTime(running,60);
  f.character.combat_state_json = JSON.stringify(running);
  const linger = [6,2,4], focus = f.combat.concentrationCastId;
  f.resolve({ability:'spell-summon-linger',castId},sides => {assert.equal(sides,6); return linger.shift()!;});
  assert.deepEqual(latest().devil?.lingeringDice,[6,2,4]);
  assert.equal(latest().remainingSeconds,660);
  assert.equal(f.combat.history[0].formula,'3d6');
  f.resolve({ability:'spell-summon-time',castId,seconds:660,elapsedConfirmed:true});
  assert.equal(latest().phase,'ended');
  assert.equal(f.combat.concentrationCastId,focus);

  cast(f,spellId,6);
  const bound = latest().cast.id;
  place(8,true);
  initiative();
  snapshot('devil-talisman');
  assert.throws(() => order('willing','Stand guard'), /command method/);
  order('talisman','Stand guard');
  assert.equal(latest().devil?.last?.outcome,'talisman');
  f.resolve({ability:'spell-summon-dismiss',castId:bound,confirmConcentrationEnd:true});
  assert.equal(latest().phase,'ended');

  cast(f,glyph,5,{glyph:{kind:'stored',medium:'surface',location:'Vault floor',trigger:'Crossed the threshold',
    spell:{spellId,slotLevel:5,pool:'regular',castingClass:'wizard',targeting:'placement',eligibleTargeting:true}}});
  const ward = f.combat.classState.spellGlyphs.at(-1)!;
  const paid = [...f.runtime.spellSlotsUsed];
  f.resolve({ability:'spell-glyph-trigger',castId:ward.cast.id,target:'Intruder',affected:[],triggerOccurred:true});
  const placement = {location:'Next to intruder',nearestConfirmed:true as const,summoned:'Individual barbed devil'};
  assert.throws(() => f.resolve({ability:'spell-glyph-place',castId:ward.cast.id,placement}), /CR and the ruby/);
  f.resolve({ability:'spell-glyph-place',castId:ward.cast.id,placement:{...placement,devil:{challenge:7,talisman:true,rubyConfirmed:true}}});
  assert.equal(latest().position?.devil?.talisman,true);
  assert.equal(latest().cast.glyphRelease?.target,'Intruder');
  assert.equal(view().summon?.canDismiss,false);
  assert.deepEqual(f.runtime.spellSlotsUsed,paid);
  initiative();
  order('talisman','Guard the vault');
  f.resolve({ability:'spell-summon-time',castId:latest().cast.id,seconds:3600,elapsedConfirmed:true});
  assert.equal(latest().phase,'ended');
}

{
  const spellId = 'infernal-calling';
  const f = fixture([{class_id:'wizard',level:9},{class_id:'sorcerer',level:5}], ['font-of-magic',MAGICAL_GUIDANCE], {
    _spells:[{spell_id:spellId, spellcasting_source:'wizard',is_prepared:1}],
  });
  cast(f,spellId,5);
  const castId = f.combat.classState.spellSummons[0].cast.id;
  f.resolve({ability:'spell-summon-place',castId,position:{name:'Devil',location:'Alcove',legalSpaces:true,devil:{challenge:6,rubyConfirmed:true}}});
  f.resolve({ability:'spell-summon-initiative',castId,bonus:0});
  const dice = [10,1];
  f.resolve({ability:'spell-devil-order',castId,text:'Hold the passage',order:{method:'contest',skill:'intimidation',insightBonus:0}}, () => dice.shift()!);
  const getCheck = () => f.combat.classState.abilityChecks.at(-1)!;
  const failed = getCheck();
  assert.equal(failed.outcome,'failed');
  f.resolve({ability:'magical-guidance',checkId:failed.id,resultId:failed.original.id,dieIndex:0,stillResolving:true}, () => 20);
  assert.equal(getCheck().outcome,'passed');
  f.resolve({ability:'spell-devil-settle',castId,checkId:failed.id,resultId:getCheck().guidance!.id});
  assert.equal(f.combat.classState.spellSummons[0].devil?.last?.outcome,'won');
}

{
  const state = (f: ReturnType<typeof c>) => f.combat.classState.spellSaves.at(-1)!;
  const ward = (f: ReturnType<typeof c>) => state(f).ward!;
  const native = (f: ReturnType<typeof c>) => desktopSpellSettlement(f.character,f.combat,state(f).cast);
  const add = (f: ReturnType<typeof c>, phase: string) => {if (fixturePath) recordNative({spellId:state(f).cast.spellId,phase,cast:native(f)});};
  const act = (f: ReturnType<typeof c>, selection: {ability:string;[key:string]:unknown}, die?: (sides: number) => number) =>
    f.resolve({castId:state(f).cast.id,...selection} as ClassCombatSelection, die);
  const place = (f: ReturnType<typeof c>, location: string, ammunition?: 'arrow'|'bolt', exempt:string[] = []) =>
    act(f,{ability:'spell-ward-place',placement:{location,confirmed:true,ammunition,exempt}});
  const hit = (f: ReturnType<typeof c>, event: unknown, bonus: number, dice = (sides:number) => {assert.equal(sides,20); return 11;}) =>
    act(f,{ability:'spell-ward-trigger',event,bonus,mode:'normal'},dice);
  const apply = (f: ReturnType<typeof c>, reductions = {}) =>
    act(f,{ability:'spell-ward-apply',saveId:ward(f).pending!.saveId,appliedOnTarget:true,...reductions});

  const snare = c('wizard',9,['snare']);
  cast(snare,'snare',1);
  const step = {kind:'snare-step',target:'Intruder',size:'medium',steppedOnGround:true};
  const escape = (turn:number) => ({kind:'snare-escape',turn,targetTurnEnded:true});
  assert.equal(ward(snare).phase,'placing');
  assert.equal(snare.combat.classState.spellRolls.length,0);
  assert.throws(() => hit(snare,step,-100), /Arm the ward/);
  assert.throws(() => act(snare,{ability:'spell-save-add-target',name:'Bystander',eligibleTarget:true}), /dedicated placement/);
  add(snare,'ward-place-snare');
  place(snare,'Archive floor');
  act(snare,{ability:'spell-ward-check',check:{kind:'investigation',inspectedCircle:true},actor:'Scout',bonus:100});
  assert.equal(ward(snare).phase,'active');
  assert.equal(ward(snare).latest?.result,'passed');
  assert.throws(() => hit(snare,{...step,size:'huge'},-100), /small|medium|large/);
  assert.throws(() => hit(snare,{...step,steppedOnGround:false},-100), /true/);
  add(snare,'ward-snare-trigger');
  const paidSnare = [...snare.runtime.spellSlotsUsed];
  hit(snare, step,-100);
  assert.equal(ward(snare).caught,'Intruder');
  assert.deepEqual(ward(snare).latest?.dice,[11]);
  assert.throws(() => hit(snare,{...step,target:'Bystander'},-100), /already trapped/);
  hit(snare,escape(1),-100);
  assert.throws(() => hit(snare,escape(1),100), /already recorded/);
  add(snare,'ward-snare-arcana');
  act(snare,{ability:'spell-ward-check',check:{kind:'arcana',canReach:true,spentAction:true},actor:'Scout',bonus:100});
  assert.equal(ward(snare).caught,undefined);
  assert.equal(ward(snare).endedReason,'released');
  assert.deepEqual(snare.runtime.spellSlotsUsed, paidSnare);
  assert.throws(() => hit(snare,escape(2),100), /Arm the ward/);
  cast(snare,'snare',1);
  place(snare,'Barn floor');
  hit(snare,step,100);
  assert.equal(ward(snare).endedReason,'evaded');
  assert.throws(() => hit(snare,step,-100), /Arm the ward/);

  const cordon = c('ranger',11,['cordon-of-arrows']);
  cast(cordon,'cordon-of-arrows',3);
  assert.equal(ward(cordon).remainingAmmo,6);
  assert.throws(() => place(cordon,'Vault door'), /nonmagical ammunition/);
  add(cordon,'ward-place-cordon');
  place(cordon,'Vault door','bolt',['Guide']);
  const entry = (turn: number,target='Intruder') => ({kind:'cordon-entry',target,turn,firstEntry:true});
  assert.throws(() => hit(cordon,entry(1,'guide'),100), /exempt creatures/);
  assert.throws(() => hit(cordon,entry(1,cordon.character.name),100), /ignores its caster/);
  add(cordon,'ward-cordon-trigger');
  hit(cordon,entry(1),100);
  assert.equal(ward(cordon).remainingAmmo,5);
  assert.equal(ward(cordon).pending,undefined);
  assert.throws(() => hit(cordon,entry(1),100), /already been recorded/);
  hit(cordon,{kind:'cordon-turn-end',target:'Intruder',turn:1,endedWithinRange:true},100);
  assert.equal(ward(cordon).remainingAmmo,4);
  for (const turn of [2,3,4]) hit(cordon,entry(turn),100);
  assert.equal(ward(cordon).remainingAmmo,1);
  hit(cordon,entry(5),-100,sides => sides === 20 ? 12 : 5);
  assert.equal(ward(cordon).phase,'ended');
  assert.equal(ward(cordon).endedReason,'ammunition');
  assert.equal(ward(cordon).pending?.rolled,5);
  assert.equal(cordon.combat.history[0].formula,'1d6');
  assert.throws(() => act(cordon,{ability:'spell-ward-close'}), /pending damage/);
  add(cordon,'ward-apply-cordon');
  apply(cordon,{resistant:true});
  assert.equal(ward(cordon).latest?.damage,2);
  assert.equal(state(cordon).targets[0].saves.at(-1)?.damage?.total,2);
  act(cordon,{ability:'spell-ward-close'});
  assert.equal(cordon.combat.classState.spellSaves.length,0);

  const guardian = c('cleric',11,['guardian-of-faith']);
  cast(guardian,'guardian-of-faith',4);
  place(guardian,'At the bridge');
  const approach = (turn:number) => ({kind:'guardian-entry',target:'Hostile guard',turn,hostileFirstMovement:true});
  hit(guardian,approach(1),100);
  assert.equal(ward(guardian).pending?.dealt,10);
  assert.throws(() => hit(guardian,approach(2),100), /pending damage/);
  add(guardian,'ward-apply-guardian');
  apply(guardian,{resistant:true});
  assert.equal(ward(guardian).damageDealt,5);
  assert.throws(() => hit(guardian,approach(1),100), /already been recorded/);
  hit(guardian,approach(2),-100); apply(guardian);
  hit(guardian,approach(3),-100); apply(guardian,{otherReduction:5});
  assert.equal(ward(guardian).damageDealt,40);
  assert.equal(ward(guardian).phase,'active');
  hit(guardian,approach(4),-100); apply(guardian);
  assert.equal(ward(guardian).damageDealt,60);
  assert.equal(ward(guardian).endedReason,'damage-limit');
  assert.throws(() => hit(guardian,approach(5),-100), /Arm the ward/);
}

for (const effect of Object.keys(symbolEffects) as (keyof typeof symbolEffects)[]) {
  const spellId = 'symbol';
  const f = c('wizard', 17, [spellId]);
  const symbol = {effect, medium: 'object', location: 'Great Hall chest', trigger: 'Opened without speaking the password'};
  assert.throws(() => cast(f, spellId, 7), /Choose the glyph effect/);
  assert.throws(() => cast(f, spellId, 7, {symbol, targets: {eligibleTargets: true, targets: [{name: 'Intruder', metamagic: false}]}}), /after it activates/);
  cast(f, spellId, 7, {symbol});
  const receipt = f.combat.classState.spellCasts[0], castId = receipt.id;
  const rows = () => f.combat.classState.spellSaves[0];
  const state = () => desktopSpellSettlement(f.character, f.combat, receipt);
  const add = (name: string) => f.resolve({ability: 'spell-save-add-target', castId, name, eligibleTarget: true});
  const apply = (index: number) => f.resolve({ability: 'spell-save-applied', castId, index, saveId: rows().targets[index].saves.at(-1)!.id});
  assert.deepEqual(rows().symbolArea, {phase: 'inscribed'});
  assert.equal(state().saves?.canAddTarget, false);
  assert.equal(state().saves?.canClose, false);
  assert.throws(() => add('Before'), /Only an active Symbol/);
  const dormant = f.combat;
  advanceCombatTime(dormant, 3600);
  assert.deepEqual(dormant.classState.spellSaves[0].symbolArea, {phase: 'inscribed'});
  resolveSpellSaves(f.character, f.runtime, dormant, {ability: 'spell-symbol-end', castId, reason: 'moved', confirmed: true}, crypto.randomUUID(), die);
  assert.deepEqual(dormant.classState.spellSaves[0].symbolArea, {phase: 'ended', reason: 'moved'});
  if (fixturePath && effect === 'death') recordNative({spellId, phase: 'symbol-activate', cast: state()});
  f.resolve({ability: 'spell-symbol-activate', castId, triggerOccurred: true});
  assert.throws(() => f.resolve({ability: 'spell-symbol-activate', castId, triggerOccurred: true}), /has not yet activated/);
  assert.throws(() => f.resolve({ability: 'spell-symbol-end', castId, reason: 'moved', confirmed: true}), /before activation/);
  assert.deepEqual(rows().symbolArea, {phase: 'active', seconds: 600});
  add('Intruder');
  add('Lookout');
  const saveAbility = symbolEffects[effect].ability;
  assert.deepEqual(state().saves?.profile.abilities, [saveAbility]);
  const triggerSave = (index: number, number: number, symbolEvent: 'activation' | 'entry' | 'turn-end', bonus: number) => ({
    ability: 'spell-target-save', castId, index, number, symbolEvent, saveAbility, result: 'roll', bonus, trigger: effect, triggerConfirmed: true,
  } as const);
  const first = triggerSave(0, 1, 'activation', -100);
  const other = triggerSave(1, 1, 'activation', 100);
  assert.throws(() => f.resolve({...first, symbolEvent: undefined}), /when the target was in/);
  assert.throws(() => f.resolve({...first, trigger: effect === 'death' ? 'discord' : 'death'}), /available spell trigger/);
  if (fixturePath) recordNative({spellId, phase: 'symbol-save', cast: state(), index: 0, type: effect});
  f.resolve(first);
  f.resolve(other);
  assert.equal(rows().targets[0].saves[0].result, 'failed');
  assert.equal(rows().targets[1].saves[0].result, 'passed');
  assert.deepEqual(rows().targets.map(row => row.saves[0].dice), [[2], [2]]);
  assert.deepEqual(rows().targets.map(row => row.saves[0].symbolEvent), ['activation', 'activation']);
  if (effect === 'death') {
    assert.throws(() => apply(0), /Symbol damage before applying/);
    assert.deepEqual(state().stages.map(stage => stage.id), ['death-activation']);
    assert.deepEqual(state().stages[0].instances, [['']]);
    if (fixturePath) recordNative({spellId, phase: 'stage:death-activation', cast: state(), index: 0, target: ''});
    f.resolve({ability: 'spell-stage-damage', castId, index: 0, stageId: 'death-activation', damageTriggered: true}, sides => {
      assert.equal(sides, 10); return 3;
    });
    const source = session(f).instances[0].damage!;
    assert.equal(source.total, 30);
    const attach = (index: number, sourceRoll: {id: string; revision: number}, amount: number) => f.resolve({
      ability: 'spell-save-damage', castId, index, saveId: rows().targets[index].saves.at(-1)!.id, mode: 'base',
      sourceRoll, groups: [{type: 'necrotic', amount}], damageUsesThisSave: true,
    });
    if (fixturePath) recordNative({spellId, phase: 'save-damage', cast: state(), index: 1});
    attach(0, source, 30);
    attach(1, source, 30);
    assert.deepEqual(rows().targets.map(row => row.saves[0].damage?.total), [30, 15]);
    apply(0);
    apply(1);
    assert.deepEqual(state().nextDamage, []);
    assert.throws(() => f.resolve(triggerSave(0, 2, 'activation', 100)), /before this target/);
    f.resolve(triggerSave(0, 2, 'entry', -100));
    assert.throws(() => attach(0, source, 30), /belonging to this Symbol event/);
    assert.equal(state().nextDamage.length, 1);
    f.resolve({ability: 'spell-manual-next', castId, expectedCount: 1});
    assert.deepEqual(state().stages[0].instances, [['Intruder'], ['Intruder']]);
    if (fixturePath) recordNative({spellId, phase: 'stage:death-1-2', cast: state(), index: 1, target: 'Intruder'});
    f.resolve({ability: 'spell-stage-damage', castId, index: 1, stageId: 'death-1-2', target: 'Intruder', damageTriggered: true});
    const later = session(f).instances[1].damage!;
    assert.equal(later.stage?.save?.id, rows().targets[0].saves[1].id);
    attach(0, later, 20);
    apply(0);
    assert.equal(session(f).instances[1].damage?.applied, true);
    f.resolve(triggerSave(0, 3, 'turn-end', 100));
    assert.throws(() => attach(0, later, 20), /belonging to this Symbol event/);
    f.resolve({ability: 'spell-manual-next', castId, expectedCount: 2});
    f.resolve({ability: 'spell-stage-damage', castId, index: 2, stageId: 'death-1-3', target: 'Intruder', damageTriggered: true});
    attach(0, session(f).instances[2].damage!, 20);
    apply(0);
    assert.equal(rows().targets[0].saves[2].damage?.total, 10);
    // Keep the shared activation roll and continue recording later turns after
    // the per-cast damage history reaches capacity.
    for (let number = 4; number <= 42; number++) {
      f.resolve(triggerSave(0, number, 'turn-end', -100));
      f.resolve({ability: 'spell-manual-next', castId, expectedCount: session(f).instances.length});
      const index = session(f).instances.length - 1;
      f.resolve({ability: 'spell-stage-damage', castId, index, stageId: `death-1-${number}`, target: 'Intruder', damageTriggered: true});
      attach(0, session(f).instances[index].damage!, 20);
      apply(0);
    }
    assert.equal(session(f).instances.length, 40);
    assert.equal(session(f).instances[0].damage?.id, source.id);
    assert.equal(rows().targets[0].saves.at(-1)?.damage?.total, 20);
  } else {
    assert.equal(state().rolls, undefined);
    assert.equal(state().canResumeDamage, false);
    assert.ok(state().saves?.targets[0].saves[0].triggerReceipt?.effect);
    assert.equal(state().saves?.targets[1].saves[0].triggerReceipt?.effect, undefined);
    apply(0);
    apply(1);
    f.resolve(triggerSave(0, 2, 'entry', 100));
    apply(0);
  }
  const nearEnd = f.combat;
  advanceCombatTime(nearEnd, 599);
  assert.deepEqual(nearEnd.classState.spellSaves[0].symbolArea, {phase: 'active', seconds: 1});
  advanceCombatTime(nearEnd, 1);
  assert.deepEqual(nearEnd.classState.spellSaves[0].symbolArea, {phase: 'ended', reason: 'elapsed'});
  assert.throws(() => resolveSpellSaves(f.character, f.runtime, nearEnd, triggerSave(0, 4, 'turn-end', 100), crypto.randomUUID(), die), /Only an active Symbol/);
  f.resolve({ability: 'spell-symbol-end', castId, reason: 'elapsed', confirmed: true});
  assert.equal(state().saves?.canClose, true);
  assert.equal(f.runtime.spellSlotsUsed[6], 1);
}

// Prismatic Spray rolls each target's ray result once, even if it yields two rays.
{
  const spellId = 'prismatic-spray';
  const f = c('wizard', 17, [spellId]);
  cast(f, spellId, 7, {castingClass: 'wizard'});
  const receipt = session(f).cast;
  const castId = receipt.id;
  const projection = () => desktopSpellSettlement(f.character, f.combat, receipt);
  const targets = ['Double red', 'Acid and violet', 'Both conditions', 'Unaffected'];
  assert.ok(projection().lateSaveProfile);
  assert.deepEqual(projection().stages, []);
  assert.throws(() => f.resolve({ability: 'spell-stage-damage', castId, index: 0, stageId: 'fire', target: targets[0], damageTriggered: true}), /recorded target save outcome/);
  assert.throws(() => f.resolve({ability: 'spell-manual-damage', castId, index: 0, effect: 'Red', groups: [{type: 'fire', amount: 20}], damageTriggered: true}), /recorded rays/);
  f.resolve({ability: 'spell-roll-targets', castId, targets, eligibleTargets: true});
  const saves = () => f.combat.classState.spellSaves[0];
  const lastSave = (index: number) => saves().targets[index].saves.at(-1)!;
  const apply = (index: number) => f.resolve({ability: 'spell-save-applied', castId, index, saveId: lastSave(index).id});
  const outcome = (index: number, faces: number[], result: 'passed' | 'failed' | 'immune') => {
    const trace = [...faces];
    f.resolve({ability: 'spell-target-save', castId, index, number: 1, saveAbility: 'dex', trigger: 'rays', triggerConfirmed: true,
      result: result === 'immune' ? 'immune' : 'roll', bonus: result === 'passed' ? 100 : -100}, sides => {
      if (sides === 20) return 12;
      assert.equal(sides, 8);
      assert.notEqual(trace.length, 0);
      return trace.shift()!;
    });
    assert.equal(trace.length, 0);
    assert.equal(lastSave(index).result, result);
    assert.deepEqual(lastSave(index).prismatic?.dice, faces.length ? faces : undefined);
  };
  outcome(0, [8,8,1,8,1], 'passed');
  outcome(1, [8,2,7], 'failed');
  outcome(2, [8,6,7], 'failed');
  outcome(3, [], 'immune');
  assert.deepEqual(lastSave(0).dice, [12]);
  assert.deepEqual(projection().stages.map(stage => stage.id), ['rays-1', 'rays-2']);
  assert.deepEqual(projection().stages[0].instances, [[targets[0]]]);
  assert.throws(() => apply(0), /ray damage before applying/);
  assert.equal(projection().saves?.targets[0].saves[0].damageSourceRequired, true);
  assert.deepEqual(projection().saves?.targets[0].saves[0].damageSources, []);
  if (fixturePath) {
    recordNative({spellId, phase: 'prismatic-rays', cast: projection(), index: 0});
    recordNative({spellId, phase: 'stage:rays-1', cast: projection(), index: 0, target: targets[0]});
  }
  const runStage = (index: number, stageId: string, target: string, die: (sides: number) => number = () => 2) =>
    f.resolve({ability: 'spell-stage-damage', castId, index, stageId, target, damageTriggered: true}, die);
  assert.throws(() => runStage(0, 'rays-1', targets[1]), /damage trigger and its target/);
  const fireDice = [3, ...Array(9).fill(2), 1, ...Array(9).fill(2)];
  runStage(0, 'rays-1', targets[0], sides => {assert.equal(sides, 6); return fireDice.shift()!;});
  assert.equal(fireDice.length, 0);
  const fire = session(f).instances[0].damage!;
  assert.deepEqual(fire.parts.map(part => [part.type, part.dice.length, part.total]), [['fire', 10, 21], ['fire', 10, 19]]);
  assert.equal(fire.stage?.save?.id, lastSave(0).id);
  assert.deepEqual(projection().saves?.targets[0].saves[0].damageSources, [fire.id]);
  assert.deepEqual(projection().saves?.targets[1].saves[0].damageSources, []);
  assert.throws(() => f.resolve({ability: 'spell-roll-applied', castId, index: 0, damageId: fire.id, expectedDamageRevision: 1}), /matching target saving throw/);
  const attach = (index: number, sourceRoll?: {id: string; revision: number}) => f.resolve({ability: 'spell-save-damage', castId, index,
    saveId: lastSave(index).id, sourceRoll, mode: 'base', groups: [{type: 'fire', amount: 40, resistant: true}], damageUsesThisSave: true});
  assert.throws(() => attach(0), /rolled rays belonging/);
  assert.throws(() => attach(1, {id: fire.id, revision: 1}), /rolled rays belonging/);
  if (fixturePath) recordNative({spellId, phase: 'save-damage', cast: projection(), index: 0});
  attach(0, {id: fire.id, revision: 1});
  assert.equal(lastSave(0).damage?.total, 9);
  assert.equal(session(f).instances[0].damage?.locked, true);
  if (fixturePath) recordNative({spellId, phase: 'save-apply', cast: projection(), index: 0});
  apply(0);
  assert.equal(session(f).instances[0].damage?.applied, true);
  assert.equal(projection().saves?.targets[0].issue, 'target-ended');
  assert.equal(projection().nextDamage.length, 1);
  f.resolve({ability: 'spell-manual-next', castId, expectedCount: 1});
  runStage(1, 'rays-2', targets[1]);
  const acid = session(f).instances[1].damage!;
  f.resolve({ability: 'spell-save-damage', castId, index: 1, saveId: lastSave(1).id, mode: 'base', groups: [{type: 'acid', amount: 20, vulnerable: true}],
    sourceRoll: {id: acid.id, revision: 1}, damageUsesThisSave: true});
  assert.equal(lastSave(1).damage?.total, 40);
  apply(1);
  assert.deepEqual(availableSaveTriggers(saves(), 1).map(phase => phase.id), ['banish']);
  assert.equal(projection().nextDamage.length, 0);
  apply(2);
  assert.deepEqual(availableSaveTriggers(saves(), 2).map(phase => phase.id), ['petrify', 'banish']);
  const followup = (index: number, trigger: 'petrify' | 'banish', result: 'passed' | 'failed') => {
    f.resolve({ability: 'spell-target-save', castId, index, number: lastSave(index).number + 1, saveAbility: trigger === 'petrify' ? 'con' : 'wis',
      trigger, triggerConfirmed: true, result});
    apply(index);
  };
  followup(1, 'banish', 'failed');
  assert.equal(projection().saves?.targets[1].issue, 'target-ended');
  followup(2, 'petrify', 'failed');
  followup(2, 'banish', 'passed');
  followup(2, 'petrify', 'failed');
  followup(2, 'petrify', 'failed');
  assert.deepEqual(lastSave(2).triggerCount, {passed: 0, failed: 3});
  assert.equal(projection().saves?.targets[2].issue, 'target-ended');
  apply(3);
  assert.equal(projection().saves?.targets[3].issue, 'target-ended');
  assert.equal(f.runtime.spellSlotsUsed[6], 1);
}

{
  const spellId = faithfulHoundSpellId, glyph = 'glyph-of-warding';
  const houndSetup = {location:'East arch',password:'Moon gate',eligible:true as const};
  const f = c('wizard',17,[spellId,'detect-magic']);
  f.character.combat_state_json = JSON.stringify({...f.combat,turnMode:'tracked'});
  assert.throws(() => cast(f,spellId,4,{castingClass:'wizard'}),/password and a visible unoccupied position/);
  assert.equal(f.runtime.spellSlotsUsed[3],0);
  cast(f,spellId,4,{castingClass:'wizard',faithfulHound:houndSetup});
  const state = () => f.combat.classState.spellFaithfulHounds[0];
  const castId = state().cast.id;
  const view = () => desktopSpellSettlement(f.character,f.combat,state().cast);
  const snapshot = (phase: string) => { if (fixturePath) recordNative({spellId,phase,cast:view()}); };
  const entry = {ability:'spell-faithful-hound-entry',castId,target:'Scout',enteredWithinThirty:true} as const;
  const bite = {ability:'spell-faithful-hound-bite',castId,target:'Scout',hostileWithinFive:true} as const;
  const requestDamage = (tx: ReturnType<typeof state>) => ({
    ability:'spell-faithful-hound-damage',castId,attackId:tx.lastBite!.id,
  } as const);
  const nextOwnTurn = () => { f.resolve({ability:'next-turn'}); f.resolve({ability:'start-own-turn'}); };
  const distance = {ability:'spell-faithful-hound-distance',castId,casterMoved:true} as const;
  assert.equal(view().rolls,undefined);
  assert.equal(view().faithfulHound?.canBite,false);
  assert.equal(state().seconds,28800);
  assert.equal(state().attackBonus,8);
  assert.throws(() => f.resolve({...bite,turn:f.combat.classState.turn}),/new start/);
  assert.throws(() => f.resolve({ability:'spell-faithful-hound-dismiss',castId}),/available action/);
  snapshot('faithful-hound-entry');
  f.resolve({...entry,size:'tiny'});
  assert.equal(state().latestEntry?.result,'tiny');
  f.resolve({...entry,size:'small',spoken:'  MOON   gate '});
  assert.equal(state().latestEntry?.result,'password');
  f.resolve({...entry,size:'medium',spoken:'sun gate'});
  assert.equal(state().latestEntry?.result,'barked');
  nextOwnTurn();
  const skippedTurn = state().biteTurn!;
  f.resolve({ability:'spell-faithful-hound-skip',castId,turn:skippedTurn,noEligibleTarget:true});
  assert.throws(() => f.resolve({...bite,turn:skippedTurn}),/new start/);
  nextOwnTurn();
  assert.throws(() => f.resolve({...bite,turn:skippedTurn}),/new start/);
  snapshot('faithful-hound-bite');
  f.setHp(0);
  f.resolve({...bite,turn:state().biteTurn!,armorClass:1,seen:true}, sides => {assert.equal(sides,20); return 1;});
  assert.equal(state().lastBite?.outcome,'miss');
  assert.equal(currentAttack(f.combat),undefined);
  assert.throws(() => f.resolve(requestDamage(state())),/unresolved hound bite/);
  assert.throws(() => f.resolve({...bite,turn:state().biteTurn!}),/new start/);

  nextOwnTurn();
  f.setHp(100);
  const dice = [2,20];
  f.resolve({...bite,turn:state().biteTurn!,armorClass:99}, sides => {assert.equal(sides,20); return dice.shift()!;});
  assert.deepEqual(state().lastBite?.dice,[2,20]);
  assert.equal(state().lastBite?.mode,'advantage');
  assert.equal(state().lastBite?.outcome,'critical');
  assert.equal(state().lastBite?.total,28);
  snapshot('faithful-hound-critical');
  f.resolve(requestDamage(state()), sides => {assert.equal(sides,8); return 3;});
  assert.equal(state().lastBite?.damage?.dice.length,8);
  assert.throws(() => f.resolve(requestDamage(state())),/already rolled/);
  snapshot('faithful-hound-apply');
  assert.equal(desktopSpellSettlement(f.character, f.combat, state().cast, true).faithfulHound?.pending, false);
  const criticalBite = state().lastBite!;
  f.resolve({ability:'spell-faithful-hound-applied',castId,attackId:criticalBite.id,damageId:criticalBite.damage!.id,
    resistant:true,reduction:3,appliedOnTarget:true});
  assert.equal(state().lastBite?.damage?.applied?.total,10);

  nextOwnTurn();
  f.resolve({...bite,turn:state().biteTurn!,disadvantage:true}, () => 9);
  const attackId = state().lastBite!.id;
  assert.equal(state().lastBite?.mode,'normal');
  assert.equal(state().lastBite?.outcome,'pending');
  assert.throws(() => f.resolve(requestDamage(state())),/Confirm a hit/);
  snapshot('faithful-hound-outcome');
  f.resolve({ability:'spell-faithful-hound-outcome',castId,attackId,outcome:'hit'});
  snapshot('faithful-hound-distance');
  f.resolve({...distance,feet:100});
  assert.equal(state().ended,undefined);
  f.resolve({...distance,feet:101});
  assert.equal(state().ended,'too-far');
  assert.throws(() => f.resolve({ability:'spell-faithful-hound-close',castId}),/settle its pending bite/);
  f.resolve(requestDamage(state()), () => 7);
  assert.deepEqual(state().lastBite?.damage?.dice,[7,7,7,7]);
  assert.equal(desktopSpellSettlement(f.character, f.combat, state().cast, true).faithfulHound?.canClose, true);
  assert.equal(f.runtime.spellSlotsUsed[3],1);
  f.resolve({ability:'spell-faithful-hound-close',castId}, undefined, true);
  assert.deepEqual(f.combat.classState.spellFaithfulHounds,[]);

  nextOwnTurn();
  cast(f,spellId,4,{castingClass:'wizard',faithfulHound:houndSetup});
  nextOwnTurn();
  snapshot('faithful-hound-dismiss');
  f.resolve({ability:'spell-faithful-hound-dismiss',castId:state().cast.id});
  assert.equal(state().ended,'dismissed');
  assert.equal(f.combat.classState.attacks.normalUsed,true);
  assert.throws(() => f.resolve({ability:'cast-spell',spellId:'detect-magic',castingClass:'wizard',pool:'regular',slotLevel:1}),/action.*(already used|unavailable)/i);

  const w = c('wizard',17,[glyph,spellId]);
  const stored = {spellId,castingClass:'wizard',slotLevel:4,pool:'regular',targeting:'placement',eligibleTargeting:true};
  const inscribe = (password?: string) => cast(w,glyph,4,{castingClass:'wizard',glyph:{
    kind:'stored',medium:'surface',location:'East arch',trigger:'Entry',
    spell:{...stored,faithfulHoundPassword:password},
  }});
  assert.throws(() => inscribe(),/password when storing/);
  inscribe('Moon gate');
  const glyphId = w.combat.classState.spellGlyphs[0].cast.id;
  w.resolve({ability:'spell-glyph-trigger',castId:glyphId,target:'Intruder',triggerOccurred:true,affected:[]});
  w.resolve({ability:'spell-glyph-place',castId:glyphId,placement:{location:'By Intruder',nearestConfirmed:true}});
  const released = () => w.combat.classState.spellFaithfulHounds[0];
  assert.equal(released().location,'By Intruder');
  assert.equal(released().password,'Moon gate');
  assert.equal(released().attackBonus,released().cast.glyphRelease?.caster.attackBonus);
  assert.equal(released().biteTurn,undefined);
  if (fixturePath) recordNative({spellId,phase:'faithful-hound-manual-turn',cast:desktopSpellSettlement(w.character,w.combat,released().cast)});
  w.resolve({ability:'manual-effect',effect:'new-turn'});
  const firstWindow = released().biteTurn!;
  w.resolve({ability:'spell-faithful-hound-skip',castId:released().cast.id,turn:firstWindow,noEligibleTarget:true});
  w.resolve({ability:'manual-effect',effect:'new-turn'});
  assert.equal(released().biteTurn,firstWindow+1);
  assert.equal(released().seconds,28800);
  assert.throws(() => w.resolve({...bite,castId:released().cast.id,turn:firstWindow}),/new start/);
  assert.throws(() => w.resolve({ability:'spell-faithful-hound-password',castId:released().cast.id,password:'Other'}),/original password/);
  w.resolve({ability:'spell-glyph-time',castId:glyphId,seconds:28800,elapsedConfirmed:true});
  assert.equal(released().ended,'elapsed');
  const finalGlyph = w.combat.classState.spellGlyphs[0].state;
  assert.equal(finalGlyph.phase === 'triggered' && finalGlyph.remainingSeconds,0);
  w.resolve({ability:'spell-glyph-close',castId:glyphId,resolvedOrCancelled:true});
  assert.equal(released().password,'Moon gate');

  inscribe('Moon gate');
  const copy = w.combat, beforeRelease = copy.classState.spellGlyphs[0];
  if (beforeRelease.inscription.kind === 'stored') delete beforeRelease.inscription.spell.faithfulHoundPassword;
  delete beforeRelease.savedSpell!.faithfulHoundPassword;
  w.character.combat_state_json = JSON.stringify(copy);
  const oldGlyph = beforeRelease.cast.id;
  w.resolve({ability:'spell-glyph-trigger',castId:oldGlyph,target:'Intruder',triggerOccurred:true,affected:[]});
  w.resolve({ability:'spell-glyph-place',castId:oldGlyph,placement:{location:'Older position',nearestConfirmed:true}});
  const old = w.combat.classState.spellFaithfulHounds.at(-1)!;
  assert.equal(old.password,undefined);
  if (fixturePath) recordNative({spellId,phase:'faithful-hound-old-password',cast:desktopSpellSettlement(w.character,w.combat,old.cast)});
  w.resolve({ability:'spell-faithful-hound-password',castId:old.cast.id,password:'Moon gate'});
  assert.equal(w.combat.classState.spellFaithfulHounds.at(-1)?.password,'Moon gate');
}

for (const [source, spellId, level, dice, sides, bonus, limit] of [
  ['cleric','spiritual-weapon',6,3,8,2,20],
  ['wizard','arcane-sword',7,3,10,0,20],
  ['wizard','blade-of-disaster',9,4,12,0,30],
] as const) {
  const f = c(source,20,[spellId,'detect-magic']);
  f.character.combat_state_json = JSON.stringify({...f.combat,turnMode:'tracked'});
  cast(f,spellId,level,{castingClass:source});
  const roll = () => session(f);
  const castId = roll().cast.id;
  const view = () => desktopSpellSettlement(f.character,f.combat,roll().cast);
  const target = {name:'Target',kind:'creature',withinFiveFeet:true} as const;
  const object = {name:'Brazier',kind:'object',withinFiveFeet:true} as const;
  const attack = {ability:'spell-roll-attack',castId,index:0,target:target.name} as const;
  const bonusAction = {ability:'spell-weapon-bonus',castId,targets:[target]} as const;
  const position = {location:'East stair',eligible:true} as const;
  const getSlots = () => [...f.runtime.spellSlotsUsed];
  const paid = getSlots();
  const begin = {ability:'spell-weapon-initial',castId,targets:spellId === 'blade-of-disaster' ? [target,object] : [target]} as const;
  const apply = (index: number) => {
    const damage = roll().instances[index].damage!;
    f.resolve({ability:'spell-roll-applied',castId,index,damageId:damage.id,expectedDamageRevision:damage.revision});
  };
  assert.deepEqual(roll().profile.parts.map(part => [part.count,part.sides,part.bonus,part.type]), [[dice,sides,bonus,'force']]);
  assert.equal(view().weapon?.canPlace,true);
  assert.throws(() => f.resolve(attack), /next confirmed weapon target/);
  assert.throws(() => f.resolve({ability:'close-spell-rolls',castId,resolvedOrCancelled:true}), /End the floating weapon/);
  f.resolve({ability:'spell-weapon-place',castId,position});
  if (spellId === 'blade-of-disaster' && fixturePath) recordNative({spellId,phase:'weapon-two-targets',cast:view()});
  assert.throws(() => f.resolve({...bonusAction,targets:[target]}), /unavailable/);
  if (spellId === 'spiritual-weapon') assert.throws(() => f.resolve({...begin,targets:[object]}), /permitted number and type/);
  f.resolve({...begin,targets:[...begin.targets]});
  assert.throws(() => f.resolve({...attack,target:'Other'}), /next confirmed weapon target/);
  const second = {...attack,index:1,target:object.name};
  if (spellId === 'blade-of-disaster') assert.throws(() => f.resolve(second), /next confirmed weapon target/);
  f.resolve(attack, () => spellId === 'blade-of-disaster' ? 18 : 20);
  assert.equal(roll().instances[0].outcome,'critical');
  if (spellId === 'blade-of-disaster' && fixturePath) recordNative({spellId,phase:'weapon-critical',cast:view(),index:0});
  f.resolve({ability:'spell-roll-damage',castId,index:0}, rolledSides => {assert.equal(rolledSides,sides); return 2;});
  assert.equal(roll().instances[0].damage?.parts[0].dice.length,dice * (spellId === 'blade-of-disaster' ? 3 : 2));
  if (spellId === 'blade-of-disaster') assert.throws(() => f.resolve(second), /next confirmed weapon target/);
  apply(0);
  if (spellId === 'blade-of-disaster') {
    f.resolve(second, () => 1);
    assert.equal(roll().instances[1].outcome,'miss');
    assert.throws(() => f.resolve({ability:'spell-roll-damage',castId,index:1}), /attack hit/);
  }
  assert.equal(view().weapon?.canRepeat,spellId === 'arcane-sword', 'only action-cast sword can spend a bonus action on this turn');
  if (spellId !== 'arcane-sword') {
    f.resolve({ability:'next-turn'});
    f.resolve({ability:'start-own-turn'});
  }
  const repeat = {...bonusAction,targets:[target],move:{location:'West stair',eligible:true as const,feet:limit}};
  if (fixturePath) recordNative({spellId,phase:'weapon-bonus',cast:view()});
  assert.throws(() => f.resolve({...repeat,move:{...repeat.move,feet:limit + 1}}), /at most|expected number to be <=30/);
  f.resolve(repeat);
  assert.equal(view().weapon?.position?.location,'West stair');
  assert.equal(f.combat.classState.attacks.bonusUsed,true);
  assert.throws(() => f.resolve(repeat), /unavailable/);
  const index = roll().instances.length - 1;
  f.resolve({...attack,index}, () => 12);
  const attackId = roll().instances[index].attack!.id;
  f.resolve({ability:'spell-roll-outcome',castId,index,attackId,outcome:'hit'});
  assert.deepEqual(getSlots(),paid);
  if (spellId === 'arcane-sword') {
    f.resolve({ability:'spell-weapon-time',castId,seconds:60});
    assert.equal(view().weapon?.reason,'elapsed');
    assert.equal(f.combat.concentrationCastId,null);
  } else if (spellId === 'blade-of-disaster') {
    f.resolve({ability:'next-turn'});
    f.resolve({ability:'start-own-turn'});
    f.resolve({ability:'cast-spell',spellId:'detect-magic',castingClass:source,pool:'regular',slotLevel:1});
    assert.equal(view().weapon?.reason,'concentration');
  } else {
    f.resolve({ability:'next-turn'});
    f.resolve({ability:'start-own-turn'});
    f.resolve({ability:'cast-spell',spellId,castingClass:source,pool:'regular',slotLevel:2});
    assert.equal(f.combat.classState.spellRolls.find(row => row.cast.id === castId)?.weapon?.reason,'recast');
  }
  f.resolve({ability:'spell-roll-damage',castId,index}, rolledSides => {assert.equal(rolledSides,sides); return 3;});
  const result = f.combat.classState.spellRolls.find(row => row.cast.id === castId)!.instances[index].damage!;
  assert.equal(result.total,dice * 3 + bonus);
  assert.throws(() => f.resolve({ability:'close-spell-rolls',castId,resolvedOrCancelled:true}), /settle any pending attacks/);
  f.resolve({ability:'spell-roll-applied',castId,index,damageId:result.id,expectedDamageRevision:result.revision});
  f.resolve({ability:'close-spell-rolls',castId,resolvedOrCancelled:true});
  assert.equal(f.combat.classState.spellRolls.some(row => row.cast.id === castId),false);
}

{
  const spellId = 'blade-of-disaster', option = 'metamagic-empowered-spell';
  const f = fixture([{class_id:'wizard',level:17},{class_id:'sorcerer',level:3}], ['font-of-magic','metamagic-1',option], {
    _spells: [{spell_id:spellId,spellcasting_source:'wizard',is_prepared:1}],
    _rule_choices: [{choice_id:'choice--core--metamagic--3',owner_type:'class_feature',owner_id:'metamagic-1',class_id:'sorcerer',option_type:'class_feature',option_id:option,level:3}],
  });
  f.character.combat_state_json = JSON.stringify({...f.combat,turnMode:'tracked'});
  cast(f,spellId,9,{castingClass:'wizard'});
  const {cast:receipt} = session(f), castId = receipt.id;
  const project = (tabletop = true) => desktopSpellSettlement(f.character,f.combat,receipt,tabletop);
  const resolve = (selection: ClassCombatSelection, result = 2) => f.resolve(selection, () => result, true);
  const target = {name:'Target',kind:'creature',withinFiveFeet:true} as const;
  const secondTarget = {...target,name:'Other'};
  const attack = {ability:'spell-roll-attack',castId,index:0,target:target.name} as const;
  const nextAttack = {...attack,index:1,target:secondTarget.name};
  const close = {ability:'close-spell-rolls',castId,resolvedOrCancelled:true} as const;

  resolve({ability:'spell-weapon-place',castId,position:{location:'East stair',eligible:true}});
  resolve({ability:'spell-weapon-initial',castId,targets:[target,secondTarget]});
  resolve(attack,18);
  assert.equal(project().weaponAttacks?.[1]?.ready,false);
  assert.throws(() => resolve(nextAttack), /next confirmed weapon target/);
  resolve({ability:'spell-roll-damage',castId,index:0});
  assert.equal(project().weaponAttacks?.[1]?.ready,true);
  assert.equal(project(false).weaponAttacks?.[1]?.ready,false);
  resolve(nextAttack,1);
  const first = session(f).instances[0].damage!;
  assert.equal(first.applied,false);
  assert.equal(first.locked,false);
  resolve({ability:'spell-empower',castId,index:0,damageId:first.id,expectedDamageRevision:first.revision,dice:[{part:0,die:0}]},5);
  assert.equal(session(f).instances[0].damage?.total,first.total + 3);

  resolve({ability:'next-turn'});
  resolve({ability:'start-own-turn'});
  assert.equal(project().weapon?.canRepeat,true);
  resolve({ability:'spell-weapon-bonus',castId,targets:[target]});
  resolve({...attack,index:2},18);
  resolve({ability:'spell-weapon-end',castId,confirmed:true});
  assert.equal(project().weapon?.canClose,false);
  assert.throws(() => resolve(close), /settle any pending attacks/);
  resolve({ability:'spell-roll-damage',castId,index:2});
  assert.equal(project().weapon?.canClose,true);
  resolve(close);
  assert.equal(f.combat.classState.spellRolls.some(row => row.cast.id === castId),false);
}

for (const spell of catalog) {
  const combat = readCombatState(actor.character.combat_state_json);
  const properties = { castingTime: spell.casting_time, range: spell.range, duration: spell.duration,
    components: spell.components ?? null, material: spell.material ?? null, concentration: !!spell.concentration };
  const receipt = spellCastRecordSchema.parse({ id: crypto.randomUUID(), at: new Date().toISOString(), turn: 1,
    spellId: spell.id, name: spell.name_zh ?? spell.name_en, nameEn: spell.name_en, castingClass: 'sorcerer', availableSources: ['sorcerer'],
    baseLevel: spell.level, castLevel: spell.level, pool: spell.level ? 'regular' : null, metamagic: null, sorceryPoints: 0,
    original: properties, effective: properties });
  const resolve = (selection: SpellRollSelection) => resolveSpellRolls(actor.character, actor.runtime, combat, selection, crypto.randomUUID(), die);
  const targets = spellSavingThrow(spell);
  openSpellRolls(actor.character, combat, spell, receipt);
  const opened = combat.classState.spellRolls[0];
  assert.equal(!!opened, hasSpellDamage(spell), spell.id);
  if (!opened) {
    assert.ok(!targets?.hasDamage, `${spell.id} claims damage without a damage record`);
    if (fixturePath && spell.id !== 'nathair-mischief') {
      if (targets) openSpellSaves(actor.character, combat, spell, receipt, { targets: [{ name: targets.selfOnly ? actor.character.name : 'Target', metamagic: false }], eligibleTargets: true, carefulSavesNow: false, targetNotCharmer: false });
      openSpellHealing(actor.character, combat, receipt);
      const cast = desktopSpellSettlement(actor.character, combat, receipt);
      recordNative({ spellId: spell.id, phase: cast.healing ? 'healing' : cast.saves ? 'target-save' : 'receipt', cast });
    }
    counts.noDamage++;
    continue;
  }
  const { id: castId } = receipt;
  counts[opened.profile.kind]++;
  if (opened.weapon) {
    const position = {location:'East stair',eligible:true} as const;
    if (fixturePath) recordNative({spellId:spell.id,phase:'weapon-place',cast:desktopSpellSettlement(actor.character,combat,receipt)});
    resolve({ability:'spell-weapon-place',castId,position});
    resolve({ability:'spell-weapon-initial',castId,targets:[{name:'Target',kind:'creature',withinFiveFeet:true}]});
  }
  if (opened.profile.kind === 'manual') {
    if (spell.id === 'reality-break') {
      assert.deepEqual(damageStagesForSession(actor.character, opened), [], 'Reality Break needs its target’s actual turn roll');
      continue; // The paid cast, all ten faces, reductions and secondary effects are exercised above.
    }
    for (const castLevel of new Set([spell.level, spell.level ? 9 : 0])) {
      const paidCast = { ...receipt, castLevel };
      const stages = damageStagesForSession(actor.character, { ...opened, cast: paidCast });
      assert.ok(stages.length, `${spell.id} needs a staged damage profile`);
      if (spell.id === 'magic-missile') {
        const isolated = readCombatState(actor.character.combat_state_json);
        openSpellRolls(actor.character, isolated, spell, paidCast);
        if (fixturePath) recordNative({ spellId: spell.id, phase: 'missiles', cast: desktopSpellSettlement(actor.character, isolated, paidCast) });
        resolveSpellRolls(actor.character, actor.runtime, isolated, { ability: 'surge-missile-roll', castId, targets: [{name:'First', darts: 2}, {name:'Other', darts: castLevel}], targetsVisibleInRange: true }, crypto.randomUUID(), die);
        const missiles = isolated.classState.spellRolls[0].surgeMissiles!;
        assert.deepEqual(missiles.targets.map(target => target.base), [8, castLevel * 4]);
        if (fixturePath) recordNative({ spellId: spell.id, phase: 'missile-apply', cast: desktopSpellSettlement(actor.character, isolated, paidCast) });
        for (const [index, target] of missiles.targets.entries()) {
          resolveSpellRolls(actor.character, actor.runtime, isolated, {ability: 'surge-missile-applied',
            castId, index, damageId: missiles.id, finalDamage: target.base, targetRulesConfirmed: true}, crypto.randomUUID(), die);
          assert.equal(target.applied, true, `${spell.id}/${index}`);
          checkedApplications++;
        }
        assert.equal(missiles.manual, false);
        assert.ok(combatStateSchema.safeParse(isolated).success, spell.id);
        checkedStageRolls++;
        continue;
      }
      for (const stage of stages) {
        const isolated = readCombatState(actor.character.combat_state_json);
        if (stage.concentration) {
          assert.ok(paidCast.effective.concentration, spell.id);
          isolated.concentration = spell.id;
          isolated.concentrationCastId = castId;
        }
        openSpellRolls(actor.character, isolated, spell, paidCast);
        const active = isolated.classState.spellRolls[0];
        const act = (selection: SpellRollSelection) => resolveSpellRolls(actor.character, actor.runtime, isolated, selection, crypto.randomUUID(), die);
        const rollPhase = (phase: typeof stage, index: number, units = phase.units?.max) => {
          const choice = phase.parts.flatMap(part => typeof part.type === 'string' ? [] : part.type)[0];
          act({ ability: 'spell-stage-damage', castId, index, stageId: phase.id, target: 'Target', damageTriggered: true, damageType: choice, units });
          const damage = active.instances[index].damage!;
          const dice = spellStageParts(phase, active.cast, choice, units);
          assert.equal(damage.stage?.id, phase.id, spell.id);
          assert.equal(damage.manual, false, spell.id);
          assert.deepEqual(damage.parts.map(part => part.dice.length), dice.map(part => part.count), spell.id);
          assert.equal(damage.total, dice.reduce((sum, part) => sum + Math.floor(Math.max(0, part.count * die(part.sides) + part.bonus) / (part.divisor ?? 1)) * (part.repeat ?? 1), 0), spell.id);
          checkedStageRolls++;
          return damage;
        };
        const applyPhase = (damage: ReturnType<typeof rollPhase>, index: number, fixture = true) => {
          if (damage.stage?.result === 'temporary-hp') {
            const receipt = isolated.spellTempHp?.find(record => record.castId === castId);
            assert.equal(receipt?.amount, damage.total, spell.id);
            assert.equal(receipt?.status, 'external', spell.id);
            return;
          }
          if (damage.stage?.chaos && !damage.stage.typeChosen) {
            const [type] = desktopSpellSettlement(actor.character, isolated, paidCast).chaosChoices?.[index] ?? [];
            assert.ok(type, spell.id);
            act({ability: 'spell-stage-chaos-type', castId, index, damageId: damage.id, expectedDamageRevision: damage.revision, damageType: type});
          }
          if (fixturePath && fixture) recordNative({spellId: spell.id, phase: 'damage-apply', cast: desktopSpellSettlement(actor.character, isolated, paidCast), index});
          const confirmation = {ability: 'spell-roll-applied', castId, index, damageId: damage.id, expectedDamageRevision: damage.revision} as const;
          act(confirmation);
          assert.equal(damage.applied, true, `${spell.id}/${stage.id}`);
          assert.throws(() => act(confirmation), /already applied/, `${spell.id}/${stage.id}`);
          checkedApplications++;
        };
        if (stage.save && (!active.profile.savingThrow?.abilities.includes(stage.save.ability) || !spellSaveDamageRule(active.profile.savingThrow, stage.save.ability, ['weird', 'phantasmal-killer'].includes(spell.id) ? 2 : 1))) saveMismatches.add(`${spell.id}/${stage.save.ability}`);
        if (stage.after) {
          applyPhase(rollPhase(stages.find(phase => phase.id === stage.after)!, 0), 0, false);
          if (fixturePath) recordNative({ spellId: spell.id, phase: 'next', cast: desktopSpellSettlement(actor.character, isolated, paidCast) });
          act({ ability: 'spell-manual-next', castId, expectedCount: 1 });
        }
        const index = stage.after ? 1 : 0;
        if (fixturePath) recordNative({ spellId: spell.id, phase: `stage:${stage.id}`, cast: desktopSpellSettlement(actor.character, isolated, paidCast), index, target: 'Target', units: stage.units?.max, type: stage.parts.flatMap(part => typeof part.type === 'string' ? [] : part.type)[0] });
        applyPhase(rollPhase(stage, index), index);
        assert.ok(combatStateSchema.safeParse(isolated).success, `${spell.id}/${stage.id}`);
      }
    }
  } else {
    for (const [index, instance] of opened.instances.entries()) {
      if (opened.profile.kind === 'attack') {
        if (fixturePath) recordNative({ spellId: spell.id, phase: 'attack', cast: desktopSpellSettlement(actor.character, combat, receipt), index });
        resolve({ ability: 'spell-roll-attack', castId, index, target: 'Target' });
        assert.equal(instance.attack?.dice.length, 1, spell.id);
        if (fixturePath) recordNative({ spellId: spell.id, phase: 'hit', cast: desktopSpellSettlement(actor.character, combat, receipt), index });
        resolve({ ability: 'spell-roll-outcome', castId, index, attackId: instance.attack!.id, outcome: 'hit' });
      }
      if (fixturePath) recordNative({ spellId: spell.id, phase: 'damage', cast: desktopSpellSettlement(actor.character, combat, receipt), index, type: opened.profile.damageChoices[0] });
      resolve({ ability: 'spell-roll-damage', castId, index, triggerConfirmed: !!opened.profile.trigger, damageType: opened.profile.damageChoices[0] });
      assert.equal(instance.damage?.total, opened.profile.parts.reduce((total, part) => total + part.count * die(part.sides) + part.bonus, 0), spell.id);
      if (opened.profile.kind === 'attack') {
        if (fixturePath) recordNative({spellId: spell.id, phase: 'damage-apply', cast: desktopSpellSettlement(actor.character, combat, receipt), index});
        const damage = instance.damage!;
        resolve({ability: 'spell-roll-applied', castId, index, damageId: damage.id, expectedDamageRevision: damage.revision});
        assert.equal(damage.applied, true, `${spell.id}/${index}`);
        checkedApplications++;
      }
    }
    if (opened.profile.kind === 'save') {
      assert.ok(targets?.hasDamage && opened.profile.savingThrow, spell.id);
      openSpellSaves(actor.character, combat, spell, receipt, { targets: [{ name: 'Full', metamagic: false }, { name: 'Reduced', metamagic: false }], eligibleTargets: true, carefulSavesNow: false, targetNotCharmer: false });
      const saveSession = combat.classState.spellSaves[0], damage = opened.instances[0].damage!;
      const rule = spellSaveDamageRule(saveSession.profile, saveSession.profile.ability);
      assert.ok(rule && !rule.requiresFinal, spell.id);
      const groups = Object.entries(damage.parts.reduce<Record<string, number>>((amounts, part) => ({ ...amounts, [part.type]: (amounts[part.type] ?? 0) + part.total }), {}));
      for (const [index, result] of (['failed', 'passed'] as const).entries()) {
        resolveSpellSaves(actor.character, actor.runtime, combat, { ability: 'spell-target-save', castId, index, number: 1, saveAbility: saveSession.profile.ability, result }, crypto.randomUUID(), die);
        const targetSave = saveSession.targets[index].saves[0];
        const avoided = result === 'passed' && rule.success === 'none';
        if (fixturePath) recordNative({ spellId: spell.id, phase: avoided ? 'save-prevented' : 'save-damage', cast: desktopSpellSettlement(actor.character, combat, receipt), index });
        resolveSpellSaves(actor.character, actor.runtime, combat, { ability: 'spell-save-damage', castId, index, saveId: targetSave.id,
          mode: 'base', groups: groups.map(([type, amount]) => ({ type: damage.parts.find(part => part.type === type)!.type, amount })),
          sourceRoll: { id: damage.id, revision: damage.revision }, damageUsesThisSave: true }, crypto.randomUUID(), die);
        const expected = result === 'failed' ? damage.total : rule.success === 'half' ? groups.reduce((total, [, amount]) => total + Math.floor(amount / 2), 0) : 0;
        assert.equal(targetSave.damage?.total, expected, `${spell.id} (${result})`);
        if (fixturePath && !avoided) recordNative({spellId: spell.id, phase: 'save-apply', cast: desktopSpellSettlement(actor.character, combat, receipt), index});
        resolveSpellSaves(actor.character, actor.runtime, combat, {ability: 'spell-save-applied', castId, index, saveId: targetSave.id}, crypto.randomUUID(), die);
        assert.equal(targetSave.applied, true, `${spell.id} (${result})`);
        checkedApplications++;
      }
    }
  }
  assert.ok(combatStateSchema.safeParse(combat).success, spell.id);
}
assert.equal(counts.manual, 124);
assert.deepEqual([...saveMismatches], [], 'every applicable stage can use the corresponding target saving throw');
console.log(`Spell catalog: ${catalog.length} entries, ${counts.attack} attack, ${counts.save} saving throw, ${counts.manual} staged spells (${checkedStageRolls} phase rolls), ${counts.noDamage} without a damage record`);
console.log(`Spell catalog: ${checkedApplications} damage/target confirmations checked`);

const castFailures: string[] = [];
for (const spell of catalog) {
  try {
    const sources = rules.spellClasses!(spell.id);
    const subclass = sources.length ? null : queryOne(ruleDb, `
      SELECT subclass.class_id AS classId, subclass.id AS subclassId
      FROM spell_subclasses list JOIN subclasses subclass ON subclass.id = list.subclass_id
      WHERE list.spell_id = ? ORDER BY subclass.id`, [spell.id]) as { classId: string; subclassId: string } | null;
    const source = sources.find(id => id !== 'artificer' && id !== 'warlock') ?? sources[0] ?? subclass?.classId;
    assert.ok(source, spell.id);
    const f = c(source, 20, [spell.id], {
      ...(source === 'artificer' ? { _inventory: [{ equipment_id: 'thieves-tools', quantity: 1 }] } : {}),
      ...(subclass ? { _classes: [{ class_id: source, subclass_id: subclass.subclassId, level: 20 }] } : {}),
    });
    const focus = source === 'artificer' ? artificerFocusOptions(f.character)[0] : undefined;
    if (source === 'artificer') assert.ok(focus, 'artificer test caster needs a focus');
    const profile = spellSavingThrow(spell);
    cast(f, spell.id, spell.level, { castingClass: source,
      ...(focus ? { artificerFocus: { itemKey: focus.itemKey, held: true } } : {}),
      ...(spell.id === faithfulHoundSpellId ? {faithfulHound:{location:'East arch',password:'Moon gate',eligible:true}} :
        spell.id === 'glyph-of-warding' ? {glyph: {kind: 'runes', damageType: 'fire', medium: 'surface', location: 'Floor', trigger: 'Touched'}}
        : spell.id === 'symbol' ? {symbol: {effect: 'death', medium: 'surface', location: 'Floor', trigger: 'Touched'}}
        : profile && !isTrackedSummon(spell.id) && !isTrackedWard(spell.id) ? { targets: { targets: [{ name: profile.selfOnly ? f.character.name : 'Target', metamagic: false }], eligibleTargets: true } } : {}),
    });
    if (spell.id === 'glyph-of-warding') f.resolve({ability: 'spell-glyph-trigger', castId: f.combat.classState.spellCasts[0].id, target: 'Target', triggerOccurred: true});
    const state = f.combat;
    const receipt = state.classState.spellCasts.at(-1)!;
    const native = desktopSpellSettlement(f.character, state, receipt);
    assert.equal(native.spellId, spell.id);
    assert.equal(native.castingClass, source);
    assert.equal(native.castLevel, spell.level);
    assert.equal(Boolean(native.rolls), hasSpellDamage(spell) && !isTrackedWard(spell.id) && spell.id !== faithfulHoundSpellId);
    assert.equal(Boolean(native.faithfulHound),spell.id === faithfulHoundSpellId);
    assert.equal(Boolean(native.saves), Boolean(profile) && !isTrackedSummon(spell.id) && !isTrackedWard(spell.id));
    assert.equal(Boolean(native.ward), isTrackedWard(spell.id));
    assert.equal(Boolean(native.weapon), Boolean(spellWeaponRule(spell.id)));
    assert.equal(Boolean(native.summon), isTrackedSummon(spell.id));
    assert.equal(f.runtime.spellSlotsUsed.reduce((sum, value) => sum + value, 0), spell.level ? 1 : 0);
    if (spell.id === 'glyph-of-warding') {
      assert.equal(native.glyph?.state.phase, 'triggered');
      continue; // The two inscription modes, payment and targets are exercised above.
    }
    if (spell.id === 'symbol') {
      assert.deepEqual(native.saves?.symbolArea, {phase: 'inscribed'});
      continue; // Every effect and its actual activation is exercised above.
    }
    if (spell.id === 'reality-break' || spell.id === 'nathair-mischief') continue; // Dedicated turn rolls drive the save phases tested above.
    if (profile && native.saves) {
      if (spell.id === 'slow') {
        const old = structuredClone(state);
        const session = old.classState.spellSaves.find(row => row.cast.id === receipt.id)!;
        session.profile.abilities.push('dex');
        assert.deepEqual(desktopSpellSettlement(f.character, old, receipt).saves?.profile.abilities, ['wis']);
        assert.throws(() => resolveSpellSaves(f.character, f.runtime, old, {
          ability: 'spell-target-save', castId: receipt.id, index: 0, number: 1, saveAbility: 'dex', result: 'roll',
        }, crypto.randomUUID(), die), /required by this spell/);
      }
      const repeat = spellSaveRepeatRule(spell.id);
      assert.ok(repeat, `${spell.id} needs an audited saving-throw trigger rule`);
      repeatCoverage.spells++;
      for (const initialResult of ['failed', 'passed'] as const) {
        const branch = structuredClone(state);
        const resolve = (selection: Parameters<typeof resolveSpellSaves>[3]) =>
          resolveSpellSaves(f.character, f.runtime, branch, selection, crypto.randomUUID(), sides =>
            spell.id === 'prismatic-spray' && sides === 8 ? 6 : die(sides));
        const session = branch.classState.spellSaves.find(session => session.cast.id === receipt.id)!;
        const target = session.targets[0];
        const next = {ability: 'spell-target-save', castId: receipt.id, index: 0, saveAbility: profile.ability, number: 2, result: 'roll'} as const;
        const triggers = availableSaveTriggers(session, 0);
        const initialTrigger = triggers.find(phase => phase.ability === profile.ability) ?? triggers[0];
        resolve({...next, number: 1, bonus: initialResult === 'failed' ? -100 : 100,
          ...(initialTrigger ? {trigger: initialTrigger.id, triggerConfirmed: true, saveAbility: initialTrigger.ability} : {})});
        const first = target.saves[0];
        assert.equal(first.result, initialResult, spell.id);
        assert.equal(first.manual, false, spell.id);
        assert.throws(() => resolve(next), /Apply the previous target result/, spell.id);
        resolve({ability: 'spell-save-applied', castId: receipt.id, index: 0, saveId: first.id});
        const issue = repeat === 'once' ? 'single-save' :
          (repeat !== 'triggered' || spell.id === 'prismatic-spray') && initialResult === 'passed' ? 'target-ended' : null;
        const projected = desktopSpellSettlement(f.character, branch, receipt);
        assert.equal(projected.saves!.targets[0].issue, issue, spell.id);
        if (fixturePath && (initialResult === 'failed' || issue === 'target-ended')) {
          recordNative({spellId: spell.id, phase: issue ? 'target-save-finished' : 'target-follow-up', cast: projected, index: 0});
        }
        if (issue) {
          assert.throws(() => resolve(next), issue === 'single-save' ? /only once/ : /already ended/, spell.id);
          assert.equal(target.saves.length, 1, spell.id);
        } else {
          const [trigger] = availableSaveTriggers(session, 0);
          resolve({...next, ...(trigger ? {trigger: trigger.id, triggerConfirmed: true, saveAbility: trigger.ability} : {})});
          assert.equal(target.saves[1].number, 2, spell.id);
          assert.equal(target.saves[1].manual, false, spell.id);
        }
        repeatCoverage.checks++;
      }
      for (const phase of spellSaveTriggers(spell.id)) {
        const branch = structuredClone(state);
        const session = branch.classState.spellSaves.find(row => row.cast.id === receipt.id)!;
        const target = session.targets[0];
        const request = (trigger: typeof phase, number: number) => ({
          ability: 'spell-target-save', castId: receipt.id, index: 0, saveAbility: trigger.ability,
          trigger: trigger.id, triggerConfirmed: true, number, result: 'roll', bonus: -100,
        } as const);
        const resolve = (selection: Parameters<typeof resolveSpellSaves>[3]) =>
          resolveSpellSaves(f.character, f.runtime, branch, selection, crypto.randomUUID(), sides =>
            spell.id === 'prismatic-spray' && sides === 8 && phase.after ? phase.id === 'banish' ? 7 : 6 : die(sides));
        if (phase.after) {
          assert.throws(() => resolve(request(phase, 1)), /available spell trigger/, spell.id);
          const source = spellSaveTriggers(spell.id).find(other => other.id === phase.after)!;
          resolve(request(source, 1));
          resolve({ability: 'spell-save-applied', castId: receipt.id, index: 0, saveId: target.saves[0].id});
        }
        const input = request(phase, (target.saves.at(-1)?.number ?? 0) + 1);
        assert.throws(() => resolve({...input, triggerConfirmed: false}), /Confirm the selected spell trigger/, spell.id);
        assert.throws(() => resolve({...input, saveAbility: phase.ability === 'con' ? 'dex' : 'con'}), /required by this spell|available spell trigger/, spell.id);
        const before = desktopSpellSettlement(f.character, branch, receipt);
        assert.ok(before.saves!.targets[0].triggers.some(trigger => trigger.id === phase.id), spell.id);
        if (fixturePath) recordNative({spellId: spell.id, phase: 'target-trigger', cast: before, index: 0, type: phase.id});
        resolve(input);
        const save = target.saves.at(-1)!;
        assert.equal(save.trigger, phase.id, spell.id);
        assert.equal(save.ability, phase.ability, spell.id);
        assert.equal(recordedSpellSaveDamageRule(session, save)?.success, phase.damage, spell.id);
        if (spell.id === 'illusory-dragon' && phase.id === 'appearance') {
          const legacy = structuredClone(session);
          delete legacy.targets[0].triggerProgress;
          delete legacy.targets[0].saves[0].trigger;
          assert.deepEqual(availableSaveTriggers(legacy, 0).map(phase => phase.id), ['end-fear', 'breath']);
        }
        const applyTarget = () => resolve({ability: 'spell-save-applied', castId: receipt.id, index: 0, saveId: target.saves.at(-1)!.id});
        if (phase.threeResults) {
          for (const bonus of [100, -100, 100, -100]) {
            applyTarget();
            resolve({...request(phase, target.saves.at(-1)!.number + 1), bonus});
          }
          const final = target.saves.at(-1)!;
          assert.deepEqual(final.triggerCount, {passed: 2, failed: 3}, spell.id);
          applyTarget();
          assert.ok(!availableSaveTriggers(session, 0).some(other => other.id === phase.id), spell.id);
          assert.throws(() => resolve(request(phase, final.number + 1)), /ended or never affected|available spell trigger/, spell.id);
        }
        if (phase.variant) {
          const other = spellSaveTriggers(spell.id).find(other => other.variant !== phase.variant)!;
          applyTarget();
          assert.equal(session.triggerVariant, phase.variant, spell.id);
          assert.throws(() => resolve(request(other, save.number + 1)), /ended or never affected|available spell trigger/, spell.id);
        }
        assert.ok(combatStateSchema.safeParse(branch).success, spell.id);
        repeatCoverage.triggers++;
      }
    }
    if (native.temporaryHp && fixturePath) recordNative({ spellId: spell.id, phase: 'temp-hp', cast: native });
    if (spell.id === 'mirror-image') {
      assert.equal(native.mirror?.defending, true);
      assert.equal(native.mirror?.duplicates, 3);
      if (fixturePath) recordNative({ spellId: spell.id, phase: 'mirror-defense', cast: native });
    }
  } catch (error) {
    castFailures.push(`${spell.id}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
assert.deepEqual(castFailures, [], 'every catalog spell reaches native settlement from an actual casting command');
console.log(`Native projection: ${catalog.length} catalog spells accepted after casting through the shared runtime`);
console.log(`Target save follow-ups: ${repeatCoverage.spells} spells, ${repeatCoverage.checks} initial-outcome branches and ${repeatCoverage.triggers} trigger-specific saves checked`);

for (const [cls, spellId, level, amount, temporaryHp] of [
  ['warlock', 'armor-of-agathys', 3, 15, undefined],
  ['wizard', 'false-life', 2, 11, undefined],
  ['wizard', 'tenser-transformation', 6, 50, undefined],
  ['druid', 'guardian-of-nature', 4, 10, {form: 'tree'}],
  ['bard', 'enhance-ability', 2, 4, {enhancement: 'bear', target: 'self'}],
  ['bard', 'heroism', 1, 2, {target: 'self'}],
] as const) {
  const f = c(cls, 20, [spellId]);
  cast(f, spellId, level, {castingClass: cls, temporaryHp});
  const castRecord = f.combat.classState.spellCasts.at(-1)!;
  const projected = () => desktopSpellSettlement(f.character, f.combat, castRecord).temporaryHp!;
  const initial = projected();
  assert.equal(initial.amount, amount, spellId);
  assert.equal(initial.canAdvanceTime, true, spellId);
  assert.equal(initial.canStartTurn, spellId === 'heroism', spellId);
  if (initial.canStartTurn) {
    assert.equal(initial.status, 'waiting');
    assert.equal(initial.current, 0);
    f.resolve({ability: 'spell-temp-hp-turn', castId: castRecord.id, turnStarted: true});
  }
  assert.equal(projected().current, amount, spellId);
  assert.equal(projected().ownsCurrent, true, spellId);
  f.resolve({ability: 'spell-temp-hp-time', castId: castRecord.id, seconds: initial.seconds!});
  assert.equal(projected().status, 'ended', spellId);
  assert.equal(projected().current, 0, spellId);
  assert.equal(projected().canAdvanceTime, false, spellId);
}
const externalHero = c('bard', 20, ['heroism']);
cast(externalHero, 'heroism', 1, {castingClass: 'bard', temporaryHp: {target: 'other'}});
const externalHeroCast = externalHero.combat.classState.spellCasts.at(-1)!;
const otherTemp = desktopSpellSettlement(externalHero.character, externalHero.combat, externalHeroCast).temporaryHp!;
assert.equal(otherTemp.status, 'external');
assert.equal(otherTemp.canAdvanceTime, false);
assert.equal(otherTemp.canStartTurn, false);

for (const [cls, spellId] of [['warlock', 'hex'], ['ranger', 'hunters-mark']] as const) {
  const f = c(cls, 20, [spellId]);
  cast(f, spellId, 1, {castingClass: cls, targetMark: {
    target: 'Guard', eligibleCreature: true, ...(spellId === 'hex' ? {hexAbility: 'wis'} : {}),
  }});
  const castRecord = f.combat.classState.spellCasts.at(-1)!;
  const projected = () => desktopSpellSettlement(f.character, f.combat, castRecord);
  assert.equal(projected().markCheckReady, true, spellId);
  const slots = [...f.runtime.spellSlotsUsed];
  if (spellId === 'hex') {
    f.resolve({ability: 'roll-hex-target-check', castId: castRecord.id, target: 'Guard',
      attribute: 'wis', targetModifier: -2, otherMode: 'advantage', targetCanCheck: true, dc: 12}, () => 11);
  } else {
    f.resolve({ability: 'roll-ability-check', attribute: 'wis', skill: 'survival', mode: 'normal',
      markSearch: {castId: castRecord.id, target: 'Guard', findingTarget: true}}, () => 11);
  }
  const [check] = projected().markChecks;
  assert.equal(check.markEvidence?.castId, castRecord.id, spellId);
  assert.equal(check.original.manual, false, spellId);
  assert.equal(check.mode, spellId === 'hex' ? 'normal' : 'advantage', spellId);
  if (spellId === 'hex') {
    assert.equal(check.original.total, 9);
    assert.equal(check.outcome, 'failed');
  }
  assert.deepEqual(f.runtime.spellSlotsUsed, slots, spellId);
  f.resolve({ability: 'end-target-mark', castId: castRecord.id, reason: 'voluntary'});
  assert.equal(projected().markCheckReady, false, spellId);
  assert.equal(projected().markChecks[0].id, check.id, spellId);
}
console.log('Native follow-ups: six temporary HP spell lifetimes, external Heroism and both mark checks passed');

if (fixturePath) {
  writeFileSync(fixturePath, JSON.stringify(nativeCases));
  console.log(`Native widget fixtures: ${nativeCases.length} checks`);
}

console.log('Spell damage coverage: staged hit and miss, Chaos Bolt jumps, typed saves, level scaling, mixed damage, legacy events and paid-cast recovery passed');
