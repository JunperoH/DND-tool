import {activeHaste} from './haste-state.js';
import {tranceMinimum} from './trance-order-state.js';
import {resolveBalance} from './restore-balance.js';
import type {CharacterRuntimeState} from './character-runtime.js';
import {psychicSaveAdvantage,type MentalEffect} from './psychic-defenses.js';
import {tidesReady,consumeTides} from './tides-chaos.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { CHECK_ABILITIES, checkModeSchema } from './ability-check-state.js';
import { armorDisadvantage } from './armor-rules.js';
import { activeConditions, automaticallyFailsSave } from './conditions.js';
import { combatSaveBonus, hasCombatFeature, isRaging, wearsHeavyArmor } from './combat-character.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { savePassed } from './d20-outcome.js';

export const saveContextShape = { mentalEffect:z.enum(['charmed','frightened']).optional(), saveMode: checkModeSchema.default('normal'), visibleEffect: z.boolean().default(false) };
export const saveRerollShape = { ...saveContextShape, sourceRollId: z.string().uuid().optional(), dieIndex: z.number().int().min(0).max(1).optional(), retainedRoll: z.number().int().min(1).max(20).optional() };
export const saveModifierLimit = 100;
export const savingThrowSchema = z.object({ ability: z.literal('roll-saving-throw'), restoreBalance:z.object({visible:z.literal(true)}).optional(), save: z.enum(CHECK_ABILITIES), ...saveContextShape,
  context: z.string().trim().max(200).default(''), dc: z.number().int().min(1).max(1000).optional(),
  otherModifier: z.number().int().min(-saveModifierLimit).max(saveModifierLimit).optional(),
  rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional() });
