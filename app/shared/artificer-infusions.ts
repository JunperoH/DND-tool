import { requiresInfusionAttunement, WINDING_BOOTS, HELM_AWARENESS, infusionPhysicalId, checkAttunementCapacity, attuneCreatedInfusion, reconcileInfusionAttunement } from './infusion-attunement.js';
import { armorComponentEligible, armorComponentNames, armorInfusionItem, modifiableArmor, ownsArmorModifications, type ArmorComponent } from './armor-infusions.js';
import { activeArmorModel } from './armor-model.js';
import type { CharacterRecord } from './character-document.js';
import { readCombatState, type CombatState } from './combat.js';
import { classLevel, hasCombatFeature, combatAbilityModifier, parseCombatJson } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { equipmentEnhancement, readItemDetails } from './magic-equipment.js';
import { inventoryItemKey, inventoryItemLabel } from './inventory-identity.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { INFUSE_ITEM, infuseItemSelectionSchema, type InfusionKind, type InfusedWeapon, type InfusionSplit } from './infusion-state.js';
import type { z } from 'zod';

export const infusionNames: Record<InfusionKind, [string, string]> = {
  'helm-of-awareness': ['警觉头盔', 'Helm of Awareness'],
  'boots-of-the-winding-path': ['折返之靴', 'Boots of the Winding Path'],
  'enhanced-defense': ['增强防御', 'Enhanced Defense'], 'enhanced-weapon': ['增强武器', 'Enhanced Weapon'], 'returning-weapon': ['回力武器', 'Returning Weapon'], 'mind-sharpener': ['思维砥石', 'Mind Sharpener'],
};
export const infusionFeatureId = (kind: string) => `tcoe2020--artificer-infusion-${kind}`;
export const ownsInfusions = (c: CharacterRecord) => hasCombatFeature(c, 'artificer', 2, INFUSE_ITEM);
export const infusionBaseCapacity = (c: CharacterRecord) => {const n = classLevel(c, 'artificer'); return n < 2 ? 0 : n < 6 ? 2 : n < 10 ? 3 : n < 14 ? 4 : n < 18 ? 5 : 6;};
export const infusionCapacity = (c: CharacterRecord) => infusionBaseCapacity(c) + (ownsInfusions(c) && ownsArmorModifications(c) ? 2 : 0);
export const infusionSameObject = (binding: {itemKey: string; component?: ArmorComponent}, itemKey: string, component?: ArmorComponent) => binding.itemKey === itemKey && (binding.component ?? 'chest') === (component ?? 'chest');
export const infusionMinimumLevel = (kind: InfusionKind) => kind === HELM_AWARENESS ? 10 : kind === WINDING_BOOTS ? 6 : 2;
export function infusionTargets(c: CharacterRecord, combat: CombatState, kind: InfusionKind) {
  if (classLevel(c, 'artificer') < infusionMinimumLevel(kind)) return [];
  const armor = modifiableArmor(c, combat);
  return c.inventory.flatMap(item => {
    const itemKey = inventoryItemKey(item), components: Array<ArmorComponent | undefined> = armor?.armor.itemKey === itemKey ? ['chest', 'boots', 'helmet', 'weapon'] : [undefined];
    return components.flatMap(component => {
      if (component ? !armorComponentEligible(kind, component) || (component === 'weapon' && !armor?.armor.model) : !infusionItemEligible(item, kind)) return [];
      if (combat.classState.artificer.infusions.items.some(binding => armor?.armor.itemKey === itemKey ? infusionSameObject(binding, itemKey, component) : binding.itemKey === itemKey)) return [];
      return [{item, itemKey, component, key: component ? `${itemKey}#${component}` : itemKey,
        name: inventoryItemLabel(c.inventory, itemKey, true) + (component ? ` · ${armorComponentNames[component][0]}` : ''),
        nameEn: inventoryItemLabel(c.inventory, itemKey, false) + (component ? ` · ${armorComponentNames[component][1]}` : '')}];
    });
  });
}
export function knownInfusions(c: CharacterRecord) {
  if (!ownsInfusions(c)) return new Set<string>();
  return new Set([
    ...c.features.flatMap(f => !f.is_custom && f.feature_id?.startsWith('tcoe2020--artificer-infusion-') ? [f.feature_id] : []),
    ...c.ruleChoices.flatMap(r => r.owner_id === INFUSE_ITEM && r.option_type === 'class_feature' && r.class_id === 'artificer' && (r.level ?? 2) <= classLevel(c, 'artificer') ? [r.option_id] : []),
  ]);
}
export function reconcileInfusions(c: CharacterRecord, combat: CombatState) {
  const state = combat.classState.artificer.infusions, known = knownInfusions(c);
  const ended = state.items.filter(item => !known.has(infusionFeatureId(item.kind)));
  state.items = state.items.filter(item => known.has(infusionFeatureId(item.kind)));
  if (!ownsInfusions(c)) state.restId = null;
  if (c.life_status === 'dead' && !state.deathObserved) {
    const seconds = Math.max(1, combatAbilityModifier(c, 'int')) * 86400;
    for (const item of state.items) item.expiresIn = Math.min(item.expiresIn ?? seconds, seconds);
  }
  state.deathObserved = c.life_status === 'dead';
  state.items = state.items.filter(item => item.expiresIn !== 0);
  const deadlines = state.items.flatMap(item => item.expiresIn === null ? [] : [item.expiresIn]);
  state.deathSeconds = deadlines.length ? Math.min(...deadlines) : null;
  reconcileInfusionAttunement(c, combat);
  if (ended.length) combat.classState.events = [{id: crypto.randomUUID(), name: '注法知识变更', nameEn: 'Infusion knowledge changed', at: new Date().toISOString(),
    summary: `失去注法知识，结束 ${ended.map(item => item.name).join('、')}`.slice(0, 500), summaryEn: `Infusion knowledge lost; ended ${ended.map(item => item.nameEn).join(', ')}`.slice(0, 500)}, ...combat.classState.events].slice(0, 20);
}
export function advanceInfusionTime(combat: CombatState, seconds: number) {
  const state = combat.classState.artificer.infusions;
  if (state.deathSeconds === null || state.deathSeconds === 0 || seconds <= 0) return;
  for (const item of state.items) if (item.expiresIn !== null) item.expiresIn = Math.max(0, item.expiresIn - seconds);
  const expired = state.items.filter(item => item.expiresIn === 0);
  state.items = state.items.filter(item => item.expiresIn !== 0);
  const deadlines = state.items.flatMap(item => item.expiresIn === null ? [] : [item.expiresIn]);
  state.deathSeconds = deadlines.length ? Math.min(...deadlines) : null;
  if (expired.length) {
    state.restId = null;
    combat.classState.events = [{id: crypto.randomUUID(), name: '注法消退', nameEn: 'Infusions expired', at: new Date().toISOString(), summary: '创造者死亡后的持续时间已结束，注法消退。', summaryEn: 'Infusions expired after the creator’s death duration elapsed.'}, ...combat.classState.events].slice(0, 20);
  }
}
export function infusionItemEligible(item: CharacterRecord['inventory'][number], kind: InfusionKind) {
  if (equipmentEnhancement(item.equipment_id) || readItemDetails(item.item_details_json).magical) return false;
  if (kind === WINDING_BOOTS || kind === HELM_AWARENESS) return item.quantity > 0 && !item.equipment_id && !!item.custom_name;
  if (!item.equipment_id || item.quantity < 1) return false;
  if (kind === 'mind-sharpener') return item.equipment_id === 'robes' || (item.category === 'armor' && item.equipment_id !== 'shield' && item.subcategory?.toLowerCase() !== 'shield');
  if (kind === 'enhanced-defense') return item.category === 'armor';
  return item.category === 'weapon' && /simple|martial/i.test(item.subcategory ?? '') && (kind !== 'returning-weapon' || parseCombatJson<string[]>(item.properties_json, []).includes('thrown'));
}
export function infusionReplacementIds(c: CharacterRecord, combat: CombatState, kind: InfusionKind, target?: {itemKey: string; component?: ArmorComponent}) {
  const items = [...combat.classState.artificer.infusions.items], ended = items.filter(item => item.kind === kind).map(item => item.id);
  const remaining = items.filter(item => !ended.includes(item.id));
  const ordinary = (item: {itemKey: string; equipmentId?: string}) => !armorInfusionItem(c, combat, item);
  const incomingOrdinary = !target || ordinary(target);
  while (remaining.length + 1 > infusionCapacity(c) || remaining.filter(ordinary).length + Number(incomingOrdinary) > infusionBaseCapacity(c)) {
    const ordinaryOverflow = remaining.filter(ordinary).length + Number(incomingOrdinary) > infusionBaseCapacity(c);
    const index = ordinaryOverflow ? remaining.findIndex(ordinary) : 0;
    if (index < 0 || !remaining.length) break;
    ended.push(remaining.splice(index, 1)[0].id);
  }
  return ended;
}
export function planInfusion(c: CharacterRecord, combat: CombatState, input: z.input<typeof infuseItemSelectionSchema>) {
  const choice = infuseItemSelectionSchema.parse(input), state = combat.classState.artificer.infusions;
  if (!ownsInfusions(c) || !knownInfusions(c).has(infusionFeatureId(choice.kind))) throw new CharacterRuntimeError('Learn this artificer infusion before using it');
  if (!state.restId || state.restId !== choice.restId || cannotAct(c, combat) || combat.classState.druid.shape) throw new CharacterRuntimeError('Infuse items immediately after completing a long rest in your original form');
  const item = c.inventory.find((item, index) => inventoryItemKey(item, index) === choice.itemKey);
  if (classLevel(c, 'artificer') < infusionMinimumLevel(choice.kind)) throw new CharacterRuntimeError('Meet the artificer level prerequisite for this infusion');
  if (choice.kind === HELM_AWARENESS && !choice.helmetConfirmed) throw new CharacterRuntimeError('Confirm that the selected object is a helmet');
  if (choice.kind === WINDING_BOOTS && !choice.bootsConfirmed) throw new CharacterRuntimeError('Confirm that the selected object is a pair of boots');
  if (choice.attuneNow && !requiresInfusionAttunement(choice.kind)) throw new CharacterRuntimeError('This infusion does not require attunement');
  const armor = modifiableArmor(c, combat);
  if (!item || (choice.component ? !armor || armor.armor.itemKey !== choice.itemKey || !armorComponentEligible(choice.kind, choice.component) || (choice.component === 'weapon' && !armor.armor.model) : !infusionItemEligible(item, choice.kind))) throw new CharacterRuntimeError('Choose a compatible nonmagical inventory item or qualified armor component');
  if (state.items.some(binding => armor?.armor.itemKey === choice.itemKey ? infusionSameObject(binding, choice.itemKey, choice.component) : binding.itemKey === choice.itemKey)) throw new CharacterRuntimeError('This object already bears an infusion');
  if (combat.classState.artificer.tinkering.objects.some(object => object.itemKey === choice.itemKey)) throw new CharacterRuntimeError('End Magical Tinkering before infusing this magical object');
  const endedIds = infusionReplacementIds(c, combat, choice.kind, choice);
  if (JSON.stringify([...choice.endedIds].sort()) !== JSON.stringify([...endedIds].sort())) throw new CharacterRuntimeError('Review which existing infusions will end');
  if (choice.attuneNow) checkAttunementCapacity(c, combat, choice.otherAttunedItems ?? state.attunement.otherItems, endedIds);
  return {choice, item, endedIds};
}
export function resolveInfusion(c: CharacterRecord, combat: CombatState, input: z.input<typeof infuseItemSelectionSchema>, id: string) {
  const {choice, item, endedIds} = planInfusion(c, combat, input), state = combat.classState.artificer.infusions;
  const suffix = choice.component ? armorComponentNames[choice.component] : null;
  const name = (inventoryItemLabel(c.inventory, choice.itemKey, true) + (suffix ? ` · ${suffix[0]}` : '')).slice(0, 180), nameEn = (inventoryItemLabel(c.inventory, choice.itemKey, false) + (suffix ? ` · ${suffix[1]}` : '')).slice(0, 180);
  const split: InfusionSplit | undefined = item.quantity > 1 ? {itemKey: choice.itemKey, instanceId: id} : undefined;
  const ended = state.items.filter(item => endedIds.includes(item.id));
  state.items = state.items.filter(item => !endedIds.includes(item.id));
  state.items.push({id, kind: choice.kind, itemKey: split?.instanceId ?? choice.itemKey, equipmentId: infusionPhysicalId(item, choice.kind), name, nameEn, ...(choice.component ? {component: choice.component} : {}), expiresIn: null, ...(choice.kind === 'mind-sharpener' ? {charges: 4} : {})});
  reconcileInfusionAttunement(c, combat);
  if (choice.attuneNow) attuneCreatedInfusion(combat, id, choice.otherAttunedItems ?? state.attunement.otherItems, 'infused');
  const bonus = choice.kind === 'returning-weapon' ? 1 : classLevel(c, 'artificer') >= 10 ? 2 : 1;
  return {split, summary: `${infusionNames[choice.kind][0]} → ${name}（${choice.kind === HELM_AWARENESS ? (choice.attuneNow ? '已调谐：先攻优势／防突袭' : '未调谐') : choice.kind === WINDING_BOOTS ? (choice.attuneNow ? '已调谐，附赠动作最多15尺' : '未调谐') : choice.kind === 'mind-sharpener' ? '4 充能' : `+${bonus}`}）；占用 ${state.items.length}/${infusionCapacity(c)}${ended.length ? `；结束 ${ended.map(i => i.name).join('、')}` : ''}`,
    summaryEn: `${infusionNames[choice.kind][1]} → ${nameEn} (${choice.kind === HELM_AWARENESS ? (choice.attuneNow ? 'attuned: initiative advantage / surprise protection' : 'not attuned') : choice.kind === WINDING_BOOTS ? (choice.attuneNow ? 'attuned, bonus action up to 15 ft' : 'not attuned') : choice.kind === 'mind-sharpener' ? '4 charges' : `+${bonus}`}); ${state.items.length}/${infusionCapacity(c)} infused${ended.length ? `; ended ${ended.map(i => i.nameEn).join(', ')}` : ''}`};
}
export function infusionArmorBonus(c: CharacterRecord, combat = readCombatState(c.combat_state_json)) {
  return combat.classState.artificer.infusions.items.filter(i => i.kind === 'enhanced-defense' && (!i.component || i.component === 'chest')).reduce((sum, binding) => {
    const item = c.inventory.find((item, index) => inventoryItemKey(item, index) === binding.itemKey);
    return sum + (item && item.is_equipped && item.quantity === 1 && item.equipment_id === binding.equipmentId && formEquipmentMode(combat.classState.druid, binding.itemKey) === 'retained' ? classLevel(c, 'artificer') >= 10 ? 2 : 1 : 0);
  }, 0);
}
export function armorWeaponInfusion(c: CharacterRecord, combat: CombatState, captured?: InfusedWeapon): InfusedWeapon | undefined {
  if (captured) return structuredClone(captured);
  const armor = activeArmorModel(c, combat);
  if (!armor) return undefined;
  const binding = combat.classState.artificer.infusions.items.find(i => i.itemKey === armor.itemKey && i.equipmentId === armor.equipmentId && i.component === 'weapon' && i.kind === 'enhanced-weapon');
  return {itemKey: armor.itemKey, infusionId: binding?.id ?? null, bonus: binding ? classLevel(c, 'artificer') >= 10 ? 2 : 1 : 0, returning: false};
}
export function weaponInfusion(c: CharacterRecord, combat: CombatState, weaponId: string, itemKey?: string, captured?: InfusedWeapon): InfusedWeapon | undefined {
  if (captured) {
    if (itemKey && itemKey !== captured.itemKey) throw new CharacterRuntimeError('Resolve damage with the original physical weapon');
    return structuredClone(captured);
  }
  const candidates = c.inventory.filter(item => item.equipment_id === weaponId && item.quantity > 0 && formEquipmentMode(combat.classState.druid, inventoryItemKey(item)) === 'retained');
  if (!candidates.length) return undefined;
  let item = itemKey ? candidates.find(item => inventoryItemKey(item) === itemKey) : candidates.length === 1 ? candidates[0] : undefined;
  const bindings = combat.classState.artificer.infusions.items;
  if (!item && !itemKey && !candidates.some(candidate => bindings.some(binding => binding.itemKey === inventoryItemKey(candidate)))) item = candidates[0];
  if (!item) throw new CharacterRuntimeError('Choose the specific weapon from your inventory');
  const binding = bindings.find(binding => binding.itemKey === inventoryItemKey(item) && binding.equipmentId === weaponId && ['enhanced-weapon', 'returning-weapon'].includes(binding.kind));
  return {itemKey: inventoryItemKey(item), infusionId: binding?.id ?? null, bonus: binding ? binding.kind === 'returning-weapon' ? 1 : classLevel(c, 'artificer') >= 10 ? 2 : 1 : 0, returning: binding?.kind === 'returning-weapon'};
}
