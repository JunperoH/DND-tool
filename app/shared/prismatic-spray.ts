import { z } from 'zod';
import { CharacterRuntimeError } from './character-runtime.js';

export const prismaticRays = [
  { id: 1, label: ['红光', 'Red'], damage: 'fire' },
  { id: 2, label: ['橙光', 'Orange'], damage: 'acid' },
  { id: 3, label: ['黄光', 'Yellow'], damage: 'lightning' },
  { id: 4, label: ['绿光', 'Green'], damage: 'poison' },
  { id: 5, label: ['蓝光', 'Blue'], damage: 'cold' },
  { id: 6, label: ['靛光', 'Indigo'], damage: null },
  { id: 7, label: ['紫光', 'Violet'], damage: null },
] as const;

export const prismaticRayRollSchema = z.object({
  dice: z.array(z.number().int().min(1).max(8)).min(1).max(129),
  colors: z.array(z.number().int().min(1).max(7)).min(1).max(2),
}).refine(({dice, colors}) => {
  const chosen = dice.filter(face => face !== 8);
  return dice.at(-1) !== 8 && colors.length === (dice[0] === 8 ? 2 : 1) &&
    (dice[0] === 8 || dice.length === 1) && chosen.length === colors.length &&
    chosen.every((face, index) => face === colors[index]);
}, 'Keep the original d8 and its corresponding Prismatic Spray rays');

type PrismaticRayRoll = z.infer<typeof prismaticRayRollSchema>;

export function rollPrismaticRays(die: (sides: number) => number): PrismaticRayRoll {
  const dice: number[] = [];
  const roll = () => {
    const face = die(8);
    if (!Number.isInteger(face) || face < 1 || face > 8) throw new CharacterRuntimeError('Invalid prismatic ray d8');
    dice.push(face);
    return face;
  };
  const first = roll();
  if (first !== 8) return {dice, colors: [first]};
  const colors = [];
  while (colors.length < 2 && dice.length < 129) {
    const face = roll();
    if (face !== 8) colors.push(face);
  }
  if (colors.length !== 2) throw new CharacterRuntimeError('Prismatic ray rolls did not resolve');
  return {dice, colors};
}

export const prismaticRayStageId = (index: number) => `rays-${index + 1}`;

export function prismaticRayReceipt(rayRoll: PrismaticRayRoll, failed: boolean) {
  return {
    dice: rayRoll.dice,
    colors: rayRoll.colors.map(face => prismaticRays[face - 1].label),
    effects: failed ? [
      ...(rayRoll.colors.includes(6) ? [['靛光束缚 · 目标在其回合结束时进行体质豁免。', 'Indigo restrains the target. It makes a Constitution save at the end of its turns.']] : []),
      ...(rayRoll.colors.includes(7) ? [['紫光失明 · 目标在施法者下回合开始时进行感知豁免。', 'Violet blinds the target. It makes a Wisdom save at the start of the caster’s next turn.']] : []),
    ] : [],
    hasDamage: rayRoll.colors.some(face => face <= 5),
  };
}
