import { z } from 'zod';
import { CharacterRuntimeError } from './character-runtime.js';
import type { CombatState, RollRecord } from './combat.js';
import { isSpellAreaActive } from './spell-cast-state.js';
import type { SpellSaveSession } from './spell-save-state.js';

export const realityBreakTurnSchema = z.object({
  id: z.string().uuid(), number: z.number().int().positive(), face: z.number().int().min(1).max(10),
  destination: z.string().min(1).max(120).optional(), riftSaveId: z.string().min(1).max(160).optional(),
  damageId: z.string().uuid().optional(), damageApplied: z.literal(true).optional(), endSaveId: z.string().min(1).max(160).optional(),
  endSaveSkipped: z.literal(true).optional(),
});
const target = { castId: z.string().uuid(), index: z.number().int().min(0).max(39) };
export const realityBreakTurnSelection = z.object({ ability: z.literal('spell-reality-break-turn'), ...target,
  number: z.number().int().positive(), turnStarted: z.literal(true) });
export const realityBreakDestinationSelection = z.object({ ability: z.literal('spell-reality-break-destination'), ...target,
  turnId: z.string().uuid(), destination: z.string().trim().min(1).max(120), eligibleSpace: z.literal(true) });
export const realityBreakSkipSaveSelection = z.object({ ability: z.literal('spell-reality-break-skip-save'), ...target,
  turnId: z.string().uuid(), turnEnded: z.literal(true) });

const outcomes = [
  { id: 'vision', through: 2, count: 6, type: 'psychic', label: ['遥远界域的异象', 'Vision of the Far Realm'],
    effect: ['目标震慑，持续到本回合结束。', 'The target is stunned until the end of this turn.'] },
  { id: 'rift', through: 5, count: 8, type: 'force', label: ['宇宙裂隙', 'Rending Rift'],
    effect: ['目标进行敏捷豁免。失败承受全额伤害，成功承受一半。', 'Resolve a Dexterity save. The target takes full damage on failure and half on success.'] },
  { id: 'wormhole', through: 8, count: 10, type: 'force', label: ['虫洞', 'Wormhole'],
    effect: ['将目标连同穿戴和携带的物品传送到你能看见的、距目标 30 尺内的空位。目标倒地。', 'Teleport the target with everything it wears and carries to a visible, unoccupied space within 30 ft of it. The target falls prone.'] },
  { id: 'chill', through: 10, count: 10, type: 'cold', label: ['黑暗虚空之寒', 'Chill of the Dark Void'],
    effect: ['目标失明，持续到本回合结束。', 'The target is blinded until the end of this turn.'] },
] as const;

type Target = SpellSaveSession['targets'][number];
export const realityBreakOutcome = (face: number) => outcomes.find(outcome => face <= outcome.through)!;
export function realityBreakAffects(target: Target) {
  const initial = target.triggerProgress?.['break-initial']?.result ?? target.saves.find(save => save.number === 1)?.result;
  const repeated = target.triggerProgress?.['break-repeat']?.result ??
    target.saves.filter(save => save.trigger === 'break-repeat' || save.number > 1 && !save.trigger && save.ability === 'wis').at(-1)?.result;
  return initial === 'failed' && (repeated === undefined || repeated === 'failed');
}

export function realityBreakSavePhase(target: Target) {
  if (!target.saves.length) return 'break-initial';
  const turn = target.realityBreak;
  if (!turn || turn.endSaveId || turn.endSaveSkipped) return undefined;
  if (realityBreakOutcome(turn.face).id === 'rift' && !turn.riftSaveId) return 'break-rift';
  if (turn.damageApplied) return 'break-repeat';
  return undefined;
}

export function realityBreakControls(session: SpellSaveSession, index: number, combat: CombatState) {
  if (session.cast.spellId !== 'reality-break') return undefined;
  const target = session.targets[index], turn = target.realityBreak;
  const active = isSpellAreaActive(session, combat) && realityBreakAffects(target);
  const outcome = turn && realityBreakOutcome(turn.face);
  return {
    active, canRoll: active && target.saves.every(save => save.applied) && (!turn || !!turn.endSaveId || !!turn.endSaveSkipped),
    turn, outcome, nextTurn: (turn?.number ?? 0) + 1,
    canPlace: outcome?.id === 'wormhole' && !turn?.destination,
    canSkipSave: active && realityBreakSavePhase(target) === 'break-repeat' && target.saves.every(save => save.applied),
  };
}

export function keepRealityBreakOpen(session: SpellSaveSession | undefined, combat: CombatState) {
  if (session?.cast.spellId !== 'reality-break') return false;
  const active = isSpellAreaActive(session, combat);
  return session.targets.some(target => target.realityBreak && !target.realityBreak.damageApplied ||
    target.saves.some(save => !save.applied) || active && (!target.saves.length || realityBreakAffects(target)));
}

export function resolveRealityBreak(combat: CombatState, session: SpellSaveSession,
  selection: z.infer<typeof realityBreakTurnSelection> | z.infer<typeof realityBreakDestinationSelection> |
    z.infer<typeof realityBreakSkipSaveSelection>, id: string, die: (sides: number) => number) {
  const target = session.targets[selection.index];
  if (session.cast.spellId !== 'reality-break' || !target) throw new CharacterRuntimeError('Choose a Reality Break target');
  const state = realityBreakControls(session, selection.index, combat)!;
  if (selection.ability === 'spell-reality-break-destination') {
    if (!state.canPlace || state.turn?.id !== selection.turnId) throw new CharacterRuntimeError('Choose the destination for the current Reality Break wormhole');
    state.turn.destination = selection.destination;
    return { summary: `${target.name}：虫洞落点 ${selection.destination}`, summaryEn: `${target.name}: Wormhole destination ${selection.destination}` };
  }
  if (selection.ability === 'spell-reality-break-skip-save') {
    if (!state.canSkipSave || state.turn?.id !== selection.turnId) throw new CharacterRuntimeError('Finish the current Reality Break effect before ending the target turn');
    state.turn.endSaveSkipped = true;
    return { summary: `${target.name}：回合结束，跳过感知豁免`, summaryEn: `${target.name}: Turn ended; Wisdom save skipped` };
  }
  if (!state.canRoll || selection.number !== state.nextTurn) throw new CharacterRuntimeError('Finish the previous Reality Break result before rolling a new target turn');
  const face = die(10);
  target.realityBreak = realityBreakTurnSchema.parse({ id, number: selection.number, face });
  const outcome = realityBreakOutcome(face);
  combat.history = [{ id, sourceActionId: 'spell:reality-break', spellLevel: session.cast.castLevel, target: target.name,
    at: new Date().toISOString(), name: '现实裂解 · 回合效果', nameEn: 'Reality Break · Turn effect', kind: 'damage', purpose: 'check',
    mode: 'normal', critical: false, manual: false, formula: '1d10', total: face,
    rows: [{ name: outcome.label[0], nameEn: outcome.label[1], damageType: '', dice: [face], bonus: 0, total: face }],
  } satisfies RollRecord, ...combat.history].slice(0, 20);
  return { summary: `${target.name}：d10＝${face}，${outcome.label[0]}`, summaryEn: `${target.name}: d10 = ${face}, ${outcome.label[1]}` };
}
