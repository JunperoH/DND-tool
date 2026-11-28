import { createWizardSnapshot, useWizardStore, type StepValidation, type WizardSnapshot, type WizardState } from '@/stores/character-creation'

const version = 1
export type DraftNotice = 'saved' | 'unavailable' | 'stale'
interface Draft {
  version: typeof version
  buildRevision: number | null
  snapshot: WizardSnapshot
  step: number
  furthest: number
  validation: Record<number, StepValidation>
}

function draftKey(id: string | undefined) {
  return `dnd-sheets:wizard-draft:${id ?? 'new'}`
}

export function readWizardDraft(id: string | undefined): Draft | null {
  try {
    const saved = localStorage.getItem(draftKey(id))
    if (!saved) return null
    const draft = JSON.parse(saved) as Draft
    if (draft.version !== version || draft.snapshot?.version !== 2 ||
      !Number.isInteger(draft.step) || !Number.isInteger(draft.furthest) ||
      draft.step < 0 || draft.furthest < draft.step || draft.furthest > 10 ||
      !draft.validation || typeof draft.validation !== 'object') return null
    return draft
  } catch { return null }
}

export function restoreWizardDraft(draft: Draft): boolean {
  const store = useWizardStore.getState()
  try {
    store.hydrate(draft.snapshot)
    useWizardStore.setState({
      baselineFingerprint: store.baselineFingerprint,
      currentStep: draft.step,
      furthestStep: draft.furthest,
      stepValidation: draft.validation,
    })
    return true
  } catch { return false }
}

export function writeWizardDraft(id: string | undefined, state: WizardState): boolean {
  const draft: Draft = {
    version,
    buildRevision: state.editingBuildRevision,
    snapshot: createWizardSnapshot(state),
    step: state.currentStep,
    furthest: state.furthestStep,
    validation: state.stepValidation,
  }
  try {
    const key = draftKey(id)
    const serialized = JSON.stringify(draft)
    if (localStorage.getItem(key) !== serialized) localStorage.setItem(key, serialized)
    return true
  } catch { return false }
}

export function clearWizardDraft(id: string | undefined) {
  try { localStorage.removeItem(draftKey(id)) }
  catch { /* A draft is optional in restricted browser storage. */ }
}
