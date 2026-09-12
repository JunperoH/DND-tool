import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import { createCharacterRecord, loadCharacterRecord } from '../server/character-store.js';
import { queryOne } from '../server/db.js';
import { emptyCombatState } from '../shared/combat.js';
import { resolveToolCheck, toolCheckOptions } from '../shared/tool-checks.js';
import { TOOL_EXPERTISE } from '../shared/tool-check-state.js';
const SQL = await initSqlJs(), db = new SQL.Database(), rules = new SQL.Database(readFileSync(new URL('../../data/generated/dnd5e.db', import.meta.url)));
db.run(readFileSync(new URL('../schema/characters_schema.sql', import.meta.url), 'utf-8'));
const id = createCharacterRecord(db, {name: 'Tool expertise rules', class_id: 'artificer', level: 6, max_hp: 40, current_hp: 40, proficiency_bonus: 3,
  ability_scores_json: '{"str":12,"dex":14,"con":14,"int":18,"wis":13,"cha":10}',
  tool_prof_json: '["Smith’s Tools"]', _classes: [{class_id: 'artificer', level: 6}],
  _features: [{feature_id: TOOL_EXPERTISE, name: 'Tool Expertise'}],
  _inventory: [{equipment_id: 'thieves-tools', quantity: 1}, {equipment_id: 'smiths-tools', quantity: 1}, {equipment_id: 'lute', quantity: 1}, {equipment_id: 'dagger', quantity: 1}]});
const c = loadCharacterRecord(db, id, false)!, combat = emptyCombatState();
c.inventory = c.inventory.map(item => {const row = queryOne(rules, 'SELECT category,name_en,name_zh FROM equipment WHERE id=?', [item.equipment_id!])!;
  return {...item, category: String(row.category), name_en: String(row.name_en), name_zh: String(row.name_zh)};});
assert.equal(toolCheckOptions(c).length, 3);
const choice = {itemKey: c.inventory[0].instance_id!, usable: true as const};
for (const level of [1, 5, 6, 7, 10, 14, 20]) {
  const q = {...c, classes: [{...c.classes[0], level}]};
  assert.equal(resolveToolCheck(q, combat, 'int', choice).bonus, level >= 6 ? 10 : 7);
}
assert.equal(resolveToolCheck(c, combat, 'dex', choice).bonus, 8);
assert.equal(resolveToolCheck(c, combat, 'int', {...choice, itemKey: c.inventory[1].instance_id!}).bonus, 10);
assert.equal(resolveToolCheck(c, combat, 'int', {...choice, itemKey: c.inventory[2].instance_id!}).bonus, 4, 'expertise does not grant proficiency');
assert.equal(resolveToolCheck({...c, tool_prof_json: '["ID_PROFICIENCY_TOOL_PROFICIENCY_LUTE"]'}, combat, 'int', {...choice, itemKey: c.inventory[2].instance_id!}).bonus, 10);
assert.equal(resolveToolCheck({...c, features: c.features.map(f => ({...f, is_custom: 1}))}, combat, 'int', choice).bonus, 7);
const mixed = {...c, classes: [...c.classes, {...c.classes[0], class_id: 'rogue', level: 11}], features: [...c.features, {feature_id: 'reliable-talent', name: 'Reliable Talent', source_type: null}, {feature_id: 'expertise-1', name: 'Expertise', source_type: null}],
  ruleChoices: [{choice_id: 'tool-choice', option_type: 'tool_expertise', option_id: 'thieves-tools', owner_type: 'class_feature', owner_id: 'expertise-1', class_id: 'rogue', level: 1, name: null, metadata_json: null}]};
const doubled = resolveToolCheck(mixed, combat, 'int', choice);
assert.equal(doubled.bonus, 10); assert.equal(doubled.floor, 10); assert.equal(doubled.tool.expertiseSources.length, 2);
const jack = {...c, classes: [...c.classes, {...c.classes[0], class_id: 'bard', level: 2}], features: [...c.features, {feature_id: 'jack-of-all-trades', name: 'Jack', source_type: null}]};
assert.equal(resolveToolCheck(jack, combat, 'int', {...choice, itemKey: c.inventory[2].instance_id!}).bonus, 5);
for (const itemKey of ['missing', c.inventory[3].instance_id!]) assert.throws(() => resolveToolCheck(c, combat, 'int', {...choice, itemKey}), /available tool/);
assert.throws(() => resolveToolCheck({...c, inventory: c.inventory.map(i => ({...i, quantity: 0}))}, combat, 'int', choice), /available tool/);
combat.classState.druid.droppedEquipment = [choice.itemKey];
assert.throws(() => resolveToolCheck(c, combat, 'int', choice), /available tool/);
combat.classState.druid.droppedEquipment = [];
const before = JSON.stringify(c); resolveToolCheck(c, combat, 'int', choice); assert.equal(JSON.stringify(c), before);
console.log('PASS tool check rules: actual artificer level/feature, all tool categories, proficiency aliases, expertise once, reliable talent, half proficiency, physical inventory and immutable calculation');
db.close(); rules.close();
