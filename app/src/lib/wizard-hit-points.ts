import type { WizardClass } from '../stores/character-creation';

export type HitPointMethod = 'fixed' | 'roll' | 'manual';

/** Positive legacy results are real dice; zero or missing entries use the fixed value. */
export function hitPointMethod(cls: WizardClass, level: number): HitPointMethod {
  const method = cls.hitPointMethods?.[level - 1];
  const hasResult = (cls.hitDieRolls?.[level - 1] ?? 0) > 0;
  if (method === 'roll' || method === 'manual') return method;
  return hasResult ? 'manual' : 'fixed';
}

export function hitPointValidation(
  classes: WizardClass[],
  hitDice: ReadonlyMap<string, number>,
  isZh = true,
): string | null {
  for (const [index, cls] of classes.entries()) {
    const die = hitDice.get(cls.classId);
    if (!die) return isZh ? '生命骰数据未加载，请返回职业步骤重试。' : 'Hit dice are unavailable. Return to the Class step and retry.';
    for (let level = 1; level <= cls.level; level++) {
      if (index === 0 && level === 1) continue;
      if (hitPointMethod(cls, level) === 'fixed') continue;
      const roll = cls.hitDieRolls?.[level - 1] ?? 0;
      if (!Number.isInteger(roll) || roll < 1 || roll > die) {
        return isZh
          ? `请掷第 ${index + 1} 个职业 ${level} 级的 d${die} 生命骰。`
          : `Roll the d${die} Hit Die for class ${index + 1}, level ${level}.`;
      }
    }
  }
  return null;
}

export function rollHitDie(sides: number): number {
  return Math.floor(Math.random() * sides) + 1;
}
