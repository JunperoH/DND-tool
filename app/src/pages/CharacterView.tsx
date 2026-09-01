import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  api,
  type CharacterComputedSnapshot,
  type CharacterRecord,
} from '@/lib/api'

const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const
const ABILITY_ZH: Record<string, string> = {
  str: '力量', dex: '敏捷', con: '体质', int: '智力', wis: '感知', cha: '魅力',
}
const CLASS_ZH: Record<string, string> = {
  barbarian: '野蛮人', bard: '吟游诗人', cleric: '牧师', druid: '德鲁伊',
  fighter: '战士', monk: '武僧', paladin: '圣武士', ranger: '游侠',
  rogue: '游荡者', sorcerer: '术士', warlock: '邪术师', wizard: '法师',
}

function formatId(id: string): string {
  return id.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function modifier(score: number): string {
  const value = Math.floor((score - 10) / 2)
  return value >= 0 ? `+${value}` : String(value)
}

function signed(value: number): string {
  return value >= 0 ? `+${value}` : String(value)
}

function parseJson<T>(value: string | null, fallback: T): T {
  try {
    return value ? JSON.parse(value) as T : fallback
  } catch {
    return fallback
  }
}

function TagList({ values, empty = '无' }: { values: string[]; empty?: string }) {
  if (values.length === 0) return <span className="text-sm text-muted-foreground">{empty}</span>
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((value) => (
        <span key={value} className="rounded border border-border px-2 py-0.5 text-xs">
          {formatId(value)}
        </span>
      ))}
    </div>
  )
}

