import { FeatureDescriptionContent } from '@/components/combat/FeatureRules'
import { WizardChoiceList } from './WizardChoiceList'
import { WizardSelectionFilter } from './WizardSelectionFilter'
import {adeptReplacementPreview} from '../../../shared/adept-advancement';
import {ADEPT_CHOICE} from '../../../shared/metamagic-points';
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useWizardStore, type FeatureChoice } from '@/stores/character-creation'
import {
  api,
  type ClassSummary,
  type FeatDetail,
  type FeatSummary,
  type FeatureSummary,
  type RuleChoiceOptionSummary,
  type RuleChoiceSummary,
} from '@/lib/api'
import {
  ABILITY_KEYS,
  type AbilityBonus,
  type AbilityKey,
  type ClassData,
  type LevelChoice,
} from '@/engine/types'
import { fetchDefaultRacialBonuses, racialAbilitySelectionKey } from '@/lib/racial'
import { backgroundCollege, STRIXHAVEN_INITIATE, STRIXHAVEN_MASCOT } from '@/engine/strixhaven'
import { activeRaceChoices } from '@/lib/race-choice-groups'
import { abilityImprovementOpportunities } from '@/lib/feature-choice-groups'
import {
  selectedOptionIdsByType,
} from '@/lib/rule-choice-selections'
import {
  checkFeatPrerequisites,
  characterArmorProficiencies,
  computeFeatAwareAbilityScores,
  hasClassSpellcastingCapability,
  type FeatPrerequisiteResult,
} from '@/lib/feat-prerequisites'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { featureStepName, featureStepDescription, featureStepSource, featureChoiceWarning, featPrerequisiteMessage } from '@/lib/feature-step-locale'

const ABILITY_LABELS: Record<AbilityKey, string> = {
  str: '力量',
  dex: '敏捷',
  con: '体质',
  int: '智力',
  wis: '感知',
  cha: '魅力',
}

const CHILD_CHOICE_LABELS: Record<string, string> = {
  'Ability Score Improvement': '属性加值',
  'Archetype Feature': '战技',
  'Feat Feature': '专长分支',
  Language: '语言',
  Proficiency: '熟练项',
  damage_type: '伤害类型',
}

const EMPTY_BONUSES: AbilityBonus[] = []
const EMPTY_FEATS: FeatSummary[] = []

interface AsiOpportunity {
  featureId: string
  classId: string
  className: string
  level: number
}

interface FeatLoadResult {
  key: string
  classes: ClassSummary[]
  feats: FeatSummary[]
  opportunities: AsiOpportunity[]
  raceFeatChoice: RuleChoiceSummary | null
  raceFeatOptions: RuleChoiceOptionSummary[]
  raceCanCastSpell: boolean
  error: string | null
}

interface FeatChildGroup {
  feat: FeatDetail
  choice: RuleChoiceSummary
  options: RuleChoiceOptionSummary[]
  warnings: string[]
}

function levelChoiceFor(
  choices: LevelChoice[],
  opportunity: AsiOpportunity,
): LevelChoice | undefined {
  return choices.find(
    (choice) =>
      choice.classId === opportunity.classId
      && choice.level === opportunity.level,
  )
}

function totalAsiPoints(choice: LevelChoice | undefined): number {
  return Object.values(choice?.abilityIncreases ?? {})
    .reduce((sum, value) => sum + (value ?? 0), 0)
}

function selectedFeatIds(
  levelChoices: LevelChoice[],
  featureChoices: Record<string, FeatureChoice[]>,
): string[] {
  return [...new Set([
    ...levelChoices
      .filter((choice) => choice.type === 'feat' && choice.featId)
      .map((choice) => choice.featId!),
    ...selectedOptionIdsByType(featureChoices, 'feat'),
  ])]
}

function featAcquisition(
  featId: string,
  levelChoices: LevelChoice[],
): { classId?: string; level: number } {
  const levelChoice = levelChoices.find(
    (choice) => choice.type === 'feat' && choice.featId === featId,
  )
  return levelChoice
    ? { classId: levelChoice.classId, level: levelChoice.level }
    : { level: 0 }
}

