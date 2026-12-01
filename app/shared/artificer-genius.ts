import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CharacterRuntimeState } from './character-runtime.js';
import { CharacterRuntimeError } from './character-runtime.js';
import type { CombatState, RollRecord } from './combat.js';
import { combatAbilityModifier, hasCombatFeature } from './combat-character.js';
import { cannotAct, activeConditions } from './conditions.js';
import { checkSelectionSchemas, resolveAbilityCheck, recordAbilityCheckHistory } from './ability-checks.js';
import { currentAbilityCheckResult, abilityCheckOutcome } from './ability-check-state.js';
import { savingThrowSchema, ownSaveRoll } from './saving-throws.js';
import { FLASH_OF_GENIUS } from './artificer-state.js';

const externalRoll = z.object({
  ability: z.literal('external-check-or-save'), kind: z.enum(['check', 'save']),
  target: z.string().trim().min(1).max(100), distance: z.number().min(0).max(30), visible: z.literal(true),
  modifier: z.number().int().min(-1000).max(1000),
  mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'),
  rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(),
  dc: z.number().int().min(1).max(1000).optional(),
  context: z.string().trim().min(1).max(200), canRoll: z.literal(true),
});
export const geniusSelectionSchema = z.object({
  ability: z.literal('flash-of-genius'), whenRolling: z.literal(true),
  roll: z.discriminatedUnion('ability', [checkSelectionSchemas[1], savingThrowSchema, externalRoll]),
});
export const geniusAfterSelectionSchema = z.object({
  ability: z.literal('flash-of-genius-after'), stillResolving: z.literal(true),
  source: z.discriminatedUnion('kind', [
    z.object({kind: z.literal('check'), checkId: z.string().uuid(), resultId: z.string().uuid()}),
    z.object({kind: z.literal('save'), rollId: z.string().uuid()}),
  ]),
  otherTarget: z.object({distance: z.number().min(0).max(30), visible: z.literal(true)}).optional(),
});
export function closeGeniusSaveWindows(combat: CombatState) {
  for (const record of combat.history) if (record.geniusSaveWindow) record.geniusSaveWindow.open = false;
}
export const ownsGenius = (c: CharacterRecord) => hasCombatFeature(c, 'artificer', 7, FLASH_OF_GENIUS);
export const geniusLimit = (c: CharacterRecord) => Math.max(1, combatAbilityModifier(c, 'int'));
export function geniusIssue(c: CharacterRecord, combat: CombatState) {
  if (!ownsGenius(c)) return 'Flash of Genius requires the actual artificer level 7 feature';
  if (cannotAct(c, combat) || (c.current_hp ?? 0) <= 0) return 'A conscious character who can react is required';
  if (combat.classState.reactionUsed) return 'Your reaction has already been used';
  if (combat.classState.artificer.geniusUsed >= geniusLimit(c)) return 'Flash of Genius uses are exhausted until a long rest';
  return '';
}
export function resolveGenius(c: CharacterRecord, runtime: CharacterRuntimeState, combat: CombatState, input: z.input<typeof geniusSelectionSchema>, requestId: string, die: (sides: number) => number) {
  const selection = geniusSelectionSchema.parse(input), issue = geniusIssue(c, combat);
  if (issue) throw new CharacterRuntimeError(issue);
  const bonus = combatAbilityModifier(c, 'int'), roll = selection.roll;
  if('restoreBalance' in roll&&roll.restoreBalance)throw new CharacterRuntimeError('Flash of Genius and Restore Balance each require your reaction; choose one');
  let result: RollRecord;
  if (roll.ability === 'roll-ability-check') {
    // Reuse skill proficiency, feature floors, senses and condition rules. The
    // stored check bonus includes Genius, so a later legal reroll retains it.
    resolveAbilityCheck(c, runtime, combat, roll, requestId, die);
    const check = combat.classState.abilityChecks.find(entry => entry.id === requestId)!;
    check.bonus += bonus;
    check.original.total += bonus;
    if (check.dc !== null) check.outcome = check.original.total >= check.dc ? 'passed' : 'failed';
    result = combat.history[0];
  } else if (roll.ability === 'roll-saving-throw') {
    result = ownSaveRoll(c, combat, roll.save, roll, requestId, die, '自身豁免', 'Self saving throw');
    combat.history = [result, ...combat.history].slice(0, 20);
  } else {
    if (activeConditions(c, combat).has('blinded')) throw new CharacterRuntimeError('You cannot see the other creature while blinded');
    const count = roll.mode === 'normal' ? 1 : 2;
    const dice = roll.rolls ?? Array.from({ length: count }, () => die(20));
    if (dice.length !== count || dice.some(n => !Number.isInteger(n) || n < 1 || n > 20)) throw new CharacterRuntimeError('Enter the correct raw d20 results for the target');
    const total = (roll.mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)) + roll.modifier;
    result = { id: requestId, name: roll.context, nameEn: roll.context, target: roll.target,
      at: new Date().toISOString(), kind: 'damage', purpose: roll.kind, mode: roll.mode, manual: !!roll.rolls, critical: false,
      formula: `${count === 1 ? '1d20' : roll.mode === 'advantage' ? '2d20kh1' : '2d20kl1'} ${roll.modifier < 0 ? '-' : '+'} ${Math.abs(roll.modifier)}`, total,
      rows: [{ name: '目标原始结果', nameEn: 'Target base result', dice, bonus: roll.modifier, total, damageType: '' }] };
    combat.history = [result, ...combat.history].slice(0, 20);
  }
  const baseTotal = result.total;
  result.total += bonus;
  result.formula += ` ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)}`;
  result.rows.push({ name: '灵光一闪', nameEn: 'Flash of Genius', damageType: '', dice: [], bonus, total: bonus });
  result.genius = { subject: roll.ability === 'external-check-or-save' ? 'other' : 'self',
    target: roll.ability === 'external-check-or-save' ? roll.target : c.name, bonus, baseTotal,
    dc: roll.dc ?? null, outcome: roll.dc === undefined ? 'pending' : savePassed(result, roll.dc) ? 'passed' : 'failed' };
  if (roll.ability === 'roll-ability-check') combat.classState.abilityChecks.find(entry => entry.id === requestId)!.genius = structuredClone(result.genius);
  combat.classState.artificer.geniusUsed++;
  combat.classState.reactionUsed = true;
  return { summary: `${result.genius.target}：${baseTotal} ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)} = ${result.total}；消耗反应与 1 次灵光一闪`,
    summaryEn: `${result.genius.target}: ${baseTotal} ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)} = ${result.total}; spent reaction and 1 Flash of Genius use` };
}

