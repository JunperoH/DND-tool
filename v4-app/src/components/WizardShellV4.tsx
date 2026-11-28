import { useEffect } from 'react'
import { Check, ChevronLeft, ChevronRight, Layers, Shield, Sparkles } from 'lucide-react'
import { Link, useBlocker } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ConfirmAction } from '@/components/ConfirmAction'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import AbilityStep from '@/components/creation/AbilityStep'
import BackgroundStep from '@/components/creation/BackgroundStep'
import ClassStep from '@/components/creation/ClassStep'
import ConfirmStep from '@/components/creation/ConfirmStep'
import EquipmentStep from '@/components/creation/EquipmentStep'
import FeatStep from '@/components/creation/FeatStep'
import FeaturesStep from '@/components/creation/FeaturesStep'
import RaceStep from '@/components/creation/RaceStep'
import RulesSetupStep from '@/components/creation/RulesSetupStep'
import SkillStep from '@/components/creation/SkillStep'
import SpellStep from '@/components/creation/SpellStep'
import { earlyStepText } from '@/components/creation/early-step-locale'
import { spellEquipmentText } from '@/components/creation/spell-equipment-locale'
import { validatePointBuy } from '@/engine/ability-scores'
import { featureStepMessage } from '@/lib/feature-step-locale'
import { EXPANSION_RULE_SOURCES } from '@/lib/source-labels'
import type { DraftNotice } from '@/lib/wizard-draft'
import { useWorkflowLocale } from '@/lib/workflow-locale'
import { isWizardStateDirty, useWizardStore, type StepValidation } from '@/stores/character-creation'

const STEP_LABELS = ['规则设定', '种族', '职业', '背景', '属性', '技能', '特性', '专长', '法术', '装备', '确认'] as const

function StepComponent({ step }: { step: number }) {
  switch (step) {
    case 0: return <RulesSetupStep />
    case 1: return <RaceStep />
    case 2: return <ClassStep />
    case 3: return <BackgroundStep />
    case 4: return <AbilityStep />
    case 5: return <SkillStep />
    case 6: return <FeaturesStep />
    case 7: return <FeatStep />
    case 8: return <SpellStep />
    case 9: return <EquipmentStep />
    case 10: return <ConfirmStep />
    default: return null
  }
}

function getStepValidation(step: number, store: ReturnType<typeof useWizardStore.getState>): StepValidation {
  switch (step) {
    case 0:
      return { valid: true }
    case 4: {
      const scores = store.baseAbilityScores
      if (!scores || Object.values(scores).some(v => v == null || v <= 0)) {
        return { valid: false, message: '请为六项属性填写有效数值' }
      }
      if (store.abilityMode === 'pointbuy') {
        const validation = validatePointBuy(scores)
        if (!validation.valid) {
          return { valid: false, message: validation.errors[0] ?? '请用完全部 27 点购点额度' }
        }
      }
      return store.stepValidation[4] ?? { valid: false, message: '正在校验种族属性加值…' }
    }
    case 10:
      return { valid: true }
    default:
      return store.stepValidation[step] ?? { valid: false, message: '正在检查本步骤的必选项…' }
  }
}

