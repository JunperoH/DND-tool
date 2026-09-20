import { z } from 'zod';
import {originalPolymorphCharacter} from './polymorph-view-state.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import type { SpellCastRecord } from './spell-cast-state.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { activeConditions, cannotAct } from './conditions.js';
import { setConcentration } from './concentration.js';
import { isMarkSpell, markCastSeconds, markTargetChoiceSchema, type MarkTargetChoice } from './target-mark-state.js';

const id = z.string().uuid();
export const targetMarkSelectionSchemas = [
  z.object({ ability: z.literal('bind-target-mark'), castId: id, choice: markTargetChoiceSchema }),
  z.object({ ability: z.literal('mark-target-down'), castId: id, target: z.string().trim().min(1).max(100), actualZeroHp: z.literal(true) }),
  z.object({ ability: z.literal('transfer-target-mark'), castId: id, choice: markTargetChoiceSchema }),
  z.object({ ability: z.literal('end-target-mark'), castId: id, reason: z.enum(['voluntary', 'dispelled', 'concentration-failed']) }),
] as const;
export type TargetMarkSelection = z.infer<(typeof targetMarkSelectionSchemas)[number]>;
export type TargetMarkCommand = TargetMarkSelection['ability'];
export function isTargetMarkSelection(selection: { ability: string }): selection is TargetMarkSelection {
  return targetMarkSelectionSchemas.some(schema => schema.shape.ability.value === selection.ability);
}
function fail(message: string): never { throw new CharacterRuntimeError(message); }

export function reconcileTargetMark(character: CharacterRecord, combat: CombatState) {
  const mark = combat.classState.targetMark;
  if (!mark || mark.state === 'ended') return;
  const source = originalPolymorphCharacter(character).spells.some(spell => spell.spell_id === mark.cast.spellId);
  const focused = combat.concentrationCastId === mark.cast.id && combat.concentration === mark.cast.spellId;
  if (!source || !focused || !mark.remainingSeconds || cannotAct(character, combat) || combat.classState.effects.rage) {
    mark.state = 'ended'; mark.endedReason = !source ? 'source-removed' : !mark.remainingSeconds ? 'duration-expired' : 'concentration-ended';
    if (combat.concentrationCastId === mark.cast.id) setConcentration(combat, '');
  }
}

function validateTarget(character: CharacterRecord, combat: CombatState, spellId: string, input: MarkTargetChoice) {
  const choice = markTargetChoiceSchema.parse(input);
  if (!isMarkSpell(spellId)) fail('This spell does not create an attack target mark');
  if (activeConditions(character, combat).has('charmed') && !choice.respectsCharmed) fail('Confirm the marked creature respects your charmed restriction');
  if (spellId === 'hex' && !choice.hexAbility) fail('Choose the ability affected by Hex checks');
  if (spellId !== 'hex' && choice.hexAbility) fail('Hunter’s Mark does not impose an ability disadvantage');
  return choice;
}

/** Called in the casting transaction, after its slot/timing and receipt are valid. */
export function createTargetMark(character: CharacterRecord, combat: CombatState, cast: SpellCastRecord, input: MarkTargetChoice) {
  const choice = validateTarget(character, combat, cast.spellId, input);
  if (combat.concentration !== cast.spellId || combat.concentrationCastId !== cast.id || !cast.effective.concentration) fail('This casting is no longer the active concentration');
  if (combat.classState.targetMark?.cast.id === cast.id) fail('This casting already has a target mark record');
  const remainingSeconds = markCastSeconds(cast.castLevel, cast.metamagic === 'extended') - combat.concentrationElapsedSeconds;
  if (remainingSeconds <= 0) fail('This casting has already reached its duration');
  combat.classState.targetMark = { cast, target: choice.target, hexAbility: choice.hexAbility ?? null,
    remainingSeconds, state: 'active', downTurn: null, endedReason: null };
}

export function resolveTargetMark(character: CharacterRecord, combat: CombatState, selection: TargetMarkSelection) {
  reconcileTargetMark(character, combat);
  if (selection.ability === 'bind-target-mark') {
    const cast = combat.classState.spellCasts.find(cast => cast.id === selection.castId);
    if (!cast || cast.id !== combat.concentrationCastId) fail('Choose the still-active paid casting; historical names cannot restore concentration');
    // The concentration clock also runs before details are attached, so late
    // binding cannot reset duration or resurrect an expired spell.
    createTargetMark(character, combat, cast, selection.choice);
    return { name: cast.name, nameEn: cast.nameEn, summary: `${cast.name}：标记 ${selection.choice.target}；使用本次已支付的施法，无额外消耗`, summaryEn: `${cast.nameEn}: marked ${selection.choice.target}; attached to the paid casting, no additional cost` };
  }
  const mark = combat.classState.targetMark;
  if (!mark || mark.cast.id !== selection.castId || mark.state === 'ended') fail('This target mark is no longer active');
  const result = { name: mark.cast.name, nameEn: mark.cast.nameEn, summary: '', summaryEn: '' };
  if (selection.ability === 'mark-target-down') {
    if (selection.target !== mark.target || mark.state !== 'active') fail('Confirm the current marked target actually dropped to zero HP');
    mark.state = 'down'; mark.downTurn = combat.classState.turn;
    result.summary = `${mark.target} 已降至 0 生命；可在随后自己的回合用附赠动作转移标记`;
    result.summaryEn = `${mark.target} dropped to 0 HP; transfer with a bonus action on a subsequent turn of yours`;
  } else if (selection.ability === 'transfer-target-mark') {
    if (cannotAct(character, combat) || !combat.classState.ownTurn || mark.state !== 'down' || mark.downTurn === null || combat.classState.turn <= mark.downTurn) fail('Transfer requires a subsequent turn of yours after the marked target reached zero HP');
    const choice = validateTarget(character, combat, mark.cast.spellId, selection.choice);
    if (choice.target === mark.target) fail('Choose a new creature for the transferred mark');
    if (choice.hexAbility !== (mark.hexAbility ?? undefined)) fail('Transferring Hex preserves the chosen ability');
    if (combat.classState.attacks.bonusUsed || combat.classState.monk.bonusUsed || (combat.turnMode === 'tracked' && combat.classState.twoWeapon) || combat.classState.spellTiming.bonus) fail('A bonus action was already used this turn');
    const previous = mark.target;
    combat.classState.attacks.bonusUsed = true;
    mark.target = choice.target; mark.state = 'active'; mark.downTurn = null;
    result.summary = `${previous} → ${mark.target}：消耗附赠动作转移；不再扣位，持续时间不重置`;
    result.summaryEn = `${previous} → ${mark.target}: bonus action transfer; no slot spent and duration unchanged`;
  } else {
    mark.state = 'ended'; mark.endedReason = selection.reason;
    if (combat.concentrationCastId === mark.cast.id) setConcentration(combat, '');
    result.summary = `${mark.cast.name}结束；保留此前的施法与伤害记录`;
    result.summaryEn = `${mark.cast.nameEn} ended; previous casting and damage records are retained`;
  }
  return result;
}
