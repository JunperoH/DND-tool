import type { CharacterRecord } from './character-document.js';
import { classLevel, hasCombatFeature } from './combat-character.js';
import type { WildShapeForm } from './wild-shape-form-schema.js';
export { wildShapeFormSchema, type WildShapeForm } from './wild-shape-form-schema.js';

export const DRUID_FEATURES = {
  wildShape: 'wild-shape-cr-1-4-or-below-no-flying-or-swim-speed',
  swimmingShape: 'wild-shape-cr-1-2-or-below-no-flying-speed', flyingShape: 'wild-shape-cr-1-or-below',
  combatWildShape: 'moon--combat-wild-shape--lvl2', circleForms: 'moon--circle-forms--lvl2',
  primalStrike: 'moon--primal-strike--lvl6', elementalShape: 'moon--elemental-wild-shape--lvl10',
  beastSpells: 'beast-spells', archdruid: 'archdruid',
} as const;
export const WILD_SHAPE_RESOURCE = 'rule:druid:wild-shape';
const elementals = new Set(['air-elemental', 'earth-elemental', 'fire-elemental', 'water-elemental']);

/** Mechanical limits only; a selected beast still needs the player's seen-before confirmation. */
export function wildShapeLimits(character: CharacterRecord) {
  const level = classLevel(character, 'druid'), F = DRUID_FEATURES;
  const enabled = hasCombatFeature(character, 'druid', 2, F.wildShape)
    || hasCombatFeature(character, 'druid', 4, F.swimmingShape) || hasCombatFeature(character, 'druid', 8, F.flyingShape);
  const circleForms = hasCombatFeature(character, 'druid', 2, F.circleForms);
  return {
    enabled, druidLevel: level,
    maxCr: circleForms ? (level >= 6 ? Math.floor(level / 3) : 1) : level >= 8 ? 1 : level >= 4 ? 0.5 : 0.25,
    swim: level >= 4, fly: level >= 8, durationMinutes: Math.floor(level / 2) * 60,
    category: hasCombatFeature(character, 'druid', 2, F.combatWildShape) ? 'bonus' as const : 'action' as const,
    elemental: enabled && hasCombatFeature(character, 'druid', 10, F.elementalShape),
    unlimited: enabled && hasCombatFeature(character, 'druid', 20, F.archdruid),
  };
}

export const wildShapeIssueLabels = {
  'missing-feature': ['尚未获得荒野形态', 'Wild Shape is not available'],
  'elemental-feature': ['需要月亮结社 10 级元素荒野形态', 'Requires level 10 Elemental Wild Shape'],
  'elemental-form': ['元素荒野形态只允许气、土、火、水元素', 'Only air, earth, fire and water elementals are allowed'],
  'challenge-rating': ['超过当前挑战等级上限', 'Exceeds the current challenge rating limit'],
  'swimming-speed': ['德鲁伊 4 级前不能选择有游泳速度的野兽', 'Beasts with a swimming speed require druid level 4'],
  'flying-speed': ['德鲁伊 8 级前不能选择有飞行速度的野兽', 'Beasts with a flying speed require druid level 8'],
} as const;
export type WildShapeIssue = keyof typeof wildShapeIssueLabels;

export function wildShapeFormIssues(character: CharacterRecord, form: WildShapeForm): WildShapeIssue[] {
  const limits = wildShapeLimits(character), issues: WildShapeIssue[] = [];
  if (!limits.enabled) issues.push('missing-feature');
  if (form.type === 'elemental') {
    if (!elementals.has(form.id)) issues.push('elemental-form');
    if (!limits.elemental) issues.push('elemental-feature');
    // Elemental Wild Shape is a specific exception to the beast CR/movement table.
    return issues;
  }
  if (form.cr > limits.maxCr) issues.push('challenge-rating');
  if (form.speeds.swim > 0 && !limits.swim) issues.push('swimming-speed');
  if (form.speeds.fly > 0 && !limits.fly) issues.push('flying-speed');
  return issues;
}
