import {applySurgeGreaseSave,greasePositionSelection,greaseIdentifySelection,queueGreaseEvent,resolveGreasePosition} from './surge-grease.js';
import {resolveConfusionMovement} from './confusion-movement.js';
import {selfConfusionActive,captureSelfConfusionSave} from './self-confusion.js';
import {confusionTurnSelection,confusionAppliedSelection,confusionMoveSelection} from './confusion-turn-state.js';
import {resolveConfusionTurn} from './confusion-turn.js';
import {surgeSightTargetAvailable} from './surge-sight-target.js';
import { houndsAffectingTarget } from './hound-state.js';
import { glamourSaveDisadvantage } from './bard-glamour.js';
import { z } from 'zod';
import type { CharacterRuntimeState } from './character-runtime.js';
import { CharacterRuntimeError } from './character-runtime.js';
import type { CombatState, RollRecord } from './combat.js';
import { naturalSaveOutcome } from './d20-outcome.js';
import { setConcentration } from './concentration.js';
import type { CharacterRecord } from './character-document.js';
import type { SpellData } from '../src/engine/types.js';
import { isSpellAreaActive, type SpellCastRecord } from './spell-cast-state.js';
import { spellDamageMatchesSave } from './spell-roll-state.js';
import { spellDamageStages } from './spell-damage-stages.js';
import { rollPrismaticRays } from './prismatic-spray.js';
import { symbolEffects, symbolEventSchema } from './spell-symbol.js';
import { glyphCaster, glyphSaveTarget } from './spell-glyph-state.js';
import type { SpellWard } from './spell-ward-state.js';
import { repeatedSpellSaveIssue, SAVE_ABILITIES, recordedSpellSaveDamageRule, spellSaveDamageGroupSchema, spellSaveSessionSchema, type SpellSaveSession, type SpellTargetSave, type SpellTargetsChoice } from './spell-save-state.js';
import { availableSaveTriggers, recordSaveTrigger, spellSaveAbilities, spellSaveTriggers } from './spell-save-triggers.js';
import { saveMetamagicErrors, spellCastingSaveDC, spellSavingThrow, spellTargetsError } from './spell-save-rules.js';
import { keepRealityBreakOpen, realityBreakAffects, realityBreakDestinationSelection, realityBreakSkipSaveSelection, realityBreakTurnSelection, resolveRealityBreak } from './spell-reality-break.js';
import { nathairControls, nathairMischiefId, nathairPulseSelection, nathairTargetSelection, resolveNathair } from './spell-nathair-mischief.js';