function formatSlug(id: string | null) {
  if (!id) return null
  return id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

export default function WizardShellV4({
  title,
  characterId,
  draftNotice,
  onDiscard,
}: {
  title: string
  characterId?: string
  draftNotice: DraftNotice | null
  onDiscard: () => void
}) {
  const { t } = useTranslation()
  const { tx, language, isZh } = useWorkflowLocale()
  const store = useWizardStore()
  const { currentStep, totalSteps, furthestStep, setStep, nextStep, prevStep } = store

  const validation = getStepValidation(currentStep, store)
  const canProceed = validation.valid
  const isLastStep = currentStep === totalSteps - 1
  const progress = Math.round(((currentStep + 1) / totalSteps) * 100)

  const totalLevel = store.classes.reduce((sum, entry) => sum + entry.level, 0)
  const classSummary = store.classes.map(c => `${formatSlug(c.classId)} ${c.level}`).join(' / ')

  const blocker = useBlocker(() => {
    if (draftNotice !== 'unavailable') return false
    const current = useWizardStore.getState()
    return (
      isWizardStateDirty(current) ||
      current.furthestStep > 0 ||
      current.enabledExpansionSources.length !== EXPANSION_RULE_SOURCES.length
    )
  })

  useEffect(() => {
    if (draftNotice !== 'unavailable') return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [draftNotice])

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <Dialog open={blocker.state === 'blocked'} onOpenChange={open => { if (!open) blocker.reset?.() }}>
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

      {/* Header + Live Build Context Ribbon */}
      <header className="v4-panel space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-foreground">{title}</h1>
              <span className="v4-pill v4-pill--brass v4-mono">
                {currentStep + 1} / {totalSteps}
              </span>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {tx('当前步骤：')}<strong className="text-foreground">{tx(STEP_LABELS[currentStep])}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {draftNotice && (
              <div className="flex items-center gap-2 rounded-md border border-border bg-recess px-3 py-1.5 text-xs">
                <span className={draftNotice === 'saved' ? 'text-muted-foreground' : 'text-warning'}>
                  {t(`wizardDraft.${draftNotice}`)}
                </span>
                <ConfirmAction
                  trigger={<button type="button" className="font-semibold text-brass underline underline-offset-4">{t('wizardDraft.discard')}</button>}
                  title={t('wizardDraft.discard')}
                  description={t('wizardDraft.discardDescription')}
                  actionLabel={t('wizardDraft.discard')}
                  onConfirm={async () => onDiscard()}
                />
              </div>
            )}
            {characterId && (
              <Link to={`/characters/${characterId}#tab=abilities`} className="v4-btn v4-btn--sm">
                {t('wizardDraft.backToSheet')}
              </Link>
            )}
          </div>
        </div>

        {/* Live Build Summary Ribbon */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-recess px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-brass">
            <Sparkles size={13} aria-hidden="true" />
            {isZh ? '构筑摘要' : 'Build summary'}
          </span>
          <span className="text-border">|</span>
          <span className="inline-flex items-center gap-1 text-secondary-foreground">
            <Layers size={12} className="text-muted-foreground" />
            {store.characterName || (isZh ? '未命名冒险者' : 'Unnamed Adventurer')}
          </span>
          {store.raceId && <span className="v4-pill">{formatSlug(store.raceId)}{store.subraceId ? ` / ${formatSlug(store.subraceId)}` : ''}</span>}
          {classSummary && <span className="v4-pill v4-pill--brass"><Shield size={11} />{classSummary} (Lv.{totalLevel})</span>}
          {store.backgroundId && <span className="v4-pill">{formatSlug(store.backgroundId)}</span>}
        </div>

        {/* Progress Bar */}
        <div className="v4-hp-track !h-1.5">
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>

        {/* Scrollable 11-Step Pill Rail (Works gracefully on Desktop, Tablet, AND Mobile!) */}
        <nav aria-label={tx('角色创建步骤')} className="flex gap-1.5 overflow-x-auto pb-1">
          {STEP_LABELS.map((label, index) => {
            const isCurrent = index === currentStep
            const isCompleted = index < currentStep
            const isLocked = index > furthestStep || (index > currentStep && !canProceed)
            return (
              <button
                key={label}
                type="button"
                disabled={isLocked}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => setStep(index)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  isCurrent
                    ? 'border-primary bg-accent text-accent-foreground'
                    : isCompleted
                      ? 'border-border bg-recess text-brass hover:border-frame hover:bg-raised'
                      : 'border-transparent bg-transparent text-muted-foreground hover:bg-muted disabled:opacity-45'
                }`}
              >
                <span
                  className={`inline-grid size-4 place-items-center rounded-full font-mono text-[10px] ${
                    isCurrent
                      ? 'bg-primary text-primary-foreground'
                      : isCompleted
                        ? 'bg-success-surface text-success'
                        : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {isCompleted ? <Check size={10} strokeWidth={3} /> : index + 1}
                </span>
                {tx(label)}
              </button>
            )
          })}
        </nav>
      </header>

      {/* Active Step Workspace */}
      <div className="v4-panel overflow-hidden">
        <div className="min-h-[420px] p-4 sm:p-6 lg:p-7">
          <ErrorBoundary>
            <StepComponent step={currentStep} />
          </ErrorBoundary>
        </div>

        {!isLastStep && (
          <div className="sticky bottom-[calc(58px+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-recess/95 px-4 py-3 backdrop-blur-md md:bottom-0">
            <button type="button" className="v4-btn" onClick={prevStep} disabled={currentStep === 0}>
              <ChevronLeft size={16} aria-hidden="true" />
              {tx('上一步')}
            </button>

            {!canProceed && validation.message && (
              <p role="status" className="rounded-md border border-warning-edge bg-warning-surface px-3 py-1.5 text-xs font-medium text-warning">
                {tx(spellEquipmentText(featureStepMessage(earlyStepText(validation.message, language), language), language))}
              </p>
            )}

            <button type="button" className="v4-btn v4-btn--primary" onClick={nextStep} disabled={!canProceed}>
              {tx('下一步')}
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
