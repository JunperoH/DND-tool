// ============================================================
// FeaturesStep — Subclass selection + class features display
// ============================================================
import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { api, type FeatureSummary } from '@/lib/api'
import { useWizardStore } from '@/stores/character-creation'

// ---------------------------------------------------------------------------
// Constants & helpers
// ---------------------------------------------------------------------------

const CLASS_ZH: Record<string, string> = {
  barbarian: '野蛮人', bard: '吟游诗人', cleric: '牧师',
  druid: '德鲁伊', fighter: '战士', monk: '武僧',
  paladin: '圣武士', ranger: '游侠', rogue: '游荡者',
  sorcerer: '术士', warlock: '邪术师', wizard: '法师',
}

const SUBCLASS_ZH: Record<string, string> = {
  berserker: '狂战士', lore: '逸闻', life: '生命',
  land: '大地', champion: '冠军', 'open-hand': '散打',
  devotion: '奉献', hunter: '猎人', thief: '窃贼',
  draconic: '龙脉', fiend: '邪魔', evocation: '塑能',
}

/** Group name → Chinese */
const GROUP_ZH: Record<string, string> = {
  'Fighting Style': '战斗风格',
  'Dragon Ancestor': '龙脉祖先',
  'Metamagic': '超魔法',
  'Eldritch Invocation': '魔能祈唤',
  "Hunter's Prey": '猎物选择',
  'Defensive Tactics': '防御战术',
  'Multiattack': '多重攻击',
  "Superior Hunter's Defense": '高等猎人防御',
  'Pact Boon': '魔契恩泽',
  'Circle of the Land': '大地结社',
}

/** Groups that look like "Group: Option" but are NOT player choices */
const NOT_CHOICE = new Set([
  'Spellcasting', 'Channel Divinity', 'Flexible Casting',
])

/** Features whose name contains these substrings are hidden (handled elsewhere) */
const HIDDEN_PATTERNS = ['Ability Score Improvement']

function getChoiceGroup(nameEn: string): string | null {
  if (!nameEn.includes(': ')) return null
  const group = nameEn.split(': ')[0]
  if (NOT_CHOICE.has(group)) return null
  return group
}

function groupNameZh(g: string): string {
  return GROUP_ZH[g] ?? g
}

function classNameZh(id: string): string {
  return CLASS_ZH[id] ?? id
}

function subclassNameZh(id: string, nameZh: string | null): string {
  return SUBCLASS_ZH[id] ?? nameZh ?? id
}

/** Max picks for a choice group, given class and level */
function getMaxPicks(group: string, level: number): number {
  switch (group) {
    case 'Fighting Style':
    case 'Dragon Ancestor':
    case "Hunter's Prey":
    case 'Defensive Tactics':
    case 'Multiattack':
    case "Superior Hunter's Defense":
    case 'Circle of the Land':
    case 'Pact Boon':
      return 1
    case 'Metamagic':
      if (level >= 17) return 4
      if (level >= 10) return 3
      return 2
    case 'Eldritch Invocation':
      if (level >= 15) return 8
      if (level >= 12) return 7
      if (level >= 9) return 6
      if (level >= 7) return 5
      if (level >= 5) return 4
      return 3
    default:
      return 1
  }
}

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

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

interface ChoiceGroup {
  group: string
  storeKey: string
  classId: string
  className: string
  level: number
  maxPicks: number
  options: FeatureSummary[]
}

