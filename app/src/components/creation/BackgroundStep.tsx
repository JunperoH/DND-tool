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
import { api, type BackgroundSummary } from '@/lib/api'
import { useWizardStore } from '@/stores/character-creation'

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
  // ---- store selectors ----
  const backgroundId = useWizardStore((s) => s.backgroundId)
  const setBackground = useWizardStore((s) => s.setBackground)

  // ---- local state ----
  const [backgrounds, setBackgrounds] = useState<BackgroundSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // ---- data fetching ----
  useEffect(() => {
    let cancelled = false

    api
      .getBackgrounds()
      .then((data) => {
        if (!cancelled) setBackgrounds(data)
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
  }, [])

  // ---- derived data ----
  const selectedBg = useMemo(
    () => backgrounds.find((b) => b.id === backgroundId) ?? null,
    [backgrounds, backgroundId],
  )

  // ---- loading / error states ----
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

  // ---- render ----
  return (
    <div className="space-y-6">
      {/* ===== Header ===== */}
      <div>
        <h3 className="text-lg font-semibold">选择背景</h3>
        <p className="text-sm text-muted-foreground">
          背景决定了你的角色在冒险之前的经历和身份
        </p>
      </div>

      {/* ===== Background cards grid ===== */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {backgrounds.map((bg) => {
          const isSelected = bg.id === backgroundId
          const skills: string[] = tryParse(bg.skill_prof_json, [])

          return (
            <Card
              key={bg.id}
              className={`cursor-pointer transition-colors ${
                isSelected
                  ? 'ring-2 ring-primary'
                  : 'hover:ring-1 hover:ring-ring/50'
              }`}
              onClick={() => setBackground(bg.id)}
            >
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2">
                  <span>
                    {bg.name_zh ?? bg.name_en}
                    {bg.name_zh && (
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        {bg.name_en}
                      </span>
                    )}
                  </span>
                  {isSelected && <Badge variant="default">已选择</Badge>}
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-3">
                {/* Skill proficiencies */}
                {skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((skill) => (
                      <Badge key={skill} variant="secondary">
                        {SKILL_NAME_MAP[skill] || skill}
                      </Badge>
                    ))}
                  </div>
                )}

                {/* Tool proficiencies */}
                {bg.tool_prof_desc_zh && (
                  <div className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground/80">
                      工具熟练:
                    </span>{' '}
                    {bg.tool_prof_desc_zh}
                  </div>
                )}

                <Separator />

                {/* Feature */}
                {bg.feature_name_zh && (
                  <div className="space-y-1">
                    <p className="text-sm font-medium">
                      {bg.feature_name_zh}
                    </p>
                    {bg.feature_desc_zh && (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {bg.feature_desc_zh}
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* ===== Selected background detail ===== */}
      {selectedBg && (
        <>
          <Separator />
          <div className="rounded-lg border border-border bg-card p-4 space-y-2">
            <h4 className="font-medium">
              已选背景:{' '}
              {selectedBg.name_zh ?? selectedBg.name_en}
            </h4>
            {selectedBg.feature_name_zh &&
              selectedBg.feature_desc_zh && (
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground/80">
                    {selectedBg.feature_name_zh}
                  </span>{' '}
                  — {selectedBg.feature_desc_zh}
                </p>
              )}
          </div>
        </>
      )}
    </div>
  )
}
