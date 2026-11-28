// ============================================================
// Equipment & Encumbrance
// ============================================================
import type {
  AbilityKey,
  EquipmentData,
  InventoryEntry,
  WeaponAttackProfile,
  WeaponRange,
} from './types.js';
import { parseJson } from './types.js';
import { isMonkWeapon, martialArtsDamage } from '../../shared/martial-arts.js';
import { baseEquipmentId, equipmentEnhancement } from '../../shared/magic-equipment.js';

function normalized(value: string): string {
  return value.toLowerCase().replace(/[_\s]+/g, '-');
}

function weaponIsProficient(
  weapon: EquipmentData,
  proficiencies: string[],
): boolean {
  const known = new Set(proficiencies.map(normalized));
  if (known.has(normalized(baseEquipmentId(weapon.id)))) return true;

  const category = normalized(weapon.subcategory ?? '');
  if (category.includes('simple')) {
    return known.has('simple') || known.has('simple-weapon') || known.has('simple-weapons');
  }
  if (category.includes('martial')) {
    return known.has('martial') || known.has('martial-weapon') || known.has('martial-weapons');
  }
  return false;
}

/**
 * Build the numbers shown on a 2014 character sheet for one weapon.
 * Melee uses STR, ranged uses DEX, and finesse selects the better modifier.
 * Proficiency applies to the attack roll only; damage uses the same ability.
 */
export function calculateWeaponAttackProfile(
  weapon: EquipmentData,
  abilityModifiers: Record<AbilityKey, number>,
  proficiencyBonus: number,
  weaponProficiencies: string[],
  isEquipped = false,
  monkDie = 0,
  styleDamageBonus = 0,
): WeaponAttackProfile {
  const properties = parseJson<string[]>(weapon.properties_json, [])
    .map(normalized);
  const subcategory = normalized(weapon.subcategory ?? '');
  let ability: AbilityKey = subcategory.includes('ranged') ? 'dex' : 'str';
  const martial = monkDie > 0 && isMonkWeapon(weapon);
  if ((properties.includes('finesse') || martial) && abilityModifiers.dex > abilityModifiers.str) {
    ability = 'dex';
  }
  const proficient = weaponIsProficient(weapon, weaponProficiencies);
  const abilityBonus = abilityModifiers[ability];
  const range = parseJson<WeaponRange | null>(weapon.weapon_range_json, null);
  const enhancement = equipmentEnhancement(weapon.id)?.bonus ?? 0;

  return {
    equipmentId: weapon.id,
    attackType: subcategory.includes('ranged') ? 'ranged' : 'melee',
    name: weapon.name_zh || weapon.name_en,
    nameEn: weapon.name_en,
    ability,
    proficient,
    attackBonus: abilityBonus + (proficient ? proficiencyBonus : 0) + enhancement,
    damageDice: martialArtsDamage(weapon.damage_dice || '1', martial ? monkDie : 0),
    damageBonus: abilityBonus + styleDamageBonus + enhancement,
    damageType: weapon.damage_type_id,
    properties,
    range,
    isEquipped,
  };
}

/**
 * Calculate carrying capacity (PHB p.176).
 * Carrying Capacity = STR × 15
 */
export function carryingCapacity(str: number): number {
  return str * 15;
}

/**
 * Push, drag, or lift limits (PHB p.176).
 * Push/Drag/Lift = STR × 30
 */
export function pushDragLift(str: number): number {
  return str * 30;
}

/**
 * Calculate total weight of inventory.
 */
export function calculateTotalWeight(
  inventory: InventoryEntry[],
  equipmentMap: Map<string, EquipmentData>
): number {
  let total = 0;
  for (const entry of inventory) {
    const equip = entry.equipmentId ? equipmentMap.get(entry.equipmentId) : undefined;
    total += (entry.customWeight ?? equip?.weight ?? 0) * entry.quantity;
  }
  return total;
}

/**
 * Calculate armor class based on equipped armor, shield, and DEX.
 */
export function calculateArmorClass(
  equippedArmor: EquipmentData | null,
  hasShield: boolean,
  dexMod: number,
  conMod: number,
  wisMod: number,
  isBarbarianUnarmored: boolean,
  isMonkUnarmored: boolean,
): number {
  if (equippedArmor) {
    const baseAc = equippedArmor.armor_class ?? 10;
    const armorCategory = equippedArmor.subcategory?.toLowerCase();
    let armorDex = dexMod;
    if (armorCategory === 'heavy') {
      armorDex = 0;
    } else if (armorCategory === 'medium') {
      armorDex = Math.min(dexMod, equippedArmor.dex_bonus_max ?? 2);
    } else if (equippedArmor.dex_bonus_max != null) {
      armorDex = equippedArmor.dex_bonus_max === 0
        ? 0
        : Math.min(dexMod, equippedArmor.dex_bonus_max);
    }
    return baseAc + armorDex + (hasShield ? 2 : 0);
  }

  const candidates = [10 + dexMod];
  if (isBarbarianUnarmored) {
    candidates.push(10 + dexMod + conMod);
  }
  // Monk Unarmored Defense is unavailable while using a shield.
  if (isMonkUnarmored && !hasShield) {
    candidates.push(10 + dexMod + wisMod);
  }
  return Math.max(...candidates) + (hasShield ? 2 : 0);
}

/**
 * Calculate speed with heavy armor penalty.
 * STR < str_minimum → speed reduced by 10 feet
 */
export function calculateSpeed(
  baseSpeed: number,
  equippedArmor: EquipmentData | null,
  str: number,
  ignoresArmorStrengthPenalty = false,
): number {
  let speed = baseSpeed;

  if (equippedArmor && !ignoresArmorStrengthPenalty) {
    const strMin = equippedArmor.str_minimum;
    if (strMin > 0 && str < strMin) {
      speed -= 10;
    }
  }

  return Math.max(speed, 0);
}

/**
 * Calculate total currency value in copper pieces.
 */
export function currencyToCopper(gold: number, silver: number, copper: number): number {
  return gold * 100 + silver * 10 + copper;
}

/**
 * Convert copper total back to gold/silver/copper.
 */
export function copperToCurrency(totalCopper: number): {
  gold: number; silver: number; copper: number;
} {
  const gold = Math.floor(totalCopper / 100);
  let remaining = totalCopper % 100;
  const silver = Math.floor(remaining / 10);
  remaining = remaining % 10;
  return { gold, silver, copper: remaining };
}

/**
 * Subtract starting equipment cost from starting gold.
 * Returns remaining currency in gold/silver/copper.
 */
export function subtractEquipmentCost(
  gold: number,
  silver: number,
  copper: number,
  totalCostCp: number
): { gold: number; silver: number; copper: number } {
  const totalCp = currencyToCopper(gold, silver, copper) - totalCostCp;
  if (totalCp < 0) {
    return copperToCurrency(0);
  }
  return copperToCurrency(totalCp);
}