interface FeatureLoadResult {
  key: string
  passiveFeatures: PassiveItem[]
  choiceGroups: ChoiceGroup[]
  subclassMap: Record<string, SubclassInfo[]>
  error: string | null
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function FeaturesStep() {
  const classes = useWizardStore((s) => s.classes)
  const featureChoices = useWizardStore((s) => s.featureChoices)
  const toggleFeatureChoice = useWizardStore((s) => s.toggleFeatureChoice)
  const clearFeatureGroup = useWizardStore((s) => s.clearFeatureGroup)
  const setSubclass = useWizardStore((s) => s.setSubclass)

  const classLoadKey = classes
    .map((item) => `${item.classId}:${item.level}:${item.subclassId ?? ''}`)
    .join('|')
  const [loadResult, setLoadResult] = useState<FeatureLoadResult | null>(null)
  const currentResult = loadResult?.key === classLoadKey ? loadResult : null
  const passiveFeatures = currentResult?.passiveFeatures ?? []
  const choiceGroups = currentResult?.choiceGroups ?? []
  const subclassMap = currentResult?.subclassMap ?? {}
  const loading = classes.length > 0 && currentResult === null
  const error = currentResult?.error ?? null

  // ---- Fetch features + subclasses for all wizard classes ----
  useEffect(() => {
    if (classes.length === 0) return

    let cancelled = false

    Promise.all(
      classes.map((wc) =>
        Promise.all([
          api.getFeatures(wc.classId, wc.level),
          api.getClass(wc.classId).then((c) => c.subclasses as SubclassInfo[] ?? []),
        ]).then(([features, subclasses]) => ({
          classId: wc.classId,
          level: wc.level,
          subclassId: wc.subclassId,
          features,
          subclasses,
        })),
      ),
    )
      .then((results) => {
        if (cancelled) return

        const passive: PassiveItem[] = []
        const choiceMap = new Map<string, ChoiceGroup>()
        const choiceFeatureIds = new Set<string>()
        const scMap: Record<string, SubclassInfo[]> = {}

        for (const { classId, level, subclassId, features, subclasses } of results) {
          const cn = classNameZh(classId)
          scMap[classId] = subclasses || []

          // Filter subclass features: only show if matching subclass selected
          const visible = features.filter((f) => {
            if (!f.subclass_id) return true
            return f.subclass_id === subclassId
          })

          // Phase 1 — detect choice groups (features with "Group: Option" pattern)
          const byGroup = new Map<string, FeatureSummary[]>()
          for (const f of visible) {
            const group = getChoiceGroup(f.name_en)
            if (!group) continue
            const arr = byGroup.get(group) || []
            arr.push(f)
            byGroup.set(group, arr)
          }

          for (const [group, opts] of byGroup) {
            const levelBuckets = new Map<number, FeatureSummary[]>()
            for (const o of opts) {
              const b = levelBuckets.get(o.level) || []
              b.push(o)
              levelBuckets.set(o.level, b)
            }

            for (const [lvl, bucketOpts] of levelBuckets) {
              if (bucketOpts.length < 2) continue
              const key = `${classId}/${group}/${lvl}`
              choiceMap.set(key, {
                group,
                storeKey: key,
                classId,
                className: cn,
                level: lvl,
                maxPicks: getMaxPicks(group, level),
                options: bucketOpts,
              })
              for (const o of bucketOpts) choiceFeatureIds.add(o.id)
            }
          }

          // Phase 2 — Pact Boon special handling (level 3 warlock)
          if (classId === 'warlock') {
            const pactOptions = visible.filter(
              (f) => f.level === 3 && f.name_en.startsWith('Pact of the'),
            )
            if (pactOptions.length >= 2) {
              const key = `${classId}/Pact Boon/3`
              choiceMap.set(key, {
                group: 'Pact Boon',
                storeKey: key,
                classId,
                className: cn,
                level: 3,
                maxPicks: 1,
                options: pactOptions,
              })
              for (const o of pactOptions) choiceFeatureIds.add(o.id)
            }
          }

          // Phase 3 — passive features (everything else)
          for (const f of visible) {
            if (choiceFeatureIds.has(f.id)) continue
            if (HIDDEN_PATTERNS.some((p) => f.name_en.includes(p))) continue
            if (classId === 'warlock' && f.name_en === 'Pact Boon') continue
            passive.push({ feature: f, classId, className: cn })
          }
        }

        setLoadResult({
          key: classLoadKey,
          passiveFeatures: passive,
          choiceGroups: Array.from(choiceMap.values()),
          subclassMap: scMap,
          error: null,
        })
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadResult({
            key: classLoadKey,
            passiveFeatures: [],
            choiceGroups: [],
            subclassMap: {},
            error: String(err),
          })
        }
      })

    return () => { cancelled = true }
  }, [classes, classLoadKey])

  // ---- Toggle helper ----
  const handleToggle = (
    storeKey: string,
    featureId: string,
    maxPicks: number,
    nameZh: string | null,
    nameEn: string,
  ) => {
    const selected = featureChoices[storeKey] || []
    const isSelected = selected.some((c) => c.id === featureId)
    if (!isSelected && selected.length >= maxPicks) return
    toggleFeatureChoice(storeKey, featureId, nameZh, nameEn)
  }

  // ---- Group by class for rendering ----
  const passiveByClass = new Map<string, PassiveItem[]>()
  for (const pf of passiveFeatures) {
    const arr = passiveByClass.get(pf.classId) || []
    arr.push(pf)
    passiveByClass.set(pf.classId, arr)
  }

  const choicesByClass = new Map<string, ChoiceGroup[]>()
  for (const cg of choiceGroups) {
    const arr = choicesByClass.get(cg.classId) || []
    arr.push(cg)
    choicesByClass.set(cg.classId, arr)
  }

  // ---- UI states ----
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

  const hasAnyContent = passiveFeatures.length > 0 || choiceGroups.length > 0

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold">职业特性</h3>
        <p className="text-sm text-muted-foreground">
          选择你的子类以查看对应特性，并为需要选择的特性做出决定
        </p>
      </div>

