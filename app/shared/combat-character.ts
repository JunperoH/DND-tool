import {polymorphFormFor} from './polymorph-view-state.js';
import type { CharacterRecord } from './character-document.js';
import type { EquipmentData, AbilityKey } from '../src/engine/types.js';
import { inspectCombatState, readCombatState, type CombatState } from './combat.js';
import { inventoryItemKey } from './inventory-identity.js';
import { formEquipmentMode } from './druid-equipment-state.js';

export const parseCombatJson = <T,>(json: string | null | undefined, fallback: T): T => { try { return JSON.parse(json || 'null') ?? fallback; } catch { return fallback; } };
export function classLevel(character: CharacterRecord, classId: string) {
  if(polymorphFormFor(character))return 0;
  return character.classes.find((entry) => entry.class_id === classId)?.level
    ?? (!character.classes.length && character.class_id === classId ? character.level : 0);
}
export function hasCombatFeature(character: CharacterRecord, classId: string, level: number, ...featureIds: string[]) {
  return classLevel(character, classId) >= level && character.features.some((feature) => !feature.is_custom && featureIds.includes(feature.feature_id ?? ''));
}
export function combatAbilityModifier(character: CharacterRecord, key: AbilityKey) {
  const polymorph=polymorphFormFor(character);if(polymorph)return Math.floor((polymorph.abilityScores[key]-10)/2);
  const scores = character.derived?.snapshot.abilityScores ?? { ...parseCombatJson<Record<string, number>>(character.ability_scores_json, {}), ...parseCombatJson<Record<string, number>>(character.custom_ability_scores_json, {}) };
  const shape = inspectCombatState(character.combat_state_json).classState.druid.shape;
  if (shape && ['str', 'dex', 'con'].includes(key)) return Math.floor((shape.form.abilityScores[key] - 10) / 2);
  return Math.floor(((scores[key] ?? 10) - 10) / 2);
}
export function combatProficiency(character: CharacterRecord) {
  const polymorph=polymorphFormFor(character);if(polymorph)return polymorph.proficiencyBonus;
  return parseCombatJson<Record<string, number>>(character.custom_overrides_json, {}).proficiencyBonus
    ?? character.custom_proficiency_bonus ?? character.derived?.snapshot.proficiencyBonus ?? character.proficiency_bonus ?? (2 + Math.floor((character.level - 1) / 4));
}
export function combatSaveBreakdown(character: CharacterRecord, key: AbilityKey) {
  const modifier = combatAbilityModifier(character, key);
  const polymorph = polymorphFormFor(character);
  if (polymorph) {
    const formBonus = polymorph.proficiencies[`saving-throw-${key}`];
    const proficiency = formBonus === undefined ? null : polymorph.proficiencyBonus;
    const total = formBonus ?? modifier;
    return { modifier, proficiency, formAdjustment: total - modifier - (proficiency ?? 0), total };
  }
  const proficient = hasCombatFeature(character, 'monk', 14, 'diamond-soul')
    || (character.derived?.snapshot.savingThrowProficiencies ?? parseCombatJson<string[]>(character.saving_throw_prof_json, [])).includes(key);
  const shapeBonus = readCombatState(character.combat_state_json).classState.druid.shape?.form.proficiencies[`saving-throw-${key}`];
  const proficiency = proficient || shapeBonus !== undefined ? combatProficiency(character) : null;
  const normal = modifier + (proficiency ?? 0);
  const total = Math.max(normal, shapeBonus ?? -Infinity);
  return { modifier, proficiency, formAdjustment: total - normal, total };
}
export function combatSaveBonus(character: CharacterRecord, key: AbilityKey) {
  return combatSaveBreakdown(character, key).total;
}
export function isRaging(character: CharacterRecord, combat = readCombatState(character.combat_state_json)) {
  return combat.classState.effects.rage !== null && (character.current_hp ?? character.max_hp ?? 0) > 0
    && hasCombatFeature(character, 'barbarian', 1, 'rage');
}
export function wearsHeavyArmor(character: CharacterRecord, equipment?: (id: string) => EquipmentData | null) {
  const druid = readCombatState(character.combat_state_json).classState.druid;
  return character.inventory.some((item, index) => formEquipmentMode(druid, inventoryItemKey(item, index)) === 'retained' && item.is_equipped && item.quantity > 0
    && /heavy/i.test(item.subcategory ?? (item.equipment_id ? equipment?.(item.equipment_id)?.subcategory : '') ?? ''));
}
export function rageDamageBonus(character: CharacterRecord, combat: CombatState, equipment?: (id: string) => EquipmentData | null) {
  if (!isRaging(character, combat) || wearsHeavyArmor(character, equipment)) return 0;
  const level = classLevel(character, 'barbarian');
  return level >= 16 ? 4 : level >= 9 ? 3 : 2;
}

export const combatPactLevel = (character: CharacterRecord) => character.derived?.snapshot.pactLevel ?? parseCombatJson<{ pactLevel?: number }>(character.computed_snapshot_json, {}).pactLevel ?? 0;
