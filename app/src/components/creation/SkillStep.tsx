import { useEarlyStepLocale } from './early-step-locale';
// ============================================================
// Skill and class proficiency selection
// ============================================================
import { useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  useWizardStore,
  type FeatureChoice,
} from '@/stores/character-creation'
import { api } from '@/lib/api'
import type {
  BackgroundSummary,
  ClassSummary,
  EquipmentSummary,
  RaceDetail,
  SkillSummary,
} from '@/lib/api'
import { parseJson } from '@/engine/types'
import type { AbilityKey } from '@/engine/types'
import {
  buildClassProficiencyGroups,
  fixedRacialSkillIds,
  type ClassProficiencyChoiceGroup,
} from '@/lib/skill-choice-groups'
import {
  selectedChoicesByType,
  selectedOptionIdsByType,
} from '@/lib/rule-choice-selections'
import { RACE_CHOICE_OWNER_TYPES } from '@/lib/race-choice-groups'
import { cn } from '@/lib/utils'
import { CUSTOM_BACKGROUND_ID } from '@/lib/custom-background'
import {
  fixedBackgroundToolIds,
  fixedClassToolIds,
} from '@/lib/fixed-proficiencies'
import {
  buildExpertiseCandidates,
  buildProficiencyReplacementPlan,
  type ExpertiseCandidate,
  type ProficiencyReplacementPlan,
  type ProficiencySource,
} from '@/lib/proficiency-selection'
import {
  SKILL_PROFICIENCY_LABELS,
  type SkillProficiencyState,
} from '@/engine/skill-proficiency'

const ABILITY_LABELS: Record<AbilityKey, string> = {
  str: '力量',
  dex: '敏捷',
  con: '体质',
  int: '智力',
  wis: '感知',
  cha: '魅力',
}

const SKILL_REPLACEMENT_CHOICE_ID = 'choice--proficiency-replacement--skill'
const TOOL_REPLACEMENT_CHOICE_ID = 'choice--proficiency-replacement--tool'

function isToolChoice(choice: FeatureChoice): boolean {
  if (choice.optionType !== 'equipment') return false
  try {
    const metadata = JSON.parse(choice.metadata_json ?? '{}') as {
      category?: string
    }
    return metadata.category === 'tools'
  } catch {
    return false
  }
}

