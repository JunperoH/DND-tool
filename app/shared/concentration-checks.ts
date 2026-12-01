import {ownsFavoredByGods,FAVORED_BY_GODS_RESOURCE} from './sorcerer-favored.js';
import { originalPolymorphCharacter } from './polymorph-view-state.js';
import { ritualRecords } from './ritual-progress.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import type { CharacterRuntimeState } from './character-runtime.js';
import { CharacterRuntimeError, applyCharacterRuntimeAction } from './character-runtime.js';
import { concentrationCheckSelections } from './concentration-check-state.js';
import { setConcentration } from './concentration.js';
import { cannotAct } from './conditions.js';
import { classLevel, combatAbilityModifier, hasCombatFeature, parseCombatJson } from './combat-character.js';
import { geniusIssue } from './artificer-genius.js';
import { ownSaveRoll, savingThrowMode } from './saving-throws.js';
import { naturalSaveOutcome } from './d20-outcome.js';
import { spendMindSharpener, wornMindSharpeners } from './mind-sharpener.js';
const schema = z.discriminatedUnion('ability', concentrationCheckSelections);
type Check = CombatState['classState']['concentrationChecks'][number];
function concentrationOutcome(result: NonNullable<Check['result']>, dc: number) {
  const natural = result.tableNaturalSave ? naturalSaveOutcome(result.dice, result.mode, result.d20Minimum) : null;
  return natural ?? (result.total >= dc ? 'passed' : 'failed');
}
export const pendingConcentrationCheck = (combat: CombatState) => combat.classState.concentrationChecks.find(check => ['unrolled', 'decision'].includes(check.status));
export const isConcentrationSelection = (selection: {ability: string}): selection is z.input<typeof schema> => concentrationCheckSelections.some(entry => entry.shape.ability.value === selection.ability);

