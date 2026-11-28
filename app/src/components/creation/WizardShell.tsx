import { useWorkflowLocale } from '@/lib/workflow-locale';
import { earlyStepText } from './early-step-locale';
import { spellEquipmentText } from './spell-equipment-locale';
import { featureStepMessage } from '@/lib/feature-step-locale';
import { useEffect } from 'react';
import { Link, useBlocker } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DEFAULT_EXPANSION_RULE_SOURCES } from '@/lib/source-labels';
import type { DraftNotice } from '@/lib/wizard-draft';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import {
  useWizardStore,
  isWizardStateDirty,
  type StepValidation,
} from '@/stores/character-creation';
import { validatePointBuy } from '@/engine/ability-scores';
import { Button } from '@/components/ui/button';
import { ConfirmAction } from '@/components/ConfirmAction';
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

export default function WizardShell({ title, characterId, draftNotice, onDiscard }: {
  title: string;
  characterId?: string;
  draftNotice: DraftNotice | null;
  onDiscard: () => void;
}) {
  const { t } = useTranslation();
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

  const blocker = useBlocker(() => {
    if (draftNotice !== 'unavailable') return false;
    const current = useWizardStore.getState();
    return isWizardStateDirty(current) || current.furthestStep > 0 ||
      current.enabledExpansionSources.length !== DEFAULT_EXPANSION_RULE_SOURCES.length ||
      DEFAULT_EXPANSION_RULE_SOURCES.some(source => !current.enabledExpansionSources.includes(source));
  });
  useEffect(() => {
    if (draftNotice !== 'unavailable') return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [draftNotice]);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <Dialog open={blocker.state === 'blocked'} onOpenChange={open => { if (!open) blocker.reset?.(); }}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t('wizardDraft.unavailable')}</DialogTitle>
            <DialogDescription>{t('common.unsavedChanges')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => blocker.reset?.()}>{t('actions.cancel')}</Button>
            <Button variant="destructive" onClick={() => blocker.proceed?.()}>{t('wizardDraft.leave')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <header className="tabletop-heading flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {tx("第")}{currentStep + 1} / {totalSteps} {tx("步 ·")}<strong className="text-foreground">{tx(STEP_LABELS[currentStep])}</strong>
          </p>
        </div>
        {characterId && <Link to={`/characters/${characterId}#tab=abilities`} className="forge-button px-4">{t('wizardDraft.backToSheet')}</Link>}
        {draftNotice && <div className="flex basis-full flex-wrap items-center gap-x-3">
          <p role="status" className={`text-sm ${draftNotice === 'saved' ? 'text-muted-foreground' : 'text-warning'}`}>
            {t(`wizardDraft.${draftNotice}`)}
          </p>
          <ConfirmAction trigger={<button type="button" className="text-sm text-brass underline underline-offset-4">{t('wizardDraft.discard')}</button>}
            title={t('wizardDraft.discard')} description={t('wizardDraft.discardDescription')} actionLabel={t('wizardDraft.discard')}
            onConfirm={async () => onDiscard()} />
        </div>}
        <progress className="wizard-progress" value={progress} max={100} aria-label={tx('建卡进度')} />
      </header>

      <div className="material-panel p-3 lg:hidden">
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
        <nav className="wizard-steps sticky top-[4.25rem] z-30 hidden grid-cols-11 border border-frame lg:grid" aria-label={tx("角色创建步骤")}>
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
                data-completed={isCompleted || undefined}
                className="wizard-step"
              >
                <span className="wizard-step-marker" aria-hidden="true">
                  {isCompleted ? <Check className="size-3" strokeWidth={2.5} /> : index + 1}
                </span>
                <span className="max-w-full break-words">{tx(label)}</span>
              </button>
            );
          })}
        </nav>

        <div className="material-panel min-w-0 lg:border-t-0">
          <div className="min-h-[400px] p-4 sm:p-6 lg:p-8">
            <ErrorBoundary><StepComponent step={currentStep} /></ErrorBoundary>
          </div>

          {!isLastStep && (
            <div className="sticky bottom-[calc(58px+env(safe-area-inset-bottom))] z-20 grid grid-cols-2 items-center gap-2 border-t border-border bg-recess p-3 sm:flex sm:justify-between md:bottom-0 lg:p-4">
              {!canProceed && validation.message && (
                <p className="col-span-2 text-sm leading-5 text-warning sm:order-2" role="status">
                  {tx(spellEquipmentText(featureStepMessage(earlyStepText(validation.message, language), language), language))}
                </p>
              )}
              <Button
                variant="outline"
                size="lg"
                onClick={prevStep}
                disabled={currentStep === 0}
              >
                <ChevronLeft data-icon="inline-start" />
                {tx("上一步")}</Button>
              <Button size="lg" className="sm:order-3" onClick={nextStep} disabled={!canProceed}>
                {tx("下一步")}<ChevronRight data-icon="inline-end" />
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
