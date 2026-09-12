import {readCombatState} from '../../shared/combat';
import {hasMetamagicAdept} from '../../shared/metamagic-points';
import { useWorkflowLocale } from '@/lib/workflow-locale';
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import WizardShell from '@/components/creation/WizardShell'
import { api } from '@/lib/api'
import { restoreCharacterDocument, prepareLegacyCharacterForEditing } from '@/lib/character-document'
import { useWizardStore } from '@/stores/character-creation'
import { fetchDefaultRacialBonuses } from '@/lib/racial'

export default function CreateCharacter() {
  const { tx } = useWorkflowLocale();
  const { id } = useParams<{ id: string }>()
  const numericId = Number(id)
  const validEditId = Boolean(id) && Number.isInteger(numericId) && numericId > 0
  const [loading, setLoading] = useState(validEditId)
  const [error, setError] = useState<string | null>(
    id && !validEditId ? '无效的角色编号' : null,
  )

  useEffect(() => {
    let cancelled = false
    const store = useWizardStore.getState()
    if (!id) {
      store.reset()
      return () => { cancelled = true }
    }
    if (!validEditId) return () => { cancelled = true }
    api.getCharacter(numericId)
      .then(async (character) => {
        if (cancelled) return
        const restored = restoreCharacterDocument(character)
        // Hydrate source selection before looking up legacy feats.
        store.hydrate(restored)
        const racialBonuses = !restored.abilityScoresAreFinal ? []
          : restored.racialBonusMode === 'tasha' && restored.customRacialBonuses.length > 0
            ? restored.customRacialBonuses
            : await fetchDefaultRacialBonuses(restored.raceId, restored.subraceId, restored.featureChoices)
        const editable = await prepareLegacyCharacterForEditing(restored, async (featId) => (
          (await api.getFeat(featId)).ability_increase_json
        ), racialBonuses)
        if (cancelled) return
        store.hydrate(editable)
        const learning=readCombatState(character.combat_state_json).classState.sorcerer.adeptLearning
        useWizardStore.setState({ editingBuildRevision: character.build_revision ?? 1,editingAdept:learning?{learning,active:hasMetamagicAdept(character)}:null })
        setLoading(false)
      })
      .catch(() => {
        if (!cancelled) {
          setError('无法读取角色数据')
          setLoading(false)
        }
      })
    return () => { cancelled = true }
  }, [id, numericId, validEditId])

  if (loading) return <div className="py-12 text-center text-muted-foreground">{tx("正在载入角色...")}</div>
  if (error) {
    return (
      <div className="py-12 text-center">
        <p className="mb-4 text-destructive">{tx(error)}</p>
        <Link to="/characters" className="text-primary hover:underline">{tx("返回角色列表")}</Link>
      </div>
    )
  }
  return <WizardShell />
}
