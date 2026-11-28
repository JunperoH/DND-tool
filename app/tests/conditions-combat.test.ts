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
import { activeConditions, cannotAct } from '../shared/conditions.js';
import { rollAction, type CombatAction } from '../src/lib/combat-presets.js';

const SQL = await initSqlJs();
const db = new SQL.Database();
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const ruleDb = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
const rules: CombatRules = {
  equipment: (id) => queryOne(ruleDb, 'SELECT * FROM equipment WHERE id = ?', [id]) as unknown as EquipmentData | null,
  spell: (id) => queryOne(ruleDb, 'SELECT * FROM spells WHERE id = ?', [id]) as unknown as SpellData | null,
};
function fixture(classId: string, level: number, features: string[], charisma = 18) {
  const id = createCharacterRecord(db, { name: 'Effects rules', class_id: classId, level,
    max_hp: 100, current_hp: 100, ability_scores_json: JSON.stringify({ str: 14, dex: 18, con: 14, int: 10, wis: 16, cha: charisma }),
    proficiency_bonus: 2 + Math.floor((level - 1) / 4), weapon_prof_json: '["simple","martial"]',
    _classes: [{ class_id: classId, level }], _features: features.map((feature_id) => ({ feature_id, name: feature_id })),
    _inventory: [{ equipment_id: 'quarterstaff', quantity: 1 }],
  });
  let character = loadCharacterRecord(db, id, false)!;
  let runtime: CharacterRuntimeState = { maxHp: 100, currentHp: 100, tempHp: 0, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: level, hitDiceUsed: 0, spellSlotsTotal: [], spellSlotsUsed: [], pactSlotsTotal: 0, pactSlotsUsed: 0,
    featureResources: JSON.parse(character.feature_resources_json!) };
  return { get character() { return character; }, get runtime() { return runtime; }, get combat() { return readCombatState(character.combat_state_json); },
    resolve(selection: ClassCombatSelection, die: (sides: number) => number = () => 2) {
      const command = { type: 'resolveClassAction' as const, selection, expectedRevision: character.revision!, requestId: crypto.randomUUID() };
      const before = JSON.stringify({ character, runtime });
      let result;
      try { result = resolveClassCombat(character, runtime, command, die, rules); }
      catch (error) { assert.equal(JSON.stringify({ character, runtime }), before, 'failed effect, roll or cure leaves all state unchanged'); throw error; }
      assert.ok(combatStateSchema.safeParse(result.combat).success);
      runtime = result.runtime;
      character = { ...character, revision: character.revision! + 1, current_hp: runtime.currentHp, life_status: runtime.lifeStatus,
        combat_state_json: JSON.stringify(result.combat), feature_resources_json: JSON.stringify(runtime.featureResources) };
      return command.requestId;
    },
  };
}
const effect = (name: string, conditions: Extract<ClassCombatSelection, { ability: 'apply-self-effect' }>['conditions'], kind: 'other' | 'spell' | 'poison' | 'disease' = 'other'): ClassCombatSelection => ({ ability: 'apply-self-effect', name, conditions, kind });
const strike: ClassCombatSelection = { ability: 'weapon-roll', weaponId: 'quarterstaff', kind: 'attack', options: {} };
const monk = fixture('monk', 7, ['ki', 'stillness-of-mind', 'patient-defense', 'flurry-of-blows', 'deflect-missiles']);
const charmA = monk.resolve(effect('Charm A', ['charmed', 'blinded'], 'spell'));
const charmB = monk.resolve(effect('Charm B', ['charmed']));
assert.throws(() => monk.resolve(strike), /charming you/);
monk.resolve({ ...strike, context: { targetNotCharmer: true } });
assert.equal(monk.combat.history[0].mode, 'disadvantage');
monk.resolve({ ability: 'stillness-of-mind', effectId: charmA, actionAvailable: true });
assert.deepEqual([...activeConditions(monk.character)], ['charmed']);
assert.equal(monk.runtime.featureResources['rule:monk:ki'].used, 0);
assert.throws(() => monk.resolve({ ability: 'stillness-of-mind', effectId: charmA, actionAvailable: true }), /Choose one effect/);
monk.resolve({ ability: 'stillness-of-mind', effectId: charmB, actionAvailable: true });
monk.resolve({ ability: 'patient-defense' });
const beforeIncap = monk.combat; beforeIncap.concentration = 'bless'; monk.character.combat_state_json = JSON.stringify(beforeIncap);
const hypnotic = monk.resolve(effect('Hypnotic Pattern', ['charmed', 'incapacitated'], 'spell'));
assert.ok(cannotAct(monk.character)); assert.equal(monk.combat.concentration, ''); assert.equal(monk.combat.classState.monk.dodge, false);
assert.throws(() => monk.resolve({ ability: 'stillness-of-mind', effectId: hypnotic, actionAvailable: true }), /Incapacitated/);
assert.throws(() => monk.resolve({ ability: 'receive-damage', amount: 10, mitigation: { kind: 'deflect-missiles', rangedWeaponHit: true } }), /incapacitated/);
monk.resolve({ ability: 'receive-damage', amount: 5 }); assert.equal(monk.runtime.currentHp, 95);
monk.resolve({ ability: 'end-self-effect', effectId: hypnotic });
assert.equal(monk.combat.concentration, '', 'ending incapacity does not restart a lost concentration');
assert.equal(monk.combat.classState.monk.dodge, false);
assert.throws(() => fixture('monk', 6, ['stillness-of-mind']).resolve({ ability: 'stillness-of-mind', effectId: 'x', actionAvailable: true }), /does not have/);

