import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initDatabases, saveCharactersDb, queryAll } from '../server/db.js';
import { createCharacterRecord, loadCharacterRecord, applyCharacterAction } from '../server/character-store.js';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
import { infusionFeatureId } from '../shared/artificer-infusions.js';
import { readCombatState } from '../shared/combat.js';
assert.match(process.env.CHARACTERS_DB_PATH ?? '', /dnd5e-test-[^/\\]+[/\\]characters\.db$/);
const {charactersDb: db, dnd5eDb: rules} = await initDatabases();
const original = ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener'].map(infusionFeatureId);
for (const name of ['review-api', 'review-zh', 'review-en', 'review-ledger', 'review-level16', 'review-level18', 'review-no-class']) {
  const level = name.includes('level') ? 18 : name === 'review-ledger' ? 3 : 2;
  const known = name === 'review-level16' ? queryAll(rules, "SELECT DISTINCT f.id FROM class_features f JOIN feature_choice_options o ON o.option_id=f.id JOIN feature_choices c ON c.id=o.choice_id WHERE c.owner_id=? AND c.name_en LIKE 'Artificer Infusion (Level %' AND f.level<=16 ORDER BY f.id", [INFUSE_ITEM]).slice(0, 12).map(row => String(row.id)) : name === 'review-level18' ? original.slice(0, 1) : original;
  const id = createCharacterRecord(db, {name, class_id: 'artificer', race_id: 'human', level, max_hp: 30, current_hp: 21, gold: 22,
    ability_scores_json: '{"str":13,"dex":14,"con":14,"int":16,"wis":13,"cha":10}', _classes: [{class_id: 'artificer', level}],
    _features: [INFUSE_ITEM, ...known].map(feature_id => ({feature_id, name: feature_id})),
    _inventory: [{equipment_id: 'shield', quantity: 1, is_equipped: 1}]});
  if (level <= 3) {
    applyCharacterAction(db, id, {type: 'longRest'});
    const c = loadCharacterRecord(db, id, false)!;
    applyCharacterAction(db, id, {type: 'resolveClassAction', requestId: randomUUID(), expectedRevision: c.revision!, selection: {
      ability: 'infuse-item', kind: 'enhanced-defense', itemKey: c.inventory[0].instance_id!, restId: readCombatState(c.combat_state_json).classState.artificer.infusions.restId!, touched: true, nonmagical: true, endedIds: []}});
  }
  const c = loadCharacterRecord(db, id, false)!, combat = readCombatState(c.combat_state_json);
  if (name === 'review-ledger') combat.classState.artificer.infusions.learning!.replacedLevels = [3];
  else combat.classState.artificer.infusions.learning = null;
  const bad = name === 'review-level16' || name === 'review-level18' || name === 'review-no-class' ? [] : name === 'review-ledger' ? [infusionFeatureId('helm-of-awareness')] : ['repeating-shot', 'helm-of-awareness'].map(infusionFeatureId);
  for (const feature of bad) db.run('INSERT INTO character_features (character_id,feature_id,name,source_type,is_custom) VALUES (?,?,?,?,0)', [id, feature, feature, 'class']);
  const choiceId = 'choice--class-feature--artificer-infuse-item-lvl2--16--5';
  if (name === 'review-level18') db.run('INSERT INTO character_rule_choices (character_id,choice_id,option_type,option_id,owner_type,owner_id,class_id,level) VALUES (?,?,?,?,?,?,?,?)', [id, choiceId, 'class_feature', known[0], 'class_feature', INFUSE_ITEM, 'artificer', 16]);
  if (name === 'review-level16') {db.run('UPDATE character_classes SET level=16 WHERE character_id=?', [id]); db.run('UPDATE characters SET level=16 WHERE id=?', [id]);}
  if (name === 'review-no-class') {db.run("UPDATE character_classes SET class_id='wizard',level=20 WHERE character_id=?", [id]); db.run("UPDATE characters SET class_id='wizard',level=20 WHERE id=?", [id]);}
  const option = (id: string, choiceId: string, ownerId: string) => ({id, choiceId, ownerId, ownerType: 'class_feature', optionType: 'class_feature', classId: 'artificer', level: 2, name_zh: null, name_en: id, metadata_json: null});
  const input = {marker: 'retain-other-input', featureChoices: {'unrelated': [option('untouched', 'unrelated', 'untouched-owner')], 'old-infusion': [...known, ...bad].map(id => option(id, 'old-infusion', INFUSE_ITEM))}};
  db.run('UPDATE characters SET combat_state_json=?,input_json=?,current_hp=21,spell_slots_used_json=? WHERE id=?', [JSON.stringify(combat), JSON.stringify(input), '[1]', id]);
}
saveCharactersDb();
console.log('Seeded legacy infusion fixtures in scratch database');
