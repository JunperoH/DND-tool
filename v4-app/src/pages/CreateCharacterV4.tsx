import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { readCombatState } from '@shared/combat'
import { hasMetamagicAdept } from '@shared/metamagic-points'
import { api } from '@/lib/api'
import { prepareLegacyCharacterForEditing, restoreCharacterDocument } from '@/lib/character-document'
import { fetchDefaultRacialBonuses } from '@/lib/racial'
import { EXPANSION_RULE_SOURCES } from '@/lib/source-labels'
import { clearWizardDraft, readWizardDraft, restoreWizardDraft, writeWizardDraft, type DraftNotice } from '@/lib/wizard-draft'
import { savedWizardSpellSources } from '@/lib/wizard-spell-source'
import { useWorkflowLocale } from '@/lib/workflow-locale'
import { createWizardSnapshot, useWizardStore } from '@/stores/character-creation'
import WizardShellV4 from '@v4/components/WizardShellV4'

export default function CreateCharacterV4() {
  const { id } = useParams<{ id: string }>()
  const [parameters] = useSearchParams()
  return <CharacterWizardV4 key={id ?? 'new'} id={id} startWithClass={parameters.get('step') === 'class'} />
}

function CharacterWizardV4({ id, startWithClass }: { id?: string; startWithClass: boolean }) {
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

      store.reset()
      store.setEnabledExpansionSources([...EXPANSION_RULE_SOURCES])
      if (id) {
        const character = await api.getCharacter(numericId)
        if (cancelled) return
        const restored = restoreCharacterDocument(character)
        store.hydrate(restored)
        const racialBonuses = !restored.abilityScoresAreFinal
          ? []
          : restored.racialBonusMode === 'tasha' && restored.customRacialBonuses.length > 0
            ? restored.customRacialBonuses
            : await fetchDefaultRacialBonuses(restored.raceId, restored.subraceId, restored.featureChoices)
        const editable = await prepareLegacyCharacterForEditing(
          restored,
          async featId => (await api.getFeat(featId)).ability_increase_json,
          racialBonuses,
        )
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
      store.setEnabledExpansionSources([...EXPANSION_RULE_SOURCES])
    }
  }, [id, startWithClass, attempt])

  if (status === 'loading') {
    return (
      <div className="mx-auto max-w-7xl space-y-4">
        <div className="v4-panel h-36 animate-pulse" />
        <div className="v4-panel h-96 animate-pulse" />
      </div>
    )
  }

  if (status !== 'ready') {
    return (
      <section className="v4-panel mx-auto max-w-2xl space-y-4 p-8 text-center">
        <h1 className="text-2xl font-bold text-destructive">{tx(status === 'invalid' ? '无效的角色编号' : '无法读取角色数据')}</h1>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/characters" className="v4-btn">{tx('返回角色列表')}</Link>
          {status === 'failed' && (
            <button type="button" className="v4-btn v4-btn--primary" onClick={() => { setStatus('loading'); setAttempt(a => a + 1) }}>
              {t('charactersPage.retry')}
            </button>
          )}
        </div>
      </section>
    )
  }

  return (
    <WizardShellV4
      title={id ? t('charactersPage.edit') : t('nav.create')}
      characterId={id}
      draftNotice={draftNotice}
      onDiscard={() => {
        clearWizardDraft(id)
        setDraftNotice(null)
        setStatus('loading')
        setAttempt(prev => prev + 1)
      }}
    />
  )
}
