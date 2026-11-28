import type { CharacterRecord } from './character-document.js';
import { baseEquipmentId } from './magic-equipment.js';
import type { EquipmentData } from '../src/engine/types.js';
import { classLevel, hasCombatFeature, parseCombatJson } from './combat-character.js';

export type MartialWeapon = Pick<EquipmentData, 'id' | 'category' | 'subcategory' | 'properties_json'>;
export const UNARMED_STRIKE = 'unarmed-strike';
export const unarmedStrike = {
  id: UNARMED_STRIKE, name_en: 'Unarmed Strike', name_zh: '徒手攻击', category: 'weapon', subcategory: 'Melee',
  damage_dice: '1', damage_type_id: 'bludgeoning', properties_json: '[]',
};
export function martialArtsDie(level: number) { return level >= 17 ? 10 : level >= 11 ? 8 : level >= 5 ? 6 : 4; }
export function martialArtsDamage(formula: string, monkDie: number) {
  const match = /^(\d+)d(\d+)$/.exec(formula);
  const average = match ? Number(match[1]) * (Number(match[2]) + 1) / 2 : /^\d+$/.test(formula) ? Number(formula) : Infinity;
  return monkDie && (monkDie + 1) / 2 > average ? `1d${monkDie}` : formula;
}
export function isMonkWeapon(weapon: MartialWeapon) {
  const properties = parseCombatJson<string[]>(weapon.properties_json, []);
  return weapon.id === UNARMED_STRIKE || baseEquipmentId(weapon.id) === 'shortsword'
    || (weapon.category === 'weapon' && /simple melee/i.test(weapon.subcategory ?? '') && !properties.some((key) => ['two-handed', 'heavy'].includes(key)));
}
/** Equipped weapons represent weapons currently wielded on the character sheet. */
export function martialArtsAvailable(character: CharacterRecord, equipment?: (id: string) => EquipmentData | null) {
  if (!hasCombatFeature(character, 'monk', 1, 'martial-arts')) return false;
  return !character.inventory.some((item) => {
    if (!item.is_equipped || item.quantity <= 0) return false;
    const rule = item.equipment_id ? equipment?.(item.equipment_id) : undefined;
    const category = rule?.category ?? item.category;
    if (category === 'armor' || item.equipment_id === 'shield') return true;
    return category === 'weapon' && !isMonkWeapon({ id: item.equipment_id ?? '', category, subcategory: rule?.subcategory ?? item.subcategory ?? null, properties_json: rule?.properties_json ?? item.properties_json ?? null });
  });
}
export function monkWeaponBenefits(character: CharacterRecord, weapon: MartialWeapon, equipment?: (id: string) => EquipmentData | null) {
  return isMonkWeapon(weapon) && martialArtsAvailable(character, equipment) ? martialArtsDie(classLevel(character, 'monk')) : 0;
}
