import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Backpack,
  BookOpen,
  Copy,
  Download,
  HeartPulse,
  Moon,
  MoreHorizontal,
  Pencil,
  Sparkles,
  Sun,
  Swords,
  Trash2,
  UserRound,
} from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Popover } from '@base-ui/react/popover'
import { bardCombatStats } from '@shared/bard-weapons'
import { bastionDice } from '@shared/bastion-law-state'
import type { CharacterOverrideKey } from '@shared/character-action'
import { characterLifeStatus } from '@shared/character-runtime'
import { readCombatState as readCombatForStats, type CombatState } from '@shared/combat'
import { effectiveCarryingCapacity } from '@shared/creature-size'
import { projectDruidCharacter } from '@shared/druid-view'
import { equipmentSpellSaveDcBonus } from '@shared/equipment-spell-dc'
import { polymorphFormFor } from '@shared/polymorph-view-state'
import { hasPsychicDefenses } from '@shared/psychic-defenses'
import type { ReincarnationAction } from '@shared/reincarnation-action'
import { fleshSpeed } from '@shared/revelation-flesh'
import { shadowVisions } from '@shared/shadow-magic'
import { activeUmbral, UMBRAL_RESISTANCES } from '@shared/shadow-transform'
import { divineFlightSpeed, dragonFlightSpeed } from '@shared/sorcerer-movement'
import { spellAbilityStatistics } from '@shared/spell-save-rules'
import { castingSources } from '@shared/spell-source'
import { surgeFlightSpeed } from '@shared/surge-flight'
import { windSoulFlight } from '@shared/wind-soul'
import { wizardBookSpell } from '@shared/wizard-spells'
import { calculateTotalWeight } from '@/engine/equipment'
import type { AbilityKey } from '@/engine/types'
import { api, type CharacterAction, type CharacterComputedSnapshot, type CharacterRecord } from '@/lib/api'
import { rememberOpenedCharacter } from '@/lib/character-list'
import { CharacterRestControls } from '@/components/CharacterRestControls'
import { ConfirmAction } from '@/components/ConfirmAction'
import { InfusionReviewControls } from '@/components/InfusionReviewControls'
import { DamageModifiers, type DamageOptions } from '@/components/combat/DamageModifiers'
import { FavoredDeathControls } from '@/components/combat/FavoredDeathControls'
import { QuickInitiative } from '@/components/combat/QuickInitiative'
import { RulesLookup } from '@/components/combat/RulesLookup'
import { CombatHUDV4 } from '@v4/components/CombatHUDV4'
import { CombatWorkspaceV4, type CombatNavSignal } from '@v4/components/CombatWorkspaceV4'
import { FeaturesTabV4 } from '@v4/components/FeaturesTabV4'
import { InventoryTabV4 } from '@v4/components/InventoryTabV4'
import { ProfileTabV4 } from '@v4/components/ProfileTabV4'
import { SpellbookTabV4 } from '@v4/components/SpellbookTabV4'
import { useTheme } from '@v4/context/ThemeContext'
import { useToast } from '@v4/context/ToastContext'

const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const
const CLASS_TRANSLATION_KEYS: Record<string, string> = {
  barbarian: 'wizard.classBarbarian',
  bard: 'wizard.classBard',
  cleric: 'wizard.classCleric',
  druid: 'wizard.classDruid',
  fighter: 'wizard.classFighter',
  monk: 'wizard.classMonk',
  paladin: 'wizard.classPaladin',
  ranger: 'wizard.classRanger',
  rogue: 'wizard.classRogue',
  sorcerer: 'wizard.classSorcerer',
  warlock: 'wizard.classWarlock',
  wizard: 'wizard.classWizard',
}

type CharacterTab = 'combat' | 'abilities' | 'spells' | 'equipment' | 'features'
const tabHashes: Record<CharacterTab, string> = {
  combat: 'combat',
  abilities: 'abilities',
  spells: 'spells',
  equipment: 'inv',
  features: 'feats',
}

function tabFromLocation(hash: string, search: string): CharacterTab {
  const tab = new URLSearchParams(hash.slice(1)).get('tab') ?? new URLSearchParams(search).get('tab')
  if (tab === 'equipment') return 'equipment'
  if (tab === 'features') return 'features'
  return (Object.keys(tabHashes) as CharacterTab[]).find(k => tabHashes[k] === tab) ?? 'combat'
}

function parseJson<T>(value: string | null, fallback: T): T {
  try {
    return value ? (JSON.parse(value) as T) : fallback
  } catch {
    return fallback
  }
}

function formatId(id: string) {
  return id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

function signed(v: number) {
  return v >= 0 ? `+${v}` : String(v)
}

function characterInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length > 1) return `${parts[0][0] ?? ''}${parts.at(-1)?.[0] ?? ''}`.toUpperCase()
  return Array.from(name.trim()).slice(0, 2).join('').toUpperCase() || '?'
}

async function makePortraitDataUrl(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('unsupported-image')
  if (file.size > 5 * 1024 * 1024) throw new Error('image-too-large')
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('canvas-unavailable')
  }
  const crop = Math.min(bitmap.width, bitmap.height)
  ctx.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, 512, 512)
  bitmap.close()
  return canvas.toDataURL('image/webp', 0.86)
}