export default function FeatStep() {
  const { i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? i18n.language
  const zh = locale.startsWith('zh')
  const label = (cn: string, en: string) => zh ? cn : en
  const store = useWizardStore()
  const setStepValidation = useWizardStore((state) => state.setStepValidation)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [childLoadAttempt, setChildLoadAttempt] = useState(0)
  const [selectedOnly, setSelectedOnly] = useState(false)
  const loadKey = [
    store.raceId,
    store.subraceId,
    ...store.classes.map(
      (item) => `${item.classId}:${item.level}:${item.subclassId ?? ''}`,
    ),
    loadAttempt,
  ].join('|')
  const [loadResult, setLoadResult] = useState<FeatLoadResult | null>(null)
  const [childResult, setChildResult] = useState<{
    key: string
    groups: FeatChildGroup[]
    error: string | null
  } | null>(null)
  const [racialBonusResult, setRacialBonusResult] = useState<{
    key: string
    bonuses: AbilityBonus[]
  } | null>(null)

  useEffect(() => {
    if (store.classes.length === 0) return
    let cancelled = false

    Promise.all([
      api.getClasses(),
      api.getFeats(),
      store.raceId ? api.getRace(store.raceId) : Promise.resolve(null),
      ...store.classes.map((item) =>
        api.getFeatures(item.classId, item.level)),
    ])
      .then(async ([classesRaw, featsRaw, raceRaw, ...featuresRaw]) => {
        if (cancelled) return
        const classes = classesRaw as ClassSummary[]
        const feats = featsRaw as FeatSummary[]
        const featureLists = featuresRaw as FeatureSummary[][]
        const opportunities = store.classes.flatMap((wizardClass, index) => {
          const classSummary = classes.find(
            (item) => item.id === wizardClass.classId,
          )
          return abilityImprovementOpportunities(featureLists[index] ?? [], wizardClass.level)
            .map((opportunity) => ({
              featureId: opportunity.featureId,
              classId: wizardClass.classId,
              className: classSummary?.name_zh
                ?? classSummary?.name_en
                ?? wizardClass.classId,
              level: opportunity.level,
            }))
        })

        const raceFeatChoice = raceRaw
          ? activeRaceChoices(raceRaw, store.subraceId)
              .find((choice) => choice.choice_type === 'Feat') ?? null
          : null
        const activeRaceTraits = raceRaw
          ? raceRaw.subraces.find(
              (subrace) => subrace.id === store.subraceId,
            )?.traits ?? raceRaw.traits
          : []
        const totalLevel = store.classes.reduce(
          (sum, item) => sum + item.level,
          0,
        )
        const raceCanCastSpell = Boolean(raceRaw) && (
          activeRaceChoices(raceRaw!, store.subraceId)
            .some((choice) => choice.choice_type === 'Spell')
          || activeRaceTraits.some((trait) =>
            (trait.grants ?? []).some((grant) =>
              grant.granted_type.toLowerCase() === 'spell'
              && grant.level <= totalLevel))
        )
        let raceFeatOptions: RuleChoiceOptionSummary[] = []
        if (raceFeatChoice) {
          const resolved = (raceFeatChoice.options?.length ?? 0) > 0
            ? { options: raceFeatChoice.options ?? [] }
            : await api.resolveRuleChoice(raceFeatChoice.id)
          raceFeatOptions = resolved.options
        }

        setLoadResult({
          key: loadKey,
          classes,
          feats,
          opportunities,
          raceFeatChoice,
          raceFeatOptions,
          raceCanCastSpell,
          error: null,
        })
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadResult({
            key: loadKey,
            classes: [],
            feats: [],
            opportunities: [],
            raceFeatChoice: null,
            raceFeatOptions: [],
            raceCanCastSpell: false,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      })

    return () => { cancelled = true }
  }, [loadKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const current = loadResult?.key === loadKey ? loadResult : null
  const feats = current?.feats ?? EMPTY_FEATS
  const featMap = useMemo(
    () => new Map(feats.map((feat) => [feat.id, feat])),
    [feats],
  )
  const chosenFeatIds = selectedFeatIds(
    store.levelChoices,
    store.featureChoices,
  )
  const chosenFeatKey = chosenFeatIds.slice().sort().join(',')

  useEffect(() => {
    let cancelled = false
    if (!chosenFeatKey) {
      store.pruneRuleChoices(['feat'], [])
      return
    }

    Promise.all(chosenFeatIds.map((id) => api.getFeat(id)))
      .then(async (details) => {
        const allChoices = details.flatMap((feat) =>
          (feat.choices ?? []).map((choice) => ({ feat, choice })))
        const groups = await Promise.all(allChoices.map(async ({ feat, choice }) => {
          if ((choice.options?.length ?? 0) > 0) {
            return {
              feat,
              choice,
              options: choice.options ?? [],
              warnings: [],
            }
          }
          const resolution = await api.resolveRuleChoice(choice.id)
          return {
            feat,
            choice,
            options: resolution.resolution.status === 'resolved'
              ? resolution.options
              : [],
            warnings: resolution.resolution.warnings,
          }
        }))
        if (cancelled) return
        store.pruneRuleChoices(
          ['feat'],
          allChoices.map(({ choice }) => choice.id),
        )
        setChildResult({
          key: chosenFeatKey,
          groups,
          error: null,
        })
      })
      .catch((error) => {
        if (!cancelled) {
          setChildResult({
            key: chosenFeatKey,
            groups: [],
            error: error instanceof Error ? error.message : String(error),
          })
        }
      })

    return () => { cancelled = true }
  }, [chosenFeatKey, childLoadAttempt]) // eslint-disable-line react-hooks/exhaustive-deps

  const racialChoiceKey = racialAbilitySelectionKey(store.featureChoices)
  const racialBonusKey = store.racialBonusMode === 'default' && store.raceId
    ? `${store.raceId}:${store.subraceId}:${racialChoiceKey}`
    : null

  useEffect(() => {
    if (!racialBonusKey || !store.raceId) return
    let cancelled = false
    fetchDefaultRacialBonuses(
      store.raceId,
      store.subraceId,
      store.featureChoices,
    )
      .then((bonuses) => {
        if (!cancelled) setRacialBonusResult({ key: racialBonusKey, bonuses })
      })
      .catch(() => {
        if (!cancelled) {
          setRacialBonusResult({ key: racialBonusKey, bonuses: EMPTY_BONUSES })
        }
      })
    return () => { cancelled = true }
  }, [
    racialBonusKey,
    store.featureChoices,
    store.raceId,
    store.subraceId,
  ])

  const racialBonuses = store.racialBonusMode === 'tasha'
    ? store.customRacialBonuses
    : racialBonusResult?.key === racialBonusKey
      ? racialBonusResult.bonuses
      : EMPTY_BONUSES
  const chosenFeats = chosenFeatIds
    .map((id) => featMap.get(id))
    .filter((feat): feat is FeatSummary => Boolean(feat))
  const featAbilityChoices = selectedOptionIdsByType(
    store.featureChoices,
    'ability_score',
    ['feat'],
  )
  const currentScores = computeFeatAwareAbilityScores(
    store.baseAbilityScores,
    racialBonuses,
    store.levelChoices,
    chosenFeats,
    featAbilityChoices,
  )

  const classMap = new Map((current?.classes ?? []).map((item) => [item.id, item]))
  const classDataMap = new Map(
    [...classMap.entries()].map(([id, value]) => [
      id,
      value as unknown as ClassData,
    ]),
  )
  const armorProficiencies = characterArmorProficiencies(
    store.classes,
    classDataMap,
    chosenFeatIds,
  )

  const canCastSpell = Boolean(current?.raceCanCastSpell) || selectedOptionIdsByType(
    store.featureChoices,
    'spell',
  ).length > 0
    || store.selectedSpells.length > 0
    || hasClassSpellcastingCapability(store.classes, classDataMap)

  const prerequisiteMap = new Map<string, FeatPrerequisiteResult>(
    feats.map((feat) => [
      feat.id,
      checkFeatPrerequisites(feat, {
        abilityScores: currentScores,
        armorProficiencies,
        canCastSpell,
        hasSpellcastingFeature: hasClassSpellcastingCapability(store.classes, classDataMap),
        raceIds: [store.raceId, store.subraceId],
        characterLevel: store.classes.reduce((sum, entry) => sum + entry.level, 0),
        featIds: backgroundCollege(store.backgroundId) ? [...chosenFeatIds, STRIXHAVEN_INITIATE] : chosenFeatIds,
      }),
    ]),
  )
  const racialPrerequisiteMap = new Map(prerequisiteMap)
  racialPrerequisiteMap.set(STRIXHAVEN_MASCOT, { met: false, reasons: ['需要角色达到 4 级'] })
  const firstClass = store.classes[0]
  if (!firstClass || !hasClassSpellcastingCapability([{ ...firstClass, level: 1 }], classDataMap)) {
    racialPrerequisiteMap.set('metamagic-adept', {
      met: false,
      reasons: [label('种族超魔专长要求首职业在1级已获得施法或契约魔法；后续等级或兼职不能补足', 'A racial Metamagic Adept feat requires Spellcasting or Pact Magic from your first class at level 1; later levels or multiclassing do not qualify.')],
    })
  }

  const updateAsi = (
    opportunity: AsiOpportunity,
    ability: AbilityKey,
    delta: number,
  ) => {
    const currentChoice = levelChoiceFor(store.levelChoices, opportunity)
    const increases = currentChoice?.type === 'asi'
      ? { ...(currentChoice.abilityIncreases ?? {}) }
      : {}
    const currentValue = increases[ability] ?? 0
    const total = Object.values(increases)
      .reduce((sum, value) => sum + (value ?? 0), 0)
    if (delta > 0 && (total >= 2 || currentScores[ability] >= 20)) return
    const nextValue = Math.max(0, Math.min(2, currentValue + delta))
    if (nextValue === 0) delete increases[ability]
    else increases[ability] = nextValue
    store.setLevelChoice(opportunity.classId, opportunity.level, {
      classId: opportunity.classId,
      level: opportunity.level,
      type: 'asi',
      abilityIncreases: increases,
    })
  }

  const selectLevelFeat = (
    opportunity: AsiOpportunity,
    featId: string,
  ) => {
    const selected = levelChoiceFor(store.levelChoices, opportunity)
    store.setLevelChoice(
      opportunity.classId,
      opportunity.level,
      selected?.type === 'feat' && selected.featId === featId
        ? null
        : {
            classId: opportunity.classId,
            level: opportunity.level,
            type: 'feat',
            featId,
          },
    )
  }

  const loading = store.classes.length > 0 && current === null
  const childGroups = childResult?.key === chosenFeatKey
    ? childResult.groups.filter((group) => group.choice.choice_type !== 'Spell')
    : []
  const childLoading = Boolean(chosenFeatKey)
    && childResult?.key !== chosenFeatKey
  const raceFeatSelections = current?.raceFeatChoice
    ? store.featureChoices[current.raceFeatChoice.id] ?? []
    : []
  const visibleOpportunities = (current?.opportunities ?? []).filter(opportunity => {
    if (!selectedOnly) return true
    const choice = levelChoiceFor(store.levelChoices, opportunity)
    return choice?.type === 'feat' ? Boolean(choice.featId) : totalAsiPoints(choice) > 0
  })
  const visibleChildGroups = selectedOnly
    ? childGroups.filter(group => store.featureChoices[group.choice.id]?.length)
    : childGroups
  const raceFeatComplete = !current?.raceFeatChoice || (
    raceFeatSelections.length === current.raceFeatChoice.choose_count
    && raceFeatSelections.every(
      (choice) => racialPrerequisiteMap.get(choice.id)?.met ?? false,
    )
  )
  const opportunitiesComplete = (current?.opportunities ?? []).every(
    (opportunity) => {
      const choice = levelChoiceFor(store.levelChoices, opportunity)
      if (choice?.type === 'asi') return totalAsiPoints(choice) === 2
      if (choice?.type === 'feat' && choice.featId) {
        return prerequisiteMap.get(choice.featId)?.met ?? false
      }
      return false
    },
  )
  const childChoicesComplete = !chosenFeatKey || (
    childResult?.key === chosenFeatKey
    && childResult.error === null
    && childGroups.every((group) =>
      (store.featureChoices[group.choice.id] ?? []).length
        === group.choice.choose_count)
  )
  const adeptPreview=store.editingAdept&&chosenFeatIds.includes('metamagic-adept')?adeptReplacementPreview(store.editingAdept.learning,store.classes.map(cls=>({class_id:cls.classId,level:cls.level})),(store.featureChoices[ADEPT_CHOICE]??[]).map(option=>option.id),store.editingAdept.active):null
  const stepValidation = (() => {
    if (store.classes.length === 0) return { valid: false, message: '请先选择职业' }
    if (loading) return { valid: false, message: '正在加载属性提升与专长…' }
    if (current?.error) return { valid: false, message: '属性提升与专长加载失败，请重新加载' }
    if (!raceFeatComplete) return { valid: false, message: '请选择种族赠予的专长' }
    if (!opportunitiesComplete) return { valid: false, message: '请完成全部属性提升或专长选择' }
    if (childLoading) return { valid: false, message: '正在加载专长附带选择…' }
    if (childResult?.key === chosenFeatKey && childResult.error) {
      return { valid: false, message: '专长附带选择加载失败，请重新加载' }
    }
    if (!childChoicesComplete) return { valid: false, message: '请完成全部专长附带选择' }
    if(adeptPreview&&!adeptPreview.valid)return {valid:false,message:label('超魔专长替换数量超过本次升级机会，请保留更多原选项。','Too many Metamagic Adept replacements; retain more original options.')}
    return { valid: true }
  })()

  useEffect(() => {
    setStepValidation(7, stepValidation)
  }, [setStepValidation, stepValidation])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        {label('正在从规则数据库加载属性提升与专长...', 'Loading ability improvements and feats…')}
      </div>
    )
  }

  if (current?.error) {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive">
        <p>{label('属性提升与专长加载失败，请重新加载。', 'Could not load ability improvements and feats. Please retry.')}</p>
        <Button
          className="mt-3"
          variant="outline"
          onClick={() => {
            setLoadResult(null)
            setLoadAttempt((attempt) => attempt + 1)
          }}
        >
          {label('重新加载', 'Retry')}
        </Button>
      </div>
    )
  }

  if (
    (current?.opportunities.length ?? 0) === 0
    && !current?.raceFeatChoice
  ) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
        <p className="text-muted-foreground">
          {label('当前种族和职业等级没有属性提升或专长选择', 'Your current race and class levels grant no ability improvement or feat choices.')}
        </p>
        <p className="text-xs text-muted-foreground">
          {label('多数职业从 4 级开始获得属性值提升', 'Most classes receive their first Ability Score Improvement at level 4.')}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{label('属性提升与专长', 'Ability improvements and feats')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {label('机会来自职业特性数据库；专长先决条件会按当前属性、护甲熟练和施法能力即时检查', 'Your class features grant these choices. Feat prerequisites are checked against your current abilities, armor proficiencies and spellcasting.')}
          </p>
        </div>
        <WizardSelectionFilter selectedOnly={selectedOnly} onChange={setSelectedOnly} />
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {ABILITY_KEYS.map((ability) => (
          <div key={ability} className="rounded-lg border p-2 text-center">
            <div className="text-xs text-muted-foreground">
              {zh ? ABILITY_LABELS[ability] : ability.toUpperCase()}
            </div>
            <div className="font-mono text-lg font-semibold">
              {currentScores[ability]}
            </div>
          </div>
        ))}
      </div>

      {selectedOnly && raceFeatSelections.length === 0 && visibleOpportunities.length === 0 && (
        <p className="wizard-selection-empty" role="status">{label('尚未选择专长或属性提升。', 'No feats or ability improvements selected yet.')}</p>
      )}

      {current?.raceFeatChoice && (!selectedOnly || raceFeatSelections.length > 0) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              {label('种族赠予专长', 'Racial feat')}
              <Badge variant="outline">Lv.1</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <FeatList
              feats={feats}
              selectedOnly={selectedOnly}
              options={current.raceFeatOptions}
              selectedFeatId={
                store.featureChoices[current.raceFeatChoice.id]?.[0]?.id
              }
              chosenFeatIds={chosenFeatIds}
              prerequisites={racialPrerequisiteMap}
              onSelect={(featId) => {
                const option = current.raceFeatOptions.find(
                  (item) => item.option_id === featId,
                )
                if (!option || !current.raceFeatChoice) return
                const existing =
                  store.featureChoices[current.raceFeatChoice.id]?.[0]
                store.setFeatureGroup(
                  current.raceFeatChoice.id,
                  existing?.id === featId
                    ? []
                    : [{
                        id: featId,
                        choiceId: current.raceFeatChoice.id,
                        ownerType: current.raceFeatChoice.owner_type,
                        ownerId: current.raceFeatChoice.owner_id,
                        optionType: 'feat',
                        level: 0,
                        name_zh: option.name_zh,
                        name_en: option.name_en ?? featId,
                        metadata_json: option.metadata_json,
                      }],
                )
              }}
            />
          </CardContent>
        </Card>
      )}

      {visibleOpportunities.map((opportunity) => {
        const choice = levelChoiceFor(store.levelChoices, opportunity)
        const asiPoints = totalAsiPoints(choice)
        return (
          <Card key={`${opportunity.classId}:${opportunity.level}:${opportunity.featureId}`}>
            <CardHeader className="pb-3">
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                {featureStepName(classMap.get(opportunity.classId) ?? {}, locale, opportunity.className)} {label('属性值提升', 'Ability Score Improvement')}
                <Badge variant="outline">Lv.{opportunity.level}</Badge>
                <Badge
                  variant={
                    choice?.type === 'feat' || asiPoints === 2
                      ? 'default'
                      : 'secondary'
                  }
                >
                  {choice?.type === 'feat'
                    ? label('已选专长', 'Feat selected')
                    : label(`属性点 ${asiPoints}/2`, `Ability points ${asiPoints}/2`)}
                </Badge>
                {choice && (
                  <button
                    type="button"
                    className="ml-auto text-xs text-muted-foreground hover:text-destructive"
                    onClick={() =>
                      store.setLevelChoice(
                        opportunity.classId,
                        opportunity.level,
                        null,
                      )}
                  >
                    {label('清除', 'Clear')}
                  </button>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={choice?.type === 'asi' ? 'default' : 'outline'}
                  onClick={() =>
                    store.setLevelChoice(
                      opportunity.classId,
                      opportunity.level,
                      {
                        classId: opportunity.classId,
                        level: opportunity.level,
                        type: 'asi',
                        abilityIncreases:
                          choice?.type === 'asi'
                            ? choice.abilityIncreases
                            : {},
                      },
                    )}
                >
                  {label('提升属性', 'Improve abilities')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={choice?.type === 'feat' ? 'default' : 'outline'}
                  onClick={() =>
                    store.setLevelChoice(
                      opportunity.classId,
                      opportunity.level,
                      {
                        classId: opportunity.classId,
                        level: opportunity.level,
                        type: 'feat',
                      },
                    )}
                >
                  {label('选择专长', 'Choose a feat')}
                </Button>
              </div>

              {choice?.type === 'asi' && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {ABILITY_KEYS.map((ability) => {
                    const amount = choice.abilityIncreases?.[ability] ?? 0
                    return (
                      <div
                        key={ability}
                        className="flex items-center justify-between rounded-lg border px-3 py-2"
                      >
                        <span className="text-sm">{zh ? ABILITY_LABELS[ability] : ability.toUpperCase()}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={label(`减少${ABILITY_LABELS[ability]}提升`, `Decrease ${ability.toUpperCase()} improvement`)}
                            disabled={amount <= 0}
                            onClick={() => updateAsi(opportunity, ability, -1)}
                            className="flex size-7 items-center justify-center rounded border disabled:opacity-30"
                          >
                            −
                          </button>
                          <span className="w-5 text-center font-mono">
                            +{amount}
                          </span>
                          <button
                            type="button"
                            aria-label={label(`增加${ABILITY_LABELS[ability]}提升`, `Increase ${ability.toUpperCase()} improvement`)}
                            disabled={
                              asiPoints >= 2
                              || amount >= 2
                              || currentScores[ability] >= 20
                            }
                            onClick={() => updateAsi(opportunity, ability, 1)}
                            className="flex size-7 items-center justify-center rounded border disabled:opacity-30"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {choice?.type === 'feat' && (
                <FeatList
                  feats={feats}
                  selectedOnly={selectedOnly}
                  selectedFeatId={choice.featId}
                  chosenFeatIds={chosenFeatIds}
                  prerequisites={prerequisiteMap}
                  onSelect={(featId) => selectLevelFeat(opportunity, featId)}
                />
              )}
            </CardContent>
          </Card>
        )
      })}

      {childResult?.key === chosenFeatKey && childResult.error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <p>{label('专长附带选择加载失败，请重新加载。', 'Could not load feat choices. Please retry.')}</p>
          <Button
            className="mt-3"
            size="sm"
            variant="outline"
            onClick={() => {
              setChildResult(null)
              setChildLoadAttempt((attempt) => attempt + 1)
            }}
          >
            {label('重新加载', 'Retry')}
          </Button>
        </div>
      )}

      {visibleChildGroups.length > 0 && (
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-medium">{label('专长附带选择', 'Choices granted by feats')}</h3>
            <p className="text-sm text-muted-foreground">
              {label('属性、语言、熟练项和专长分支同样使用数据库 choice ID 保存', 'Choose the abilities, languages, proficiencies and options granted by your feats. These choices are saved with your character.')}
            </p>
          </div>
          {visibleChildGroups.map((group) => {
            const selected = store.featureChoices[group.choice.id] ?? []
            const featName = featureStepName(group.feat, locale)
            const description = featureStepDescription(group.feat, locale)
            const acquisition = featAcquisition(
              group.feat.id,
              store.levelChoices,
            )
            return (
              <Card key={group.choice.id} data-testid={`feat-choice-${group.choice.id}`}>
                <CardHeader className="pb-3">
                  <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
                    {featureStepName(group.feat, locale)}
                    <span className="text-muted-foreground">·</span>
                    {zh ? group.choice.name_zh
                      || CHILD_CHOICE_LABELS[group.choice.choice_type]
                      || group.choice.name_en : group.choice.name_en || group.choice.choice_type}
                    <Badge
                      variant={
                        selected.length >= group.choice.choose_count
                          ? 'default'
                          : 'secondary'
                      }
                    >
                      {selected.length}/{group.choice.choose_count}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {group.feat.id === 'metamagic-adept' && adeptPreview && <p data-testid="adept-replacement-preview" role={adeptPreview.valid?'status':'alert'} className="mb-3 text-sm">{label(`可用替换机会 ${adeptPreview.available}；当前更换 ${adeptPreview.changes} 项。${adeptPreview.valid?'':'请保留更多原选项。'}`,`Replacement opportunities: ${adeptPreview.available}; changed options: ${adeptPreview.changes}. ${adeptPreview.valid?'':'Retain more original options.'}`)}</p>}
                  {group.feat.id === 'metamagic-adept' && <p className="mb-3 text-sm text-muted-foreground">{label('首次选择两项；以后每个新获得属性值提升的职业等级只能替换一项。休息、降级重升或移除专长不会恢复机会。', 'Choose two options initially. Each newly reached class level granting Ability Score Improvement permits one replacement. Resting, regaining levels or removing the feat does not restore opportunities.')}</p>}
                  {group.options.length === 0 ? (
                    <p className="text-sm text-warning">
                      {group.warnings.map((warning) => featureChoiceWarning(warning, locale)).join(zh ? '；' : ' ') || label('当前选择没有可用候选项', 'No options are available for this choice.')}
                    </p>
                  ) : (
                    <WizardChoiceList label={featureStepName(group.choice, locale)} selectedOnly={selectedOnly} groups={[{
                      id: group.choice.id,
                      items: group.options.map(option => {
                        const isSelected = selected.some(item => item.id === option.option_id)
                        const stored: FeatureChoice = {
                          id: option.option_id,
                          choiceId: group.choice.id,
                          ownerType: 'feat',
                          ownerId: group.feat.id,
                          optionType: option.option_type,
                          classId: acquisition.classId,
                          level: acquisition.level,
                          name_zh: option.name_zh,
                          name_en: option.name_en ?? option.option_id,
                          metadata_json: option.metadata_json,
                        }
                        return {
                          id: `${option.option_type}:${option.option_id}`,
                          name: featureStepName(option, locale, option.option_id),
                          action: {
                            selected: isSelected,
                            disabled: !isSelected && selected.length >= group.choice.choose_count,
                            testId: `feat-option-${option.option_id}`,
                            toggle: () => store.toggleFeatureChoice(group.choice.id, stored),
                          },
                          details: () => <>
                            <p className="text-sm font-medium text-brass">{featName}</p>
                            {description && <FeatureDescriptionContent description={description} featureId={group.feat.id}
                              locale={zh ? 'zh' : 'en'} caption={featName} />}
                          </>,
                        }
                      }),
                    }]} />
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function FeatList({
  feats,
  selectedOnly,
  options,
  selectedFeatId,
  chosenFeatIds,
  prerequisites,
  onSelect,
}: {
  feats: FeatSummary[]
  selectedOnly: boolean
  options?: RuleChoiceOptionSummary[]
  selectedFeatId?: string
  chosenFeatIds: string[]
  prerequisites: ReadonlyMap<string, FeatPrerequisiteResult>
  onSelect: (featId: string) => void
}) {
  const { i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? i18n.language
  const zh = locale.startsWith('zh')
  const label = (cn: string, en: string) => zh ? cn : en
  const allowed = options
    ? new Set(options.map((option) => option.option_id))
    : null
  const items = feats.filter(feat => !allowed || allowed.has(feat.id)).map(feat => {
    const name = featureStepName(feat, locale)
    const selected = feat.id === selectedFeatId
    const duplicate = !selected && chosenFeatIds.includes(feat.id)
    const prerequisite = prerequisites.get(feat.id)
    const description = featureStepDescription(feat, locale)
    const prerequisiteText = featureStepDescription({ description_en: feat.prerequisite_en, description_zh: feat.prerequisite_zh }, locale)
    return {
      id: feat.id,
      name,
      meta: feat.source ? featureStepSource(feat.source, locale) : undefined,
      action: {
        selected,
        disabled: duplicate || (!selected && prerequisite?.met === false),
        testId: `creation-feat-${feat.id}`,
        toggle: () => onSelect(feat.id),
      },
      details: () => <>
        {zh && feat.name_zh && <p className="text-sm text-muted-foreground">{feat.name_en}</p>}
        {prerequisiteText && <p className={prerequisite?.met === false ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
          {label('先决条件　', 'Prerequisite · ')}{prerequisiteText}
        </p>}
        {prerequisite?.met === false && <p className="text-sm text-destructive">
          {prerequisite.reasons.map(reason => featPrerequisiteMessage(reason, feat, locale)).join(zh ? '；' : ' ')}
        </p>}
        {duplicate && <p className="text-sm text-warning">{label('不能重复选择同一专长', 'You cannot select the same feat twice.')}</p>}
        {description
          ? <FeatureDescriptionContent description={description} featureId={feat.id} locale={zh ? 'zh' : 'en'} caption={name} />
          : <p className="text-sm text-muted-foreground">{label('暂无描述', 'No description available.')}</p>}
      </>,
    }
  })
  return <WizardChoiceList label={label('专长列表', 'Feat list')} selectedOnly={selectedOnly} groups={[{ id: 'feats', items }]} />
}
