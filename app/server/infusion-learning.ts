import type { Database } from 'sql.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { classLevel } from '../shared/combat-character.js';
import { ownsInfusions } from '../shared/artificer-infusions.js';
import { INFUSE_ITEM } from '../shared/infusion-state.js';
import { queryAll } from './db.js';
import type { InfusionKnowledge } from '../shared/infusion-advancement.js';

const PREFIX = 'tcoe2020--artificer-infusion-';
// Retained Aurora ID predates the canonical infusion prefix.
const LEGACY_REFUELING_RING = 'tcoe2020--id-wotc-tcoe-archetype-feature-armorer-infustion-spell-refueling-ring';
export const isInfusionId = (id: string) => id.startsWith(PREFIX) || id === LEGACY_REFUELING_RING;
const LEGACY_LAST_CHOICE = 'choice--class-feature--artificer-infuse-item-lvl2--16--5';
type Choice = { id: string; level: number; choose_count: number; name_en: string; condition_json: string | null };
type Feature = { id: string; level: number; name_en: string };

export function infusionKnowledge(character: CharacterRecord, rules: Database): InfusionKnowledge[] {
  const choices = queryAll(rules, 'SELECT id,name_en,condition_json FROM feature_choices WHERE owner_id=?', [INFUSE_ITEM]);
  const main = new Set(choices.filter(choice => String(choice.name_en).startsWith('Artificer Infusion (Level ')).map(choice => String(choice.id)));
  const options = new Set(queryAll(rules, 'SELECT DISTINCT option_id FROM feature_choice_options WHERE choice_id IN (SELECT id FROM feature_choices WHERE owner_id=? AND name_en LIKE ?)', [INFUSE_ITEM, 'Artificer Infusion (Level %']).map(row => String(row.option_id)));
  const known = new Set([...character.features.flatMap(row => !row.is_custom && row.feature_id && options.has(row.feature_id) ? [row.feature_id] : []),
    ...character.ruleChoices.filter(row => main.has(row.choice_id)).map(row => row.option_id)]);
  const catalog = new Map(queryAll(rules, "SELECT id,level,name_en,name_zh FROM class_features WHERE class_id='artificer'").map(row => [String(row.id), row]));
  return [...known].filter(id => catalog.has(id)).sort().map(id => {
    const parent = catalog.get(id)!;
    const childChoices = choices.filter(choice => {
      const requirement = (JSON.parse(String(choice.condition_json ?? '{}')) as {requirements?: string}).requirements;
      const match = requirement?.match(/^ID_WOTC_TCOE_CLASS_FEATURE_ARTIFICER_INFUSION_REPLICATE_MAGIC_ITEM(_\d+)?$/);
      return match && `${PREFIX}replicate-magic-item${match[1]?.replace('_', '-') ?? ''}` === id;
    });
    const children = character.ruleChoices.filter(row => childChoices.some(choice => choice.id === row.choice_id) && catalog.has(row.option_id)).map(row => row.option_id).sort();
    const names = [parent, ...children.map(child => catalog.get(child)!)];
    return {key: [id, ...children].join('|'), minLevel: Math.max(...names.map(row => Number(row.level))),
      name: names.map(row => String(row.name_zh ?? row.name_en)).join(' / '), nameEn: names.map(row => String(row.name_en)).join(' / ')};
  });
}