export function preserveGeniusEvidence(before: CombatState, edited: CombatState) {
  edited.history = edited.history.map(record => {
    const original = before.history.find(entry => entry.id === record.id);
    if (original?.genius || original?.geniusSaveWindow) return structuredClone(original);
    record.genius = undefined;
    record.geniusSaveWindow = undefined;
    return record;
  });
  // Checks are action receipts, including those not yet assisted. A generic
  // editor must not manufacture a new reaction window or replace its roll.
  edited.classState.abilityChecks = structuredClone(before.classState.abilityChecks);
}

export function resolveGeniusAfter(c: CharacterRecord, combat: CombatState, input: z.input<typeof geniusAfterSelectionSchema>, requestId: string) {
  const selection = geniusAfterSelectionSchema.parse(input), issue = geniusIssue(c, combat);
  if (issue) throw new CharacterRuntimeError(issue);
  const bonus = combatAbilityModifier(c, 'int');
  let baseTotal: number, total: number, target: string;
  if (selection.source.kind === 'check') {
    const source = selection.source;
    const check = combat.classState.abilityChecks.find(entry => entry.id === source.checkId);
    if (!check || !check.geniusOpen || check.genius) throw new CharacterRuntimeError('This check is no longer open for Flash of Genius');
    const current = currentAbilityCheckResult(check);
    if (current.id !== source.resultId) throw new CharacterRuntimeError('Use the current check result, not an earlier roll');
    if (check.subject === 'target') {
      if (!selection.otherTarget || activeConditions(c, combat).has('blinded')) throw new CharacterRuntimeError('Confirm this other creature is visible within 30 feet');
      target = check.markEvidence?.target ?? '';
      if (!target) throw new CharacterRuntimeError('The recorded target identity is unavailable');
    } else {
      if (selection.otherTarget) throw new CharacterRuntimeError('Do not substitute an external target for a self check');
      target = c.name;
    }
    baseTotal = current.total; total = baseTotal + bonus;
    check.bonus += bonus;
    check.geniusResult = {...structuredClone(current), id: requestId, total};
    check.outcome = abilityCheckOutcome(check, total);
    check.genius = {subject: check.subject === 'target' ? 'other' : 'self', target, bonus, baseTotal, dc: check.dc, outcome: check.outcome};
    check.geniusOpen = false;
    recordAbilityCheckHistory(combat, check, check.geniusResult, 'genius', current.id);
    closeGeniusSaveWindows(combat);
  } else {
    const source = selection.source;
    const original = combat.history.find(entry => entry.id === source.rollId);
    if (!original?.geniusSaveWindow?.open || original.genius || original.purpose !== 'save') throw new CharacterRuntimeError('This save is no longer open for Flash of Genius');
    if (selection.otherTarget) throw new CharacterRuntimeError('This saving throw belongs to yourself');
    baseTotal = original.total; total = baseTotal + bonus; target = c.name;
    closeGeniusSaveWindows(combat);
    const dc = original.geniusSaveWindow.dc;
    const adjusted: RollRecord = {...structuredClone(original), id: requestId, adjustmentOf: original.id,
      geniusSaveWindow: {...original.geniusSaveWindow, open: true},
      name: '灵光一闪', nameEn: 'Flash of Genius', at: new Date().toISOString(), total,
      formula: `${original.formula} ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)}`,
      genius: {subject: 'self', target, bonus, baseTotal, dc, outcome: dc === null ? 'pending' : savePassed({...original, total}, dc) ? 'passed' : 'failed'},
      rows: [...original.rows, {name: '灵光一闪', nameEn: 'Flash of Genius', damageType: '', dice: [], bonus, total: bonus}]};
    combat.history = [adjusted, ...combat.history].slice(0, 20);
  }
  combat.classState.artificer.geniusUsed++;
  combat.classState.reactionUsed = true;
  return {summary: `${target}：${baseTotal} ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)} = ${total}；灵光一闪已消耗反应与 1 次，原结果保留`,
    summaryEn: `${target}: ${baseTotal} ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)} = ${total}; spent reaction and 1 Flash of Genius use, original result retained`};
}
import { savePassed } from './d20-outcome.js';
