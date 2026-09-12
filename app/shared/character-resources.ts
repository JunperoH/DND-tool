import {ADEPT_POINTS} from './metamagic-points.js';
import { FAVORED_FOE, FAVORED_FOE_RESOURCE } from './ranger-feature-choice.js';
import type { CharacterResourceState, ResourceReset } from './character-runtime.js';

// Explicit 2014 counters, backed by the named class_features entries in the
// read-only rules database. Conditional conversions/recovery remain DM actions.
// Never infer a recharge rule merely because a description contains a number.
export function reconcileFeatureResources(
  classes: Array<{ class_id: string; level: number }>,
  featureIds: string[],
  modifiers: { cha: number; wis: number; proficiencyBonus?: number },
  previous: Record<string, CharacterResourceState>,
  metamagicAdept = false,
): Record<string, CharacterResourceState> {
  const charismaModifier = modifiers.cha;
  // Capacity and qualification can change without undoing actual spending.
  // Keep spent, temporarily unavailable rule pools so restoring a build cannot
  // act as a rest. Their original recovery schedule continues while inactive.
  const result: Record<string, CharacterResourceState> = Object.fromEntries(Object.entries(previous)
    .flatMap(([id, resource]) => !resource.sourceId ? [[id, {...resource}]]
      : resource.used > 0 ? [[id, {...resource, max: 0, inactive: true}]] : []));
  if(metamagicAdept)result[ADEPT_POINTS]={name:'超魔专长术法点（仅限超魔）',nameEn:'Metamagic Adept points (Metamagic only)',sourceId:'metamagic-adept',max:2,used:previous[ADEPT_POINTS]?.used??0,reset:'long'};
  const levels = Object.fromEntries(classes.map((cls) => [cls.class_id, cls.level]));
  const has = (prefix: string) => featureIds.some((id) => id === prefix || id.startsWith(`${prefix}-`));
  const add = (cls: string, feature: string, name: string, nameEn: string, max: number, reset: ResourceReset, id = `rule:${cls}:${feature}`) => {
    if (!levels[cls] || !has(feature) || max < 1) return;
    result[id] = { name, nameEn, sourceId: feature, max, reset, used: previous[id]?.used ?? 0 };
  };
  add('ranger', FAVORED_FOE, '宿怨', 'Favored Foe', modifiers.proficiencyBonus ?? 2 + Math.floor((classes.reduce((sum, cls) => sum + cls.level, 0) - 1) / 4), 'long', FAVORED_FOE_RESOURCE);
  add('fighter', 'second-wind', '回气', 'Second Wind', 1, 'short');
  add('fighter', 'action-surge', '动作如潮', 'Action Surge', levels.fighter >= 17 ? 2 : 1, 'short');
  if (levels.fighter >= 9) add('fighter', 'indomitable', '不屈', 'Indomitable', levels.fighter >= 17 ? 3 : levels.fighter >= 13 ? 2 : 1, 'long');
  add('monk', 'ki', '气', 'Ki', levels.monk, 'short');
  if (levels.sorcerer >= 2) add('sorcerer', 'font-of-magic', '术法点', 'Sorcery Points', levels.sorcerer, 'long');
  add('sorcerer', 'divine-soul--favored-by-the-gods--lvl1', '众神眷恩', 'Favored by the Gods', 1, 'short');
  if (levels.sorcerer >= 18) add('sorcerer', 'divine-soul--unearthly-recovery--lvl18', '神秘复原', 'Unearthly Recovery', 1, 'long');
  if (levels.paladin >= 14) add('paladin', 'cleansing-touch', '净化之触', 'Cleansing Touch', Math.max(1, charismaModifier), 'long');
  add('paladin', 'lay-on-hands', '圣疗', 'Lay on Hands', levels.paladin * 5, 'long');
  if (levels.cleric >= 1) {
    add('cleric', 'war--war-priest--lvl1', '战争祭司', 'War Priest', Math.max(1, modifiers.wis), 'long', 'rule:cleric:war-priest');
    add('cleric', 'tempest--wrath-of-the-storm--lvl1', '风暴狂怒', 'Wrath of the Storm', Math.max(1, modifiers.wis), 'long', 'rule:cleric:wrath-of-the-storm');
  }
  if (levels.cleric >= 6) add('cleric', 'grave--sentinel-at-death-door--lvl6', '死之门的哨卫', 'Sentinel at Death’s Door', Math.max(1, modifiers.wis), 'long', 'rule:cleric:sentinel-death-door');
  // Multiclass Channel Divinity shares uses; additional uses come from cleric levels.
  if ((levels.cleric ?? 0) >= 2) {
    add('cleric', 'channel-divinity', '引导神力', 'Channel Divinity', levels.cleric >= 18 ? 3 : levels.cleric >= 6 ? 2 : 1, 'short', 'rule:channel-divinity');
  } else if ((levels.paladin ?? 0) >= 3) {
    add('paladin', 'channel-divinity', '引导神力', 'Channel Divinity', 1, 'short', 'rule:channel-divinity');
  }
  if (levels.bard >= 14) add('bard', 'eloquence--infectious-inspiration--lvl14', '启悟传播', 'Infectious Inspiration', Math.max(1, charismaModifier), 'long', 'rule:bard:infectious-inspiration');
  if (levels.bard >= 3) add('bard', 'creation--performance-of-creation--lvl3', '造物表演', 'Performance of Creation', 1, 'long', 'rule:bard:performance-of-creation');
  if (levels.bard >= 6) add('bard', 'creation--animating-performance--lvl6', '活化表演', 'Animating Performance', 1, 'long', 'rule:bard:animating-performance');
  if (levels.bard >= 3) add('bard', 'glamour--enthralling-performance--lvl3', '醉人表演', 'Enthralling Performance', 1, 'short', 'rule:bard:enthralling-performance');
  if (levels.bard >= 6) add('bard', 'glamour--mantle-of-majesty--lvl6', '统御光环', 'Mantle of Majesty', 1, 'long', 'rule:bard:mantle-of-majesty');
  if (levels.bard >= 14) add('bard', 'glamour--unbreakable-majesty--lvl14', '绝对统御', 'Unbreakable Majesty', 1, 'short', 'rule:bard:unbreakable-majesty');
  if (levels.bard >= 3) add('bard', 'whispers--words-of-terror--lvl3', '恶毒言辞', 'Words of Terror', 1, 'short', 'rule:bard:words-of-terror');
  if (levels.bard >= 6) {
    add('bard', 'eloquence--universal-speech--lvl6', '统一言说', 'Universal Speech', 1, 'long', 'rule:bard:universal-speech');
    add('bard', 'whispers--mantle-of-whispers--lvl6', '低语光环', 'Mantle of Whispers', 1, 'short', 'rule:bard:mantle-of-whispers');
  }
  if (levels.bard >= 14) add('bard', 'whispers--shadow-lore--lvl14', '阴暗学识', 'Shadow Lore', 1, 'long', 'rule:bard:shadow-lore');
  add('bard', 'bardic-inspiration', '诗人激励', 'Bardic Inspiration', Math.max(1, charismaModifier), levels.bard >= 5 ? 'short' : 'long');
  // Level 20 grants unlimited uses; those should not appear as finite counters.
  if (levels.druid >= 2 && (levels.druid < 20 || !featureIds.includes('archdruid'))) add('druid', 'wild-shape', '荒野形态', 'Wild Shape', 2, 'short');
  const barbarian = levels.barbarian;
  if (barbarian < 20) add('barbarian', 'rage', '狂暴', 'Rage', barbarian >= 17 ? 6 : barbarian >= 12 ? 5 : barbarian >= 6 ? 4 : barbarian >= 3 ? 3 : 2, 'long');
  return result;
}
