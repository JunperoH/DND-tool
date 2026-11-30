import { useEarlyStepLocale } from './early-step-locale';
import { VEHICLE_PROFICIENCIES } from '@/lib/fixed-proficiencies'
import { isToolProficiencyChoice } from '@/lib/proficiency-selection'
// ============================================================
// BackgroundStep — Background selection
// ============================================================
import { useEffect, useMemo, useState } from 'react'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Input } from '@/components/ui/input'
import {
  api,
  type BackgroundSummary,
  type EquipmentSummary,
  type RuleChoiceOptionSummary,
  type SkillSummary,
} from '@/lib/api'
import {
  useWizardStore,
  type FeatureChoice,
} from '@/stores/character-creation'
import {
  buildBackgroundChoiceGroups,
  type BackgroundChoiceGroup,
} from '@/lib/background-choice-groups'
import {
  CUSTOM_BACKGROUND_ID,
  validateCustomBackground,
} from '@/lib/custom-background'
import type { CustomBackgroundDefinition } from '@/engine/types'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Safe JSON.parse that returns a fallback on failure. */
function tryParse<T>(json: string | null, fallback: T): T {
  if (!json) return fallback
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

// ---- Constants ----

/** Maps English skill IDs to Chinese names. */
const SKILL_NAME_MAP: Record<string, string> = {
  acrobatics: '杂技',
  'animal-handling': '驯兽',
  arcana: '奥秘',
  athletics: '运动',
  deception: '欺瞒',
  history: '历史',
  insight: '洞察',
  intimidation: '威吓',
  investigation: '调查',
  medicine: '医疗',
  nature: '自然',
  perception: '察觉',
  performance: '表演',
  persuasion: '说服',
  religion: '宗教',
  'sleight-of-hand': '巧手',
  stealth: '隐匿',
  survival: '求生',
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function BackgroundStep() {
  const { tx, isZh, ruleName, ruleDescription } = useEarlyStepLocale();
  // ---- store selectors ----
  const backgroundId = useWizardStore((s) => s.backgroundId)
  const setBackground = useWizardStore((s) => s.setBackground)
  const customBackground = useWizardStore((s) => s.customBackground)
  const setCustomBackground = useWizardStore((s) => s.setCustomBackground)
  const featureChoices = useWizardStore((s) => s.featureChoices)
  const enabledSources = useWizardStore((s) => s.enabledExpansionSources)
  const toggleFeatureChoice = useWizardStore((s) => s.toggleFeatureChoice)
  const setFeatureGroup = useWizardStore((s) => s.setFeatureGroup)
  const clearFeatureGroup = useWizardStore((s) => s.clearFeatureGroup)
  const pruneRuleChoices = useWizardStore((s) => s.pruneRuleChoices)
  const setStepValidation = useWizardStore((s) => s.setStepValidation)

  // ---- local state ----
  const [backgrounds, setBackgrounds] = useState<BackgroundSummary[]>([])
  const [skills, setSkills] = useState<SkillSummary[]>([])
  const [tools, setTools] = useState<Pick<EquipmentSummary, 'id' | 'name_en' | 'name_zh'>[]>([])
  const [languages, setLanguages] = useState<RuleChoiceOptionSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [choiceLoadAttempt, setChoiceLoadAttempt] = useState(0)
  const [choiceResult, setChoiceResult] = useState<{
    backgroundId: string
    groups: BackgroundChoiceGroup[]
    warnings: string[]
    error: string | null
  } | null>(null)

  // ---- data fetching ----
  useEffect(() => {
    let cancelled = false

    Promise.all([
      api.getBackgrounds(),
      api.getSkills(),
      api.getEquipment('tools'),
      api.resolveRuleChoice('choice--race--human--0--1'),
    ])
      .then(([backgroundData, skillData, toolData, languageResult]) => {
        if (!cancelled) {
          setBackgrounds(backgroundData)
          setSkills(skillData)
          setTools([...toolData, ...VEHICLE_PROFICIENCIES])
          setLanguages(languageResult.options)
        }
      })
      .catch((err) => {
        if (!cancelled) setError(String(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [enabledSources, loadAttempt])

  // ---- derived data ----
  const selectedBg = useMemo(
    () => backgrounds.find((b) => b.id === backgroundId) ?? null,
    [backgrounds, backgroundId],
  )
  const isCustom = backgroundId === CUSTOM_BACKGROUND_ID

  useEffect(() => {
    if (loading || error) return
    if (isCustom || !selectedBg) {
      pruneRuleChoices(['background'], [])
      return
    }
    let cancelled = false
    const choices = selectedBg.choices ?? []
    Promise.all(choices.map(async (choice) => {
      if (choice.choice_type !== 'Spell' && (choice.options?.length ?? 0) > 0) {
        return { id: choice.id, options: choice.options ?? [], warnings: [] }
      }
      const result = await api.resolveRuleChoice(choice.id)
      return {
        id: choice.id,
        options: result.resolution.status === 'resolved'
          ? result.options
          : [],
        warnings: result.resolution.warnings,
      }
    }))
      .then((results) => {
        if (cancelled) return
        const groups = buildBackgroundChoiceGroups(
          selectedBg,
          new Map(results.map((result) => [result.id, result.options])),
        )
        pruneRuleChoices(
          ['background'],
          groups.map((group) => group.choiceId),
        )
        const saved = useWizardStore.getState().featureChoices
        for (const group of groups) {
          const picks = saved[group.choiceId] ?? []
          const allowed = picks.filter(pick => group.options.some(option =>
            option.option_id === pick.id && option.option_type === pick.optionType))
          if (allowed.length !== picks.length) setFeatureGroup(group.choiceId, allowed)
        }
        setChoiceResult({
          backgroundId: selectedBg.id,
          groups,
          warnings: [...new Set(
            results.flatMap((result) => result.warnings),
          )],
          error: null,
        })
      })
      .catch((choiceError) => {
        if (!cancelled) {
          setChoiceResult({
            backgroundId: selectedBg.id,
            groups: [],
            warnings: [],
            error: choiceError instanceof Error
              ? choiceError.message
              : String(choiceError),
          })
        }
      })
    return () => { cancelled = true }
  }, [choiceLoadAttempt, enabledSources, error, isCustom, loading, pruneRuleChoices, selectedBg, setFeatureGroup])

  const currentChoiceResult = choiceResult?.backgroundId === backgroundId
    ? choiceResult
    : null
  const choicesComplete = Boolean(
    currentChoiceResult
    && currentChoiceResult.error === null
    && currentChoiceResult.groups.every((group) =>
      (featureChoices[group.choiceId] ?? []).length === group.maxPicks),
  )
  const stepValidation = useMemo(() => {
    if (loading) return { valid: false, message: '正在加载背景数据…' }
    if (error) return { valid: false, message: '背景数据加载失败，请重新加载' }
    if (isCustom) return validateCustomBackground(customBackground)
    if (!selectedBg) return { valid: false, message: '请选择一个背景' }
    if (!currentChoiceResult) return { valid: false, message: '正在加载背景规则选择…' }
    if (currentChoiceResult.error) {
      return { valid: false, message: '背景规则选择加载失败' }
    }
    if (!choicesComplete) return { valid: false, message: '请完成全部背景规则选择' }
    return { valid: true }
  }, [choicesComplete, currentChoiceResult, customBackground, error, isCustom, loading, selectedBg])

  useEffect(() => {
    setStepValidation(3, stepValidation)
  }, [setStepValidation, stepValidation])

  // ---- loading / error states ----
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">{tx("加载中...")}</div>
    )
  }

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
        <p className="text-destructive">{tx("背景数据加载失败：")}{tx('无法连接规则数据库，请确认本地规则服务正在运行后重试。')}</p>
        <button
          type="button"
          className="mt-4 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground hover:opacity-90"
          onClick={() => {
            setLoading(true)
            setError(null)
            setLoadAttempt((attempt) => attempt + 1)
          }}
        >{tx("重新加载")}</button>
      </div>
    )
  }

  // ---- render ----
  return (
    <div className="space-y-6">
      {/* ===== Header ===== */}
      <div>
        <h3 className="text-lg font-semibold">{tx("选择背景")}</h3>
        <p className="text-sm text-muted-foreground">{tx("背景决定了你的角色在冒险之前的经历和身份")}</p>
      </div>

      {/* ===== Background cards grid ===== */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          role="button"
          tabIndex={0}
          aria-pressed={isCustom}
          className={`cursor-pointer transition-colors ${
            isCustom ? 'ring-2 ring-primary' : 'hover:ring-1 hover:ring-ring/50'
          }`}
          onClick={() => setBackground(CUSTOM_BACKGROUND_ID)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              setBackground(CUSTOM_BACKGROUND_ID)
            }
          }}
        >
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2">
              <span>{tx("自设背景")}{isZh && <span className="ml-1 text-xs font-normal text-muted-foreground">Custom Background</span>}</span>
              {isCustom && <Badge>{tx("已选择")}</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p>{tx("任选两项技能熟练，工具熟练与额外语言合计任选两项。")}</p>
            <p>{tx("特性和初始装备分别借用一个既有背景。")}</p>
          </CardContent>
        </Card>
        {backgrounds.map((bg) => {
          const isSelected = bg.id === backgroundId
          const skills: string[] = tryParse(bg.skill_prof_json, [])

          return (
            <Card
              key={bg.id}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              className={`cursor-pointer transition-colors ${
                isSelected
                  ? 'ring-2 ring-primary'
                  : 'hover:ring-1 hover:ring-ring/50'
              }`}
              onClick={() => setBackground(bg.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  setBackground(bg.id)
                }
              }}
            >
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2">
                  <span>
                    {ruleName(bg)}
                    {isZh && bg.name_zh && (
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        {bg.name_en}
                      </span>
                    )}
                  </span>
                  {isSelected && <Badge variant="default">{tx("已选择")}</Badge>}
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-3">
                {/* Skill proficiencies */}
                {skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((skill) => (
                      <Badge key={skill} variant="secondary">
                        {tx(SKILL_NAME_MAP[skill] || skill)}
                      </Badge>
                    ))}
                  </div>
                )}

                {/* Tool proficiencies */}
                {ruleDescription({ desc_zh: bg.tool_prof_desc_zh, desc_en: bg.tool_prof_desc_en }) && (
                  <div className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground/80">{tx("工具熟练:")}</span>{' '}
                    {ruleDescription({ desc_zh: bg.tool_prof_desc_zh, desc_en: bg.tool_prof_desc_en })}
                  </div>
                )}

                <Separator />

                {/* Feature */}
                {ruleName({ name_zh: bg.feature_name_zh, name_en: bg.feature_name_en }) && (
                  <div className="space-y-1">
                    <p className="text-sm font-medium">
                      {ruleName({ name_zh: bg.feature_name_zh, name_en: bg.feature_name_en })}
                    </p>
                    {ruleDescription({ desc_zh: bg.feature_desc_zh, desc_en: bg.feature_desc_en }) && (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {ruleDescription({ desc_zh: bg.feature_desc_zh, desc_en: bg.feature_desc_en })}
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>

      {isCustom && (
        <CustomBackgroundEditor
          backgrounds={backgrounds}
          skills={skills}
          tools={tools}
          languages={languages}
          value={customBackground}
          onChange={setCustomBackground}
        />
      )}

      {/* ===== Selected background detail ===== */}
      {selectedBg && (
        <>
          <Separator />
          <div className="rounded-lg border border-border bg-card p-4 space-y-2">
            <h4 className="font-medium">{tx("已选背景:")}{' '}
              {ruleName(selectedBg)}
            </h4>
            {ruleName({ name_zh: selectedBg.feature_name_zh, name_en: selectedBg.feature_name_en }) &&
              (selectedBg.feature_desc_zh || selectedBg.feature_desc_en) && (
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground/80">
                    {ruleName({ name_zh: selectedBg.feature_name_zh, name_en: selectedBg.feature_name_en })}
                  </span>{' '}
                  — {ruleDescription({ desc_zh: selectedBg.feature_desc_zh, desc_en: selectedBg.feature_desc_en })}
                </p>
              )}
          </div>

          {currentChoiceResult?.error && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <p>{tx("背景选择加载失败：")}{tx('无法连接规则数据库，请确认本地规则服务正在运行后重试。')}</p>
              <button
                type="button"
                className="mt-3 rounded-md border border-destructive/40 px-3 py-1.5 text-xs hover:bg-destructive/10"
                onClick={() => {
                  setChoiceResult(null)
                  setChoiceLoadAttempt((attempt) => attempt + 1)
                }}
              >{tx("重新加载")}</button>
            </div>
          )}

          {(currentChoiceResult?.warnings.length ?? 0) > 0 && (
            <div className="rounded-md border border-warning-edge bg-warning-surface px-4 py-3 text-sm text-warning">
              {isZh ? '部分规则选项无法解析，请核对规则来源后重试。' : 'Some rule options could not be resolved. Check your rule sources and retry.'}
            </div>
          )}

          {(currentChoiceResult?.groups.length ?? 0) > 0 && (
            <div className="space-y-3">
              <h4 className="font-medium">{tx("背景规则选择")}</h4>
              {currentChoiceResult!.groups.map((group) => {
                const selected = featureChoices[group.choiceId] ?? []
                const selectedOutside = new Set(
                  Object.entries(featureChoices)
                    .filter(([choiceId]) => choiceId !== group.choiceId)
                    .flatMap(([, choices]) => choices.map(
                      (choice) => `${choice.optionType}:${choice.id}`,
                    )),
                )
                return (
                  <Card key={group.choiceId} data-testid={`wizard-background-choice-${group.choiceId}`}>
                    <CardHeader className="px-4 pb-2 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-sm">
                          {ruleName(group)}
                        </CardTitle>
                        <Badge
                          variant={
                            selected.length >= group.maxPicks
                              ? 'default'
                              : 'secondary'
                          }
                        >
                          {selected.length}/{group.maxPicks}
                        </Badge>
                        {selected.length > 0 && (
                          <button
                            type="button"
                            onClick={() => clearFeatureGroup(group.choiceId)}
                            className="ml-auto text-xs text-muted-foreground hover:text-destructive"
                          >{tx("清除")}</button>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="flex flex-wrap gap-1.5 px-4 pb-3">
                      {group.options.map((option) => {
                        const isSelected = selected.some(
                          (choice) => choice.id === option.option_id,
                        )
                        const atMax =
                          !isSelected && selected.length >= group.maxPicks
                        const storedChoice: FeatureChoice = {
                          id: option.option_id,
                          choiceId: group.choiceId,
                          ownerType: 'background',
                          ownerId: group.ownerId,
                          optionType: option.option_type,
                          level: 0,
                          name_zh: option.name_zh,
                          name_en: option.name_en ?? option.option_id,
                          metadata_json: option.metadata_json,
                        }
                        const duplicate = !isSelected && storedChoice.optionType !== 'skill'
                          && !isToolProficiencyChoice(storedChoice)
                          && selectedOutside.has(`${option.option_type}:${option.option_id}`)
                        return (
                          <button
                            type="button"
                            key={`${option.option_type}:${option.option_id}`}
                            disabled={atMax || duplicate}
                            onClick={() =>
                              toggleFeatureChoice(
                                group.choiceId,
                                storedChoice,
                              )}
                            className={[
                              'rounded-md border px-2 py-1 text-xs font-medium transition-colors',
                              isSelected
                                ? 'border-primary bg-primary/10 text-foreground'
                                : atMax || duplicate
                                  ? 'cursor-not-allowed border-border opacity-40'
                                  : 'border-border text-muted-foreground hover:border-primary/50 hover:text-foreground',
                            ].join(' ')}
                          >
                            {ruleName(option)}
                          </button>
                        )
                      })}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function CustomBackgroundEditor({
  backgrounds,
  skills,
  tools,
  languages,
  value,
  onChange,
}: {
  backgrounds: BackgroundSummary[]
  skills: SkillSummary[]
  tools: Pick<EquipmentSummary, 'id' | 'name_en' | 'name_zh'>[]
  languages: RuleChoiceOptionSummary[]
  value: CustomBackgroundDefinition
  onChange: (value: CustomBackgroundDefinition) => void
}) {
  const { tx, ruleName } = useEarlyStepLocale();
  const update = (patch: Partial<CustomBackgroundDefinition>) =>
    onChange({ ...value, ...patch })
  const toggle = (field: 'skillProficiencies' | 'toolProficiencies' | 'languages', id: string) => {
    const current = value[field]
    const selected = current.includes(id)
    const limit = field === 'skillProficiencies'
      ? 2
      : 2 - (field === 'toolProficiencies'
        ? value.languages.length
        : value.toolProficiencies.length)
    if (!selected && current.length >= limit) return
    update({
      [field]: selected
        ? current.filter((item) => item !== id)
        : [...current, id],
    })
  }
  const validation = validateCustomBackground(value)
  const backgroundName = (background: BackgroundSummary) =>
    ruleName(background)

  return (
    <Card className="border-primary/30">
      <CardHeader>
        <CardTitle>{tx("配置自设背景")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">{tx("背景名称")}</span>
          <Input
            value={value.name}
            placeholder={tx("例如：边境抄写员")}
            onChange={(event) => update({ name: event.target.value })}
          />
        </label>

        <OptionGrid
          title={tx("技能熟练（选 2 项）")}
          selected={value.skillProficiencies}
          options={skills.map((skill) => ({
            id: skill.id,
            name: ruleName(skill),
          }))}
          max={2}
          onToggle={(id) => toggle('skillProficiencies', id)}
        />

        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{tx("工具与额外语言（合计选 2 项）")}</span>
            <Badge variant="secondary">
              {value.toolProficiencies.length + value.languages.length}/2
            </Badge>
          </div>
          <OptionGrid
            title={tx("工具熟练")}
            selected={value.toolProficiencies}
            options={tools.map((tool) => ({
              id: tool.id,
              name: ruleName(tool),
            }))}
            max={2 - value.languages.length}
            onToggle={(id) => toggle('toolProficiencies', id)}
          />
          <OptionGrid
            title={tx("额外语言")}
            selected={value.languages}
            options={languages.map((language) => ({
              id: language.option_id,
              name: ruleName(language),
            }))}
            max={2 - value.toolProficiencies.length}
            onToggle={(id) => toggle('languages', id)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm">
            <span className="font-medium">{tx("借用背景特性")}</span>
            <select
              className="h-9 w-full rounded-md border border-input bg-background px-3"
              value={value.featureBackgroundId}
              onChange={(event) => update({ featureBackgroundId: event.target.value })}
            >
              <option value="">{tx("请选择")}</option>
              {backgrounds.map((background) => (
                <option key={background.id} value={background.id}>
                  {backgroundName(background)} — {ruleName({ name_zh: background.feature_name_zh, name_en: background.feature_name_en })}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5 text-sm">
            <span className="font-medium">{tx("借用背景装备包")}</span>
            <select
              className="h-9 w-full rounded-md border border-input bg-background px-3"
              value={value.equipmentBackgroundId}
              onChange={(event) => update({ equipmentBackgroundId: event.target.value })}
            >
              <option value="">{tx("请选择")}</option>
              {backgrounds.map((background) => (
                <option key={background.id} value={background.id}>
                  {backgroundName(background)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!validation.valid && (
          <p className="text-sm text-warning">{tx(validation.message)}</p>
        )}
      </CardContent>
    </Card>
  )
}

function OptionGrid({
  title,
  selected,
  options,
  max,
  onToggle,
}: {
  title: string
  selected: string[]
  options: Array<{ id: string; name: string }>
  max: number
  onToggle: (id: string) => void
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <span>{title}</span>
        <Badge variant="outline">{selected.length}/{Math.max(max, selected.length)}</Badge>
      </div>
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-md border p-2">
        {options.map((option) => {
          const active = selected.includes(option.id)
          const disabled = !active && selected.length >= max
          return (
            <button
              key={option.id}
              type="button"
              disabled={disabled}
              onClick={() => onToggle(option.id)}
              className={`rounded-md border px-2 py-1 text-xs ${
                active
                  ? 'border-primary bg-primary/10'
                  : disabled
                    ? 'cursor-not-allowed opacity-35'
                    : 'hover:border-primary/50'
              }`}
            >
              {option.name}
            </button>
          )
        })}
      </div>
    </section>
  )
}
