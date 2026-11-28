import { useEarlyStepLocale } from './early-step-locale';
// ============================================================
// ClassStep — Class selection with multi-class support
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
import { ruleSourceLabel } from '@/lib/source-labels'
import { api, type ClassSummary } from '@/lib/api'
import { getCantripCount, getSingleClassSlots } from '@/engine/spell-slots'
import type { ClassData } from '@/engine/types'
import { useWizardStore } from '@/stores/character-creation'
import { hitPointValidation } from '@/lib/wizard-hit-points'
import HitPointEditor from './HitPointEditor'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Map spellcasting_type field to a Chinese label. */
function spellcastingLabel(type: string | null): string {
  switch (type) {
    case 'full':
      return '完整施法者'
    case 'half':
      return '半施法者'
    case 'artificer':
      return '奇械师施法（向上取半）'
    case 'tertiary':
      return '三分之一施法者'
    case 'pact':
      return '契约魔法'
    default:
      return '无'
  }
}

/** Safe JSON.parse that returns a fallback on failure. */
function tryParse<T>(json: string | null, fallback: T): T {
  if (!json) return fallback
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

/** Translate ability-score keys (str/dex/etc.) to Chinese. */
const ABILITY_ZH: Record<string, string> = {
  str: '力量',
  dex: '敏捷',
  con: '体质',
  int: '智力',
  wis: '感知',
  cha: '魅力',
}

/** Skill ID → Chinese name mapping. */
const SKILL_ZH: Record<string, string> = {
  'acrobatics': '杂技',
  'animal-handling': '驯兽',
  'arcana': '奥秘',
  'athletics': '运动',
  'deception': '欺瞒',
  'history': '历史',
  'insight': '洞悉',
  'intimidation': '威吓',
  'investigation': '调查',
  'medicine': '医疗',
  'nature': '自然',
  'perception': '察觉',
  'performance': '表演',
  'persuasion': '游说',
  'religion': '宗教',
  'sleight-of-hand': '巧手',
  'stealth': '隐匿',
  'survival': '求生',
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function ClassStep() {
  const { tx, isZh, ruleName } = useEarlyStepLocale();
  // ---- store selectors ----
  const classes = useWizardStore((s) => s.classes)
  const addClass = useWizardStore((s) => s.addClass)
  const removeClass = useWizardStore((s) => s.removeClass)
  const setClassLevel = useWizardStore((s) => s.setClassLevel)
  const getTotalLevel = useWizardStore((s) => s.getTotalLevel)
  const setStepValidation = useWizardStore((s) => s.setStepValidation)

  // ---- local state ----
  const [classList, setClassList] = useState<ClassSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)

  // ---- data fetching ----
  useEffect(() => {
    let cancelled = false

    api
      .getClasses()
      .then((data) => {
        if (!cancelled) setClassList(data)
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
  }, [loadAttempt])

  // ---- derived data ----
  const addedIds = useMemo(
    () => new Set(classes.map((c) => c.classId)),
    [classes],
  )
  const totalLevel = classes.reduce((sum, item) => sum + item.level, 0)
  const classesValid = classes.length > 0
    && classes.every((item) => item.level >= 1 && item.level <= 20)
    && totalLevel <= 20

  const stepValidation = useMemo(() => {
    if (loading) return { valid: false, message: '正在加载职业数据…' }
    if (error) return { valid: false, message: '职业数据加载失败，请重新加载' }
    if (classes.length === 0) return { valid: false, message: '请至少选择一个职业' }
    if (!classesValid) return { valid: false, message: '角色总等级必须在 1–20 级之间' }
    const message = hitPointValidation(classes, new Map(classList.map((cls) => [cls.id, cls.hit_die])), isZh)
    if (message) return { valid: false, message }
    return { valid: true }
  }, [classes, classesValid, classList, error, loading, isZh])

  useEffect(() => {
    setStepValidation(2, stepValidation)
  }, [setStepValidation, stepValidation])

  // ---- handlers ----
  const handleToggleClass = (classId: string) => {
    const idx = classes.findIndex((c) => c.classId === classId)
    if (idx >= 0) {
      removeClass(idx)
    } else if (totalLevel < 20) {
      addClass(classId)
    }
  }

  // ---- loading / error states ----
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">{tx("加载中...")}</div>
    )
  }

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
        <p className="text-destructive">{tx("职业数据加载失败：")}{tx('无法连接规则数据库，请确认本地规则服务正在运行后重试。')}</p>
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
      {/* ===== Header: total level ===== */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">{tx("选择职业")}</h3>
          <p className="text-sm text-muted-foreground">{tx("支持多职业，可添加多个职业进行兼职")}</p>
        </div>
        {classes.length > 0 && (
          <Badge variant="secondary" className="text-base px-3 py-1">{tx('总等级:')} {getTotalLevel()}
          </Badge>
        )}
      </div>

      {classList.length === 0 && <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{isZh ? '当前规则来源没有可选职业，请返回规则设定检查来源。' : 'No classes are available from these sources. Check the rule sources in the first step.'}</p>}

      {/* ===== Class cards grid (click to toggle) ===== */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {classList.map((cls) => {
          const isAdded = addedIds.has(cls.id)
          const addedIndex = classes.findIndex((c) => c.classId === cls.id)
          const savingThrows: string[] = tryParse(cls.saving_throws_json, [])
          const skillOptions: string[] = tryParse(cls.skill_options_json, [])

          return (
            <Card
              key={cls.id}
              role="button"
              tabIndex={0}
              aria-pressed={isAdded}
              className={`cursor-pointer transition-colors ${
                isAdded
                  ? 'ring-2 ring-primary'
                  : 'hover:ring-1 hover:ring-ring/50'
              }`}
              onClick={() => handleToggleClass(cls.id)}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  handleToggleClass(cls.id)
                }
              }}
            >
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2">
                  <span>
                    {ruleName(cls)}
                    {isZh && cls.name_zh && (
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        {cls.name_en}
                      </span>
                    )}
                  </span>
                  {isAdded && <Badge variant="default">{tx("已选")}</Badge>}
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-2.5">
                {/* Hit die + spellcasting */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline">d{cls.hit_die}</Badge>
                  {cls.source && cls.source !== 'phb2014' && (
                    <Badge variant="outline">{tx(ruleSourceLabel(cls.source))}</Badge>
                  )}
                  <Badge
                    variant={
                      cls.spellcasting_type && cls.spellcasting_type !== 'none'
                        ? 'secondary'
                        : 'outline'
                    }
                  >
                    {tx(spellcastingLabel(cls.spellcasting_type))}
                  </Badge>
                </div>

                {/* Spellcasting preview for added caster classes */}
                {isAdded && addedIndex >= 0 && cls.spellcasting_type && cls.spellcasting_type !== 'none' && (() => {
                  const level = classes[addedIndex].level
                  const cantrips = getCantripCount(cls.id, level)
                  const classData = { spellcasting_type: cls.spellcasting_type } as ClassData
                  const slots = getSingleClassSlots(classData, level)
                  const maxSlotLevel = slots.reduce(
                    (max, count, i) => (count > 0 ? i + 1 : max),
                    0,
                  )

                  const parts: string[] = []
                  if (cantrips > 0) parts.push(isZh ? `戏法: ${cantrips}` : `Cantrips: ${cantrips}`)
                  if (maxSlotLevel > 0) parts.push(isZh ? `最高环位: ${maxSlotLevel}环` : `Highest slot level: ${maxSlotLevel}`)
                  else if (cantrips > 0) parts.push(tx('无法术位'))
                  else parts.push(tx('无法术位'))

                  return (
                    <div className="text-xs text-muted-foreground">
                      {parts.join(' | ')}
                    </div>
                  )
                })()}

                {/* Saving throws */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">{tx("豁免:")}</span>
                  {savingThrows.map((s) => (
                    <Badge key={s} variant="outline">
                      {tx(ABILITY_ZH[s] ?? s)}
                    </Badge>
                  ))}
                </div>

                {/* Skill choices */}
                <div className="text-xs text-muted-foreground">{tx("可选技能 (")}{cls.skill_count}):{' '}
                  <span className="text-foreground/80">
                    {skillOptions.length > 0
                      ? skillOptions.map(s => tx(SKILL_ZH[s] ?? s)).join(', ')
                      : '—'}
                  </span>
                </div>

                {/* Inline level selector for added classes */}
                {isAdded && addedIndex >= 0 && (
                  <div className="flex items-center gap-1.5 border-t border-border/50 pt-2">
                    <span className="text-xs text-muted-foreground whitespace-nowrap">{tx("等级:")}</span>
                    <select
                      value={classes[addedIndex].level}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        e.stopPropagation()
                        setClassLevel(addedIndex, Number(e.target.value))
                      }}
                      className="h-7 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {Array.from(
                        { length: 20 - (totalLevel - classes[addedIndex].level) },
                        (_, i) => i + 1,
                      ).map(
                        (lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* ===== Added classes summary ===== */}
      {classes.length > 0 && (
        <>
          <Separator />
          <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
            <span className="text-sm font-medium">{tx('已选职业:')} {classes.length}</span>
            <Badge variant="secondary" className="tabular-nums">{tx('总等级:')} {getTotalLevel()}
            </Badge>
          </div>
          <HitPointEditor classList={classList} />
        </>
      )}
    </div>
  )
}