/** Validate actual saved relations against the installed rules, never client metadata. */
export function checkInfusionLearning(character: CharacterRecord, rules?: Database) {
  const features = character.features.filter(row => !row.is_custom && row.feature_id && isInfusionId(row.feature_id));
  const selections = character.ruleChoices.filter(row => row.owner_id === INFUSE_ITEM || isInfusionId(row.option_id));
  const issues: string[] = [];
  const correctedLevels: string[] = [];
  if (!features.length && !selections.length) return { issues, correctedLevels };
  if (!rules) return { issues: ['无法校验注法：规则库未载入 / Infusion rules are unavailable'], correctedLevels };
  if (!ownsInfusions(character)) issues.push('学习注法需要奇械师 2 级和物品注法特性 / Infusions require artificer level 2 and Infuse Item');
  const level = classLevel(character, 'artificer');
  const choices = queryAll(rules, 'SELECT id,level,choose_count,name_en,condition_json FROM feature_choices WHERE owner_id=?', [INFUSE_ITEM]) as unknown as Choice[];
  const learning = choices.filter(choice => choice.name_en.startsWith('Artificer Infusion (Level '));
  const byChoice = new Map(choices.map(choice => [choice.id, choice]));
  const sourceFeatures = new Map((queryAll(rules, "SELECT id,level,name_en FROM class_features WHERE class_id='artificer' AND (id LIKE 'tcoe2020--artificer-infusion-%' OR id=?)", [LEGACY_REFUELING_RING]) as unknown as Feature[]).map(feature => [feature.id, feature]));
  const options = queryAll(rules, 'SELECT choice_id,option_id FROM feature_choice_options WHERE choice_id IN (SELECT id FROM feature_choices WHERE owner_id=?) AND option_type=\'class_feature\'', [INFUSE_ITEM]);
  const learningIds = new Set(learning.map(choice => choice.id));
  const mainOptions = new Set(options.filter(option => learningIds.has(String(option.choice_id))).map(option => String(option.option_id)));
  const selectedMain = selections.filter(row => learningIds.has(row.choice_id));
  const known = new Set([...features.flatMap(row => mainOptions.has(row.feature_id!) ? [row.feature_id!] : []), ...selectedMain.map(row => row.option_id)]);
  const max = learning.filter(choice => choice.level <= level).reduce((sum, choice) => sum + choice.choose_count, 0);
  if (known.size > max) issues.push(`已知注法超出奇械师等级上限：${known.size}/${max} / Too many known infusions for artificer level: ${known.size}/${max}`);
  if (new Set(selectedMain.map(row => row.option_id)).size !== selectedMain.length) issues.push('同一注法不能重复占用学习选择 / An infusion cannot occupy multiple learning choices');
  for (const id of new Set([...features.map(row => row.feature_id!), ...selections.map(row => row.option_id)])) {
    const feature = sourceFeatures.get(id);
    if (!feature) issues.push(`未知注法 / Unknown infusion: ${id}`);
    else if (feature.level > level) issues.push(`未达到注法先决等级 ${feature.level} / Infusion requires artificer level ${feature.level}: ${feature.name_en}`);
  }
  for (const choice of choices) {
    const chosen = selections.filter(row => row.choice_id === choice.id);
    if (chosen.length > choice.choose_count) issues.push(`注法选择超额 / Too many selections: ${choice.name_en}`);
  }
  for (const row of selections) {
    const choice = byChoice.get(row.choice_id);
    if (!choice || row.owner_id !== INFUSE_ITEM || row.owner_type !== 'class_feature' || row.class_id !== 'artificer' || row.option_type !== 'class_feature') {
      issues.push(`注法选择来源不符 / Invalid infusion choice source: ${row.choice_id}`); continue;
    }
    if (choice.level > level) issues.push(`注法学习选择尚未解锁：${choice.level} 级 / Infusion learning choice unlocks at level ${choice.level}`);
    if (row.level !== choice.level) {
      if (choice.id === LEGACY_LAST_CHOICE && row.level === 16 && level >= 18) correctedLevels.push(choice.id);
      else issues.push(`注法学习等级与规则不符 / Infusion choice level does not match the rules: ${choice.name_en}`);
    }
    // Replacements can use an earlier learned slot; actual class level gates
    // the new option. The level-up replacement allowance is a separate lifecycle.
    if (learningIds.has(choice.id)) {
      if (!mainOptions.has(row.option_id)) issues.push('不能把复制物品的子选项作为独立注法 / A replicated-item option is not a separate infusion');
    } else {
      if (!options.some(option => option.choice_id === choice.id && option.option_id === row.option_id)) issues.push('复制物品不属于此注法选择 / Item is not an option for this infusion');
      const requirement = (JSON.parse(choice.condition_json ?? '{}') as { requirements?: string }).requirements;
      const match = requirement?.match(/^ID_WOTC_TCOE_CLASS_FEATURE_ARTIFICER_INFUSION_REPLICATE_MAGIC_ITEM(_\d+)?$/);
      if (!match || !known.has(`${PREFIX}replicate-magic-item${match[1]?.replace('_', '-') ?? ''}`)) issues.push('先学习对应的复制魔法物品注法 / Learn the corresponding Replicate Magic Item infusion first');
    }
  }
  for (const feature of features) {
    if (!mainOptions.has(feature.feature_id!) && !selections.some(row => row.option_id === feature.feature_id)) issues.push('复制物品缺少对应学习选择 / Replicated item lacks its learning choice');
    if (selectedMain.length && mainOptions.has(feature.feature_id!) && !selectedMain.some(row => row.option_id === feature.feature_id)) issues.push('注法特性与学习记录不一致 / Infusion features disagree with learning choices');
  }
  return { issues: [...new Set(issues)], correctedLevels };
}
