import { AsyncLocalStorage } from 'node:async_hooks';
import { randomInt } from 'node:crypto';

export type ActionDie = { sides: number; value: number };

export const actionDice = new AsyncLocalStorage<ActionDie[]>();

export function rollActionDie(sides: number): number {
  const value = randomInt(1, sides + 1);
  actionDice.getStore()?.push({ sides, value });
  return value;
}
