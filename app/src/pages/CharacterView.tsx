import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'

// ---- Types ----

interface ClassEntry {
  class_id: string
  subclass_id: string | null
  level: number
}

interface SpellEntry {
  spell_id: string
  is_prepared: number
  name_zh?: string
  name_en?: string
  level?: number
  school_id?: string
}

interface InventoryEntry {
  equipment_id: string
  quantity: number
  is_equipped: number
  name_zh?: string
  name_en?: string
  category?: string
  armor_class?: number | null
  dex_bonus_max?: number | null
}

interface FeatureEntry {
  feature_id: string | null
  name: string
}

interface CharacterData {
  id: number
  name: string
  player_name: string | null
  race_id: string | null
  class_id: string | null
  level: number
  background_id: string | null
  ability_scores_json: string
  skill_prof_json: string | null
  tool_prof_json: string | null
  language_json: string | null
  max_hp: number | null
  current_hp: number | null
  proficiency_bonus: number | null
  gold: number
  silver: number
  copper: number
  notes: string | null
  classes: ClassEntry[]
  features: FeatureEntry[]
  spells: SpellEntry[]
  inventory: InventoryEntry[]
  levelChoices: unknown[]
}

// ---- Constants ----

const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const
const ABILITY_ZH: Record<string, string> = {
  str: '力量', dex: '敏捷', con: '体质', int: '智力', wis: '感知', cha: '魅力',
}
const CLASS_ZH: Record<string, string> = {
  barbarian: '野蛮人', bard: '吟游诗人', cleric: '牧师',
  druid: '德鲁伊', fighter: '战士', monk: '武僧',
  paladin: '圣武士', ranger: '游侠', rogue: '游荡者',
  sorcerer: '术士', warlock: '邪术师', wizard: '法师',
}