export default function CharacterView() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const numericId = Number(id)
  const validId = Number.isInteger(numericId) && numericId > 0
  const [character, setCharacter] = useState<CharacterRecord | null>(null)
  const [loading, setLoading] = useState(validId)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    if (!validId) return
    let cancelled = false
    api.getCharacter(numericId)
      .then((data) => {
        if (!cancelled) setCharacter(data)
      })
      .catch(() => {
        if (!cancelled) setCharacter(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [numericId, validId])

  const snapshot = useMemo(
    () => parseJson<CharacterComputedSnapshot | null>(
      character?.computed_snapshot_json ?? null,
      null,
    ),
    [character?.computed_snapshot_json],
  )

  if (loading) return <div className="py-8 text-center text-muted-foreground">加载中...</div>
  if (!character) {
    return (
      <div className="py-8 text-center">
        <p className="mb-4 text-muted-foreground">角色不存在</p>
        <Link to="/characters" className="text-primary hover:underline">返回列表</Link>
      </div>
    )
  }

  const abilities = snapshot?.abilityScores
    ?? parseJson<Record<string, number>>(character.ability_scores_json, {})
  const skills = snapshot?.skillProficiencies
    ?? parseJson<string[]>(character.skill_prof_json, [])
  const savingThrows = snapshot?.savingThrowProficiencies
    ?? parseJson<string[]>(character.saving_throw_prof_json, [])
  const armor = snapshot?.armorProficiencies
    ?? parseJson<string[]>(character.armor_prof_json, [])
  const weapons = snapshot?.weaponProficiencies
    ?? parseJson<string[]>(character.weapon_prof_json, [])
  const tools = snapshot?.toolProficiencies
    ?? parseJson<string[]>(character.tool_prof_json, [])
  const languages = snapshot?.languages
    ?? parseJson<string[]>(character.language_json, [])
  const spellSlots = snapshot?.spellSlots
    ?? parseJson<number[]>(character.spell_slots_total_json, [])
  const ruleTraits = parseJson<{
    resistances?: string[]
    visions?: string[]
    capabilities?: string[]
  }>(character.custom_traits_json, {})
  const resistances = snapshot?.resistances ?? ruleTraits.resistances ?? []
  const visions = snapshot?.visions ?? ruleTraits.visions ?? []
  const capabilities = snapshot?.capabilities ?? ruleTraits.capabilities ?? []
  const classes = character.classes.length > 0 ? character.classes : [{
    class_id: character.class_id ?? '',
    subclass_id: character.subclass_id,
    level: character.level,
  }]
  const classLabel = classes
    .filter((entry) => entry.class_id)
    .map((entry) => {
      const subclass = entry.subclass_id ? ` / ${formatId(entry.subclass_id)}` : ''
      return `${CLASS_ZH[entry.class_id] || formatId(entry.class_id)}${subclass} Lv.${entry.level}`
    })
    .join(' · ') || '—'
  const spellsByLevel = new Map<number, typeof character.spells>()
  for (const spell of character.spells) {
    const level = spell.level ?? 0
    spellsByLevel.set(level, [...(spellsByLevel.get(level) ?? []), spell])
  }

  const handleCopy = async () => {
    setActionError(null)
    try {
      const copy = await api.copyCharacter(character.id)
      navigate(`/characters/${copy.id}`)
    } catch {
      setActionError('复制角色失败')
    }
  }

  const handleExport = async () => {
    setActionError(null)
    try {
      const document = await api.exportCharacter(character.id)
      const blob = new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = window.document.createElement('a')
      anchor.href = url
      anchor.download = `${character.name.replace(/[\\/:*?"<>|]/g, '_')}.dnd5e.json`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch {
      setActionError('导出角色失败')
    }
  }

  const handleDelete = async () => {
    if (!window.confirm(`确定删除“${character.name}”吗？此操作无法撤销。`)) return
    setActionError(null)
    try {
      await api.deleteCharacter(character.id)
      navigate('/characters')
    } catch {
      setActionError('删除角色失败')
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">{character.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {character.race_id ? formatId(character.race_id) : '—'} · {classLabel}
            {character.player_name && ` · 玩家: ${character.player_name}`}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            规则集 {character.rule_version} · 数据版本 {character.data_version}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link className="rounded border border-border px-3 py-1.5 hover:bg-muted" to={`/characters/${character.id}/edit`}>
            编辑 / 升级
          </Link>
          <button className="rounded border border-border px-3 py-1.5 hover:bg-muted" onClick={handleCopy}>复制</button>
          <button className="rounded border border-border px-3 py-1.5 hover:bg-muted" onClick={handleExport}>导出</button>
          <button className="rounded border border-destructive/50 px-3 py-1.5 text-destructive hover:bg-destructive/10" onClick={handleDelete}>删除</button>
          <Link className="rounded border border-border px-3 py-1.5 text-muted-foreground hover:bg-muted" to="/characters">返回</Link>
        </div>
      </div>
      {actionError && <p className="rounded border border-destructive/40 p-3 text-sm text-destructive">{actionError}</p>}

      <Section title="属性值">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {ABILITY_KEYS.map((key) => {
            const score = abilities[key] ?? 10
            return (
              <div key={key} className="rounded-lg border border-border bg-muted/30 p-3 text-center">
                <div className="text-xs uppercase text-muted-foreground">{ABILITY_ZH[key]}</div>
                <div className="text-2xl font-bold">{score}</div>
                <div className="text-sm text-primary">{modifier(score)}</div>
              </div>
            )
          })}
        </div>
      </Section>

      <Section title="战斗与移动">
        <div className="grid grid-cols-2 gap-4 text-center sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="生命值" value={character.max_hp != null ? `${character.current_hp ?? 0} / ${character.max_hp}` : '—'} />
          <Stat label="护甲等级" value={snapshot?.armorClass ?? '—'} />
          <Stat label="先攻" value={snapshot ? signed(snapshot.initiative) : '—'} />
          <Stat label="速度" value={snapshot ? `${snapshot.speed} ft` : '—'} />
          <Stat label="熟练加值" value={character.proficiency_bonus != null ? signed(character.proficiency_bonus) : '—'} />
          <Stat label="负重" value={snapshot ? `${snapshot.totalWeight} / ${snapshot.carryingCapacity} lb` : '—'} />
        </div>
      </Section>

      <Section title="熟练项">
        <div className="grid gap-4 sm:grid-cols-2">
          <LabeledTags label="技能" values={skills} />
          <LabeledTags label="豁免" values={savingThrows.map((value) => ABILITY_ZH[value] ?? value)} />
          <LabeledTags label="护甲" values={armor} />
          <LabeledTags label="武器" values={weapons} />
          <LabeledTags label="工具" values={tools} />
          <LabeledTags label="语言" values={languages} />
        </div>
        {snapshot && snapshot.skillExpertise.length > 0 && (
          <div><p className="mb-1.5 text-xs text-muted-foreground">专精</p><TagList values={snapshot.skillExpertise} /></div>
        )}
      </Section>

      {(resistances.length > 0 || visions.length > 0 || capabilities.length > 0) && (
        <Section title="规则能力">
          <div className="grid gap-4 sm:grid-cols-3">
            <LabeledTags label="抗性 / 免疫" values={resistances} />
            <LabeledTags label="视觉" values={visions} />
            <LabeledTags label="能力标记" values={capabilities} />
          </div>
        </Section>
      )}

      <Section title="法术位">
        <div className="flex flex-wrap gap-2">
          {spellSlots.map((count, index) => count > 0 && (
            <span key={index} className="rounded border border-border px-3 py-1 text-sm">{index + 1}环 × {count}</span>
          ))}
          {snapshot && snapshot.pactSlots > 0 && (
            <span className="rounded border border-primary/50 px-3 py-1 text-sm">契约 {snapshot.pactLevel}环 × {snapshot.pactSlots}</span>
          )}
          {!spellSlots.some((count) => count > 0) && (!snapshot || snapshot.pactSlots === 0) && (
            <span className="text-sm text-muted-foreground">无</span>
          )}
        </div>
      </Section>

      <Section title={`特性 (${character.features.length})`}>
        {character.features.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {character.features.map((feature, index) => (
              <div key={`${feature.feature_id}-${index}`} className="rounded border border-border bg-muted/20 p-2">
                <p className="text-sm font-medium">{feature.name || formatId(feature.feature_id ?? '未知')}</p>
                <p className="text-xs text-muted-foreground">{feature.source_type ?? '规则'}{feature.level_gained ? ` · Lv.${feature.level_gained}` : ''}</p>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-muted-foreground">暂无特性</p>}
      </Section>

      {character.spells.length > 0 && (
        <Section title={`法术 (${character.spells.length})`}>
          <div className="space-y-3">
            {[...spellsByLevel.entries()].sort(([a], [b]) => a - b).map(([level, spells]) => (
              <div key={level}>
                <p className="mb-1 text-xs font-medium text-muted-foreground">{level === 0 ? '戏法' : `${level}环`}</p>
                <div className="flex flex-wrap gap-1.5">
                  {spells.map((spell) => (
                    <span key={spell.spell_id} className="rounded border border-border px-2 py-0.5 text-xs" title={spell.name_en}>
                      {spell.name_zh || spell.name_en || formatId(spell.spell_id)}
                      {spell.is_always_prepared === 1 ? ' · 始终准备' : spell.is_prepared === 1 ? ' · 已准备' : ''}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title={`装备 (${character.inventory.length})`}>
        {character.inventory.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {character.inventory.map((item) => (
              <div key={item.id} className="flex items-center justify-between rounded border border-border px-3 py-2 text-sm">
                <span>{item.custom_name || item.name_zh || item.name_en || formatId(item.equipment_id ?? '自定义装备')}</span>
                <span className="text-xs text-muted-foreground">×{item.quantity}{item.is_equipped === 1 ? ' · 已装备' : ''}</span>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-muted-foreground">无装备</p>}
      </Section>

      <Section title="货币">
        <div className="flex gap-6 text-sm"><span>{character.gold} gp</span><span>{character.silver} sp</span><span>{character.copper} cp</span></div>
      </Section>
      {character.notes && <Section title="备注"><p className="whitespace-pre-wrap text-sm text-muted-foreground">{character.notes}</p></Section>}
      {snapshot && snapshot.warnings.length > 0 && (
        <Section title="规则诊断"><ul className="list-disc space-y-1 pl-5 text-sm text-amber-600">{snapshot.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></Section>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <div><div className="text-xs text-muted-foreground">{label}</div><div className="text-xl font-bold">{value}</div></div>
}

function LabeledTags({ label, values }: { label: string; values: string[] }) {
  return <div><p className="mb-1.5 text-xs text-muted-foreground">{label}</p><TagList values={values} /></div>
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-3 rounded-lg border border-border p-4"><h2 className="text-base font-semibold">{title}</h2>{children}</section>
}
