import { FAVORED_FOE as FF, FAVORED_FOE_CHOICE, FAVORED_ENEMY_FEATURES } from '../shared/ranger-feature-choice.js';
/** Registration audit, not a substitute for executing each class ability.
 * --write deliberately refreshes the observation artifact after review.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { classCombatAbilityFor, classCombatProfiles } from '../shared/class-combat.js';
import { isInfusionId } from '../server/infusion-learning.js';

const SQL = await initSqlJs();
const rules = new SQL.Database(readFileSync(process.env.DND5E_DB_PATH ?? new URL('../../data/generated/dnd5e.db', import.meta.url)));
const characters = new SQL.Database();
characters.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf8'));
const features = rules.exec('SELECT id,class_id FROM class_features ORDER BY class_id,id')[0].values;
const bindings = [];
for (const cls of [...new Set(features.map(row => String(row[1])))]) {
  // Level 20 with all class records tests registration only, including choice
  // containers and alternatives that cannot coexist on a legal actual build.
  const owned = features.filter(row => row[1] === cls).map(row => ({ feature_id: String(row[0]), name: String(row[0]) }));
  const id = createCharacterRecord(characters, { name: 'Registration audit', level: 20, class_id: cls, max_hp: 60, current_hp: 60,
    _classes: [{ class_id: cls, level: 20, ...(cls === 'warlock' ? {subclass_id: 'fiend'} : {}) }], _features: owned.filter(row => !isInfusionId(row.feature_id)), _rule_choices: cls === 'ranger' ? [{choice_id:FAVORED_FOE_CHOICE,owner_type:'class_feature',owner_id:FF,option_type:'class_feature',option_id:FF,class_id:'ranger',level:1}] : [] });
  // The registration inventory intentionally contains incompatible alternatives.
  // Seed those rows in this in-memory fixture; real construction must continue
  // rejecting an artificer who attempts to learn every infusion simultaneously.
  for (const feature of owned.filter(row => isInfusionId(row.feature_id))) characters.run('INSERT INTO character_features(character_id,feature_id,name,is_custom) VALUES (?,?,?,0)', [id, feature.feature_id, feature.name]);
  const main = loadCharacterRecord(characters, id, false)!;
  const enemyCharacter = cls === 'ranger' ? loadCharacterRecord(characters, createCharacterRecord(characters,{name:'Original ranger registration',level:20,class_id:cls,max_hp:60,current_hp:60,_classes:[{class_id:cls,level:20}],_features:owned}),false)! : main;
  for (const feature of owned) {
    const character = FAVORED_ENEMY_FEATURES.includes(feature.feature_id) ? enemyCharacter : main;
    const ability = classCombatAbilityFor(character, feature.feature_id);
    if (!ability) continue;
    const profile = classCombatProfiles[ability];
    const minimumClassLevel=ability==='favored-enemy' ? [1,6,14][FAVORED_ENEMY_FEATURES.indexOf(feature.feature_id)] : profile.level;
    assert.equal(profile.classId, cls, `${feature.feature_id}: registered class must match rules`);
    const custom = { ...character, features: character.features.map(row => row.feature_id === feature.feature_id ? { ...row, is_custom: 1 } : row) };
    assert.equal(classCombatAbilityFor(custom, feature.feature_id), undefined, `${feature.feature_id}: a custom copy cannot grant a rule action`);
    const below = { ...character, classes: character.classes.map(row => ({ ...row, level: minimumClassLevel - 1 })) };
    assert.equal(classCombatAbilityFor(below, feature.feature_id), undefined, `${feature.feature_id}: registered level gate`);
    bindings.push({ featureId: feature.feature_id, classId: cls, ability, baseCategory: profile.category, minimumClassLevel });
  }
}
const path = new URL('../../data/coverage/action-bindings.json', import.meta.url);
const observed = { scope: 'Only registered action dispatch and ownership/level gates; not full feature or subclass acceptance.', bindings };
if (process.argv.includes('--write')) writeFileSync(path, JSON.stringify(observed, null, 2) + '\n');
else assert.deepEqual(observed, JSON.parse(readFileSync(path, 'utf8')), 'action registration changed; review and refresh coverage evidence');
console.log(`PASS action registration coverage: ${bindings.length} feature IDs; actual dispatch, class, custom-copy rejection and registered level gates. No resource/effect/UI completion inferred.`);
rules.close(); characters.close();
