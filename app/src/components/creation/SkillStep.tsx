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
import { selectedOptionIdsByType } from '@/lib/rule-choice-selections'
import { RACE_CHOICE_OWNER_TYPES } from '@/lib/race-choice-groups'
import { cn } from '@/lib/utils'

const ABILITY_LABELS: Record<AbilityKey, string> = {
  str: '力量',
  dex: '敏捷',
  con: '体质',
  int: '智力',
  wis: '感知',
  cha: '魅力',
}

export default function SkillStep() {
  const wizardClasses = useWizardStore((state) => state.classes)
  const backgroundId = useWizardStore((state) => state.backgroundId)
  const raceId = useWizardStore((state) => state.raceId)
  const subraceId = useWizardStore((state) => state.subraceId)
  const featureChoices = useWizardStore((state) => state.featureChoices)
  const toggleFeatureChoice = useWizardStore(
    (state) => state.toggleFeatureChoice,
  )
  const clearFeatureGroup = useWizardStore(
    (state) => state.clearFeatureGroup,
  )
  const pruneRuleChoices = useWizardStore(
    (state) => state.pruneRuleChoices,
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
    ])
      .then(([classes, backgrounds, race, skills]) => {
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
        skill.name_zh ?? skill.name_en,
      ]),
    ),
    [skillsData],
  )

  const allSkills = useMemo(
    () => skillsData.map((skill) => ({
      id: skill.id,
      name: skill.name_zh ?? skill.name_en,
      ability: skill.ability_id as AbilityKey,
    })),
    [skillsData],
  )

  const backgroundSkills = useMemo(
    () => backgroundData
      ? parseJson<string[]>(backgroundData.skill_prof_json, [])
      : [],
    [backgroundData],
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

  const classGroups = useMemo(
    () => wizardClasses.flatMap((wizardClass, classIndex) => {
      const classData = classDataMap[wizardClass.classId]
      return classData
        ? buildClassProficiencyGroups(classData, classIndex)
        : []
    }),
    [classDataMap, wizardClasses],
  )
  const skillGroups = classGroups.filter(
    (group) => group.optionType === 'skill',
  )
  const toolGroups = classGroups.filter(
    (group) => group.optionType === 'equipment',
  )

  useEffect(() => {
    if (loading) return
    pruneRuleChoices(
      ['class'],
      classGroups.map((group) => group.choiceId),
    )
  }, [classGroups, loading, pruneRuleChoices])

  const selectedClassSkills = selectedOptionIdsByType(
    featureChoices,
    'skill',
    ['class'],
  )
  const activeSkillSet = new Set([
    ...autoGrantedSet,
    ...selectedClassSkills,
  ])
  const selectedSkillCount = skillGroups.reduce(
    (sum, group) => sum + (featureChoices[group.choiceId]?.length ?? 0),
    0,
  )
  const totalSkillCount = skillGroups.reduce(
    (sum, group) => sum + group.maxPicks,
    0,
  )
  const choicesComplete = classGroups.every(
    (group) => (featureChoices[group.choiceId] ?? []).length === group.maxPicks,
  )
  const stepValidation = useMemo(() => {
    if (loading) return { valid: false, message: '正在加载技能与熟练项…' }
    if (error) return { valid: false, message: '技能与熟练项加载失败，请重新加载' }
    if (!choicesComplete) return { valid: false, message: '请完成全部职业技能与工具选择' }
    return { valid: true }
  }, [choicesComplete, error, loading])

  useEffect(() => {
    setStepValidation(4, stepValidation)
  }, [setStepValidation, stepValidation])

  if (loading) {
    return (
      <Card>
        <CardHeader><CardTitle>技能与熟练项</CardTitle></CardHeader>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          加载中...
        </CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card>
        <CardHeader><CardTitle>技能与熟练项</CardTitle></CardHeader>
        <CardContent className="py-12 text-center text-sm text-destructive">
          <p>加载失败：{error}</p>
          <Button
            className="mt-4"
            variant="outline"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            重新加载
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>技能与熟练项</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {backgroundSkills.length > 0 && (
          <GrantedSkills
            title="背景技能"
            skills={backgroundSkills}
            skillNameMap={skillNameMap}
          />
        )}

        {racialSkills.length > 0 && (
          <GrantedSkills
            title="种族技能"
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
                <Label className="text-sm font-medium">职业技能选择</Label>
                <Badge variant="secondary" className="tabular-nums">
                  已选 {selectedSkillCount}/{totalSkillCount}
                </Badge>
              </div>
              {selectedSkillCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    skillGroups.forEach((group) =>
                      clearFeatureGroup(group.choiceId))}
                >
                  清空职业技能
                </Button>
              )}
            </div>
            {skillGroups.map((group) => (
              <ProficiencyGroup
                key={group.choiceId}
                group={group}
                featureChoices={featureChoices}
                blockedOptionIds={autoGrantedSet}
                optionName={(option) =>
                  skillNameMap[option.option_id]
                    ?? option.name_zh
                    ?? option.name_en
                    ?? option.option_id}
                optionSuffix={(option) => {
                  const skill = skillsData.find(
                    (item) => item.id === option.option_id,
                  )
                  return skill
                    ? ABILITY_LABELS[skill.ability_id as AbilityKey]
                    : null
                }}
                onToggle={toggleFeatureChoice}
                onClear={clearFeatureGroup}
              />
            ))}
          </section>
        ) : (
          <div className="rounded-lg border border-dashed border-border/60 py-10 text-center text-sm text-muted-foreground">
            当前职业没有可选技能；多职业只有吟游诗人、游侠和游荡者额外获得一个技能。
          </div>
        )}

        {toolGroups.length > 0 && (
          <>
            <Separator />
            <section className="space-y-3">
              <Label className="text-sm font-medium">职业工具与乐器</Label>
              {toolGroups.map((group) => (
                <ProficiencyGroup
                  key={group.choiceId}
                  group={group}
                  featureChoices={featureChoices}
                  blockedOptionIds={new Set()}
                  optionName={(option) =>
                    option.name_zh ?? option.name_en ?? option.option_id}
                  optionSuffix={() => null}
                  onToggle={toggleFeatureChoice}
                  onClear={clearFeatureGroup}
                />
              ))}
            </section>
          </>
        )}

        <Separator />

        <section>
          <Label className="mb-2 text-xs font-medium text-muted-foreground">
            全部技能一览
          </Label>
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3">
            {allSkills.map((skill) => {
              const isActive = activeSkillSet.has(skill.id)
              const isAutomatic = autoGrantedSet.has(skill.id)
              return (
                <div
                  key={skill.id}
                  className={cn(
                    'flex items-center gap-2 rounded px-1.5 py-1 text-xs',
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
                  <span className="text-[10px] text-muted-foreground/70">
                    {ABILITY_LABELS[skill.ability]}
                  </span>
                  {isAutomatic && (
                    <span className="text-[10px] text-primary/70">自动</span>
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
  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <Label className="text-sm font-medium">{title}</Label>
        <Badge variant="secondary">自动获得</Badge>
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
  blockedOptionIds,
  optionName,
  optionSuffix,
  onToggle,
  onClear,
}: {
  group: ClassProficiencyChoiceGroup
  featureChoices: Record<string, FeatureChoice[]>
  blockedOptionIds: ReadonlySet<string>
  optionName: (
    option: ClassProficiencyChoiceGroup['options'][number],
  ) => string
  optionSuffix: (
    option: ClassProficiencyChoiceGroup['options'][number],
  ) => string | null
  onToggle: (choiceId: string, choice: FeatureChoice) => void
  onClear: (choiceId: string) => void
}) {
  const selected = featureChoices[group.choiceId] ?? []
  const selectedOutside = new Set(
    Object.entries(featureChoices)
      .filter(([choiceId]) => choiceId !== group.choiceId)
      .flatMap(([, choices]) => choices.map((choice) => choice.id)),
  )

  return (
    <div className="space-y-2 rounded-lg border border-border/50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Label className="text-sm font-medium">
          {group.className} · {group.name_zh}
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
          >
            清除
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {group.options.map((option) => {
          const isSelected = selected.some(
            (choice) => choice.id === option.option_id,
          )
          const duplicate = !isSelected && (
            blockedOptionIds.has(option.option_id)
            || selectedOutside.has(option.option_id)
          )
          const atMax = !isSelected && selected.length >= group.maxPicks
          const disabled = duplicate || atMax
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
                <span className="text-[10px] opacity-50">
                  {optionSuffix(option)}
                </span>
              )}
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
