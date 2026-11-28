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
import { bardDie } from '../shared/bard-combat.js';
import { songOfRestDie } from '../shared/bard-rest.js';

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

const grant = (target = 'Ally'): ClassCombatSelection => ({ ability: 'bardic-inspiration', target, eligibleTarget: true });
const spendDie = (grantId: string, purpose: 'check' | 'attack' | 'save' | 'weapon-damage' | 'ac' | 'spell-healing' = 'check'): ClassCombatSelection =>
  ({ ability: 'use-inspiration', grantId, purpose, base: 12, roll: 4, timingConfirmed: true });
for (const [level, expected] of [[1,6], [4,6], [5,8], [9,8], [10,10], [14,10], [15,12], [20,12]]) {
  const bard = fixture('bard', level, ['bardic-inspiration-d6']);
  assert.equal(bardDie(bard.character), expected);
  const id = bard.resolve(grant());
  assert.equal(bard.combat.history.length, 0, 'granting does not roll');
  assert.equal(bard.combat.classState.bard.grants[0].sides, expected);
  assert.equal(bard.runtime.featureResources['rule:bard:bardic-inspiration'].used, 1);
  assert.throws(() => bard.resolve(grant(' ally ')), /already has/);
  bard.resolve(spendDie(id));
  assert.equal(bard.combat.history[0].total, 16);
  assert.equal(bard.combat.classState.bard.grants.length, 0);
  assert.equal(bard.runtime.featureResources['rule:bard:bardic-inspiration'].used, 1, 'use does not spend again');
  assert.throws(() => bard.resolve(spendDie(id)), /unused inspiration/);
}
for (const [level, expected] of [[2,6],[8,6],[9,8],[12,8],[13,10],[16,10],[17,12]]) {
  assert.equal(songOfRestDie(fixture('bard', level, ['song-of-rest-d6']).character), expected);
}
const multiclass = fixture('bard', 20, ['bardic-inspiration-d6']);
multiclass.character.classes[0].level = 3;
assert.equal(bardDie(multiclass.character), 6, 'bard level, not total level');
const bard = fixture('bard', 4, ['bardic-inspiration-d6']);
assert.throws(() => bard.resolve(grant(bard.character.name)), /another creature/);
const id = bard.resolve(grant());
assert.throws(() => bard.resolve(spendDie(id, 'weapon-damage')), /Combat Inspiration/);
assert.throws(() => bard.resolve(spendDie(id, 'spell-healing')), /Magical Inspiration/);
assert.throws(() => bard.resolve({ ...spendDie(id), roll: 7 }), /Invalid d6/);
bard.resolve({ ability: 'next-turn' });
assert.throws(() => bard.resolve(grant('Other')), /own turn/);
bard.resolve({ ability: 'next-turn' }); assert.equal(bard.combat.classState.bard.grants[0].roundsLeft, 100);
bard.resolve({ ability: 'start-own-turn' }); assert.equal(bard.combat.classState.bard.grants[0].roundsLeft, 99);
bard.resolve({ ability: 'inspiration-time', minutes: 9 }); assert.equal(bard.combat.classState.bard.grants[0].roundsLeft, 9);
bard.resolve({ ability: 'inspiration-time', minutes: 1 }); assert.equal(bard.combat.classState.bard.grants.length, 0);
const second = bard.resolve(grant());
bard.resolve({ ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
assert.throws(() => bard.resolve(grant('Other')), /Incapacitated/);
bard.resolve(spendDie(second), () => { throw new Error('manual roll must not call RNG'); });
assert.equal(bard.combat.classState.bard.grants.length, 0, 'recipient can use die when bard is incapacitated');
const valor = fixture('bard', 5, ['bardic-inspiration-d8', 'valor--combat-inspiration--lvl3']);
const ac = valor.resolve(grant());
assert.throws(() => valor.resolve(spendDie(ac, 'ac')), /reaction/);
valor.resolve({ ...spendDie(ac, 'ac'), reactionAvailable: true });
assert.equal(valor.combat.classState.reactionUsed, false, 'recipient reaction does not spend the bard reaction');
const damage = valor.resolve(grant()); valor.resolve(spendDie(damage, 'weapon-damage'));
assert.equal(valor.combat.history[0].purpose, undefined);
const magical = fixture('bard', 2, ['bardic-inspiration-d6', 'tcoe2020--bard-magical-inspiration']);
const magicId = magical.resolve(grant());
magical.resolve({ ...spendDie(magicId, 'spell-healing'), spellTarget: 'Wounded ally' });
assert.equal(magical.runtime.currentHp, 100, 'external spell healing does not heal bard');
assert.equal(magical.combat.history[0].purpose, 'healing');
const eloquence = fixture('bard', 6, ['bardic-inspiration-d8', 'eloquence--unfailing-inspiration--lvl6']);
const held = eloquence.resolve(grant()); const rolled = eloquence.resolve(spendDie(held, 'save'));
assert.throws(() => eloquence.resolve(spendDie(held)), /pending outcome/);
assert.throws(() => eloquence.resolve({ ability: 'inspiration-outcome', grantId: held, rollId: crypto.randomUUID(), succeeded: false }), /matching/);
eloquence.resolve({ ability: 'inspiration-time', minutes: 1 });
eloquence.resolve({ ability: 'inspiration-outcome', grantId: held, rollId: rolled, succeeded: false });
assert.equal(eloquence.combat.classState.bard.grants[0].roundsLeft, 90);
const roll2 = eloquence.resolve(spendDie(held));
eloquence.resolve({ ability: 'inspiration-outcome', grantId: held, rollId: roll2, succeeded: true });
assert.equal(eloquence.combat.classState.bard.grants.length, 0);
assert.equal(eloquence.runtime.featureResources['rule:bard:bardic-inspiration'].used, 1);
const lore = fixture('bard', 14, ['bardic-inspiration-d10', 'cutting-words', 'peerless-skill', 'countercharm']);
const cutting: ClassCombatSelection = { ability: 'cutting-words', target: 'Orc', purpose: 'attack', base: 17, roll: 8, timingConfirmed: true, eligibleTarget: true };
lore.resolve(cutting); assert.equal(lore.combat.history[0].total, 9); assert.equal(lore.combat.classState.reactionUsed, true);
assert.throws(() => lore.resolve(cutting), /Reaction/);
lore.resolve({ ability: 'next-turn' }); assert.throws(() => lore.resolve(cutting), /Reaction/);
lore.resolve({ ability: 'start-own-turn' }); lore.resolve({ ...cutting, purpose: 'damage', base: 3 });
assert.equal(lore.combat.history[0].total, 0, 'damage cannot be negative');
lore.resolve({ ability: 'peerless-skill', check: 'Stealth', base: 12, roll: 5, timingConfirmed: true });
assert.equal(lore.combat.history[0].total, 17);
assert.throws(() => fixture('bard', 2, ['cutting-words']).resolve(cutting), /does not have/);
const performance = fixture('bard', 6, ['countercharm']);
performance.resolve({ ability: 'countercharm', canPerform: true });
assert.throws(() => performance.resolve({ ability: 'countercharm', canPerform: true }), /already active/);
performance.resolve({ ability: 'countercharm-save', against: 'charmed', save: 'wis', canHear: true, rolls: [3, 17] });
assert.equal(performance.combat.history[0].mode, 'advantage'); assert.equal(performance.combat.history[0].total, 20);
performance.resolve({ ability: 'countercharm-save', against: 'frightened', save: 'wis', canHear: true, disadvantage: true, rolls: [3] });
assert.equal(performance.combat.history[0].mode, 'normal');
performance.resolve({ ability: 'next-turn' }); assert.equal(performance.combat.classState.bard.countercharmEnds, 1);
performance.resolve({ ability: 'next-turn' }); assert.equal(performance.combat.classState.bard.countercharmEnds, 1);
performance.resolve({ ability: 'start-own-turn' }); performance.resolve({ ability: 'next-turn' });
assert.equal(performance.combat.classState.bard.countercharmEnds, 0);
performance.resolve({ ability: 'start-own-turn' }); performance.resolve({ ability: 'countercharm', canPerform: true });
performance.resolve({ ability: 'apply-self-effect', name: 'Incapacitated', kind: 'other', conditions: ['incapacitated'] });
assert.equal(performance.combat.classState.bard.countercharmEnds, 0);
const high = fixture('bard', 20, ['bardic-inspiration-d12', 'superior-inspiration'], 8);
assert.equal(high.runtime.featureResources['rule:bard:bardic-inspiration'].max, 1);
assert.throws(() => high.resolve({ ability: 'superior-inspiration', rollingInitiative: true }), /no remaining/);
high.resolve(grant()); high.resolve({ ability: 'superior-inspiration', rollingInitiative: true });
assert.equal(high.runtime.featureResources['rule:bard:bardic-inspiration'].used, 0);
const old = readCombatState('{"version":1,"presets":[],"favorites":[],"history":[],"concentration":""}');
assert.equal(old.classState.bard.grants.length, 0);
console.log('Bard rules: dice scaling, multiclass, target lifecycle, subclass options, reactions, Countercharm and recovery passed');
