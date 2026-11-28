import type { CharacterRecord } from './character-document.js';
import { baseEquipmentId } from './magic-equipment.js';
import type { EquipmentData } from '../src/engine/types.js';
import type { CombatWeapon } from './weapon-combat.js';
import { classLevel, parseCombatJson } from './combat-character.js';
import { CharacterRuntimeError } from './character-runtime.js';

export const SWORDS_STYLE = 'swords--fighting-style--lvl3';
export const SWORDS_STYLE_CHOICE = 'choice--class-feature--swords-fighting-style-lvl3--3--1';
const styleIds = {
  dueling: ['fighter-fighting-style-dueling', 'fighting-style-dueling', 'ranger-fighting-style-dueling'],
  twoWeapon: ['fighter-fighting-style-two-weapon-fighting', 'ranger-fighting-style-two-weapon-fighting'],
};
export function resolveFightingStyles(levels: Record<string, number>, features: Set<string>, choices: Array<{ choiceId: string; optionId: string }>) {
  const owns = (style: keyof typeof styleIds) => styleIds[style].some((id) => {
    const cls = id.startsWith('fighter-') ? 'fighter' : id.startsWith('ranger-') ? 'ranger' : 'paladin';
    return features.has(id) && (levels[cls] ?? 0) >= (cls === 'fighter' ? 1 : 2);
  }) || ((levels.bard ?? 0) >= 3 && features.has(SWORDS_STYLE) && choices.some((choice) =>
    choice.choiceId === SWORDS_STYLE_CHOICE && choice.optionId === styleIds[style][0]));
  return { dueling: owns('dueling'), twoWeapon: owns('twoWeapon') };
}
export function characterFightingStyles(character: CharacterRecord) {
  return resolveFightingStyles(Object.fromEntries(['fighter', 'paladin', 'ranger', 'bard'].map((id) => [id, classLevel(character, id)])),
    new Set(character.features.filter((entry) => !entry.is_custom).map((entry) => entry.feature_id ?? '')),
    character.ruleChoices.filter((entry) => entry.option_type === 'class_feature').map((entry) => ({ choiceId: entry.choice_id, optionId: entry.option_id })));
}
export const weaponProperties = (weapon: Pick<CombatWeapon, 'properties_json'>) => parseCombatJson<string[]>(weapon.properties_json, []).map((value) => value.toLowerCase());
const versatileDice: Record<string, string> = { longsword: '1d10', battleaxe: '1d10', warhammer: '1d10', quarterstaff: '1d8', spear: '1d8', trident: '1d8' };
export function weaponGripDice(weapon: CombatWeapon, grip: 'one' | 'two', delivery: 'melee' | 'ranged') {
  const properties = weaponProperties(weapon);
  if (grip === 'one' && properties.includes('two-handed')) throw new CharacterRuntimeError('This weapon needs two hands');
  if (grip === 'two' && !properties.includes('two-handed') && !properties.includes('versatile')) throw new CharacterRuntimeError('This weapon has no two-handed damage mode');
  if (grip === 'two' && delivery === 'melee' && properties.includes('versatile')) {
    const dice = versatileDice[baseEquipmentId(weapon.id)];
    if (!dice) throw new CharacterRuntimeError('Versatile damage is unavailable for this weapon');
    return dice;
  }
  return weapon.damage_dice ?? '';
}
export function duelingDamage(weapon: CombatWeapon, grip: 'one' | 'two', soleWeapon: boolean, hasStyle: boolean) {
  return hasStyle && soleWeapon && grip === 'one' && !/ranged/i.test(weapon.subcategory ?? '')
    && !weaponProperties(weapon).includes('two-handed') && weapon.id !== 'unarmed-strike' ? 2 : 0;
}
export function equippedWeaponCount(character: CharacterRecord, equipment?: (id: string) => EquipmentData | null) {
  return character.inventory.reduce((sum, item) => sum + (item.is_equipped && item.quantity > 0 &&
    (item.category ?? (item.equipment_id ? equipment?.(item.equipment_id)?.category : '')) === 'weapon' ? item.quantity : 0), 0);
}
export function twoWeaponPair(character: CharacterRecord, weapon: CombatWeapon, otherId: string, equipment?: (id: string) => EquipmentData | null) {
  const own = (id: string) => character.inventory.filter((entry) => entry.equipment_id === id && entry.is_equipped && entry.quantity > 0)
    .reduce((sum, entry) => sum + entry.quantity, 0);
  const item = character.inventory.find((entry) => entry.equipment_id === otherId && entry.quantity > 0);
  const other = equipment?.(otherId) ?? (item ? { ...item, id: otherId } : null);
  const dualWielder = character.levelChoices.some((entry) => entry.choice_type === 'feat' && entry.feat_id === 'dual-wielder')
    || character.ruleChoices.some((entry) => entry.option_type === 'feat' && entry.option_id === 'dual-wielder');
  const eligible = (entry: { category?: string | null; subcategory?: string | null; properties_json?: string | null }) => {
    const properties = weaponProperties({ properties_json: entry.properties_json ?? null });
    return entry.category === 'weapon' && !/ranged/i.test(entry.subcategory ?? '') && !properties.includes('two-handed') && (dualWielder || properties.includes('light'));
  };
  return !!other && own(weapon.id) >= (weapon.id === otherId ? 2 : 1) && own(otherId) > 0 && eligible(weapon) && eligible(other)
    && !character.inventory.some((entry) => entry.is_equipped && entry.quantity > 0 && (entry.equipment_id === 'shield' || /shield/i.test(entry.subcategory ?? '')));
}
