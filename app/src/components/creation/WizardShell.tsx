import { useWorkflowLocale } from '@/lib/workflow-locale';
import i18n from '@/i18n';
import { workflowText } from '@/lib/workflow-locale';
import { earlyStepText } from './early-step-locale';
import { spellEquipmentText } from './spell-equipment-locale';
import { featureStepMessage } from '@/lib/feature-step-locale';
import { useEffect } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import {
  useWizardStore,
  isWizardStateDirty,
  type StepValidation,
} from '@/stores/character-creation';
import { validatePointBuy } from '@/engine/ability-scores';
import { Button } from '@/components/ui/button';
import RulesSetupStep from './RulesSetupStep';
import RaceStep from './RaceStep';
import ClassStep from './ClassStep';
import BackgroundStep from './BackgroundStep';
import AbilityStep from './AbilityStep';
import SkillStep from './SkillStep';
import FeaturesStep from './FeaturesStep';
import FeatStep from './FeatStep';
import SpellStep from './SpellStep';
import EquipmentStep from './EquipmentStep';
import ConfirmStep from './ConfirmStep';

const STEP_LABELS = ['规则设定', '种族', '职业', '背景', '属性', '技能', '特性', '专长', '法术', '装备', '确认'] as const;

function StepComponent({ step }: { step: number }) {
  switch (step) {
    case 0: return <RulesSetupStep />;
    case 1: return <RaceStep />;
    case 2: return <ClassStep />;
    case 3: return <BackgroundStep />;
    case 4: return <AbilityStep />;
    case 5: return <SkillStep />;
    case 6: return <FeaturesStep />;
    case 7: return <FeatStep />;
    case 8: return <SpellStep />;
    case 9: return <EquipmentStep />;
    case 10: return <ConfirmStep />;
    default: return null;
  }
}

function getStepValidation(
  step: number,
  store: ReturnType<typeof useWizardStore.getState>,
): StepValidation {
  switch (step) {
    case 0:
      return { valid: true };
    case 4: {
      const scores = store.baseAbilityScores;
      if (!scores || Object.values(scores).some((v) => v == null || v <= 0)) {
        return { valid: false, message: '请为六项属性填写有效数值' };
      }
      // Point-buy: must pass full validation (all 27 points allocated)
      if (store.abilityMode === 'pointbuy') {
        const validation = validatePointBuy(scores);
        if (!validation.valid) {
          return {
            valid: false,
            message: validation.errors[0] ?? '请用完全部 27 点购点额度',
          };
        }
      }
      // Racial allocation loads asynchronously inside AbilityStep.
      return store.stepValidation[4] ?? {
        valid: false,
        message: '正在校验种族属性加值…',
      };
    }
    case 10:
      return { valid: true };
    default:
      return store.stepValidation[step] ?? {
        valid: false,
        message: '正在检查本步骤的必选项…',
      };
  }
}