export default function CharacterSheetV4() {
  const { id } = useParams<{ id: string }>()
  return <CharacterConsoleV4 key={id} id={id} />
}

function CharacterConsoleV4({ id }: { id: string | undefined }) {
  const { t, i18n } = useTranslation()
  const { theme, toggleTheme } = useTheme()
  const { pushToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const numericId = Number(id)
  const validId = Number.isInteger(numericId) && numericId > 0
  const isZh = (i18n.resolvedLanguage ?? i18n.language).startsWith('zh')
  const l = (cn: string, en: string) => (isZh ? cn : en)

  const [character, setCharacter] = useState<CharacterRecord | null>(null)
  const [loading, setLoading] = useState(validId)
  const [pending, setPending] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [hpAmount, setHpAmount] = useState('5')
  const [damageOptions, setDamageOptions] = useState<DamageOptions>({})
  const [criticalDamage, setCriticalDamage] = useState(false)
  const [replaceTempHp, setReplaceTempHp] = useState(false)
  const [lookupOpen, setLookupOpen] = useState(false)
  const [initiativeOpen, setInitiativeOpen] = useState(false)
  const [spellManagementOpen, setSpellManagementOpen] = useState(false)
  const [navSignal, setNavSignal] = useState<CombatNavSignal | null>(null)

  const activeTab = tabFromLocation(location.hash, location.search)
  const [visited, setVisited] = useState<CharacterTab[]>([activeTab])
  if (!visited.includes(activeTab)) setVisited([...visited, activeTab])

  const actionInFlight = useRef(false)
  const portraitInputRef = useRef<HTMLInputElement>(null)
  const tabScroll = useRef<Partial<Record<CharacterTab, number>>>({})

  function switchTab(tab: CharacterTab) {
    const current = tabFromLocation(window.location.hash, window.location.search)
    if (tab === current) return
    tabScroll.current[current] = window.scrollY
    const params = new URLSearchParams(location.search)
    params.delete('tab')
    void navigate({ pathname: location.pathname, search: params.toString(), hash: `#tab=${tabHashes[tab]}` })
    requestAnimationFrame(() => window.scrollTo({ top: tabScroll.current[tab] ?? 0, behavior: 'instant' }))
  }

  function sendCombatSignal(target: CombatNavSignal['target'], extra: Partial<CombatNavSignal> = {}) {
    switchTab('combat')
    setNavSignal(prev => ({ target, ...extra, sequence: (prev?.sequence ?? 0) + 1 }))
  }

  // Global Rules Lookup shortcut: / or Ctrl+K
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        !character ||
        lookupOpen ||
        event.defaultPrevented ||
        event.repeat ||
        event.altKey ||
        event.isComposing ||
        document.querySelector('dialog[open]')
      ) {
        return
      }
      const isCmdK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'
      if (
        !isCmdK &&
        (event.key !== '/' ||
          event.ctrlKey ||
          event.metaKey ||
          (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')))
      ) {
        return
      }
      event.preventDefault()
      setLookupOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [character, lookupOpen])

  useEffect(() => {
    if (!validId) return
    let cancelled = false
    api
      .getCharacter(numericId)
      .then(data => { if (!cancelled) setCharacter(data) })
      .catch(() => { if (!cancelled) setCharacter(null) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [numericId, validId])

  const loadedCharacterId = character?.id
  useEffect(() => {
    if (loadedCharacterId !== undefined) rememberOpenedCharacter(loadedCharacterId)
  }, [loadedCharacterId])

  const snapshot = useMemo(
    () => character?.derived?.snapshot ?? parseJson<CharacterComputedSnapshot | null>(character?.computed_snapshot_json ?? null, null),
    [character?.computed_snapshot_json, character?.derived],
  )

  const applyAction = async (action: CharacterAction) => {
    if (!character || actionInFlight.current) return null
    actionInFlight.current = true
    setActionError(null)
    setPending(action.type)
    try {
      const updated = await api.applyCharacterAction(character.id, action)
      setCharacter(updated)
      return updated
    } catch (error) {
      if (action.type === 'resolveClassAction' && action.selection.ability === 'cast-spell') {
        const latest = await api.getCharacter(character.id).catch(() => null)
        if (latest && readCombatForStats(latest.combat_state_json).classState.requests.includes(action.requestId)) {
          setCharacter(latest)
          return latest
        }
      }
      const msg = error instanceof Error ? error.message : t('charView.actionFailed')
      setActionError(msg)
      pushToast({ title: msg, tone: 'danger' })
      return null
    } finally {
      actionInFlight.current = false
      setPending(null)
    }
  }

  const runAction = async (action: CharacterAction) => Boolean(await applyAction(action))

  const runReincarnation = async (action: ReincarnationAction) => {
    if (!character || actionInFlight.current) return false
    actionInFlight.current = true
    setPending('reincarnation')
    try {
      setCharacter(await api.resolveReincarnation(character.id, action))
      return true
    } catch {
      return false
    } finally {
      actionInFlight.current = false
      setPending(null)
    }
  }

  const saveCombatState = async (state: CombatState) => {
    if (!character || actionInFlight.current) return false
    actionInFlight.current = true
    setActionError(null)
    setPending('combat')
    try {
      const updated = await api.updateCharacter(
        character.id,
        { combat_state_json: JSON.stringify(state) },
        { revision: character.revision },
      )
      setCharacter(updated)
      return true
    } catch {
      return false
    } finally {
      actionInFlight.current = false
      setPending(null)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto my-12 w-full max-w-5xl space-y-4 px-4">
        <div className="v4-panel h-24 animate-pulse" />
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="v4-panel h-96 animate-pulse lg:col-span-2" />
          <div className="v4-panel h-96 animate-pulse" />
        </div>
      </div>
    )
  }

  if (!character) {
    return (
      <div className="mx-auto my-16 max-w-lg px-4">
        <section className="v4-panel p-8 text-center">
          <h1 className="mb-4 text-2xl font-bold">{t('charView.notFound')}</h1>
          <Link to="/characters" className="v4-btn v4-btn--primary">
            <ArrowLeft size={16} />
            {t('charView.backToList')}
          </Link>
        </section>
      </div>
    )
  }

  const activeCharacter = projectDruidCharacter(character)
  const activeSnapshot = activeCharacter.derived?.snapshot ?? parseJson<CharacterComputedSnapshot | null>(activeCharacter.computed_snapshot_json, null)
  const combatState = readCombatForStats(character.combat_state_json)
  const activeShape = combatState.classState.druid.shape
  const abilities = activeCharacter.derived?.snapshot.abilityScores ?? {
    ...(activeSnapshot?.abilityScores ?? parseJson<Partial<Record<AbilityKey, number>>>(activeCharacter.ability_scores_json, {})),
    ...parseJson<Partial<Record<AbilityKey, number>>>(activeCharacter.custom_ability_scores_json, {}),
  }
  const abilityForm = polymorphFormFor(activeCharacter) ? 'polymorph' : activeShape && activeCharacter !== character ? 'wild-shape' : undefined

  const skills = activeSnapshot?.skillProficiencies ?? parseJson<string[]>(character.skill_prof_json, [])
  const armor = snapshot?.armorProficiencies ?? parseJson<string[]>(character.armor_prof_json, [])
  const weapons = snapshot?.weaponProficiencies ?? parseJson<string[]>(character.weapon_prof_json, [])
  const tools = snapshot?.toolProficiencies ?? parseJson<string[]>(character.tool_prof_json, [])
  const languages = snapshot?.languages ?? parseJson<string[]>(character.language_json, [])
  const expertise = snapshot?.skillExpertise ?? []
  const toolExpertise = snapshot?.toolExpertise ?? []
  const skillHalfProficiency = snapshot?.skillHalfProficiency ?? {}
  const skillBonusEntries = Object.entries(activeSnapshot?.skillBonuses ?? {})
  const spellSlots = parseJson<number[]>(character.spell_slots_total_json, snapshot?.spellSlots ?? [])
  const spellSlotsUsed = parseJson<number[]>(character.spell_slots_used_json, [])
  const overrides = parseJson<Partial<Record<CharacterOverrideKey, number>>>(character.custom_overrides_json, {})
  const ruleTraits = parseJson<{ resistances?: string[]; visions?: string[]; capabilities?: string[] }>(character.custom_traits_json, {})

  const resistances = [
    ...new Set([
      ...(hasPsychicDefenses(activeCharacter) ? ['psychic'] : []),
      ...(activeSnapshot?.resistances ?? ruleTraits.resistances ?? []),
      ...(activeUmbral(activeCharacter, combatState) ? UMBRAL_RESISTANCES : []),
    ]),
  ]
  const visions = shadowVisions(activeCharacter, activeSnapshot?.visions ?? ruleTraits.visions ?? [])
  const capabilities = snapshot?.capabilities ?? ruleTraits.capabilities ?? []

  const classes: CharacterRecord['classes'] = character.classes.length > 0
    ? character.classes
    : [{ class_id: character.class_id ?? '', subclass_id: character.subclass_id, level: character.level, hit_die_rolls: '[]', spellcasting_ability: null }]

  function className(cid: string) {
    const entry = classes.find(item => item.class_id === cid)
    const enriched = isZh ? entry?.class_name_zh || entry?.class_name_en : entry?.class_name_en || entry?.class_name_zh
    const key = CLASS_TRANSLATION_KEYS[cid]
    return enriched || (key ? t(key) : formatId(cid))
  }

  const classLabel = classes
    .filter(e => e.class_id)
    .map(e => {
      const subName = isZh ? e.subclass_name_zh || e.subclass_name_en : e.subclass_name_en || e.subclass_name_zh
      const sub = e.subclass_id ? ` / ${subName || formatId(e.subclass_id)}` : ''
      return `${className(e.class_id)}${sub} Lv.${e.level}`
    })
    .join(' · ') || '—'

  const raceLabel = isZh ? character.race_name_zh || character.race_name_en : character.race_name_en || character.race_name_zh
  const subraceLabel = isZh ? character.subrace_name_zh || character.subrace_name_en : character.subrace_name_en || character.subrace_name_zh
  const backgroundLabel = isZh ? character.background_name_zh || character.background_name_en : character.background_name_en || character.background_name_zh
  const shownBackground = backgroundLabel || (character.background_id === 'custom' ? t('charView.customBackground') : null)

  const spellDcBonus = equipmentSpellSaveDcBonus(activeCharacter)
  const spellAbilities = new Set([
    ...(activeCharacter.derived?.snapshot.spellcastingStats ?? []).map(s => s.ability),
    ...[...activeCharacter.classes.map(e => e.spellcasting_ability), activeSnapshot?.spellcastingAbility].filter(
      (k): k is AbilityKey => ABILITY_KEYS.includes(k as AbilityKey),
    ),
  ])

  const spellStatsNodes = spellAbilities.size > 0 ? (
    <>
      {[...spellAbilities].map(key => {
        const { attackBonus, dc } = spellAbilityStatistics(activeCharacter, key, spellDcBonus)
        return (
          <span key={key} className="v4-pill v4-pill--arcane v4-mono">
            {t(`character.${key}`)} · {l('攻', 'Atk')} {signed(attackBonus)} · DC {dc}
            {spellDcBonus > 0 ? ` (+${spellDcBonus})` : ''}
          </span>
        )
      })}
    </>
  ) : null

  const lifeStatus = characterLifeStatus(activeCharacter.current_hp ?? activeCharacter.max_hp ?? 0, activeCharacter.death_save_failures, activeCharacter.life_status)
  const deathSaveDisabled = lifeStatus !== 'dying' || Boolean(pending) || combatState.classState.sorcerer.deathSave?.status === 'pending'
  const pactSlotsTotal = snapshot?.pactSlots ?? 0
  const pactSlotsRemaining = Math.max(0, pactSlotsTotal - character.pact_slots_used)

  const defaultStats: Record<CharacterOverrideKey, number | null> = character.derived?.defaults ?? {
    armorClass: snapshot?.armorClass ?? null,
    speed: snapshot?.speed ?? null,
    initiative: snapshot?.initiative ?? null,
    maxHp: snapshot?.maxHp ?? character.max_hp,
    proficiencyBonus: character.proficiency_bonus,
  }
  const combatStats = bardCombatStats(activeCharacter, combatState)
  const fleshSwim = fleshSpeed(activeCharacter, combatState, 'swim')
  const originFlight = fleshSpeed(activeCharacter, combatState, 'flight') ?? divineFlightSpeed(activeCharacter, combatState) ?? dragonFlightSpeed(activeCharacter, combatState) ?? windSoulFlight(activeCharacter, combatState)
  const surgeFlight = surgeFlightSpeed(activeCharacter, combatState)
  const divineFlight = originFlight === null ? surgeFlight : surgeFlight === null ? originFlight : Math.max(originFlight, surgeFlight)
  const effectiveStats: Record<CharacterOverrideKey, number | null> = {
    armorClass: combatStats.armorClass,
    speed: combatStats.speed,
    initiative: activeShape ? activeSnapshot?.initiative ?? null : overrides.initiative ?? snapshot?.initiative ?? null,
    maxHp: activeCharacter.max_hp,
    proficiencyBonus: overrides.proficiencyBonus ?? character.custom_proficiency_bonus ?? snapshot?.proficiencyBonus ?? character.proficiency_bonus,
  }

  const automaticTotalWeight = calculateTotalWeight(
    activeCharacter.inventory.map(item => ({
      customWeight: item.custom_weight ?? item.weight ?? 0,
      quantity: item.quantity,
      isEquipped: item.is_equipped === 1,
    })),
    new Map(),
  )
  const automaticCarryingCapacity = effectiveCarryingCapacity(
    character,
    abilities.str ?? 10,
    activeShape ? 1 : capabilities.includes('weight-capacity-doubled') ? 2 : 1,
  )

  const classIds = new Set(classes.map(e => e.class_id))
  const featureIds = new Set(character.features.map(f => f.feature_id?.toLowerCase()).filter((v): v is string => Boolean(v)))
  const canRitualCast =
    ['artificer', 'bard', 'cleric', 'druid', 'wizard'].some(cid => classIds.has(cid)) ||
    [...featureIds].some(fid => fid.includes('ritual-caster') || fid.includes('book-of-ancient-secrets'))

  const featureSourceLabel = (source: string | null): string => {
    if (!source) return t('charView.rules')
    if (source === 'feat') return t('charView.featureSource.feat')
    if (source.includes('background')) return t('charView.featureSource.background')
    const [sourceType, sourceId] = source.split(':')
    if (!sourceId) {
      if (sourceType === 'class') return l('职业', 'Class')
      if (sourceType === 'subclass') return l('子职业', 'Subclass')
      return formatId(source)
    }
    if (sourceType === 'class') {
      const cls = classes.find(e => e.class_id === sourceId)
      const name = isZh ? cls?.class_name_zh || cls?.class_name_en : cls?.class_name_en || cls?.class_name_zh
      return t('charView.featureSource.class', { name: name || formatId(sourceId) })
    }
    if (sourceType === 'subclass') {
      const cls = classes.find(e => e.subclass_id === sourceId)
      const name = isZh ? cls?.subclass_name_zh || cls?.subclass_name_en : cls?.subclass_name_en || cls?.subclass_name_zh
      return t('charView.featureSource.subclass', { name: name || formatId(sourceId) })
    }
    return formatId(source)
  }

  const handleDamage = async (amount: number) => {
    const damageBastion = damageOptions.bastion
    const damageWard = combatState.classState.sorcerer.bastion
    const invalidBastion =
      Boolean(damageBastion) &&
      (!bastionDice.safeParse(damageBastion).success ||
        !damageWard ||
        damageWard.target !== 'self' ||
        damageWard.id !== damageBastion!.wardId ||
        damageWard.remaining < damageBastion!.count)
    if (invalidBastion) {
      pushToast({ title: l('护盾骰配置无效', 'Invalid Bastion ward dice'), tone: 'warning' })
      return
    }
    const ok = await runAction({
      type: 'resolveClassAction',
      requestId: crypto.randomUUID(),
      expectedRevision: character.revision!,
      selection: { ...damageOptions, ability: 'receive-damage', amount, critical: criticalDamage, relentless: damageOptions.relentless ?? true },
    })
    if (ok) {
      setDamageOptions(prev => ({ ...prev, bastion: undefined }))
      pushToast({ title: l(`受到 ${amount} 点伤害`, `Took ${amount} damage`), tone: 'danger', durationMs: 2400 })
    }
  }

  const handleHeal = async (amount: number) => {
    const ok = await runAction({ type: 'heal', amount })
    if (ok) pushToast({ title: l(`恢复 ${amount} 点生命`, `Healed ${amount} HP`), tone: 'success', durationMs: 2400 })
  }

  const handleGainTempHp = async (amount: number) => {
    const ok = await runAction({ type: 'gainTempHp', amount, replace: replaceTempHp })
    if (ok) pushToast({ title: l(`获得 ${amount} 点临时生命`, `Gained ${amount} Temp HP`), tone: 'arcane', durationMs: 2400 })
  }

  const handleClearTempHp = async () => {
    const ok = await runAction({ type: 'clearTempHp' })
    if (ok) pushToast({ title: l('已清除临时生命', 'Cleared Temp HP'), tone: 'info', durationMs: 2200 })
  }

  const handleCopy = async () => {
    if (actionInFlight.current) return
    actionInFlight.current = true
    setPending('copy')
    try {
      const copy = await api.copyCharacter(character.id)
      pushToast({ title: l(`已复制为 ${copy.name}`, `Copied as ${copy.name}`), tone: 'success' })
      navigate(`/characters/${copy.id}`)
    } catch {
      pushToast({ title: t('charView.copyFailed'), tone: 'danger' })
    } finally {
      actionInFlight.current = false
      setPending(null)
    }
  }

  const handleExport = async () => {
    try {
      const doc = await api.exportCharacter(character.id)
      const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${character.name.replace(/[\\/:*?"<>|]/g, '_')}.dnd5e.json`
      a.click()
      URL.revokeObjectURL(url)
      pushToast({ title: l('角色 JSON 已导出', 'Character JSON exported'), tone: 'success' })
    } catch {
      pushToast({ title: t('charView.exportFailed'), tone: 'danger' })
    }
  }

  const handleDelete = async () => {
    try {
      await api.deleteCharacter(character.id)
      pushToast({ title: l(`已删除 ${character.name}`, `Deleted ${character.name}`), tone: 'info' })
      navigate('/characters')
    } catch {
      pushToast({ title: t('charView.deleteFailed'), tone: 'danger' })
    }
  }

  const savePortrait = async (portraitDataUrl: string | null) => {
    if (pending) return
    setPending('portrait')
    try {
      const updated = await api.updateCharacter(character.id, { portrait_data_url: portraitDataUrl })
      setCharacter(updated)
      pushToast({ title: portraitDataUrl ? l('角色头像已更新', 'Portrait updated') : l('头像已移除', 'Portrait removed'), tone: 'success' })
    } catch {
      pushToast({ title: t('charView.portraitError'), tone: 'danger' })
    } finally {
      setPending(null)
    }
  }

  const handlePortraitFile = async (file: File | undefined) => {
    if (!file || pending) return
    try {
      const url = await makePortraitDataUrl(file)
      await savePortrait(url)
    } catch {
      pushToast({ title: t('charView.portraitError'), tone: 'danger' })
    } finally {
      if (portraitInputRef.current) portraitInputRef.current.value = ''
    }
  }

  const tabs: Array<{ id: CharacterTab; label: string; icon: typeof Swords; count?: number }> = [
    { id: 'combat', label: t('charView.tabs.combat'), icon: Swords },
    { id: 'abilities', label: l('档案', 'Profile'), icon: UserRound },
    { id: 'spells', label: t('charView.tabs.spells'), icon: Sparkles, count: character.spells.length },
    { id: 'equipment', label: l('背包', 'Inventory'), icon: Backpack, count: character.inventory.length },
    { id: 'features', label: t('charView.tabs.features'), icon: BookOpen, count: character.features.length },
  ]

  const deathSavesNode = lifeStatus !== 'alive' && (
    <section className="v4-panel border-danger-edge bg-danger-surface p-4 space-y-2.5" data-testid="death-saves">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-destructive">
          <HeartPulse size={16} aria-hidden="true" />
          {t('charView.deathSaves')}
        </h2>
        <span className="v4-pill v4-pill--danger">{t(`charView.life.${lifeStatus}`)}</span>
      </div>
      {lifeStatus === 'dead' ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            min={1}
            value={hpAmount}
            onChange={e => setHpAmount(e.target.value)}
            disabled={Boolean(pending)}
            className="v4-hp-custom-input !w-20"
            aria-label={l('复活生命值', 'Revival HP')}
          />
          <ConfirmAction
            trigger={
              <button
                type="button"
                data-testid="revive"
                className="v4-btn v4-btn--primary v4-btn--sm"
                disabled={!Number(hpAmount) || Number(hpAmount) > (character.max_hp ?? 0) || Boolean(pending)}
              >
                {t('charView.revive')}
              </button>
            }
            title={t('charView.revive')}
            description={t('charView.reviveConfirm')}
            actionLabel={t('charView.revive')}
            tone="default"
            onConfirm={async () => {
              const v = Number(hpAmount)
              if (Number.isInteger(v) && v > 0) await runAction({ type: 'revive', hitPoints: v })
            }}
          />
        </div>
      ) : (
        <>
          <FavoredDeathControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction} />
          <p className="v4-mono text-xs text-foreground">
            {t('charView.successes')}: {character.death_save_successes}/3 · {t('charView.failures')}: {character.death_save_failures}/3
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="v4-btn v4-btn--success v4-btn--sm" disabled={deathSaveDisabled} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'success' })}>{t('charView.saveSuccess')}</button>
            <button type="button" className="v4-btn v4-btn--danger v4-btn--sm" disabled={deathSaveDisabled} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'failure' })}>{t('charView.saveFailure')}</button>
            <button type="button" className="v4-btn v4-btn--sm" disabled={deathSaveDisabled} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'criticalSuccess' })}>{t('charView.criticalSuccess')}</button>
            <button type="button" className="v4-btn v4-btn--sm" disabled={deathSaveDisabled} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'criticalFailure' })}>{t('charView.criticalFailure')}</button>
            <button type="button" className="v4-btn v4-btn--sm" disabled={Boolean(pending)} onClick={() => void runAction({ type: 'resetDeathSaves' })}>{t('charView.reset')}</button>
            <button type="button" className="v4-btn v4-btn--primary v4-btn--sm" data-testid="stabilize" disabled={lifeStatus !== 'dying' || Boolean(pending)} onClick={() => void runAction({ type: 'stabilize' })}>{t('charView.stabilize')}</button>
          </div>
        </>
      )}
    </section>
  )

  return (
    <>
      {/* UNIFIED SINGLE-ROW CONTEXTUAL HEADER + COMPACT HUD (Reclaims 120px+ vs v3!) */}
      <div className="v4-sheet-sticky">
        <header className="v4-sheet-nav-row" data-testid="character-sheet-header">
          <div className="v4-sheet-identity">
            <Link to="/characters" aria-label={t('charView.backToList')} className="v4-btn v4-btn--ghost v4-btn--icon">
              <ArrowLeft size={17} />
            </Link>
            <div className="v4-sheet-avatar" aria-hidden="true">
              {character.portrait_data_url ? <img src={character.portrait_data_url} alt="" /> : characterInitials(character.name)}
            </div>
            <div className="v4-sheet-title">
              <h1>{character.name}</h1>
              <p title={classLabel}>{classLabel}</p>
            </div>
          </div>

          {/* 5 Pill Tabs */}
          <nav className="v4-sheet-tabs hidden lg:flex" role="tablist" aria-label={t('charView.sheetNavigation')}>
            {tabs.map(({ id: tabId, label, icon: Icon, count }) => (
              <button
                key={tabId}
                id={`character-tab-${tabId}`}
                data-testid={`character-tab-${tabId}`}
                role="tab"
                type="button"
                aria-selected={activeTab === tabId}
                aria-controls={`character-panel-${tabId}`}
                onClick={() => switchTab(tabId)}
                className="v4-sheet-tab"
              >
                <Icon size={14} aria-hidden="true" />
                <span>{label}</span>
                {count !== undefined && <span className="v4-sheet-tab-count">{count}</span>}
              </button>
            ))}
          </nav>

          {/* Right Utilities: Rules Lookup, Theme, Lang, Manage Menu */}
          <div className="v4-sheet-actions ml-auto lg:ml-0">
            <button
              type="button"
              data-testid="open-rule-lookup"
              aria-keyshortcuts="/ Control+k Meta+k"
              onClick={() => setLookupOpen(true)}
              className="v4-btn v4-btn--sm"
              title={l('全局规则速查 (快捷键 /)', 'Rules lookup (press /)')}
            >
              <BookOpen size={14} className="text-brass" aria-hidden="true" />
              <span className="hidden sm:inline">{l('规则速查', 'Rules')}</span>
              <kbd className="v4-mono hidden rounded border border-border bg-recess px-1 text-[10px] text-muted-foreground xl:inline">/</kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="v4-btn v4-btn--ghost v4-btn--icon !min-h-8 !min-w-8"
              aria-label={theme === 'dark' ? l('切换羊皮浅色', 'Light theme') : l('切换黑曜暗色', 'Dark theme')}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button
              type="button"
              onClick={() => void i18n.changeLanguage(isZh ? 'en' : 'zh')}
              className="v4-btn v4-btn--ghost v4-btn--sm v4-mono !px-2"
            >
              {isZh ? 'EN' : '中文'}
            </button>

            {/* Always-accessible Character Manage Menu (Fixes P1-5!) */}
            <Popover.Root>
              <Popover.Trigger className="v4-btn v4-btn--ghost v4-btn--icon !min-h-8 !min-w-8" aria-label={l('角色管理菜单', 'Manage character')}>
                <MoreHorizontal size={16} />
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner side="bottom" align="end" sideOffset={8} className="z-[80]">
                  <Popover.Popup className="w-48 rounded-lg border border-frame bg-popover p-1.5 shadow-lg">
                    <Link
                      to={`/characters/${character.id}/edit?step=class`}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
                    >
                      <Pencil size={14} className="text-brass" />
                      {t('charView.editLevel')}
                    </Link>
                    <button
                      type="button"
                      onClick={() => sendCombatSignal('rest')}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
                    >
                      <Moon size={14} className="text-brass" />
                      {l('短休 / 长休', 'Short / Long Rest')}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(pending)}
                      onClick={() => void handleCopy()}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
                    >
                      <Copy size={14} />
                      {t('charView.copy')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport()}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
                    >
                      <Download size={14} />
                      {t('charView.export')}
                    </button>
                    <div className="my-1 border-t border-border" />
                    <ConfirmAction
                      trigger={
                        <button
                          type="button"
                          disabled={Boolean(pending)}
                          className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-semibold text-destructive hover:bg-danger-surface"
                        >
                          <Trash2 size={14} />
                          {t('actions.delete')}
                        </button>
                      }
                      title={character.name}
                      description={t('charView.deleteConfirm', { name: character.name })}
                      actionLabel={t('actions.delete')}
                      onConfirm={handleDelete}
                    />
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </div>
        </header>

        {/* Mobile / Tablet Scrollable Tab Row */}
        <nav className="flex gap-1 overflow-x-auto border-t border-border px-2.5 py-1.5 lg:hidden" role="tablist" aria-label={t('charView.sheetNavigation')}>
          {tabs.map(({ id: tabId, label, icon: Icon, count }) => (
            <button
              key={tabId}
              role="tab"
              type="button"
              aria-selected={activeTab === tabId}
              onClick={() => switchTab(tabId)}
              className="v4-sheet-tab shrink-0"
            >
              <Icon size={14} aria-hidden="true" />
              <span>{label}</span>
              {count !== undefined && <span className="v4-sheet-tab-count">{count}</span>}
            </button>
          ))}
        </nav>

        {/* Compact Vitals & Saves HUD */}
        <CombatHUDV4
          character={activeCharacter}
          state={combatState}
          zh={isZh}
          busy={Boolean(pending)}
          isCombatTab={activeTab === 'combat'}
          hpAmount={hpAmount}
          onHpAmountChange={setHpAmount}
          vitals={{
            hp: activeCharacter.current_hp ?? 0,
            maxHp: effectiveStats.maxHp,
            tempHp: character.temp_hp,
            armorClass: effectiveStats.armorClass,
            initiative: effectiveStats.initiative,
            speed: effectiveStats.speed,
            speedDetail: [
              ...(divineFlight === null ? [] : [`${l('飞', 'Fly')} ${divineFlight}ft`]),
              ...(fleshSwim === null ? [] : [`${l('游', 'Swim')} ${fleshSwim}ft`]),
            ].join(' · '),
            lifeStatus: t(`charView.life.${lifeStatus}`),
            isDead: lifeStatus === 'dead',
          }}
          onDamage={handleDamage}
          onHeal={handleHeal}
          onGainTempHp={handleGainTempHp}
          onClearTempHp={handleClearTempHp}
          onAction={runAction}
          onInitiative={() => setInitiativeOpen(true)}
          onOpenConcentration={() => sendCombatSignal('concentration')}
          onOpenEffects={() => sendCombatSignal('effects')}
          onOpenMoreSaves={() => sendCombatSignal('saves')}
        />
      </div>

      {/* Main Content Stage */}
      <main className="v4-sheet-body space-y-4">
        {activeShape && (
          <div role="status" data-testid="form-banner" className="v4-panel border-arcane-edge bg-arcane-surface px-4 py-2.5 text-xs text-arcane">
            <strong>{isZh ? activeShape.form.name : activeShape.form.nameEn}</strong> · {l('当前显示形态数值；本体生命', 'Showing active form stats; base HP')} {character.current_hp}/{character.max_hp}
          </div>
        )}

        <InfusionReviewControls
          character={character}
          zh={isZh}
          busy={Boolean(pending)}
          onBusy={value => setPending(value ? 'infusion-repair' : null)}
          onSaved={setCharacter}
        />

        {visited.includes('combat') && (
          <div hidden={activeTab !== 'combat'}>
            <CombatWorkspaceV4
              key={character.id}
              character={character}
              zh={isZh}
              busy={Boolean(pending)}
              navSignal={navSignal}
              actionError={actionError ?? undefined}
              onInitiative={() => setInitiativeOpen(true)}
              onReincarnation={runReincarnation}
              onAction={runAction}
              onSave={saveCombatState}
              deathSaves={deathSavesNode}
              damageSettings={
                <div className="rounded-lg border border-border bg-recess p-3 space-y-2.5">
                  <DamageModifiers character={activeCharacter} zh={isZh} options={damageOptions} onChange={setDamageOptions} />
                  <div className="flex flex-wrap gap-4 text-xs">
                    <label className="inline-flex items-center gap-2">
                      <input data-testid="critical-damage" type="checkbox" checked={criticalDamage} onChange={e => setCriticalDamage(e.target.checked)} />
                      {t('charView.criticalDamage')}
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input type="checkbox" checked={replaceTempHp} onChange={e => setReplaceTempHp(e.target.checked)} />
                      {t('charView.replaceTempHp')}
                    </label>
                  </div>
                </div>
              }
              rest={
                <CharacterRestControls
                  character={character}
                  busy={Boolean(pending)}
                  applyAction={applyAction}
                  error={actionError ?? undefined}
                  onPrepare={
                    character.spells.some(
                      spell =>
                        (spell.level ?? 0) > 0 &&
                        !spell.is_always_prepared &&
                        (wizardBookSpell(character, spell.spell_id) || castingSources(character, spell).includes('artificer')),
                    )
                      ? () => {
                          setSpellManagementOpen(true)
                          switchTab('spells')
                        }
                      : undefined
                  }
                />
              }
            />
          </div>
        )}

        {visited.includes('abilities') && (
          <div hidden={activeTab !== 'abilities'}>
            <ProfileTabV4
              character={character}
              snapshot={snapshot}
              activeSnapshot={activeSnapshot}
              abilities={abilities}
              abilityForm={abilityForm}
              skills={skills}
              expertise={expertise}
              toolExpertise={toolExpertise}
              skillHalfProficiency={skillHalfProficiency}
              skillBonusEntries={skillBonusEntries}
              armor={armor}
              weapons={weapons}
              tools={tools}
              languages={languages}
              resistances={resistances}
              visions={visions}
              capabilities={capabilities}
              overrides={overrides}
              defaultStats={defaultStats}
              effectiveStats={effectiveStats}
              raceLabel={raceLabel ?? null}
              subraceLabel={subraceLabel ?? null}
              classLabel={classLabel}
              shownBackground={shownBackground}
              activeShape={Boolean(activeShape)}
              spellStatsNodes={spellStatsNodes}
              pending={pending}
              zh={isZh}
              portraitInputRef={portraitInputRef}
              className={className}
              onPortraitFile={handlePortraitFile}
              onRemovePortrait={() => savePortrait(null)}
              onCopy={handleCopy}
              onExport={handleExport}
              onDelete={handleDelete}
              onRollSkill={skill => sendCombatSignal('checks', { check: skill })}
              onAction={runAction}
            />
          </div>
        )}

        {visited.includes('spells') && (
          <div hidden={activeTab !== 'spells'}>
            <SpellbookTabV4
              character={character}
              snapshot={snapshot}
              spellSlots={spellSlots}
              spellSlotsUsed={spellSlotsUsed}
              pactSlotsTotal={pactSlotsTotal}
              pactSlotsRemaining={pactSlotsRemaining}
              canRitualCast={canRitualCast}
              spellStatsNodes={spellStatsNodes}
              zh={isZh}
              busy={Boolean(pending)}
              spellManagementOpen={spellManagementOpen}
              onSpellManagementOpenChange={setSpellManagementOpen}
              onAction={runAction}
              onSaved={setCharacter}
              onBusy={value => setPending(value ? 'sorcerer-learning-repair' : null)}
              onCastSpell={spellId => sendCombatSignal('action', { actionId: `spell:${spellId}` })}
              featureSourceLabel={featureSourceLabel}
            />
          </div>
        )}

        {visited.includes('equipment') && (
          <div hidden={activeTab !== 'equipment'}>
            <InventoryTabV4
              character={character}
              totalWeight={automaticTotalWeight}
              carryingCapacity={automaticCarryingCapacity}
              zh={isZh}
              busy={Boolean(pending)}
              onAction={runAction}
            />
          </div>
        )}

        {visited.includes('features') && (
          <div hidden={activeTab !== 'features'}>
            <FeaturesTabV4 character={character} zh={isZh} featureSourceLabel={featureSourceLabel} />
          </div>
        )}
      </main>

      {initiativeOpen && (
        <QuickInitiative
          character={activeCharacter}
          zh={isZh}
          busy={Boolean(pending)}
          onAction={runAction}
          onClose={() => setInitiativeOpen(false)}
          onOpenRest={() => {
            setInitiativeOpen(false)
            sendCombatSignal('rest')
          }}
        />
      )}
      {lookupOpen && <RulesLookup zh={isZh} onClose={() => setLookupOpen(false)} />}
    </>
  )
}
