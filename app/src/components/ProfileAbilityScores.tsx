import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
import { ABILITY_KEYS, abilityModifier, parseJson, type AbilityKey, type AbilityScores } from '@/engine/types'
import { loadAbilityScoreHistory, readAbilityScoreHistory, type AbilityScoreChange } from '@/lib/ability-score-history'
import type { CharacterRecord } from '@/lib/api'

type AbilityForm = 'wild-shape' | 'polymorph'
type History = Awaited<ReturnType<typeof loadAbilityScoreHistory>>

function signed(value: number) {
  return value >= 0 ? `+${value}` : String(value)
}

export function ProfileAbilityScores({ character, scores, form, zh, abilityName, className }: {
  character: CharacterRecord
  scores: Partial<AbilityScores>
  form?: AbilityForm
  zh: boolean
  abilityName: (key: AbilityKey) => string
  className: (id: string) => string
}) {
  const panelId = useId()
  const [selected, setSelected] = useState<AbilityKey | null>(null)
  const [requested, setRequested] = useState(false)
  const [loaded, setLoaded] = useState<{ character: CharacterRecord; history: History | null } | null>(null)
  const build = useMemo(() => readAbilityScoreHistory(character), [character])
  const { initial } = build
  useEffect(() => {
    if (!requested) return
    let current = true
    loadAbilityScoreHistory(character, build).then(history => {
      if (current) setLoaded({ character, history })
    }, () => {
      if (current) setLoaded({ character, history: null })
    })
    return () => { current = false }
  }, [build, character, requested])

  const l = (cn: string, en: string) => zh ? cn : en
  const result = loaded?.character === character ? loaded : null
  const history = result?.history
  const displayedScore = selected ? scores[selected] ?? 10 : null
  const overrides = parseJson<Partial<AbilityScores>>(character.custom_ability_scores_json, {})
  const storedScores = parseJson<Partial<AbilityScores>>(character.ability_scores_json, {})
  const storedScore = selected ? storedScores?.[selected] : undefined
  const calculatedScore = selected ? history?.calculated?.[selected] : undefined
  const adjustment = storedScore !== undefined && calculatedScore !== undefined ? storedScore - calculatedScore : 0
  const override = selected ? overrides?.[selected] : undefined
  const formApplies = selected && (form === 'polymorph' || (form === 'wild-shape' && ['str', 'dex', 'con'].includes(selected)))

  function changeLabel(change: AbilityScoreChange) {
    if (change.kind === 'ancestry') return l('种族加值', 'Ancestry bonus')
    const advancement = change.kind === 'asi' ? change : change.advancement
    const level = advancement ? l(`${className(advancement.classId)} ${advancement.level} 级`,
      `${className(advancement.classId)} level ${advancement.level}`) : ''
    const source = change.kind === 'asi' ? l('属性值提升', 'Ability Score Improvement') : change.name[zh ? 'zh' : 'en']
    return level ? `${level} · ${source}` : source
  }

  return <>
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-3">
      {ABILITY_KEYS.map(key => {
        const score = scores[key] ?? 10
        const expanded = selected === key
        const label = abilityName(key)
        return <button type="button" key={key} className="v3-ability-score" data-testid={`profile-ability-${key}`}
          aria-label={l(`查看${label}构成，${score}点`, `View ${label} breakdown, score ${score}`)}
          aria-expanded={expanded} aria-controls={panelId}
          onClick={() => { setRequested(true); setSelected(expanded ? null : key) }}>
          <span>{label}</span>
          <strong>{score}</strong>
          <small>{signed(abilityModifier(score))}<ChevronDown size={14} aria-hidden="true" /></small>
        </button>
      })}
    </div>
    <div id={panelId} hidden={!selected} className="v3-ability-history" data-testid="ability-score-breakdown"
      role="region" aria-labelledby={`${panelId}-title`}>
      {selected && <>
        <h3 id={`${panelId}-title`}>{l(`${abilityName(selected)}构成`, `${abilityName(selected)} breakdown`)}</h3>
        <dl>
          <div><dt>{l('初始分配', 'Initial allocation')}</dt>
            <dd>{initial?.[selected] ?? l('未记录', 'Not recorded')}</dd></div>
          {history?.changes.filter(change => change.amounts[selected]).map((change, index) =>
            <div key={index}><dt>{changeLabel(change)}</dt><dd>{signed(change.amounts[selected])}</dd></div>)}
          {adjustment !== 0 && <div><dt>{l('其他存档调整', 'Other saved adjustments')}</dt><dd>{signed(adjustment)}</dd></div>}
          {override !== undefined && <div><dt>{l('自定义属性值', 'Custom score')}</dt><dd>{override}</dd></div>}
          {formApplies && <div><dt>{form === 'polymorph' ? l('变形术形态属性值', 'Polymorph form score')
            : l('荒野形态属性值', 'Wild Shape form score')}</dt><dd>{displayedScore}</dd></div>}
          <div className="v3-ability-history-total"><dt>{l('当前属性值', 'Current score')}</dt><dd>{displayedScore}</dd></div>
        </dl>
        {!result && <p role="status">{l('正在读取属性来源…', 'Loading score sources…')}</p>}
        {result && (history?.missingRules || !history) && <p>{l('部分规则来源暂不可用，以上显示已有记录。', 'Some rule sources are unavailable. The available records are shown.')}</p>}
        {history && !history.verified && history.changes.some(change => change.amounts[selected]) &&
          <p>{l('加值按档案所记的选择显示，实际生效数值可能受属性上限影响。', 'Increases reflect the recorded choices. Ability caps may affect the applied values.')}</p>}
      </>}
    </div>
  </>
}
