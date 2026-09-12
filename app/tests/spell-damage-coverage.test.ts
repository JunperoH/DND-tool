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

console.log('Spell damage coverage: Arms of Hadar, shared level tables, class-neutral damage, mixed types, normal target saves, manual staged events, non-damage exclusions and paid-cast recovery passed');
