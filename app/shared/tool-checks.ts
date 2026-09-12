import { ownsArmorerFeature } from './arcane-armor.js';
import { ARMORER_TOOLS } from './arcane-armor-state.js';
import type { CharacterRecord } from './character-document.js';
import { readCombatState, type CombatState } from './combat.js';
import { combatAbilityModifier, combatProficiency, hasCombatFeature, classLevel, parseCombatJson } from './combat-character.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { inventoryItemKey, inventoryItemLabel } from './inventory-identity.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { TOOL_EXPERTISE, toolCheckChoiceSchema, type ToolCheckChoice } from './tool-check-state.js';
type Item = CharacterRecord['inventory'][number];
const normalize = (name: string) => name.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]/gu, '').replace(/^(?:idwotcphbproficiencytool|idproficiencytoolproficiency)/, '');
const namesFor = (item: Item) => new Set([item.equipment_id, item.name_en, item.name_zh].filter((s): s is string => !!s).map(normalize));
export const hasToolExpertise = (c: CharacterRecord) => hasCombatFeature(c, 'artificer', 6, TOOL_EXPERTISE);
export function toolProficient(c: CharacterRecord, item: Item) {
  if (item.equipment_id === 'smiths-tools' && ownsArmorerFeature(c, ARMORER_TOOLS)) return true;
  if (classLevel(c, 'artificer') >= 1 && ['thieves-tools', 'tinkers-tools'].includes(item.equipment_id ?? '')) return true;
  const names = namesFor(item);
  return [...parseCombatJson<string[]>(c.tool_prof_json, []), ...(c.derived?.snapshot.toolProficiencies ?? [])].some(name => names.has(normalize(name)));
}
export function toolCheckOptions(c: CharacterRecord, combat = readCombatState(c.combat_state_json)) {
  return c.inventory.flatMap((item, index) => item.equipment_id && item.category === 'tools' && item.quantity > 0 && formEquipmentMode(combat.classState.druid, inventoryItemKey(item, index)) === 'retained'
    ? [{itemKey: inventoryItemKey(item, index), name: inventoryItemLabel(c.inventory, inventoryItemKey(item, index), true), nameEn: inventoryItemLabel(c.inventory, inventoryItemKey(item, index), false)}] : []);
}
export function resolveToolCheck(c: CharacterRecord, combat: CombatState, attribute: 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', input: ToolCheckChoice) {
  const selection = toolCheckChoiceSchema.parse(input), option = toolCheckOptions(c, combat).find(o => o.itemKey === selection.itemKey);
  if (!option) throw new CharacterRuntimeError('Choose an available tool from inventory and confirm it can be used for this check');
  const item = c.inventory.find((entry, index) => inventoryItemKey(entry, index) === selection.itemKey)!, names = namesFor(item);
  const proficient = toolProficient(c, item), pb = combatProficiency(c);
  // Multiple sources double proficiency once. Old choices require their actual owner and level.
  const chosenExpertise = c.ruleChoices.filter(choice => choice.option_type === 'tool_expertise' && names.has(normalize(choice.option_id)) && choice.owner_id && c.features.some(f => f.feature_id === choice.owner_id && !f.is_custom) && (!choice.class_id || classLevel(c, choice.class_id) >= choice.level)).map(choice => choice.owner_id!);
  const sources = proficient ? [...new Set([...(hasToolExpertise(c) ? [TOOL_EXPERTISE] : []), ...chosenExpertise])] : [];
  const half = Math.max(hasCombatFeature(c, 'bard', 2, 'jack-of-all-trades') ? Math.floor(pb / 2) : 0,
    ['str', 'dex', 'con'].includes(attribute) && hasCombatFeature(c, 'fighter', 7, 'remarkable-athlete') ? Math.ceil(pb / 2) : 0);
  const contribution = proficient ? pb * (sources.length ? 2 : 1) : half;
  return {bonus: combatAbilityModifier(c, attribute) + contribution, floor: proficient && hasCombatFeature(c, 'rogue', 11, 'reliable-talent') ? 10 : 1,
    tool: {...option, equipmentId: item.equipment_id!, proficient, proficiency: pb, multiplier: proficient ? sources.length ? 2 : 1 : half ? 0.5 : 0, contribution, expertiseSources: sources, usable: true as const}};
}