      {/* Iterate over wizard classes (guaranteed to show all classes) */}
      {classes.map((wc, classIdx) => {
        const cn = classNameZh(wc.classId)
        const pList = passiveByClass.get(wc.classId) || []
        const cList = choicesByClass.get(wc.classId) || []
        const subclasses = subclassMap[wc.classId] || []
        const showSubclassSelector = subclasses.length > 0

        return (
          <div key={`${wc.classId}-${classIdx}`} className="space-y-4">
            {/* Class heading + subclass selector */}
            <div className="flex flex-wrap items-end gap-4">
              <h4 className="text-base font-semibold text-primary">{cn}</h4>

              {showSubclassSelector && (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">子类:</span>
                  <select
                    value={wc.subclassId ?? ''}
                    onChange={(e) => {
                      const val = e.target.value
                      setSubclass(classIdx, val || '')
                    }}
                    className="h-8 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">-- 选择子类 --</option>
                    {subclasses.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {subclassNameZh(sc.id, sc.name_zh)}
                        {sc.name_zh ? ` (${sc.name_en})` : ''}
                      </option>
                    ))}
                  </select>
                  {!wc.subclassId && (
                    <Badge variant="outline" className="text-xs text-amber-600 border-amber-600/30">
                      未选择
                    </Badge>
                  )}
                </div>
              )}
            </div>

            {/* ===== Passive features ===== */}
            {pList.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  已获特性
                </p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {pList.map((pf) => (
                    <Card key={pf.feature.id}>
                      <CardHeader className="pb-1 pt-3 px-4">
                        <div className="flex items-center justify-between gap-2">
                          <CardTitle className="text-sm">
                            {pf.feature.name_zh ?? pf.feature.name_en}
                          </CardTitle>
                          <Badge variant="outline" className="shrink-0">
                            Lv.{pf.feature.level}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="pb-3 px-4">
                        <p className="text-xs leading-relaxed text-muted-foreground line-clamp-3">
                          {pf.feature.description_zh ?? '暂无中文描述'}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {/* ===== Choice groups ===== */}
            {cList.length > 0 && (
              <div className="space-y-4">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  需要选择
                </p>
                {cList.map((cg) => {
                  const selected = featureChoices[cg.storeKey] || []
                  return (
                    <Card key={cg.storeKey}>
                      <CardHeader className="pb-2 pt-3 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-sm">
                            {groupNameZh(cg.group)}
                          </CardTitle>
                          <Badge variant="outline">Lv.{cg.level}</Badge>
                          <Badge
                            variant={
                              selected.length >= cg.maxPicks
                                ? 'default'
                                : 'secondary'
                            }
                          >
                            {selected.length}/{cg.maxPicks}
                          </Badge>
                          {selected.length > 0 && (
                            <button
                              type="button"
                              onClick={() => clearFeatureGroup(cg.storeKey)}
                              className="ml-auto text-xs text-muted-foreground hover:text-destructive"
                            >
                              清除
                            </button>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent className="pb-3 px-4">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {cg.options.map((opt) => {
                            const isSel = selected.some((c) => c.id === opt.id)
                            const atMax =
                              !isSel && selected.length >= cg.maxPicks
                            return (
                              <div
                                key={opt.id}
                                onClick={() =>
                                  !atMax &&
                                  handleToggle(
                                    cg.storeKey,
                                    opt.id,
                                    cg.maxPicks,
                                    opt.name_zh,
                                    opt.name_en,
                                  )
                                }
                                className={[
                                  'cursor-pointer rounded-lg border p-2.5 transition-colors',
                                  isSel
                                    ? 'border-primary bg-primary/5 ring-1 ring-primary'
                                    : atMax
                                      ? 'border-border/40 opacity-40 cursor-not-allowed'
                                      : 'border-border hover:border-primary/50 hover:bg-muted/50',
                                ].join(' ')}
                              >
                                <div className="flex items-center gap-2">
                                  <div
                                    className={[
                                      'flex size-4 shrink-0 items-center justify-center rounded-sm border',
                                      isSel
                                        ? 'border-primary bg-primary text-primary-foreground'
                                        : 'border-muted-foreground/30',
                                    ].join(' ')}
                                  >
                                    {isSel && (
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
                                  </div>
                                  <span className="text-sm font-medium">
                                    {opt.name_zh ?? opt.name_en}
                                  </span>
                                </div>
                                {opt.description_zh ? (
                                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                                    {opt.description_zh}
                                  </p>
                                ) : (
                                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground/60 line-clamp-2">
                                    暂无中文描述
                                  </p>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}

            {/* Empty state for a specific class */}
            {pList.length === 0 && cList.length === 0 && (
              <div className="rounded-lg border border-dashed border-border p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  {!wc.subclassId && subclasses.length > 0
                    ? '请先选择子类以查看完整的职业特性'
                    : '当前职业和等级没有可显示的特性'}
                </p>
              </div>
            )}
          </div>
        )
      })}

      {/* Overall empty state */}
      {!hasAnyContent && (
        <div className="rounded-lg border border-dashed border-border p-10 text-center">
          <p className="text-muted-foreground">
            当前所选职业和等级暂无特性可显示，请提升职业等级或选择子类
          </p>
        </div>
      )}
    </div>
  )
}