const poison = monk.resolve(effect('Poison A', ['poisoned'], 'poison'));
monk.resolve(strike); assert.equal(monk.combat.history[0].mode, 'disadvantage');
monk.resolve({ ...strike, options: { mode: 'advantage' } }); assert.equal(monk.combat.history[0].mode, 'normal');
const stone = monk.resolve(effect('Stone', ['petrified'], 'spell'));
assert.equal(activeConditions(monk.character).has('poisoned'), false); assert.ok(monk.combat.selfEffects.some((entry) => entry.id === poison));
monk.resolve(effect('New poison', ['poisoned'], 'poison'));
assert.equal(monk.combat.selfEffects.length, 2, 'new poison cannot enter a petrified body');
monk.resolve({ ability: 'receive-damage', amount: 20, damageType: 'fire' }); assert.equal(monk.runtime.currentHp, 85);
monk.resolve({ ability: 'receive-damage', amount: 20, damageType: 'poison' }); assert.equal(monk.runtime.currentHp, 85);
monk.resolve({ ability: 'end-self-effect', effectId: stone });
assert.equal(activeConditions(monk.character).has('poisoned'), true, 'old poison resumes after petrification');
monk.resolve({ ability: 'end-self-effect', effectId: poison });
const fear = monk.resolve(effect('Fear', ['frightened']));
monk.resolve(strike); assert.equal(monk.combat.history[0].mode, 'normal');
monk.resolve({ ...strike, context: { fearSourceVisible: true } }); assert.equal(monk.combat.history[0].mode, 'disadvantage');
monk.resolve({ ability: 'stillness-of-mind', effectId: fear, actionAvailable: true });
const timed = monk.resolve({ ability: 'apply-self-effect', name: 'Timed restraint', kind: 'spell', conditions: ['restrained'], expiry: { boundary: 'start-own-turn', remaining: 1 } });
monk.resolve({ ability: 'next-turn' }); monk.resolve({ ability: 'next-turn' });
assert.ok(monk.combat.selfEffects.some((entry) => entry.id === timed));
monk.resolve({ ability: 'start-own-turn' }); assert.equal(monk.combat.selfEffects.length, 0);
const endTimed = monk.resolve({ ability: 'apply-self-effect', name: 'End after two', kind: 'spell', conditions: [], expiry: { boundary: 'end-own-turn', remaining: 2 } });
monk.resolve({ ability: 'next-turn' }); assert.equal(monk.combat.selfEffects[0].expiry!.remaining, 1);
monk.resolve({ ability: 'next-turn' }); assert.equal(monk.combat.selfEffects[0].expiry!.remaining, 1);
monk.resolve({ ability: 'start-own-turn' }); monk.resolve({ ability: 'next-turn' });
assert.ok(!monk.combat.selfEffects.some((entry) => entry.id === endTimed));

const high = fixture('monk', 18, ['ki', 'purity-of-body', 'diamond-soul', 'empty-body']);
high.resolve(effect('Disease', [], 'disease')); high.resolve(effect('Poison', ['poisoned', 'blinded'], 'poison'));
assert.equal(high.combat.selfEffects.length, 0);
high.resolve(effect('Mixed effect', ['poisoned', 'blinded']));
assert.deepEqual([...activeConditions(high.character)], ['blinded']);
const paralysis = high.resolve(effect('Paralysis', ['paralyzed']));
assert.throws(() => high.resolve({ ability: 'diamond-soul', save: 'dex', failedSave: true, roll: 20 }), /automatically fails/);
high.resolve({ ability: 'diamond-soul', save: 'wis', failedSave: true, roll: 5 });
assert.equal(high.runtime.featureResources['rule:monk:ki'].used, 1, 'non-action saves are allowed while incapacitated');
high.resolve({ ability: 'end-self-effect', effectId: paralysis });
const blinded = high.combat.selfEffects[0].id; high.resolve({ ability: 'end-self-effect', effectId: blinded });
high.resolve({ ability: 'empty-body', mode: 'invisible' }); high.resolve(strike);
assert.equal(high.combat.history[0].mode, 'advantage');
high.resolve({ ...strike, context: { ignoreInvisibility: true } }); assert.equal(high.combat.history[0].mode, 'normal');

