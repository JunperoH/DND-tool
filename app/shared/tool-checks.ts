import { ownsArmorerFeature } from './arcane-armor.js';
import { ARMORER_TOOLS } from './arcane-armor-state.js';
import type { CharacterRecord } from './character-document.js';
import { readCombatState, type CombatState } from './combat.js';
import { combatAbilityModifier, combatProficiency, hasCombatFeature, classLevel, parseCombatJson } from './combat-character.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { inventoryItemKey, inventoryItemLabel } from './inventory-identity.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { CHECK_ABILITIES } from './ability-check-state.js';
import { TOOL_EXPERTISE, toolCheckChoiceSchema, type ToolCheckChoice } from './tool-check-state.js';
type Item = CharacterRecord['inventory'][number];
type Attribute = typeof CHECK_ABILITIES[number];
const normalize = (name: string) => name.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]/gu, '').replace(/^(?:idwotcphbproficiencytool|idproficiencytoolproficiency)/, '');
const namesFor = (item: Item) => new Set([item.equipment_id, item.name_en, item.name_zh].filter((s): s is string => !!s).map(normalize));
export const hasToolExpertise = (c: CharacterRecord) => hasCombatFeature(c, 'artificer', 6, TOOL_EXPERTISE);
export function toolProficient(c: CharacterRecord, item: Item) {
  if (item.equipment_id === 'smiths-tools' && ownsArmorerFeature(c, ARMORER_TOOLS)) return true;
  if (classLevel(c, 'artificer') >= 1 && ['thieves-tools', 'tinkers-tools'].includes(item.equipment_id ?? '')) return true;
  const names = namesFor(item);
  return [...parseCombatJson<string[]>(c.tool_prof_json, []), ...(c.derived?.snapshot.toolProficiencies ?? [])].some(name => names.has(normalize(name)));
}
function toolAvailable(combat: CombatState, item: Item, itemKey: string) {
  return !!item.equipment_id && item.category === 'tools' && item.quantity > 0 &&
    formEquipmentMode(combat.classState.druid, itemKey) === 'retained';
}
function toolOption(c: CharacterRecord, itemKey: string) {
  return {itemKey, name: inventoryItemLabel(c.inventory, itemKey, true), nameEn: inventoryItemLabel(c.inventory, itemKey, false)};
}
function availableTools(c: CharacterRecord, combat: CombatState) {
  return c.inventory.flatMap((item, index) => {
    const key = inventoryItemKey(item, index);
    return toolAvailable(combat, item, key) ? [{item, option: toolOption(c, key)}] : [];
  });
}
export function toolCheckOptions(c: CharacterRecord, combat = readCombatState(c.combat_state_json)) {
  return availableTools(c, combat).map(({option}) => option);
}
export function toolCheckPreviews(c: CharacterRecord, combat: CombatState, floor: number) {
  return availableTools(c, combat).map(({item, option}) => ({
    ...option,
    attributes: Object.fromEntries(CHECK_ABILITIES.map(attribute => {
      const preview = toolCheckResult(c, attribute, item, option);
      return [attribute, {...preview, floor: Math.max(floor, preview.floor)}];
    })),
  }));
}
export function resolveToolCheck(c: CharacterRecord, combat: CombatState, attribute: Attribute, input: ToolCheckChoice) {
  const {itemKey} = toolCheckChoiceSchema.parse(input);
  const item = c.inventory.find((entry, index) => inventoryItemKey(entry, index) === itemKey);
  if (!item || !toolAvailable(combat, item, itemKey))
    throw new CharacterRuntimeError('Choose an available tool from inventory and confirm it can be used for this check');
  return toolCheckResult(c, attribute, item, toolOption(c, itemKey));
}
function toolCheckResult(c: CharacterRecord, attribute: Attribute, item: Item, option: ReturnType<typeof toolOption>) {
  const names = namesFor(item);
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
