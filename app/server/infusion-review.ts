import type { Database } from 'sql.js';
import type { CharacterRecord, CharacterRuleChoiceDocument } from '../shared/character-document.js';
import type { InfusionRepairPreview, InfusionReview, InfusionReviewOption } from '../shared/infusion-review.js';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
import { readCombatState } from '../shared/combat.js';
import { classLevel } from '../shared/combat-character.js';
import { infusionFeatureId, ownsInfusions } from '../shared/artificer-infusions.js';
import { checkInfusionLearning, isInfusionId } from './infusion-learning.js';
import { queryAll } from './db.js';

const message = (text: string) => { const [zh, ...en] = text.split(' / '); return {zh, en: en.join(' / ') || zh}; };
export class InfusionReviewError extends Error {
  readonly messages: Array<{zh: string; en: string}>;
  constructor(text: string) { super(text); this.messages = [message(text)]; }
}
function catalog(character: CharacterRecord, rules: Database) {
  const choices = queryAll(rules, 'SELECT * FROM feature_choices WHERE owner_id=? ORDER BY level,id', [INFUSE_ITEM]);
  const main = choices.filter(row => String(row.name_en).startsWith('Artificer Infusion (Level '));
  const options = queryAll(rules, 'SELECT * FROM feature_choice_options WHERE choice_id IN (SELECT id FROM feature_choices WHERE owner_id=?)', [INFUSE_ITEM]);
  const mainIds = new Set(options.filter(row => main.some(choice => choice.id === row.choice_id)).map(row => String(row.option_id)));
  const features = new Map(queryAll(rules, "SELECT * FROM class_features WHERE class_id='artificer'").map(row => [String(row.id), row]));
  const relatedChoice = (row: CharacterRuleChoiceDocument) => row.owner_id === INFUSE_ITEM || choices.some(choice => choice.id === row.choice_id) || isInfusionId(row.option_id);
  const oldChoices = character.ruleChoices.filter(relatedChoice);
  const oldFeatures = character.features.filter(row => !row.is_custom && isInfusionId(row.feature_id ?? ''));
  const observed = new Set([...oldFeatures.map(row => row.feature_id!), ...oldChoices.map(row => row.option_id)]);
  const level = classLevel(character, 'artificer'), owns = ownsInfusions(character);
  const entries: InfusionReviewOption[] = [];
  for (const id of observed) {
    const feature = features.get(id);
    const common = {id, name: String(feature?.name_zh || feature?.name_en || id), nameEn: String(feature?.name_en || id), minLevel: Number(feature?.level ?? 99)};
    if (mainIds.has(id)) entries.push({...common, key: id, parent: null, eligible: owns && common.minLevel <= level});
    else {
      const matching = choices.filter(choice => !main.includes(choice) && oldChoices.some(row => row.choice_id === choice.id && row.option_id === id)
        && options.some(option => option.choice_id === choice.id && option.option_id === id));
      for (const choice of matching) {
        const condition = JSON.parse(String(choice.condition_json || '{}')) as {requirements?: string};
        const match = condition.requirements?.match(/^ID_WOTC_TCOE_CLASS_FEATURE_ARTIFICER_INFUSION_REPLICATE_MAGIC_ITEM(_\d+)?$/);
        const parent = match ? `tcoe2020--artificer-infusion-replicate-magic-item${match[1]?.replace('_', '-') ?? ''}` : '';
        entries.push({...common, key: `${choice.id}|${id}`, parent, eligible: owns && !!parent && observed.has(parent) && common.minLevel <= level && Number(choice.level) <= level});
      }
      if (!matching.length) entries.push({...common, key: `invalid|${id}`, parent: '', eligible: false});
    }
  }
  return {choices, main, features, relatedChoice, oldFeatures, oldChoices, level, entries,
    maximum: owns ? main.filter(row => Number(row.level) <= level).reduce((sum, row) => sum + Number(row.choose_count), 0) : 0};
}

export function getInfusionReview(character: CharacterRecord, rules: Database): InfusionReview {
  const data = catalog(character, rules), check = checkInfusionLearning(character, rules);
  const missing = data.entries.length > 0 && !readCombatState(character.combat_state_json).classState.artificer.infusions.learning;
  const issues = check.issues.map(message);
  if (check.correctedLevels.length) issues.push(message('旧学习等级记录需规范为 18 级 / Legacy learning metadata must be normalized to level 18'));
  if (missing) issues.push(message('缺少升级记录；确认后以当前等级和保留知识建立基线，不补发历史替换机会 / Advancement history is missing; confirmation establishes a baseline at the current level without granting past replacement opportunities'));
  return {revision: character.revision!, required: issues.length > 0, level: data.level, maximum: data.maximum, issues, options: data.entries};
}

