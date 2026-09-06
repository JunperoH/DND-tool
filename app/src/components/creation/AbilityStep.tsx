import { useEarlyStepLocale } from './early-step-locale';
// ============================================================
// Ability Score Allocation Step
// Supports three modes: Point Buy, Dice Roll, Manual Entry
// ============================================================
import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { useWizardStore } from '@/stores/character-creation'
import { api, type RaceSummary } from '@/lib/api'
import {
  getDefaultRacialBonuses,
  getRacialBonusAmounts,
  validateCustomRacialBonuses,
} from '@/lib/racial'
import {
  validatePointBuy,
  rollAbilityScores,
  applyRacialBonuses,
} from '@/engine/ability-scores'
import {
  ABILITY_KEYS,
  abilityModifier,
  POINT_BUY_MIN,
  POINT_BUY_MAX,
  POINT_BUY_COST,
  POINT_BUY_TOTAL,
  STANDARD_ARRAY,
} from '@/engine/types'
import type { AbilityKey, AbilityScores, AbilityBonus } from '@/engine/types'
import { cn } from '@/lib/utils'

// ---- Constants ----

const ABILITY_LABELS: Record<AbilityKey, string> = {
  str: '力量',
  dex: '敏捷',
  con: '体质',
  int: '智力',
  wis: '感知',
  cha: '魅力',
}

const ABILITY_EN_LABELS: Record<AbilityKey, string> = {
  str: 'STR',
  dex: 'DEX',
  con: 'CON',
  int: 'INT',
  wis: 'WIS',
  cha: 'CHA',
}

// ============================================================
// Main Component
// ============================================================

export default function AbilityStep() {
  const { tx } = useEarlyStepLocale();
  const {
    abilityMode,
    setAbilityMode,
    baseAbilityScores,
    setAbilityScore,
    setAbilityScores,
    raceId,
  } = useWizardStore()

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{tx("属性分配")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Tabs
            value={abilityMode}
            onValueChange={(v) => setAbilityMode(v as typeof abilityMode)}
          >
            <TabsList className="w-full">
              <TabsTrigger value="pointbuy">{tx("购点法")}</TabsTrigger>
              <TabsTrigger value="dice">{tx("掷骰法")}</TabsTrigger>
              <TabsTrigger value="manual">{tx("自由输入")}</TabsTrigger>
            </TabsList>

            <TabsContent value="pointbuy">
              <PointBuyTab
                scores={baseAbilityScores}
                setScore={setAbilityScore}
                setScores={setAbilityScores}
              />
            </TabsContent>

            <TabsContent value="dice">
              <DiceTab
                setScores={setAbilityScores}
              />
            </TabsContent>

            <TabsContent value="manual">
              <ManualTab
                scores={baseAbilityScores}
                setScore={setAbilityScore}
              />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* Racial Bonus Section */}
      {raceId && <RacialBonusSection baseScores={baseAbilityScores} />}
    </div>
  )
}

// ============================================================
// Shared Sub-Components
// ============================================================

/** Displays ability modifier with color coding */
function ModifierDisplay({ score }: { score: number }) {
  const mod = abilityModifier(score)
  return (
    <span
      className={cn(
        'text-sm font-medium tabular-nums',
        mod > 0 && 'text-green-600 dark:text-green-400',
        mod < 0 && 'text-red-600 dark:text-red-400',
        mod === 0 && 'text-muted-foreground',
      )}
    >
      ({mod >= 0 ? '+' : ''}{mod})
    </span>
  )
}

/** Standard +/- button row for a single ability score */
function AbilityScoreRow({
  abilityKey,
  score,
  onIncrement,
  onDecrement,
  canIncrement,
  canDecrement,
  rightSlot,
}: {
  abilityKey: AbilityKey
  score: number
  onIncrement: () => void
  onDecrement: () => void
  canIncrement: boolean
  canDecrement: boolean
  rightSlot?: React.ReactNode
}) {
  const { tx } = useEarlyStepLocale();
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border/50 p-3">
      {/* Label */}
      <div className="w-24 shrink-0 break-words">
        <Label className="text-sm font-medium">
          {tx(ABILITY_LABELS[abilityKey])}
        </Label>
        <span className="ml-1 text-xs uppercase tracking-wider text-muted-foreground">
          {ABILITY_EN_LABELS[abilityKey]}
        </span>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="icon-sm"
          onClick={onDecrement}
          disabled={!canDecrement}
        >
          &minus;
        </Button>

        <div className="flex h-8 w-10 items-center justify-center rounded-md border border-border bg-background text-base font-semibold tabular-nums">
          {score}
        </div>

        <Button
          variant="outline"
          size="icon-sm"
          onClick={onIncrement}
          disabled={!canIncrement}
        >
          +
        </Button>
      </div>

      {/* Modifier */}
      <ModifierDisplay score={score} />

      {/* Right slot (cost, etc.) */}
      {rightSlot}
    </div>
  )
}

