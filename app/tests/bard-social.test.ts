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
import { SILVER_TONGUE, UNIVERSAL_SPEECH, WORDS_OF_TERROR, MANTLE_OF_WHISPERS, SHADOW_LORE } from '../shared/bard-social.js';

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
    hitDiceTotal: level, hitDiceUsed: 0, spellSlotsTotal: [2, 1], spellSlotsUsed: [], pactSlotsTotal: 1, pactSlotsUsed: 0,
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

const eloquence = fixture('bard', 6, [SILVER_TONGUE, UNIVERSAL_SPEECH, 'jack-of-all-trades']);
eloquence.character.skill_prof_json = '["persuasion"]';
eloquence.resolve({ ability: 'silver-tongue', skill: 'persuasion', rolls: [1] });
assert.equal(eloquence.combat.history[0].total, 17);
assert.deepEqual(eloquence.combat.history[0].rows.map((row) => row.total), [8,9]);
eloquence.resolve({ ability: 'silver-tongue', skill: 'deception', mode: 'disadvantage', rolls: [9,19] });
assert.equal(eloquence.combat.history[0].total, 15, 'half proficiency without skill training');
eloquence.resolve({ ability: 'silver-tongue', skill: 'persuasion', mode: 'advantage', rolls: [1,19] });
assert.equal(eloquence.combat.history[0].total, 26);
eloquence.character.custom_ability_scores_json = '{"cha":20}';
eloquence.resolve({ ability: 'silver-tongue', skill: 'persuasion', rolls: [10] });
assert.equal(eloquence.combat.history[0].total, 18, 'current ability overrides');
eloquence.resolve({ ability: 'apply-self-effect', name: 'Poisoned', kind: 'other', conditions: ['poisoned'] });
eloquence.resolve({ ability: 'silver-tongue', skill: 'deception', mode: 'advantage', rolls: [2] });
assert.equal(eloquence.combat.history[0].mode, 'normal', 'poison cancels advantage');
assert.throws(() => eloquence.resolve({ ability: 'silver-tongue', skill: 'deception', rolls: [10] }), /Invalid d20/);
assert.throws(() => fixture('bard', 2, [SILVER_TONGUE]).resolve({ ability: 'silver-tongue', skill: 'persuasion' }), /does not have/);
const speech = { ability: 'universal-speech', targets: ['Ogre','Sprite'], within60: true, payment: { pool: 'free' } } as const;
// Use ordinary mutable inputs as required by the command schema.
const universal: ClassCombatSelection = { ...speech, targets: [...speech.targets] };
eloquence.resolve(universal);
assert.equal(eloquence.runtime.featureResources['rule:bard:universal-speech'].used, 1);
assert.throws(() => eloquence.resolve(universal), /remaining|available|exhaust|enough/i);
eloquence.resolve({ ...universal, payment: { pool: 'regular', level: 2 } });
assert.equal(eloquence.runtime.spellSlotsUsed[1], 1);
eloquence.resolve({ ...universal, payment: { pool: 'pact' } });
assert.equal(eloquence.runtime.pactSlotsUsed, 1);
assert.throws(() => eloquence.resolve({ ...universal, targets: ['Ogre', 'ogre'], payment: { pool: 'regular', level: 1 } }), /unique/);
eloquence.character.custom_ability_scores_json = '{"cha":6}';
assert.throws(() => eloquence.resolve({ ...universal, payment: { pool: 'regular', level: 1 } }), /Charisma limit/);
eloquence.resolve({ ...universal, targets: ['Solo'], payment: { pool: 'regular', level: 1 } });
eloquence.resolve({ ability: 'next-turn' });
assert.equal(eloquence.combat.classState.bard.social.speech[0].secondsLeft, 3600);
eloquence.resolve({ ability: 'start-own-turn', sameRound: true });
assert.equal(eloquence.combat.classState.bard.social.speech[0].secondsLeft, 3600);
eloquence.resolve({ ability: 'next-turn' }); eloquence.resolve({ ability: 'start-own-turn' });
assert.equal(eloquence.combat.classState.bard.social.speech[0].secondsLeft, 3594);
eloquence.resolve({ ability: 'inspiration-time', minutes: 59 });
assert.equal(eloquence.combat.classState.bard.social.speech[0].secondsLeft, 54);
eloquence.resolve({ ability: 'bard-social-time', minutes: 1 });
assert.equal(eloquence.combat.classState.bard.social.speech.length, 0);
const whispers = fixture('bard', 14, [WORDS_OF_TERROR, MANTLE_OF_WHISPERS, SHADOW_LORE]);
const terror = whispers.resolve({ ability: 'words-of-terror', target: 'Guard', source: 'Dragon', privateHumanoidMinute: true });
assert.equal(whispers.combat.classState.bard.social.influences[0].dc, 17);
whispers.resolve({ ability: 'bard-social-time', minutes: 5 });
whispers.resolve({ ability: 'bard-social-save', effectId: terror, result: 'failed' });
assert.equal(whispers.combat.classState.bard.social.influences[0].secondsLeft, 3300, 'late save does not reset duration');
assert.throws(() => whispers.resolve({ ability: 'bard-social-save', effectId: terror, result: 'passed' }), /pending/);
assert.throws(() => whispers.resolve({ ability: 'end-bard-influence', effectId: terror, reason: 'caster-party-harmed' }), /does not end/);
whispers.resolve({ ability: 'end-bard-influence', effectId: terror, reason: 'ally-witnessed' });
assert.equal(whispers.combat.classState.bard.social.influences.length, 0);
const shadow = whispers.resolve({ ability: 'mantle-of-whispers', persona: 'Captain', humanoidDiedWithin30: true });
assert.equal(whispers.combat.classState.reactionUsed, true);
assert.throws(() => whispers.resolve({ ability: 'mantle-of-whispers', persona: 'Another', humanoidDiedWithin30: true }), /Reaction/);
whispers.resolve({ ability: 'use-whisper-shadow', shadowId: shadow });
assert.equal(whispers.combat.classState.bard.social.shadows.length, 0);
assert.equal(whispers.combat.classState.bard.social.disguise!.persona, 'Captain');
assert.throws(() => whispers.resolve({ ability: 'use-whisper-shadow', shadowId: shadow }), /retained/);
whispers.resolve({ ability: 'whisper-disguise-check', rolls: [3], insight: 12 });
assert.equal(whispers.combat.history[0].total, 12, 'disguise gives +5, does not invent Silver Tongue or proficiency');
assert.ok(whispers.combat.classState.events[0].summaryEn.includes('does not see through'));
whispers.resolve({ ability: 'whisper-disguise-check', rolls: [3], insight: 13 });
assert.ok(whispers.combat.classState.events[0].summaryEn.includes('sees through'));
assert.ok(whispers.combat.classState.bard.social.disguise, 'observer success does not end the disguise for everyone');
whispers.resolve({ ability: 'next-turn' });
assert.throws(() => whispers.resolve({ ability: 'end-whisper-disguise' }), /own turn/);
whispers.resolve({ ability: 'start-own-turn' });
whispers.resolve({ ability: 'end-whisper-disguise' });
assert.equal(whispers.combat.classState.bard.social.disguise, null);
whispers.resolve({ ability: 'shadow-lore', target: 'Dragon', within30: true, sharesLanguage: false, canHear: true, save: 'failed' });
assert.equal(whispers.combat.classState.bard.social.influences.length, 0, 'no common language automatically succeeds even if client says failed');
assert.equal(whispers.runtime.featureResources['rule:bard:shadow-lore'].used, 1);
const lore = fixture('bard', 14, [SHADOW_LORE]);
const loreId = lore.resolve({ ability: 'shadow-lore', target: 'Dragon', within30: true, sharesLanguage: true, canHear: true, save: 'failed' });
assert.equal(lore.combat.classState.bard.social.influences[0].secondsLeft, 28800);
assert.throws(() => lore.resolve({ ability: 'end-bard-influence', effectId: loreId, reason: 'ally-witnessed' }), /does not end/);
lore.resolve({ ability: 'end-bard-influence', effectId: loreId, reason: 'caster-party-harmed' });
const asleep = fixture('bard', 14, [MANTLE_OF_WHISPERS, WORDS_OF_TERROR, SHADOW_LORE]);
asleep.resolve({ ability: 'apply-self-effect', name: 'Stunned', kind: 'other', conditions: ['stunned'] });
assert.throws(() => asleep.resolve({ ability: 'mantle-of-whispers', persona: 'Captain', humanoidDiedWithin30: true }), /Incapacitated/);
assert.throws(() => asleep.resolve({ ability: 'words-of-terror', target: 'Guard', source: 'Me', privateHumanoidMinute: true }), /Incapacitated/);
assert.throws(() => asleep.resolve({ ability: 'shadow-lore', target: 'Guard', within30: true, sharesLanguage: true, canHear: true }), /Incapacitated/);
console.log('Bard social rules: current skill checks, floor/advantage, conditions, speech costs/targets, captured shadows, contested disguise, fear/charm saves and timers passed');