export default function WizardShell() {
  const { tx, language } = useWorkflowLocale();
  const currentStep = useWizardStore((s) => s.currentStep);
  const totalSteps = useWizardStore((s) => s.totalSteps);
  const furthestStep = useWizardStore((s) => s.furthestStep);
  const setStep = useWizardStore((s) => s.setStep);
  const nextStep = useWizardStore((s) => s.nextStep);
  const prevStep = useWizardStore((s) => s.prevStep);

  const store = useWizardStore();
  const validation = getStepValidation(currentStep, store);
  const canProceed = validation.valid;
  const isLastStep = currentStep === totalSteps - 1;
  const progress = Math.round(((currentStep + 1) / totalSteps) * 100);

  // ── Unsaved-changes guard ──────────────────────────────────────────
  useEffect(() => {
    // 1. Browser close / tab close
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isWizardStateDirty(useWizardStore.getState())) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);

    // 2. SPA in-app navigation guard — intercept history.pushState/replaceState
    const originalPushState = window.history.pushState.bind(window.history);
    const originalReplaceState = window.history.replaceState.bind(window.history);

    const patchedPushState: typeof originalPushState = (...args) => {
      if (isWizardStateDirty(useWizardStore.getState())) {
        const confirmed = window.confirm(workflowText('有未保存的更改，确定要离开吗？', i18n.language));
        if (!confirmed) return;
      }
      originalPushState(...args);
    };

    const patchedReplaceState: typeof originalReplaceState = (...args) => {
      if (isWizardStateDirty(useWizardStore.getState())) {
        const confirmed = window.confirm(workflowText('有未保存的更改，确定要离开吗？', i18n.language));
        if (!confirmed) return;
      }
      originalReplaceState(...args);
    };

    window.history.pushState = patchedPushState;
    window.history.replaceState = patchedReplaceState;

    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.history.pushState = originalPushState;
      window.history.replaceState = originalReplaceState;
    };
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="relative overflow-hidden border border-black bg-[#1a1a19] px-5 py-6 text-white shadow-[0_14px_34px_rgba(30,25,21,0.13)] sm:px-7">
        <div className="absolute inset-x-0 top-0 h-1 bg-primary" />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#d4bb90]">{tx("角色创建工作流")}</p>
            <h1 className="text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">{tx("创建角色")}</h1>
            <p className="mt-2 text-sm text-white/62">
              {tx("第")}{currentStep + 1} / {totalSteps} {tx("步 ·")}<span className="font-semibold text-white">{tx(STEP_LABELS[currentStep])}</span>
            </p>
          </div>
          <div className="w-full sm:max-w-sm">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-white/62">
              <span>{tx("建卡进度")}</span>
              <span className="tabular-nums text-white">{progress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden bg-white/14" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
              <div className="h-full bg-primary transition-transform duration-300 ease-out" style={{ transform: `scaleX(${progress / 100})`, transformOrigin: 'left' }} />
            </div>
          </div>
        </div>
      </header>

      <div className="border border-border bg-card p-3 lg:hidden">
        <label htmlFor="wizard-step-select" className="mb-2 block text-xs font-semibold text-muted-foreground">
          {tx("跳转到已解锁步骤")}</label>
        <select
          id="wizard-step-select"
          value={currentStep}
          onChange={(event) => setStep(Number(event.target.value))}
          className="min-h-11 w-full rounded-sm border border-input bg-background px-3 text-base font-medium outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35"
        >
          {STEP_LABELS.map((label, index) => {
            const isLocked = index > furthestStep || (index > currentStep && !canProceed);
            return <option key={label} value={index} disabled={isLocked}>{String(index + 1).padStart(2, '0')} · {tx(label)}</option>;
          })}
        </select>
      </div>

      <div>
        <nav className="sticky top-20 z-30 hidden grid-cols-11 border border-black bg-[#242321] shadow-[0_8px_20px_rgba(24,20,17,0.14)] lg:grid" aria-label={tx("角色创建步骤")}>
          {STEP_LABELS.map((label, index) => {
            const isCurrent = index === currentStep;
            const isCompleted = index < currentStep;
            const isLocked = index > furthestStep || (index > currentStep && !canProceed);

            return (
              <button
                key={label}
                type="button"
                onClick={() => setStep(index)}
                disabled={isLocked}
                aria-current={isCurrent ? 'step' : undefined}
                title={isLocked ? tx("请先完成当前步骤") : undefined}
                className={[
                  'group relative flex min-h-16 flex-col items-center justify-center gap-1 border-r border-white/10 px-1.5 text-center text-xs font-medium transition-[background-color,color] duration-150 ease-out last:border-r-0 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white',
                  isCurrent
                    ? 'bg-primary text-white after:absolute after:inset-x-0 after:bottom-0 after:h-1 after:bg-white'
                    : isCompleted
                      ? 'bg-white/6 text-white hover:bg-white/10'
                      : isLocked
                        ? 'cursor-not-allowed text-white/30'
                        : 'text-white/66 hover:bg-white/8 hover:text-white',
                ].join(' ')}
              >
                <span className={[
                  'flex size-5 items-center justify-center border text-[10px] font-semibold tabular-nums',
                  isCurrent
                    ? 'border-white/45 bg-black/10'
                    : isCompleted
                      ? 'border-[#d4bb90]/45 text-[#d4bb90]'
                      : 'border-current/40',
                ].join(' ')}>
                  {isCompleted ? <Check className="size-3" strokeWidth={2.5} /> : index + 1}
                </span>
                <span className="max-w-full break-words">{tx(label)}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 overflow-hidden border border-t-0 border-border bg-card shadow-[0_12px_36px_rgba(32,28,24,0.07)]">
          <div className="min-h-[400px] p-4 sm:p-6 lg:p-8">
            <ErrorBoundary><StepComponent step={currentStep} /></ErrorBoundary>
          </div>

          {!isLastStep && (
            <div className="sticky bottom-20 z-20 flex flex-col gap-3 border-t border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between lg:static lg:p-5">
              <Button
                variant="outline"
                size="lg"
                onClick={prevStep}
                disabled={currentStep === 0}
              >
                <ChevronLeft data-icon="inline-start" />
                {tx("上一步")}</Button>
              <div className="flex flex-col gap-3 sm:items-end">
                {!canProceed && validation.message && (
                  <p className="max-w-md text-sm leading-5 text-amber-800" role="status">
                    {tx(spellEquipmentText(featureStepMessage(earlyStepText(validation.message, language), language), language))}
                  </p>
                )}
                <Button size="lg" onClick={nextStep} disabled={!canProceed}>
                  {tx("下一步")}<ChevronRight data-icon="inline-end" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