export default function SkillStep() {
  const { tx, ruleName } = useEarlyStepLocale();
  const wizardClasses = useWizardStore((state) => state.classes)
  const backgroundId = useWizardStore((state) => state.backgroundId)
  const raceId = useWizardStore((state) => state.raceId)
  const subraceId = useWizardStore((state) => state.subraceId)
  const featureChoices = useWizardStore((state) => state.featureChoices)
  const customBackground = useWizardStore((state) => state.customBackground)
  const toggleFeatureChoice = useWizardStore(
    (state) => state.toggleFeatureChoice,
  )
  const clearFeatureGroup = useWizardStore(
    (state) => state.clearFeatureGroup,
  )
  const pruneRuleChoices = useWizardStore(
    (state) => state.pruneRuleChoices,
  )
  const pruneChoicesByOptionType = useWizardStore(
    (state) => state.pruneChoicesByOptionType,
  )
  const setStepValidation = useWizardStore(
    (state) => state.setStepValidation,
  )

  const [classDataMap, setClassDataMap] =
    useState<Record<string, ClassSummary>>({})
  const [backgroundData, setBackgroundData] =
    useState<BackgroundSummary | null>(null)
  const [raceData, setRaceData] = useState<RaceDetail | null>(null)
  const [skillsData, setSkillsData] = useState<SkillSummary[]>([])
  const [toolsData, setToolsData] = useState<EquipmentSummary[]>([])
  const [loadedKey, setLoadedKey] = useState('')
  const [errorResult, setErrorResult] = useState<{
    key: string
    message: string
  } | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)

  const loadKey = [
    wizardClasses.map((item) => item.classId).join(','),
    backgroundId,
    raceId,
    loadAttempt,
  ].join('|')

  useEffect(() => {
    let cancelled = false

    Promise.all([
      Promise.all(
        wizardClasses.map((wizardClass) => api.getClass(wizardClass.classId)),
      ),
      api.getBackgrounds(),
      raceId ? api.getRace(raceId) : Promise.resolve(null),
      api.getSkills(),
      api.getEquipment('tools'),
    ])
      .then(([classes, backgrounds, race, skills, tools]) => {
        if (cancelled) return
        setClassDataMap(Object.fromEntries(
          classes.map((classData) => [classData.id, classData]),
        ))
        setBackgroundData(
          backgrounds.find((background) => background.id === backgroundId)
            ?? null,
        )
        setRaceData(race)
        setSkillsData(skills)
        setToolsData(tools)
        setErrorResult(null)
        setLoadedKey(loadKey)
      })
      .catch((loadError) => {
        if (!cancelled) {
          setErrorResult({
            key: loadKey,
            message: loadError instanceof Error
              ? loadError.message
              : String(loadError),
          })
          setLoadedKey(loadKey)
        }
      })

    return () => { cancelled = true }
  }, [backgroundId, loadKey, raceId, wizardClasses])

  const loading = loadedKey !== loadKey
  const error = errorResult?.key === loadKey ? errorResult.message : null

  const skillNameMap = useMemo(
    () => Object.fromEntries(
      skillsData.map((skill) => [
        skill.id,
        ruleName(skill),
      ]),
    ),
    [skillsData, ruleName],
  )
  const toolNameMap = useMemo(
    () => Object.fromEntries(
      toolsData.map((tool) => [tool.id, ruleName(tool)]),
    ),
    [toolsData, ruleName],
  )

  const choiceNames = Object.fromEntries([...skillsData, ...toolsData].map((item) => [item.id, { name_zh: item.name_zh, name_en: item.name_en }]));

  const allSkills = useMemo(
    () => skillsData.map((skill) => ({
      id: skill.id,
      name: ruleName(skill),
      ability: skill.ability_id as AbilityKey,
    })),
    [skillsData, ruleName],
  )

  const classGroups = useMemo(
    () => wizardClasses.flatMap((wizardClass, classIndex) => {
      const classData = classDataMap[wizardClass.classId]
      return classData
        ? buildClassProficiencyGroups(classData, classIndex).map((group) => ({ ...group, className: ruleName(classData) }))
        : []
    }),
    [classDataMap, wizardClasses, ruleName],
  )
  const skillGroups = classGroups.filter(
    (group) => group.optionType === 'skill',
  )
  const toolGroups = classGroups.filter(
    (group) => group.optionType === 'equipment',
  )

  const backgroundSkills = useMemo(
    () => [...new Set([
      ...(backgroundId === CUSTOM_BACKGROUND_ID
        ? customBackground.skillProficiencies
        : backgroundData
          ? parseJson<string[]>(backgroundData.skill_prof_json, [])
          : []),
      ...selectedOptionIdsByType(featureChoices, 'skill', ['background']),
    ])],
    [
      backgroundData,
      backgroundId,
      customBackground.skillProficiencies,
      featureChoices,
    ],
  )
  const racialSkills = useMemo(
    () => [...new Set([
      ...fixedRacialSkillIds(raceData, subraceId),
      ...selectedOptionIdsByType(
        featureChoices,
        'skill',
        RACE_CHOICE_OWNER_TYPES,
      ),
    ])],
    [featureChoices, raceData, subraceId],
  )
  const autoGrantedSet = useMemo(
    () => new Set([...backgroundSkills, ...racialSkills]),
    [backgroundSkills, racialSkills],
  )

  useEffect(() => {
    if (loading) return
    pruneRuleChoices(
      ['class'],
      classGroups.map((group) => group.choiceId),
    )
  }, [classGroups, loading, pruneRuleChoices])

  const selectedSkillReplacementIds = useMemo(
    () => (featureChoices[SKILL_REPLACEMENT_CHOICE_ID] ?? [])
      .map((choice) => choice.id),
    [featureChoices],
  )
  const selectedToolReplacementIds = useMemo(
    () => (featureChoices[TOOL_REPLACEMENT_CHOICE_ID] ?? [])
      .map((choice) => choice.id),
    [featureChoices],
  )
  const skillSources = useMemo<ProficiencySource[]>(() => [
    { sourceId: `background:${backgroundId}`, proficiencyIds: backgroundSkills },
    { sourceId: `race:${raceId}`, proficiencyIds: racialSkills },
    ...skillGroups.map((group) => ({
      sourceId: `class:${group.classId}:${group.choiceId}`,
      proficiencyIds: (featureChoices[group.choiceId] ?? [])
        .filter((choice) => choice.optionType === 'skill')
        .map((choice) => choice.id),
    })),
  ].filter((source) => source.proficiencyIds.length > 0), [
    backgroundId,
    backgroundSkills,
    featureChoices,
    raceId,
    racialSkills,
    skillGroups,
  ])
  const skillReplacementPlan = useMemo(
    () => buildProficiencyReplacementPlan(
      allSkills.map((skill) => skill.id),
      skillSources,
      selectedSkillReplacementIds,
    ),
    [allSkills, selectedSkillReplacementIds, skillSources],
  )

  const selectedToolChoices = useMemo(
    () => selectedChoicesByType(featureChoices, 'equipment')
      .filter((choice) => isToolChoice(choice)
        && choice.ownerType !== 'proficiency_replacement'),
    [featureChoices],
  )
  const toolSources = useMemo<ProficiencySource[]>(() => {
    const backgroundToolIds = [
      ...(backgroundId === CUSTOM_BACKGROUND_ID
        ? customBackground.toolProficiencies
        : fixedBackgroundToolIds(backgroundId)),
      ...selectedToolChoices
        .filter((choice) => choice.ownerType === 'background')
        .map((choice) => choice.id),
    ]
    const raceToolIds = selectedToolChoices
      .filter((choice) => RACE_CHOICE_OWNER_TYPES.includes(choice.ownerType))
      .map((choice) => choice.id)
    return [
      { sourceId: `background:${backgroundId}`, proficiencyIds: backgroundToolIds },
      { sourceId: `race:${raceId}`, proficiencyIds: raceToolIds },
      ...wizardClasses.map((wizardClass) => ({
        sourceId: `class:${wizardClass.classId}`,
        proficiencyIds: [
          ...fixedClassToolIds([wizardClass.classId]),
          ...selectedToolChoices
            .filter((choice) => choice.ownerType === 'class'
              && choice.classId === wizardClass.classId)
            .map((choice) => choice.id),
        ],
      })),
    ].filter((source) => source.proficiencyIds.length > 0)
  }, [
    backgroundId,
    customBackground.toolProficiencies,
    raceId,
    selectedToolChoices,
    wizardClasses,
  ])
  const toolReplacementPlan = useMemo(
    () => buildProficiencyReplacementPlan(
      toolsData.map((tool) => tool.id),
      toolSources,
      selectedToolReplacementIds,
    ),
    [selectedToolReplacementIds, toolSources, toolsData],
  )

  useEffect(() => {
    if (loading) return
    const syncReplacementGroup = (
      choiceId: string,
      plan: ProficiencyReplacementPlan,
    ) => {
      const current = featureChoices[choiceId] ?? []
      const validIds = plan.validSelectedIds.slice(0, plan.requiredCount)
      const validSet = new Set(validIds)
      const next = current.filter((choice) => validSet.has(choice.id))
      const unchanged = next.length === current.length
        && next.every((choice, index) => choice.id === current[index]?.id)
      if (!unchanged) {
        useWizardStore.getState().setFeatureGroup(choiceId, next)
      }
    }
    syncReplacementGroup(SKILL_REPLACEMENT_CHOICE_ID, skillReplacementPlan)
    syncReplacementGroup(TOOL_REPLACEMENT_CHOICE_ID, toolReplacementPlan)
  }, [
    featureChoices,
    loading,
    skillReplacementPlan,
    toolReplacementPlan,
  ])

  const activeSkillSet = useMemo(() => new Set([
    ...skillSources.flatMap((source) => source.proficiencyIds),
    ...skillReplacementPlan.validSelectedIds,
  ]), [skillReplacementPlan.validSelectedIds, skillSources])
  const activeToolSet = useMemo(() => new Set([
    ...toolSources.flatMap((source) => source.proficiencyIds),
    ...toolReplacementPlan.validSelectedIds,
  ]), [toolReplacementPlan.validSelectedIds, toolSources])
  const expertiseSkillSet = useMemo(
    () => new Set(selectedOptionIdsByType(
      featureChoices,
      'skill_expertise',
      ['class_feature'],
    )),
    [featureChoices],
  )
  const expertiseToolSet = useMemo(
    () => new Set(selectedOptionIdsByType(
      featureChoices,
      'tool_expertise',
      ['class_feature'],
    )),
    [featureChoices],
  )
  const hasJackOfAllTrades = wizardClasses.some(
    (wizardClass) => wizardClass.classId === 'bard' && wizardClass.level >= 2,
  )
  const hasRemarkableAthlete = wizardClasses.some(
    (wizardClass) => wizardClass.classId === 'fighter'
      && wizardClass.subclassId === 'champion'
      && wizardClass.level >= 7,
  )
  const remarkableAthleteSkills = useMemo(
    () => new Set(['acrobatics', 'athletics', 'sleight-of-hand', 'stealth']),
    [],
  )

  function skillProficiencyState(skillId: string): SkillProficiencyState {
    if (expertiseSkillSet.has(skillId)) return 'expertise'
    if (activeSkillSet.has(skillId)) return 'proficient'
    if (hasRemarkableAthlete && remarkableAthleteSkills.has(skillId)) {
      return 'half-up'
    }
    if (hasJackOfAllTrades) return 'half-down'
    return 'none'
  }
  const expertiseGroups = useMemo(
    () => wizardClasses.flatMap((wizardClass, classIndex) => {
      const specs = wizardClass.classId === 'rogue'
        ? [{ level: 1, picks: 2 }, { level: 6, picks: 2 }]
        : wizardClass.classId === 'bard'
          ? [{ level: 3, picks: 2 }, { level: 10, picks: 2 }]
          : []
      const className = ruleName(classDataMap[wizardClass.classId]) || wizardClass.classId
      return specs
        .filter((spec) => wizardClass.level >= spec.level)
        .map((spec) => ({
          choiceId: `choice--class-expertise--${classIndex}--${spec.level}`,
          classId: wizardClass.classId,
          className,
          level: spec.level,
          maxPicks: spec.picks,
        }))
    }),
    [classDataMap, wizardClasses, ruleName],
  )
  const expertiseChoiceIds = useMemo(
    () => expertiseGroups.map((group) => group.choiceId),
    [expertiseGroups],
  )
  const expertiseCandidates = useMemo(
    () => Object.fromEntries(expertiseGroups.map((group) => [
      group.choiceId,
      buildExpertiseCandidates(
        group.classId,
        [...activeSkillSet],
        [...activeToolSet],
      ),
    ])),
    [activeSkillSet, activeToolSet, expertiseGroups],
  )

  useEffect(() => {
    if (loading) return
    pruneChoicesByOptionType(
      'skill_expertise',
      expertiseChoiceIds,
      ['class_feature'],
    )
    pruneChoicesByOptionType(
      'tool_expertise',
      expertiseChoiceIds,
      ['class_feature'],
    )
    for (const group of expertiseGroups) {
      const selected = featureChoices[group.choiceId] ?? []
      const candidateKeys = new Set(
        (expertiseCandidates[group.choiceId] ?? [])
          .map((candidate) => `${candidate.kind}:${candidate.id}`),
      )
      const valid = selected.filter((choice) => candidateKeys.has(
        `${choice.optionType === 'tool_expertise' ? 'tool' : 'skill'}:${choice.id}`,
      ))
      if (valid.length !== selected.length) {
        useWizardStore.getState().setFeatureGroup(group.choiceId, valid)
      }
    }
  }, [
    expertiseCandidates,
    expertiseChoiceIds,
    expertiseGroups,
    featureChoices,
    loading,
    pruneChoicesByOptionType,
  ])
  const selectedSkillCount = skillGroups.reduce(
    (sum, group) => sum + (featureChoices[group.choiceId]?.length ?? 0),
    0,
  )
  const totalSkillCount = skillGroups.reduce(
    (sum, group) => sum + group.maxPicks,
    0,
  )
  const choicesComplete = [
    ...classGroups,
    ...expertiseGroups,
  ].every(
    (group) => (featureChoices[group.choiceId] ?? []).length === group.maxPicks,
  ) && skillReplacementPlan.complete && toolReplacementPlan.complete
  const stepValidation = useMemo(() => {
    if (loading) return { valid: false, message: '正在加载技能与熟练项…' }
    if (error) return { valid: false, message: '技能与熟练项加载失败，请重新加载' }
    if (!skillReplacementPlan.complete || !toolReplacementPlan.complete) {
      return { valid: false, message: '请为重复获得的熟练选择不重复的替代项' }
    }
    if (!choicesComplete) return { valid: false, message: '请完成全部职业技能、工具与专精选项' }
    return { valid: true }
  }, [
    choicesComplete,
    error,
    loading,
    skillReplacementPlan.complete,
    toolReplacementPlan.complete,
  ])

  useEffect(() => {
    setStepValidation(5, stepValidation)
  }, [setStepValidation, stepValidation])

  if (loading) {
    return (
      <Card>
        <CardHeader><CardTitle>{tx("技能与熟练项")}</CardTitle></CardHeader>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">{tx("加载中...")}</CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card>
        <CardHeader><CardTitle>{tx("技能与熟练项")}</CardTitle></CardHeader>
        <CardContent className="py-12 text-center text-sm text-destructive">
          <p>{tx("加载失败：")}{tx('无法连接规则数据库，请确认本地规则服务正在运行后重试。')}</p>
          <Button
            className="mt-4"
            variant="outline"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >{tx("重新加载")}</Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{tx("技能与熟练项")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {backgroundSkills.length > 0 && (
          <GrantedSkills
            title={tx("背景技能")}
            skills={backgroundSkills}
            skillNameMap={skillNameMap}
          />
        )}

        {racialSkills.length > 0 && (
          <GrantedSkills
            title={tx("种族技能")}
            skills={racialSkills}
            skillNameMap={skillNameMap}
          />
        )}

        {(backgroundSkills.length > 0 || racialSkills.length > 0) && (
          <Separator />
        )}

        {skillGroups.length > 0 ? (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Label className="text-sm font-medium">{tx("职业技能选择")}</Label>
                <Badge variant="secondary" className="tabular-nums">{tx('已选')} {selectedSkillCount}/{totalSkillCount}
                </Badge>
              </div>
              {selectedSkillCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    skillGroups.forEach((group) =>
                      clearFeatureGroup(group.choiceId))}
                >{tx("清空职业技能")}</Button>
              )}
            </div>
            {skillGroups.map((group) => (
              <ProficiencyGroup
                key={group.choiceId}
                group={group}
                featureChoices={featureChoices}
                duplicateHintIds={autoGrantedSet}
                optionName={(option) =>
                  skillNameMap[option.option_id] ?? ruleName(option)}
                optionSuffix={(option) => {
                  const skill = skillsData.find(
                    (item) => item.id === option.option_id,
                  )
                  return skill
                    ? tx(ABILITY_LABELS[skill.ability_id as AbilityKey])
                    : null
                }}
                onToggle={toggleFeatureChoice}
                onClear={clearFeatureGroup}
              />
            ))}
          </section>
        ) : (
          <div className="rounded-lg border border-dashed border-border/60 py-10 text-center text-sm text-muted-foreground">{tx("当前职业没有可选技能；多职业只有吟游诗人、游侠和游荡者额外获得一个技能。")}</div>
        )}

        {toolGroups.length > 0 && (
          <>
            <Separator />
            <section className="space-y-3">
              <Label className="text-sm font-medium">{tx("职业工具与乐器")}</Label>
              {toolGroups.map((group) => (
                <ProficiencyGroup
                  key={group.choiceId}
                  group={group}
                  featureChoices={featureChoices}
                  duplicateHintIds={new Set(
                    toolSources
                      .filter((source) => !source.sourceId.startsWith(
                        `class:${group.classId}`,
                      ))
                      .flatMap((source) => [...source.proficiencyIds]),
                  )}
                  optionName={(option) =>
                    ruleName(option)}
                  optionSuffix={() => null}
                  onToggle={toggleFeatureChoice}
                  onClear={clearFeatureGroup}
                />
              ))}
            </section>
          </>
        )}

        {activeToolSet.size > 0 && (
          <section className="space-y-2">
            <Label className="text-sm font-medium">{tx("当前工具熟练")}</Label>
            <div className="flex flex-wrap gap-1.5">
              {[...activeToolSet].map((toolId) => (
                <span
                  key={toolId}
                  data-tool-id={toolId}
                  data-proficiency-state={
                    expertiseToolSet.has(toolId) ? 'expertise' : 'proficient'
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
                >
                  {toolNameMap[toolId] ?? toolId}
                  <Badge
                    variant={expertiseToolSet.has(toolId) ? 'default' : 'secondary'}
                    className="px-1 py-0 text-xs font-normal"
                  >
                    {expertiseToolSet.has(toolId) ? tx('双倍熟练') : tx('有熟练')}
                  </Badge>
                </span>
              ))}
            </div>
          </section>
        )}

        {(skillReplacementPlan.requiredCount > 0
          || toolReplacementPlan.requiredCount > 0) && (
          <>
            <Separator />
            <section className="space-y-3">
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                <Label className="text-sm font-medium text-amber-800 dark:text-amber-200">{tx("重复熟练替代")}</Label>
                <p className="mt-1 text-xs leading-relaxed text-amber-800/80 dark:text-amber-200/80">{tx("2014规则：从两个来源获得同一种熟练时，不会变成双倍熟练；请为每个重复项选择一个同类且尚未熟练的替代项。")}</p>
              </div>
              {skillReplacementPlan.requiredCount > 0 && (
                <ReplacementGroup
                  kind="skill"
                  choiceId={SKILL_REPLACEMENT_CHOICE_ID}
                  plan={skillReplacementPlan}
                  selected={featureChoices[SKILL_REPLACEMENT_CHOICE_ID] ?? []}
                  choiceNames={choiceNames}
                  nameForId={(id) => skillNameMap[id] ?? id}
                  onToggle={toggleFeatureChoice}
                  onClear={clearFeatureGroup}
                />
              )}
              {toolReplacementPlan.requiredCount > 0 && (
                <ReplacementGroup
                  kind="tool"
                  choiceId={TOOL_REPLACEMENT_CHOICE_ID}
                  plan={toolReplacementPlan}
                  selected={featureChoices[TOOL_REPLACEMENT_CHOICE_ID] ?? []}
                  choiceNames={choiceNames}
                  nameForId={(id) => toolNameMap[id] ?? id}
                  onToggle={toggleFeatureChoice}
                  onClear={clearFeatureGroup}
                />
              )}
            </section>
          </>
        )}

        {expertiseGroups.length > 0 && (
          <>
            <Separator />
            <section className="space-y-3">
              <div>
                <Label className="text-sm font-medium">{tx("双倍熟练（专精）")}</Label>
                <p className="mt-1 text-xs text-muted-foreground">{tx("只能从已经熟练的项目中选择；游荡者还可以选择盗贼工具。计算时加入两倍熟练加值。")}</p>
              </div>
              {expertiseGroups.map((group) => (
                <ExpertiseGroup
                  key={group.choiceId}
                  group={group}
                  candidates={expertiseCandidates[group.choiceId] ?? []}
                  skillById={Object.fromEntries(
                    allSkills.map((skill) => [skill.id, skill]),
                  )}
                  toolNameMap={toolNameMap}
                  choiceNames={choiceNames}
                  featureChoices={featureChoices}
                  onToggle={toggleFeatureChoice}
                  onClear={clearFeatureGroup}
                />
              ))}
            </section>
          </>
        )}

        <Separator />

        <section className="space-y-3">
          <div>
            <Label className="text-sm font-medium">{tx("熟练状态")}</Label>
            <p className="mt-1 text-xs text-muted-foreground">{tx("状态由种族、背景、职业选择与职业特性自动决定；这里只能选择规则允许的熟练与专精，不能任意切换。")}</p>
          </div>
          <div className="grid gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-4">
            {([
              ['none', '不加入熟练加值'],
              ['proficient', '加入熟练加值'],
              ['expertise', '加入两倍熟练加值'],
              ['half-down', '由职业特性授予'],
            ] as const).map(([state, description]) => (
              <div key={state} className="min-w-0">
                <div className="text-xs font-medium">
                  {tx(SKILL_PROFICIENCY_LABELS[state])}
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {tx(description)}
                </div>
              </div>
            ))}
          </div>

          <Label className="text-xs font-medium text-muted-foreground">{tx("全部技能一览")}</Label>
          <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {allSkills.map((skill) => {
              const state = skillProficiencyState(skill.id)
              const isActive = state === 'proficient' || state === 'expertise'
              const isAutomatic = autoGrantedSet.has(skill.id)
              return (
                <div
                  key={skill.id}
                  data-skill-id={skill.id}
                  data-proficiency-state={state}
                  className={cn(
                    'flex min-w-0 items-center gap-2 rounded px-2 py-1.5 text-xs',
                    isActive && 'bg-primary/5',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-3.5 w-3.5 items-center justify-center rounded-sm border',
                      isActive
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-input',
                    )}
                  >
                    {isActive && <CheckIcon size={10} />}
                  </span>
                  <span className={cn(
                    'font-medium',
                    !isActive && 'text-muted-foreground',
                  )}>
                    {skill.name}
                  </span>
                  <span className="text-xs text-muted-foreground/70">
                    {tx(ABILITY_LABELS[skill.ability])}
                  </span>
                  <Badge
                    variant={state === 'none' ? 'outline' : 'secondary'}
                    className={cn(
                      'ml-auto shrink-0 px-1.5 py-0 text-xs font-normal',
                      state === 'expertise' && 'bg-primary text-primary-foreground',
                      (state === 'half-down' || state === 'half-up')
                        && 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
                    )}
                    title={state === 'half-up'
                      ? tx('熟练加值的一半（向上取整）')
                      : state === 'half-down'
                        ? tx('熟练加值的一半（向下取整）')
                        : undefined}
                  >
                    {tx(SKILL_PROFICIENCY_LABELS[state])}
                  </Badge>
                  {isAutomatic && (
                    <span className="text-xs text-primary/70">{tx("自动")}</span>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      </CardContent>
    </Card>
  )
}

function GrantedSkills({
  title,
  skills,
  skillNameMap,
}: {
  title: string
  skills: string[]
  skillNameMap: Record<string, string>
}) {
  const { tx } = useEarlyStepLocale();
  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <Label className="text-sm font-medium">{title}</Label>
        <Badge variant="secondary">{tx("自动获得")}</Badge>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {skills.map((skillId) => (
          <Badge key={skillId} variant="outline" className="gap-1 py-0.5">
            <CheckIcon />
            {skillNameMap[skillId] ?? skillId}
          </Badge>
        ))}
      </div>
    </section>
  )
}

function ProficiencyGroup({
  group,
  featureChoices,
  duplicateHintIds,
  optionName,
  optionSuffix,
  onToggle,
  onClear,
}: {
  group: ClassProficiencyChoiceGroup
  featureChoices: Record<string, FeatureChoice[]>
  duplicateHintIds: ReadonlySet<string>
  optionName: (
    option: ClassProficiencyChoiceGroup['options'][number],
  ) => string
  optionSuffix: (
    option: ClassProficiencyChoiceGroup['options'][number],
  ) => string | null
  onToggle: (choiceId: string, choice: FeatureChoice) => void
  onClear: (choiceId: string) => void
}) {
  const { tx, ruleName } = useEarlyStepLocale();
  const selected = featureChoices[group.choiceId] ?? []

  return (
    <div className="space-y-2 rounded-lg border border-border/50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Label className="text-sm font-medium">
          {group.className} · {ruleName(group)}
        </Label>
        <Badge
          variant={
            selected.length >= group.maxPicks ? 'default' : 'secondary'
          }
        >
          {selected.length}/{group.maxPicks}
        </Badge>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => onClear(group.choiceId)}
            className="ml-auto text-xs text-muted-foreground hover:text-destructive"
          >{tx("清除")}</button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {group.options.map((option) => {
          const isSelected = selected.some(
            (choice) => choice.id === option.option_id,
          )
          const createsDuplicate = !isSelected
            && duplicateHintIds.has(option.option_id)
          const atMax = !isSelected && selected.length >= group.maxPicks
          const disabled = atMax
          const storedChoice: FeatureChoice = {
            id: option.option_id,
            choiceId: group.choiceId,
            ownerType: 'class',
            ownerId: group.ownerId,
            optionType: option.option_type,
            classId: group.classId,
            level: 0,
            name_zh: option.name_zh,
            name_en: option.name_en ?? option.option_id,
            metadata_json: option.metadata_json,
          }
          return (
            <button
              type="button"
              key={`${option.option_type}:${option.option_id}`}
              disabled={disabled}
              onClick={() => onToggle(group.choiceId, storedChoice)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors',
                isSelected
                  ? 'border-primary bg-primary/10 text-foreground shadow-sm'
                  : disabled
                    ? 'cursor-not-allowed border-border opacity-40'
                    : 'border-border bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground',
              )}
            >
              {isSelected
                ? <CheckIcon size={12} />
                : <span className="h-3 w-3 rounded-sm border border-current opacity-30" />}
              {optionName(option)}
              {optionSuffix(option) && (
                <span className="text-xs opacity-50">
                  {optionSuffix(option)}
                </span>
              )}
              {createsDuplicate && (
                <span className="rounded bg-amber-500/15 px-1 py-0.5 text-xs text-amber-700 dark:text-amber-300">{tx("选择后需替代")}</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function ReplacementGroup({
  kind,
  choiceId,
  plan,
  selected,
  nameForId,
  choiceNames,
  onToggle,
  onClear,
}: {
  kind: 'skill' | 'tool'
  choiceId: string
  plan: ProficiencyReplacementPlan
  selected: FeatureChoice[]
  choiceNames: Record<string, { name_zh: string | null; name_en: string }>
  nameForId: (id: string) => string
  onToggle: (choiceId: string, choice: FeatureChoice) => void
  onClear: (choiceId: string) => void
}) {
  const { tx, isZh } = useEarlyStepLocale();
  const label = kind === 'skill' ? tx('技能熟练替代') : tx('工具熟练替代')
  return (
    <div className="space-y-3 rounded-lg border border-border/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Label className="text-sm font-medium">{label}</Label>
        <Badge variant={plan.complete ? 'default' : 'secondary'}>
          {selected.length}/{plan.requiredCount}
        </Badge>
        {selected.length > 0 && (
          <button
            type="button"
            className="ml-auto text-xs text-muted-foreground hover:text-destructive"
            onClick={() => onClear(choiceId)}
          >{tx("清除")}</button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
        {plan.conflicts.map((conflict) => (
          <span
            key={conflict.id}
            className="rounded border border-amber-500/30 bg-amber-500/5 px-2 py-1"
          >
            {isZh ? `${nameForId(conflict.id)}：来自 ${conflict.sourceIds.length} 个来源，需替代 ${conflict.extraCount} 项` : `${nameForId(conflict.id)}: ${conflict.sourceIds.length} sources; ${conflict.extraCount} replacement(s) required`}</span>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {plan.candidateIds.map((id) => {
          const active = selected.some((choice) => choice.id === id)
          const atMax = !active && selected.length >= plan.requiredCount
          const choice: FeatureChoice = {
            id,
            choiceId,
            ownerType: 'proficiency_replacement',
            ownerId: kind === 'skill'
              ? 'duplicate-skill-proficiency'
              : 'duplicate-tool-proficiency',
            optionType: kind === 'skill' ? 'skill' : 'equipment',
            level: 0,
            name_zh: choiceNames[id]?.name_zh ?? null,
            name_en: choiceNames[id]?.name_en ?? id,
            metadata_json: kind === 'tool'
              ? JSON.stringify({ category: 'tools', replacement: true })
              : JSON.stringify({ replacement: true }),
          }
          return (
            <button
              key={id}
              type="button"
              disabled={atMax}
              onClick={() => onToggle(choiceId, choice)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition-colors',
                active
                  ? 'border-primary bg-primary/10 text-foreground'
                  : atMax
                    ? 'cursor-not-allowed opacity-40'
                    : 'hover:border-primary/50',
              )}
            >
              {active && <CheckIcon size={11} />}
              {nameForId(id)}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function ExpertiseGroup({
  group,
  candidates,
  skillById,
  toolNameMap,
  choiceNames,
  featureChoices,
  onToggle,
  onClear,
}: {
  group: {
    choiceId: string
    classId: string
    className: string
    level: number
    maxPicks: number
  }
  candidates: ExpertiseCandidate[]
  skillById: Record<string, { id: string; name: string; ability: AbilityKey }>
  toolNameMap: Record<string, string>
  choiceNames: Record<string, { name_zh: string | null; name_en: string }>
  featureChoices: Record<string, FeatureChoice[]>
  onToggle: (choiceId: string, choice: FeatureChoice) => void
  onClear: (choiceId: string) => void
}) {
  const { tx, isZh } = useEarlyStepLocale();
  const selected = featureChoices[group.choiceId] ?? []
  const selectedElsewhere = new Set(
    Object.entries(featureChoices)
      .filter(([choiceId]) => choiceId !== group.choiceId)
      .flatMap(([, choices]) => choices
        .filter((choice) => choice.optionType === 'skill_expertise'
          || choice.optionType === 'tool_expertise')
        .map((choice) => choice.id)),
  )
  return (
    <div className="space-y-2 rounded-lg border border-border/50 p-3">
      <div className="flex items-center gap-2">
        <Label>{group.className} · {isZh ? `${group.level} 级专精` : `Level ${group.level} expertise`}</Label>
        <Badge variant={selected.length === group.maxPicks ? 'default' : 'secondary'}>
          {selected.length}/{group.maxPicks}
        </Badge>
        {selected.length > 0 && (
          <button
            type="button"
            className="ml-auto text-xs text-muted-foreground hover:text-destructive"
            onClick={() => onClear(group.choiceId)}
          >{tx("清除")}</button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {candidates.map((candidate) => {
          const skill = skillById[candidate.id]
          const active = selected.some((choice) => choice.id === candidate.id)
          const disabled = !active && (
            selected.length >= group.maxPicks
            || selectedElsewhere.has(candidate.id)
          )
          const choice: FeatureChoice = {
            id: candidate.id,
            choiceId: group.choiceId,
            ownerType: 'class_feature',
            ownerId: 'expertise',
            optionType: candidate.kind === 'tool'
              ? 'tool_expertise'
              : 'skill_expertise',
            classId: group.classId,
            level: group.level,
            name_zh: choiceNames[candidate.id]?.name_zh ?? null,
            name_en: choiceNames[candidate.id]?.name_en ?? candidate.id,
            metadata_json: null,
          }
          return (
            <button
              key={`${candidate.kind}:${candidate.id}`}
              type="button"
              disabled={disabled}
              onClick={() => onToggle(group.choiceId, choice)}
              className={cn(
                'inline-flex rounded-md border px-2 py-1 text-xs',
                active
                  ? 'border-primary bg-primary/10'
                  : disabled
                    ? 'cursor-not-allowed opacity-40'
                    : 'hover:border-primary/50',
              )}
            >
              {candidate.kind === 'tool'
                ? `${toolNameMap[candidate.id] ?? candidate.id} · ${tx('工具熟练')}`
                : `${skill?.name ?? candidate.id} · ${
                  skill ? tx(ABILITY_LABELS[skill.ability]) : tx('技能')
                }`}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function CheckIcon({ size = 12 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}