// ============================================================
// Point Buy Tab
// ============================================================

function PointBuyTab({
  scores,
  setScore,
  setScores,
}: {
  scores: AbilityScores
  setScore: (key: AbilityKey, value: number) => void
  setScores: (scores: AbilityScores) => void
}) {
  const { tx, isZh } = useEarlyStepLocale();
  const validation = validatePointBuy(scores)
  const remaining = POINT_BUY_TOTAL - validation.totalCost

  /** Assign standard array [15,14,13,12,10,8] in order to STR..CHA */
  const applyStandardArray = () => {
    const newScores = { ...scores }
    ABILITY_KEYS.forEach((key, i) => {
      newScores[key] = STANDARD_ARRAY[i]
    })
    setScores(newScores)
  }

  return (
    <div className="space-y-4 pt-4">
      {/* Header: points remaining + standard array button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge
            variant={remaining < 0 ? 'destructive' : remaining === 0 ? 'default' : 'secondary'}
          >
            {remaining < 0
              ? isZh ? `超出 ${Math.abs(remaining)} 点` : `${Math.abs(remaining)} points over budget`
              : isZh ? `已用 ${validation.totalCost}/${POINT_BUY_TOTAL} 点` : `${validation.totalCost}/${POINT_BUY_TOTAL} points spent`}
          </Badge>
          {remaining > 0 && (
            <span className="text-xs text-muted-foreground">{isZh ? `剩余 ${remaining} 点` : `${remaining} points remaining`}</span>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={applyStandardArray}>{tx("标准数组")}</Button>
      </div>

      {/* Underspend warning (before full validation errors — separate amber style) */}
      {validation.totalCost > 0 && validation.totalCost < POINT_BUY_TOTAL && (
        <div className="rounded-md bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-600 dark:text-amber-400">{isZh ? `需分配全部 27 点（还差 ${POINT_BUY_TOTAL - validation.totalCost} 点）` : `Allocate all 27 points (${POINT_BUY_TOTAL - validation.totalCost} remaining)`}</div>
      )}

      {/* Validation errors */}
      {validation.errors.length > 0 && (
        <div className="space-y-0.5 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {validation.errors.map((err, i) => (
            <p key={i}>{tx(err)}</p>
          ))}
        </div>
      )}

      {/* Ability score grid */}
      <div className="grid gap-2">
        {ABILITY_KEYS.map((key) => {
          const score = scores[key]
          const cost = POINT_BUY_COST[score] ?? 0

          return (
            <AbilityScoreRow
              key={key}
              abilityKey={key}
              score={score}
              onDecrement={() => {
                if (score > POINT_BUY_MIN) setScore(key, score - 1)
              }}
              onIncrement={() => {
                if (score < POINT_BUY_MAX) setScore(key, score + 1)
              }}
              canDecrement={score > POINT_BUY_MIN}
              canIncrement={score < POINT_BUY_MAX}
              rightSlot={
                <span
                  className={cn(
                    'ml-auto text-xs tabular-nums',
                    cost >= 7
                      ? 'font-semibold text-amber-600 dark:text-amber-400'
                      : cost > 0
                        ? 'text-muted-foreground'
                        : 'text-muted-foreground/60',
                  )}
                >{isZh ? `花费 ${cost} 点` : `${cost} points`}</span>
              }
            />
          )
        })}
      </div>

      <Separator />

      {/* Point buy cost reference table */}
      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">{tx("购点费用参考")}</p>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(POINT_BUY_COST).map(([score, cost]) => (
            <Badge key={score} variant="outline" className="text-[11px] tabular-nums">
              {score}→{cost} {tx('点')}</Badge>
          ))}
        </div>
      </div>
    </div>
  )
}

// ============================================================
// Dice Roll Tab
// ============================================================