export function queueConcentrationCheck(c: CharacterRecord, combat: CombatState, after: CharacterRuntimeState, damage: number, sourceId: string) {
  if (damage <= 0 || !combat.concentration || after.currentHp <= 0 || after.lifeStatus === 'dead' || cannotAct({...c, current_hp: after.currentHp, life_status: after.lifeStatus}, combat)) return;
  const pending = combat.classState.concentrationChecks.filter(check => ['unrolled', 'decision'].includes(check.status));
  if (pending.length >= 40) throw new CharacterRuntimeError('Resolve pending concentration saves before recording more damage');
  const count = combat.classState.concentrationChecks.filter(check => check.sourceId === sourceId).length;
  const check: Check = {id: `${sourceId}:${count + 1}`, sourceId, focus: combat.concentration, castId: combat.concentrationCastId,
    spell: originalPolymorphCharacter(c).spells.some(spell => spell.spell_id === combat.concentration) || ritualRecords(combat).some(ritual => ritual.id === combat.concentrationCastId),
    damage, dc: Math.max(10, Math.floor(damage / 2)), status: 'unrolled', result: null, reason: '', rollIds: [], rerolls: []};
  combat.classState.concentrationChecks = [...combat.classState.concentrationChecks.filter(entry => !pending.includes(entry)).slice(-(39 - pending.length)), ...pending, check].slice(-40);
}
export function requireConcentrationResolved(combat: CombatState) {
  if (combat.turnMode === 'tracked' && pendingConcentrationCheck(combat)) throw new CharacterRuntimeError('Resolve the pending concentration save or end concentration before continuing');
}
export function reconcileConcentrationLife(c: CharacterRecord, combat: CombatState) {
  if ((c.current_hp ?? 0) <= 0 || cannotAct(c, combat)) setConcentration(combat, '');
}
function concentrationAdvantage(c: CharacterRecord, check: Check) {
  const feat = (id: string) => c.levelChoices.some(choice => choice.choice_type === 'feat' && choice.feat_id === id && classLevel(c, choice.class_id) >= choice.level)
    || c.ruleChoices.some(choice => choice.option_type === 'feat' && choice.option_id === id && (choice.class_id ? classLevel(c, choice.class_id) : c.level) >= choice.level)
    || c.features.some(feature => !feature.is_custom && feature.feature_id === id);
  return check.spell && (feat('war-caster') || hasCombatFeature(c, 'warlock', 2, 'tcoe2020--eldritch-mind'));
}
export function concentrationMode(c: CharacterRecord, combat: CombatState, check: Check, other: 'normal' | 'advantage' | 'disadvantage') {
  return savingThrowMode(c, combat, 'con', other, false, concentrationAdvantage(c, check));
}
function saveHistory(combat: CombatState, check: Check, requestId: string, adjustmentOf?: string) {
  check.rollIds.push(requestId);
  const result = check.result!;
  const reroll = check.rerolls.find(entry => entry.id === requestId);
  const bonus = result.bonus - (result.genius?.bonus ?? 0) - (result.favoredByGods?.bonus ?? 0);
  const chosen = Math.max(result.d20Minimum??1,result.mode === 'disadvantage' ? Math.min(...result.dice) : Math.max(...result.dice));
  const rows: RollRecord['rows'] = [{name: '专注体质豁免', nameEn: 'Concentration CON save', dice: [...result.dice], bonus, total: chosen + bonus, damageType: ''}];
  if (result.favoredByGods) rows.push({name:'众神眷恩',nameEn:'Favored by the Gods',dice:result.favoredByGods.dice,bonus:0,total:result.favoredByGods.bonus,damageType:''});
  if (result.genius) rows.push({name: '灵光一闪', nameEn: 'Flash of Genius', dice: [], bonus: result.genius.bonus, total: result.genius.bonus, damageType: ''});
  const record: RollRecord = {tableNaturalSave:result.mindSharpener ? undefined : result.tableNaturalSave,d20Minimum:result.d20Minimum,restoreBalanceId:result.restoreBalanceId,id: requestId, sourceActionId: check.sourceId, adjustmentOf, favoredByGods:result.favoredByGods?{...result.favoredByGods,dc:check.dc,outcome:concentrationOutcome(result,check.dc)}:undefined, genius: structuredClone(result.genius),
    name: reroll ? `专注豁免（${reroll.ability === 'indomitable' ? '不屈' : '金刚魂'}重掷，消耗 1）` : '专注豁免', nameEn: reroll ? `Concentration save (${reroll.ability === 'indomitable' ? 'Indomitable' : 'Diamond Soul'} reroll, spent 1)` : 'Concentration save', at: new Date().toISOString(), kind: 'damage', purpose: 'save',
    mode: result.mode, critical: false, manual: result.manual,
    formula: `${result.d20Minimum?'max('+result.d20Minimum+', ':''}${result.mode === 'normal' ? '1d20' : result.mode === 'advantage' ? '2d20kh1' : '2d20kl1'}${result.d20Minimum?')':''} ${result.bonus < 0 ? '-' : '+'} ${Math.abs(result.bonus)}`, total: result.total, rows};
  combat.history = [record, ...combat.history].slice(0, 20);
  if (result.mindSharpener) {
    record.name = `专注豁免（思维砥石改为成功；消耗反应与 1 充能，剩余 ${result.mindSharpener.chargesRemaining}/4）`;
    record.nameEn = `Concentration save (Mind Sharpener succeeds instead; reaction and 1 charge spent, ${result.mindSharpener.chargesRemaining}/4 remain)`;
  }
}
function addGenius(c: CharacterRecord, combat: CombatState, check: Check) {
  const issue = geniusIssue(c, combat);
  if (issue) throw new CharacterRuntimeError(issue);
  const result = check.result!;
  if (result.genius) throw new CharacterRuntimeError('Flash of Genius was already used on this save');
  const bonus = combatAbilityModifier(c, 'int'), baseTotal = result.total;
  result.bonus += bonus; result.total += bonus;
  result.genius = {subject: 'self', target: c.name, bonus, baseTotal, dc: check.dc, outcome: concentrationOutcome(result, check.dc)};
  combat.classState.artificer.geniusUsed++; combat.classState.reactionUsed = true;
}
export const concentrationRerollResource = (method: 'indomitable' | 'diamond-soul') => method === 'indomitable' ? 'rule:fighter:indomitable' : 'rule:monk:ki';
export const ownsConcentrationReroll = (c: CharacterRecord, method: 'indomitable' | 'diamond-soul') => method === 'indomitable' ? hasCombatFeature(c, 'fighter', 9, 'indomitable', 'indomitable-1-use', 'indomitable-2-uses', 'indomitable-3-uses') : hasCombatFeature(c, 'monk', 14, 'diamond-soul');
export function concentrationRerollIssue(c: CharacterRecord, combat: CombatState, check: Check, method: 'indomitable' | 'diamond-soul', resources = parseCombatJson<CharacterRuntimeState['featureResources']>(c.feature_resources_json, {})) {
  if (!ownsConcentrationReroll(c, method)) return 'The actual class feature and level are required';
  if (cannotAct(c, combat) || (c.current_hp ?? 0) <= 0) return 'Concentration has ended';
  if (check.rerolls.some(roll => roll.ability === method)) return 'Use the new result; this feature already rerolled this save';
  const resource = resources[concentrationRerollResource(method)];
  return !resource || resource.used >= resource.max ? 'The required resource is exhausted' : '';
}
export function resolveConcentrationCheck(c: CharacterRecord, combat: CombatState, input: z.input<typeof schema>, requestId: string, die: (sides: number) => number, runtime?: CharacterRuntimeState) {
  const selection = schema.parse(input), check = pendingConcentrationCheck(combat);
  if (!check || check.id !== selection.checkId || check.focus !== combat.concentration || check.castId !== combat.concentrationCastId) throw new CharacterRuntimeError('Use the oldest pending save for the current concentration');
  if (selection.ability === 'end-concentration-check') {
    check.status = 'failed'; check.reason = 'concentration-ended'; setConcentration(combat, '');
    return {runtime, summary: '已结束专注及关联效果；不重复扣除伤害，也不返还已用资源', summaryEn: 'Ended concentration and linked effects; damage is not applied twice and resources are not refunded'};
  }
  if (cannotAct(c, combat) || (c.current_hp ?? 0) <= 0) throw new CharacterRuntimeError('Concentration has ended because the character cannot act');
  let previous: string | undefined;
  if (selection.ability === 'roll-concentration-save') {
    if (check.status !== 'unrolled') throw new CharacterRuntimeError('This concentration save was already rolled');
    if(selection.restoreBalance&&selection.genius)throw new CharacterRuntimeError('Restore Balance and Flash of Genius each require your reaction');
    const rolled = ownSaveRoll(c, combat, 'con', {restoreBalance:selection.restoreBalance,saveMode: selection.mode, additionalAdvantage: concentrationAdvantage(c, check), rolls: selection.rolls}, requestId, die, '专注豁免', 'Concentration save',runtime);
    check.result = {tableNaturalSave:true,d20Minimum:rolled.d20Minimum,restoreBalanceId:rolled.restoreBalanceId,id: requestId, dice: rolled.rows[0].dice, bonus: rolled.rows[0].bonus, total: rolled.total, manual: rolled.manual, mode: rolled.mode,
      mindSharpenerEligibleIds: wornMindSharpeners(c, combat).map(item => item.id)};
    if (selection.genius) addGenius(c, combat, check);
  } else {
    if (check.status !== 'decision' || !check.result || check.result.id !== selection.resultId) throw new CharacterRuntimeError('Use the current unresolved failed concentration save');
    previous = check.result.id;
    if (selection.ability === 'favored-concentration-save') {
      if(!runtime || !ownsFavoredByGods(c) || check.result.favoredByGods)throw new CharacterRuntimeError('Favored by the Gods is unavailable for this concentration save');
      const dice=selection.rolls??[die(4),die(4)];
      if(dice.some(n=>!Number.isInteger(n)||n<1||n>4))throw new CharacterRuntimeError('Enter two raw d4 results');
      runtime=applyCharacterRuntimeAction(runtime,{type:'useFeatureResource',resourceId:FAVORED_BY_GODS_RESOURCE,amount:1});
      const bonus=dice[0]+dice[1];
      check.result.favoredByGods={originalId:check.result.id,dice,bonus};
      check.result.bonus+=bonus;check.result.total+=bonus;check.result.manual ||= !!selection.rolls;
      if(check.result.genius){check.result.genius.baseTotal=check.result.total-check.result.genius.bonus;check.result.genius.outcome=concentrationOutcome(check.result,check.dc);}
    } else if (selection.ability === 'mind-sharpener') {
      check.result.mindSharpener = spendMindSharpener(c, combat, check, selection.infusionId);
    } else if (selection.ability === 'reroll-concentration-save') {
      const issue = concentrationRerollIssue(c, combat, check, selection.method, runtime?.featureResources);
      if (issue) throw new CharacterRuntimeError(issue);
      if (!runtime) throw new CharacterRuntimeError('Current resources are required');
      const result = check.result, index = selection.dieIndex ?? 0, raw = selection.roll ?? die(20);
      if (index >= result.dice.length || !Number.isInteger(raw) || raw < 1 || raw > 20) throw new CharacterRuntimeError('Choose an original die and enter a valid d20 result');
      runtime = applyCharacterRuntimeAction(runtime, {type: 'useFeatureResource', resourceId: concentrationRerollResource(selection.method), amount: 1});
      check.rerolls.push({id: requestId, ability: selection.method, dieIndex: index, oldDie: result.dice[index], newDie: raw});
      result.dice[index] = raw; result.manual = selection.roll !== undefined; result.tableNaturalSave = true;
      result.mindSharpenerEligibleIds = wornMindSharpeners(c, combat).map(item => item.id);
      result.total = Math.max(result.d20Minimum??1,result.mode === 'disadvantage' ? Math.min(...result.dice) : Math.max(...result.dice)) + result.bonus;
      if (result.genius) { result.genius.baseTotal = result.total - result.genius.bonus; result.genius.outcome = concentrationOutcome(result, check.dc); }
    } else addGenius(c, combat, check);
    check.result.id = requestId;
  }
  const passed = !!check.result!.mindSharpener || concentrationOutcome(check.result!, check.dc) === 'passed';
  const canReroll = (['indomitable', 'diamond-soul'] as const).some(method => !concentrationRerollIssue(c, combat, check, method, runtime?.featureResources));
  const favoredResource=runtime?.featureResources[FAVORED_BY_GODS_RESOURCE];
  const canFavor=ownsFavoredByGods(c)&&!check.result!.favoredByGods&&!!favoredResource&&favoredResource.used<favoredResource.max;
  check.status = passed ? 'passed' : check.result!.genius && !canReroll && !canFavor ? 'failed' : 'decision';
  saveHistory(combat, check, requestId, previous);
  if (check.status === 'failed') setConcentration(combat, '');
  return {runtime, summary: `专注豁免 ${check.result!.total} / DC ${check.dc}；${check.result!.mindSharpener ? '思维砥石改为成功，消耗反应与 1 充能；' : ''}${passed ? '保持原专注' : check.status === 'decision' ? '待补救或确认结束专注' : '专注结束'}`,
    summaryEn: `Concentration save ${check.result!.total} / DC ${check.dc}; ${check.result!.mindSharpener ? 'Mind Sharpener succeeds instead, spending reaction and 1 charge; ' : ''}${passed ? 'original concentration maintained' : check.status === 'decision' ? 'awaiting a rescue or confirmation to end concentration' : 'concentration ended'}`};
}
export function preserveConcentrationChecks(before: CombatState, edited: CombatState) {
  edited.classState.concentrationChecks = structuredClone(before.classState.concentrationChecks);
  const ids = new Set(before.classState.concentrationChecks.flatMap(check => check.rollIds));
  edited.history = edited.history.map(record => ids.has(record.id) ? structuredClone(before.history.find(original => original.id === record.id) ?? record) : record);
}
