import { Dice5 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ClassSummary } from '@/lib/api';
import { hitPointMethod, rollHitDie, type HitPointMethod } from '@/lib/wizard-hit-points';
import { useWizardStore } from '@/stores/character-creation';
import { useEarlyStepLocale } from './early-step-locale';

export default function HitPointEditor({ classList }: { classList: ClassSummary[] }) {
  const { isZh, ruleName } = useEarlyStepLocale();
  const classes = useWizardStore((s) => s.classes);
  const setMethod = useWizardStore((s) => s.setClassHitPointMethod);
  const setRoll = useWizardStore((s) => s.setClassHitDieRoll);

  return (
    <section className="space-y-3" aria-label={isZh ? '升级生命值' : 'Hit points per level'}>
      <div>
        <h3 className="text-lg font-semibold">{isZh ? '升级生命值' : 'Hit points per level'}</h3>
        <p className="text-sm text-muted-foreground">
          {isZh
            ? '选择固定值或掷生命骰。系统另加每级体质修正（每级至少增加 1 HP）。角色最初的第一级取最大值。'
            : 'Choose a fixed value or roll a Hit Die. Constitution is added per level, with a minimum gain of 1 HP. Your first character level uses the maximum die value.'}
        </p>
      </div>
      {classes.map((cls, index) => {
        const data = classList.find((item) => item.id === cls.classId);
        if (!data) return null;
        const die = data.hit_die;
        return (
          <details key={cls.classId} open className="rounded-lg border border-border bg-card" data-testid={`hp-class-${cls.classId}`}>
            <summary className="min-h-11 cursor-pointer px-4 py-3 font-medium">
              {ruleName(data)} · d{die} · {cls.level} {isZh ? '级' : 'levels'}
            </summary>
            <div className="divide-y border-t px-4">
              {Array.from({ length: cls.level }, (_, lv) => {
                const level = lv + 1;
                const first = index === 0 && level === 1;
                const savedMethod = hitPointMethod(cls, level);
                const method = savedMethod === 'manual' ? 'roll' : savedMethod;
                const roll = cls.hitDieRolls?.[lv] ?? 0;
                const valid = Number.isInteger(roll) && roll >= 1 && roll <= die;
                const label = `${ruleName(data)} ${isZh ? `${level} 级` : `level ${level}`}`;
                return (
                  <div key={level} className="flex flex-wrap items-center gap-3 py-3" data-testid={`hp-row-${cls.classId}-${level}`}>
                    <span className="w-16 shrink-0 text-sm font-medium">{isZh ? `${level} 级` : `Level ${level}`}</span>
                    {first ? (
                      <span className="text-sm">{isZh ? '首级最大值' : 'First level maximum'} · <strong>{die}</strong></span>
                    ) : (
                      <>
                        <select
                          className="h-11 rounded-md border border-input bg-background px-3 text-sm"
                          aria-label={`${label} ${isZh ? '生命值方式' : 'HP method'}`}
                          value={method}
                          onChange={(event) => setMethod(index, level, event.target.value as HitPointMethod)}
                        >
                          <option value="fixed">{isZh ? `固定值 ${Math.floor(die / 2) + 1}` : `Fixed ${Math.floor(die / 2) + 1}`}</option>
                          <option value="roll">{isZh ? '自动掷骰' : 'Roll dice'}</option>
                        </select>
                        {method === 'roll' && (
                          <>
                            <Button variant="outline" className="min-h-11" onClick={() => setRoll(index, level, rollHitDie(die))}>
                              <Dice5 aria-hidden="true" />{isZh ? `${valid ? '重掷' : '掷'} d${die}` : `${valid ? 'Reroll' : 'Roll'} d${die}`}
                            </Button>
                            <output aria-live="polite" aria-label={`${label} ${isZh ? '骰点' : 'die result'}`} className="text-sm tabular-nums">
                              {valid ? `d${die} = ${roll}` : (isZh ? '尚未掷骰' : 'Not rolled')}
                            </output>
                          </>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}
    </section>
  );
}
