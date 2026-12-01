import { AsyncLocalStorage } from 'node:async_hooks';
import { randomInt } from 'node:crypto';
import type { RollRecord } from '../shared/combat.js';
import { keptD20, naturalSaveOutcome } from '../shared/d20-outcome.js';
import { attackNatural } from '../shared/attack-d20.js';

export type ActionDie = { sides: number; value: number };
type HighlightKind = 'critical-hit' | 'automatic-miss' | 'save-success' | 'save-failure'
  | 'death-success' | 'death-failure' | 'natural';
type Highlight = { face: number; kind: HighlightKind; name: string; nameEn: string; negative: boolean };
type DicePresentation = { dice: ActionDie[]; classified?: true; highlight?: Highlight };

export const actionDice = new AsyncLocalStorage<DicePresentation>();

export function rollActionDie(sides: number): number {
  const value = randomInt(1, sides + 1);
  actionDice.getStore()?.dice.push({ sides, value });
  return value;
}

export function describeActionRoll(record: RollRecord, deathSave = false): Highlight | undefined {
  if (record.kind !== 'attack' && record.purpose !== 'save' && record.purpose !== 'check') return;
  const face = keptD20(record.rows[0]?.dice ?? [], record.mode);
  if (face === null || face < 1 || face > 20) return;
  const outcome = naturalSaveOutcome(record.rows[0].dice, record.mode, record.d20Minimum);
  let kind: HighlightKind | undefined;
  if (record.kind === 'attack') {
    if (record.critical || attackNatural(record) === 20) kind = 'critical-hit';
    else if (attackNatural(record) === 1) kind = 'automatic-miss';
  } else if (outcome && deathSave) {
    kind = outcome === 'passed' ? 'death-success' : 'death-failure';
  } else if (outcome && record.tableNaturalSave) {
    kind = outcome === 'passed' ? 'save-success' : 'save-failure';
  } else if (face === 1 || face === 20) {
    kind = 'natural';
  }
  if (kind) return { face, kind, name: record.name, nameEn: record.nameEn ?? record.name, negative: face === 1 };
}

export function recordActionRoll(record: RollRecord, ability: string) {
  const roll = actionDice.getStore();
  if (!roll) return;
  roll.classified = true;
  const deathSave = ability === 'roll-favored-death-save';
  const reroll = ability === 'spell-seek' || ability === 'indomitable' ||
    ability === 'diamond-soul' || ability === 'reroll-concentration-save';
  if (!roll.dice.some(die => die.sides === 20) && (!record.manual || (record.adjustmentOf && !reroll))) return;
  roll.highlight = describeActionRoll(record, deathSave);
}

export function actionHighlight(roll: DicePresentation): Highlight | undefined {
  if (roll.highlight || roll.classified) return roll.highlight;
  const dice = roll.dice.filter(die => die.sides === 20);
  if (dice.length !== 1 || (dice[0].value !== 1 && dice[0].value !== 20)) return;
  const face = dice[0].value;
  return { face, kind: 'natural', name: '', nameEn: '', negative: face === 1 };
}
