import { useEffect } from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useWizardStore, isWizardStateDirty } from '@/stores/character-creation';
import { validatePointBuy } from '@/engine/ability-scores';
import { Button } from '@/components/ui/button';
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

const STEP_LABELS = ['种族', '职业', '背景', '属性', '技能', '特性', '专长', '法术', '装备', '确认'] as const;

function StepComponent({ step }: { step: number }) {
  switch (step) {
    case 0: return <RaceStep />;
    case 1: return <ClassStep />;
    case 2: return <BackgroundStep />;
    case 3: return <AbilityStep />;
    case 4: return <SkillStep />;
    case 5: return <FeaturesStep />;
    case 6: return <FeatStep />;
    case 7: return <SpellStep />;
    case 8: return <EquipmentStep />;
    case 9: return <ConfirmStep />;
    default: return null;
  }
}

function isStepValid(step: number, store: ReturnType<typeof useWizardStore.getState>): boolean {
  switch (step) {
    case 0: return !!store.raceId;
    case 1: return store.classes.length > 0;
    case 2: return !!store.backgroundId;
    case 3: {
      const scores = store.baseAbilityScores;
      if (!scores || Object.values(scores).some((v) => v == null || v <= 0)) return false;
      // Point-buy: must pass full validation (all 27 points allocated)
      if (store.abilityMode === 'pointbuy') {
        return validatePointBuy(scores).valid;
      }
      // Dice/manual: just need values > 0 (already checked above)
      return true;
    }
    case 4: return true;
    case 5: return true;
    case 6: return true;
    case 7: return true;
    case 8: return true;
    case 9: return true;
    default: return false;
  }
}

export default function WizardShell() {
  const currentStep = useWizardStore((s) => s.currentStep);
  const totalSteps = useWizardStore((s) => s.totalSteps);
  const setStep = useWizardStore((s) => s.setStep);
  const nextStep = useWizardStore((s) => s.nextStep);
  const prevStep = useWizardStore((s) => s.prevStep);

  const store = useWizardStore();
  const canProceed = isStepValid(currentStep, store);
  const isLastStep = currentStep === totalSteps - 1;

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
        const confirmed = window.confirm('有未保存的更改，确定要离开吗？');
        if (!confirmed) return;
      }
      originalPushState(...args);
    };

    const patchedReplaceState: typeof originalReplaceState = (...args) => {
      if (isWizardStateDirty(useWizardStore.getState())) {
        const confirmed = window.confirm('有未保存的更改，确定要离开吗？');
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
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6">
      {/* Step navigation bar */}
      <nav className="flex items-center gap-1 overflow-x-auto rounded-lg bg-card p-2 ring-1 ring-foreground/10">
        {STEP_LABELS.map((label, index) => {
          const isCurrent = index === currentStep;
          const isCompleted = index < currentStep;

          return (
            <button
              key={index}
              type="button"
              onClick={() => setStep(index)}
              className={[
                'flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                isCurrent
                  ? 'bg-primary text-primary-foreground'
                  : isCompleted
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              ].join(' ')}
            >
              <span className="flex size-5 items-center justify-center rounded-full text-xs">
                {isCompleted ? (
                  <svg viewBox="0 0 16 16" fill="none" className="size-3.5 stroke-current" strokeWidth={2.5}>
                    <path d="M3 8.5L6.5 12L13 4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : (
                  index + 1
                )}
              </span>
              {label}
            </button>
          );
        })}
      </nav>

      {/* Current step content */}
      <div className="min-h-[400px]">
        <ErrorBoundary><StepComponent step={currentStep} /></ErrorBoundary>
      </div>

      {/* Bottom navigation — hidden on last step (ConfirmStep has its own buttons) */}
      {!isLastStep && (
        <div className="flex items-center justify-between border-t border-border pt-4">
          <Button
            variant="outline"
            size="lg"
            onClick={prevStep}
            disabled={currentStep === 0}
          >
            上一步
          </Button>
          <Button size="lg" onClick={nextStep} disabled={!canProceed}>
            下一步
          </Button>
        </div>
      )}
    </div>
  );
}
