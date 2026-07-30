// ============================================================
// FeaturesStep — database-driven subclass and feature choices
// ============================================================
import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  api,
  type FeatureSummary,
  type RuleChoiceOptionSummary,
} from '@/lib/api'
import {
  buildStructuredFeatureResult,
  isStructuredFeatureChoice,
  selectedOptionIdsOutsideChoice,
  type StructuredFeatureChoiceGroup,
} from '@/lib/feature-choice-groups'
import {
  useWizardStore,
  type FeatureChoice,
} from '@/stores/character-creation'

interface SubclassInfo {
  id: string
  name_en: string
  name_zh: string | null
  unlock_level: number
}

interface PassiveItem {
  feature: FeatureSummary
  classId: string
  className: string
}

interface FeatureLoadResult {
  key: string
  passiveFeatures: PassiveItem[]
  choiceGroups: StructuredFeatureChoiceGroup[]
  subclassMap: Record<string, SubclassInfo[]>
  classNameMap: Record<string, string>
  warnings: string[]
  error: string | null
}

function visibleFeatures(
  features: FeatureSummary[],
  subclassId: string | undefined,
): FeatureSummary[] {
  return features.filter((feature) =>
    !feature.subclass_id || feature.subclass_id === subclassId)
}

async function resolveMissingFeatureOptions(
  features: FeatureSummary[],
): Promise<{
  options: Map<string, RuleChoiceOptionSummary[]>
  warnings: string[]
}> {
  const choices = features.flatMap((feature) => feature.choices ?? [])
  const missing = choices.filter((choice) =>
    isStructuredFeatureChoice(choice)
    && !(choice.options ?? []).some(
      (option) => option.option_type === 'class_feature',
    ))

  const options = new Map<string, RuleChoiceOptionSummary[]>()
  const warnings: string[] = []
  await Promise.all(missing.map(async (choice) => {
    try {
      const result = await api.resolveRuleChoice(choice.id)
      if (result.resolution.status === 'resolved') {
        options.set(
          choice.id,
          result.options.filter(
            (option) => option.option_type === 'class_feature',
          ),
        )
      } else {
        warnings.push(...result.resolution.warnings)
      }
    } catch (error) {
      warnings.push(
        `${choice.name_zh ?? choice.name_en}：${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
  }))

  return { options, warnings }
}

export default function FeaturesStep() {
  const classes = useWizardStore((state) => state.classes)
  const featureChoices = useWizardStore((state) => state.featureChoices)
  const toggleFeatureChoice = useWizardStore(
    (state) => state.toggleFeatureChoice,
  )
  const clearFeatureGroup = useWizardStore(
    (state) => state.clearFeatureGroup,
  )
  const pruneFeatureChoices = useWizardStore(
    (state) => state.pruneFeatureChoices,
  )
  const setSubclass = useWizardStore((state) => state.setSubclass)

  const classLoadKey = classes
    .map((item) => `${item.classId}:${item.level}:${item.subclassId ?? ''}`)
    .join('|')
  const [loadResult, setLoadResult] = useState<FeatureLoadResult | null>(null)
  const currentResult = loadResult?.key === classLoadKey ? loadResult : null
  const passiveFeatures = currentResult?.passiveFeatures ?? []
  const choiceGroups = currentResult?.choiceGroups ?? []
  const subclassMap = currentResult?.subclassMap ?? {}
  const classNameMap = currentResult?.classNameMap ?? {}
  const loading = classes.length > 0 && currentResult === null
  const error = currentResult?.error ?? null

  useEffect(() => {
    if (classes.length === 0) return

    let cancelled = false
    Promise.all(classes.map(async (wizardClass) => {
      const [features, classData] = await Promise.all([
        api.getFeatures(wizardClass.classId, wizardClass.level),
        api.getClass(wizardClass.classId),
      ])
      const visible = visibleFeatures(features, wizardClass.subclassId)
      const resolved = await resolveMissingFeatureOptions(visible)
      const className = classData.name_zh ?? classData.name_en
      const structured = buildStructuredFeatureResult(
        visible,
        wizardClass.classId,
        className,
        wizardClass.level,
        resolved.options,
      )
      return {
        classId: wizardClass.classId,
        className,
        subclasses: classData.subclasses as SubclassInfo[] ?? [],
        ...structured,
        warnings: resolved.warnings,
      }
    }))
      .then((results) => {
        if (cancelled) return
        const passive: PassiveItem[] = []
        const groups: StructuredFeatureChoiceGroup[] = []
        const subclasses: Record<string, SubclassInfo[]> = {}
        const classNames: Record<string, string> = {}
        const warnings: string[] = []

        for (const result of results) {
          subclasses[result.classId] = result.subclasses
          classNames[result.classId] = result.className
          warnings.push(...result.warnings)
          passive.push(...result.passiveFeatures.map((feature) => ({
            feature,
            classId: result.classId,
            className: result.className,
          })))
          groups.push(...result.choiceGroups)
          pruneFeatureChoices(
            result.classId,
            result.choiceGroups.map((group) => group.choiceId),
          )
        }

        setLoadResult({
          key: classLoadKey,
          passiveFeatures: passive,
          choiceGroups: groups,
          subclassMap: subclasses,
          classNameMap: classNames,
          warnings: [...new Set(warnings)],
          error: null,
        })
      })
      .catch((loadError) => {
        if (!cancelled) {
          setLoadResult({
            key: classLoadKey,
            passiveFeatures: [],
            choiceGroups: [],
            subclassMap: {},
            classNameMap: {},
            warnings: [],
            error: String(loadError),
          })
        }
      })

    return () => { cancelled = true }
  }, [classes, classLoadKey, pruneFeatureChoices])

  const passiveByClass = new Map<string, PassiveItem[]>()
  for (const item of passiveFeatures) {
    const values = passiveByClass.get(item.classId) ?? []
    values.push(item)
    passiveByClass.set(item.classId, values)
  }

  const choicesByClass = new Map<string, StructuredFeatureChoiceGroup[]>()
  for (const group of choiceGroups) {
    const values = choicesByClass.get(group.classId) ?? []
    values.push(group)
    choicesByClass.set(group.classId, values)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        加载中...
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center py-16 text-destructive">
        加载失败: {error}
      </div>
    )
  }

  if (classes.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border p-10 text-center">
        <p className="text-muted-foreground">请先在「职业」步骤选择至少一个职业</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold">职业特性</h3>
        <p className="text-sm text-muted-foreground">
          以下选择直接来自 PHB 2014 规则数据库，并按职业等级展开
        </p>
      </div>

      {(currentResult?.warnings.length ?? 0) > 0 && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-700">
          {currentResult?.warnings.join('；')}
        </div>
      )}

      {classes.map((wizardClass, classIndex) => {
        const className =
          classNameMap[wizardClass.classId] ?? wizardClass.classId
        const passive = passiveByClass.get(wizardClass.classId) ?? []
        const groups = choicesByClass.get(wizardClass.classId) ?? []
        const allSubclasses = subclassMap[wizardClass.classId] ?? []
        const eligibleSubclasses = allSubclasses.filter(
          (subclass) => subclass.unlock_level <= wizardClass.level,
        )
        const nextSubclassLevel = allSubclasses
          .map((subclass) => subclass.unlock_level)
          .filter((level) => level > wizardClass.level)
          .sort((left, right) => left - right)[0]

        return (
          <div
            key={`${wizardClass.classId}-${classIndex}`}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-end gap-4">
              <h4 className="text-base font-semibold text-primary">
                {className}
              </h4>

              {eligibleSubclasses.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">子职业:</span>
                  <select
                    value={wizardClass.subclassId ?? ''}
                    onChange={(event) =>
                      setSubclass(classIndex, event.target.value)}
                    className="h-8 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">-- 选择子职业 --</option>
                    {eligibleSubclasses.map((subclass) => (
                      <option key={subclass.id} value={subclass.id}>
                        {subclass.name_zh ?? subclass.name_en}
                        {subclass.name_zh ? ` (${subclass.name_en})` : ''}
                      </option>
                    ))}
                  </select>
                  {!wizardClass.subclassId && (
                    <Badge
                      variant="outline"
                      className="border-amber-600/30 text-xs text-amber-600"
                    >
                      未选择
                    </Badge>
                  )}
                </div>
              )}

              {eligibleSubclasses.length === 0 && nextSubclassLevel && (
                <Badge variant="outline">
                  Lv.{nextSubclassLevel} 解锁子职业
                </Badge>
              )}
            </div>

            {passive.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  已获特性
                </p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {passive.map((item) => (
                    <Card key={item.feature.id}>
                      <CardHeader className="px-4 pb-1 pt-3">
                        <div className="flex items-center justify-between gap-2">
                          <CardTitle className="text-sm">
                            {item.feature.name_zh ?? item.feature.name_en}
                          </CardTitle>
                          <Badge variant="outline" className="shrink-0">
                            Lv.{item.feature.level}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="px-4 pb-3">
                        <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                          {item.feature.description_zh ?? '暂无中文描述'}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {groups.length > 0 && (
              <div className="space-y-4">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  数据库规则选择
                </p>
                {groups.map((group) => {
                  const selected = featureChoices[group.choiceId] ?? []
                  const selectedElsewhere = selectedOptionIdsOutsideChoice(
                    featureChoices,
                    group.choiceId,
                  )
                  return (
                    <Card key={group.choiceId}>
                      <CardHeader className="px-4 pb-2 pt-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-sm">
                            {group.name_zh ?? group.name_en}
                          </CardTitle>
                          <Badge variant="outline">Lv.{group.level}</Badge>
                          <Badge
                            variant={
                              selected.length >= group.maxPicks
                                ? 'default'
                                : 'secondary'
                            }
                          >
                            {selected.length}/{group.maxPicks}
                          </Badge>
                          {group.replaceCount > 0 && (
                            <Badge variant="outline">
                              可替换 {group.replaceCount}
                            </Badge>
                          )}
                          {selected.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                clearFeatureGroup(group.choiceId)}
                              className="ml-auto text-xs text-muted-foreground hover:text-destructive"
                            >
                              清除
                            </button>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent className="px-4 pb-3">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {group.options.map((option) => {
                            const isSelected = selected.some(
                              (choice) => choice.id === option.id,
                            )
                            const duplicate = selectedElsewhere.has(option.id)
                            const atMax =
                              !isSelected
                              && selected.length >= group.maxPicks
                            const disabled = duplicate || atMax
                            const storedChoice: FeatureChoice = {
                              id: option.id,
                              choiceId: group.choiceId,
                              ownerType: 'class_feature',
                              ownerId: group.ownerId,
                              optionType: option.optionType,
                              classId: group.classId,
                              level: group.level,
                              name_zh: option.name_zh,
                              name_en: option.name_en,
                              metadata_json: option.metadata_json,
                            }
                            return (
                              <button
                                type="button"
                                key={option.id}
                                disabled={disabled}
                                onClick={() =>
                                  toggleFeatureChoice(
                                    group.choiceId,
                                    storedChoice,
                                  )}
                                className={[
                                  'rounded-lg border p-2.5 text-left transition-colors',
                                  isSelected
                                    ? 'border-primary bg-primary/5 ring-1 ring-primary'
                                    : disabled
                                      ? 'cursor-not-allowed border-border/40 opacity-40'
                                      : 'border-border hover:border-primary/50 hover:bg-muted/50',
                                ].join(' ')}
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={[
                                      'flex size-4 shrink-0 items-center justify-center rounded-sm border',
                                      isSelected
                                        ? 'border-primary bg-primary text-primary-foreground'
                                        : 'border-muted-foreground/30',
                                    ].join(' ')}
                                  >
                                    {isSelected && (
                                      <svg
                                        viewBox="0 0 16 16"
                                        fill="none"
                                        className="size-3 stroke-current"
                                        strokeWidth={3}
                                      >
                                        <path
                                          d="M3 8.5L6.5 12L13 4"
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                        />
                                      </svg>
                                    )}
                                  </span>
                                  <span className="text-sm font-medium">
                                    {option.name_zh ?? option.name_en}
                                  </span>
                                </div>
                                {option.description_zh && (
                                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                                    {option.description_zh}
                                  </p>
                                )}
                                {duplicate && (
                                  <p className="mt-1 text-xs text-amber-600">
                                    已在较早等级选择
                                  </p>
                                )}
                              </button>
                            )
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}

            {passive.length === 0 && groups.length === 0 && (
              <div className="rounded-lg border border-dashed border-border p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  {!wizardClass.subclassId && eligibleSubclasses.length > 0
                    ? '请选择子职业以查看完整特性'
                    : '当前职业和等级没有可显示的特性'}
                </p>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
