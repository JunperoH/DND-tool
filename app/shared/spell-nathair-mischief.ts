import { z } from 'zod';
import { CharacterRuntimeError } from './character-runtime.js';
import type { CombatState, RollRecord } from './combat.js';
import { confusionDirections } from './confusion-turn-state.js';
import { isSpellAreaActive } from './spell-cast-state.js';
import type { SpellSaveSession, SpellTargetSave } from './spell-save-state.js';

export const nathairMischiefId = 'nathair-mischief';
export const nathairPulseSchema = z.object({
  number: z.number().int().positive(), turn: z.number().int().positive(),
  face: z.number().int().min(1).max(4), center: z.string().min(1).max(120), movement: z.number().int().min(0).max(10),
});
const pulseReference = { castId: z.string().uuid(), number: z.number().int().positive() };
const center = z.string().trim().min(1).max(120);
export const nathairPulseSelection = z.object({ ability: z.literal('spell-nathair-pulse'), ...pulseReference,
  event: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('place'), center, visibleInRange: z.literal(true) }),
    z.object({ kind: z.literal('stay'), turnStarted: z.literal(true) }),
    z.object({ kind: z.literal('move'), center, feet: z.number().int().min(1).max(10), turnStarted: z.literal(true) }),
  ]),
});
export const nathairTargetSelection = z.object({ ability: z.literal('spell-nathair-target'), ...pulseReference,
  name: z.string().trim().min(1).max(100), inCube: z.boolean(), confirmed: z.literal(true),
});

const effects = [
  { id: 'pie', ability: 'wis', label: ['苹果派香气', 'Apple pie aroma'],
    result: ['范围内每个生物进行感知豁免。失败者被你魅惑，直到你的下回合开始。', 'Creatures in the cube make Wisdom saves. On failure they are charmed by you until your next turn starts.'] },
  { id: 'flowers', ability: 'dex', label: ['花束喷水', 'Spraying bouquets'],
    result: ['范围内每个生物进行敏捷豁免。失败者失明，直到你的下回合开始。', 'Creatures in the cube make Dexterity saves. On failure they are blinded until your next turn starts.'] },
  { id: 'giggling', ability: 'wis', label: ['失控发笑', 'Uncontrollable giggling'],
    result: ['范围内每个生物进行感知豁免。失败者失能，并把全部移动力用在随机方向上，直到你的下回合开始。', 'Creatures in the cube make Wisdom saves. On failure they are incapacitated and spend all movement in a random direction until your next turn starts.'] },
  { id: 'molasses', ability: null, label: ['漂浮糖浆', 'Floating molasses'],
    result: ['方体内变为困难地形，直到你的下回合开始。此次效果无需豁免。', 'The cube is difficult terrain until your next turn starts. This effect has no saving throw.'] },
] as const;

type Target = SpellSaveSession['targets'][number];
const effectOf = (pulse: z.infer<typeof nathairPulseSchema>) => effects[pulse.face - 1];
function needsSave(target: Target, number: number) {
  return target.nathairPulseNumber === number && target.saves.at(-1)?.nathairPulseNumber !== number;
}

export function nathairSaveTrigger(session: SpellSaveSession, index: number) {
  const pulse = session.nathairPulse, target = session.targets[index];
  if (!pulse || !target || !needsSave(target, pulse.number)) return undefined;
  const effect = effectOf(pulse);
  return effect.ability ? effect.id : undefined;
}

export function nathairControls(session: SpellSaveSession, combat: CombatState) {
  if (session.cast.spellId !== nathairMischiefId) return undefined;
  const pulse = session.nathairPulse;
  const active = isSpellAreaActive(session, combat);
  const effect = pulse && effectOf(pulse);
  const pending = session.targets.some(target => target.saves.some(save => !save.applied) || !!pulse && needsSave(target, pulse.number));
  const turnStarted = !!pulse && combat.classState.ownTurn && combat.classState.turn > pulse.turn;
  const tracked = combat.turnMode === 'tracked';
  const canRoll = active && !pending && (!pulse || !tracked || turnStarted);
  return { pulse, effect, active, pending, canRoll, newTurn: tracked && turnStarted,
    canRegister: !!effect?.ability && (active && !(tracked && turnStarted) || pending),
    canClose: !active && !pending,
    targets: pulse ? session.targets.filter(target => target.nathairPulseNumber === pulse.number)
      .map(target => ({ name: target.name, removable: needsSave(target, pulse.number) })) : [],
  };
}

export function resolveNathair(combat: CombatState, session: SpellSaveSession,
  selection: z.infer<typeof nathairPulseSelection> | z.infer<typeof nathairTargetSelection>, id: string, die: (sides: number) => number) {
  const state = nathairControls(session, combat);
  if (!state) throw new CharacterRuntimeError('Choose a Nathair’s Mischief casting');
  if (selection.ability === 'spell-nathair-target') {
    if (!state.canRegister || state.pulse?.number !== selection.number) throw new CharacterRuntimeError('Choose a creature for the current Mischievous Surge');
    const target = session.targets.find(row => row.name.toLowerCase() === selection.name.toLowerCase());
    if (selection.inCube) {
      if (target?.nathairPulseNumber === selection.number) throw new CharacterRuntimeError('This creature is already recorded for the current surge');
      if (target) target.nathairPulseNumber = selection.number;
      else {
        if (session.targets.length >= 40) throw new CharacterRuntimeError('This spell target record is full');
        session.targets.push({ name: selection.name, metamagic: null, savesMade: 0, saves: [], nathairPulseNumber: selection.number });
      }
      return { summary: `${selection.name}：已加入本次区域豁免`, summaryEn: `${selection.name}: Added to the current area save` };
    }
    if (!target || !needsSave(target, selection.number)) throw new CharacterRuntimeError('Choose a target without a recorded save in this surge');
    target.nathairPulseNumber = undefined;
    return { summary: `${target.name}：已从本次区域豁免移除`, summaryEn: `${target.name}: Removed from the current area save` };
  }

  const { event, number } = selection;
  if (!state.canRoll || number !== (state.pulse?.number ?? 0) + 1 || (event.kind === 'place') === !!state.pulse)
    throw new CharacterRuntimeError('Finish the current area saves and use the next casting or own-turn trigger');
  const location = event.kind === 'stay' ? state.pulse!.center : event.center;
  const face = die(4);
  const pulse = nathairPulseSchema.parse({ number, turn: combat.classState.turn, face, center: location, movement: event.kind === 'move' ? event.feet : 0 });
  const effect = effectOf(pulse);
  session.nathairPulse = pulse;
  if (number === 1 && effect.ability) {
    for (const target of session.targets) if (!target.saves.length) target.nathairPulseNumber = number;
  }
  combat.history = [{ id, sourceActionId: `spell:${nathairMischiefId}`, spellLevel: session.cast.castLevel,
    at: new Date().toISOString(), name: '纳撒尔恶作剧 · 区域效果', nameEn: 'Nathair’s Mischief · Area effect',
    kind: 'damage', purpose: 'check', mode: 'normal', critical: false, manual: false, formula: '1d4', total: face,
    rows: [{name: effect.label[0], nameEn: effect.label[1], damageType: '', dice: [face], bonus: 0, total: face}],
  } satisfies RollRecord, ...combat.history].slice(0, 20);
  return { summary: `${location}：d4＝${face}，${effect.label[0]}`, summaryEn: `${location}: d4 = ${face}, ${effect.label[1]}` };
}

export function nathairDirectionReceipt(save: SpellTargetSave) {
  const face = save.nathairDirection;
  return face === undefined ? undefined : { face, label: confusionDirections[face - 1] };
}
