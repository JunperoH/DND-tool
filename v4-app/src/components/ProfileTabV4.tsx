import { useEffect, useState, type RefObject } from 'react'
import {
  Camera,
  Copy,
  Dices,
  Download,
  Eye,
  Pencil,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { checkSkillInfo } from '@shared/ability-checks'
import type { CharacterOverrideKey } from '@shared/character-action'
import type { CharacterAction, CharacterRecord } from '@/lib/api'
import { api } from '@/lib/api'
import type { AbilityKey } from '@/engine/types'
import { ConfirmAction } from '@/components/ConfirmAction'
import { ProfileAbilityScores } from '@/components/ProfileAbilityScores'
import { ruleLabel, type RuleLabel } from '@/lib/rule-labels'
import type { CheckSelection } from '@/components/combat/AbilityChecks'

const OVERRIDE_KEYS: CharacterOverrideKey[] = ['armorClass', 'speed', 'initiative', 'maxHp', 'proficiencyBonus']
const SKILL_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(checkSkillInfo).map(([id, entry]) => [id, entry[1]]),
)
const SKILL_ABILITIES: Record<string, AbilityKey> = {
  acrobatics: 'dex',
  'animal-handling': 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  'sleight-of-hand': 'dex',
  stealth: 'dex',
  survival: 'wis',
}

function signed(v: number) {
  return v >= 0 ? `+${v}` : String(v)
}

function formatId(id: string) {
  return id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function characterInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length > 1) return `${parts[0][0] ?? ''}${parts.at(-1)?.[0] ?? ''}`.toUpperCase()
  return Array.from(name.trim()).slice(0, 2).join('').toUpperCase() || '?'
}

let cachedLabelsRequest: Promise<RuleLabel[]> | undefined
function loadSheetLabels() {
  return (cachedLabelsRequest ??= api.getRuleLabels().catch(err => {
    cachedLabelsRequest = undefined
    throw err
  }))
}

function TagPills({ values, empty }: { values: string[]; empty: string }) {
  const { i18n } = useTranslation()
  const [labels, setLabels] = useState<RuleLabel[]>([])
  useEffect(() => {
    let active = true
    loadSheetLabels()
      .then(data => { if (active) setLabels(data) })
      .catch(() => {})
    return () => { active = false }
  }, [])

  if (values.length === 0) return <span className="text-xs text-muted-foreground">{empty}</span>
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map(val => (
        <span key={val} className="v4-pill">
          {ruleLabel(val, labels, i18n.language)}
        </span>
      ))}
    </div>
  )
}

interface ProfileTabV4Props {
  character: CharacterRecord
  snapshot: { warnings?: string[] } | null
  activeSnapshot: unknown
  abilities: Partial<Record<AbilityKey, number>>
  abilityForm?: 'wild-shape' | 'polymorph'
  skills: string[]
  expertise: string[]
  toolExpertise: string[]
  skillHalfProficiency: Record<string, unknown>
  skillBonusEntries: Array<[string, number]>
  armor: string[]
  weapons: string[]
  tools: string[]
  languages: string[]
  resistances: string[]
  visions: string[]
  capabilities: string[]
  overrides: Partial<Record<CharacterOverrideKey, number>>
  defaultStats: Record<CharacterOverrideKey, number | null>
  effectiveStats: Record<CharacterOverrideKey, number | null>
  raceLabel: string | null
  subraceLabel: string | null
  classLabel: string
  shownBackground: string | null
  activeShape: boolean
  spellStatsNodes: React.ReactNode
  pending: string | null
  zh: boolean
  portraitInputRef: RefObject<HTMLInputElement | null>
  className: (id: string) => string
  onPortraitFile: (file: File | undefined) => Promise<void>
  onRemovePortrait: () => Promise<void>
  onCopy: () => Promise<void>
  onExport: () => Promise<void>
  onDelete: () => Promise<void>
  onRollSkill: (skill: CheckSelection) => void
  onAction: (action: CharacterAction) => Promise<boolean>
}

