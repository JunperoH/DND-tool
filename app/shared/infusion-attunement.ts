import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import type { InfusionKind } from './infusion-state.js';
import { hasCombatFeature } from './combat-character.js';
import { inventoryItemKey } from './inventory-identity.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { cannotAct } from './conditions.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { attuneInfusionSelectionSchema, endInfusionAttunementSelectionSchema } from './infusion-attunement-state.js';
import type { z } from 'zod';

export const WINDING_BOOTS = 'boots-of-the-winding-path';
export const HELM_AWARENESS = 'helm-of-awareness';
export const requiresInfusionAttunement = (kind: InfusionKind) => (kind === WINDING_BOOTS || kind === HELM_AWARENESS);
export const infusionPhysicalId = (item: CharacterRecord['inventory'][number], kind?: InfusionKind) => item.equipment_id ?? (kind === HELM_AWARENESS ? 'custom-helmet' : 'custom-boots');
export const attunementCapacity = (c: CharacterRecord) => hasCombatFeature(c, 'artificer', 18, 'artificer--magic-item-master--lvl18') ? 6
  : hasCombatFeature(c, 'artificer', 14, 'artificer--magic-item-savant--lvl14') ? 5
  : hasCombatFeature(c, 'artificer', 10, 'artificer--magic-item-adept--lvl10') ? 4 : 3;
export function presentInfusion(c: CharacterRecord, combat: CombatState, infusionId: string) {
  const binding = combat.classState.artificer.infusions.items.find(i => i.id === infusionId);
  if (!binding) return null;
  const item = c.inventory.find(i => inventoryItemKey(i) === binding.itemKey && infusionPhysicalId(i, binding.kind) === binding.equipmentId && i.quantity === 1
    && formEquipmentMode(combat.classState.druid, binding.itemKey) === 'retained');
  return item ? {binding, item} : null;
}
export function trackedAttunementCount(combat: CombatState, endedIds: string[] = []) {
  const state = combat.classState.artificer.infusions;
  return state.attunement.bonds.filter(b => !endedIds.includes(b.infusionId) && state.items.some(i => i.id === b.infusionId)).length;
}
export function checkAttunementCapacity(c: CharacterRecord, combat: CombatState, otherItems: string[], endedIds: string[] = []) {
  if (trackedAttunementCount(combat, endedIds) + otherItems.length >= attunementCapacity(c)) throw new CharacterRuntimeError('No free attunement slot; include your other attuned magic items');
}
function event(combat: CombatState, infusionId: string, name: string, nameEn: string, reason: CombatState['classState']['artificer']['infusions']['attunement']['events'][number]['reason']) {
  const state = combat.classState.artificer.infusions.attunement;
  state.events = [{id: crypto.randomUUID(), infusionId, name, nameEn, reason, at: new Date().toISOString()}, ...state.events].slice(0, 40);
}
export function attuneCreatedInfusion(combat: CombatState, infusionId: string, otherItems: string[], reason: 'infused' | 'short-rest') {
  const state = combat.classState.artificer.infusions, item = state.items.find(i => i.id === infusionId)!;
  state.attunement.otherItems = [...otherItems];
  state.attunement.bonds.push({infusionId, at: new Date().toISOString()});
  event(combat, infusionId, item.name, item.nameEn, reason);
}
export function reconcileInfusionAttunement(c: CharacterRecord, combat: CombatState) {
  const state = combat.classState.artificer.infusions, attunement = state.attunement;
  for (const bond of attunement.bonds) {
    if (c.life_status !== 'dead' && state.items.some(i => i.id === bond.infusionId)) continue;
    const prior = attunement.events.find(e => e.infusionId === bond.infusionId);
    event(combat, bond.infusionId, prior?.name ?? '注法物品', prior?.nameEn ?? 'Infused item', c.life_status === 'dead' ? 'death' : 'infusion-ended');
  }
  attunement.bonds = attunement.bonds.filter(b => c.life_status !== 'dead' && state.items.some(i => i.id === b.infusionId));
  if (c.life_status === 'dead') {attunement.otherItems = []; attunement.rest = null;}
}
export function openInfusionAttunementRest(c: CharacterRecord, combat: CombatState) {
  const state = combat.classState.artificer.infusions;
  state.attunement.rest = {id: crypto.randomUUID(), eligible: state.items.filter(i => requiresInfusionAttunement(i.kind) && presentInfusion(c, combat, i.id)).map(i => i.id)};
}
export function attuneInfusion(c: CharacterRecord, combat: CombatState, input: z.input<typeof attuneInfusionSelectionSchema>) {
  const choice = attuneInfusionSelectionSchema.parse(input), state = combat.classState.artificer.infusions, item = presentInfusion(c, combat, choice.infusionId);
  if (!item || !requiresInfusionAttunement(item.binding.kind) || cannotAct(c, combat)) throw new CharacterRuntimeError('Focus on an available infusion item');
  if (!state.attunement.rest || state.attunement.rest.id !== choice.restId || !state.attunement.rest.eligible.includes(choice.infusionId)) throw new CharacterRuntimeError('Complete a short rest focused on this item');
  if (state.attunement.bonds.some(b => b.infusionId === choice.infusionId)) throw new CharacterRuntimeError('Already attuned to this item');
  checkAttunementCapacity(c, combat, choice.otherAttunedItems);
  attuneCreatedInfusion(combat, choice.infusionId, choice.otherAttunedItems, 'short-rest'); state.attunement.rest = null;
  return item.binding;
}
export function endInfusionAttunement(c: CharacterRecord, combat: CombatState, input: z.input<typeof endInfusionAttunementSelectionSchema>) {
  const choice = endInfusionAttunementSelectionSchema.parse(input), state = combat.classState.artificer.infusions;
  const item = state.items.find(i => i.id === choice.infusionId);
  if (!item || !state.attunement.bonds.some(b => b.infusionId === choice.infusionId)) throw new CharacterRuntimeError('Choose an attuned infusion');
  if (choice.reason === 'released') {
    if (cannotAct(c, combat) || !presentInfusion(c, combat, item.id) || !state.attunement.rest || state.attunement.rest.id !== choice.restId || !state.attunement.rest.eligible.includes(item.id)) throw new CharacterRuntimeError('Voluntary release requires another short rest focused on the item');
    state.attunement.rest = null;
  }
  state.attunement.bonds = state.attunement.bonds.filter(b => b.infusionId !== item.id);
  event(combat, item.id, item.name, item.nameEn, choice.reason);
  return item;
}