function DiceTab({
  setScores,
}: {
  setScores: (scores: AbilityScores) => void
}) {
  const { tx, isZh } = useEarlyStepLocale();
  // 5 sets of 6 ability values each
  const [rolledSets, setRolledSets] = useState<number[][]>([])
  // Which set the player has picked
  const [selectedSetIndex, setSelectedSetIndex] = useState<number | null>(null)
  // Track which rolled INDEX (not value) is assigned to each ability
  const [assignedIndices, setAssignedIndices] = useState<Record<AbilityKey, number | null>>({
    str: null, dex: null, con: null, int: null, wis: null, cha: null,
  })

  const handleRoll = useCallback(() => {
    const sets = Array.from({ length: 5 }, () => rollAbilityScores())
    setRolledSets(sets)
    setSelectedSetIndex(null)
    setAssignedIndices({
      str: null, dex: null, con: null, int: null, wis: null, cha: null,
    })
  }, [])

  const handleSelectSet = useCallback((index: number) => {
    setSelectedSetIndex(index)
    // Reset assignments when switching sets
    setAssignedIndices({
      str: null, dex: null, con: null, int: null, wis: null, cha: null,
    })
  }, [])

  // The currently active set of rolled values
  const rolledValues = useMemo(
    () => selectedSetIndex !== null ? rolledSets[selectedSetIndex] : [],
    [rolledSets, selectedSetIndex],
  )

  // Derive scores from assigned indices — always fresh, no stale closure
  const derivedScores = useMemo<AbilityScores>(() => {
    const s: AbilityScores = { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }
    for (const k of ABILITY_KEYS) {
      if (assignedIndices[k] !== null) {
        s[k] = rolledValues[assignedIndices[k]!]
      }
    }
    return s
  }, [assignedIndices, rolledValues])

  // Sync derived scores to store only when user assigns/unassigns a rolled value
  useEffect(() => {
    const hasAssigned = ABILITY_KEYS.some((k) => assignedIndices[k] !== null)
    if (!hasAssigned) return
    setScores(derivedScores)
  }, [assignedIndices, derivedScores, setScores])

  const handleAssignByIndex = useCallback(
    (key: AbilityKey, rolledIndex: number | null) => {
      setAssignedIndices((prev) => ({
        ...prev,
        [key]: rolledIndex,
      }))
    },
    [],
  )

  /** Get the actual assigned value for an ability key */
  const getAssignedValue = useCallback(
    (key: AbilityKey): number | null =>
      assignedIndices[key] !== null ? rolledValues[assignedIndices[key]!] : null,
    [assignedIndices, rolledValues],
  )

  /** Available rolled indices (not claimed by other abilities) */
  const getAvailableOptions = useCallback(
    (currentKey: AbilityKey): { index: number; value: number }[] => {
      const usedIndexSet = new Set<number>()
      for (const key of ABILITY_KEYS) {
        if (key !== currentKey && assignedIndices[key] !== null) {
          usedIndexSet.add(assignedIndices[key]!)
        }
      }
      return rolledValues
        .map((value, index) => ({ index, value }))
        .filter((opt) => !usedIndexSet.has(opt.index))
        .sort((a, b) => b.value - a.value)
    },
    [rolledValues, assignedIndices],
  )

  const allAssigned = rolledValues.length > 0 && ABILITY_KEYS.every((k) => assignedIndices[k] !== null)

  /** Compute total + modifier sum for a set (for comparison) */
  const getSetStats = (set: number[]) => {
    const total = set.reduce((sum, v) => sum + v, 0)
    const modSum = set.reduce((sum, v) => sum + abilityModifier(v), 0)
    return { total, modSum }
  }

  return (
    <div className="space-y-4 pt-4">
      {/* Roll button */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium">{tx("掷骰法 (4d6 去最低)")}</p>
          <p className="text-xs text-muted-foreground">{tx("每次投 4 枚骰子，去掉最低值，将剩余 3 枚的和作为属性值。生成 5 组，选 1 组分配。")}</p>
        </div>
        <Button onClick={handleRoll}>
          {rolledSets.length === 0 ? tx('掷骰') : tx('重新掷骰')}
        </Button>
      </div>

      {/* ===== Phase 1: Show 5 sets for player to pick ===== */}
      {rolledSets.length > 0 && (
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">{tx("选择一组数值（点击选取）")}</Label>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {rolledSets.map((set, setIdx) => {
              const isPicked = selectedSetIndex === setIdx
              const { total, modSum } = getSetStats(set)
              return (
                <div
                  key={setIdx}
                  className={[
                    'cursor-pointer rounded-lg border p-2.5 transition-colors',
                    isPicked
                      ? 'border-primary ring-2 ring-primary/40'
                      : 'border-border/60 hover:border-foreground/30',
                  ].join(' ')}
                  onClick={() => handleSelectSet(setIdx)}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">{isZh ? `第 ${setIdx + 1} 组` : `Set ${setIdx + 1}`}</span>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                      <span>{tx('总')} {total}</span>
                      <span>{tx('修')} {modSum >= 0 ? '+' : ''}{modSum}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {set.map((val, vIdx) => (
                      <Badge
                        key={vIdx}
                        variant={isPicked ? 'default' : 'outline'}
                        className="min-w-[1.75rem] justify-center px-1.5 py-0 text-xs tabular-nums"
                      >
                        {val}
                      </Badge>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ===== Phase 2: Assign selected set to abilities ===== */}
      {rolledValues.length > 0 && (
        <>
          <Separator />

          <div>
            <Label className="text-xs text-muted-foreground">{isZh ? `已选第 ${selectedSetIndex! + 1} 组 — 掷出的值` : `Selected set ${selectedSetIndex! + 1} — rolled values`}</Label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {rolledValues.map((val, idx) => {
                const claimedBy = ABILITY_KEYS.find(
                  (k) => assignedIndices[k] === idx,
                )
                const isUsed = claimedBy !== undefined
                return (
                  <Badge
                    key={idx}
                    variant={isUsed ? 'secondary' : 'default'}
                    className={cn(
                      'min-w-[2rem] justify-center px-2.5 py-0.5 text-sm font-semibold tabular-nums',
                      isUsed && 'opacity-50',
                    )}
                  >
                    {val}
                    {claimedBy && (
                      <span className="ml-1 text-xs font-normal">
                        {ABILITY_EN_LABELS[claimedBy]}
                      </span>
                    )}
                  </Badge>
                )
              })}
            </div>
          </div>

          <Separator />

          {/* Assignment grid */}
          <div className="grid gap-2">
            {ABILITY_KEYS.map((key) => {
              const assignedIdx = assignedIndices[key]
              const assigned = getAssignedValue(key)
              const available = getAvailableOptions(key)

              return (
                <div
                  key={key}
                  className="flex items-center gap-3 rounded-lg border border-border/50 p-3"
                >
                  {/* Label */}
                  <div className="w-24 shrink-0 break-words">
                    <Label className="text-sm font-medium">
                      {tx(ABILITY_LABELS[key])}
                    </Label>
                    <span className="ml-1 text-xs uppercase tracking-wider text-muted-foreground">
                      {ABILITY_EN_LABELS[key]}
                    </span>
                  </div>

                  {/* Assign select (native, keyed by index) */}
                  <div className="flex items-center gap-2">
                    <select
                      value={assignedIdx !== null ? String(assignedIdx) : ''}
                      onChange={(e) => {
                        const v = e.target.value
                        handleAssignByIndex(key, v === '' ? null : Number(v))
                      }}
                      className="h-9 w-24 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="" disabled>{tx("选择")}</option>
                      {available.map((opt) => (
                        <option key={opt.index} value={String(opt.index)}>
                          {opt.value} ({abilityModifier(opt.value) >= 0 ? '+' : ''}{abilityModifier(opt.value)})
                        </option>
                      ))}
                    </select>

                    {/* Show assigned score + modifier + clear */}
                    {assigned !== null && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-base font-semibold tabular-nums">
                          {assigned}
                        </span>
                        <ModifierDisplay score={assigned} />
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="h-5 w-5 text-muted-foreground hover:text-destructive"
                          onClick={() => handleAssignByIndex(key, null)}
                        >
                          ×
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Completion badge */}
          {allAssigned && (
            <Badge variant="default" className="w-fit">{tx("全部分配完成")}</Badge>
          )}
        </>
      )}

      {/* Empty state */}
      {rolledSets.length === 0 && (
        <div className="flex items-center justify-center rounded-lg border border-dashed border-border/60 py-12 text-sm text-muted-foreground">{tx("点击\"掷骰\"按钮生成 5 组属性值")}</div>
      )}
    </div>
  )
}

// ============================================================
// Manual Entry Tab
// ============================================================

function ManualTab({
  scores,
  setScore,
}: {
  scores: AbilityScores
  setScore: (key: AbilityKey, value: number) => void
}) {
  const { tx } = useEarlyStepLocale();
  return (
    <div className="space-y-4 pt-4">
      <p className="text-xs text-muted-foreground">{tx("自由输入属性值，范围 1–30。适用于 DM 自定义或特殊规则的角色。")}</p>

      <div className="grid gap-2">
        {ABILITY_KEYS.map((key) => (
          <div
            key={key}
            className="flex items-center gap-3 rounded-lg border border-border/50 p-3"
          >
            {/* Label */}
            <div className="w-24 shrink-0 break-words">
              <Label htmlFor={`manual-${key}`} className="text-sm font-medium">
                {tx(ABILITY_LABELS[key])}
              </Label>
              <span className="ml-1 text-xs uppercase tracking-wider text-muted-foreground">
                {ABILITY_EN_LABELS[key]}
              </span>
            </div>

            {/* Number input */}
            <Input
              id={`manual-${key}`}
              type="number"
              min={1}
              max={30}
              value={scores[key]}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10)
                if (!isNaN(val) && val >= 1 && val <= 30) {
                  setScore(key, val)
                }
              }}
              className="w-20 text-center tabular-nums"
            />

            {/* Modifier */}
            <ModifierDisplay score={scores[key]} />
          </div>
        ))}
      </div>
    </div>
  )
}

// ============================================================
// Racial Bonus Section — default + Tasha's custom rules
// ============================================================

function bonusesToRecord(bonuses: AbilityBonus[]): Record<string, number> {
  const r: Record<string, number> = {}
  for (const { ability, bonus } of bonuses) {
    r[ability] = (r[ability] ?? 0) + bonus
  }
  return r
}

function RacialBonusSection({ baseScores }: { baseScores: AbilityScores }) {
  const { tx, isZh, ruleName } = useEarlyStepLocale();
  const raceId = useWizardStore((s) => s.raceId)
  const subraceId = useWizardStore((s) => s.subraceId)
  const racialBonusMode = useWizardStore((s) => s.racialBonusMode)
  const setRacialBonusMode = useWizardStore((s) => s.setRacialBonusMode)
  const customRacialBonuses = useWizardStore((s) => s.customRacialBonuses)
  const setCustomRacialBonuses = useWizardStore((s) => s.setCustomRacialBonuses)
  const featureChoices = useWizardStore((s) => s.featureChoices)
  const setStepValidation = useWizardStore((s) => s.setStepValidation)
  const tashaRulesEnabled = useWizardStore(
    (s) => s.enabledExpansionSources.includes('tcoe2020'),
  )

  const [raceResult, setRaceResult] = useState<{
    raceId: string
    data: RaceSummary
  } | null>(null)
  const [raceLoadError, setRaceLoadError] = useState<string | null>(null)
  const [raceLoadAttempt, setRaceLoadAttempt] = useState(0)
  const initializedCustomRaceKey = useRef('')

  useEffect(() => {
    if (!raceId) return
    let cancelled = false
    api.getRace(raceId).then((data) => {
      if (!cancelled) {
        setRaceResult({ raceId, data })
        setRaceLoadError(null)
      }
    }).catch(() => {
      if (!cancelled) setRaceLoadError(raceId)
    })
    return () => { cancelled = true }
  }, [raceId, raceLoadAttempt])

  const raceData = raceResult?.raceId === raceId ? raceResult.data : null
  const loadFailed = raceLoadError === raceId
  const loading = Boolean(raceId) && raceData === null && !loadFailed

  // Compute default racial bonuses (race + subrace combined)
  const defaultBonuses = useMemo(() => {
    if (!raceData) return [] as AbilityBonus[]
    return getDefaultRacialBonuses(raceData, subraceId, featureChoices)
  }, [featureChoices, raceData, subraceId])
  const tashaAmounts = useMemo(() => {
    if (!raceData) return [] as number[]
    return getRacialBonusAmounts(raceData, subraceId, featureChoices)
  }, [featureChoices, raceData, subraceId])

  const raceName = ruleName(raceData)
  const requiresSourceAllocation = raceData?.is_customizable === 1
  const customRaceKey = requiresSourceAllocation
    ? `${raceData.id}:${subraceId ?? ''}`
    : ''

  useEffect(() => {
    if (!requiresSourceAllocation || customRaceKey === initializedCustomRaceKey.current) {
      return
    }
    setRacialBonusMode('tasha')
    setCustomRacialBonuses(defaultBonuses)
    initializedCustomRaceKey.current = customRaceKey
  }, [
    customRaceKey,
    defaultBonuses,
    requiresSourceAllocation,
    setCustomRacialBonuses,
    setRacialBonusMode,
  ])

  // Active bonuses based on mode
  const activeBonuses = useMemo(() => {
    if (racialBonusMode === 'default') return defaultBonuses
    return customRacialBonuses
  }, [racialBonusMode, defaultBonuses, customRacialBonuses])

  const bonusMap = useMemo(() => bonusesToRecord(activeBonuses), [activeBonuses])

  // Final scores
  const finalScores = useMemo(
    () => applyRacialBonuses(baseScores, activeBonuses),
    [baseScores, activeBonuses],
  )

  const tashaAssignments = useMemo(() => {
    const remaining = customRacialBonuses.map((entry) => ({ ...entry }))
    return tashaAmounts.map((amount) => {
      const index = remaining.findIndex((entry) => entry.bonus === amount)
      if (index < 0) return '' as AbilityKey | ''
      return remaining.splice(index, 1)[0].ability
    })
  }, [customRacialBonuses, tashaAmounts])
  const tashaValidation = useMemo(
    () => validateCustomRacialBonuses(
      tashaAmounts,
      customRacialBonuses,
      baseScores,
    ),
    [baseScores, customRacialBonuses, tashaAmounts],
  )

  useEffect(() => {
    if (loadFailed) {
      setStepValidation(4, { valid: false, message: '种族数据加载失败，请重新加载' })
      return
    }
    if (loading) {
      setStepValidation(4, { valid: false, message: '正在加载种族属性加值…' })
      return
    }
    setStepValidation(
      4,
      racialBonusMode === 'default' ? { valid: true } : tashaValidation,
    )
  }, [loadFailed, loading, racialBonusMode, setStepValidation, tashaValidation])

  const setTashaAssignment = (slotIndex: number, ability: AbilityKey | '') => {
    const next = tashaAmounts.flatMap((bonus, index) => {
      const target = index === slotIndex ? ability : tashaAssignments[index]
      return target ? [{ ability: target, bonus }] : []
    })
    setCustomRacialBonuses(next)
  }

  if (loadFailed) {
    return (
      <Card>
        <CardContent className="space-y-3 py-6 text-center text-sm text-destructive">
          <p>{tx('种族数据加载失败，请重新加载')}</p>
          <Button variant="outline" onClick={() => {
            setRaceLoadError(null)
            setRaceLoadAttempt((attempt) => attempt + 1)
          }}>{tx('重新加载')}</Button>
        </CardContent>
      </Card>
    )
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="py-6 text-center text-sm text-muted-foreground">{tx("加载种族数据...")}</CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{tx("种族属性加值")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Mode selector */}
        <div className="space-y-2">
          <Label className="text-sm font-medium">{tx("加值方式")}</Label>
          <div className="flex flex-wrap gap-2">
            {!requiresSourceAllocation && (
              <Badge
                variant={racialBonusMode === 'default' ? 'default' : 'outline'}
                className="cursor-pointer"
                onClick={() => setRacialBonusMode('default')}
              >
                {raceName}{tx("默认加值")}</Badge>
            )}
            {(tashaRulesEnabled || requiresSourceAllocation) && (
              <Badge
                variant={racialBonusMode === 'tasha' ? 'default' : 'outline'}
                className="cursor-pointer"
                onClick={() => {
                  setRacialBonusMode('tasha')
                  setCustomRacialBonuses(defaultBonuses)
                }}
              >
                {requiresSourceAllocation ? tx('来源规则自定义分配') : tx('自定义分配（塔莎规则）')}
              </Badge>
            )}
          </div>
        </div>

        {/* Default mode: show race bonuses */}
        {racialBonusMode === 'default' && (
          <div className="rounded-lg border border-border/50 p-3">
            <p className="mb-2 text-sm font-medium">{raceName} · {tx('种族加值')}</p>
            {defaultBonuses.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {defaultBonuses.map((b) => (
                  <Badge key={b.ability} variant="secondary">
                    {tx(ABILITY_LABELS[b.ability])} +{b.bonus}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{tx("该种族无属性加值")}</p>
            )}
          </div>
        )}

        {/* Tasha mode: custom allocation */}
        {racialBonusMode === 'tasha' && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              {requiresSourceAllocation
                ? isZh ? `${raceName}使用来源规则规定的自定义属性加值包；每笔加值必须分配到不同属性。` : `Assign each ${raceName} bonus from its source rules to a different ability.`
                : isZh ? `保留${raceName}原有的每一笔加值，并把它们改分配到不同属性；加值后属性不能超过 20。` : `Keep every original ${raceName} bonus and reassign each to a different ability. Scores cannot exceed 20 after bonuses.`}
            </p>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">{tx("原始加值包:")}</span>
              <Badge variant="secondary" className="tabular-nums">
                {tashaAmounts.map((amount) => `+${amount}`).join(' / ') || tx('无')}
              </Badge>
              {tashaValidation.valid && (
                <Badge variant="default">{tx("分配完成")}</Badge>
              )}
            </div>
            <div className="grid gap-2">
              {tashaAmounts.map((amount, index) => {
                const current = tashaAssignments[index]
                const selectedElsewhere = new Set(
                  tashaAssignments.filter((_, otherIndex) => otherIndex !== index),
                )
                return (
                  <div key={`${amount}:${index}`} className="flex items-center gap-3 rounded-lg border border-border/50 p-2.5">
                    <Badge variant="secondary" className="w-12 justify-center tabular-nums">
                      +{amount}
                    </Badge>
                    <select
                      aria-label={isZh ? `种族加值 +${amount} 的目标属性` : `Target ability for racial bonus +${amount}`}
                      value={current}
                      onChange={(event) => setTashaAssignment(
                        index,
                        event.target.value as AbilityKey | '',
                      )}
                      className="h-9 flex-1 rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="">{tx("请选择属性")}</option>
                      {ABILITY_KEYS.map((ability) => (
                        <option
                          key={ability}
                          value={ability}
                          disabled={
                            selectedElsewhere.has(ability)
                            || baseScores[ability] + amount > 20
                          }
                        >
                          {tx(ABILITY_LABELS[ability])}（{ABILITY_EN_LABELS[ability]}）
                        </option>
                      ))}
                    </select>
                  </div>
                )
              })}
            </div>
            {!tashaValidation.valid && (
              <div className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {tx(tashaValidation.message)}
              </div>
            )}
          </div>
        )}

        <Separator />

        {/* Summary: base → bonus → final */}
        <div>
          <Label className="mb-2 text-sm font-medium">{tx("属性总览")}</Label>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-1.5 pr-2 text-left font-medium">{tx("属性")}</th>
                  <th className="px-2 text-center font-medium">{tx("基础值")}</th>
                  <th className="px-2 text-center font-medium">{tx("种族加值")}</th>
                  <th className="pl-2 text-center font-medium">{tx("最终值")}</th>
                  <th className="pl-2 text-center font-medium">{tx("修正")}</th>
                </tr>
              </thead>
              <tbody>
                {ABILITY_KEYS.map((key) => {
                  const base = baseScores[key]
                  const bonus = bonusMap[key] ?? 0
                  const final = Math.min(finalScores[key], 20)
                  const mod = abilityModifier(final)
                  return (
                    <tr key={key} className="border-b border-border/50">
                      <td className="py-1.5 pr-2 font-medium">
                        {tx(ABILITY_LABELS[key])}
                        <span className="ml-1 text-xs uppercase text-muted-foreground">
                          {ABILITY_EN_LABELS[key]}
                        </span>
                      </td>
                      <td className="px-2 text-center tabular-nums">{base}</td>
                      <td className={cn(
                        'px-2 text-center tabular-nums',
                        bonus > 0 && 'font-medium text-green-600 dark:text-green-400',
                      )}>
                        {bonus > 0 ? `+${bonus}` : bonus < 0 ? `${bonus}` : '—'}
                      </td>
                      <td className={cn(
                        'pl-2 text-center text-base font-semibold tabular-nums',
                        finalScores[key] > 20 && 'text-amber-600 dark:text-amber-400',
                      )}>
                        {final}
                      </td>
                      <td className={cn(
                        'pl-2 text-center tabular-nums',
                        mod > 0 && 'text-green-600 dark:text-green-400',
                        mod < 0 && 'text-red-600 dark:text-red-400',
                      )}>
                        {mod >= 0 ? `+${mod}` : `${mod}`}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