const paladin = fixture('paladin', 14, ['cleansing-touch', 'lay-on-hands', 'divine-health']);
assert.equal(paladin.runtime.featureResources['rule:paladin:cleansing-touch'].max, 4);
paladin.resolve(effect('Disease', [], 'disease')); assert.equal(paladin.combat.selfEffects.length, 0);
const ordinary = paladin.resolve(effect('Non-spell fear', ['frightened']));
assert.throws(() => paladin.resolve({ ability: 'cleansing-touch', target: 'self', effectId: ordinary, willingAndTouched: true }), /ongoing spell/);
const spell = paladin.resolve(effect('Ongoing spell', ['blinded'], 'spell'));
paladin.resolve({ ability: 'cleansing-touch', target: 'self', effectId: spell, willingAndTouched: true });
assert.equal(paladin.runtime.featureResources['rule:paladin:cleansing-touch'].used, 1); assert.equal(paladin.combat.selfEffects.length, 1);
const poisonA = paladin.resolve(effect('Poison A', ['poisoned'], 'poison')), poisonB = paladin.resolve(effect('Poison B', ['poisoned'], 'poison'));
const cure = { ability: 'lay-on-hands' as const, mode: 'cure-self' as const, effectIds: [poisonA, poisonB], amount: 10, target: 'Self', eligibleTarget: true as const };
assert.throws(() => paladin.resolve({ ...cure, amount: 5 }), /each costs 5/);
assert.throws(() => paladin.resolve({ ...cure, effectIds: [poisonA, poisonA] }), /distinct/);
paladin.resolve(cure); assert.equal(paladin.runtime.featureResources['rule:paladin:lay-on-hands'].used, 10);
assert.deepEqual(paladin.combat.selfEffects.map((entry) => entry.id), [ordinary]);
const before = JSON.stringify(paladin.combat.selfEffects);
paladin.resolve({ ability: 'cleansing-touch', target: 'other', targetName: 'Ally', spellName: 'Hold Person', willingAndTouched: true });
assert.equal(JSON.stringify(paladin.combat.selfEffects), before, 'external target spell removal does not alter self');
assert.throws(() => paladin.resolve({ ability: 'cleansing-touch', target: 'other', targetName: '', spellName: 'Hold Person', willingAndTouched: true }), /Name the willing/);
assert.equal(fixture('paladin', 14, ['cleansing-touch'], 8).runtime.featureResources['rule:paladin:cleansing-touch'].max, 1);
assert.throws(() => fixture('paladin', 13, ['cleansing-touch']).resolve({ ability: 'cleansing-touch', target: 'other', targetName: 'Ally', spellName: 'Fear', willingAndTouched: true }), /does not have/);

const barbarian = fixture('barbarian', 5, ['rage']);
barbarian.resolve({ ability: 'rage' });
const asleep = barbarian.resolve(effect('Sleep', ['unconscious'], 'spell'));
assert.equal(barbarian.combat.classState.effects.rage, null);
barbarian.resolve({ ability: 'end-self-effect', effectId: asleep });
assert.ok(activeConditions(barbarian.character).has('prone'), 'waking does not stand the creature up');
const blast: CombatAction = { id: 'blast', name: 'Blast', nameEn: 'Blast', sourceId: 'eldritch-blast', sourceType: 'spell', category: 'action', range: '120', description: '', descriptionEn: '', attackBonus: 7, beams: 1, parts: [] };
const spellRoll = rollAction(blast, barbarian.character, { kind: 'attack', mode: 'normal', critical: false, enabled: [], zh: false, die: () => 5 });
assert.equal(spellRoll.mode, 'disadvantage', 'spell attacks use the same prone/poisoned condition mode');
assert.equal(readCombatState('{"version":1,"presets":[],"favorites":[],"history":[],"concentration":""}').selfEffects.length, 0);
console.log('PASS conditions: independent sources, Stillness single effect/action gates, incapacity cleanup, immunity/suspension, attack conditions, save auto-fail, own-turn timers, Cleansing Touch, self cure, resources and backward compatibility');
