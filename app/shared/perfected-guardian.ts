import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { classLevel, combatAbilityModifier, combatProficiency } from './combat-character.js';
import { ownsArmorerFeature } from './arcane-armor.js';
import { activeArmorModel } from './armor-model.js';
import { cannotAct } from './conditions.js';
import { isSurprised } from './initiative.js';
import { PERFECTED_ARMOR, guardianRecordSchema, guardianStateSchema, guardianSelectionSchemas } from './perfected-guardian-state.js';
import type { z } from 'zod';

export const ownsPerfectedArmor = (c: CharacterRecord) => classLevel(c,'artificer') >= 15 && ownsArmorerFeature(c, PERFECTED_ARMOR);
export const guardianLimit = (c: CharacterRecord) => combatProficiency(c);
export const guardianDC = (c: CharacterRecord) => c.derived?.snapshot.spellcastingStats?.find(s => s.classId === 'artificer')?.saveDC ?? 8 + combatProficiency(c) + combatAbilityModifier(c,'int');
export function guardianIssue(c: CharacterRecord, combat: CombatState) {
  if (!ownsPerfectedArmor(c) || activeArmorModel(c,combat)?.model !== 'guardian') return 'Wear Guardian Arcane Armor with the actual level 15 Perfected Armor feature';
  if (cannotAct(c,combat) || isSurprised(combat)) return 'You cannot take this reaction';
  if (combat.classState.reactionUsed) return 'Your reaction is already spent';
  if ((combat.classState.artificer.arcaneArmor.guardian?.used ?? 0) >= guardianLimit(c)) return 'Perfected Armor reactions are exhausted until a long rest';
  return null;
}
export function closeGuardianWindows(combat: CombatState, reason: string) {
  for (const r of combat.classState.artificer.arcaneArmor.guardian?.records ?? []) if (r.status === 'pull' || r.status === 'attack') {r.status = 'closed'; r.reason = reason;}
}
export function pendingGuardian(c: CharacterRecord, combat: CombatState, id: string) {
  const r = combat.classState.artificer.arcaneArmor.guardian?.records.find(r => r.id === id);
  const armor = activeArmorModel(c,combat);
  if (!r || !['pull','attack'].includes(r.status) || r.turn !== combat.classState.turn || r.restCount !== combat.classState.artificer.arcaneArmor.restCount
    || !ownsPerfectedArmor(c) || armor?.id !== r.armorId || armor.model !== 'guardian' || cannotAct(c,combat) || isSurprised(combat)) throw new CharacterRuntimeError('This Guardian reaction is no longer pending');
  return r;
}
export function activateGuardian(c: CharacterRecord, combat: CombatState, input: z.input<typeof guardianSelectionSchemas[0]>, id: string, die: (sides: number) => number) {
  const choice = guardianSelectionSchemas[0].parse(input), issue = guardianIssue(c,combat);
  if (issue) throw new CharacterRuntimeError(issue);
  if (activeArmorModel(c,combat)!.id !== choice.armorId) throw new CharacterRuntimeError('Choose the current Guardian armor');
  const dice = choice.rolls ?? Array.from({length:choice.saveMode === 'normal' ? 1 : 2},()=>die(20));
  if (dice.length !== (choice.saveMode === 'normal' ? 1 : 2) || dice.some(n => !Number.isInteger(n) || n<1 || n>20)) throw new CharacterRuntimeError('Supply the required raw Strength saving throw dice');
  const total = (choice.saveMode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)) + choice.saveModifier, dc = guardianDC(c), passed = total >= dc;
  const record = guardianRecordSchema.parse({id, armorId:choice.armorId, target:choice.target, size:choice.size, visible:choice.visible, targetTurnEnded:choice.targetTurnEnded, distance:choice.distance, at:new Date().toISOString(), turn:combat.classState.turn,
    restCount:combat.classState.artificer.arcaneArmor.restCount, dc, limit:guardianLimit(c), save:{modifier:choice.saveModifier,mode:choice.saveMode,dice,total,passed}, status:passed?'saved':'pull'});
  const state = combat.classState.artificer.arcaneArmor.guardian ??= guardianStateSchema.parse({});
  closeGuardianWindows(combat,'another-reaction'); state.used++; state.reactionSpent = true; combat.classState.reactionUsed = true;
  state.records = [record,...state.records].slice(0,40);
  combat.history = [{id, at:record.at, name:'完美装甲：力量豁免',nameEn:'Perfected Armor: Strength save',target:choice.target,kind:'damage',purpose:'save',mode:choice.saveMode,critical:false,manual:!!choice.rolls,
    total,formula:`${choice.saveMode==='normal'?'1d20':choice.saveMode==='advantage'?'2d20kh1':'2d20kl1'} ${choice.saveModifier>=0?'+':'-'} ${Math.abs(choice.saveModifier)}`,
    rows:[{name:'目标力量豁免',nameEn:'Target Strength save',damageType:'',dice,bonus:choice.saveModifier,total}]} satisfies RollRecord ,...combat.history].slice(0,20);
  return record;
}
export function applyGuardianPull(c: CharacterRecord, combat: CombatState, input: z.input<typeof guardianSelectionSchemas[1]>) {
  const choice = guardianSelectionSchemas[1].parse(input), r = pendingGuardian(c,combat,choice.pullId);
  if (r.status !== 'pull' || r.save.passed || r.movement) throw new CharacterRuntimeError('This target has no unresolved failed-save pull');
  // The table chooses a legal straight pull and confirms an empty space. Distances must be geometrically possible.
  if (Math.abs(r.distance - choice.remaining) > choice.distance + 0.001 || choice.distance > r.distance + choice.remaining + 0.001 || choice.remaining > r.distance + 0.001) throw new CharacterRuntimeError('The recorded pull and final distance are inconsistent');
  r.movement = {distance:choice.distance,remaining:choice.remaining,destination:choice.destination};
  r.status = choice.distance > 0 && choice.remaining <= 5 ? 'attack' : 'finished';
  return r;
}
