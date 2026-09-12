import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { checkInfusionLearning } from '../server/infusion-learning.js';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
import { infusionFeatureId } from '../shared/artificer-infusions.js';
const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync('../data/generated/dnd5e.db'));
db.run(readFileSync('schema/characters_schema.sql', 'utf8'));
const ids = ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener'].map(infusionFeatureId);
const id = createCharacterRecord(db, {name: 'Learning rules', class_id: 'artificer', level: 2, _classes: [{class_id: 'artificer', level: 2}],
  _features: [INFUSE_ITEM, ...ids].map(feature_id => ({feature_id, name: feature_id}))}, rules);
const character = loadCharacterRecord(db, id, false)!;
const check = (c = character) => checkInfusionLearning(c, rules);
assert.deepEqual(check().issues, []);
assert.match(checkInfusionLearning(character).issues.join(), /unavailable/);
assert.match(check({...character, features: [...character.features, {...character.features[1], feature_id: infusionFeatureId('repeating-shot')}]}).issues.join(), /Too many known/);
assert.match(check({...character, features: [...character.features, {...character.features[1], feature_id: infusionFeatureId('invented')}]}).issues.join(), /Unknown infusion/);
assert.match(check({...character, features: [character.features[0], {...character.features[1], feature_id: infusionFeatureId('helm-of-awareness')}]}).issues.join(), /level 10/);
const refueling = 'tcoe2020--id-wotc-tcoe-archetype-feature-armorer-infustion-spell-refueling-ring';
assert.match(check({...character, features: [character.features[0], {...character.features[1], feature_id: refueling}]}).issues.join(), /level 6/);
// Every installed learning option, including unusual legacy IDs, must be seen.
const optionRows = rules.exec("SELECT DISTINCT o.option_id FROM feature_choice_options o JOIN feature_choices c ON c.id=o.choice_id WHERE c.owner_id='artificer--infuse-item--lvl2' AND c.name_en LIKE 'Artificer Infusion (Level %'")[0].values;
for (const [feature_id] of optionRows) {
  const candidate = {...character, classes: [{...character.classes[0], level: 1}], features: [character.features[0], {...character.features[1], feature_id: String(feature_id)}]};
  assert.match(check(candidate).issues.join(), /Infusions require artificer level 2/, String(feature_id));
}
assert.match(check({...character, classes: [{...character.classes[0], level: 1}, {...character.classes[0], class_id: 'wizard', level: 19}], level: 20}).issues.join(), /level 2/);
for (const level of [2, 5, 6, 9, 10, 13, 14, 17, 18, 20]) {
  const c = structuredClone(character); c.classes[0].level = level; c.level = level;
  const max = level < 6 ? 4 : level < 10 ? 6 : level < 14 ? 8 : level < 18 ? 10 : 12;
  c.features = [c.features[0], ...Array.from({length: max}, (_, i) => ({...c.features[1], feature_id: infusionFeatureId(`replicate-magic-item${i ? `-${i + 1}` : ''}`)}))];
  assert.deepEqual(check(c).issues, []);
  c.features.push({...c.features[1], feature_id: ids[0]}); assert.match(check(c).issues.join(), /Too many known/);
}
const baseChoice = {choice_id: 'choice--class-feature--artificer-infuse-item-lvl2--2--1', option_id: ids[0], option_type: 'class_feature', owner_type: 'class_feature', owner_id: INFUSE_ITEM, class_id: 'artificer', level: 2, name: 'Infusion', metadata_json: null};
const chosen = {...character, features: character.features.slice(0, 2), ruleChoices: [baseChoice]};
assert.deepEqual(check(chosen).issues, []);
assert.match(check({...chosen, ruleChoices: [{...baseChoice, class_id: 'wizard'}]}).issues.join(), /Invalid infusion choice source/);
assert.match(check({...chosen, ruleChoices: [{...baseChoice, level: 0}]}).issues.join(), /level does not match/);
assert.match(check({...chosen, features: character.features}).issues.join(), /disagree/);
const finalChoice = {...baseChoice, choice_id: 'choice--class-feature--artificer-infuse-item-lvl2--16--5', level: 16};
const old = {...chosen, level: 16, classes: [{...character.classes[0], level: 16}], ruleChoices: [finalChoice]};
assert.match(check(old).issues.join(), /unlocks at level 18/);
const eligible = {...old, level: 18, classes: [{...character.classes[0], level: 18}]};
assert.deepEqual(check(eligible), {issues: [], correctedLevels: [finalChoice.choice_id]});
const duplicate = {...eligible, ruleChoices: [baseChoice, {...baseChoice, choice_id: 'choice--class-feature--artificer-infuse-item-lvl2--6--2', level: 6}]};
assert.match(check(duplicate).issues.join(), /multiple learning choices/);
const child = {...baseChoice, choice_id: 'choice--class-feature--artificer-infuse-item-lvl2--2--6', option_id: infusionFeatureId('replicate-magic-item-option-illuminators-tattoo')};
assert.match(check({...chosen, ruleChoices: [child]}).issues.join(), /Learn the corresponding/);
const parent = {...baseChoice, option_id: infusionFeatureId('replicate-magic-item')};
assert.deepEqual(check({...chosen, features: [chosen.features[0]], ruleChoices: [parent, child]}).issues, []);
assert.match(check({...chosen, features: [chosen.features[0]], ruleChoices: [{...parent, option_id: child.option_id}]}).issues.join(), /not a separate infusion/);
console.log('PASS infusion learning rules: actual-class budgets and prerequisites, canonical choice sources, duplicates, projections, conditional item choices, old 16/18 boundary');
db.close(); rules.close();
