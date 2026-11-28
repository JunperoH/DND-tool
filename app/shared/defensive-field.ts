import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import { activeArmorModel } from './armor-model.js';
import { requireArmorAction } from './arcane-armor.js';
import { classLevel, combatProficiency } from './combat-character.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { inventoryItemKey } from './inventory-identity.js';
import { formEquipmentMode } from './druid-equipment-state.js';
export const DEFENSIVE_FIELD = 'armorer:defensive-field';
export const CLASS_BONUS_SPENT = 'action:class-bonus-spent';
export const defensiveFieldBonusUsed = (combat: CombatState) => !!(combat.classState.usedThisTurn.includes(DEFENSIVE_FIELD) || combat.classState.usedThisTurn.includes(CLASS_BONUS_SPENT) || combat.classState.attacks.bonusUsed || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus || (combat.turnMode === 'tracked' && combat.classState.twoWeapon));
export function defensiveFieldLimit(c: CharacterRecord) { return Math.max(0, combatProficiency(c)); }
/** Update source receipts after HP absorption/replacement. Counts are independent of HP. */
export function syncDefensiveField(combat: CombatState, runtime: CharacterRuntimeState, reason?: 'doffed' | 'armor-ended' | 'long-rest' | 'manual-edit') {
  for (const field of combat.classState.artificer.arcaneArmor.fields) {
    if (field.status !== 'active') continue;
    if (runtime.tempHpSource?.kind === 'defensive-field' && runtime.tempHpSource.id === field.id && runtime.tempHp > 0) field.remaining = runtime.tempHp;
    else {
      field.remaining = 0; field.status = reason ?? (runtime.tempHp > 0 ? 'replaced' : 'depleted'); field.endedAt = new Date().toISOString();
    }
  }
  if (runtime.tempHpSource && runtime.tempHp > 0) combat.tempHpSource = {...runtime.tempHpSource};
  else delete combat.tempHpSource;
}
export function activateDefensiveField(c: CharacterRecord, combat: CombatState, current: CharacterRuntimeState, armorId: string, requestId: string) {
  requireArmorAction(c, combat);
  const armor = activeArmorModel(c, combat);
  if (!armor || armor.id !== armorId || armor.model !== 'guardian') throw new CharacterRuntimeError('Defensive Field requires worn Guardian Arcane Armor');
  if (defensiveFieldBonusUsed(combat)) throw new CharacterRuntimeError('Your bonus action is already spent');
  const state = combat.classState.artificer.arcaneArmor, limit = defensiveFieldLimit(c), level = classLevel(c, 'artificer');
  if (state.fieldUsed >= limit) throw new CharacterRuntimeError('Defensive Field uses are exhausted until a long rest');
  let runtime = applyCharacterRuntimeAction(current, {type: 'gainTempHp', amount: level, replace: true});
  syncDefensiveField(combat, runtime);
  runtime = {...runtime, tempHpSource: {kind: 'defensive-field', id: requestId, armorId}};
  state.fieldUsed++; combat.classState.attacks.bonusUsed = true;
  combat.classState.usedThisTurn.push(DEFENSIVE_FIELD);
  state.fields = [{id: requestId, armorId, level, proficiency: limit, previousHp: current.tempHp, granted: level, remaining: level, at: new Date().toISOString(), turn: combat.classState.turn, status: 'active' as const, endedAt: null}, ...state.fields].slice(0, 40);
  syncDefensiveField(combat, runtime);
  return runtime;
}
/** Doffing a source suit ends only HP still owned by that field. Eligibility loss
 * prevents new uses but does not retroactively replace already granted HP. */
export function reconcileDefensiveField(c: CharacterRecord, combat: CombatState, current: CharacterRuntimeState) {
  const source = current.tempHpSource;
  if (source?.kind === 'spell') { syncDefensiveField(combat, current); return current; }
  let runtime = current;
  if (source && !combat.classState.artificer.arcaneArmor.fields.some(f => f.id === source.id && f.armorId === source.armorId && f.status === 'active')) {
    runtime = {...current}; delete runtime.tempHpSource; syncDefensiveField(combat, runtime); return runtime;
  }
  if (source) {
    const state = combat.classState.artificer.arcaneArmor;
    const armor = state.current?.id === source.armorId ? state.current : null;
    const item = armor && c.inventory.find(i => inventoryItemKey(i) === armor.itemKey && i.equipment_id === armor.equipmentId && i.quantity === 1);
    const reason = !armor || !item || current.lifeStatus === 'dead' ? 'armor-ended' : !item.is_equipped || formEquipmentMode(combat.classState.druid, armor!.itemKey) === 'dropped' ? 'doffed' : undefined;
    if (reason) {
      runtime = applyCharacterRuntimeAction(current, {type: 'clearTempHp'});
      syncDefensiveField(combat, runtime, reason);
    }
  }
  syncDefensiveField(combat, runtime);
  return runtime;
}
