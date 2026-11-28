import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { getWildShapeForm } from '../server/wild-shape-catalog.js';
import { resolveClassCombat, type ClassCombatSelection } from '../shared/class-combat.js';
import { readCombatState } from '../shared/combat.js';
import { DRUID_FEATURES as F, WILD_SHAPE_RESOURCE } from '../shared/wild-shape-forms.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { SpellData, EquipmentData } from '../src/engine/types.js';
import { UNARMED_STRIKE } from '../shared/martial-arts.js';
import { spellAttackDelivery } from '../shared/spell-roll-rules.js';

assert.equal(spellAttackDelivery({ rulesEn: 'Make a melee spell attack against the target.' }), 'melee');
assert.equal(spellAttackDelivery({ rulesEn: 'Make a ranged spell attack against the target.' }), 'ranged');
assert.equal(spellAttackDelivery({ rulesEn: 'Range: 30 feet.' }), null);
assert.equal(spellAttackDelivery({ rulesEn: 'Make a melee spell attack or a ranged spell attack.' }), null);
assert.equal(spellAttackDelivery({ delivery: 'ranged', rulesEn: 'Make a melee spell attack.' }), 'ranged');

const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
function spell(id: string) {
  const stmt = rules.prepare('SELECT * FROM spells WHERE id = ?');
  try { stmt.bind([id]); return stmt.step() ? stmt.getAsObject() as unknown as SpellData : null; } finally { stmt.free(); }
}
function equipment(id: string) {
  const stmt = rules.prepare('SELECT * FROM equipment WHERE id = ?');
  try { stmt.bind([id]); return stmt.step() ? stmt.getAsObject() as unknown as EquipmentData : null; } finally { stmt.free(); }
}
function fixture(druidLevel = 20, extras: { class_id: string; level: number }[] = [], features: string[] = []) {
  const all = [F.wildShape, F.circleForms, F.combatWildShape, F.elementalShape, F.beastSpells, F.archdruid, ...features];
  const id = createCharacterRecord(db, { name: 'Form cross attacks', class_id: 'druid', level: druidLevel + extras.reduce((sum, row) => sum + row.level, 0), max_hp: 30, current_hp: 21,
    ability_scores_json: '{"str":8,"dex":10,"con":14,"int":14,"wis":18,"cha":16}',
    _classes: [{ class_id: 'druid', level: druidLevel }, ...extras], _features: all.map(feature_id => ({ feature_id, name: feature_id })),
    _rule_choices: features.includes('metamagic-empowered-spell') ? [{ choice_id: 'choice--core--metamagic--3', owner_type: 'class_feature', owner_id: 'metamagic-1', class_id: 'sorcerer', option_type: 'class_feature', option_id: 'metamagic-empowered-spell', level: 3 }] : [],
    _spells: ['primal-savagery', 'produce-flame', 'thorn-whip', 'fire-bolt', 'shatter', 'hunger-of-hadar'].map(spell_id => ({ spell_id, spellcasting_source: 'druid', is_prepared: 1 })) });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: 30, currentHp: 21, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: druidLevel, hitDiceUsed: 0, constitutionModifier: 2, spellSlotsTotal: [4, 3, 3, 3, 2, 1, 1, 1, 1], spellSlotsUsed: Array(9).fill(0),
    pactSlotsTotal: 0, pactSlotsUsed: 0, featureResources: { [WILD_SHAPE_RESOURCE]: { max: 2, used: 0, reset: 'short' }, 'rule:sorcerer:font-of-magic': { max: 3, used: 0, reset: 'long' }, 'rule:monk:ki': { max: 3, used: 0, reset: 'short' } } };
  function act(selection: ClassCombatSelection, dice: number[] = []) {
    const before = structuredClone({ character, runtime });
    let result;
    try { result = resolveClassCombat(character, runtime, { type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: character.revision!, selection }, () => dice.shift() ?? 4,
      { form: id => getWildShapeForm(rules, id), equipment, spell }); }
    finally { assert.deepEqual({ character, runtime }, before, 'failed and successful resolvers leave inputs immutable'); }
    runtime = result.runtime;
    const body = runtime.wildShape?.original ?? runtime;
    character = { ...character, revision: character.revision! + 1, current_hp: body.currentHp, life_status: body.lifeStatus!, combat_state_json: JSON.stringify(result.combat) };
    return result;
  }
  const transform = (formId: string) => act({ ability: 'wild-shape', formId, timing: 'bonus', seen: true, mergeEquipment: true });
  return { act, transform, get character() { return character; }, get state() { return readCombatState(character.combat_state_json); } };
}
const unarmed = (target: string, creature = true, packTactics = false): ClassCombatSelection => ({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'attack', options: {}, context: { formTarget: { target, creature, packTactics } } });
const turn = (f: ReturnType<typeof fixture>) => { f.act({ ability: 'next-turn' }); f.act({ ability: 'start-own-turn' }); };
const cast = (f: ReturnType<typeof fixture>, spellId: string, level = 0) => {
  f.act({ ability: 'cast-spell', spellId, ...(level ? { pool: 'regular' as const, slotLevel: level } : {}) });
  return f.state.classState.spellRolls.at(-1)!;
};
try {
  const wolf = fixture(); wolf.transform('wolf');
  assert.throws(() => wolf.act({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'attack', options: {} }), /target/);
  wolf.act(unarmed('Guard', true, true), [2, 16]);
  assert.equal(wolf.state.history[0].mode, 'advantage');
  const wh = wolf.state.classState.druid.weaponHits[0];
  assert.equal(wh.target.packTactics, true);
  assert.throws(() => wolf.act({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: {}, hit: true, context: { formTarget: { target: 'Another' } } }), /recorded/);
  wolf.act({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: { mode: 'disadvantage' }, hit: true, context: { formAttackId: wh.id, formTarget: { target: 'Changed', creature: false } } });
  assert.equal(wolf.state.history[0].mode, 'advantage'); assert.equal(wolf.state.history[0].total, 2);
  assert.throws(() => wolf.act({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: {}, hit: true, context: { formAttackId: wh.id } }), /unavailable/);
  turn(wolf); wolf.act(unarmed('Guard', true, true), [1, 1]); const miss = wolf.state.classState.druid.weaponHits[0];
  wolf.act({ ability: 'wild-shape-weapon-miss', hitId: miss.id }); assert.equal(wolf.state.classState.druid.weaponHits.length, 0);

  const earth = fixture(); earth.transform('earth-elemental');
  earth.act(unarmed('Gate', false), [20]); const eh = earth.state.classState.druid.weaponHits[0];
  earth.act({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: { critical: true }, hit: true, context: { formAttackId: eh.id } });
  assert.equal(earth.state.history[0].total, 12); assert.match(earth.state.history[0].formula, /^2 ×/);
  assert.throws(() => earth.act({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: { sneak: true }, hit: true, context: { formTarget: { target: 'Gate', creature: false } } }), /creature/);

  const sequence = fixture(); sequence.transform('wolf'); turn(sequence);
  const action = sequence.act({ ability: 'start-attack-action', source: 'normal', actionAvailable: true }).combat.classState.attacks.action!;
  sequence.act({ ...unarmed('Guard', true, true), ability: 'sequence-strike', source: 'action', sequenceId: action.id, index: 0 }, [2, 16]);
  const sh = sequence.state.classState.druid.weaponHits[0]; assert.match(sh.scope!, /^action:/);
  assert.throws(() => sequence.act({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: {}, hit: true, context: { formAttackId: sh.id } }), /original attack sequence/);
  sequence.act({ ability: 'finish-attack-action', sequenceId: action.id }); assert.equal(sequence.state.classState.druid.weaponHits.length, 0);
  assert.throws(() => sequence.act({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: {}, hit: true, context: { formAttackId: sh.id } }), /unavailable/);

  const monk = fixture(17, [{ class_id: 'monk', level: 3 }], ['martial-arts', 'flurry-of-blows', 'deflect-missiles']);
  monk.transform('wolf'); turn(monk);
  const flurry = monk.act({ ability: 'flurry-of-blows', afterAttack: true }).combat.classState.monk.sequence!;
  monk.act({ ability: 'monk-strike', sequenceId: flurry.id, index: 0, kind: 'attack', options: {}, context: { formTarget: { target: 'Guard', packTactics: true } } }, [2, 16]);
  const monkHit = monk.state.classState.druid.weaponHits[0]; assert.match(monkHit.scope!, /^monk:/);
  assert.throws(() => monk.act({ ability: 'monk-strike', sequenceId: flurry.id, index: 1, kind: 'damage', options: {}, hit: true, context: { formAttackId: monkHit.id } }), /recorded form target/);
  monk.act({ ability: 'monk-strike', sequenceId: flurry.id, index: 0, kind: 'damage', options: {}, hit: true });
  assert.equal(monk.state.history[0].total, 6); assert.ok(monk.state.classState.monk.sequence!.strikes[0].damageId);
  turn(monk);
  monk.act({ ability: 'deflect-missiles', amount: 1, damageType: 'piercing', rangedWeaponHit: true, catchMissile: true, roll: 4 });
  const missile = monk.state.classState.monk.missile!;
  monk.act({ ability: 'return-missile', missileId: missile.id, weaponId: 'longbow', kind: 'attack', options: {}, context: { formTarget: { target: 'Archer', packTactics: true } } }, [2,16]);
  assert.match(monk.state.classState.druid.weaponHits[0].scope!, /^missile:/);
  monk.act({ ability: 'return-missile', missileId: missile.id, weaponId: 'longbow', kind: 'damage', options: {}, hit: true });
  assert.equal(monk.state.history[0].total, 6); assert.ok(monk.state.classState.monk.missile!.damageId);

  const hyena = fixture(); hyena.transform('giant-hyena'); turn(hyena);
  hyena.act({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: {}, hit: true, context: { formTarget: { target: 'Guard' } } });
  hyena.act({ ability: 'wild-shape-rampage', hitId: hyena.state.classState.druid.rampageHits[0].id, reducedToZero: true, movement: 10 });
  assert.equal(hyena.state.classState.attacks.bonusUsed, true);

  const pack = fixture(); pack.transform('wolf'); const ps = cast(pack, 'produce-flame');
  pack.act({ ability: 'spell-roll-attack', castId: ps.cast.id, index: 0, target: 'Guard', formTarget: { packTactics: true }, rolls: [2, 16] });
  assert.equal(pack.state.classState.spellRolls.at(-1)!.instances[0].attack!.mode, 'advantage');
  const shark = fixture(); shark.transform('hunter-shark'); const bs = cast(shark, 'thorn-whip');
  assert.equal(bs.profile.delivery, 'melee', 'Thorn Whip remains melee despite 30-ft. range');
  shark.act({ ability: 'spell-roll-attack', castId: bs.cast.id, index: 0, target: 'Guard', mode: 'disadvantage', formTarget: { bloodFrenzy: true }, rolls: [9] });
  assert.equal(shark.state.history[0].mode, 'normal');
  turn(shark); const rs = cast(shark, 'produce-flame');
  assert.throws(() => shark.act({ ability: 'spell-roll-attack', castId: rs.cast.id, index: 0, target: 'Guard', formTarget: { bloodFrenzy: true }, rolls: [9, 12] }), /conditions/);

  const siege = fixture(); siege.transform('earth-elemental'); const fs = cast(siege, 'fire-bolt');
  assert.throws(() => siege.act({ ability: 'spell-roll-attack', castId: fs.cast.id, index: 0, target: 'Gate', formTarget: { creature: false }, rolls: [20] }), /target/);
  siege.act({ ability: 'spell-roll-attack', castId: fs.cast.id, index: 0, target: 'Gate', formTarget: { creature: false }, eligibleObject: true, rolls: [20] });
  turn(siege); siege.act({ ability: 'end-wild-shape' });
  siege.act({ ability: 'spell-roll-damage', castId: fs.cast.id, index: 0, rolls: [[1, 2, 3, 4, 5, 6, 7, 8]] });
  assert.equal(siege.state.history[0].total, 72); assert.match(siege.state.history[0].formula, /^2 ×/);
  assert.deepEqual(siege.state.history[0].rows[0].dice, [1, 2, 3, 4, 5, 6, 7, 8]);

  const area = fixture(); area.transform('earth-elemental'); const as = cast(area, 'shatter', 2);
  area.act({ ability: 'spell-roll-damage', castId: as.cast.id, index: 0, rolls: [[3, 4, 5]] });
  const ad = area.state.classState.spellRolls.at(-1)!.instances[0].damage!;
  const object: ClassCombatSelection = { ability: 'spell-object-damage', castId: as.cast.id, index: 0, damageId: ad.id, expectedDamageRevision: ad.revision, target: 'Gate', eligibleObject: true, modifiers: [{ type: 'thunder', resistant: true }] };
  area.act(object); const objectResult = area.state.classState.spellRolls.at(-1)!.instances[0].damage!.objects![0];
  assert.deepEqual([objectResult.groups[0].base, objectResult.total], [24, 12]);
  assert.equal(area.state.classState.spellRolls.at(-1)!.instances[0].damage!.total, 12, 'shared creature damage is not doubled');
  assert.throws(() => area.act(object), /distinct/);
  area.act({ ability: 'spell-roll-applied', castId: as.cast.id, index: 0, damageId: ad.id, expectedDamageRevision: ad.revision });
  turn(area); area.act({ ability: 'end-wild-shape' });
  area.act({ ability: 'spell-object-applied', castId: as.cast.id, index: 0, objectId: objectResult.id });
  assert.ok(area.state.classState.spellRolls.at(-1)!.instances[0].damage!.objects![0].applied);

  const spellRampage = fixture(); spellRampage.transform('giant-hyena'); turn(spellRampage); const hs = cast(spellRampage, 'primal-savagery');
  spellRampage.act({ ability: 'spell-roll-attack', castId: hs.cast.id, index: 0, target: 'Guard', rolls: [20] });
  spellRampage.act({ ability: 'spell-roll-damage', castId: hs.cast.id, index: 0, rolls: [[1, 1, 1, 1, 1, 1, 1, 1]] });
  spellRampage.act({ ability: 'wild-shape-rampage', hitId: spellRampage.state.classState.druid.rampageHits[0].id, reducedToZero: true });
  assert.ok(spellRampage.state.classState.spellRolls.at(-1)!.instances[0].damage!.locked);
  assert.ok(spellRampage.state.classState.spellRolls.at(-1)!.instances[0].damage!.applied);
  // A paid spell roll is durable; applying a later die replacement must not multiply an already doubled total again.
  const empowered = fixture(17, [{ class_id: 'sorcerer', level: 3 }], ['font-of-magic', 'metamagic-1', 'metamagic-empowered-spell']);
  const pendingCast = cast(empowered, 'fire-bolt'); empowered.transform('earth-elemental');
  empowered.act({ ability: 'spell-roll-attack', castId: pendingCast.cast.id, index: 0, target: 'Gate', formTarget: { creature: false }, eligibleObject: true, rolls: [20] });
  empowered.act({ ability: 'spell-roll-damage', castId: pendingCast.cast.id, index: 0, rolls: [[1,2,3,4,5,6,7,8]] });
  const beforeEmpower = empowered.state.classState.spellRolls.at(-1)!.instances[0].damage!;
  empowered.act({ ability: 'spell-empower', castId: pendingCast.cast.id, index: 0, damageId: beforeEmpower.id, expectedDamageRevision: beforeEmpower.revision, dice: [{ part: 0, die: 0 }], rolls: [10] });
  const afterEmpower = empowered.state.classState.spellRolls.at(-1)!.instances[0].damage!;
  assert.equal(afterEmpower.total, 90); assert.equal(afterEmpower.parts[0].dice[0].original, 1); assert.equal(afterEmpower.parts[0].dice[0].value, 10);
  assert.equal(empowered.state.history[1].total, 72, 'old damage history remains immutable');
  assert.equal(empowered.state.classState.spellRolls.at(-1)!.empowered!.used, 1);
  console.log('Form cross attacks: unarmed shared traits/frozen targets/critical/expiry, weapon rider object gates, melee/ranged spell advantage, Siege raw critical after reversion, typed object receipts without changing creature damage, and spell Rampage passed');
} finally { db.close(); rules.close(); }
