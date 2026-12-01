import type { RollRecord } from './combat.js';

export function keptD20(dice: readonly number[], mode: RollRecord['mode']): number | null {
  if (!dice.length) return null;
  return mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice);
}

export function naturalSaveOutcome(
  dice: readonly number[], mode: RollRecord['mode'], minimum = 1,
): 'passed' | 'failed' | null {
  const face = keptD20(dice, mode);
  if (face === 20) return 'passed';
  if (face === 1 && minimum === 1) return 'failed';
  return null;
}

export function savePassed(
  record: Pick<RollRecord, 'rows' | 'mode' | 'd20Minimum' | 'total' | 'tableNaturalSave'>, dc: number,
) {
  const natural = record.tableNaturalSave
    ? naturalSaveOutcome(record.rows[0]?.dice ?? [], record.mode, record.d20Minimum)
    : null;
  return natural === null ? record.total >= dc : natural === 'passed';
}
