import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { classLevel } from './combat-character.js';
import { arcaneArmor, ownsArmorerFeature } from './arcane-armor.js';
import type { InfusionKind } from './infusion-state.js';

export const ARMOR_MODIFICATIONS = 'armorer--armor-modifications--lvl9';
export const armorComponentNames = {
  chest: ['胸甲', 'Chest piece'], boots: ['靴子', 'Boots'], helmet: ['头盔', 'Helmet'], weapon: ['专属武器', 'Special weapon'],
} as const;
export type ArmorComponent = keyof typeof armorComponentNames;
export const ownsArmorModifications = (c: CharacterRecord) => classLevel(c, 'artificer') >= 9 && ownsArmorerFeature(c, ARMOR_MODIFICATIONS);
/** A component is identified by the physical suit, so changing model retains it. */
export function armorComponentEligible(kind: InfusionKind, component: ArmorComponent) {
  if (component === 'helmet') return kind === 'helm-of-awareness';
  if (component === 'boots') return kind === 'boots-of-the-winding-path';
  return component === 'chest' ? kind === 'enhanced-defense' || kind === 'mind-sharpener' : component === 'weapon' && kind === 'enhanced-weapon';
}
export function modifiableArmor(c: CharacterRecord, combat: CombatState) {
  return ownsArmorModifications(c) ? arcaneArmor(c, combat, false) : null;
}
export function armorInfusionItem(c: CharacterRecord, combat: CombatState, item: {itemKey: string; equipmentId?: string}) {
  const armor = modifiableArmor(c, combat);
  return !!armor && item.itemKey === armor.armor.itemKey && (!item.equipmentId || item.equipmentId === armor.armor.equipmentId);
}
