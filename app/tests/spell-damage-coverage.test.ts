import { artificerFocusOptions } from '../shared/artificer-focus.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne, queryAll } from '../server/db.js';
import { classCombatCommandSchema, resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';

import { automaticSpellDamage, hasSpellDamage } from '../shared/spell-damage-source.js';
import { spellSavingThrow } from '../shared/spell-save-rules.js';
import { spellCastRecordSchema } from '../shared/spell-cast-state.js';
import { spellSaveDamageRule, spellSaveProfileSchema } from '../shared/spell-save-state.js';
import { openSpellRolls, resolveSpellRolls, type SpellRollSelection } from '../shared/spell-rolls.js';
import { openSpellSaves, resolveSpellSaves } from '../shared/spell-saves.js';
import { damageStagesForSession } from '../shared/spell-roll-rules.js';
import { spellStageParts } from '../shared/spell-damage-stages.js';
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




const c = (cls = 'warlock', level = 5, spells = ['arms-of-hadar'], extra = {}) => fixture([{ class_id: cls, level }], [], {
  _spells: spells.map(spell_id => ({ spell_id, spellcasting_source: cls, is_prepared: 1 })), ...extra });
const session = (f: ReturnType<typeof c>) => f.combat.classState.spellRolls.at(-1)!;
const cast = (f: ReturnType<typeof c>, spellId: string, level: number, extra = {}) => {
  f.runtime.spellSlotsTotal = [4,3,3,3,3,3,3,3,3]; f.runtime.spellSlotsUsed = Array(9).fill(0);
  return f.resolve({ ability: 'cast-spell', spellId, ...(level ? { pool: 'regular' as const, slotLevel: level } : {}), ...extra });
};
const damage = (f: ReturnType<typeof c>, rolls: number[][], index = 0) => f.resolve({ ability: 'spell-roll-damage', castId: session(f).cast.id, index, rolls });

// The reported spell gets an actual paid-cast damage record and correctly halves a successful STR save.
const hadar = c(); cast(hadar, 'arms-of-hadar', 1);
assert.equal(session(hadar).profile.parts[0].count, 2); assert.equal(session(hadar).profile.parts[0].sides, 6);
assert.equal(session(hadar).profile.parts[0].type, 'necrotic'); assert.equal(session(hadar).profile.savingThrow!.ability, 'str');
assert.equal(session(hadar).profile.savingThrow!.success, 'half'); damage(hadar, [[3,4]]);
const frozenDC = session(hadar).profile.savingThrow!.dc, castId = session(hadar).cast.id;
hadar.character.custom_ability_scores_json = '{"cha":30}';
assert.throws(() => hadar.resolve({ ability: 'spell-roll-targets', castId, targets: ['Enemy','enemy'], eligibleTargets: true }), /each target/);
hadar.resolve({ ability: 'spell-roll-targets', castId, targets: ['Success','Failure'], eligibleTargets: true });
assert.equal(hadar.combat.classState.spellSaves[0].profile.dc, frozenDC);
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
wall.resolve({ ability: 'spell-target-save', castId: wallId, index: 0, number: 1, saveAbility: 'con', result: 'passed' });
const wallSaveId = wall.combat.classState.spellSaves[0].targets[0].saves[0].id;
function assignWallDamage(index: number) {
  const damage = session(wall).instances[index].damage!;
  wall.resolve({ ability: 'spell-save-damage', castId: wallId, index: 0, saveId: wallSaveId, mode: 'base', damageUsesThisSave: true,
    groups: [{ type: 'cold', amount: damage.total }], sourceRoll: { id: damage.id, revision: damage.revision } });
}
rollPhase(wall, 0, 'appears'); nextPhase(wall);
assert.throws(() => assignWallDamage(0), /different saving throw or target/);
rollPhase(wall, 1, 'mist'); assignWallDamage(1);
assert.equal(wall.combat.classState.spellSaves[0].targets[0].saves[0].damage?.total, 9);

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
const saveMismatches = new Set<string>();
const die = (sides: number) => Math.min(3, sides);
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
    counts.noDamage++;
    continue;
  }
  const { id: castId } = receipt;
  counts[opened.profile.kind]++;
  if (opened.profile.kind === 'manual') {
    for (const castLevel of new Set([spell.level, spell.level ? 9 : 0])) {
      const paidCast = { ...receipt, castLevel };
      const stages = damageStagesForSession(actor.character, { ...opened, cast: paidCast });
      assert.ok(stages.length, `${spell.id} needs a staged damage profile`);
      if (spell.id === 'magic-missile') {
        const isolated = readCombatState(actor.character.combat_state_json);
        openSpellRolls(actor.character, isolated, spell, paidCast);
        resolveSpellRolls(actor.character, actor.runtime, isolated, { ability: 'surge-missile-roll', castId, targets: [{name:'First', darts: 2}, {name:'Other', darts: castLevel}], targetsVisibleInRange: true }, crypto.randomUUID(), die);
        const missiles = isolated.classState.spellRolls[0].surgeMissiles!;
        assert.deepEqual(missiles.targets.map(target => target.base), [8, castLevel * 4]);
        assert.equal(missiles.manual, false);
        assert.ok(combatStateSchema.safeParse(isolated).success, spell.id);
        checkedStageRolls++;
        continue;
      }
      for (const stage of stages) {
        const isolated = readCombatState(actor.character.combat_state_json);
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
        };
        if (stage.save && (!active.profile.savingThrow?.abilities.includes(stage.save.ability) || !spellSaveDamageRule(active.profile.savingThrow, stage.save.ability, ['weird', 'phantasmal-killer'].includes(spell.id) ? 2 : 1))) saveMismatches.add(`${spell.id}/${stage.save.ability}`);
        if (stage.after) {
          rollPhase(stages.find(phase => phase.id === stage.after)!, 0);
          act({ ability: 'spell-manual-next', castId, expectedCount: 1 });
        }
        rollPhase(stage, stage.after ? 1 : 0);
        assert.ok(combatStateSchema.safeParse(isolated).success, `${spell.id}/${stage.id}`);
      }
    }
  } else {
    for (const [index, instance] of opened.instances.entries()) {
      if (opened.profile.kind === 'attack') {
        resolve({ ability: 'spell-roll-attack', castId, index, target: 'Target' });
        assert.equal(instance.attack?.dice.length, 1, spell.id);
        resolve({ ability: 'spell-roll-outcome', castId, index, attackId: instance.attack!.id, outcome: 'hit' });
      }
      resolve({ ability: 'spell-roll-damage', castId, index, triggerConfirmed: !!opened.profile.trigger, damageType: opened.profile.damageChoices[0] });
      assert.equal(instance.damage?.total, opened.profile.parts.reduce((total, part) => total + part.count * die(part.sides) + part.bonus, 0), spell.id);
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
        resolveSpellSaves(actor.character, actor.runtime, combat, { ability: 'spell-save-damage', castId, index, saveId: targetSave.id,
          mode: 'base', groups: groups.map(([type, amount]) => ({ type: damage.parts.find(part => part.type === type)!.type, amount })),
          sourceRoll: { id: damage.id, revision: damage.revision }, damageUsesThisSave: true }, crypto.randomUUID(), die);
        const expected = result === 'failed' ? damage.total : rule.success === 'half' ? groups.reduce((total, [, amount]) => total + Math.floor(amount / 2), 0) : 0;
        assert.equal(targetSave.damage?.total, expected, `${spell.id} (${result})`);
      }
    }
  }
  assert.ok(combatStateSchema.safeParse(combat).success, spell.id);
}
assert.equal(counts.manual, 122);
assert.deepEqual([...saveMismatches], [], 'every applicable stage can use the corresponding target saving throw');
console.log(`Spell catalog: ${catalog.length} entries, ${counts.attack} attack, ${counts.save} saving throw, ${counts.manual} staged spells (${checkedStageRolls} phase rolls), ${counts.noDamage} without a damage record`);

console.log('Spell damage coverage: staged hit and miss, Chaos Bolt jumps, typed saves, level scaling, mixed damage, legacy events and paid-cast recovery passed');
