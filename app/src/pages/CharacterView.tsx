import { checkSkillInfo } from '../../shared/ability-checks'
import {bastionDice} from '../../shared/bastion-law-state';
import type {ReincarnationAction} from '../../shared/reincarnation-action';
import {surgeFlightSpeed} from '../../shared/surge-flight';
import {effectiveCarryingCapacity} from '../../shared/creature-size'
import {fleshSpeed} from '../../shared/revelation-flesh';
import {PsionicLearningControls} from '../components/combat/PsionicLearningControls';
import {hasPsychicDefenses} from '../../shared/psychic-defenses';
import {activeUmbral,UMBRAL_RESISTANCES} from '../../shared/shadow-transform';
import {shadowVisions} from '../../shared/shadow-magic';
import {windSoulFlight} from '../../shared/wind-soul';
import {FavoredDeathControls} from '../components/combat/FavoredDeathControls';
import { ArtificerRitualControls } from '../components/combat/ArtificerRitualControls';
import { SorcererLearningPanel } from '../components/combat/SorcererLearningPanel';
import { ArtificerCantripControls } from '../components/combat/ArtificerCantripControls';
import { knowsArtificerCantrip } from '../../shared/artificer-cantrips';
import { ArtificerPreparationControls } from '../components/combat/ArtificerPreparationControls';
import { artificerAlwaysPrepared, isArtificerPrepared } from '../../shared/artificer-preparation';
import { WizardRitualControls } from '../components/combat/WizardRitualControls';
import { castingSources, unavailableArtificerCantrip } from '../../shared/spell-source';
import { WizardPreparationControls } from '../components/combat/WizardPreparationControls';
import { isSignatureSpell, isWizardPrepared, wizardBookSpell, wizardCastOptions } from '../../shared/wizard-spells';
import type { PreparationShortcut } from '@/components/combat/usePreparationShortcut'
import { projectDruidCharacter } from '../../shared/druid-view';
import { polymorphFormFor } from '../../shared/polymorph-view-state';
import { combatSaveBonus } from '../../shared/combat-character';
import { equipmentSpellSaveDcBonus } from '../../shared/equipment-spell-dc';
import { spellAbilityStatistics } from '../../shared/spell-save-rules';
import { divineFlightSpeed,dragonFlightSpeed } from '../../shared/sorcerer-movement';
import { bardCombatStats } from '../../shared/bard-weapons';
import { readCombatState as readCombatForStats } from '../../shared/combat';
import { ruleLabel, type RuleLabel } from '@/lib/rule-labels'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ConfirmAction } from '@/components/ConfirmAction'
import { QuickInitiative } from '@/components/combat/QuickInitiative'
import { CombatOverview } from '../components/combat/CombatOverview'
import { rememberOpenedCharacter } from '@/lib/character-list'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Backpack,
  BookOpen,
  Camera,
  ChevronDown,
  Copy,
  Dices,
  Download,
  HeartPulse,
  Minus,
  Moon,
  Pencil,
  Plus,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import {
  api,
  type CharacterAction,
  type CharacterComputedSnapshot,
  type CharacterRecord,
} from '@/lib/api'
import { characterLifeStatus } from '../../shared/character-runtime'
import type { CharacterOverrideKey } from '../../shared/character-action'
import { calculateTotalWeight } from '@/engine/equipment'
import type { AbilityKey } from '@/engine/types'
import {
  getSpecialCastingNotices,
  getSpellCastingMethods,
  localizeSpellCastingTime,
  localizeSpellComponents,
  localizeSpellDuration,
  localizeSpellRange,
  type SpellCastingMethod,
} from '@/lib/spell-presentation'
import { FeatureDescriptionContent } from '@/components/combat/FeatureRules'
import { DamageModifiers, type DamageOptions } from '@/components/combat/DamageModifiers'
import { CombatBoard, type CombatNavigationTarget } from '@/components/combat/CombatBoard'
import { InfusionReviewControls } from '@/components/InfusionReviewControls'
import type { CombatState } from '../../shared/combat'
import { CharacterRestControls } from '@/components/CharacterRestControls'
import { CharacterInventoryControls, CharacterCurrencyControls } from '@/components/CharacterInventoryControls'
import { CharacterFilters } from '@/components/CharacterFilters'
import { ProfileAbilityScores } from '@/components/ProfileAbilityScores'
import { RulesLookup } from '@/components/combat/RulesLookup'
import { SavingThrowStrip } from '@/components/combat/SavingThrowStrip'
import { featureSourceGroup, matchesCharacterSearch } from '@/lib/character-search'
import { combatSlotAvailability, combatSlotLabel, combatSpellMethods } from '@/lib/combat-costs'
import './character-console.css'

const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const
const OVERRIDE_KEYS: CharacterOverrideKey[] = [
  'armorClass', 'speed', 'initiative', 'maxHp', 'proficiencyBonus',
]
const CLASS_TRANSLATION_KEYS: Record<string, string> = {
  barbarian: 'wizard.classBarbarian', bard: 'wizard.classBard',
  cleric: 'wizard.classCleric', druid: 'wizard.classDruid',
  fighter: 'wizard.classFighter', monk: 'wizard.classMonk',
  paladin: 'wizard.classPaladin', ranger: 'wizard.classRanger',
  rogue: 'wizard.classRogue', sorcerer: 'wizard.classSorcerer',
  warlock: 'wizard.classWarlock', wizard: 'wizard.classWizard',
}
const SKILL_LABELS: Record<string, string> = Object.fromEntries(Object.entries(checkSkillInfo).map(([id, entry]) => [id, entry[1]]))
const SKILL_ABILITIES: Record<string, AbilityKey> = {
  acrobatics: 'dex', 'animal-handling': 'wis', arcana: 'int', athletics: 'str',
  deception: 'cha', history: 'int', insight: 'wis', intimidation: 'cha',
  investigation: 'int', medicine: 'wis', nature: 'int', perception: 'wis',
  performance: 'cha', persuasion: 'cha', religion: 'int', 'sleight-of-hand': 'dex',
  stealth: 'dex', survival: 'wis',
}
type CharacterTab = 'combat' | 'abilities' | 'features' | 'spells' | 'equipment'
const tabHashes: Record<CharacterTab, string> = { combat: 'combat', spells: 'spells', equipment: 'inv', features: 'feats', abilities: 'abilities' }

function tabFromLocation(hash: string, search: string): CharacterTab {
  const tab = new URLSearchParams(hash.slice(1)).get('tab') ?? new URLSearchParams(search).get('tab')
  if (tab === 'equipment') return 'equipment'
  if (tab === 'features') return 'features'
  return (Object.keys(tabHashes) as CharacterTab[]).find(key => tabHashes[key] === tab) ?? 'combat'
}

const PORTRAIT_MAX_SOURCE_BYTES = 5 * 1024 * 1024
const PORTRAIT_OUTPUT_SIZE = 512

function formatId(id: string): string {
  return id.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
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

function asPositiveInteger(value: string): number | null {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
}

function characterInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length > 1) return `${parts[0][0] ?? ''}${parts.at(-1)?.[0] ?? ''}`.toUpperCase()
  return Array.from(name.trim()).slice(0, 2).join('').toUpperCase() || '?'
}

async function makePortraitDataUrl(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('unsupported-image')
  }
  if (file.size > PORTRAIT_MAX_SOURCE_BYTES) throw new Error('image-too-large')

  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = PORTRAIT_OUTPUT_SIZE
  canvas.height = PORTRAIT_OUTPUT_SIZE
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    throw new Error('canvas-unavailable')
  }
  const crop = Math.min(bitmap.width, bitmap.height)
  const sourceX = (bitmap.width - crop) / 2
  const sourceY = (bitmap.height - crop) / 2
  context.drawImage(
    bitmap,
    sourceX,
    sourceY,
    crop,
    crop,
    0,
    0,
    PORTRAIT_OUTPUT_SIZE,
    PORTRAIT_OUTPUT_SIZE,
  )
  bitmap.close()
  return canvas.toDataURL('image/webp', 0.86)
}

export default function CharacterView() {
  const { id } = useParams<{ id: string }>()
  return <CharacterConsole key={id} id={id} />
}

