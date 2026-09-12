import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { combatAbilityModifier, hasCombatFeature } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { inventoryItemKey, inventoryItemLabel } from './inventory-identity.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { MAGICAL_TINKERING, type TinkeringProperty, type TinkeringSelection } from './tinkering-state.js';
import type { InfusionSplit } from './infusion-state.js';

export const ownsTinkering = (c: CharacterRecord) => hasCombatFeature(c, 'artificer', 1, MAGICAL_TINKERING);
export const tinkeringCapacity = (c: CharacterRecord) => Math.max(1, combatAbilityModifier(c, 'int'));
export const tinkeringTools = (item: CharacterRecord['inventory'][number]) => item.quantity > 0 &&
  (item.equipment_id === 'thieves-tools' || (item.category === 'tools' && item.subcategory === "Artisan's Tools"));
export const tinkeringObjectAccessible = (combat: CombatState, key: string | null) => !key || ['retained', 'dropped'].includes(formEquipmentMode(combat.classState.druid, key));
export function tinkeringReplacementIds(c: CharacterRecord, combat: CombatState) {
  // Existing indefinite properties survive ability-score edits. A new use restores the current capacity, oldest first.
  return combat.classState.artificer.tinkering.objects.slice(0, Math.max(0, combat.classState.artificer.tinkering.objects.length - tinkeringCapacity(c) + 1)).map(o => o.id);
}
export function tinkeringDescription(p: TinkeringProperty, zh: boolean) {
  if (p.kind === 'light') return zh ? '明亮光照 5 尺，额外微光 5 尺' : 'Bright light 5 ft; dim light 5 ft beyond';
  if (p.kind === 'message') return zh ? `触碰播放：${p.content}（${p.seconds} 秒；可听距离 10 尺）` : `Tapped message: ${p.content} (${p.seconds} s; audible within 10 ft)`;
  if (p.kind === 'visual') return zh ? `静态图像：${p.content}（文字 ${p.textWords} 词，已确认）` : `Static visual: ${p.content} (${p.textWords} text words, confirmed)`;
  return `${p.phenomenon === 'odor' ? zh ? '气味' : 'Odor' : zh ? '非语言声音' : 'Nonverbal sound'}：${p.content} (${zh ? '可感知距离 10 尺' : 'perceptible within 10 ft'})`;
}
export function resolveTinkering(c: CharacterRecord, combat: CombatState, selection: TinkeringSelection, id: string) {
  const state = combat.classState.artificer.tinkering;
  const itemByKey = (key: string) => c.inventory.find((item, index) => inventoryItemKey(item, index) === key);
  if (selection.ability === 'tap-tinkering') {
    const object = state.objects.find(o => o.id === selection.objectId);
    if (!object || object.property.kind !== 'message') throw new CharacterRuntimeError('Choose an active recorded-message object');
    if (!tinkeringObjectAccessible(combat, object.itemKey)) throw new CharacterRuntimeError('A merged or unconfirmed object cannot be tapped');
    return {summary: `${selection.actor} 轻触 ${object.name}；${tinkeringDescription(object.property, true)}`,
      summaryEn: `${selection.actor} tapped ${object.nameEn}; ${tinkeringDescription(object.property, false)}`};
  }
  if (!ownsTinkering(c) || cannotAct(c, combat) || (c.current_hp ?? c.max_hp ?? 0) <= 0 || c.life_status === 'dead') throw new CharacterRuntimeError('Magical Tinkering requires a conscious artificer with the feature');
  if (selection.ability === 'end-tinkering') {
    const object = state.objects.find(o => o.id === selection.objectId);
    if (!object) throw new CharacterRuntimeError('This magical property has already ended');
    if (!tinkeringObjectAccessible(combat, object.itemKey)) throw new CharacterRuntimeError('A merged or unconfirmed object cannot be touched');
    state.objects = state.objects.filter(o => o.id !== object.id);
    return {summary: `动作：触摸并结束 ${object.name}；${tinkeringDescription(object.property, true)}；占用 ${state.objects.length}/${tinkeringCapacity(c)}`,
      summaryEn: `Action: touched and ended ${object.nameEn}; ${tinkeringDescription(object.property, false)}; ${state.objects.length}/${tinkeringCapacity(c)} objects`};
  }
  if (selection.tools.kind === 'inventory') {
    const tool = itemByKey(selection.tools.itemKey);
    if (!tool || !tinkeringTools(tool) || formEquipmentMode(combat.classState.druid, selection.tools.itemKey) !== 'retained') throw new CharacterRuntimeError('Hold thieves tools or artisan tools');
  }
  let itemKey: string | null = null, name: string, nameEn: string, split: InfusionSplit | undefined;
  if (selection.target.kind === 'inventory') {
    itemKey = selection.target.itemKey;
    const item = itemByKey(itemKey);
    if (!item || item.quantity < 1 || !tinkeringObjectAccessible(combat, itemKey)) throw new CharacterRuntimeError('Choose an accessible physical object');
    if (state.objects.some(o => o.itemKey === itemKey) || combat.classState.artificer.infusions.items.some(o => o.itemKey === itemKey)) throw new CharacterRuntimeError('This object already bears magic; end the property first');
    name = inventoryItemLabel(c.inventory, itemKey, true).slice(0, 100); nameEn = inventoryItemLabel(c.inventory, itemKey, false).slice(0, 100);
    if (item.quantity > 1) { split = {itemKey, instanceId: id}; itemKey = id; }
  } else {
    name = nameEn = selection.target.name;
    if (state.objects.some(o => o.itemKey === null && o.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new CharacterRuntimeError('Use a distinct name for each external physical object');
  }
  const endedIds = tinkeringReplacementIds(c, combat);
  if (JSON.stringify([...selection.endedIds].sort()) !== JSON.stringify([...endedIds].sort())) throw new CharacterRuntimeError('Review the oldest properties that will end');
  const ended = state.objects.filter(o => endedIds.includes(o.id));
  state.objects = state.objects.filter(o => !endedIds.includes(o.id));
  state.objects.push({id, itemKey, name, nameEn, property: selection.property});
  return {split, summary: `动作：${name} → ${tinkeringDescription(selection.property, true)}；占用 ${state.objects.length}/${tinkeringCapacity(c)}${ended.length ? `；结束 ${ended.map(o => o.name).join('、')}` : ''}`,
    summaryEn: `Action: ${nameEn} → ${tinkeringDescription(selection.property, false)}; ${state.objects.length}/${tinkeringCapacity(c)} objects${ended.length ? `; ended ${ended.map(o => o.nameEn).join(', ')}` : ''}`};
}
