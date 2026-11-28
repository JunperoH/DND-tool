import { readCombatState } from '../../shared/combat'
import { hasMetamagicAdept } from '../../shared/metamagic-points'
import { useWorkflowLocale } from '@/lib/workflow-locale'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import WizardShell from '@/components/creation/WizardShell'
import { api } from '@/lib/api'
import { restoreCharacterDocument, prepareLegacyCharacterForEditing } from '@/lib/character-document'
import { createWizardSnapshot, useWizardStore } from '@/stores/character-creation'
import { fetchDefaultRacialBonuses } from '@/lib/racial'
import { savedWizardSpellSources } from '@/lib/wizard-spell-source'
import { clearWizardDraft, readWizardDraft, restoreWizardDraft, writeWizardDraft, type DraftNotice } from '@/lib/wizard-draft'

export default function CreateCharacter() {
  const { id } = useParams<{ id: string }>()
  const [parameters] = useSearchParams()
  return <CharacterWizard key={id ?? 'new'} id={id} startWithClass={parameters.get('step') === 'class'} />
}

function CharacterWizard({ id, startWithClass }: { id?: string; startWithClass: boolean }) {
  const { tx } = useWorkflowLocale()
  const { t } = useTranslation()
  const [status, setStatus] = useState<'loading' | 'ready' | 'invalid' | 'failed'>('loading')
  const [draftNotice, setDraftNotice] = useState<DraftNotice | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    let unsubscribe: (() => void) | undefined
    const store = useWizardStore.getState()

    async function initialize() {
      const numericId = Number(id)
      if (id && (!Number.isSafeInteger(numericId) || numericId <= 0)) {
        await Promise.resolve()
        if (!cancelled) setStatus('invalid')
        return
      }

      // A new build starts with the standard catalog independently of any previous edit.
      store.reset()
      if (id) {
        const character = await api.getCharacter(numericId)
        if (cancelled) return
        const restored = restoreCharacterDocument(character)
        // Legacy lookups must use the imported build's allowed sources.
        store.hydrate(restored)
        const racialBonuses = !restored.abilityScoresAreFinal ? []
          : restored.racialBonusMode === 'tasha' && restored.customRacialBonuses.length > 0
            ? restored.customRacialBonuses
            : await fetchDefaultRacialBonuses(restored.raceId, restored.subraceId, restored.featureChoices)
        const editable = await prepareLegacyCharacterForEditing(restored, async featId => (
          (await api.getFeat(featId)).ability_increase_json
        ), racialBonuses)
        if (cancelled) return
        store.hydrate(editable)
        const { adeptLearning, psionic, clockwork } = readCombatState(character.combat_state_json).classState.sorcerer
        useWizardStore.setState({
          editingBuildRevision: character.build_revision ?? 1,
          editingAdept: adeptLearning ? { learning: adeptLearning, active: hasMetamagicAdept(character) } : null,
          editingSorcererBonuses: { psionic, clockwork },
          editingSpellSources: savedWizardSpellSources(character.spells),
        })
        if (startWithClass) store.setStep(2)
      }
      await Promise.resolve()
      if (cancelled) return

      const initial = useWizardStore.getState()
      const cleanBuild = JSON.stringify(createWizardSnapshot(initial))
      const draft = readWizardDraft(id)
      const compatible = draft && draft.buildRevision === initial.editingBuildRevision
      const resumed = compatible && restoreWizardDraft(draft)
      setDraftNotice(resumed ? 'saved' : draft && !compatible ? 'stale' : null)
      unsubscribe = useWizardStore.subscribe(state => {
        // Successful saves clear the draft before resetting the store and leaving.
        if (state.editingBuildRevision !== initial.editingBuildRevision) return
        const movedThroughNewBuild = !id && state.furthestStep > 0
        const changed = movedThroughNewBuild || JSON.stringify(createWizardSnapshot(state)) !== cleanBuild
        if (changed) setDraftNotice(writeWizardDraft(id, state) ? 'saved' : 'unavailable')
        else if (!draft || compatible) {
          clearWizardDraft(id)
          setDraftNotice(null)
        }
      })
      setStatus('ready')
    }

    void initialize().catch(() => { if (!cancelled) setStatus('failed') })
    return () => {
      cancelled = true
      unsubscribe?.()
      store.reset()
    }
  }, [id, startWithClass, attempt])

  if (status === 'loading') return <p role="status" className="material-panel py-12 text-center text-muted-foreground">{t('common.loading')}</p>
  if (status !== 'ready') return (
    <section className="material-panel mx-auto max-w-3xl space-y-4 p-8 text-center">
      <h1 className="text-2xl font-bold text-destructive">{tx(status === 'invalid' ? '无效的角色编号' : '无法读取角色数据')}</h1>
      <div className="flex flex-wrap justify-center gap-2">
        <Link to="/characters" className="forge-button px-4">{tx('返回角色列表')}</Link>
        {status === 'failed' && <button type="button" className="forge-button px-4" onClick={() => { setStatus('loading'); setAttempt(attempt + 1) }}>{t('charactersPage.retry')}</button>}
      </div>
    </section>
  )
  return <WizardShell title={id ? t('charactersPage.edit') : t('nav.create')} characterId={id} draftNotice={draftNotice}
    onDiscard={() => {
      clearWizardDraft(id)
      setDraftNotice(null)
      setStatus('loading')
      setAttempt(previous => previous + 1)
    }} />
}
