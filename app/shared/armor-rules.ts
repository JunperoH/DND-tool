import { armorerHeavyProficiency } from './arcane-armor.js';
import type { CharacterRecord } from './character-document.js';
import type { EquipmentData } from '../src/engine/types.js';
import { inspectCombatState } from './combat.js';
import { parseCombatJson } from './combat-character.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { inventoryItemKey } from './inventory-identity.js';

const category = (value: string) => ({ 'light-armor': 'light', 'medium-armor': 'medium', 'heavy-armor': 'heavy', shields: 'shield' }[value.toLowerCase()] ?? value.toLowerCase());
export function armorEffects(character: CharacterRecord, lookup?: (id: string) => EquipmentData | null) {
  const druid = inspectCombatState(character.combat_state_json).classState.druid;
  const snapshot = character.derived?.snapshot ?? parseCombatJson<{ armorProficiencies?: string[] }>(character.computed_snapshot_json, {});
  const proficiencies = new Set((snapshot.armorProficiencies ?? parseCombatJson<string[]>(character.armor_prof_json, [])).map(category));
  if (armorerHeavyProficiency(character)) proficiencies.add('heavy');
  const mediumMaster = character.levelChoices.some(c => c.choice_type === 'feat' && c.feat_id === 'medium-armor-master')
    || character.ruleChoices.some(c => c.option_type === 'feat' && c.option_id === 'medium-armor-master');
  const worn = character.inventory.flatMap((item, index) => {
    if (!item.is_equipped || item.quantity <= 0 || formEquipmentMode(druid, inventoryItemKey(item, index)) !== 'retained') return [];
    const rule = item.equipment_id ? lookup?.(item.equipment_id) : null;
    const kind = category(rule?.subcategory ?? item.subcategory ?? (item.equipment_id === 'shield' ? 'shield' : ''));
    if ((rule?.category ?? item.category)?.toLowerCase() !== 'armor' && kind !== 'shield') return [];
    const proficient = proficiencies.has(kind) || (!!item.equipment_id && proficiencies.has(item.equipment_id)) || (kind !== 'shield' && proficiencies.has('all-armor'));
    return [{ key: inventoryItemKey(item, index), name: item.custom_name || rule?.name_zh || item.name_zh || rule?.name_en || item.name_en || item.equipment_id || '',
      nameEn: item.custom_name || rule?.name_en || item.name_en || item.equipment_id || '', kind, proficient,
      stealth: !!(rule?.stealth_disadvantage ?? item.stealth_disadvantage) && !(kind === 'medium' && mediumMaster) }];
  });
  return { worn, untrained: worn.filter(item => !item.proficient), stealth: worn.filter(item => item.stealth) };
}
export const armorDisadvantage = (character: CharacterRecord, ability: string | undefined, skill?: string) => {
  if (ability !== 'str' && ability !== 'dex') return false;
  const armor = armorEffects(character);
  return armor.untrained.length > 0 || (ability === 'dex' && skill === 'stealth' && armor.stealth.length > 0);
};
export function armorSpellIssue(character: CharacterRecord, zh = false) {
  const items = armorEffects(character).untrained;
  if (!items.length) return null;
  return zh ? `未熟练穿戴：${items.map(i => i.name).join('、')}；暂时不能施法。` : `Cannot cast spells while wearing armor or a shield without proficiency: ${items.map(i => i.nameEn).join(', ')}`;
}
