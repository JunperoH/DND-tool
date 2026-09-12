import { CharacterRuntimeError } from './character-runtime.js';

export function naturalDamage(formula: string, critical = false) {
  const dice = /^(\d+)d(\d+)([+-]\d+)?$/.exec(formula);
  if (dice) return { count: Number(dice[1]) * (critical ? 2 : 1), sides: Number(dice[2]), bonus: Number(dice[3] ?? 0) };
  if (/^\d+$/.test(formula)) return { count: 0, sides: 0, bonus: Number(formula) };
  throw new CharacterRuntimeError('This natural damage formula is not supported');
}