function formatId(id: string): string {
  return id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

function modifier(score: number): string {
  const mod = Math.floor((score - 10) / 2)
  return mod >= 0 ? `+${mod}` : `${mod}`
}

// ---- Component ----

export default function CharacterView() {
  const { id } = useParams<{ id: string }>()
  const [character, setCharacter] = useState<CharacterData | null>(null)
  const [loading, setLoading] = useState(true)
  const [raceSpeedResult, setRaceSpeedResult] = useState<{
    raceId: string
    speed: number | null
  } | null>(null)

  useEffect(() => {
    if (!id) return
    fetch(`/api/characters/${id}`)
      .then((res) => res.json())
      .then((data) => { setCharacter(data); setLoading(false) })
      .catch((err) => { console.error('Failed to load character:', err); setLoading(false) })
  }, [id])

  useEffect(() => {
    if (!character?.race_id) return
    const raceId = character.race_id
    let cancelled = false
    fetch(`/api/races/${raceId}`)
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (cancelled) return
        setRaceSpeedResult({
          raceId,
          speed: typeof data?.speed === 'number' ? data.speed : null,
        })
      })
      .catch(() => {
        if (!cancelled) setRaceSpeedResult({ raceId, speed: null })
      })
    return () => { cancelled = true }
  }, [character?.race_id])

  const currentRaceId = character?.race_id ?? null
  const raceSpeed = raceSpeedResult?.raceId === currentRaceId
    ? raceSpeedResult.speed
    : null

  if (loading) {
    return <div className="text-center py-8 text-muted-foreground">加载中...</div>
  }

  if (!character) {
    return (
      <div className="text-center py-8">
        <p className="text-muted-foreground mb-4">角色不存在</p>
        <Link to="/characters" className="text-primary hover:underline">返回列表</Link>
      </div>
    )
  }

  // Parse ability scores
  let abilities: Record<string, number> = {}
  try { abilities = JSON.parse(character.ability_scores_json) } catch { /* fallback */ }

  // Parse skills
  let skills: string[] = []
  try { skills = JSON.parse(character.skill_prof_json || '[]') } catch { /* fallback */ }
  let tools: string[] = []
  try { tools = JSON.parse(character.tool_prof_json || '[]') } catch { /* fallback */ }
  let languages: string[] = []
  try { languages = JSON.parse(character.language_json || '[]') } catch { /* fallback */ }

  // Compute AC: equipped armor + capped dex mod, or unarmored default (10 + dex)
  const dexMod = Math.floor(((abilities.dex ?? 10) - 10) / 2)
  const equippedArmor = (character.inventory || []).find(
    (inv) => inv.is_equipped === 1 && inv.armor_class != null
  )
  const computedAc: number | null = equippedArmor?.armor_class != null
    ? equippedArmor.armor_class + Math.min(dexMod, equippedArmor.dex_bonus_max ?? 99)
    : 10 + dexMod  // unarmored baseline (PHB default)

  // Group spells by level
  const spellsByLevel = new Map<number, SpellEntry[]>()
  for (const sp of character.spells || []) {
    const lvl = sp.level ?? 0
    const arr = spellsByLevel.get(lvl) || []
    arr.push(sp)
    spellsByLevel.set(lvl, arr)
  }

  const classes = character.classes || []
  const classLabel = classes.length > 0
    ? classes.map((c) => `${CLASS_ZH[c.class_id] || formatId(c.class_id)} Lv.${c.level}`).join(' / ')
    : character.class_id
      ? `${CLASS_ZH[character.class_id] || formatId(character.class_id)} Lv.${character.level}`
      : '—'

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">{character.name}</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {character.race_id ? formatId(character.race_id) : '—'} · {classLabel}
            {character.player_name && ` · 玩家: ${character.player_name}`}
          </p>
        </div>
        <Link
          to="/characters"
          className="rounded border border-border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          返回
        </Link>
      </div>

      {/* Ability Scores */}
      <Section title="属性值">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {ABILITY_KEYS.map((key) => {
            const score = abilities[key] ?? 10
            return (
              <div key={key} className="rounded-lg border border-border bg-muted/30 p-3 text-center">
                <div className="text-xs text-muted-foreground uppercase">{ABILITY_ZH[key]}</div>
                <div className="text-2xl font-bold">{score}</div>
                <div className="text-sm text-primary">{modifier(score)}</div>
              </div>
            )
          })}
        </div>
      </Section>

      {/* Combat Stats */}
      <Section title="战斗数据">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
          <div>
            <div className="text-xs text-muted-foreground">生命值</div>
            <div className="text-xl font-bold">
              {character.max_hp != null
                ? `${character.current_hp ?? 0} / ${character.max_hp}`
                : '未计算'}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">熟练加值</div>
            <div className="text-xl font-bold">
              {character.proficiency_bonus != null && character.proficiency_bonus > 0
                ? `+${character.proficiency_bonus}`
                : '未计算'}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">护甲等级</div>
            <div className="text-xl font-bold">
              {computedAc != null ? computedAc : '未计算'}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">速度</div>
            <div className="text-xl font-bold">
              {raceSpeed != null ? `${raceSpeed} ft` : '未计算'}
            </div>
          </div>
        </div>
      </Section>

      {/* Skills */}
      {skills.length > 0 && (
        <Section title="技能熟练">
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s) => (
              <span key={s} className="rounded border border-border px-2 py-0.5 text-xs">
                {formatId(s)}
              </span>
            ))}
          </div>
        </Section>
      )}

      {(languages.length > 0 || tools.length > 0) && (
        <Section title="语言与工具">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs text-muted-foreground">语言</p>
              <div className="flex flex-wrap gap-1.5">
                {languages.map((language) => (
                  <span key={language} className="rounded border border-border px-2 py-0.5 text-xs">
                    {formatId(language)}
                  </span>
                ))}
                {languages.length === 0 && (
                  <span className="text-xs text-muted-foreground">无</span>
                )}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs text-muted-foreground">工具熟练</p>
              <div className="flex flex-wrap gap-1.5">
                {tools.map((tool) => (
                  <span key={tool} className="rounded border border-border px-2 py-0.5 text-xs">
                    {formatId(tool)}
                  </span>
                ))}
                {tools.length === 0 && (
                  <span className="text-xs text-muted-foreground">无</span>
                )}
              </div>
            </div>
          </div>
        </Section>
      )}

      {/* Features */}
      <Section title="特性">
        {character.features && character.features.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {character.features.map((f, i) => (
              <span key={i} className="rounded border border-border bg-muted/30 px-2 py-1 text-xs">
                {f.name || (f.feature_id ? formatId(f.feature_id) : '未知')}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">暂无特性</p>
        )}
      </Section>

      {/* Spells */}
      {character.spells && character.spells.length > 0 && (
        <Section title={`法术 (${character.spells.length})`}>
          <div className="space-y-3">
            {Array.from(spellsByLevel.entries())
              .sort(([a], [b]) => a - b)
              .map(([level, levelSpells]) => (
                <div key={level}>
                  <p className="text-xs font-medium text-muted-foreground mb-1">
                    {level === 0 ? '戏法' : `${level}环`}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {levelSpells.map((sp, i) => (
                      <span
                        key={i}
                        className="rounded border border-border px-2 py-0.5 text-xs"
                        title={sp.name_en}
                      >
                        {sp.name_zh || sp.name_en || formatId(sp.spell_id)}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </Section>
      )}

      {/* Inventory */}
      <Section title={`装备 (${(character.inventory || []).length})`}>
        {character.inventory && character.inventory.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {character.inventory.map((item, i) => (
              <span key={i} className="rounded border border-border px-2 py-0.5 text-xs">
                {item.name_zh || item.name_en || formatId(item.equipment_id || '')}
                {item.quantity > 1 && ` x${item.quantity}`}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">无装备</p>
        )}
      </Section>

      {/* Currency */}
      <Section title="货币">
        <div className="flex gap-6 text-sm">
          <span><span className="text-muted-foreground">金:</span> <span className="font-medium">{character.gold} gp</span></span>
          <span><span className="text-muted-foreground">银:</span> <span className="font-medium">{character.silver} sp</span></span>
          <span><span className="text-muted-foreground">铜:</span> <span className="font-medium">{character.copper} cp</span></span>
        </div>
      </Section>

      {/* Notes */}
      {character.notes && (
        <Section title="备注">
          <p className="text-sm text-muted-foreground whitespace-pre-wrap">{character.notes}</p>
        </Section>
      )}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border p-4 space-y-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  )
}
