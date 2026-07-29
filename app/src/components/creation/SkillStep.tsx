// ============================================================
// Skill Proficiency Selection Step
// Manages skill proficiencies from class, background, and race
// ============================================================
import { useState, useEffect, useCallback, useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { useWizardStore } from '@/stores/character-creation'
import { api } from '@/lib/api'
import type { ClassSummary, BackgroundSummary, RaceSummary, SkillSummary } from '@/lib/api'
import { parseJson } from '@/engine/types'
import type { AbilityKey } from '@/engine/types'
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

/** Known trait-to-skill mappings for racial traits */
const TRAIT_SKILL_MAP: Record<string, string> = {
  'keen-senses': 'perception',
  'stonecunning': 'history',
}

// ---- Derived types ----

interface ClassSkillInfo {
  classId: string
  className: string
  options: string[]
  count: number
}

// ============================================================
// Main Component
// ============================================================

export default function SkillStep() {
  const {
    classes: wizardClasses,
    backgroundId,
    raceId,
    skillProficiencies,
    toggleSkill,
    setSkillProficiencies,
  } = useWizardStore()

  // Fetched data
  const [classDataMap, setClassDataMap] = useState<Record<string, ClassSummary>>({})
  const [backgroundData, setBackgroundData] = useState<BackgroundSummary | null>(null)
  const [raceData, setRaceData] = useState<RaceSummary | null>(null)
  const [skillsData, setSkillsData] = useState<SkillSummary[]>([])
  const [loading, setLoading] = useState(true)

  // ---- Data loading ----

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      try {
        const promises: Promise<void>[] = []

        // Fetch class data for each wizard class
        for (const wc of wizardClasses) {
          promises.push(
            api.getClass(wc.classId).then((data) => {
              if (!cancelled) {
                setClassDataMap((prev) => ({ ...prev, [wc.classId]: data }))
              }
            }),
          )
        }

        // Fetch background data
        if (backgroundId) {
          promises.push(
            api
              .getBackgrounds()
              .then((bgs) => {
                const bg = bgs.find((b) => b.id === backgroundId)
                if (bg && !cancelled) setBackgroundData(bg)
              }),
          )
        }

        // Fetch race data
        if (raceId) {
          promises.push(
            api.getRace(raceId).then((data) => {
              if (!cancelled) setRaceData(data)
            }),
          )
        }

        // Fetch skills data
        promises.push(
          api.getSkills().then((data) => {
            if (!cancelled) setSkillsData(data)
          }),
        )

        await Promise.all(promises)
      } catch (err) {
        console.error('Failed to load skill data:', err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [wizardClasses, backgroundId, raceId])

  // ---- Derived data ----

  /** Skill name lookup built from API data */
  const skillNameMap = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {}
    for (const s of skillsData) {
      map[s.id] = s.name_zh || s.name_en
    }
    return map
  }, [skillsData])

  /** Full skill list derived from API data (for reference display) */
  const allSkills = useMemo(() =>
    skillsData.map((s) => ({
      id: s.id,
      name: s.name_zh || s.name_en,
      ability: s.ability_id as AbilityKey,
    })),
    [skillsData],
  )

  /** Background auto-granted skills */
  const backgroundSkills = useMemo<string[]>(
    () => (backgroundData ? parseJson<string[]>(backgroundData.skill_prof_json, []) : []),
    [backgroundData],
  )

  /** Race auto-granted skills (from traits like keen-senses) */
  const racialSkills = useMemo<string[]>(() => {
    if (!raceData?.traits_json) return []
    const traits = parseJson<string[]>(raceData.traits_json, [])
    return traits
      .map((t) => TRAIT_SKILL_MAP[t])
      .filter((s): s is string => s !== undefined)
  }, [raceData])

  /** Union of all auto-granted skills */
  const autoGrantedSet = useMemo(
    () => new Set([...backgroundSkills, ...racialSkills]),
    [backgroundSkills, racialSkills],
  )

  /** Per-class skill info */
  const classSkillInfos = useMemo<ClassSkillInfo[]>(() => {
    return wizardClasses
      .map((wc) => {
        const cd = classDataMap[wc.classId]
        if (!cd) return null
        return {
          classId: wc.classId,
          className: cd.name_zh || cd.name_en,
          options: parseJson<string[]>(cd.skill_options_json, []),
          count: cd.skill_count,
        }
      })
      .filter((x): x is ClassSkillInfo => x !== null)
  }, [wizardClasses, classDataMap])

  /** Greedy allocation of user-selected skills to class budgets */
  const perClassCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    const remaining = [...skillProficiencies]

    // Process most-constrained classes first (fewest slots)
    const sorted = [...classSkillInfos].sort((a, b) => a.count - b.count)
    for (const info of sorted) {
      let assigned = 0
      const stillRemaining: string[] = []
      for (const skill of remaining) {
        if (assigned < info.count && info.options.includes(skill)) {
          assigned++
        } else {
          stillRemaining.push(skill)
        }
      }
      counts[info.classId] = assigned
      remaining.length = 0
      remaining.push(...stillRemaining)
    }
    return counts
  }, [skillProficiencies, classSkillInfos])

  /** Total max skill slots across all classes */
  const totalMaxSlots = useMemo(
    () => classSkillInfos.reduce((sum, info) => sum + info.count, 0),
    [classSkillInfos],
  )

  /** Whether any class exceeds its skill budget */
  const hasOverBudget = useMemo(
    () => classSkillInfos.some((info) => (perClassCounts[info.classId] ?? 0) > info.count),
    [classSkillInfos, perClassCounts],
  )

  // ---- Handlers ----

  /** Remove all user-selected skills and start over */
  const handleClearAll = useCallback(() => {
    setSkillProficiencies([...autoGrantedSet])
  }, [autoGrantedSet, setSkillProficiencies])

  // ---- Loading state ----

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>技能熟练</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
            加载中...
          </div>
        </CardContent>
      </Card>
    )
  }

  // ---- Render ----

  return (
    <Card>
      <CardHeader>
        <CardTitle>技能熟练</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* ===== Auto-granted: background skills ===== */}
        {backgroundSkills.length > 0 && (
          <section>
            <div className="mb-2 flex items-center gap-2">
              <Label className="text-sm font-medium">背景技能</Label>
              <Badge variant="secondary">自动获得</Badge>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {backgroundSkills.map((skillId) => (
                <Badge key={skillId} variant="outline" className="gap-1 py-0.5">
                  <CheckIcon />
                  {skillNameMap[skillId] || skillId}
                </Badge>
              ))}
            </div>
          </section>
        )}

        {/* ===== Auto-granted: racial skills ===== */}
        {racialSkills.length > 0 && (
          <section>
            <div className="mb-2 flex items-center gap-2">
              <Label className="text-sm font-medium">种族技能</Label>
              <Badge variant="secondary">自动获得</Badge>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {racialSkills.map((skillId) => (
                <Badge key={skillId} variant="outline" className="gap-1 py-0.5">
                  <CheckIcon />
                  {skillNameMap[skillId] || skillId}
                </Badge>
              ))}
            </div>
          </section>
        )}

        {(backgroundSkills.length > 0 || racialSkills.length > 0) && <Separator />}

        {/* ===== Class skill selection ===== */}
        {classSkillInfos.length > 0 ? (
          <>
            {/* Summary header */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Label className="text-sm font-medium">职业技能选择</Label>
                <Badge
                  variant={hasOverBudget ? 'destructive' : 'secondary'}
                  className="tabular-nums"
                >
                  已选 {skillProficiencies.length}/{totalMaxSlots}
                </Badge>
              </div>
              {skillProficiencies.length > 0 && (
                <Button variant="ghost" size="sm" onClick={handleClearAll}>
                  清空选择
                </Button>
              )}
            </div>

            {/* Per-class skill pools */}
            {classSkillInfos.map((info) => {
              const count = perClassCounts[info.classId] ?? 0
              const isOver = count > info.count

              return (
                <div
                  key={info.classId}
                  className="space-y-2 rounded-lg border border-border/50 p-3"
                >
                  {/* Class header */}
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">
                      {info.className}
                    </Label>
                    <span
                      className={cn(
                        'text-xs tabular-nums',
                        isOver
                          ? 'font-semibold text-destructive'
                          : count === info.count
                            ? 'text-green-600 dark:text-green-400'
                            : 'text-muted-foreground',
                      )}
                    >
                      {count}/{info.count}
                    </span>
                  </div>

                  {/* Skill toggle grid */}
                  <div className="flex flex-wrap gap-1.5">
                    {info.options.map((skillId) => {
                      const isAutoGranted = autoGrantedSet.has(skillId)
                      const isSelected = skillProficiencies.includes(skillId)
                      const canToggle = !isAutoGranted

                      return (
                        <SkillToggleChip
                          key={skillId}
                          skillName={skillNameMap[skillId] || skillId}
                          skillAbility={skillsData.find((s) => s.id === skillId)?.ability_id as AbilityKey | undefined}
                          selected={isSelected}
                          disabled={!canToggle}
                          autoGranted={isAutoGranted}
                          onToggle={() => canToggle && toggleSkill(skillId)}
                        />
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </>
        ) : (
          <div className="rounded-lg border border-dashed border-border/60 py-10 text-center text-sm text-muted-foreground">
            请先选择职业以解锁技能选择
          </div>
        )}

        <Separator />

        {/* ===== Full skill reference list ===== */}
        <section>
          <Label className="mb-2 text-xs font-medium text-muted-foreground">
            全部技能一览
          </Label>
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3">
            {allSkills.map((skill) => {
              const isAutoGranted = autoGrantedSet.has(skill.id)
              const isSelected = skillProficiencies.includes(skill.id)
              const isActive = isSelected || isAutoGranted

              return (
                <div
                  key={skill.id}
                  className={cn(
                    'flex items-center gap-2 rounded px-1.5 py-1 text-xs transition-colors',
                    isActive && 'bg-primary/5',
                  )}
                >
                  {/* Checkbox indicator */}
                  <div
                    className={cn(
                      'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border transition-colors',
                      isActive
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-input',
                    )}
                  >
                    {isActive && <CheckIcon size={10} />}
                  </div>

                  {/* Skill name */}
                  <span
                    className={cn(
                      'font-medium',
                      isActive ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {skill.name}
                  </span>

                  {/* Associated ability */}
                  <span className="text-[10px] text-muted-foreground/70">
                    {ABILITY_LABELS[skill.ability]}
                  </span>

                  {/* Auto-granted label */}
                  {isAutoGranted && (
                    <span className="text-[10px] text-primary/70">
                      自动
                    </span>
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

// ============================================================
// Sub-Components
// ============================================================

/** A toggleable skill chip used in class skill pools */
function SkillToggleChip({
  skillName,
  skillAbility,
  selected,
  disabled,
  autoGranted,
  onToggle,
}: {
  skillName: string
  skillAbility?: AbilityKey
  selected: boolean
  disabled: boolean
  autoGranted: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
        autoGranted &&
          'cursor-default border-primary/30 bg-primary/10 text-foreground',
        !autoGranted &&
          selected &&
          'border-primary bg-primary/10 text-foreground shadow-sm',
        !autoGranted &&
          !selected &&
          'border-border bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground',
        disabled && !autoGranted && 'cursor-not-allowed opacity-50',
      )}
    >
      {autoGranted ? (
        <CheckIcon size={12} />
      ) : selected ? (
        <CheckIcon size={12} />
      ) : (
        <span className="h-3 w-3 rounded-sm border border-current opacity-30" />
      )}
      {skillName}
      {skillAbility && (
        <span className="text-[10px] opacity-50">
          {ABILITY_LABELS[skillAbility]}
        </span>
      )}
    </button>
  )
}

/** Simple inline SVG checkmark icon */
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
