import type { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { infusionDawnSelectionSchema } from './infusion-state.js';
import { knownInfusions, infusionFeatureId, infusionItemEligible } from './artificer-infusions.js';
import { cannotAct } from './conditions.js';
import { inventoryItemKey } from './inventory-identity.js';
import { formEquipmentMode } from './druid-equipment-state.js';
import { CharacterRuntimeError } from './character-runtime.js';

type Check = CombatState['classState']['concentrationChecks'][number];
export function wornMindSharpeners(c: CharacterRecord, combat: CombatState) {
  if (!knownInfusions(c).has(infusionFeatureId('mind-sharpener'))) return [];
  return combat.classState.artificer.infusions.items.filter(binding => binding.kind === 'mind-sharpener' && (!binding.component || binding.component === 'chest') && binding.expiresIn !== 0 && c.inventory.some(item =>
    inventoryItemKey(item) === binding.itemKey && item.equipment_id === binding.equipmentId && item.quantity === 1 && item.is_equipped && infusionItemEligible(item, 'mind-sharpener')
    && formEquipmentMode(combat.classState.druid, binding.itemKey) === 'retained'));
}
export function mindSharpenerIssue(c: CharacterRecord, combat: CombatState, check: Check, infusionId: string) {
  if (!check.spell) return 'spell';
  if (check.status !== 'decision' || !check.result || check.result.total >= check.dc) return 'failed-save';
  if ((c.current_hp ?? 0) <= 0 || cannotAct(c, combat)) return 'incapacitated';
  if (combat.classState.reactionUsed) return 'reaction';
  if (!check.result.mindSharpenerEligibleIds?.includes(infusionId)) return 'timing';
  const item = wornMindSharpeners(c, combat).find(item => item.id === infusionId);
  if (!item) return 'equipment';
  return (item.charges ?? 0) < 1 ? 'charges' : '';
}
export function spendMindSharpener(c: CharacterRecord, combat: CombatState, check: Check, infusionId: string) {
  const issue = mindSharpenerIssue(c, combat, check, infusionId);
  if (issue) throw new CharacterRuntimeError(`Mind Sharpener unavailable: ${issue}`);
  const item = wornMindSharpeners(c, combat).find(item => item.id === infusionId)!;
  item.charges = (item.charges ?? 0) - 1;
  combat.classState.reactionUsed = true;
  return {infusionId: item.id, itemKey: item.itemKey, name: item.name, nameEn: item.nameEn, chargesRemaining: item.charges};
}
export function restoreInfusionDawn(combat: CombatState, input: z.input<typeof infusionDawnSelectionSchema>, id: string, die: (sides: number) => number) {
  const selection = infusionDawnSelectionSchema.parse(input), state = combat.classState.artificer.infusions;
  if (state.dawn !== selection.expectedDawn) throw new CharacterRuntimeError('This infusion dawn was already recorded; review the current day');
  const items = state.items.filter(item => item.kind === 'mind-sharpener' && item.expiresIn !== 0);
  if (!items.length) throw new CharacterRuntimeError('No Mind Sharpener exists to recover charges');
  const spent = items.filter(item => (item.charges ?? 0) < 4);
  if (selection.rolls && (selection.rolls.length !== spent.length || new Set(selection.rolls.map(row => row.infusionId)).size !== spent.length || spent.some(item => !selection.rolls!.some(row => row.infusionId === item.id)))) throw new CharacterRuntimeError('Supply one d4 per item with expended charges');
  const values = spent.map(item => ({item, roll: selection.rolls?.find(row => row.infusionId === item.id)?.roll ?? die(4)}));
  if (values.some(row => !Number.isInteger(row.roll) || row.roll < 1 || row.roll > 4)) throw new CharacterRuntimeError('Invalid d4 recovery roll');
  const rows: RollRecord['rows'] = values.map(({item, roll}) => {
    const regained = Math.min(4 - (item.charges ?? 0), roll); item.charges = (item.charges ?? 0) + regained;
    return {name: `思维砥石 · ${item.name}（恢复 ${regained}，现有 ${item.charges}/4）`, nameEn: `Mind Sharpener · ${item.nameEn} (regained ${regained}, now ${item.charges}/4)`, dice: [roll], bonus: 0, total: roll, damageType: ''};
  });
  state.dawn++;
  if (rows.length) combat.history = [{id, name: '注法黎明恢复', nameEn: 'Infusion dawn recovery', at: new Date().toISOString(), kind: 'damage', purpose: 'check', mode: 'normal', critical: false, manual: selection.rolls !== undefined, formula: `${rows.length}d4`, total: rows.reduce((sum, row) => sum + row.total, 0), rows} satisfies RollRecord, ...combat.history].slice(0, 20);
  return {summary: `已确认下一次黎明；${rows.map(row => row.name).join('；') || '物品充能已满'}`, summaryEn: `Next dawn confirmed; ${rows.map(row => row.nameEn).join('; ') || 'items already fully charged'}`};
}