export function ProfileTabV4({
  character,
  snapshot,
  abilities,
  abilityForm,
  skills,
  expertise,
  toolExpertise,
  skillHalfProficiency,
  skillBonusEntries,
  armor,
  weapons,
  tools,
  languages,
  resistances,
  visions,
  capabilities,
  overrides,
  defaultStats,
  effectiveStats,
  raceLabel,
  subraceLabel,
  classLabel,
  shownBackground,
  activeShape,
  spellStatsNodes,
  pending,
  zh,
  portraitInputRef,
  className,
  onPortraitFile,
  onRemovePortrait,
  onCopy,
  onExport,
  onDelete,
  onRollSkill,
  onAction,
}: ProfileTabV4Props) {
  const { t } = useTranslation()
  const l = (cn: string, en: string) => (zh ? cn : en)
  const [overrideDrafts, setOverrideDrafts] = useState<Record<CharacterOverrideKey, string>>({
    armorClass: '',
    speed: '',
    initiative: '',
    maxHp: '',
    proficiencyBonus: '',
  })
  const [overrideErrors, setOverrideErrors] = useState<Partial<Record<CharacterOverrideKey, string>>>({})

  const bonusMap = Object.fromEntries(skillBonusEntries)
  const passivePerception = 10 + (bonusMap.perception ?? Math.floor(((abilities.wis ?? 10) - 10) / 2))
  const passiveInvestigation = 10 + (bonusMap.investigation ?? Math.floor(((abilities.int ?? 10) - 10) / 2))
  const passiveInsight = 10 + (bonusMap.insight ?? Math.floor(((abilities.wis ?? 10) - 10) / 2))
  const toolExpSet = new Set(toolExpertise)

  const submitOverride = (key: CharacterOverrideKey) => {
    const raw = overrideDrafts[key].trim()
    if (!raw) {
      setOverrideErrors(prev => ({ ...prev, [key]: l('请输入整数值', 'Enter an integer') }))
      return
    }
    const parsed = Number(raw)
    if (!Number.isInteger(parsed)) {
      setOverrideErrors(prev => ({ ...prev, [key]: l('必须为整数', 'Must be an integer') }))
      return
    }
    setOverrideErrors(prev => ({ ...prev, [key]: undefined }))
    void onAction({ type: 'setOverride', key, value: parsed }).then(ok => {
      if (ok) setOverrideDrafts(prev => ({ ...prev, [key]: '' }))
    })
  }

  return (
    <div id="character-panel-abilities" role="tabpanel" aria-labelledby="character-tab-abilities" className="space-y-4">
      {/* Hero Character Dossier Header */}
      <section className="v4-panel p-4 sm:p-5" data-testid="character-profile">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="group relative size-24 shrink-0 overflow-hidden rounded-lg border border-frame bg-raised sm:size-28">
            {character.portrait_data_url ? (
              <img
                data-testid="character-portrait"
                src={character.portrait_data_url}
                alt={t('charView.portraitAlt', { name: character.name })}
                className="size-full object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center pb-6 text-brass">
                <span className="font-heading text-3xl font-bold">{characterInitials(character.name)}</span>
              </div>
            )}
            <button
              type="button"
              data-testid="portrait-upload"
              disabled={Boolean(pending)}
              onClick={() => portraitInputRef.current?.click()}
              className="absolute inset-x-0 bottom-0 flex h-8 items-center justify-center gap-1 bg-background/85 text-[11px] font-semibold text-foreground backdrop-blur-sm transition-colors hover:bg-accent"
            >
              <Camera size={13} aria-hidden="true" />
              {pending === 'portrait' ? t('charView.portraitSaving') : l('更换头像', 'Portrait')}
            </button>
            <input
              ref={portraitInputRef}
              data-testid="portrait-input"
              className="sr-only"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={e => void onPortraitFile(e.target.files?.[0])}
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold text-foreground">{character.name}</h2>
              <span className="v4-pill v4-pill--brass v4-mono">Lv.{character.level}</span>
              <span className="v4-pill v4-mono">
                {l('熟练加值', 'PB')} {signed(effectiveStats.proficiencyBonus ?? 2)}
              </span>
            </div>
            <p className="text-sm text-secondary-foreground">
              {raceLabel || (character.race_id ? formatId(character.race_id) : '—')}
              {subraceLabel && ` / ${subraceLabel}`} · {classLabel}
              {character.background_id && ` · ${shownBackground || formatId(character.background_id)}`}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              {character.player_name && <span>{t('charView.player')}: {character.player_name}</span>}
              {character.portrait_data_url && (
                <button
                  type="button"
                  disabled={Boolean(pending)}
                  onClick={() => void onRemovePortrait()}
                  className="text-muted-foreground underline underline-offset-4 hover:text-destructive"
                >
                  {t('charView.removePortrait')}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/characters/${character.id}/edit?step=class`} className="v4-btn v4-btn--primary">
              <Pencil size={15} aria-hidden="true" />
              {t('charView.editLevel')}
            </Link>
            <button type="button" className="v4-btn" disabled={Boolean(pending)} onClick={() => void onCopy()}>
              <Copy size={15} aria-hidden="true" />
              {t('charView.copy')}
            </button>
            <button type="button" className="v4-btn" disabled={Boolean(pending)} onClick={() => void onExport()}>
              <Download size={15} aria-hidden="true" />
              {t('charView.export')}
            </button>
            <ConfirmAction
              trigger={
                <button type="button" disabled={Boolean(pending)} className="v4-btn v4-btn--danger">
                  <Trash2 size={15} aria-hidden="true" />
                  {t('actions.delete')}
                </button>
              }
              title={character.name}
              description={t('charView.deleteConfirm', { name: character.name })}
              actionLabel={t('actions.delete')}
              onConfirm={onDelete}
            />
          </div>
        </div>
      </section>

      {/* Six Ability Scores + Passive Checks */}
      <section className="v4-panel space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <UserRound size={17} className="text-brass" aria-hidden="true" />
            {t('charView.abilityScores')}
          </h2>
          <span className="text-xs text-muted-foreground">{l('点击任意属性查看来源构成', 'Click any ability to inspect breakdown')}</span>
        </div>

        <ProfileAbilityScores
          key={character.id}
          character={character}
          scores={abilities}
          form={abilityForm}
          zh={zh}
          abilityName={key => t(`character.${key}`)}
          className={className}
        />

        {/* Passive Senses Strip */}
        <div className="grid gap-2.5 sm:grid-cols-3">
          {[
            { label: l('被动察觉', 'Passive Perception'), value: passivePerception, skill: 'perception' as const },
            { label: l('被动调查', 'Passive Investigation'), value: passiveInvestigation, skill: 'investigation' as const },
            { label: l('被动洞悉', 'Passive Insight'), value: passiveInsight, skill: 'insight' as const },
          ].map(item => (
            <button
              key={item.skill}
              type="button"
              onClick={() => onRollSkill(item.skill)}
              className="flex items-center justify-between rounded-lg border border-border bg-recess px-3.5 py-2.5 text-left transition-colors hover:border-frame hover:bg-raised"
            >
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <Eye size={14} className="text-brass" aria-hidden="true" />
                {item.label}
              </span>
              <strong className="v4-mono text-lg font-bold text-foreground">{item.value}</strong>
            </button>
          ))}
        </div>

        {spellStatsNodes && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-arcane-edge bg-arcane-surface px-3.5 py-2.5 text-xs font-medium text-arcane">
            <Sparkles size={14} aria-hidden="true" />
            {spellStatsNodes}
          </div>
        )}
      </section>

      {/* Redesigned 18-Skill Matrix with Geometric Proficiency Pips */}
      <section className="v4-panel space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <Shield size={17} className="text-brass" aria-hidden="true" />
            {t('charView.proficiencies')}
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1"><span className="text-muted-foreground">○</span> {l('未熟练', 'None')}</span>
            <span className="inline-flex items-center gap-1"><span className="text-arcane">◐</span> {l('半熟练', 'Half')}</span>
            <span className="inline-flex items-center gap-1"><span className="text-brass">●</span> {l('熟练', 'Proficient')}</span>
            <span className="inline-flex items-center gap-1"><span className="text-success">◆</span> {l('专精', 'Expertise')}</span>
          </div>
        </div>

        {skillBonusEntries.length > 0 && (
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {skillBonusEntries.map(([skillId, bonus]) => {
              const isExp = expertise.includes(skillId)
              const isProf = skills.includes(skillId)
              const isHalf = Boolean(skillHalfProficiency[skillId])
              const pip = isExp ? '◆' : isProf ? '●' : isHalf ? '◐' : '○'
              const pipClass = isExp ? 'text-success' : isProf ? 'text-brass' : isHalf ? 'text-arcane' : 'text-muted-foreground/50'
              const ability = SKILL_ABILITIES[skillId]
              const standardSkill = skillId in checkSkillInfo ? (skillId as keyof typeof checkSkillInfo) : null
              const label = zh ? SKILL_LABELS[skillId] ?? formatId(skillId) : formatId(skillId)

              return (
                <button
                  key={skillId}
                  type="button"
                  disabled={!standardSkill}
                  data-testid={`skill-${skillId}`}
                  onClick={() => standardSkill && onRollSkill(standardSkill)}
                  className="group flex min-h-10 items-center justify-between gap-2 rounded-md border border-border bg-recess px-3 py-1.5 text-left text-sm transition-colors hover:border-frame hover:bg-raised disabled:cursor-default"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={`text-xs ${pipClass}`} aria-hidden="true">{pip}</span>
                    <span className={`truncate ${isExp || isProf ? 'font-semibold text-foreground' : 'text-secondary-foreground'}`}>
                      {label}
                    </span>
                    {ability && <span className="text-[11px] text-muted-foreground uppercase">{t(`character.${ability}`)}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <strong className={`v4-mono text-sm ${isExp ? 'text-success' : isProf ? 'text-brass' : 'text-foreground'}`}>
                      {signed(bonus)}
                    </strong>
                    {standardSkill && <Dices size={13} className="text-muted-foreground opacity-50 transition-opacity group-hover:text-brass group-hover:opacity-100" aria-hidden="true" />}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">{t('charView.armor')}</p>
            <TagPills values={armor} empty={t('charView.none')} />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">{t('charView.weapons')}</p>
            <TagPills values={weapons} empty={t('charView.none')} />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">{t('charView.tools')}</p>
            {tools.length === 0 ? (
              <span className="text-xs text-muted-foreground">{t('charView.none')}</span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {tools.map(tool => (
                  <span key={tool} className={`v4-pill ${toolExpSet.has(tool) ? 'v4-pill--emerald' : ''}`}>
                    {toolExpSet.has(tool) ? '◆ ' : ''}{formatId(tool)}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">{t('charView.languages')}</p>
            <TagPills values={languages} empty={t('charView.none')} />
          </div>
        </div>
      </section>

      {/* Rule Capabilities */}
      {(resistances.length > 0 || visions.length > 0 || capabilities.length > 0) && (
        <section className="v4-panel space-y-3 p-4 sm:p-5">
          <h2 className="border-b border-border pb-2.5 text-base font-bold text-foreground">{t('charView.ruleCapabilities')}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">{t('charView.resistances')}</p>
              <TagPills values={resistances} empty={t('charView.none')} />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">{t('charView.visions')}</p>
              <TagPills values={visions} empty={t('charView.none')} />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">{t('charView.capabilityTags')}</p>
              <TagPills values={capabilities} empty={t('charView.none')} />
            </div>
          </div>
        </section>
      )}

      {/* Validated Custom Overrides */}
      <details className="v4-panel p-4" data-testid="character-overrides">
        <summary className="v3-disclosure">
          <SlidersHorizontal size={15} aria-hidden="true" />
          {t('charView.customOverrides')}
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {OVERRIDE_KEYS.map(key => {
            const isCustom = key in overrides || (key === 'proficiencyBonus' && character.custom_proficiency_bonus != null)
            return (
              <div key={key} className="space-y-2 rounded-lg border border-border bg-recess p-3 text-xs" data-testid={`override-panel-${key}`}>
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-foreground">
                    {activeShape ? l('本体 · ', 'Base · ') : ''}{t(`charView.override.${key}`)}
                  </strong>
                  {isCustom && <span className="v4-pill v4-pill--amber">{l('自定义', 'Custom')}</span>}
                </div>
                <p className="v4-mono text-muted-foreground">
                  {l('规则默认', 'Default')}: {defaultStats[key] ?? '—'} · {l('生效', 'Active')}: <strong className="text-foreground">{effectiveStats[key] ?? '—'}</strong>
                </p>
                <div className="flex items-center gap-1.5">
                  <input
                    data-testid={`override-${key}`}
                    type="number"
                    value={overrideDrafts[key]}
                    placeholder={String(effectiveStats[key] ?? '')}
                    onChange={e => {
                      setOverrideDrafts(prev => ({ ...prev, [key]: e.target.value }))
                      setOverrideErrors(prev => ({ ...prev, [key]: undefined }))
                    }}
                    className="v4-hp-custom-input !w-20 !min-h-8 !text-left !px-2"
                  />
                  <button type="button" data-testid={`save-override-${key}`} className="v4-btn v4-btn--primary v4-btn--sm" disabled={Boolean(pending)} onClick={() => submitOverride(key)}>
                    {t('charView.apply')}
                  </button>
                  <button type="button" data-testid={`reset-override-${key}`} className="v4-btn v4-btn--sm" disabled={Boolean(pending) || !isCustom} onClick={() => void onAction({ type: 'resetOverride', key })}>
                    {t('charView.restoreDefault')}
                  </button>
                </div>
                {overrideErrors[key] && <p role="alert" className="text-xs text-destructive">{overrideErrors[key]}</p>}
              </div>
            )
          })}
        </div>
      </details>

      {character.notes && (
        <section className="v4-panel space-y-2 p-4 sm:p-5">
          <h2 className="text-base font-bold">{t('charView.notes')}</h2>
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{character.notes}</p>
        </section>
      )}

      {snapshot && (snapshot.warnings ?? []).length > 0 && (
        <section className="v4-panel border-warning-edge bg-warning-surface p-4">
          <h2 className="mb-2 text-sm font-bold text-warning">{t('charView.ruleDiagnostics')}</h2>
          <ul className="list-disc space-y-1 pl-5 text-xs text-warning">
            {(snapshot.warnings ?? []).map(warning => <li key={warning}>{warning}</li>)}
          </ul>
        </section>
      )}
    </div>
  )
}