const reference = { castId: z.string().uuid(), index: z.number().int().min(0).max(39) };
const currentSave = { ...reference, saveId: z.string().min(1).max(160) };
export const spellSaveSelectionSchemas = [
  greasePositionSelection,greaseIdentifySelection,confusionTurnSelection,confusionAppliedSelection,confusionMoveSelection,
  realityBreakTurnSelection, realityBreakDestinationSelection, realityBreakSkipSaveSelection,
  nathairPulseSelection, nathairTargetSelection,
  z.object({ ability: z.literal('spell-symbol-activate'), castId: z.string().uuid(), triggerOccurred: z.literal(true) }),
  z.object({ ability: z.literal('spell-symbol-end'), castId: z.string().uuid(), reason: z.enum(['elapsed', 'dispelled', 'moved']), confirmed: z.literal(true) }),
  z.object({ ability: z.literal('spell-void-escape'), ...reference, attempt: z.number().int().positive(),
    helper: z.string().trim().max(100).default(''), actionConfirmed: z.literal(true),
    mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'), bonus: z.number().int().min(-100).max(100).default(0) }),
  z.object({ ability: z.literal('spell-target-save'), ...reference, number: z.number().int().min(1),
    saveAbility: z.enum(SAVE_ABILITIES), result: z.enum(['roll', 'passed', 'failed', 'immune']),
    tableTarget: z.string().trim().min(1).max(100).optional(),
    targetNotCharmer: z.boolean().default(false),
    symbolEvent: symbolEventSchema.optional(),
    areaPulse: z.number().int().positive().optional(),
    trigger: z.string().trim().min(1).max(40).optional(), triggerConfirmed: z.boolean().default(false),
    advantage: z.boolean().default(false), disadvantage: z.boolean().default(false), bonus: z.number().int().min(-100).max(100).default(0),
    rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(), resolvedWithRequiredMode: z.boolean().default(false), note: z.string().trim().max(500).default('') }),
  z.object({ ability: z.literal('spell-save-damage'), ...currentSave, mode: z.enum(['base', 'final']),
    sourceRoll: z.object({ id: z.string().uuid(), revision: z.number().int().min(1) }).optional(),
    groups: z.array(spellSaveDamageGroupSchema).min(1).max(13), damageUsesThisSave: z.literal(true) }),
  z.object({ ability: z.literal('spell-save-applied'), ...currentSave, note: z.string().trim().max(500).default('') }),
  z.object({ ability: z.literal('spell-save-add-target'), selfTarget:z.boolean().default(false), castId: z.string().uuid(), name: z.string().trim().min(1).max(100), eligibleTarget: z.literal(true) }),
  z.object({ ability: z.literal('close-spell-saves'), castId: z.string().uuid(), resolvedOrCancelled: z.literal(true) }),
] as const;
const selectionSchema = z.discriminatedUnion('ability', spellSaveSelectionSchemas);
export type SpellSaveSelection = z.input<typeof selectionSchema>;
export const spellSaveFollowups = spellSaveSelectionSchemas.map((schema) => schema.shape.ability.value);
export const isSpellSaveSelection = (selection: { ability: string }): selection is SpellSaveSelection => spellSaveFollowups.some((key) => key === selection.ability);
function fail(message: string): never { throw new CharacterRuntimeError(message); }
function emptySave(session: SpellSaveSession, index: number, id: string, turn: number): SpellTargetSave {
  const target = session.targets[index];
  return { id, number: target.saves.length ? target.saves.at(-1)!.number + 1 : 1, at: new Date().toISOString(), turn,
    ability: session.profile.ability, result: 'passed', metamagic: null, mode: 'normal', dice: [], bonus: 0, total: null,
    manual: false, damage: null, applied: false, note: '' };
}

/** Complete tabletop results after their rolls, without applying damage or closing rerolls. */
export function completeTabletopSpellResults(combat: CombatState, castId?: string) {
  for (const session of combat.classState.spellSaves) {
    if (castId !== undefined && session.cast.id !== castId) continue;
    if (session.ward) {
      const {ward} = session;
      if (ward.kind === 'cordon-of-arrows' && ward.pending) {
        const {index, saveId, dealt} = ward.pending;
        const save = session.targets[index]?.saves.find(row => row.id === saveId);
        if (save) {
          save.applied = true;
          if (ward.latest) ward.latest.damage = dealt;
          ward.pending = undefined;
        }
      }
      continue;
    }
    const rolls = combat.classState.spellRolls.find(entry => entry.cast.id === session.cast.id);
    const damage = rolls?.instances.flatMap(instance => instance.damage ? [instance.damage] : []) ?? [];
    const stages = spellDamageStages(session.cast, 1, 0, session);
    for (const target of session.targets) {
      const turn = target.realityBreak;
      if (turn?.damageId && damage.some(roll => roll.id === turn.damageId && roll.stage?.save?.trigger !== 'break-rift'))
        turn.damageApplied = true;
      for (const save of target.saves) {
        if (save.applied) continue;
        const rift = save.trigger === 'break-rift' && turn?.riftSaveId === save.id ? turn : undefined;
        const rule = recordedSpellSaveDamageRule(session, save);
        const matchingStage = save.trigger && stages.some(stage =>
          stage.save && stage.save.trigger === save.trigger && stage.save.ability === save.ability &&
          (!stage.save.outcome || stage.save.outcome === save.result));
        const requiresRoll = !!rule && save.result !== 'immune' &&
          (save.result !== 'passed' || rule.success !== 'none') &&
          (rift || !!save.prismatic || !!save.symbolEvent || !!session.cast.glyphRuneType || matchingStage);
        if (requiresRoll && !save.damage && !damage.some(roll =>
          !!roll.stage && spellDamageMatchesSave(roll, save, target.name) &&
          (!rift || roll.id === rift.damageId && roll.stage.save?.id === save.id) &&
          (!save.prismatic || roll.stage.prismatic) &&
          (!save.symbolEvent || roll.stage.symbolEvent === save.symbolEvent) &&
          (!session.cast.glyphRuneType || roll.stage.group === 'runes'))) continue;
        save.applied = true;
        if (rift) rift.damageApplied = true;
      }
    }
    if (session.cast.spellId === 'reality-break' && combat.concentrationCastId === session.cast.id &&
      session.targets.every(target => target.saves.length && target.saves.every(save => save.applied) && !realityBreakAffects(target)))
      setConcentration(combat, '');
  }
}

export function openSpellSaves(character: CharacterRecord, combat: CombatState, spell: SpellData, cast: SpellCastRecord, choice?: SpellTargetsChoice, allowEmptyArea = false, ward?: SpellWard) {
  const error = cast.glyphRelease || cast.glyphRuneType || allowEmptyArea && choice?.targets.length === 0 ? null : spellTargetsError(character, spell, cast.metamagic ?? undefined, choice);
  if (error) fail(saveMetamagicErrors[error][1]);
  if (!choice && !cast.symbol && cast.spellId !== nathairMischiefId) return;
  if (!choice) choice = {targets: [], eligibleTargets: true, carefulSavesNow: false, targetNotCharmer: false};
  if(choice.targets.some(target=>target.surgeSight&&!surgeSightTargetAvailable(character,combat,target.surgeSight,target.name)))fail('The referenced surge sight must still be active and you must be able to see');
  const profile = spellSavingThrow(spell), dc = glyphCaster(cast) ?? spellCastingSaveDC(character, cast.castingClass);
  if (!profile) return; // Validated visual-only targets do not create a saving throw.
  if (!dc) fail('Choose an available casting class to determine this spell’s save DC');
  const symbol = cast.symbol && symbolEffects[cast.symbol.effect];
  const session = spellSaveSessionSchema.parse({ cast, profile: { ...profile, ...dc, dc: profile.fixedDc ?? dc.dc,
    ...(symbol ? {ability: symbol.ability, abilities: [symbol.ability], hasDamage: cast.symbol?.effect === 'death',
      success: cast.symbol?.effect === 'death' ? 'half' : 'none'} : {}) },
    symbolArea: symbol ? {phase: 'inscribed'} : undefined, triggerVariant: cast.symbol?.effect, ward,
    targets: choice.targets.map((target) => ({ name: target.name.trim(), surgeSightSourceId:target.surgeSight?.sourceId,surgeVisual:target.visual??target.surgeSight?.visual, metamagic: target.metamagic ? cast.metamagic : null, savesMade: 0, saves: [] })) });
  session.targets.forEach((target, index) => {
    if (ward || target.metamagic !== 'careful' || spellSaveTriggers(cast.spellId).length) return;
    target.saves.push({ ...emptySave(session, index, `${cast.id}:${index}:1`, cast.turn), metamagic: 'careful' });
    target.savesMade = 1;
  });
  combat.classState.spellSaves.push(session);
}
export function spellTargetSaveMode(session: SpellSaveSession, index: number, turn: number, advantage: boolean, disadvantage: boolean, externalDisadvantage = false) {
  const target = session.targets[index];
  const metamagic = target.metamagic === 'heightened' && target.savesMade === 0 ? 'heightened'
    : target.metamagic === 'careful' && turn === session.cast.turn &&
      (session.cast.spellId !== nathairMischiefId || session.nathairPulse?.number === 1) ? 'careful' : null;
  const dis = !!session.cast.surgeSaveId || disadvantage || externalDisadvantage || metamagic === 'heightened';
  return { metamagic, mode: advantage === dis ? 'normal' : advantage ? 'advantage' : 'disadvantage' } as const;
}
export function resolveSpellSaves(character:CharacterRecord,current: CharacterRuntimeState, combat: CombatState, input: SpellSaveSelection, requestId: string, die: (sides: number) => number, wardSettlement = false) {
  const selection = selectionSchema.parse(input), session = combat.classState.spellSaves.find((entry) => entry.cast.id === selection.castId);
  if (!session) fail('This spell target record is unavailable');
  if (session.ward && !wardSettlement) fail('Use this ward’s dedicated placement, trigger or damage controls');
  if(selection.ability==='spell-grease-position'||selection.ability==='spell-grease-identify-self')return {runtime:current,name:session.cast.name,nameEn:session.cast.nameEn,...resolveGreasePosition(combat,session,selection,requestId)};
  if(selection.ability==='spell-confusion-move')return {runtime:current,name:session.cast.name,nameEn:session.cast.nameEn,...resolveConfusionMovement(character,combat,session,selection,requestId)};
  if(selection.ability==='spell-confusion-turn'||selection.ability==='spell-confusion-applied')return {runtime:current,name:session.cast.name,nameEn:session.cast.nameEn,...resolveConfusionTurn(combat,session,selection,requestId,die)};
  if (selection.ability === 'spell-reality-break-turn' || selection.ability === 'spell-reality-break-destination' || selection.ability === 'spell-reality-break-skip-save')
    return {runtime: current, name: session.cast.name, nameEn: session.cast.nameEn, ...resolveRealityBreak(combat, session, selection, requestId, die)};
  if (selection.ability === 'spell-nathair-pulse' || selection.ability === 'spell-nathair-target')
    return {runtime: current, name: session.cast.name, nameEn: session.cast.nameEn, ...resolveNathair(combat, session, selection, requestId, die)};
  let summary: string, summaryEn: string;
  if (selection.ability === 'spell-symbol-activate') {
    if (!session.cast.symbol || session.symbolArea?.phase !== 'inscribed') fail('Choose an inscribed Symbol that has not yet activated');
    session.symbolArea = {phase: 'active', seconds: 600};
    summary = '徽记已触发，60 尺光球持续 10 分钟'; summaryEn = 'Symbol triggered; the 60-foot sphere lasts 10 minutes';
  } else if (selection.ability === 'spell-symbol-end') {
    if (!session.cast.symbol || !session.symbolArea || session.symbolArea.phase === 'ended') fail('Choose a pending or active Symbol');
    if (selection.reason === 'moved' && (session.cast.symbol.medium !== 'object' || session.symbolArea.phase !== 'inscribed'))
      fail('Moving the inscribed object can break the Glyph before activation');
    if (selection.reason === 'elapsed' && session.symbolArea.phase !== 'active') fail('The Symbol’s duration starts on activation');
    session.symbolArea = {phase: 'ended', reason: selection.reason};
    summary = '徽记区域已结束'; summaryEn = 'The Symbol area has ended';
  } else if (selection.ability === 'close-spell-saves') {
    if (nathairControls(session, combat)?.canClose === false) fail('End Nathair’s Mischief and settle its pending area saves before closing');
    if (keepRealityBreakOpen(session, combat)) fail('Keep this target record until the Reality Break effect and pending results are settled');
    if (session.symbolArea && session.symbolArea.phase !== 'ended') fail('End this Symbol before closing its target record');
    if (session.symbolArea && session.targets.some(target => target.saves.some(save => !save.applied))) fail('Settle the remaining Symbol saves before closing the target record');
    if(combat.classState.sorcerer.surge?.areas?.some(a=>a.cast.id===session.cast.id&&a.cast.spellId==='grease'&&typeof a.selfTargetIndex==='number'&&a.seconds>0&&!a.ending))fail('Keep your Grease target record until the area ends so later entries and turn ends can be resolved');
    if(selfConfusionActive(combat,session.cast.id)) fail('Keep this target record open until your Confusion ends so you can resolve end-of-turn saves');
    captureSelfConfusionSave(combat,session);
    combat.classState.spellSaves = combat.classState.spellSaves.filter((entry) => entry !== session);
    summary = '已关闭目标记录，未返还法术位或术法点；目标效果按桌上规则处理';
    summaryEn = 'Closed the target record without refunding slots or sorcery points; resolve target effects using the table’s rules';
  } else if (selection.ability === 'spell-save-add-target') {
    if (session.cast.spellId === nathairMischiefId) fail('Register this creature for the current Mischievous Surge');
    if (session.glyphEffectEnded) fail('The stored glyph effect has ended');
    if (session.cast.spellId === 'ravenous-void' && !isSpellAreaActive(session, combat)) fail('Ravenous Void has ended');
    if (session.cast.spellId === 'reality-break') fail('Use the original Reality Break target');
    if (glyphSaveTarget(session.cast) || session.cast.glyphRuneType) fail('Keep the creatures affected when the glyph triggered');
    if (session.symbolArea && session.symbolArea.phase !== 'active') fail('Only an active Symbol can affect targets');
    const area=combat.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='grease');
    if(selection.selfTarget&&(!area||area.seconds<=0||area.ending||typeof area.selfTargetIndex==='number'))fail('Add yourself only to an active surge Grease area without an existing self target');
    const targetName=selection.selfTarget?character.name:selection.name;
    if (session.cast.twinTargets) fail('Twinned Spell is limited to its two original targets');
    if (session.profile.selfOnly) fail('This spell only makes its caster save');
    if (session.targets.length >= 40) fail('This spell target record is full');
    if (session.targets.some((target) => target.name.toLowerCase() === targetName.toLowerCase())) fail('Choose each target only once');
    if(selection.selfTarget&&area){area.selfTargetIndex=session.targets.length;area.greaseSelf={inside:true,events:[]};queueGreaseEvent(area,requestId,'entered',combat.classState.turn);}
    session.targets.push({ name: targetName, metamagic: null, savesMade: 0, saves: [] });
    summary = `已添加 ${targetName}，不追加超魔或施法费用`; summaryEn = `Added ${targetName}; no additional Metamagic or casting costs`;
  } else {
    const target = session.targets[selection.index];
    if (!target) fail('This spell target is unavailable');
    if (selection.ability === 'spell-void-escape') {
      if (session.cast.spellId !== 'ravenous-void' || !isSpellAreaActive(session, combat)) fail('Escape requires an active Ravenous Void');
      if (selection.attempt !== (target.voidEscape?.attempt ?? 0) + 1) fail('This escape attempt was already resolved; refresh its result');
      const helper = selection.helper || target.name;
      const count = selection.mode === 'normal' ? 1 : 2;
      const dice = Array.from({length: count}, () => die(20));
      if (dice.some(value => !Number.isInteger(value) || value < 1 || value > 20)) fail('Invalid d20 result');
      const total = (selection.mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)) + selection.bonus;
      const passed = total >= session.profile.dc;
      target.voidEscape = { attempt: selection.attempt, helper, total, passed };
      const record: RollRecord = { id: requestId, sourceActionId: 'spell:ravenous-void', spellLevel: session.cast.castLevel,
        name: '饕餮虚空 · 挣脱束缚', nameEn: 'Ravenous Void · Escape restraint', target: target.name,
        at: new Date().toISOString(), kind: 'damage', purpose: 'check', mode: selection.mode, critical: false, manual: false,
        formula: `${count}d20 ${selection.bonus >= 0 ? '+' : '−'} ${Math.abs(selection.bonus)}`, total,
        rows: [{ name: '力量检定', nameEn: 'Strength check', damageType: '', dice, bonus: selection.bonus, total }] };
      combat.history = [record, ...combat.history].slice(0, 20);
      summary = `${helper}：力量检定 ${total} 对 DC ${session.profile.dc}；${target.name}${passed ? '解除束缚' : '仍受束缚'}`;
      summaryEn = `${helper}: Strength check ${total} vs DC ${session.profile.dc}; ${target.name} ${passed ? 'is freed from restraint' : 'remains restrained'}`;
    } else if (selection.ability === 'spell-target-save') {
      if (session.cast.spellId === nathairMischiefId && (!session.nathairPulse || selection.areaPulse !== session.nathairPulse.number))
        fail('Choose the current Mischievous Surge before resolving a save');
      if (session.cast.spellId === 'ravenous-void' && !isSpellAreaActive(session, combat)) fail('Ravenous Void has ended');
      if (session.glyphEffectEnded && session.cast.glyphRelease?.placement && !['reality-break', nathairMischiefId].includes(session.cast.spellId)) fail('The stored glyph effect has ended');
      if (session.symbolArea) {
        if (session.symbolArea.phase !== 'active') fail('Only an active Symbol can affect targets');
        if (!selection.symbolEvent || !selection.triggerConfirmed) fail('Confirm when the target was in the Symbol sphere');
        if (selection.symbolEvent === 'activation' && target.saves.length) fail('Record the effect at activation before this target’s later entries or turns');
      } else if (selection.symbolEvent) fail('This event is only for a recorded Symbol');
      const twinAttack = session.cast.twinTargets && combat.classState.spellRolls.find(entry => entry.cast.id === session.cast.id && entry.profile.kind === 'attack');
      if (twinAttack && !['hit', 'critical'].includes(twinAttack.instances[selection.index]?.outcome)) fail('Confirm this twin target was hit before resolving its spell save');
      const expected = target.saves.length ? target.saves.at(-1)!.number + 1 : 1;
      if (selection.number !== expected) fail('This saving throw was already resolved; refresh its result');
      if (!spellSaveAbilities(session.cast.spellId, session.profile.abilities).includes(selection.saveAbility)) fail('Choose a saving throw required by this spell');
      if (target.saves.some((save) => !save.applied)) fail('Apply the previous target result before resolving another save');
      if(target.saves.length>0){
        const issue=repeatedSpellSaveIssue(session,selection.index,combat);
        if(issue==='single-save')fail(`Each target saves only once against this ${session.cast.nameEn}`);
        if(issue==='target-ended')fail(`${session.cast.nameEn} already ended or never affected this target`);
        if(issue==='grease-trigger-needed'||issue==='grease-position-needed')fail('Record your Grease position and an actual entry or own turn ending before another save');
        if(issue==='self-turn-save')fail('Repeat your Confusion save once after ending your own turn');
        if(issue==='area-ended')fail(session.cast.spellId === 'reality-break' ? 'Reality Break has ended' : 'This surge spell has ended; no new follow-up save is due');
      }
      const phaseOptions = availableSaveTriggers(session, selection.index);
      const matching = phaseOptions.filter(phase => phase.ability === selection.saveAbility);
      const phase = selection.trigger ? matching.find(phase => phase.id === selection.trigger)
        : matching.length === 1 ? matching[0] : undefined;
      if (spellSaveTriggers(session.cast.spellId).length && !phase) fail('Choose an available spell trigger with its required saving throw');
      if (session.cast.spellId === 'reality-break' && phase?.id !== 'break-rift' && !isSpellAreaActive(session, combat)) fail('Reality Break has ended');
      if (selection.trigger && (!phase || !selection.triggerConfirmed)) fail('Confirm the selected spell trigger occurred');
      const save = emptySave(session, selection.index, requestId, combat.classState.turn);
      if (selection.symbolEvent) save.symbolEvent = selection.symbolEvent;
      const houndIds = houndsAffectingTarget(combat, target.name);
      const required = spellTargetSaveMode(session, selection.index, save.turn, selection.advantage, selection.disadvantage,
        houndIds.length > 0 || glamourSaveDisadvantage(combat, target.name));
      save.ability = selection.saveAbility; save.mode = required.mode; save.metamagic = required.metamagic; save.note = selection.note;
      if (houndIds.length > 0 && selection.result !== 'immune' && required.metamagic !== 'careful')
        save.houndIds = houndIds;
      if (selection.result === 'immune') {
        if (selection.rolls) fail('An immune target does not roll a saving throw');
        save.result = 'immune'; save.metamagic = null; save.manual = true;
      } else if (required.metamagic === 'careful') {
        if (selection.result === 'failed' || selection.rolls) fail('Careful Spell automatically succeeds on this casting-turn save');
        save.result = 'passed';
      } else if (selection.result === 'roll') {
        const count = required.mode === 'normal' ? 1 : 2;
        if (selection.rolls && selection.rolls.length !== count) fail(`Enter ${count} d20 results for this saving throw`);
        save.dice = selection.rolls ?? Array.from({ length: count }, () => die(20));
        if (save.dice.some((value) => !Number.isInteger(value) || value < 1 || value > 20)) fail('Invalid d20 result');
        save.bonus = selection.bonus; save.total = (required.mode === 'disadvantage' ? Math.min(...save.dice) : Math.max(...save.dice)) + save.bonus;
        save.result = naturalSaveOutcome(save.dice, required.mode) ?? (save.total >= session.profile.dc ? 'passed' : 'failed');
        save.manual = !!selection.rolls;
        const record: RollRecord = { id: requestId, sourceActionId: `spell:${session.cast.spellId}`, spellLevel: session.cast.castLevel,
          name: `${session.cast.name} · ${target.name}`, nameEn: `${session.cast.nameEn} · ${target.name}`, at: save.at, kind: 'damage', purpose: 'save',
          mode: required.mode, tableNaturalSave: true, critical: false, manual: save.manual, formula: `${count}d20 ${save.bonus >= 0 ? '+' : '−'} ${Math.abs(save.bonus)}`, total: save.total,
          rows: [{ name: '目标豁免', nameEn: 'Target save', damageType: '', dice: save.dice, bonus: save.bonus, total: save.total }] };
        combat.history = [record, ...combat.history].slice(0, 20);
      } else {
        if (selection.rolls) fail('Choose roll to enter physical dice');
        if (required.mode !== 'normal' && !selection.resolvedWithRequiredMode) fail('Confirm the external save used the required advantage or disadvantage');
        save.result = selection.result; save.manual = true;
      }
      if (phase) {
        save.trigger = phase.id;
        if (session.cast.spellId === nathairMischiefId) {
          save.nathairPulseNumber = session.nathairPulse!.number;
          if (phase.id === 'giggling' && save.result === 'failed') save.nathairDirection = z.number().int().min(1).max(8).parse(die(8));
        }
        if (target.realityBreak && phase.id === 'break-rift') target.realityBreak.riftSaveId = save.id;
        if (target.realityBreak && phase.id === 'break-repeat') target.realityBreak.endSaveId = save.id;
        if (session.cast.spellId === 'prismatic-spray' && phase.id === 'rays' && save.result !== 'immune') save.prismatic = rollPrismaticRays(die);
        recordSaveTrigger(session, selection.index, save, phase);
      }
      if (save.result !== 'immune') target.savesMade++;
      target.saves = [...target.saves.filter((entry) => !entry.applied), ...target.saves.filter((entry) => entry.applied).slice(-39), save].sort((a, b) => a.number - b.number);
      applySurgeGreaseSave(character,combat,session,selection.index,save);
      captureSelfConfusionSave(combat,session,selection.index);
      summary = `${target.name}：第 ${save.number} 次豁免${save.result === 'passed' ? '成功' : save.result === 'failed' ? '失败' : '不受影响'}${save.metamagic === 'heightened' ? '；首次豁免升阶已结算' : save.metamagic === 'careful' ? '；谨慎自动成功' : ''}；在目标卡落实`;
      summaryEn = `${target.name}: save ${save.number} ${save.result}${save.metamagic === 'heightened' ? '; first-save Heightened Spell resolved' : save.metamagic === 'careful' ? '; Careful Spell automatic success' : ''}; apply on the target sheet`;
    } else {
      const save = target.saves.find((entry) => entry.id === selection.saveId);
      if (!save || save.applied) fail('This target result is no longer pending');
      if (selection.ability === 'spell-save-damage') {
        const sourceSession = combat.classState.spellRolls.find(entry => entry.cast.id === session.cast.id);
        const sourceInstance = selection.sourceRoll ? sourceSession?.instances.find(entry => entry.damage?.id === selection.sourceRoll!.id) : null;
        const sourceDamage = sourceInstance?.damage;
        if (save.trigger === 'break-rift' && (!sourceDamage || sourceDamage.id !== target.realityBreak?.damageId || sourceDamage.stage?.save?.id !== save.id))
          fail('Choose the rolled damage belonging to this Reality Break rift save');
        if (session.cast.glyphRuneType && sourceDamage?.stage?.group !== 'runes') fail('Choose the rolled damage from the triggered runes');
        if (save.prismatic && (!sourceDamage?.stage?.prismatic || sourceDamage.stage.save?.id !== save.id)) fail('Choose the rolled rays belonging to this Prismatic Spray target');
        if (save.symbolEvent && sourceDamage?.stage?.symbolEvent !== save.symbolEvent) fail('Choose the rolled damage belonging to this Symbol event');
        if (sourceDamage && !spellDamageMatchesSave(sourceDamage, save, target.name)) fail('This damage phase belongs to a different saving throw or target');
        if (sourceDamage?.stage && target.saves.some(entry => entry.id !== save.id && entry.damage?.sourceRoll?.id === sourceDamage.id)) fail('This phase was already used for another save by the same target');
        const baseRule = recordedSpellSaveDamageRule(session, save);
        if (!baseRule) fail('This spell has no damage to assign to this saving throw');
        const damageRule = sourceDamage?.stage?.save ? { success: sourceDamage.stage.save.success, requiresFinal: false } : baseRule;
        if (save.damage) fail('Damage was already recorded for this saving throw');
        if (save.result === 'immune') fail('An unaffected target takes no damage from this spell');
        if (selection.mode === 'base' && damageRule.requiresFinal) fail('Use final damage for a different saving throw in this spell');
        if (selection.mode === 'base' && save.result === 'passed' && damageRule.success === 'other') fail('This spell has a special success effect; enter final damage');
        if (selection.mode === 'final' && selection.groups.some((group) => group.resistant || group.vulnerable || group.immune)) fail('Final damage already includes its reductions');
        if (new Set(selection.groups.map((group) => group.type)).size !== selection.groups.length) fail('Combine damage of the same type before applying reductions');
        if (!selection.sourceRoll && session.cast.damageConversion && selection.groups.some((group) => group.type === session.cast.damageConversion!.from)) fail('Use this cast’s transmuted damage type before target reductions');
        if (session.cast.twinTargets && sourceInstance && sourceSession?.profile.kind !== 'save' && sourceInstance.target !== target.name) fail('This damage belongs to the other twin target');
        if (selection.sourceRoll) {
          if (!sourceDamage || sourceDamage.revision !== selection.sourceRoll.revision || selection.mode !== 'base') fail('Choose the current damage result from this same cast before reductions');
          const totals = new Map<string, number>();
          sourceDamage.parts.forEach((part) => totals.set(part.type, (totals.get(part.type) ?? 0) + part.total));
          if (selection.groups.length !== totals.size || selection.groups.some((group) => totals.get(group.type) !== group.amount)) fail('Use the exact typed damage from the selected spell roll');
        }
        const groups = selection.groups.map((group) => {
          const reduce = (amount: number) => {
            if (group.immune) return 0;
            const saved = save.result === 'passed' && damageRule.success !== 'full'
              ? damageRule.success === 'half' ? Math.floor(amount / 2) : 0 : amount;
            return Math.floor(saved / (group.resistant ? 2 : 1)) * (group.vulnerable ? 2 : 1);
          };
          const total = selection.mode === 'final' ? group.amount : sourceDamage?.stage?.prismatic
            ? sourceDamage.parts.filter(part => part.type === group.type).reduce((sum, part) => sum + reduce(part.total), 0)
            : reduce(group.amount);
          return { ...group, total };
        });
        save.damage = { mode: selection.mode, sourceRoll: selection.sourceRoll, groups, total: groups.reduce((sum, group) => sum + group.total, 0) };
        if (sourceDamage) sourceDamage.locked = true;
        summary = `${target.name}：本次豁免后伤害 ${save.damage.total}，在目标卡落实`;
        summaryEn = `${target.name}: ${save.damage.total} damage after this save; apply on the target sheet`;
      } else {
        if (session.cast.glyphRuneType && save.result !== 'immune' && !save.damage) fail('Record the rune damage before applying the saving throw');
        if (save.prismatic && !save.damage && recordedSpellSaveDamageRule(session, save)) fail('Record this target’s ray damage before applying the save result');
        if (save.symbolEvent && save.result !== 'immune' && !save.damage && recordedSpellSaveDamageRule(session, save)) fail('Record this target’s Symbol damage before applying the save result');
        if (save.trigger === 'break-rift' && target.realityBreak?.riftSaveId === save.id) {
          if (save.result !== 'immune' && !save.damage) fail('Record this target’s rift damage before applying the save result');
          target.realityBreak.damageApplied = true;
        }
        if ((save.prismatic || save.symbolEvent && save.symbolEvent !== 'activation' || save.trigger === 'break-rift') && save.damage?.sourceRoll) {
          const rolls = combat.classState.spellRolls.find(entry => entry.cast.id === session.cast.id);
          const damage = rolls?.instances.find(entry => entry.damage?.id === save.damage?.sourceRoll?.id)?.damage;
          if (damage) damage.applied = true;
        }
        save.applied = true;
        if (session.cast.spellId === 'reality-break' && combat.concentrationCastId === session.cast.id &&
          session.targets.every(row => row.saves.length && row.saves.every(entry => entry.applied) && !realityBreakAffects(row)))
          setConcentration(combat, '');
        if (selection.note) save.note = selection.note;
        summary = `${target.name}：第 ${save.number} 次豁免结果已在目标卡处理`;
        summaryEn = `${target.name}: save ${save.number} result applied on the target sheet`;
      }
    }
  }
  return { runtime: current, name: session.cast.name, nameEn: session.cast.nameEn, summary, summaryEn };
}