type Mode = 'normal' | 'advantage' | 'disadvantage';
export function savingThrowMode(c: CharacterRecord, combat: CombatState, save: string, input: Mode = 'normal', visible = false, additionalAdvantage = false, mentalEffect?:MentalEffect, additionalDisadvantage=false) {
  const conditions = activeConditions(c, combat);
  const dangerSense = save === 'dex' && visible && hasCombatFeature(c, 'barbarian', 2, 'danger-sense')
    && !conditions.has('blinded') && !conditions.has('deafened') && !conditions.has('incapacitated');
  // Dodge's sight requirement applies to incoming attacks, not Dexterity saves.
  const dodge = save === 'dex' && combat.classState.monk.dodge && !conditions.has('incapacitated') && !conditions.has('grappled') && !conditions.has('restrained');
  const advantage = (save==='dex'&&activeHaste(combat)) || psychicSaveAdvantage(c,mentalEffect) || tidesReady(c,combat,'save') || additionalAdvantage || input === 'advantage' || dangerSense || dodge || (save === 'str' && isRaging(c, combat) && !wearsHeavyArmor(c));
  const disadvantage = additionalDisadvantage || input === 'disadvantage' || armorDisadvantage(c, save) || (save === 'dex' && conditions.has('restrained'));
  return advantage === disadvantage ? 'normal' : advantage ? 'advantage' : 'disadvantage';
}
export function ownSaveRoll(c: CharacterRecord, combat: CombatState, save: typeof CHECK_ABILITIES[number], input: { restoreBalance?:{visible:true}; mentalEffect?:MentalEffect; saveMode?: Mode; visibleEffect?: boolean; rolls?: number[]; additionalAdvantage?: boolean; additionalDisadvantage?:boolean; otherModifier?: number },
  requestId: string, die: (sides: number) => number, name: string, nameEn: string, runtime?:CharacterRuntimeState): RollRecord {
  if (automaticallyFailsSave(c, save, combat)) throw new CharacterRuntimeError('This saving throw automatically fails; no d20 is rolled');
  const originalMode = savingThrowMode(c, combat, save, input.saveMode, input.visibleEffect, input.additionalAdvantage,input.mentalEffect,input.additionalDisadvantage);
  if(input.restoreBalance){
    if(originalMode==='normal'||!runtime)throw new CharacterRuntimeError('Restore Balance requires actual advantage or disadvantage and a live saving throw');
    resolveBalance(c,runtime,combat,{ability:'restore-balance',target:c.name,kind:'save',context:name,feet:0,visible:true,beforeRoll:true,originalMode,targetNotCharmer:true},requestId,die);
  }
  const mode=input.restoreBalance?'normal':originalMode;
  const count = mode === 'normal' ? 1 : 2, dice = input.rolls ?? Array.from({ length: count }, () => die(20));
  if (dice.length !== count || dice.some(n => !Number.isInteger(n) || n < 1 || n > 20)) throw new CharacterRuntimeError('Enter the correct number of raw d20 results for this saving throw');
  const minimum = tranceMinimum(c, combat), bonus = combatSaveBonus(c, save) + (input.otherModifier ?? 0);
  const total = Math.max(minimum, mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)) + bonus;
  if(input.restoreBalance){const record=combat.classState.sorcerer.balance!.records.find(r=>r.id===requestId)!;record.roll=dice[0];record.manual=!!input.rolls;record.applied=true;record.linkedSaveId=requestId;}
  consumeTides(c,combat,'save',requestId);
  return { tableNaturalSave:true, d20Minimum:minimum>1?minimum:undefined, restoreBalanceId:input.restoreBalance?requestId:undefined, psychicDefense:psychicSaveAdvantage(c,input.mentalEffect)?input.mentalEffect:undefined, id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose: 'save', mode, critical: false, manual: !!input.rolls,
    formula: `${minimum>1?'max('+minimum+', ':''}${mode === 'normal' ? '1d20' : mode === 'advantage' ? '2d20kh1' : '2d20kl1'}${minimum>1?')':''} ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)}`, total,
    rows: [{ name, nameEn, damageType: '', dice, bonus, total }] };
}
/** Reroll one d20; when two dice are involved, the other original die remains. */
export function rerollOwnSave(c: CharacterRecord, combat: CombatState, save: typeof CHECK_ABILITIES[number], input: { sourceRollId?:string; dieIndex?:number; mentalEffect?:MentalEffect; saveMode?: Mode; visibleEffect?: boolean; roll?: number; retainedRoll?: number },
  requestId: string, die: (sides: number) => number, name: string, nameEn: string) {
  if (input.sourceRollId) {
    const original = combat.history.find(r => r.id === input.sourceRollId), window = original?.geniusSaveWindow;
    if (!original || !window?.open || window.save !== save || original.purpose !== 'save' || original.target)
      throw new CharacterRuntimeError('Choose the current unresolved saving throw for this ability');
    if (window.dc !== null && savePassed(original, window.dc)) throw new CharacterRuntimeError('This saving throw already succeeded');
    const index = input.dieIndex ?? 0, row = original.rows[0], count = original.mode === 'normal' ? 1 : 2;
    if (!row || row.dice.length !== count || index >= count || input.retainedRoll !== undefined)
      throw new CharacterRuntimeError('Choose one original die; the saved roll supplies any retained die');
    const rolled = input.roll ?? die(20);
    if (!Number.isInteger(rolled) || rolled < 1 || rolled > 20) throw new CharacterRuntimeError('Invalid raw d20');
    const result: RollRecord = {...structuredClone(original), id: requestId, adjustmentOf: original.id,
      tableNaturalSave:true, name, nameEn, at: new Date().toISOString(), manual: input.roll !== undefined};
    result.rows[0].dice[index] = rolled;
    result.rows[0].total = Math.max(original.d20Minimum??1,result.mode === 'disadvantage' ? Math.min(...result.rows[0].dice) : Math.max(...result.rows[0].dice)) + row.bonus;
    result.total += result.rows[0].total - row.total;
    if (result.genius) { result.genius.baseTotal = result.total - result.genius.bonus; result.genius.outcome = window.dc === null ? 'pending' : savePassed(result, window.dc) ? 'passed' : 'failed'; }
    if (result.favoredByGods) result.favoredByGods.outcome = window.dc === null ? 'pending' : savePassed(result, window.dc) ? 'passed' : 'failed';
    for (const previous of combat.history) if (previous.geniusSaveWindow) previous.geniusSaveWindow.open = false;
    return result;
  }
  for (const previous of combat.history) if (previous.geniusSaveWindow) previous.geniusSaveWindow.open = false;
  const mode = savingThrowMode(c, combat, save, input.saveMode, input.visibleEffect,false,input.mentalEffect);
  if (mode !== 'normal' && input.retainedRoll === undefined) throw new CharacterRuntimeError('Keep the other original d20 when rerolling with advantage or disadvantage');
  if (mode === 'normal' && input.retainedRoll !== undefined) throw new CharacterRuntimeError('This saving throw has only one d20');
  const rolled = input.roll ?? die(20), dice = mode === 'normal' ? [rolled] : [rolled, input.retainedRoll!];
  const result = ownSaveRoll(c, combat, save, { ...input, rolls: dice }, requestId, die, name, nameEn);
  result.manual = input.roll !== undefined;
  if (mode !== 'normal') {
    result.rows[0].name += `（保留原骰 ${input.retainedRoll}）`;
    result.rows[0].nameEn += ` (kept original ${input.retainedRoll})`;
  }
  return result;
}
