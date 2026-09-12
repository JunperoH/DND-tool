import { surgeBlocksVerbal } from './wild-surge-state.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { hasCombatFeature, isRaging } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { armorSpellIssue } from './armor-rules.js';
import { wildShapeSpellIssue } from './druid-spells.js';
import { isArtificerPrepared, type ArtificerSpellRules } from './artificer-preparation.js';
import { resolveArtificerFocus, withArtificerMaterialComponent } from './artificer-focus.js';
import { artificerFocusReceiptSchema, type ArtificerFocusChoice } from './artificer-focus-state.js';
import { artificerRitualRecordSchema, type ArtificerRitual } from './artificer-ritual-state.js';
import { activeRitual } from './ritual-progress.js';
import { ritualCastingSeconds } from './wizard-rituals.js';
import { inventoryItemKey } from './inventory-identity.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { recordSpellTiming } from './spell-timing.js';
import { setConcentration } from './concentration.js';
const fingerprint = (item: CharacterRecord['inventory'][number]) => JSON.stringify([item.equipment_id ?? null, item.custom_name ?? null, item.notes ?? null, item.custom_weight ?? null]);
export const activeArtificerRitual = (combat: CombatState) => combat.classState.artificer.rituals.find(ritual => ritual.status === 'casting');
export function artificerRitualSpell(c: CharacterRecord, combat: CombatState, id: string, rules?: ArtificerSpellRules) {
  const spell = rules ? rules.spell(id) : c.spells.find(spell => spell.spell_id === id);
  return hasCombatFeature(c, 'artificer', 1, 'artificer--spellcasting--lvl1') && isArtificerPrepared(c, id, combat, rules)
    && spell?.ritual === 1 && ritualCastingSeconds(spell.casting_time ?? '') ? spell : null;
}
export function artificerRitualIssue(c: CharacterRecord, combat: CombatState, id: string, rules?: ArtificerSpellRules) {
  const spell = artificerRitualSpell(c, combat, id, rules);
  if (!spell) return 'Prepare an eligible artificer ritual with the actual Spellcasting feature';
 if(surgeBlocksVerbal(combat,spell))return '无法说话，不能施放需要言语成分的仪式 / Cannot speak: this ritual requires verbal components';
  if (!combat.classState.ownTurn) return 'Use your own turn to begin or complete ritual casting';
  return cannotAct(c, combat) || isRaging(c, combat) || armorSpellIssue(c) || wildShapeSpellIssue(c, withArtificerMaterialComponent(spell), 'artificer') ? 'This character cannot cast an artificer ritual now' : null;
}
function requireMaterials(c: CharacterRecord, combat: CombatState, ritual: ArtificerRitual) {
  if (ritual.consumedBy) return;
  for (const selected of ritual.focus.materials?.items ?? []) {
    const item = c.inventory.find((entry, index) => inventoryItemKey(entry, index) === selected.itemKey);
    if (!item || item.quantity < selected.quantity || formEquipmentMode(combat.classState.druid, selected.itemKey) !== 'retained'
      || ritual.materialFingerprints.find(binding => binding.itemKey === selected.itemKey)?.fingerprint !== fingerprint(item))
      throw new CharacterRuntimeError('The bound ritual material stack changed or is no longer available');
  }
}
export function requireArtificerRitualFocus(c: CharacterRecord, combat: CombatState, ritual: ArtificerRitual) {
  const focus = resolveArtificerFocus(c, combat, {material: null}, {itemKey: ritual.focus.itemKey, held: ritual.focus.kind !== 'arcane-armor', ...(ritual.focus.kind === 'arcane-armor' ? {worn: true as const} : {})}).receipt;
  if (focus.equipmentId !== ritual.focus.equipmentId || focus.infusionId !== ritual.focus.infusionId || focus.kind !== ritual.focus.kind || focus.armorId !== ritual.focus.armorId)
    throw new CharacterRuntimeError('The ritual requires its original focus and infusion identity');
  requireMaterials(c, combat, ritual);
  return ritual.focus;
}
export function requireArtificerRitual(c: CharacterRecord, combat: CombatState, id: string, rules?: ArtificerSpellRules) {
  const ritual = activeArtificerRitual(combat);
  if (!ritual || ritual.id !== id || combat.concentrationCastId !== ritual.id) throw new CharacterRuntimeError('This ritual is no longer active; a retry starts over');
  const issue = artificerRitualIssue(c, combat, ritual.spellId, rules);
  if (issue) throw new CharacterRuntimeError(issue);
  requireArtificerRitualFocus(c, combat, ritual);
  return ritual;
}
export function startArtificerRitual(c: CharacterRecord, combat: CombatState, id: string, requestId: string, choice: ArtificerFocusChoice, rules: ArtificerSpellRules) {
  const issue = artificerRitualIssue(c, combat, id, rules);
  if (issue) throw new CharacterRuntimeError(issue);
  if (activeRitual(combat)) throw new CharacterRuntimeError('Complete or cancel the current ritual first');
  const spell = artificerRitualSpell(c, combat, id, rules)!;
  const focus = artificerFocusReceiptSchema.parse(resolveArtificerFocus(c, combat, {material: spell.material ?? null}, choice).receipt);
  const record = artificerRitualRecordSchema.parse({id: requestId, spellId: id, name: spell.name_zh || spell.name_en || id, nameEn: spell.name_en || id,
    level: spell.level, startedAt: new Date().toISOString(), seconds: ritualCastingSeconds(spell.casting_time ?? '')!, elapsed: 0, status: 'casting', focus,
    materialFingerprints: (focus.materials?.items ?? []).map(material => ({itemKey: material.itemKey, fingerprint: fingerprint(c.inventory.find((entry, index) => inventoryItemKey(entry, index) === material.itemKey)!)}))});
  recordSpellTiming(combat, spell.level!, spell.casting_time ?? '');
  setConcentration(combat, id, requestId);
  combat.classState.artificer.rituals = [record, ...combat.classState.artificer.rituals].slice(0, 20);
  return record;
}
export function consumeArtificerRitualMaterials(c: CharacterRecord, combat: CombatState, ritual: ArtificerRitual, requestId: string) {
  if (!ritual.focus.materials?.consumed || ritual.consumedBy) return [];
  requireMaterials(c, combat, ritual);
  ritual.consumedBy = requestId; ritual.consumedAt = new Date().toISOString();
  return ritual.focus.materials.items.map(item => ({itemKey: item.itemKey, quantity: item.quantity}));
}
/** Inventory/source edits end the original attempt; restoring them does not resurrect it. */
export function reconcileArtificerRitual(c: CharacterRecord, combat: CombatState, rules?: ArtificerSpellRules) {
  const ritual = activeArtificerRitual(combat);
  if (!ritual) return;
  let reason = '';
  if (cannotAct(c, combat) || isRaging(c, combat)) reason = 'unable-to-concentrate';
  else if (!artificerRitualSpell(c, combat, ritual.spellId, rules)) reason = 'source-removed';
  else if (surgeBlocksVerbal(combat, artificerRitualSpell(c, combat, ritual.spellId, rules)!)) reason = 'verbal-components-unavailable';
  else if (armorSpellIssue(c) || wildShapeSpellIssue(c, withArtificerMaterialComponent(artificerRitualSpell(c, combat, ritual.spellId, rules)!), 'artificer')) reason = 'casting-conditions-lost';
  else {try {requireArtificerRitualFocus(c, combat, ritual);} catch {reason = 'focus-or-materials-unavailable';}}
  if (reason) {ritual.status = 'interrupted'; ritual.reason = reason; if (combat.concentrationCastId === ritual.id) setConcentration(combat, '');}
}
/** Only a completed, paid ritual from this request can supply a trusted focus receipt. */
export function artificerRitualCastFocus(c: CharacterRecord, combat: CombatState, ritualId: string, spellId: string, requestId: string) {
  const ritual = combat.classState.artificer.rituals.find(record => record.id === ritualId && record.spellId === spellId && record.castId === requestId && record.status === 'completed');
  if (!ritual || (ritual.focus.materials?.consumed && !ritual.consumedBy)) throw new CharacterRuntimeError('The artificer ritual is incomplete or its materials are unpaid');
  return {receipt: requireArtificerRitualFocus(c, combat, ritual), consumption: []};
}