function CharacterConsole({ id }: { id: string | undefined }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const numericId = Number(id)
  const validId = Number.isInteger(numericId) && numericId > 0
  const [character, setCharacter] = useState<CharacterRecord | null>(null)
  const [loading, setLoading] = useState(validId)
  const [pending, setPending] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [hpAmount, setHpAmount] = useState('1')
  const [tempHpAmount, setTempHpAmount] = useState('')
  const [damageOptions, setDamageOptions] = useState<DamageOptions>({})
  const [criticalDamage, setCriticalDamage] = useState(false)
  const [replaceTempHp, setReplaceTempHp] = useState(false)
  const activeTab = tabFromLocation(location.hash, location.search)
  const [visited, setVisited] = useState<CharacterTab[]>([activeTab])
  if (!visited.includes(activeTab)) setVisited([...visited, activeTab])
  const [combatNavigation, setCombatNavigation] = useState<CombatNavigationTarget | null>(null)
  const [lookup, setLookup] = useState(false)
  const [initiativeOpen, setInitiativeOpen] = useState(false)
  const [spellQuery, setSpellQuery] = useState('')
  const [spellFilter, setSpellFilter] = useState('all')
  const [spellManagementOpen, setSpellManagementOpen] = useState(false)
  const [prepShortcut, setPrepShortcut] = useState<PreparationShortcut & { source: 'wizard' | 'artificer' }>()
  const [featureQuery, setFeatureQuery] = useState('')
  const [featureFilter, setFeatureFilter] = useState('all')
  const tabScroll = useRef<Partial<Record<CharacterTab, number>>>({})
  const combatHeaderRef = useRef<HTMLDivElement>(null)
  function switchTab(tab: CharacterTab) {
    const current = tabFromLocation(window.location.hash, window.location.search)
    if (tab === current) return
    tabScroll.current[current] = window.scrollY
    const params = new URLSearchParams(location.search)
    params.delete('tab')
    void navigate({ pathname: location.pathname, search: params.toString(), hash: `#tab=${tabHashes[tab]}` }, { flushSync: true })
    window.scrollTo({ top: tabScroll.current[tab] ?? 0, behavior: 'instant' })
  }
  function openCombatPanel(target: string, options: Pick<CombatNavigationTarget, 'check' | 'actionId'> = {}) {
    switchTab('combat')
    setCombatNavigation(previous => ({ id: target, ...options, sequence: (previous?.sequence ?? 0) + 1 }))
  }
  function openSpellManagement() {
    setSpellManagementOpen(true)
    switchTab('spells')
    requestAnimationFrame(() => {
      const management = document.querySelector<HTMLElement>('#spell-management > summary')
      management?.scrollIntoView({ block: 'nearest' })
      management?.focus({ preventScroll: true })
    })
  }
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!character || lookup || event.defaultPrevented || event.repeat || event.altKey || event.isComposing ||
          document.querySelector('dialog[open]')) return
      const command = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'
      if (!command && (event.key !== '/' || event.ctrlKey || event.metaKey ||
          (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')))) return
      event.preventDefault()
      setLookup(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [character, lookup])
  useEffect(() => {
    const header = combatHeaderRef.current
    if (!header) return
    const update = () => {
      const sticky = getComputedStyle(header).position === 'sticky'
      header.parentElement?.style.setProperty('--combat-dock-top', `${88 + (sticky ? header.offsetHeight : 0)}px`)
    }
    const observer = new ResizeObserver(update)
    observer.observe(header)
    update()
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [loading, numericId])
  const actionInFlight = useRef(false)
  const portraitInputRef = useRef<HTMLInputElement>(null)
  const [overrideValues, setOverrideValues] = useState<Record<CharacterOverrideKey, string>>({
    armorClass: '', speed: '', initiative: '', maxHp: '', proficiencyBonus: '',
  })

  useEffect(() => {
    if (!validId) return
    let cancelled = false
    api.getCharacter(numericId)
      .then((data) => {
        if (!cancelled) {
          setCharacter(data)
        }
      })
      .catch(() => {
        if (!cancelled) setCharacter(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [numericId, validId])

  const loadedCharacterId = character?.id
  useEffect(() => {
    if (loadedCharacterId !== undefined) rememberOpenedCharacter(loadedCharacterId)
  }, [loadedCharacterId])

  const snapshot = useMemo(
    () => character?.derived?.snapshot ?? parseJson<CharacterComputedSnapshot | null>(
      character?.computed_snapshot_json ?? null,
      null,
    ),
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
        // A failed response can still correspond to a committed cast.
        const latest = await api.getCharacter(character.id).catch(() => null)
        if (latest && readCombatForStats(latest.combat_state_json).classState.requests.includes(action.requestId)) {
          setCharacter(latest)
          return latest
        }
      }
      setActionError(error instanceof Error ? error.message : 'charView.actionFailed')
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
    try { setCharacter(await api.resolveReincarnation(character.id, action)); return true }
    catch { return false }
    finally { actionInFlight.current = false; setPending(null) }
  }

  const saveCombatState = async (state: CombatState) => {
    if (!character || actionInFlight.current) return false
    actionInFlight.current = true
    setActionError(null)
    setPending('combat')
    try {
      const updated = await api.updateCharacter(character.id, { combat_state_json: JSON.stringify(state) }, { revision: character.revision })
      setCharacter(updated)
      return true
    } catch {
      return false
    } finally {
      actionInFlight.current = false
      setPending(null)
    }
  }

  if (loading) return <p role="status" className="material-panel py-12 text-center text-muted-foreground">{t('charView.loading')}</p>
  if (!character) {
    return (
      <section className="material-panel engraved-frame p-8 text-center">
        <h1 className="mb-5 text-2xl font-bold">{t('charView.notFound')}</h1>
        <Link to="/characters" className="forge-button px-4"><ArrowLeft size={16} aria-hidden="true" />{t('charView.backToList')}</Link>
      </section>
    )
  }

  const activeCharacter = projectDruidCharacter(character)
  const activeSnapshot = activeCharacter.derived?.snapshot ?? parseJson<CharacterComputedSnapshot | null>(activeCharacter.computed_snapshot_json, null)
  const activeShape = readCombatForStats(character.combat_state_json).classState.druid.shape
  const abilities = activeCharacter.derived?.snapshot.abilityScores ?? {
    ...(activeSnapshot?.abilityScores ?? parseJson<Partial<Record<AbilityKey, number>>>(activeCharacter.ability_scores_json, {})),
    ...parseJson<Partial<Record<AbilityKey, number>>>(activeCharacter.custom_ability_scores_json, {}),
  }
  const abilityForm = polymorphFormFor(activeCharacter) ? 'polymorph'
    : activeShape && activeCharacter !== character ? 'wild-shape' : undefined
  const skills = activeSnapshot?.skillProficiencies
    ?? parseJson<string[]>(character.skill_prof_json, [])
  const savingThrows = activeSnapshot?.savingThrowProficiencies
    ?? parseJson<string[]>(character.saving_throw_prof_json, [])
  const armor = snapshot?.armorProficiencies
    ?? parseJson<string[]>(character.armor_prof_json, [])
  const weapons = snapshot?.weaponProficiencies
    ?? parseJson<string[]>(character.weapon_prof_json, [])
  const tools = snapshot?.toolProficiencies
    ?? parseJson<string[]>(character.tool_prof_json, [])
  const languages = snapshot?.languages
    ?? parseJson<string[]>(character.language_json, [])
  const expertise = snapshot?.skillExpertise ?? []
  const toolExpertise = snapshot?.toolExpertise ?? []
  const skillHalfProficiency = snapshot?.skillHalfProficiency ?? {}
  const skillBonusEntries = Object.entries(activeSnapshot?.skillBonuses ?? {})
  const spellSlots = parseJson<number[]>(
    character.spell_slots_total_json,
    snapshot?.spellSlots ?? [],
  )
  const spellSlotsUsed = parseJson<number[]>(character.spell_slots_used_json, [])
  const overrides = parseJson<Partial<Record<CharacterOverrideKey, number>>>(
    character.custom_overrides_json,
    {},
  )
  const ruleTraits = parseJson<{
    resistances?: string[]
    visions?: string[]
    capabilities?: string[]
    stats?: Record<string, { numeric?: number }>
  }>(character.custom_traits_json, {})
  const resistances = [...new Set([...(hasPsychicDefenses(activeCharacter)?['psychic']:[]),...(activeSnapshot?.resistances ?? ruleTraits.resistances ?? []), ...(activeUmbral(activeCharacter,readCombatForStats(character.combat_state_json))?UMBRAL_RESISTANCES:[])])]
  const visions = shadowVisions(activeCharacter, activeSnapshot?.visions ?? ruleTraits.visions ?? [])
  const capabilities = snapshot?.capabilities ?? ruleTraits.capabilities ?? []
  const isZh = i18n.resolvedLanguage?.startsWith('zh') ?? true
  const spellDcBonus = equipmentSpellSaveDcBonus(activeCharacter)
  const spellAbilities = new Set([
    ...(activeCharacter.derived?.snapshot.spellcastingStats ?? []).map(stat => stat.ability),
    ...[...activeCharacter.classes.map(entry => entry.spellcasting_ability), activeSnapshot?.spellcastingAbility]
      .filter((key): key is AbilityKey => ABILITY_KEYS.includes(key as AbilityKey)),
  ])
  const spellStats = (testId: string) => [...spellAbilities].map(key => {
    const { attackBonus, dc } = spellAbilityStatistics(activeCharacter, key, spellDcBonus)
    return <span key={key} data-testid={`${testId}-${key}`}>
      {t(`character.${key}`)} · {isZh ? '法术攻击' : 'Spell attack'} {signed(attackBonus)} · {isZh ? '法术豁免 DC' : 'Spell save DC'} {dc}
      {spellDcBonus > 0 && <small className="ml-1 text-muted-foreground">{isZh ? `（装备 +${spellDcBonus}）` : `(equipment +${spellDcBonus})`}</small>}
    </span>
  })
  const classes: CharacterRecord['classes'] = character.classes.length > 0 ? character.classes : [{
    class_id: character.class_id ?? '',
    subclass_id: character.subclass_id,
    level: character.level,
    hit_die_rolls: '[]',
    spellcasting_ability: null,
  }]
  function className(id: string) {
    const entry = classes.find(item => item.class_id === id)
    const enrichedName = isZh ? entry?.class_name_zh || entry?.class_name_en : entry?.class_name_en || entry?.class_name_zh
    const key = CLASS_TRANSLATION_KEYS[id]
    return enrichedName || (key ? t(key) : formatId(id))
  }
  const classLabel = classes
    .filter((entry) => entry.class_id)
    .map((entry) => {
      const subclassName = isZh
        ? entry.subclass_name_zh || entry.subclass_name_en
        : entry.subclass_name_en || entry.subclass_name_zh
      const subclass = entry.subclass_id
        ? ` / ${subclassName || formatId(entry.subclass_id)}`
        : ''
      return `${className(entry.class_id)}${subclass} Lv.${entry.level}`
    })
    .join(' · ') || '—'
  const spellsByLevel = new Map<number, typeof character.spells>()
  for (const spell of character.spells) {
    const level = spell.level ?? 0
    spellsByLevel.set(level, [...(spellsByLevel.get(level) ?? []), spell])
  }
  const hpValue = asPositiveInteger(hpAmount)
  const tempHpValue = asPositiveInteger(tempHpAmount)
  const damageBastion = damageOptions.bastion
  const damageWard = readCombatForStats(character.combat_state_json).classState.sorcerer.bastion
  const invalidDamageBastion = !!damageBastion && (!bastionDice.safeParse(damageBastion).success || !damageWard || damageWard.target !== 'self' || damageWard.id !== damageBastion.wardId || damageWard.remaining < damageBastion.count || (damageBastion.rolls !== undefined && damageBastion.rolls.length !== damageBastion.count))
  const lifeStatus = characterLifeStatus(activeCharacter.current_hp ?? activeCharacter.max_hp ?? 0, activeCharacter.death_save_failures, activeCharacter.life_status)
  const deathSaveDisabled = lifeStatus !== 'dying' || Boolean(pending) ||
    readCombatForStats(character.combat_state_json).classState.sorcerer.deathSave?.status === 'pending'
  const hpUnavailable = Boolean(pending) || lifeStatus === 'dead'
  const hpActionDisabled = !hpValue || hpUnavailable
  const relentlessRoll = damageOptions.relentlessRoll
  const damageDisabled = hpActionDisabled || invalidDamageBastion ||
    (relentlessRoll !== undefined && (!Number.isInteger(relentlessRoll) || relentlessRoll < 1 || relentlessRoll > 20))
  const takeDamage = async () => {
    if (!hpValue || damageDisabled) return
    const ok = await runAction({
      type: 'resolveClassAction',
      requestId: crypto.randomUUID(),
      expectedRevision: character.revision!,
      selection: { ...damageOptions, ability: 'receive-damage', amount: hpValue, critical: criticalDamage, relentless: damageOptions.relentless ?? true },
    })
    if (ok) setDamageOptions(previous => ({ ...previous, bastion: undefined }))
  }
  const pactSlotsTotal = snapshot?.pactSlots ?? 0
  const raceLabel = isZh
    ? character.race_name_zh || character.race_name_en
    : character.race_name_en || character.race_name_zh
  const subraceLabel = isZh
    ? character.subrace_name_zh || character.subrace_name_en
    : character.subrace_name_en || character.subrace_name_zh
  const backgroundLabel = isZh
    ? character.background_name_zh || character.background_name_en
    : character.background_name_en || character.background_name_zh
  const shownBackground = backgroundLabel
    || (character.background_id === 'custom' ? t('charView.customBackground') : null)
  const computedAbilityModifiers = activeSnapshot?.abilityModifiers
    ?? Object.fromEntries(ABILITY_KEYS.map((key) => [
      key,
      Math.floor(((abilities[key] ?? 10) - 10) / 2),
    ])) as Record<AbilityKey, number>
  const automaticTotalWeight = calculateTotalWeight(activeCharacter.inventory.map((item) => ({
    customWeight: item.custom_weight ?? item.weight ?? 0, quantity: item.quantity, isEquipped: item.is_equipped === 1,
  })), new Map())
  const automaticCarryingCapacity = effectiveCarryingCapacity(character,abilities.str ?? 10,activeShape ? 1 : capabilities.includes('weight-capacity-doubled') ? 2 : 1)
  const classIds = new Set(classes.map((entry) => entry.class_id))
  const featureIds = new Set(
    character.features
      .map((feature) => feature.feature_id?.toLowerCase())
      .filter((featureId): featureId is string => Boolean(featureId)),
  )
  const canRitualCast = ['artificer', 'bard', 'cleric', 'druid', 'wizard']
    .some((classId) => classIds.has(classId))
    || [...featureIds].some((featureId) => (
      featureId.includes('ritual-caster')
      || featureId.includes('book-of-ancient-secrets')
    ))
  const spellLocale = isZh ? 'zh' : 'en'
  const specialCastingNotices = getSpecialCastingNotices(character.features, spellLocale)
  const defaultStats: Record<CharacterOverrideKey, number | null> = character.derived?.defaults ?? {
    armorClass: snapshot?.armorClass ?? null, speed: snapshot?.speed ?? null,
    initiative: snapshot?.initiative ?? null, maxHp: snapshot?.maxHp ?? character.max_hp,
    proficiencyBonus: character.proficiency_bonus,
  }
  const combatStats = bardCombatStats(activeCharacter, readCombatForStats(character.combat_state_json))
  const fleshSwim=fleshSpeed(activeCharacter,readCombatForStats(character.combat_state_json),'swim');
  const originFlight = fleshSpeed(activeCharacter,readCombatForStats(character.combat_state_json),'flight') ?? divineFlightSpeed(activeCharacter, readCombatForStats(character.combat_state_json)) ?? dragonFlightSpeed(activeCharacter, readCombatForStats(character.combat_state_json)) ?? windSoulFlight(activeCharacter, readCombatForStats(character.combat_state_json));
  const surgeFlight = surgeFlightSpeed(activeCharacter,readCombatForStats(character.combat_state_json));
  const divineFlight = originFlight === null ? surgeFlight : surgeFlight === null ? originFlight : Math.max(originFlight,surgeFlight);
  const effectiveStats: Record<CharacterOverrideKey, number | null> = {
    armorClass: combatStats.armorClass,
    speed: combatStats.speed,
    initiative: activeShape ? activeSnapshot?.initiative ?? null : overrides.initiative ?? snapshot?.initiative ?? null,
    maxHp: activeCharacter.max_hp,
    proficiencyBonus: overrides.proficiencyBonus ?? character.custom_proficiency_bonus ?? snapshot?.proficiencyBonus ?? character.proficiency_bonus,
  }
  const pactSlotsRemaining = Math.max(0, pactSlotsTotal - character.pact_slots_used)

  const spellMethodLabel = (method: SpellCastingMethod): string => {
    switch (method.kind) {
      case 'cantrip': return t('charView.castWithoutSlot')
      case 'feature': return t('charView.castWithFeature')
      case 'regular': return t('charView.castWithRegularSlot', {
        remaining: method.remaining ?? 0,
        total: method.total ?? 0,
      })
      case 'pact': return t('charView.castWithPactSlot', {
        level: method.slotLevel ?? 0,
        remaining: method.remaining ?? 0,
        total: method.total ?? 0,
      })
      case 'ritual': return t('charView.castAsRitual')
    }
  }

  const handleCopy = async () => {
    if (actionInFlight.current) return
    actionInFlight.current = true
    setPending('copy')
    setActionError(null)
    try {
      const copy = await api.copyCharacter(character.id)
      navigate(`/characters/${copy.id}`)
    } catch {
      setActionError('charView.copyFailed')
    } finally {
      actionInFlight.current = false
      setPending(null)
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
      setActionError('charView.exportFailed')
    }
  }

  const handleDelete = async () => {
    setActionError(null)
    try {
      await api.deleteCharacter(character.id)
      navigate('/characters')
    } catch {
      setActionError('charView.deleteFailed')
    }
  }

  const saveOverride = (key: CharacterOverrideKey) => {
    if (!overrideValues[key].trim()) return
    const value = Number(overrideValues[key])
    if (!Number.isInteger(value)) return
    void runAction({ type: 'setOverride', key, value })
  }

  const savePortrait = async (portraitDataUrl: string | null) => {
    if (pending) return
    setActionError(null)
    setPending('portrait')
    try {
      const updated = await api.updateCharacter(character.id, {
        portrait_data_url: portraitDataUrl,
      })
      setCharacter(updated)
    } catch {
      setActionError('charView.portraitError')
    } finally {
      setPending(null)
    }
  }

  const handlePortraitFile = async (file: File | undefined) => {
    if (!file || pending) return
    try {
      const portraitDataUrl = await makePortraitDataUrl(file)
      await savePortrait(portraitDataUrl)
    } catch {
      setActionError('charView.portraitError')
    } finally {
      if (portraitInputRef.current) portraitInputRef.current.value = ''
    }
  }

  const tabs: Array<{ id: CharacterTab; label: string; icon: React.ReactNode }> = [
    { id: 'combat', label: t('charView.tabs.combat'), icon: <Swords aria-hidden="true" /> },
    { id: 'abilities', label: isZh ? '角色档案' : 'Profile', icon: <UserRound aria-hidden="true" /> },
    { id: 'spells', label: t('charView.tabs.spells'), icon: <Sparkles aria-hidden="true" /> },
    { id: 'equipment', label: isZh ? '背包' : 'Inventory', icon: <Backpack aria-hidden="true" /> },
    { id: 'features', label: t('charView.tabs.features'), icon: <BookOpen aria-hidden="true" /> },
  ]
  const tabCounts = { combat: undefined, spells: character.spells.length, equipment: character.inventory.length, features: character.features.length, abilities: undefined }
  const featureSourceLabel = (source: string | null): string => {
    if (!source) return t('charView.rules')
    if (source === 'feat') return t('charView.featureSource.feat')
    if (source.includes('background')) return t('charView.featureSource.background')
    const [sourceType, sourceId] = source.split(':')
    if (!sourceId) {
      if (sourceType === 'class') return isZh ? '职业' : 'Class'
      if (sourceType === 'subclass') return isZh ? '子职业' : 'Subclass'
      return formatId(source)
    }
    if (sourceType === 'class') {
      const cls = classes.find((entry) => entry.class_id === sourceId)
      const name = isZh ? cls?.class_name_zh || cls?.class_name_en : cls?.class_name_en || cls?.class_name_zh
      return t('charView.featureSource.class', { name: name || formatId(sourceId) })
    }
    if (sourceType === 'subclass') {
      const cls = classes.find((entry) => entry.subclass_id === sourceId)
      const name = isZh ? cls?.subclass_name_zh || cls?.subclass_name_en : cls?.subclass_name_en || cls?.subclass_name_zh
      return t('charView.featureSource.subclass', { name: name || formatId(sourceId) })
    }
    return formatId(source)
  }
  const localizedFeatureDescription = (feature: CharacterRecord['features'][number] | undefined): string => {
    if (!feature) return ''
    return isZh
      ? feature.description_zh || feature.description || feature.description_en || ''
      : feature.description_en || feature.description || feature.description_zh || ''
  }
  const pactMagicFeature = character.features.find((feature) => feature.feature_id === 'pact-magic')
  const searchSpells = character.spells.filter(spell => matchesCharacterSearch(spellQuery, spell.name_zh, spell.name_en, spell.spell_id, spell.desc_zh, spell.desc_en))
  const isPrepared = (spell: CharacterRecord['spells'][number]) => {
    const sources = castingSources(character, spell)
    return !!spell.is_always_prepared || ((spell.level ?? 0) > 0 && (
      (sources.includes('wizard') && isWizardPrepared(character, spell.spell_id)) ||
      (sources.includes('artificer') && isArtificerPrepared(character, spell.spell_id)) ||
      ((!sources.length || sources.some(source => source !== 'wizard' && source !== 'artificer')) && !!spell.is_prepared)
    ))
  }
  const matchesSpellFilter = (spell: CharacterRecord['spells'][number], filter: string) =>
    filter === 'all' || (filter === 'prepared' ? isPrepared(spell) : (spell.level ?? 0).toString() === filter)
  const levelLabels = [...spellsByLevel.keys()].sort((a, b) => a - b)
    .map(level => [String(level), level === 0 ? t('charView.cantrips') : t('charView.spellLevel', { level })])
  const spellOptions = [['all', isZh ? '全部' : 'All'], ['prepared', t('charView.prepared')], ...levelLabels]
    .map(([id, label]) => ({ id, label, count: searchSpells.filter(spell => matchesSpellFilter(spell, id)).length }))
  const visibleSpells = new Set(searchSpells.filter(spell => matchesSpellFilter(spell, spellFilter)))
  const searchFeatures = character.features.filter(feature => matchesCharacterSearch(featureQuery, feature.name, feature.name_zh, feature.name_en,
    feature.description, feature.description_zh, feature.description_en, featureSourceLabel(feature.source_type)))
  const featureOptions = ['all', 'class', 'subclass', 'background', 'feat', 'other'].map((id, index) => ({
    id, label: (isZh ? ['全部', '职业', '子职业', '背景', '专长', '其他'] : ['All', 'Class', 'Subclass', 'Background', 'Feat', 'Other'])[index],
    count: searchFeatures.filter(feature => id === 'all' || featureSourceGroup(feature.source_type) === id).length,
  }))
  const visibleFeatures = new Set(searchFeatures.filter(feature => featureFilter === 'all' || featureSourceGroup(feature.source_type) === featureFilter))

  return (
    <div className="character-console-v3" data-combat-sheet={activeTab === 'combat' || undefined}>
      <header data-testid="character-sheet-header" className="v3-sheet-heading">
        <Link to="/characters" aria-label={t('charView.backToList')} className="v3-small-button v3-back"><ArrowLeft size={19} /></Link>
        <div className="v3-avatar" aria-hidden="true">{character.portrait_data_url ? <img src={character.portrait_data_url} alt="" /> : characterInitials(character.name)}</div>
        <div className="v3-identity"><h1>{character.name}</h1><p>{classLabel}</p></div>
        <button type="button" className="v3-small-button v3-rest-shortcut"
          onClick={() => openCombatPanel('combat-rest')}><Moon size={15} aria-hidden="true" />{isZh ? '休息' : 'Rest'}</button>
      </header>

      {actionError && <p role="alert" className="border border-danger-edge bg-danger-surface p-3 text-sm text-destructive">{t(actionError)}</p>}

      {activeShape && <p role="status" data-testid="form-banner" className="rounded border border-border bg-recess px-4 py-3 text-sm"><strong>{isZh ? activeShape.form.name : activeShape.form.nameEn}</strong> · {isZh ? '正在显示形态数值；本体生命' : 'Showing active form statistics; original HP'} {character.current_hp}/{character.max_hp}</p>}

      <div ref={combatHeaderRef} className="v3-console-header sticky top-[4.375rem] z-20">
      <nav className="v3-tabbar" aria-label={t('charView.sheetNavigation')}>
        <div role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              id={`character-tab-${tab.id}`}
              data-testid={`character-tab-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={activeTab === tab.id}
              tabIndex={activeTab === tab.id ? 0 : -1}
              aria-controls={`character-panel-${tab.id}`}
              className="v3-tab"
              onClick={() => switchTab(tab.id)}
              onKeyDown={(event) => {
                const index = tabs.findIndex((item) => item.id === tab.id)
                const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
                  : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
                    : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null
                if (next === null) return
                event.preventDefault()
                switchTab(tabs[next].id)
                document.getElementById(`character-tab-${tabs[next].id}`)?.focus()
              }}
            >
              <span className="v3-tab-icon" aria-hidden="true">{tab.icon}</span>
              {tab.label}
              {tabCounts[tab.id] !== undefined && <small>{tabCounts[tab.id]}</small>}
            </button>
          ))}
        </div>
        <button type="button" className="v3-lookup-trigger" data-testid="open-rule-lookup" aria-keyshortcuts="/ Control+k Meta+k"
          onClick={() => setLookup(true)}><BookOpen size={17} aria-hidden="true" />{isZh ? '规则速查' : 'Rules lookup'}<kbd>/</kbd></button>
      </nav>
      <div className="v3-status">
        <CombatOverview character={activeCharacter} state={readCombatForStats(character.combat_state_json)} zh={isZh}
          vitals={{ hp: activeCharacter.current_hp ?? 0, maxHp: effectiveStats.maxHp, tempHp: character.temp_hp, armorClass: effectiveStats.armorClass, initiative: effectiveStats.initiative, speed: effectiveStats.speed, speedDetail: [...(divineFlight === null ? [] : [`${isZh ? '飞行' : 'Fly'} ${divineFlight} ft`]), ...(fleshSwim === null ? [] : [`${isZh ? '游泳' : 'Swim'} ${fleshSwim} ft`])].join(' · '), lifeStatus: t(`charView.life.${lifeStatus}`) }}
          onNavigate={openCombatPanel} onInitiative={() => setInitiativeOpen(true)}
          healthActions={activeTab === 'combat' && <div className="v3-hp-actions" role="group" aria-label={t('charView.hitPoints')}>
            <input data-testid="hp-amount" type="number" min={1} inputMode="numeric" value={hpAmount}
              onChange={event => setHpAmount(event.target.value)} disabled={Boolean(pending)} aria-label={t('charView.amount')} />
            <button type="button" data-testid="take-damage" className="v3-hp-damage" aria-label={t('charView.takeDamage')}
              disabled={damageDisabled} onClick={() => void takeDamage()}><Minus size={16} aria-hidden="true" />{isZh ? '伤害' : 'Damage'}</button>
            <button type="button" data-testid="heal" className="v3-hp-heal" disabled={hpActionDisabled}
              onClick={() => hpValue && void runAction({ type: 'heal', amount: hpValue })}><Plus size={16} aria-hidden="true" />{t('charView.heal')}</button>
          </div>}
          tempHpActions={<>
            <input data-testid="temp-hp-amount" type="number" min={1} inputMode="numeric" value={tempHpAmount}
              onChange={event => setTempHpAmount(event.target.value)} disabled={hpUnavailable}
              aria-label={isZh ? '新增临时生命值' : 'Temporary HP to gain'} placeholder="0" />
            <button type="button" data-testid="gain-temp-hp" disabled={!tempHpValue || hpUnavailable}
              aria-label={t('charView.gainTempHp')} title={t('charView.gainTempHp')}
              onClick={() => tempHpValue && void runAction({ type: 'gainTempHp', amount: tempHpValue, replace: replaceTempHp })}><Plus size={16} aria-hidden="true" /></button>
            <button type="button" data-testid="clear-temp-hp" disabled={Boolean(pending) || character.temp_hp === 0}
              aria-label={t('charView.clearTempHp')} title={t('charView.clearTempHp')}
              onClick={() => void runAction({ type: 'clearTempHp' })}><X size={15} aria-hidden="true" /></button>
          </>}
          saves={<SavingThrowStrip character={activeCharacter} busy={Boolean(pending)} zh={isZh} active={activeTab === 'combat'} onAction={runAction} onMore={() => openCombatPanel('combat-saves')} />} />
      </div>
      </div>
      <header data-testid="character-profile" hidden={activeTab !== 'abilities'} className="v3-profile material-panel p-3 sm:p-4">
        <div className="grid grid-cols-[minmax(5.5rem,8rem)_minmax(0,1fr)] gap-3 sm:gap-5 lg:grid-cols-[8rem_minmax(0,1fr)_auto]">
          <div className="group relative aspect-square w-full self-start overflow-hidden border border-frame bg-raised">
            {character.portrait_data_url ? (
              <img
                data-testid="character-portrait"
                src={character.portrait_data_url}
                alt={t('charView.portraitAlt', { name: character.name })}
                className="size-full object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center bg-raised pb-9 text-brass">
                <span className="text-4xl font-semibold tracking-[-0.08em]">{characterInitials(character.name)}</span>
              </div>
            )}
            <button
              data-testid="portrait-upload"
              type="button"
              disabled={Boolean(pending)}
              className="absolute inset-x-0 bottom-0 flex min-h-11 items-center justify-center gap-1 bg-recess/95 px-1 text-xs font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50"
              aria-label={t('charView.customizePortrait')}
              onClick={() => portraitInputRef.current?.click()}
            >
              <Camera className="size-4" aria-hidden="true" />
              {pending === 'portrait' ? t('charView.portraitSaving') : (isZh ? '换头像' : 'Portrait')}
            </button>
            <input
              ref={portraitInputRef}
              data-testid="portrait-input"
              className="sr-only"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => void handlePortraitFile(event.target.files?.[0])}
            />
          </div>

          <div className="min-w-0 self-center">
            <p className="text-base font-medium text-secondary-foreground">
              {raceLabel || (character.race_id ? formatId(character.race_id) : '—')}
              {subraceLabel && ` / ${subraceLabel}`} · {classLabel}
              {character.background_id && ` · ${shownBackground || formatId(character.background_id)}`}
            </p>
            {character.player_name && <p className="mt-1 text-sm text-muted-foreground">{t('charView.player')}: {character.player_name}</p>}
            {character.portrait_data_url && (
              <button
                type="button"
                disabled={Boolean(pending)}
                className="mt-1 min-h-11 text-xs font-semibold text-muted-foreground underline decoration-frame underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => void savePortrait(null)}
              >
                {t('charView.removePortrait')}
              </button>
            )}
          </div>

          <div className="col-span-full min-w-0 space-y-2 lg:col-span-1">
            <Link className="forge-button forge-button--primary px-4" to={`/characters/${character.id}/edit?step=class`}><Pencil className="size-4" aria-hidden="true" />{t('charView.editLevel')}</Link>
            <details>
              <summary className="v3-disclosure">{isZh ? '角色管理' : 'Manage character'}</summary>
              <div className="flex flex-wrap gap-2 text-sm">
                <button className="forge-button px-3" disabled={Boolean(pending)} onClick={handleCopy}><Copy className="size-4" aria-hidden="true" />{t('charView.copy')}</button>
                <button className="forge-button px-3" disabled={Boolean(pending)} onClick={handleExport}><Download className="size-4" aria-hidden="true" />{t('charView.export')}</button>
                <ConfirmAction
                  trigger={<button type="button" disabled={Boolean(pending)} className="forge-button forge-button--danger px-3"><Trash2 className="size-4" aria-hidden="true" />{t('actions.delete')}</button>}
                  title={character.name}
                  description={t('charView.deleteConfirm', { name: character.name })}
                  actionLabel={t('actions.delete')}
                  onConfirm={handleDelete}
                />
              </div>
            </details>
          </div>
        </div>
      </header>

      {initiativeOpen && <QuickInitiative character={activeCharacter} zh={isZh} busy={Boolean(pending)} onAction={runAction}
        onClose={() => setInitiativeOpen(false)} onOpenRest={() => {
          setInitiativeOpen(false)
          openCombatPanel('combat-rest')
        }} />}
      {lookup && <RulesLookup zh={isZh} onClose={() => setLookup(false)} />}

      <InfusionReviewControls character={character} zh={isZh} busy={Boolean(pending)} onBusy={value => setPending(value ? 'infusion-repair' : null)} onSaved={setCharacter}/>

      {activeTab === 'abilities' && <Section title={t('charView.abilityScores')} panelId="character-panel-abilities">
        <ProfileAbilityScores key={character.id} character={character} scores={abilities} form={abilityForm}
          zh={isZh} abilityName={key => t(`character.${key}`)} className={className} />
        {spellAbilities.size > 0 && <div className="mt-3 flex flex-wrap gap-3 text-sm">{spellStats('ability-spell-stats')}</div>}
      </Section>}

      {visited.includes('combat') && <div hidden={activeTab !== 'combat'}>
      <CombatBoard key={character.id} active={activeTab === 'combat'} navigationTarget={combatNavigation}
        onInitiative={() => setInitiativeOpen(true)} onReincarnation={runReincarnation} character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction} onSave={saveCombatState} actionError={actionError ? t(actionError) : undefined}

        damageSettings={<div className="rounded border border-border bg-muted/20 px-3 pb-3">
          <DamageModifiers character={activeCharacter} zh={isZh} options={damageOptions} onChange={setDamageOptions} />
          <div className="flex flex-wrap gap-4 text-sm">
            <label><input data-testid="critical-damage" type="checkbox" checked={criticalDamage} onChange={(event) => setCriticalDamage(event.target.checked)} /> {t('charView.criticalDamage')}</label>
            <label><input type="checkbox" checked={replaceTempHp} onChange={(event) => setReplaceTempHp(event.target.checked)} /> {t('charView.replaceTempHp')}</label>
          </div>
        </div>}
        deathSaves={lifeStatus !== 'alive' && <section className="v3-dock-card space-y-2" data-testid="death-saves" aria-labelledby="death-saves-title">
          <header>
            <h2 id="death-saves-title"><HeartPulse size={16} aria-hidden="true" />{t('charView.deathSaves')}</h2>
            <span className="text-sm font-semibold">{t(`charView.life.${lifeStatus}`)}</span>
          </header>
          {lifeStatus === 'dead' ? <div className="flex flex-wrap items-center gap-2">
            <input className="min-h-11 w-24 rounded border border-border bg-background px-2 text-sm" type="number" min={1}
              inputMode="numeric" value={hpAmount} onChange={event => setHpAmount(event.target.value)}
              disabled={Boolean(pending)} aria-label={isZh ? '复活时的生命值' : 'Revival HP'} />
            <ConfirmAction
              trigger={<button type="button" data-testid="revive" className="forge-button forge-button--primary px-3"
                disabled={!hpValue || hpValue > (character.max_hp ?? 0) || Boolean(pending)}>{t('charView.revive')}</button>}
              title={t('charView.revive')}
              description={t('charView.reviveConfirm')}
              actionLabel={t('charView.revive')}
              tone="default"
              onConfirm={async () => { if (hpValue) await runAction({ type: 'revive', hitPoints: hpValue }) }}
            />
          </div> : <>
            <FavoredDeathControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction} />
            <p className="mb-2 text-sm text-muted-foreground">
              {t('charView.successes')}: {character.death_save_successes}/3 · {t('charView.failures')}: {character.death_save_failures}/3
            </p>
            <div className="flex flex-wrap gap-2">
              <ActionButton disabled={deathSaveDisabled} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'success' })}>{t('charView.saveSuccess')}</ActionButton>
              <ActionButton disabled={deathSaveDisabled} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'failure' })}>{t('charView.saveFailure')}</ActionButton>
              <ActionButton disabled={deathSaveDisabled} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'criticalSuccess' })}>{t('charView.criticalSuccess')}</ActionButton>
              <ActionButton disabled={deathSaveDisabled} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'criticalFailure' })}>{t('charView.criticalFailure')}</ActionButton>
              <ActionButton disabled={Boolean(pending)} onClick={() => void runAction({ type: 'resetDeathSaves' })}>{t('charView.reset')}</ActionButton>
              <ActionButton testId="stabilize" disabled={lifeStatus !== 'dying' || Boolean(pending)} onClick={() => void runAction({ type: 'stabilize' })}>{t('charView.stabilize')}</ActionButton>
            </div>
          </>}
          <p className="mt-2 text-xs text-muted-foreground">{t('charView.lifeHint')}</p>
        </section>}
        rest={<CharacterRestControls character={character} busy={Boolean(pending)} applyAction={applyAction} error={actionError ? t(actionError) : undefined}
          onPrepare={character.spells.some(spell => (spell.level ?? 0) > 0 && !spell.is_always_prepared &&
            (wizardBookSpell(character, spell.spell_id) || castingSources(character, spell).includes('artificer'))) ? openSpellManagement : undefined} />}
      />
      </div>}

      {activeTab === 'abilities' && <Section title={t('charView.proficiencies')} icon={<Shield />}>
        {skillBonusEntries.length > 0 && (
          <div className="mb-4 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {skillBonusEntries.map(([skillId, bonus]) => {
              const state = expertise.includes(skillId)
                ? t('charView.proficiencyState.expertise')
                : skills.includes(skillId)
                  ? t('charView.proficiencyState.proficient')
                  : skillHalfProficiency[skillId]
                    ? t('charView.proficiencyState.half')
                    : t('charView.proficiencyState.none')
              const ability = SKILL_ABILITIES[skillId]
              const standardSkill = skillId in checkSkillInfo ? skillId as keyof typeof checkSkillInfo : null
              const label = isZh ? SKILL_LABELS[skillId] ?? formatId(skillId) : formatId(skillId)
              const Row = standardSkill ? 'button' : 'div'
              return (
                <Row
                  key={skillId}
                  data-testid={`skill-${skillId}`}
                  className="flex min-h-11 items-center justify-between rounded border border-border px-2.5 py-1.5 text-start text-sm hover:border-frame hover:bg-accent"
                  type={standardSkill ? 'button' : undefined}
                  aria-label={standardSkill ? (isZh ? `掷${label}检定` : `Roll ${label} check`) : undefined}
                  onClick={standardSkill ? () => openCombatPanel('ability-checks', { check: standardSkill }) : undefined}
                >
                  <span>
                    {label}
                    {ability && <small className="ml-1.5 text-[11px] font-semibold text-muted-foreground">({t(`character.${ability}`)})</small>}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{state}</span>
                    <strong className="font-mono">{signed(bonus)}</strong>
                    {standardSkill && <Dices className="size-3.5 shrink-0 text-brass" aria-hidden="true" />}
                  </span>
                </Row>
              )
            })}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {skillBonusEntries.length === 0 && (
            <LabeledTags label={t('charView.skills')} values={skills} empty={t('charView.none')} />
          )}
          <div><h3 className="mb-2 text-sm font-medium">{t('charView.savingThrows')}</h3><div className="flex flex-wrap gap-2">{ABILITY_KEYS.map((key) => <span key={key} data-testid={`save-${key}`} className="rounded border border-border px-2 py-1 text-sm">{t(`character.${key}`)} {signed(activeShape ? combatSaveBonus(activeCharacter, key) : computedAbilityModifiers[key] + (savingThrows.includes(key) ? effectiveStats.proficiencyBonus ?? 0 : 0))}</span>)}</div></div>
          <LabeledTags label={t('charView.armor')} values={armor} empty={t('charView.none')} />
          <LabeledTags label={t('charView.weapons')} values={weapons} empty={t('charView.none')} />
          <LabeledToolTags
            label={t('charView.tools')}
            values={tools}
            expertise={toolExpertise}
            empty={t('charView.none')}
          />
          <LabeledTags label={t('charView.languages')} values={languages} empty={t('charView.none')} />
        </div>
      </Section>}

      {activeTab === 'abilities' && (resistances.length > 0 || visions.length > 0 || capabilities.length > 0) && (
        <Section title={t('charView.ruleCapabilities')}>
          <div className="grid gap-4 sm:grid-cols-3">
            <LabeledTags label={t('charView.resistances')} values={resistances} empty={t('charView.none')} />
            <LabeledTags label={t('charView.visions')} values={visions} empty={t('charView.none')} />
            <LabeledTags label={t('charView.capabilityTags')} values={capabilities} empty={t('charView.none')} />
          </div>
        </Section>
      )}





      {visited.includes('features') && <div hidden={activeTab !== 'features'}><Section title={t('charView.featuresCount', { count: character.features.length })} icon={<BookOpen />} panelId="character-panel-features">
        <CharacterFilters label={isZh ? '搜索特性' : 'Search features'} query={featureQuery} onQuery={setFeatureQuery} options={featureOptions}
          selected={featureFilter} onSelect={setFeatureFilter} />
        {character.features.length > 0 ? (
          <div className="grid items-start gap-3 md:grid-cols-2">
            {character.features.map((feature, index) => {
              const featureName = isZh
                ? feature.name_zh || feature.name
                : feature.name_en || feature.name
              const featureDescription = isZh
                ? feature.description_zh || feature.description
                : feature.description_en || feature.description
              return (
              <details key={`${feature.feature_id}-${index}`} hidden={!visibleFeatures.has(feature)} className="v3-sheet-card group border border-border bg-card">
                <summary className="flex min-h-16 cursor-pointer list-none items-start justify-between gap-3 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <div>
                    <h3 className="font-semibold leading-6">{featureName || formatId(feature.feature_id ?? t('charView.unknown'))}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{featureSourceLabel(feature.source_type)}</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    {feature.level_gained ? <strong className="border border-border bg-background px-2 py-1 text-foreground">Lv.{feature.level_gained}</strong> : null}
                    {featureDescription ? t('charView.openDetails') : null}
                  </span>
                </summary>
                {featureDescription && (
                  <div className="border-t border-border px-4 py-3">
                    <FeatureDescriptionContent
                      description={featureDescription}
                      featureId={feature.feature_id ?? ''}
                      locale={spellLocale}
                      caption={featureName || formatId(feature.feature_id ?? t('charView.unknown'))}
                    />
                  </div>
                )}
              </details>
              )
            })}
          </div>
        ) : <p className="v3-empty">{t('charView.noFeatures')}</p>}
        {character.features.length > 0 && !visibleFeatures.size && <p className="v3-empty">{isZh ? '没有匹配的特性。' : 'No matching features.'}</p>}
      </Section></div>}

      {visited.includes('spells') && <div hidden={activeTab !== 'spells'}>
        <Section title={t('charView.spellsCount', { count: character.spells.length })} icon={<Sparkles />} panelId="character-panel-spells">
          <CharacterFilters label={isZh ? '搜索法术' : 'Search spells'} query={spellQuery} onQuery={setSpellQuery} options={spellOptions}
            selected={spellFilter} onSelect={setSpellFilter} />
          {(pactSlotsTotal > 0 || specialCastingNotices.length > 0) && (
            <details data-testid="spellcasting-overview" className="group mb-5 border border-border bg-recess">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 transition-colors hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:bg-background">
                <h3 className="font-semibold">{t('charView.castingMethods')}</h3>
                <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <span className="group-open:hidden">{t('charView.showFeature')}</span>
                  <span className="hidden group-open:inline">{t('charView.hideFeature')}</span>
                  <ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true" />
                </span>
              </summary>
              <div className="border-t border-border px-4 pb-4">
                  {pactSlotsTotal > 0 && (
                    <div data-testid="spell-feature-pact-magic" className="grid gap-2 border-b border-border px-2 py-3 md:grid-cols-[minmax(12rem,0.36fr)_minmax(0,1fr)] md:gap-6">
                        <div className="min-w-0">
                          <strong className="block text-sm">{t('charView.pactMagic')}</strong>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {t('charView.pactSlotSummary', {
                              level: snapshot?.pactLevel ?? 0,
                              remaining: pactSlotsRemaining,
                              total: pactSlotsTotal,
                            })}
                          </span>
                        </div>
                        <FeatureDescriptionContent
                          description={localizedFeatureDescription(pactMagicFeature) || t('charView.pactMagicHint', {
                            level: snapshot?.pactLevel ?? 0,
                            remaining: pactSlotsRemaining,
                            total: pactSlotsTotal,
                          })}
                          featureId={pactMagicFeature?.feature_id ?? 'pact-magic'}
                          locale={spellLocale}
                          caption={t('charView.pactMagic')}
                        />
                    </div>
                  )}
                  {specialCastingNotices.map((notice) => {
                    const feature = character.features.find((entry) => entry.feature_id === notice.id)
                    const description = localizedFeatureDescription(feature)
                      || (spellLocale === 'zh' ? notice.descriptionZh : notice.descriptionEn)
                    return (
                      <div key={notice.id} data-testid={`spell-feature-${notice.id}`} className="grid gap-2 border-b border-border px-2 py-3 last:border-b-0 md:grid-cols-[minmax(12rem,0.36fr)_minmax(0,1fr)] md:gap-6">
                          <div className="min-w-0">
                            <strong className="block text-sm">{spellLocale === 'zh' ? notice.nameZh : notice.nameEn}</strong>
                            {feature?.source_type && (
                              <span className="mt-0.5 block text-xs text-muted-foreground">{featureSourceLabel(feature.source_type)}</span>
                            )}
                          </div>
                        <FeatureDescriptionContent
                          description={description}
                          featureId={notice.id}
                          locale={spellLocale}
                          caption={spellLocale === 'zh' ? notice.nameZh : notice.nameEn}
                        />
                      </div>
                    )
                  })}
              </div>
            </details>
          )}
          <details id="spell-management" open={spellManagementOpen} onToggle={event => setSpellManagementOpen(event.currentTarget.open)} className="v3-spell-management">
            <summary className="v3-disclosure">{isZh ? '准备、学习与仪式' : 'Preparation, learning & rituals'}</summary>
            <div className="v3-spell-management-body space-y-3">
            <ArtificerCantripControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            <PsionicLearningControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            <PsionicLearningControls clockwork character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            <SorcererLearningPanel character={character} zh={isZh} busy={Boolean(pending)} onBusy={value => setPending(value ? 'sorcerer-learning-repair' : null)} onSaved={setCharacter}/>
            <ArtificerPreparationControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction} shortcut={prepShortcut?.source === 'artificer' ? prepShortcut : undefined}/>
            <WizardPreparationControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction} shortcut={prepShortcut?.source === 'wizard' ? prepShortcut : undefined}/>
            <ArtificerRitualControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            <WizardRitualControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            </div>
          </details>
          <div className="space-y-5">
            {[...spellsByLevel.entries()].sort(([a], [b]) => a - b).map(([level, spells]) => (
              <div key={level} hidden={!spells.some(spell => visibleSpells.has(spell))}>
                <h3 className="v3-level-heading">{level === 0 ? t('charView.cantrips') : t('charView.spellLevel', { level })} <small>{spells.filter(spell => visibleSpells.has(spell)).length}</small></h3>
                <div className="grid items-start gap-2 md:grid-cols-2">
                  {spells.map((spell) => {
                    const castingMethods = getSpellCastingMethods({
                      spellLevel: spell.level ?? 0,
                      regularSlots: spellSlots,
                      regularSlotsUsed: spellSlotsUsed,
                      pactSlotsTotal,
                      pactSlotsUsed: character.pact_slots_used,
                      pactLevel: snapshot?.pactLevel ?? 0,
                      ritual: spell.ritual === 1,
                      canRitualCast,
                      allowSpellSlots: spell.casting_origin !== 'feature'
                        || Boolean(spell.spellcasting_source),
                      featureCasting: spell.casting_origin === 'feature'
                        && !spell.spellcasting_source,
                    })
                    const wizardSource = castingSources(character,spell).includes('wizard') && (spell.level ?? 0) > 0
                    const basePreparedLabel = wizardSource
                      ? isSignatureSpell(character,spell.spell_id) || spell.is_always_prepared === 1 ? t('charView.alwaysPrepared') : isWizardPrepared(character,spell.spell_id) ? t('charView.prepared') : (isZh ? '未准备' : 'Not prepared')
                      : spell.spellcasting_source === 'artificer' ? artificerAlwaysPrepared(character).includes(spell.spell_id) ? t('charView.alwaysPrepared') : isArtificerPrepared(character,spell.spell_id) ? t('charView.prepared') : (isZh ? '未准备' : 'Not prepared')
                      : spell.is_always_prepared === 1 ? t('charView.alwaysPrepared') : spell.is_prepared === 1 ? t('charView.prepared') : t('charView.openDetails')
                    const preparedLabel = spell.level === 0 && spell.spellcasting_source === 'artificer' ? (knowsArtificerCantrip(character,spell.spell_id) ? (isZh ? '奇械师已知戏法' : 'Known artificer cantrip') : (isZh ? '当前未掌握此奇械师戏法' : 'Not currently known as an artificer')) : (spell.level ?? 0) > 0 && castingSources(character,spell).includes('artificer') ? `${isZh ? '奇械师' : 'Artificer'}：${artificerAlwaysPrepared(character).includes(spell.spell_id) ? t('charView.alwaysPrepared') : isArtificerPrepared(character,spell.spell_id) ? t('charView.prepared') : (isZh ? '未准备' : 'Not prepared')}${wizardSource ? ` · ${isZh ? '法师' : 'Wizard'}：${basePreparedLabel}` : ''}` : basePreparedLabel
                    const specialMethods = combatSpellMethods(character, spell.spell_id, level)
                      .filter(slot => slot.created || slot.psionicSorcery || slot.shadowDarkness)
                      .filter(slot => level > 0 && (slot.psionicSorcery || slot.shadowDarkness || castingMethods.some(method => method.kind === 'regular')))
                    const methodLabels=[...castingMethods.map(spellMethodLabel),
                      ...specialMethods.map(slot => `${combatSlotLabel(slot, isZh)}${slot.created ? (isZh ? ` ${slot.level}环` : ` L${slot.level}`) : ''} ${combatSlotAvailability(slot, isZh)}`),
                      ...wizardCastOptions(character,spell.spell_id).map(option=>option.mode==='mastery'?(isZh?'法术精通（免位）':'Spell Mastery (no slot)'):(isZh?'招牌法术（免位）':'Signature Spells (no slot)'))]
                    const prepSources = [
                      ...(wizardSource && !spell.is_always_prepared && !isSignatureSpell(character, spell.spell_id) && wizardBookSpell(character, spell.spell_id) ? ['wizard' as const] : []),
                      ...(level > 0 && castingSources(character, spell).includes('artificer') && !artificerAlwaysPrepared(character).includes(spell.spell_id) ? ['artificer' as const] : []),
                    ]
                    return (
                    <article key={spell.spell_id} hidden={!visibleSpells.has(spell)} className="v3-sheet-card border border-border bg-card">
                    <details className="group">
                      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                        <span className="min-w-0" title={spell.name_en}>
                          <span className="block font-semibold">
                            {(isZh ? spell.name_zh || spell.name_en : spell.name_en || spell.name_zh) || formatId(spell.spell_id)}
                          </span>
                          <span data-testid={`spell-methods-${spell.spell_id}`} className="mt-0.5 block text-xs font-normal leading-5 text-muted-foreground">
                            <span className="font-semibold text-foreground/75">{t('charView.castUsing')}</span>{' '}
                            {methodLabels.length > 0
                              ? methodLabels.join(` ${t('charView.methodSeparator')} `)
                              : t('charView.noMatchingCastingMethod')}
                          </span>
                        </span>
                        <span data-testid={`spell-preparation-${spell.spell_id}`} className="shrink-0 text-xs text-muted-foreground">
                          {wizardSource && castingSources(character,spell).length > 1 ? (isZh ? '法师：' : 'Wizard: ') : ''}{preparedLabel}
                        </span>
                      </summary>
                      <div className="border-t border-border px-3 py-3">
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-muted-foreground sm:grid-cols-4">
                          {spell.casting_time && <div><dt className="font-semibold text-foreground">{t('charView.castingTime')}</dt><dd>{localizeSpellCastingTime(spell.casting_time, spellLocale)}</dd></div>}
                          {spell.range && <div><dt className="font-semibold text-foreground">{t('charView.range')}</dt><dd>{localizeSpellRange(spell.range, spellLocale)}</dd></div>}
                          {spell.components && <div><dt className="font-semibold text-foreground">{t('charView.components')}</dt><dd>{localizeSpellComponents(spell.components, spellLocale)}</dd></div>}
                          {spell.duration && <div><dt className="font-semibold text-foreground">{t('charView.duration')}</dt><dd>{localizeSpellDuration(spell.duration, spellLocale)}</dd></div>}
                        </dl>
                        {(spell.desc_zh || spell.desc_en) && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-muted-foreground">{isZh ? spell.desc_zh || spell.desc_en : spell.desc_en || spell.desc_zh}</p>}
                      </div>
                    </details>
                    <div className="flex flex-wrap gap-2 border-t border-border px-3 py-2">
                      {!unavailableArtificerCantrip(character, spell) && <button type="button" className="v3-small-button v3-primary"
                        data-testid={`spellbook-use-${spell.spell_id}`} disabled={Boolean(pending)}
                        onClick={() => openCombatPanel('combat-inspector', { actionId: `spell:${spell.spell_id}` })}>
                        {isPrepared(spell) ? (isZh ? '施放' : 'Cast') : (isZh ? '施放选项' : 'Cast options')}
                      </button>}
                      {prepSources.map(source => <button type="button" key={source} className="v3-small-button" disabled={Boolean(pending)}
                        onClick={() => {
                          openSpellManagement()
                          setPrepShortcut(previous => ({ spellId: spell.spell_id, source, sequence: (previous?.sequence ?? 0) + 1 }))
                        }}>
                        {source === 'wizard' ? (isZh ? '调整法师准备' : 'Adjust wizard prep') : (isZh ? '调整奇械师准备' : 'Adjust artificer prep')}
                      </button>)}
                    </div>
                    </article>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
          {character.spells.length === 0 && <p className="v3-empty">{t('charView.noSpells')}</p>}
          {character.spells.length > 0 && !visibleSpells.size && <p className="v3-empty">{isZh ? '没有匹配的法术。' : 'No matching spells.'}</p>}
        </Section>
      </div>}

      {visited.includes('equipment') && <div hidden={activeTab !== 'equipment'} className="space-y-4"><Section title={`${isZh ? '背包' : 'Inventory'} (${character.inventory.length})`} icon={<Backpack />} panelId="character-panel-equipment">
        <div className="v3-weight" data-overload={automaticCarryingCapacity !== null && automaticTotalWeight > automaticCarryingCapacity || undefined}>
          <p data-testid="inventory-weight-summary"><strong>{isZh ? '负重' : 'Carrying weight'}</strong> {automaticTotalWeight} / {automaticCarryingCapacity ?? '?'} lb
            {automaticCarryingCapacity !== null && automaticTotalWeight > automaticCarryingCapacity && (isZh ? ' · 超出承载能力' : ' · Over carrying capacity')}</p>
          {automaticCarryingCapacity !== null && automaticCarryingCapacity > 0 && <meter aria-label={isZh ? '负重比例' : 'Carrying capacity used'}
            value={Math.min(automaticTotalWeight, automaticCarryingCapacity)} max={automaticCarryingCapacity} />}
        </div>
        <CharacterInventoryControls key={character.id} character={character} busy={Boolean(pending)} onAction={runAction} />
      </Section>
      <Section title={t('charView.currency')}>
        <CharacterCurrencyControls character={character} busy={Boolean(pending)} onAction={runAction} />
      </Section></div>}

      {activeTab === 'abilities' && <details className="material-panel px-4 py-2" data-testid="character-overrides">
        <summary className="v3-disclosure"><SlidersHorizontal size={16} aria-hidden="true" />{t('charView.customOverrides')}</summary>
        <div className="grid gap-3 pb-2 sm:grid-cols-2">
          {OVERRIDE_KEYS.map((key) => (
            <div key={key} className="rounded border border-border p-3 text-sm" data-testid={`override-panel-${key}`}>
              <p className="mb-2 font-medium">{activeShape && (isZh ? "编辑本体 · " : "Edit original form · ")}{t(`charView.override.${key}`)} · {isZh ? '规则默认' : 'Rule default'}: {defaultStats[key] ?? '—'} · {isZh ? '有效值' : 'Effective'}: {effectiveStats[key] ?? '—'} {(key in overrides || (key === 'proficiencyBonus' && character.custom_proficiency_bonus != null)) ? (isZh ? '· 自定义' : '· Custom') : ''}</p>
              <div className="flex gap-2">
                <input data-testid={`override-${key}`} className="w-24 rounded border border-border bg-background px-2 py-1 text-sm" type="number" value={overrideValues[key]} onChange={(event) => setOverrideValues((current) => ({ ...current, [key]: event.target.value }))} />
                <ActionButton testId={`save-override-${key}`} onClick={() => saveOverride(key)}>{t('charView.apply')}</ActionButton>
                <ActionButton testId={`reset-override-${key}`} disabled={Boolean(pending) || !(key in overrides) && !(key === 'proficiencyBonus' && character.custom_proficiency_bonus != null)} onClick={() => void runAction({ type: 'resetOverride', key })}>{t('charView.restoreDefault')}</ActionButton>
              </div>
            </div>
          ))}
        </div>
      </details>}

      {activeTab === 'abilities' && character.notes && <Section title={t('charView.notes')}><p className="whitespace-pre-wrap text-sm text-muted-foreground">{character.notes}</p></Section>}
      {character.derived_error && <p role="alert" className="text-sm text-warning">{isZh ? '规则计算暂不可用，当前显示已保存的数值。请刷新重试。' : 'Rules are temporarily unavailable. Showing saved values; refresh to retry.'}</p>}

      {activeTab === 'abilities' && snapshot && (snapshot.warnings ?? []).length > 0 && (
        <Section title={t('charView.ruleDiagnostics')}><ul className="list-disc space-y-1 pl-5 text-sm text-warning">{snapshot.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></Section>
      )}
    </div>
  )
}

function ActionButton({
  children,
  disabled = false,
  onClick,
  testId,
}: {
  children: React.ReactNode
  disabled?: boolean
  onClick: () => void
  testId?: string
}) {
  return <button data-testid={testId} type="button" disabled={disabled} className="min-h-11 rounded-sm border border-border bg-background px-3 text-sm font-semibold transition-[background-color,border-color,transform] duration-150 ease-out hover:-translate-y-0.5 hover:border-foreground/30 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98] disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-40" onClick={onClick}>{children}</button>
}

let sheetLabelsRequest: Promise<RuleLabel[]> | undefined;
function loadSheetLabels() {
  return sheetLabelsRequest ??= api.getRuleLabels().catch((error: unknown) => { sheetLabelsRequest = undefined; throw error });
}

function TagList({ values, empty }: { values: string[]; empty: string }) {
  const { i18n } = useTranslation();
  const [labels, setLabels] = useState<RuleLabel[]>([]);
  useEffect(() => { let cancelled = false; loadSheetLabels().then((data) => { if (!cancelled) setLabels(data) }).catch(() => {}); return () => { cancelled = true } }, []);
  if (values.length === 0) return <span className="text-sm text-muted-foreground">{empty}</span>
  return <div className="flex flex-wrap gap-1.5">{values.map((value) => <span key={value} className="rounded-sm border border-border bg-background px-2 py-0.5 text-xs">{ruleLabel(value, labels, i18n.language)}</span>)}</div>
}

function LabeledTags({ label, values, empty }: { label: string; values: string[]; empty: string }) {
  return <div><p className="mb-1.5 text-xs text-muted-foreground">{label}</p><TagList values={values} empty={empty} /></div>
}

function LabeledToolTags({
  label,
  values,
  expertise,
  empty,
}: {
  label: string
  values: string[]
  expertise: string[]
  empty: string
}) {
  const { t } = useTranslation();
  const expertiseSet = new Set(expertise)
  return (
    <div>
      <p className="mb-1.5 text-xs text-muted-foreground">{label}</p>
      {values.length === 0
        ? <span className="text-sm text-muted-foreground">{empty}</span>
        : (
          <div className="flex flex-wrap gap-1.5">
            {values.map((value) => (
              <span
                key={value}
                className="inline-flex items-center gap-1.5 rounded border border-border px-2 py-0.5 text-xs"
              >
                <TagList values={[value]} empty={empty} />
                {expertiseSet.has(value) && (
                  <strong className="text-xs font-medium text-primary">
                    {t('charView.proficiencyState.expertise')}
                  </strong>
                )}
              </span>
            ))}
          </div>
        )}
    </div>
  )
}

function Section({
  title,
  children,
  icon,
  panelId,
}: {
  title: string
  children: React.ReactNode
  icon?: React.ReactNode
  panelId?: string
}) {
  return (
    <section
      id={panelId}
      role={panelId ? 'tabpanel' : undefined}
      aria-labelledby={panelId?.replace('panel', 'tab')}
      className="relative space-y-3 overflow-hidden rounded-lg border border-border bg-card p-4"
    >
      <h2 className="flex items-center gap-2 border-b border-border pb-3 text-base font-semibold tracking-[-0.015em]">
        {icon && <span className="text-primary [&>svg]:size-5" aria-hidden="true">{icon}</span>}
        {title}
      </h2>
      {children}
    </section>
  )
}
