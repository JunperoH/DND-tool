import {applySurgeGreaseSave,greasePositionSelection,greaseIdentifySelection,queueGreaseEvent,resolveGreasePosition} from './surge-grease.js';
import {resolveConfusionMovement} from './confusion-movement.js';
import {selfConfusionActive,captureSelfConfusionSave} from './self-confusion.js';
import {confusionTurnSelection,confusionAppliedSelection,confusionMoveSelection} from './confusion-turn-state.js';
import {resolveConfusionTurn} from './confusion-turn.js';
import {surgeSightTargetAvailable} from './surge-sight-target.js';
import {houndSaveDisadvantage,houndsAffectingTarget} from './hound-state.js';
import { z } from 'zod';
import type { CharacterRuntimeState } from './character-runtime.js';
import { CharacterRuntimeError } from './character-runtime.js';
import type { CombatState, RollRecord } from './combat.js';
import type { CharacterRecord } from './character-document.js';
import type { SpellData } from '../src/engine/types.js';
import type { SpellCastRecord } from './spell-cast-state.js';
import { spellDamageMatchesSave } from './spell-roll-state.js';
import { repeatedSpellSaveIssue, SAVE_ABILITIES, spellSaveDamageRule, spellSaveDamageGroupSchema, spellSaveSessionSchema, type SpellSaveSession, type SpellTargetSave, type SpellTargetsChoice } from './spell-save-state.js';
import { saveMetamagicErrors, spellCastingSaveDC, spellSavingThrow, spellTargetsError } from './spell-save-rules.js';