/** Repair only observed knowledge; never choose new knowledge on behalf of a player. */
export function planInfusionRepair(character: CharacterRecord, rules: Database, keep: string[]) {
  const data = catalog(character, rules), review = getInfusionReview(character, rules);
  if (!review.required) throw new InfusionReviewError('没有待修复的注法记录 / No infusion record needs repair');
  if (new Set(keep).size !== keep.length || keep.some(key => !data.entries.some(row => row.key === key && row.eligible))) throw new InfusionReviewError('只能保留已存在且符合等级的注法 / Retain only existing, level-eligible infusions');
  const retained = data.entries.filter(row => keep.includes(row.key)), mains = retained.filter(row => row.parent === null);
  if (mains.length > data.maximum) throw new InfusionReviewError(`最多保留 ${data.maximum} 项注法 / Retain at most ${data.maximum} infusions`);
  if (retained.some(row => row.parent !== null && !keep.includes(row.parent))) throw new InfusionReviewError('保留复制物品前，必须保留对应注法 / Retain the parent infusion before retaining a replicated item');
  const rows: CharacterRuleChoiceDocument[] = [];
  const makeRow = (id: string, choice: typeof data.choices[number]): CharacterRuleChoiceDocument => ({choice_id: String(choice.id), option_id: id, option_type: 'class_feature', owner_type: 'class_feature', owner_id: INFUSE_ITEM, class_id: 'artificer', level: Number(choice.level), name: String(data.features.get(id)?.name_en ?? id), metadata_json: null});
  let index = 0;
  for (const choice of data.main.filter(choice => Number(choice.level) <= data.level)) {
    for (let count = 0; count < Number(choice.choose_count) && index < mains.length; count++) rows.push(makeRow(mains[index++].id, choice));
  }
  for (const child of retained.filter(row => row.parent !== null)) {
    const choice = data.choices.find(choice => child.key === `${choice.id}|${child.id}`)!;
    if (rows.filter(row => row.choice_id === choice.id).length >= Number(choice.choose_count)) throw new InfusionReviewError('同一复制物品选择保留过多选项 / Too many items retained for one Replicate Magic Item choice');
    rows.push(makeRow(child.id, choice));
  }
  const features = [...character.features.filter(row => row.is_custom || !isInfusionId(row.feature_id ?? '')),
    ...[...new Set(retained.map(row => row.id))].map(id => ({feature_id: id, name: String(data.features.get(id)?.name_en ?? id), source_type: 'class', is_custom: 0, level_gained: Number(data.features.get(id)?.level ?? 2)}))];
  const ruleChoices = [...character.ruleChoices.filter(row => !data.relatedChoice(row)), ...rows];
  const repaired = {...character, features, ruleChoices};
  const issues = checkInfusionLearning(repaired, rules).issues;
  if (issues.length) throw new InfusionReviewError(issues.join('; '));
  const preview: InfusionRepairPreview = {removed: data.entries.filter(row => !keep.includes(row.key)).map(row => ({name: row.name, nameEn: row.nameEn})),
    ended: readCombatState(character.combat_state_json).classState.artificer.infusions.items.filter(item => !mains.some(row => row.id === infusionFeatureId(item.kind))).map(item => ({id: item.id, name: item.name, nameEn: item.nameEn}))};
  let inputJson = character.input_json;
  if (inputJson) {
    try {
      const input = JSON.parse(inputJson) as {featureChoices?: Record<string, Array<{id?: string; ownerId?: string}>>};
      if (input && typeof input === 'object' && input.featureChoices && typeof input.featureChoices === 'object' && !Array.isArray(input.featureChoices)) {
        for (const [key, values] of Object.entries(input.featureChoices)) {
          if (data.choices.some(choice => choice.id === key)) delete input.featureChoices[key];
          else if (Array.isArray(values)) input.featureChoices[key] = values.filter(row => row.ownerId !== INFUSE_ITEM && !isInfusionId(row.id ?? ''));
        }
        for (const row of rows) {
          const feature = data.features.get(row.option_id)!;
          const option = {id: row.option_id, choiceId: row.choice_id, ownerId: INFUSE_ITEM, ownerType: 'class_feature', optionType: 'class_feature', classId: 'artificer', level: row.level, name_en: String(feature.name_en), name_zh: String(feature.name_zh || feature.name_en), metadata_json: null};
          input.featureChoices[row.choice_id] = [...(input.featureChoices[row.choice_id] ?? []), option];
        }
        inputJson = JSON.stringify(input);
      }
    } catch { /* Retain malformed legacy snapshots; the editor falls back to saved relations. */ }
  }
  return {preview, features, ruleChoices, inputJson};
}
