import { arcaneArmor, ownsArmorerFeature } from './arcane-armor.js';
import { ARMORER_TOOLS } from './arcane-armor-state.js';
import type { z } from 'zod';
import { artificerFocusReceiptSchema } from './artificer-focus-state.js';
import type { CharacterRecord } from './character-document.js';
import type { SpellData } from '../src/engine/types.js';
import { readCombatState, type CombatState } from './combat.js';
import { classLevel, parseCombatJson } from './combat-character.js';
import { inventoryItemKey, inventoryItemLabel } from './inventory-identity.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { knownInfusions, infusionFeatureId } from './artificer-infusions.js';
import { tinkeringTools } from './magical-tinkering.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { artificerFocusSchema, type ArtificerFocusChoice } from './artificer-focus-state.js';
import { artificerMaterialLabel } from './artificer-material-labels.js';
type Item = CharacterRecord['inventory'][number];
const normalized = (name: string) => name.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]/gu, '').replace(/^idwotcphbproficiencytool/, '');
export function proficientArtificerTool(c: CharacterRecord, item: Item) {
  if (!tinkeringTools(item) || classLevel(c, 'artificer') < 1) return false;
  // Both entry into this class and its starting proficiencies grant these two tools.
  if (item.equipment_id === 'smiths-tools' && ownsArmorerFeature(c, ARMORER_TOOLS)) return true;
  if (['thieves-tools', 'tinkers-tools'].includes(item.equipment_id ?? '')) return true;
  const names = new Set([item.equipment_id, item.name_en, item.name_zh].filter((s): s is string => !!s).map(normalized));
  const recorded = [...parseCombatJson<string[]>(c.tool_prof_json, []), ...(c.derived?.snapshot.toolProficiencies ?? [])];
  return recorded.some(name => names.has(normalized(name)));
}
export function artificerFocusOptions(c: CharacterRecord, combat = readCombatState(c.combat_state_json)) {
  if (classLevel(c, 'artificer') < 1) return [];
  const known = knownInfusions(c);
  const options: Array<z.infer<typeof artificerFocusReceiptSchema>> = c.inventory.flatMap((item, index) => {
    const itemKey = inventoryItemKey(item, index);
    if (item.quantity < 1 || !item.equipment_id || formEquipmentMode(combat.classState.druid, itemKey) !== 'retained') return [];
    const infusion = combat.classState.artificer.infusions.items.find(binding => binding.itemKey === itemKey && binding.equipmentId === item.equipment_id && binding.expiresIn !== 0 && known.has(infusionFeatureId(binding.kind)) && item.quantity === 1);
    if (!infusion && !proficientArtificerTool(c, item)) return [];
    return [{itemKey, equipmentId: item.equipment_id, name: inventoryItemLabel(c.inventory, itemKey, true), nameEn: inventoryItemLabel(c.inventory, itemKey, false),
      kind: infusion ? 'infusion' as const : 'tool' as const, infusionId: infusion?.id ?? null, held: true as const}];
  });
  const armor = arcaneArmor(c, combat);
  if (armor) {
    // Its worn armor identity takes precedence over any infusion on the same suit.
    const other = options.filter(option => option.itemKey !== armor.armor.itemKey);
    return [...other, {itemKey: armor.armor.itemKey, equipmentId: armor.armor.equipmentId, name: armor.armor.name, nameEn: armor.armor.nameEn, kind: 'arcane-armor' as const, infusionId: null, armorId: armor.armor.id, held: false, worn: true as const}];
  }
  return options;
}
export function artificerMaterialRequirement(spell: Pick<SpellData, 'material'>) {
  const requirement = spell.material?.trim();
  return requirement && /\b(?:worth|costs?|valued|gp|sp|cp|pp|consum(?:e|es|ed))\b/i.test(requirement)
    ? {requirement, requirementZh: artificerMaterialLabel(requirement), consumed: /\bconsum(?:e|es|ed)\b/i.test(requirement)} : null;
}
export function resolveArtificerFocus(c: CharacterRecord, combat: CombatState, spell: Pick<SpellData, 'material'>, input?: ArtificerFocusChoice) {
  if (!input) throw new CharacterRuntimeError('Artificer spells require proficient tools or your infused item held as a focus');
  const choice = artificerFocusSchema.parse(input), focus = artificerFocusOptions(c, combat).find(o => o.itemKey === choice.itemKey);
  if (!focus) throw new CharacterRuntimeError('Choose available proficient tools or an item bearing your active infusion');
  if (focus.kind === 'arcane-armor' ? choice.held || !choice.worn : !choice.held || choice.worn) throw new CharacterRuntimeError('Confirm worn Arcane Armor or a held tool/infusion focus');
  const requirement = artificerMaterialRequirement(spell);
  if (!requirement) {
    if (choice.materials) throw new CharacterRuntimeError('This spell does not require separately priced or consumed materials');
    return {receipt: focus, consumption: []};
  }
  if (!choice.materials) throw new CharacterRuntimeError('A focus cannot replace priced or consumed materials; select the required items');
  if (new Set(choice.materials.items.map(item => item.itemKey)).size !== choice.materials.items.length) throw new CharacterRuntimeError('Select each material stack only once');
  const items = choice.materials.items.map(selected => {
    const item = c.inventory.find((entry, index) => inventoryItemKey(entry, index) === selected.itemKey);
    if (!item || item.quantity < selected.quantity || formEquipmentMode(combat.classState.druid, selected.itemKey) !== 'retained') throw new CharacterRuntimeError('Material items are missing, insufficient or unavailable');
    return {...selected, name: inventoryItemLabel(c.inventory, selected.itemKey, true), nameEn: inventoryItemLabel(c.inventory, selected.itemKey, false)};
  });
  return {receipt: {...focus, materials: {...requirement, requirementsConfirmed: true as const, items}},
    consumption: requirement.consumed ? items.map(({itemKey, quantity}) => ({itemKey, quantity})) : []};
}
export function withArtificerMaterialComponent<T extends {components?: string | null}>(spell: T): T {
  let components: string[];
  try {const parsed: unknown = JSON.parse(spell.components || '[]'); components = Array.isArray(parsed) ? parsed.map(String) : [String(parsed)];}
  catch {components = (spell.components ?? '').split(/[,\s]+/).filter(Boolean);}
  return {...spell, components: JSON.stringify([...new Set([...components, 'M'])])};
}