const reference = { castId: z.string().uuid(), index: z.number().int().min(0).max(39) };
const currentSave = { ...reference, saveId: z.string().min(1).max(160) };
export const spellSaveSelectionSchemas = [
  greasePositionSelection,greaseIdentifySelection,confusionTurnSelection,confusionAppliedSelection,confusionMoveSelection,
  z.object({ ability: z.literal('spell-target-save'), ...reference, number: z.number().int().min(1),
    saveAbility: z.enum(SAVE_ABILITIES), result: z.enum(['roll', 'passed', 'failed', 'immune']),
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
export function openSpellSaves(character: CharacterRecord, combat: CombatState, spell: SpellData, cast: SpellCastRecord, choice?: SpellTargetsChoice, allowEmptyArea = false) {
  const error = allowEmptyArea && choice?.targets.length === 0 ? null : spellTargetsError(character, spell, cast.metamagic ?? undefined, choice);
  if (error) fail(saveMetamagicErrors[error][1]);
  if (!choice) return;
  if(choice.targets.some(target=>target.surgeSight&&!surgeSightTargetAvailable(character,combat,target.surgeSight,target.name)))fail('The referenced surge sight must still be active and you must be able to see');
  const profile = spellSavingThrow(spell), dc = spellCastingSaveDC(character, cast.castingClass);
  if (!profile) return; // Validated visual-only targets do not create a saving throw.
  if (!dc) fail('Choose an available casting class to determine this spell’s save DC');
  if (combat.classState.spellSaves.length >= 40) fail('Close older spell target records before opening another');
  const session = spellSaveSessionSchema.parse({ cast, profile: { ...profile, ...dc, dc: profile.fixedDc ?? dc.dc },
    targets: choice.targets.map((target) => ({ name: target.name.trim(), surgeSightSourceId:target.surgeSight?.sourceId,surgeVisual:target.visual??target.surgeSight?.visual, metamagic: target.metamagic ? cast.metamagic : null, savesMade: 0, saves: [] })) });
  session.targets.forEach((target, index) => {
    if (target.metamagic !== 'careful') return;
    target.saves.push({ ...emptySave(session, index, `${cast.id}:${index}:1`, cast.turn), metamagic: 'careful' });
    target.savesMade = 1;
  });
  combat.classState.spellSaves.push(session);
}
export function spellTargetSaveMode(session: SpellSaveSession, index: number, turn: number, advantage: boolean, disadvantage: boolean, hound = false) {
  const target = session.targets[index];
  const metamagic = target.metamagic === 'heightened' && target.savesMade === 0 ? 'heightened'
    : target.metamagic === 'careful' && turn === session.cast.turn ? 'careful' : null;
  const dis = !!session.cast.surgeSaveId || disadvantage || hound || metamagic === 'heightened';
  return { metamagic, mode: advantage === dis ? 'normal' : advantage ? 'advantage' : 'disadvantage' } as const;
}
export function resolveSpellSaves(character:CharacterRecord,current: CharacterRuntimeState, combat: CombatState, input: SpellSaveSelection, requestId: string, die: (sides: number) => number) {
  const selection = selectionSchema.parse(input), session = combat.classState.spellSaves.find((entry) => entry.cast.id === selection.castId);
  if (!session) fail('This spell target record is unavailable');
  if(selection.ability==='spell-grease-position'||selection.ability==='spell-grease-identify-self')return {runtime:current,name:session.cast.name,nameEn:session.cast.nameEn,...resolveGreasePosition(combat,session,selection,requestId)};
  if(selection.ability==='spell-confusion-move')return {runtime:current,name:session.cast.name,nameEn:session.cast.nameEn,...resolveConfusionMovement(character,combat,session,selection,requestId)};
  if(selection.ability==='spell-confusion-turn'||selection.ability==='spell-confusion-applied')return {runtime:current,name:session.cast.name,nameEn:session.cast.nameEn,...resolveConfusionTurn(combat,session,selection,requestId,die)};
  let summary: string, summaryEn: string;
  if (selection.ability === 'close-spell-saves') {
    if(combat.classState.sorcerer.surge?.areas?.some(a=>a.cast.id===session.cast.id&&a.cast.spellId==='grease'&&typeof a.selfTargetIndex==='number'&&a.seconds>0&&!a.ending))fail('Keep your Grease target record until the area ends so later entries and turn ends can be resolved');
    if(selfConfusionActive(combat,session.cast.id)) fail('Keep this target record open until your Confusion ends so you can resolve end-of-turn saves');
    captureSelfConfusionSave(combat,session);
    combat.classState.spellSaves = combat.classState.spellSaves.filter((entry) => entry !== session);
    summary = '已关闭目标记录，未返还法术位或术法点；目标效果按桌上规则处理';
    summaryEn = 'Closed the target record without refunding slots or sorcery points; resolve target effects using the table’s rules';
  } else if (selection.ability === 'spell-save-add-target') {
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
    if (selection.ability === 'spell-target-save') {
      const twinAttack = session.cast.twinTargets && combat.classState.spellRolls.find(entry => entry.cast.id === session.cast.id && entry.profile.kind === 'attack');
      if (twinAttack && !['hit', 'critical'].includes(twinAttack.instances[selection.index]?.outcome)) fail('Confirm this twin target was hit before resolving its spell save');
      const expected = target.saves.length ? target.saves.at(-1)!.number + 1 : 1;
      if (selection.number !== expected) fail('This saving throw was already resolved; refresh its result');
      if (!session.profile.abilities.includes(selection.saveAbility)) fail('Choose a saving throw required by this spell');
      if (target.saves.some((save) => !save.applied)) fail('Apply the previous target result before resolving another save');
      if(target.saves.length>0){
        const issue=repeatedSpellSaveIssue(session,selection.index,combat);
        if(issue==='single-save')fail('Each target saves only once against this Fireball');
        if(issue==='target-ended')fail('Confusion already ended or never affected this target');
        if(issue==='grease-trigger-needed'||issue==='grease-position-needed')fail('Record your Grease position and an actual entry or own turn ending before another save');
        if(issue==='self-turn-save')fail('Repeat your Confusion save once after ending your own turn');
        if(issue==='area-ended')fail('This surge spell has ended; no new follow-up save is due');
      }
      const save = emptySave(session, selection.index, requestId, combat.classState.turn);
      const required = spellTargetSaveMode(session, selection.index, save.turn, selection.advantage, selection.disadvantage, houndSaveDisadvantage(combat,target.name));
      save.ability = selection.saveAbility; save.mode = required.mode; save.metamagic = required.metamagic; save.note = selection.note;save.houndIds=houndSaveDisadvantage(combat,target.name)?houndsAffectingTarget(combat,target.name):undefined;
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
        save.result = save.total >= session.profile.dc ? 'passed' : 'failed'; save.manual = !!selection.rolls;
        const record: RollRecord = { id: requestId, sourceActionId: `spell:${session.cast.spellId}`, spellLevel: session.cast.castLevel,
          name: `${session.cast.name} · ${target.name}`, nameEn: `${session.cast.nameEn} · ${target.name}`, at: save.at, kind: 'damage', purpose: 'save',
          mode: required.mode, critical: false, manual: save.manual, formula: `${count}d20 ${save.bonus >= 0 ? '+' : '−'} ${Math.abs(save.bonus)}`, total: save.total,
          rows: [{ name: '目标豁免', nameEn: 'Target save', damageType: '', dice: save.dice, bonus: save.bonus, total: save.total }] };
        combat.history = [record, ...combat.history].slice(0, 20);
      } else {
        if (selection.rolls) fail('Choose roll to enter physical dice');
        if (required.mode !== 'normal' && !selection.resolvedWithRequiredMode) fail('Confirm the external save used the required advantage or disadvantage');
        save.result = selection.result; save.manual = true;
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
        if (sourceDamage && !spellDamageMatchesSave(sourceDamage, save.ability, target.name, save.result, save.number)) fail('This damage phase belongs to a different saving throw or target');
        if (sourceDamage?.stage && target.saves.some(entry => entry.id !== save.id && entry.damage?.sourceRoll?.id === sourceDamage.id)) fail('This phase was already used for another save by the same target');
        const baseRule = spellSaveDamageRule(session.profile, save.ability, save.number);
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
          let total = group.amount;
          if (selection.mode === 'base') {
            if (save.result === 'passed' && damageRule.success !== 'full') total = damageRule.success === 'half' ? Math.floor(total / 2) : 0;
            if (group.immune) total = 0;
            else { if (group.resistant) total = Math.floor(total / 2); if (group.vulnerable) total *= 2; }
          }
          return { ...group, total };
        });
        save.damage = { mode: selection.mode, sourceRoll: selection.sourceRoll, groups, total: groups.reduce((sum, group) => sum + group.total, 0) };
        if (sourceDamage) sourceDamage.locked = true;
        summary = `${target.name}：本次豁免后伤害 ${save.damage.total}，在目标卡落实`;
        summaryEn = `${target.name}: ${save.damage.total} damage after this save; apply on the target sheet`;
      } else {
        save.applied = true; if (selection.note) save.note = selection.note;save.houndIds=houndSaveDisadvantage(combat,target.name)?houndsAffectingTarget(combat,target.name):undefined;
        summary = `${target.name}：第 ${save.number} 次豁免结果已在目标卡处理`;
        summaryEn = `${target.name}: save ${save.number} result applied on the target sheet`;
      }
    }
  }
  return { runtime: current, name: session.cast.name, nameEn: session.cast.nameEn, summary, summaryEn };
}
