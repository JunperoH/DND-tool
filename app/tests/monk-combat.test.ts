import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { loadCharacterRecord } from '../server/character-store.js';
import { createTrackedCharacterRecord as createCharacterRecord } from './tracked-fixture.js';
import { queryOne } from '../server/db.js';
import { resolveClassCombat, type ClassCombatSelection, type CombatRules } from '../shared/class-combat.js';
import { combatStateSchema, readCombatState } from '../shared/combat.js';
import type { CharacterRuntimeState } from '../shared/character-runtime.js';
import type { EquipmentData, SpellData } from '../src/engine/types.js';
import { martialArtsDie, UNARMED_STRIKE } from '../shared/martial-arts.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  equipment: (id) => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id = ?', [id]) as unknown as EquipmentData | null,
  spell: (id) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
};
function fixture(level: number, extraLevels = 0) {
  const features = ['martial-arts', ...(level >= 2 ? ['ki', 'flurry-of-blows', 'patient-defense', 'step-of-the-wind'] : []),
    ...(level >= 3 ? ['deflect-missiles'] : []), ...(level >= 4 ? ['slow-fall'] : []), ...(level >= 7 ? ['monk-evasion'] : []), ...(level >= 10 ? ['purity-of-body'] : []),
    ...(level >= 5 ? ['stunning-strike'] : []), ...(level >= 6 ? ['ki-empowered-strikes'] : []),
    ...(level >= 14 ? ['diamond-soul'] : []), ...(level >= 18 ? ['empty-body'] : []), ...(level === 20 ? ['perfect-self'] : [])];
  const id = createCharacterRecord(db, { name: 'Monk rules', class_id: 'monk', level: level + extraLevels,
    max_hp: 100, current_hp: 100, ability_scores_json: '{"str":14,"dex":18,"con":14,"int":10,"wis":16,"cha":10}',
    proficiency_bonus: 2 + Math.floor((level + extraLevels - 1) / 4), weapon_prof_json: '["simple","shortsword"]', saving_throw_prof_json: '["str","dex"]',
    _classes: [{ class_id: 'monk', level }, ...(extraLevels ? [{ class_id: 'fighter', level: extraLevels }] : [])],
    _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _inventory: ['quarterstaff', 'dagger', 'spear', 'shortbow', 'rapier', 'shield'].map((equipment_id) => ({ equipment_id, quantity: 1 })),
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: 100, currentHp: 100, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: character.level, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return {
    get character() { return character; }, get runtime() { return runtime; }, get combat() { return readCombatState(character.combat_state_json); },
    resolve(selection: ClassCombatSelection, die: (sides: number) => number = () => 2) {
      const command = { type: 'resolveClassAction' as const, selection, expectedRevision: character.revision!, requestId: crypto.randomUUID() };
      const before = JSON.stringify({ character, runtime });
      let result;
      try { result = resolveClassCombat(character, runtime, command, die, rules); }
      catch (error) { assert.equal(JSON.stringify({ character, runtime }), before, 'failure leaves runtime, dice and costs unchanged'); throw error; }
      assert.ok(combatStateSchema.safeParse(result.combat).success);
      runtime = result.runtime;
      character = { ...character, revision: character.revision! + 1, current_hp: runtime.currentHp, life_status: runtime.lifeStatus,
        combat_state_json: JSON.stringify(result.combat), feature_resources_json: JSON.stringify(runtime.featureResources) };
      return result;
    },
  };
}
for (const level of [1, 4, 5, 10, 11, 16, 17, 20]) {
  const monk = fixture(level);
  monk.resolve({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: {} });
  assert.equal(monk.combat.history[0].formula, `1d${martialArtsDie(level)} + 4`);
  assert.equal(monk.combat.history[0].magicalAttack, level >= 6 ? true : undefined);
  monk.resolve({ ability: 'weapon-roll', weaponId: 'spear', kind: 'attack', options: { delivery: 'ranged' } });
  assert.equal(monk.combat.history[0].rows[0].bonus, 4 + 2 + Math.floor((level - 1) / 4), 'monk weapon thrown attacks can use DEX');
  assert.throws(() => monk.resolve({ ability: 'weapon-roll', weaponId: 'spear', kind: 'damage', options: { sneak: true } }), /Sneak Attack/, 'Martial Arts does not grant finesse');
}
const multi = fixture(5, 10);
multi.resolve({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'attack', options: {} });
assert.equal(multi.combat.history[0].rows[0].bonus, 9);
multi.resolve({ ability: 'flurry-of-blows', afterAttack: true });
assert.equal(multi.runtime.featureResources['rule:monk:ki'].used, 1);
const sequence = multi.combat.classState.monk.sequence!;
assert.equal(sequence.strikes.length, 2);
assert.throws(() => multi.resolve({ ability: 'patient-defense' }), /bonus action/);
assert.throws(() => multi.resolve({ ability: 'flurry-of-blows', afterAttack: true }), /bonus action/);
multi.resolve({ ability: 'monk-strike', sequenceId: sequence.id, index: 0, kind: 'attack', options: { mode: 'advantage' } });
assert.equal(multi.combat.history[0].rows[0].dice.length, 2);
assert.throws(() => multi.resolve({ ability: 'monk-strike', sequenceId: sequence.id, index: 0, kind: 'attack', options: {} }), /already resolved/);
assert.throws(() => multi.resolve({ ability: 'monk-strike', sequenceId: sequence.id, index: 0, kind: 'damage', options: {} }), /Confirm/);
multi.resolve({ ability: 'monk-strike', sequenceId: sequence.id, index: 0, kind: 'damage', hit: true, options: { critical: true }, manual: [15] });
assert.equal(multi.combat.history[0].formula, '2d6 + 4');
assert.equal(multi.combat.history[0].total, 15);
multi.resolve({ ability: 'monk-strike', sequenceId: sequence.id, index: 1, kind: 'miss', options: {} });
assert.ok(multi.combat.classState.monk.sequence!.strikes.every((strike) => strike.damageId));
assert.equal(multi.runtime.featureResources['rule:monk:ki'].used, 1, 'strike rolls do not spend a second ki');
assert.throws(() => multi.resolve({ ability: 'monk-strike', sequenceId: sequence.id, index: 1, kind: 'damage', hit: true, options: {} }), /already resolved/);
multi.resolve({ ability: 'next-turn' });
assert.equal(multi.combat.classState.monk.sequence, null);
assert.throws(() => multi.resolve({ ability: 'flurry-of-blows', afterAttack: true }), /own turn/);
multi.resolve({ ability: 'start-own-turn' });
multi.resolve({ ability: 'patient-defense' });
multi.resolve({ ability: 'next-turn' });
assert.ok(multi.combat.classState.monk.dodge);
multi.resolve({ ability: 'next-turn' });
assert.ok(multi.combat.classState.monk.dodge);
multi.resolve({ ability: 'start-own-turn' });
assert.equal(multi.combat.classState.monk.dodge, false);
multi.resolve({ ability: 'step-of-the-wind', maneuver: 'disengage' });
assert.equal(multi.combat.classState.monk.step, 'disengage');
multi.resolve({ ability: 'next-turn' });
assert.equal(multi.combat.classState.monk.step, null);

const armored = fixture(5);
armored.character.inventory.find((item) => item.equipment_id === 'shield')!.is_equipped = 1;
armored.resolve({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: {} });
assert.equal(armored.combat.history[0].total, 3, 'shield disables Martial Arts die and DEX');
assert.throws(() => armored.resolve({ ability: 'martial-arts', afterAttack: true }), /no armor or shield/);
armored.resolve({ ability: 'flurry-of-blows', afterAttack: true });
assert.equal(armored.runtime.featureResources['rule:monk:ki'].used, 1, 'Flurry can be used with armor or a shield');
armored.resolve({ ability: 'next-turn' }); armored.resolve({ ability: 'start-own-turn' });
armored.character.inventory.find((item) => item.equipment_id === 'shield')!.is_equipped = 0;
armored.character.inventory.find((item) => item.equipment_id === 'rapier')!.is_equipped = 1;
assert.throws(() => armored.resolve({ ability: 'martial-arts', afterAttack: true }), /only monk weapons/);

const high = fixture(20);
assert.throws(() => high.resolve({ ability: 'stunning-strike', weaponId: 'shortbow', hit: true, meleeAttack: true, target: 'Enemy', save: 'failed' }), /melee weapon/);
high.resolve({ ability: 'stunning-strike', weaponId: UNARMED_STRIKE, hit: true, meleeAttack: true, target: 'Enemy', save: 'pending' });
let stun = high.combat.classState.monk.stuns[0];
assert.equal(stun.dc, 17);
high.resolve({ ability: 'monk-stun-save', effectId: stun.id, save: 'failed' });
assert.throws(() => high.resolve({ ability: 'monk-stun-save', effectId: stun.id, save: 'passed' }), /not pending/);
high.resolve({ ability: 'next-turn' });
stun = high.combat.classState.monk.stuns[0]; assert.equal(stun.endsRemaining, 1);
high.resolve({ ability: 'next-turn' }); assert.equal(high.combat.classState.monk.stuns.length, 1);
high.resolve({ ability: 'start-own-turn' }); high.resolve({ ability: 'next-turn' });
assert.equal(high.combat.classState.monk.stuns.length, 0);
high.resolve({ ability: 'start-own-turn' }); high.resolve({ ability: 'empty-body', mode: 'invisible' });
high.resolve({ ability: 'receive-damage', amount: 11, damageType: 'fire' });
assert.equal(high.runtime.currentHp, 95);
high.resolve({ ability: 'receive-damage', amount: 11, damageType: 'force' });
assert.equal(high.runtime.currentHp, 84);
assert.throws(() => high.resolve({ ability: 'empty-body', mode: 'astral' }), /1-hour casting time/);
high.resolve({ ability: 'diamond-soul', save: 'cha', failedSave: true, roll: 2 });
assert.equal(high.combat.history[0].total, 8, 'Diamond Soul grants proficiency even without a saved CHA proficiency');
high.runtime.currentHp = 0; high.runtime.lifeStatus = 'dying'; high.character.current_hp = 0; high.character.life_status = 'dying';
high.resolve({ ability: 'diamond-soul', save: 'death', failedSave: true, roll: 4 });
assert.equal(high.runtime.deathSaveSuccesses, 1, 'death save adds proficiency and records only the replacement roll');
high.resolve({ ability: 'diamond-soul', save: 'death', failedSave: true, roll: 20 });
assert.equal(high.runtime.currentHp, 1);
assert.equal(high.runtime.deathSaveSuccesses, 0);
assert.throws(() => high.resolve({ ability: 'perfect-self', initiativeRolled: true }), /no ki remaining/);
high.runtime.featureResources['rule:monk:ki'].used = 20;
high.resolve({ ability: 'perfect-self', initiativeRolled: true });
assert.equal(high.runtime.featureResources['rule:monk:ki'].used, 16);
assert.throws(() => high.resolve({ ability: 'perfect-self', initiativeRolled: true }), /no ki remaining/);
console.log('PASS monk rules: Martial Arts scaling/equipment, multiclass, separate Flurry strikes, once-only ki, bonus actions, timed effects, target saves, Diamond Soul, death saves and Perfect Self');
const linked = fixture(5);
const hit: ClassCombatSelection = { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'damage', hit: true, options: { stunning: true }, stunTarget: 'Enemy', manual: [10] };
assert.throws(() => linked.resolve({ ...hit, hit: false }), /Confirm a hit/);
assert.throws(() => linked.resolve({ ...hit, stunTarget: undefined }), /target/);
linked.runtime.featureResources['rule:monk:ki'].used = 5;
assert.throws(() => linked.resolve(hit));
assert.equal(linked.combat.history.length, 0, 'an exhausted stun cannot leave damage or an effect behind');
linked.runtime.featureResources['rule:monk:ki'].used = 0;
linked.character.custom_ability_scores_json = '{"wis":20}';
linked.resolve({ ability: 'flurry-of-blows', afterAttack: true });
linked.resolve({ ability: 'monk-strike', sequenceId: linked.combat.classState.monk.sequence!.id, index: 0, kind: 'damage', hit: true,
  options: { stunning: true }, stunTarget: 'Enemy', stunSave: 'pending', manual: [10] });
assert.equal(linked.runtime.featureResources['rule:monk:ki'].used, 2, 'one ki for Flurry and one for the hit-triggered stun');
assert.equal(linked.combat.history[0].total, 10);
assert.equal(linked.combat.classState.monk.stuns[0].dc, 16, 'stun uses the current WIS override');
assert.equal(linked.combat.classState.monk.sequence!.strikes[0].damageId, linked.combat.history[0].id);
console.log('PASS linked Stunning Strike: hit gate, no-ki rollback, combined Flurry damage/cost/target, current DC');

const natural = fixture(5);
natural.resolve({ability:'flurry-of-blows',afterAttack:true});
const sequenceId = natural.combat.classState.monk.sequence!.id;
const firstPunch = {ability:'monk-strike',sequenceId,index:0,kind:'attack',options:{},context:{attackTarget:{target:'Guard',creature:true}}} as const;
natural.resolve(firstPunch, () => 1);
assert.throws(() => natural.resolve({...firstPunch,kind:'damage',hit:true,options:{stunning:true}}), /natural 1 misses/);
assert.equal(natural.runtime.featureResources['rule:monk:ki'].used, 1);
natural.resolve({...firstPunch,kind:'miss'});
assert.ok(natural.combat.classState.monk.sequence!.strikes[0].damageId);
const secondPunch = {...firstPunch,index:1};
natural.resolve(secondPunch, () => 20);
assert.throws(() => natural.resolve({...secondPunch,kind:'miss'}), /natural 20/);
assert.throws(() => natural.resolve({...secondPunch,kind:'damage',hit:true}), /natural 20/);
natural.resolve({...secondPunch,kind:'damage',hit:true,options:{critical:true,stunning:true}});
assert.equal(natural.combat.classState.monk.stuns[0].target, 'Guard');
assert.equal(natural.runtime.featureResources['rule:monk:ki'].used, 2);

const brawler = fixture(5, 9);
brawler.character.classes[1].class_id = 'barbarian';
brawler.character.features.push({ ...brawler.character.features[0], feature_id: 'brutal-critical-1-die' });
brawler.resolve({ ability: 'weapon-roll', weaponId: UNARMED_STRIKE, kind: 'damage', options: { critical: true } });
assert.equal(brawler.combat.history[0].rows.length, 1, 'unarmed strikes have no weapon damage die for Brutal Critical');
assert.equal(brawler.combat.history[0].formula, '2d6 + 4');

const defense = fixture(5, 7);
defense.runtime.tempHp = 3;
defense.resolve({ ability: 'slow-fall', amount: 32, falling: true, damageType: 'bludgeoning', resistant: true });
assert.equal(defense.runtime.currentHp, 100);
assert.equal(defense.runtime.tempHp, 0, 'reduce 25, then halve 7 to 3, then apply temp HP');
assert.equal(defense.combat.classState.reactionUsed, true);
assert.throws(() => defense.resolve({ ability: 'deflect-missiles', amount: 10, rangedWeaponHit: true }), /reaction was already used/);
defense.resolve({ ability: 'next-turn' });
assert.throws(() => defense.resolve({ ability: 'slow-fall', amount: 40, falling: true }), /reaction was already used/);
defense.resolve({ ability: 'start-own-turn' });
defense.character.custom_ability_scores_json = '{"dex":20}';
defense.runtime.featureResources['rule:monk:ki'].used = 5;
defense.resolve({ ability: 'deflect-missiles', amount: 13, rangedWeaponHit: true, roll: 3, catchMissile: true });
const missile = defense.combat.classState.monk.missile!;
assert.ok(missile, 'uses current DEX and own monk level to catch with no ki');
assert.equal(defense.combat.history[0].formula, '1d10 + 10');
const returned = { ability: 'return-missile' as const, missileId: missile.id, weaponId: 'dart', kind: 'attack' as const, options: {} };
assert.throws(() => defense.resolve(returned));
assert.ok(defense.combat.classState.monk.missile, 'failed return preserves the caught missile');
defense.runtime.featureResources['rule:monk:ki'].used = 0;
assert.throws(() => defense.resolve({ ...returned, weaponId: 'longsword' }), /caught missile/);
defense.resolve(returned, () => 20);
assert.equal(defense.runtime.featureResources['rule:monk:ki'].used, 1);
assert.equal(defense.combat.history[0].total, 29, 'return adds proficiency although dart is not owned');
assert.equal(defense.combat.classState.monk.missile!.outcome, 'critical');
assert.throws(() => defense.resolve(returned), /already resolved/);
assert.throws(() => defense.resolve({ ...returned, weaponId: 'javelin', kind: 'damage', hit: true }), /original caught missile/);
assert.throws(() => defense.resolve({ ...returned, kind: 'damage' }), /Confirm/);
assert.throws(() => defense.resolve({ ...returned, kind: 'damage', hit: true, options: { critical: true, stunning: true } }), /melee weapon attack/);
assert.throws(() => defense.resolve({ ...returned, kind: 'damage', hit: true }), /natural 20 is critical/);
defense.resolve({ ...returned, kind: 'damage', hit: true, options: { critical: true } });
assert.equal(defense.combat.history[0].formula, '2d6 + 5');
assert.equal(defense.runtime.featureResources['rule:monk:ki'].used, 1, 'return attack plus damage costs only one ki');
assert.throws(() => defense.resolve({ ...returned, kind: 'damage', hit: true }), /already resolved/);
defense.resolve({ ability: 'next-turn' });
assert.throws(() => defense.resolve({ ...returned, kind: 'keep' }), /no longer available/);

const catchGate = fixture(3);
catchGate.resolve({ ability: 'deflect-missiles', amount: 9, rangedWeaponHit: true, roll: 1, catchMissile: true, resistant: true });
assert.equal(catchGate.runtime.currentHp, 100);
assert.equal(catchGate.combat.classState.monk.missile, null, 'resistance rounding residual 1 to 0 does not let you catch');
assert.throws(() => fixture(2).resolve({ ability: 'deflect-missiles', amount: 9, rangedWeaponHit: true }));
assert.throws(() => fixture(3).resolve({ ability: 'slow-fall', amount: 9, falling: true }));

const evader = fixture(10);
evader.resolve({ ability: 'monk-evasion', amount: 11, dexteritySaveForHalf: true, save: 'failed', resistant: true, vulnerable: true });
assert.equal(evader.runtime.currentHp, 96, '11 -> 5 (Evasion) -> 2 (resistance) -> 4 (vulnerability)');
evader.resolve({ ability: 'monk-evasion', amount: 100, dexteritySaveForHalf: true, save: 'passed' });
assert.equal(evader.runtime.currentHp, 96);
assert.equal(evader.combat.classState.reactionUsed, false);
evader.resolve({ ability: 'receive-damage', amount: 100, damageType: 'poison', vulnerable: true });
assert.equal(evader.runtime.currentHp, 96, 'Purity of Body poison damage immunity takes priority');
assert.throws(() => evader.resolve({ ability: 'receive-damage', amount: 11, evasion: 'failed' }), /Dexterity save/);
assert.throws(() => evader.resolve({ ability: 'receive-damage', amount: 11, evasion: 'passed', dexteritySaveForHalf: true, mitigation: { kind: 'slow-fall', falling: true } }), /not an attack or fall/);
assert.throws(() => fixture(6).resolve({ ability: 'receive-damage', amount: 11, evasion: 'failed', dexteritySaveForHalf: true }));

for (const [classId, level, feature] of [['rogue', 7, 'rogue-evasion'], ['ranger', 15, 'hunter--option--evasion']] as const) {
  const other = fixture(level);
  other.character.classes[0].class_id = classId;
  other.character.features = [{ ...other.character.features[0], feature_id: feature }];
  other.resolve({ ability: classId === 'rogue' ? 'rogue-evasion' : 'superior-hunters-defense-evasion', amount: 11, dexteritySaveForHalf: true, save: 'failed' });
  assert.equal(other.runtime.currentHp, 95);
}
const dodger = fixture(7);
dodger.character.classes[0].class_id = 'rogue';
dodger.character.features = [{ ...dodger.character.features[0], feature_id: 'uncanny-dodge' }];
dodger.resolve({ ability: 'uncanny-dodge', damage: 11, visibleAttacker: true });
assert.throws(() => dodger.resolve({ ability: 'receive-damage', amount: 11, uncannyDodge: true, visibleAttacker: true }), /reaction was already used/);
console.log('PASS defensive rules: reductions/resistance/temp HP, reaction sharing/reset, catch gate, no-ki catch/return rollback, separate return critical/cost, expiry, Evasion across classes and poison immunity');

for (const weaponId of ['dart', 'longbow']) {
  const strong = fixture(5);
  strong.character.custom_ability_scores_json = '{"str":20,"dex":10}';
  strong.resolve({ ability: 'deflect-missiles', amount: 1, rangedWeaponHit: true, roll: 1, catchMissile: true });
  assert.equal(strong.combat.history[0].purpose, 'reduction');
  const choice = { ability: 'return-missile' as const, missileId: strong.combat.classState.monk.missile!.id, weaponId, kind: 'attack' as const, options: {} };
  if (weaponId === 'longbow') assert.throws(() => strong.resolve({ ...choice, options: { ability: 'str' } }), /does not support that ability/);
  strong.resolve(choice, () => 10);
  assert.equal(strong.combat.history[0].total, weaponId === 'dart' ? 18 : 13, 'finesse dart can use STR; Martial Arts does not replace a ranged arrow’s DEX with STR');
}
