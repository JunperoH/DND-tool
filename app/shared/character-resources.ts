import type { CharacterResourceState, ResourceReset } from './character-runtime.js';

// Explicit 2014 counters, backed by the named class_features entries in the
// read-only rules database. Conditional conversions/recovery remain DM actions.
// Never infer a recharge rule merely because a description contains a number.
export function reconcileFeatureResources(
  classes: Array<{ class_id: string; level: number }>,
  featureIds: string[],
  charismaModifier: number,
  previous: Record<string, CharacterResourceState>,
): Record<string, CharacterResourceState> {
  const result = Object.fromEntries(Object.entries(previous)
    .filter(([, resource]) => !resource.sourceId)
    .map(([id, resource]) => [id, { ...resource }]));
  const levels = Object.fromEntries(classes.map((cls) => [cls.class_id, cls.level]));
  const has = (prefix: string) => featureIds.some((id) => id === prefix || id.startsWith(`${prefix}-`));
  const add = (cls: string, feature: string, name: string, nameEn: string, max: number, reset: ResourceReset, id = `rule:${cls}:${feature}`) => {
    if (!levels[cls] || !has(feature) || max < 1) return;
    result[id] = { name, nameEn, sourceId: feature, max, reset, used: Math.min(previous[id]?.used ?? 0, max) };
  };
  add('fighter', 'second-wind', '回气', 'Second Wind', 1, 'short');
  add('fighter', 'action-surge', '动作如潮', 'Action Surge', levels.fighter >= 17 ? 2 : 1, 'short');
  if (levels.fighter >= 9) add('fighter', 'indomitable', '不屈', 'Indomitable', levels.fighter >= 17 ? 3 : levels.fighter >= 13 ? 2 : 1, 'long');
  add('monk', 'ki', '气', 'Ki', levels.monk, 'short');
  add('sorcerer', 'font-of-magic', '术法点', 'Sorcery Points', levels.sorcerer, 'long');
  add('paladin', 'lay-on-hands', '圣疗', 'Lay on Hands', levels.paladin * 5, 'long');
  // Multiclass Channel Divinity shares uses; additional uses come from cleric levels.
  if ((levels.cleric ?? 0) >= 2) {
    add('cleric', 'channel-divinity', '引导神力', 'Channel Divinity', levels.cleric >= 18 ? 3 : levels.cleric >= 6 ? 2 : 1, 'short', 'rule:channel-divinity');
  } else {
    add('paladin', 'channel-divinity', '引导神力', 'Channel Divinity', 1, 'short', 'rule:channel-divinity');
  }
  add('bard', 'bardic-inspiration', '诗人激励', 'Bardic Inspiration', Math.max(1, charismaModifier), levels.bard >= 5 ? 'short' : 'long');
  // Level 20 grants unlimited uses; those should not appear as finite counters.
  if (levels.druid < 20) add('druid', 'wild-shape', '荒野形态', 'Wild Shape', 2, 'short');
  const barbarian = levels.barbarian;
  if (barbarian < 20) add('barbarian', 'rage', '狂暴', 'Rage', barbarian >= 17 ? 6 : barbarian >= 12 ? 5 : barbarian >= 6 ? 4 : barbarian >= 3 ? 3 : 2, 'long');
  return result;
}
