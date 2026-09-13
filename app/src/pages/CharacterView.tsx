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
import { ConcentrationControls } from '@/components/combat/ConcentrationControls'
import { SpellSlotSpendingNotice } from '@/components/combat/SpellSlotSpendingNotice'
import { WizardRitualControls } from '../components/combat/WizardRitualControls';
import { castingSources } from '../../shared/spell-source';
import { WizardPreparationControls } from '../components/combat/WizardPreparationControls';
import { isSignatureSpell, isWizardPrepared, wizardCastOptions } from '../../shared/wizard-spells';
import { projectDruidCharacter } from '../../shared/druid-view';
import { combatSaveBonus } from '../../shared/combat-character';
import { CreatedSpellSlots } from '../components/combat/SorcererControls';
import { divineFlightSpeed,dragonFlightSpeed } from '../../shared/sorcerer-movement';
import { bardCombatStats } from '../../shared/bard-weapons';
import { readCombatState as readCombatForStats } from '../../shared/combat';
import { ruleLabel, type RuleLabel } from '@/lib/rule-labels'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Backpack,
  BedDouble,
  BookOpen,
  Camera,
  ChevronDown,
  Copy,
  Download,
  HeartPulse,
  Pencil,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trash2,
  UserRound,
} from 'lucide-react'
import {
  api,
  type CharacterAction,
  type CharacterComputedSnapshot,
  type CharacterRecord,
} from '@/lib/api'
import type { CharacterResourceState } from '../../shared/character-runtime'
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
import { parseFeatureDescription } from '@/lib/feature-description'
import { DamageModifiers, type DamageOptions } from '@/components/combat/DamageModifiers'
import { CombatBoard } from '@/components/combat/CombatBoard'
import { InfusionReviewControls } from '@/components/InfusionReviewControls'
import type { CombatState } from '../../shared/combat'
import { CharacterRestControls } from '@/components/CharacterRestControls'
import { CharacterInventoryControls, CharacterCurrencyControls } from '@/components/CharacterInventoryControls'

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
const SKILL_LABELS: Record<string, string> = {
  acrobatics: '杂技', 'animal-handling': '驯兽', arcana: '奥秘',
  athletics: '运动', deception: '欺瞒', history: '历史', insight: '洞察',
  intimidation: '威吓', investigation: '调查', medicine: '医疗', nature: '自然',
  perception: '察觉', performance: '表演', persuasion: '说服', religion: '宗教',
  'sleight-of-hand': '巧手', stealth: '隐匿', survival: '求生',
}
const SKILL_ABILITIES: Record<string, AbilityKey> = {
  acrobatics: 'dex', 'animal-handling': 'wis', arcana: 'int', athletics: 'str',
  deception: 'cha', history: 'int', insight: 'wis', intimidation: 'cha',
  investigation: 'int', medicine: 'wis', nature: 'int', perception: 'wis',
  performance: 'cha', persuasion: 'cha', religion: 'int', 'sleight-of-hand': 'dex',
  stealth: 'dex', survival: 'wis',
}
type CharacterTab = 'combat' | 'abilities' | 'features' | 'spells' | 'equipment'

const PORTRAIT_MAX_SOURCE_BYTES = 5 * 1024 * 1024
const PORTRAIT_OUTPUT_SIZE = 512

function formatId(id: string): string {
  return id.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function modifier(score: number): string {
  const value = Math.floor((score - 10) / 2)
  return value >= 0 ? `+${value}` : String(value)
}

function FeatureDescriptionContent({
  description,
  featureId,
  locale,
  caption,
}: {
  description: string
  featureId: string
  locale: 'zh' | 'en'
  caption: string
}) {
  const blocks = parseFeatureDescription(description, featureId, locale)
  return (
    <div className="space-y-3 text-sm leading-6 text-muted-foreground">
      {blocks.map((block, blockIndex) => {
        if (block.kind === 'paragraph') {
          return <p key={`paragraph-${blockIndex}`}>{block.text}</p>
        }
        return (
          <div key={`table-${blockIndex}`} className="overflow-x-auto border border-border bg-background/45">
            <table data-testid="feature-rules-table" className={block.headers.length > 3 ? 'min-w-[40rem] w-full border-collapse text-left' : 'w-full border-collapse text-left'}>
              <caption className="sr-only">{caption}</caption>
              <thead className="bg-foreground/[0.04] text-foreground">
                <tr>
                  {block.headers.map((header, headerIndex) => (
                    <th key={`${header}-${headerIndex}`} scope="col" className="border-b border-border px-3 py-2 text-xs font-semibold">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIndex) => (
                  <tr key={`row-${rowIndex}`} className="border-b border-border last:border-b-0">
                    {row.map((cell, cellIndex) => (
                      <td key={`cell-${cellIndex}`} className={cellIndex === 0 ? 'whitespace-nowrap px-3 py-2 align-top font-semibold text-foreground' : 'px-3 py-2 align-top'}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      })}
    </div>
  )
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
  const { t, i18n } = useTranslation()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const numericId = Number(id)
  const validId = Number.isInteger(numericId) && numericId > 0
  const [character, setCharacter] = useState<CharacterRecord | null>(null)
  const [loading, setLoading] = useState(validId)
  const [pending, setPending] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [hpAmount, setHpAmount] = useState('1')
  const [damageOptions, setDamageOptions] = useState<DamageOptions>({})
  const [criticalDamage, setCriticalDamage] = useState(false)
  const [replaceTempHp, setReplaceTempHp] = useState(false)
  const [resourceName, setResourceName] = useState('')
  const [resourceMax, setResourceMax] = useState('1')
  const [resourceReset, setResourceReset] = useState<'short' | 'long'>('short')
  const [editingResource, setEditingResource] = useState<string | null>(null)
  const [resourceAmounts, setResourceAmounts] = useState<Record<string, string>>({})
  const [profileExpanded, setProfileExpanded] = useState(false)
  const [activeTab, setActiveTab] = useState<CharacterTab>('combat')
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

  const snapshot = useMemo(
    () => character?.derived?.snapshot ?? parseJson<CharacterComputedSnapshot | null>(
      character?.computed_snapshot_json ?? null,
      null,
    ),
    [character?.computed_snapshot_json, character?.derived],
  )

  const runAction = async (action: CharacterAction) => {
    if (!character || actionInFlight.current) return false
    actionInFlight.current = true
    setActionError(null)
    setPending(action.type)
    try {
      const updated = await api.applyCharacterAction(character.id, action)
      setCharacter(updated)
      return true
    } catch {
      setActionError('charView.actionFailed')
      return false
    } finally {
      actionInFlight.current = false
      setPending(null)
    }
  }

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

  if (loading) return <div className="py-8 text-center text-muted-foreground">{t('charView.loading')}</div>
  if (!character) {
    return (
      <div className="py-8 text-center">
        <p className="mb-4 text-muted-foreground">{t('charView.notFound')}</p>
        <Link to="/characters" className="text-primary hover:underline">{t('charView.backToList')}</Link>
      </div>
    )
  }

  const activeCharacter = projectDruidCharacter(character)
  const activeSnapshot = activeCharacter.derived?.snapshot ?? parseJson<CharacterComputedSnapshot | null>(activeCharacter.computed_snapshot_json, null)
  const activeShape = readCombatForStats(character.combat_state_json).classState.druid.shape
  const abilities = activeSnapshot?.abilityScores
    ?? parseJson<Record<string, number>>(character.ability_scores_json, {})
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
  const resources = parseJson<Record<string, CharacterResourceState>>(
    character.feature_resources_json,
    {},
  )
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
  const classes: CharacterRecord['classes'] = character.classes.length > 0 ? character.classes : [{
    class_id: character.class_id ?? '',
    subclass_id: character.subclass_id,
    level: character.level,
    hit_die_rolls: '[]',
    spellcasting_ability: null,
  }]
  const classLabel = classes
    .filter((entry) => entry.class_id)
    .map((entry) => {
      const subclassName = isZh
        ? entry.subclass_name_zh || entry.subclass_name_en
        : entry.subclass_name_en || entry.subclass_name_zh
      const subclass = entry.subclass_id
        ? ` / ${subclassName || formatId(entry.subclass_id)}`
        : ''
      const key = CLASS_TRANSLATION_KEYS[entry.class_id]
      const enrichedName = isZh
        ? entry.class_name_zh || entry.class_name_en
        : entry.class_name_en || entry.class_name_zh
      const name = enrichedName || (key ? t(key) : formatId(entry.class_id))
      return `${name}${subclass} Lv.${entry.level}`
    })
    .join(' · ') || '—'
  const spellsByLevel = new Map<number, typeof character.spells>()
  for (const spell of character.spells) {
    const level = spell.level ?? 0
    spellsByLevel.set(level, [...(spellsByLevel.get(level) ?? []), spell])
  }
  const hpValue = asPositiveInteger(hpAmount)
  const damageBastion = damageOptions.bastion
  const damageWard = readCombatForStats(character.combat_state_json).classState.sorcerer.bastion
  const invalidDamageBastion = !!damageBastion && (!bastionDice.safeParse(damageBastion).success || !damageWard || damageWard.target !== 'self' || damageWard.id !== damageBastion.wardId || damageWard.remaining < damageBastion.count || (damageBastion.rolls !== undefined && damageBastion.rolls.length !== damageBastion.count))
  const lifeStatus = characterLifeStatus(activeCharacter.current_hp ?? activeCharacter.max_hp ?? 0, activeCharacter.death_save_failures, activeCharacter.life_status)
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
    setActionError(null)
    try {
      const copy = await api.copyCharacter(character.id)
      navigate(`/characters/${copy.id}`)
    } catch {
      setActionError('charView.copyFailed')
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
    if (!window.confirm(t('charView.deleteConfirm', { name: character.name }))) return
    setActionError(null)
    try {
      await api.deleteCharacter(character.id)
      navigate('/characters')
    } catch {
      setActionError('charView.deleteFailed')
    }
  }

  const addResource = () => {
    const max = asPositiveInteger(resourceMax)
    if (!resourceName.trim() || max === null) return
    const resourceId = editingResource ?? `custom-${crypto.randomUUID()}`
    void runAction({
      type: 'configureResource', resourceId, name: resourceName.trim(), max, reset: resourceReset,
    }).then((saved) => {
      if (!saved) return
      setResourceName('')
      setResourceMax('1')
      setEditingResource(null)
    })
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
    { id: 'abilities', label: t('charView.tabs.abilities'), icon: <Shield aria-hidden="true" /> },
    { id: 'features', label: t('charView.tabs.features'), icon: <BookOpen aria-hidden="true" /> },
    { id: 'spells', label: t('charView.tabs.spells'), icon: <Sparkles aria-hidden="true" /> },
    { id: 'equipment', label: t('charView.tabs.equipment'), icon: <Backpack aria-hidden="true" /> },
  ]
  const featureSourceLabel = (source: string | null): string => {
    if (!source) return t('charView.rules')
    if (source === 'feat') return t('charView.featureSource.feat')
    if (source.includes('background')) return t('charView.featureSource.background')
    const [sourceType, sourceId] = source.split(':')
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

  return (
    <div className="mx-auto max-w-[90rem] space-y-4 pb-12">
      {activeTab !== 'combat' && <Link
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        to="/characters"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t('charView.backToList')}
      </Link>}

      {activeTab === 'combat' && <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><Link to="/characters" aria-label={t('charView.backToList')} className="flex size-11 shrink-0 items-center justify-center rounded-md border border-border bg-card hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><ArrowLeft className="size-5" /></Link><div className="min-w-0"><h1 className="text-xl font-bold tracking-tight [overflow-wrap:anywhere]">{character.name}</h1><p className="mt-1 text-sm text-muted-foreground">{classLabel}</p></div></div><button className="min-h-11 rounded-md border border-border bg-card px-3 text-sm font-semibold hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" aria-expanded={profileExpanded} onClick={() => setProfileExpanded(!profileExpanded)}>{profileExpanded ? (isZh ? '收起角色档案' : 'Hide profile') : (isZh ? '角色档案与管理' : 'Profile & management')}</button></div>}

      <header hidden={activeTab === 'combat' && !profileExpanded} className="relative overflow-hidden border border-[#171715] bg-[#1c1d1b] text-white shadow-[0_18px_46px_rgba(29,25,20,0.16)]">
        <div className="absolute inset-x-0 top-0 h-1 bg-primary" />
        <div className="grid gap-6 p-5 pt-7 md:grid-cols-[10.5rem_minmax(0,1fr)] md:p-7 md:pt-8 xl:grid-cols-[11.5rem_minmax(0,1fr)_auto]">
          <div className="group relative aspect-square w-full max-w-[11.5rem] overflow-hidden border border-white/20 bg-[#302f2b] shadow-[5px_5px_0_rgba(0,0,0,0.28)]">
            {character.portrait_data_url ? (
              <img
                data-testid="character-portrait"
                src={character.portrait_data_url}
                alt={t('charView.portraitAlt', { name: character.name })}
                className="size-full object-cover"
              />
            ) : (
              <div className="flex size-full flex-col items-center justify-center bg-[linear-gradient(145deg,#373630,#252522)] text-[#dbc69e]">
                <UserRound className="mb-2 size-9 opacity-55" aria-hidden="true" />
                <span className="text-4xl font-semibold tracking-[-0.08em]">{characterInitials(character.name)}</span>
              </div>
            )}
            <button
              data-testid="portrait-upload"
              type="button"
              disabled={Boolean(pending)}
              className="absolute inset-x-0 bottom-0 flex min-h-11 items-center justify-center gap-2 bg-black/78 px-3 text-xs font-semibold text-white transition-colors hover:bg-black/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white disabled:opacity-50"
              onClick={() => portraitInputRef.current?.click()}
            >
              <Camera className="size-4" aria-hidden="true" />
              {pending === 'portrait' ? t('charView.portraitSaving') : t('charView.customizePortrait')}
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
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#d8bd8c]">{t('charView.sheetEyebrow', { level: character.level })}</p>
            <h1 className="truncate text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">{character.name}</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-white/72">
              {raceLabel || (character.race_id ? formatId(character.race_id) : '—')}
              {subraceLabel && ` / ${subraceLabel}`} · {classLabel}
              {character.background_id && ` · ${shownBackground || formatId(character.background_id)}`}
            </p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-white/48">
              {character.player_name && <span>{t('charView.player')}: {character.player_name}</span>}
              <span>{t('charView.ruleset')} {character.rule_version}</span>
              <span>{t('charView.dataVersion')} {character.data_version}</span>
            </div>
            {character.portrait_data_url && (
              <button
                type="button"
                disabled={Boolean(pending)}
                className="mt-4 min-h-11 text-xs font-semibold text-white/58 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                onClick={() => void savePortrait(null)}
              >
                {t('charView.removePortrait')}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-start gap-2 text-sm md:col-span-2 xl:col-span-1 xl:max-w-[18rem] xl:justify-end">
            <Link className="inline-flex min-h-11 items-center gap-2 rounded-sm bg-primary px-4 font-semibold text-primary-foreground shadow-[3px_3px_0_rgba(0,0,0,0.35)] transition-[background-color,transform] hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98]" to={`/characters/${character.id}/edit`}><Pencil className="size-4" aria-hidden="true" />{t('charView.editLevel')}</Link>
            <button className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-white/28 bg-white/5 px-3 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" onClick={handleCopy}><Copy className="size-4" aria-hidden="true" />{t('charView.copy')}</button>
            <button className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-white/28 bg-white/5 px-3 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" onClick={handleExport}><Download className="size-4" aria-hidden="true" />{t('charView.export')}</button>
            <button className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-[#b92d3b]/70 px-3 text-[#f3b2b8] transition-colors hover:bg-[#b92d3b]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f3b2b8]" onClick={handleDelete}><Trash2 className="size-4" aria-hidden="true" />{t('charView.delete')}</button>
          </div>
        </div>
      </header>

      {actionError && <p role="alert" className="border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{t(actionError)}</p>}

      {activeShape && <p role="status" data-testid="form-banner" className="rounded border border-[#c9c2b8] bg-[#f3f1ec] px-4 py-3 text-sm"><strong>{isZh ? activeShape.form.name : activeShape.form.nameEn}</strong> · {isZh ? '正在显示形态数值；本体生命' : 'Showing active form statistics; original HP'} {character.current_hp}/{character.max_hp}</p>}

      <section aria-label={t('charView.combatStats')} className={`grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-card ${activeTab === 'combat' ? 'sm:grid-cols-4' : 'sm:grid-cols-3 xl:grid-cols-6'}`}>
        <VitalStat icon={<HeartPulse />} label={t('charView.hitPoints')} value={`${activeCharacter.current_hp ?? 0} / ${effectiveStats.maxHp ?? '—'}`} accent onClick={activeTab === 'combat' ? () => document.getElementById('combat-health')?.scrollIntoView({ block: 'start' }) : undefined} />
        <VitalStat icon={<Shield />} testId="stat-armorClass" label={t('charView.armorClass')} value={effectiveStats.armorClass ?? '—'} />
        <VitalStat icon={<Swords />} label={t('charView.initiative')} value={effectiveStats.initiative === null ? '—' : signed(effectiveStats.initiative)} />
        {activeTab !== 'combat' && <VitalStat icon={<SlidersHorizontal />} label={t('charView.proficiencyBonus')} value={effectiveStats.proficiencyBonus === null ? '—' : signed(effectiveStats.proficiencyBonus)} />}
        <VitalStat icon={<UserRound />} label={t('charView.speed')} value={effectiveStats.speed === null ? '—' : `${effectiveStats.speed} ft`} suffix={[...(divineFlight===null?[]:[`${isZh?'飞行':'Fly'} ${divineFlight} ft`]),...(fleshSwim===null?[]:[`${isZh?'游泳':'Swim'} ${fleshSwim} ft`])].join(' · ')||undefined} />
        {activeTab !== 'combat' && <VitalStat icon={<Backpack />} label={t('charView.weight')} value={`${automaticTotalWeight} / ${automaticCarryingCapacity ?? '?'}`} suffix="lb" />}
      </section>

      <nav className="sticky top-[4.5rem] z-20 overflow-x-auto border border-border bg-card shadow-[0_8px_24px_rgba(39,31,25,0.08)]" aria-label={t('charView.sheetNavigation')}>
        <div role="tablist" className="grid grid-cols-5">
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
              className={`relative flex min-h-12 items-center justify-center gap-1 border-r border-border px-1 text-sm sm:gap-2 sm:px-3 font-semibold transition-colors last:border-r-0 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${activeTab === tab.id ? 'bg-[#252522] text-white' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'}`}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => {
                const index = tabs.findIndex((item) => item.id === tab.id)
                const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
                  : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
                    : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null
                if (next === null) return
                event.preventDefault()
                setActiveTab(tabs[next].id)
                document.getElementById(`character-tab-${tabs[next].id}`)?.focus()
              }}
            >
              <span className="hidden sm:inline [&>svg]:size-4" aria-hidden="true">{tab.icon}</span>
              {tab.label}
              {activeTab === tab.id && <span className="absolute inset-x-0 bottom-0 h-1 bg-primary" />}
            </button>
          ))}
        </div>
      </nav>

      <InfusionReviewControls character={character} zh={isZh} busy={Boolean(pending)} onBusy={value => setPending(value ? 'infusion-repair' : null)} onSaved={setCharacter}/>

      {activeTab === 'abilities' && <Section title={t('charView.abilityScores')} panelId="character-panel-abilities">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {ABILITY_KEYS.map((key) => {
            const score = abilities[key] ?? 10
            return (
              <div key={key} className="relative border border-border bg-[#faf7f1] p-3 text-center shadow-[inset_0_3px_0_var(--color-primary)]">
                <div className="pt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t(`character.${key}`)}</div>
                <div className="mt-1 text-3xl font-bold tracking-tight">{score}</div>
                <div className="mt-1 text-base font-bold text-primary">{modifier(score)}</div>
              </div>
            )
          })}
        </div>
      </Section>}

      {activeTab === 'combat' && <CombatBoard onReincarnation={runReincarnation} character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction} onSave={saveCombatState}
        health={<Section title={t('charView.hitPoints')} icon={<HeartPulse />}>
          <p data-testid="life-status" aria-live="polite" className="text-sm font-semibold">{t(`charView.life.${lifeStatus}`)}</p>
        <div className="grid gap-3 rounded border border-border bg-muted/20 p-3">
          <div className="flex flex-wrap gap-5 text-sm">
            <span>{t('charView.currentHp')}: <strong data-testid="hp-current">{activeCharacter.current_hp ?? 0}</strong></span>
            <span>{t('charView.maxHp')}: <strong>{effectiveStats.maxHp ?? '—'}</strong></span>
            <span>{t('charView.tempHp')}: <strong data-testid="hp-temp">{character.temp_hp}</strong></span>
          </div>
          <div className="flex flex-wrap gap-2">
            <input data-testid="hp-amount" className="w-20 rounded border border-border bg-background px-2 py-1 text-sm" type="number" min="1" value={hpAmount} onChange={(event) => setHpAmount(event.target.value)} aria-label={t('charView.amount')} />
            <ActionButton testId="take-damage" disabled={!hpValue || invalidDamageBastion || Boolean(pending) || lifeStatus === 'dead' || (damageOptions.relentlessRoll !== undefined && (!Number.isInteger(damageOptions.relentlessRoll) || damageOptions.relentlessRoll < 1 || damageOptions.relentlessRoll > 20))} onClick={() => hpValue && void runAction({ type: 'resolveClassAction', requestId: crypto.randomUUID(), expectedRevision: character.revision!, selection: { ...damageOptions, ability: 'receive-damage', amount: hpValue, critical: criticalDamage, relentless: damageOptions.relentless ?? true } }).then(ok => { if (ok) setDamageOptions(previous => ({ ...previous, bastion: undefined })) })}>{t('charView.takeDamage')}</ActionButton>
            <ActionButton testId="heal" disabled={!hpValue || Boolean(pending) || lifeStatus === 'dead'} onClick={() => hpValue && void runAction({ type: 'heal', amount: hpValue })}>{t('charView.heal')}</ActionButton>
            <ActionButton disabled={!hpValue || Boolean(pending) || lifeStatus === 'dead'} onClick={() => hpValue && void runAction({ type: 'gainTempHp', amount: hpValue, replace: replaceTempHp })}>{t('charView.gainTempHp')}</ActionButton>
            <ActionButton disabled={Boolean(pending) || character.temp_hp === 0} onClick={() => void runAction({ type: 'clearTempHp' })}>{t('charView.clearTempHp')}</ActionButton>
          </div>
          <DamageModifiers character={activeCharacter} zh={isZh} options={damageOptions} onChange={setDamageOptions} />
          <ConcentrationControls character={activeCharacter} zh={isZh} busy={Boolean(pending)} onAction={runAction} />
          <div className="flex flex-wrap gap-4 text-sm">
            <label><input data-testid="critical-damage" type="checkbox" checked={criticalDamage} onChange={(event) => setCriticalDamage(event.target.checked)} /> {t('charView.criticalDamage')}</label>
            <label><input type="checkbox" checked={replaceTempHp} onChange={(event) => setReplaceTempHp(event.target.checked)} /> {t('charView.replaceTempHp')}</label>
          </div>
        </div>
        <details open={lifeStatus !== 'alive'} className="rounded border border-border p-3">
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">{t('charView.deathSaves')}</summary>
          <FavoredDeathControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
          <div className="space-y-2">

            <p className="mb-2 text-sm text-muted-foreground">
              {t('charView.successes')}: {character.death_save_successes}/3 · {t('charView.failures')}: {character.death_save_failures}/3
            </p>
            <div className="flex flex-wrap gap-2">
              <ActionButton disabled={lifeStatus !== 'dying' || Boolean(pending) || readCombatForStats(character.combat_state_json).classState.sorcerer.deathSave?.status === 'pending'} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'success' })}>{t('charView.saveSuccess')}</ActionButton>
              <ActionButton disabled={lifeStatus !== 'dying' || Boolean(pending) || readCombatForStats(character.combat_state_json).classState.sorcerer.deathSave?.status === 'pending'} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'failure' })}>{t('charView.saveFailure')}</ActionButton>
              <ActionButton disabled={lifeStatus !== 'dying' || Boolean(pending) || readCombatForStats(character.combat_state_json).classState.sorcerer.deathSave?.status === 'pending'} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'criticalSuccess' })}>{t('charView.criticalSuccess')}</ActionButton>
              <ActionButton disabled={lifeStatus !== 'dying' || Boolean(pending) || readCombatForStats(character.combat_state_json).classState.sorcerer.deathSave?.status === 'pending'} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'criticalFailure' })}>{t('charView.criticalFailure')}</ActionButton>
              <ActionButton disabled={lifeStatus === 'dead' || Boolean(pending)} onClick={() => void runAction({ type: 'resetDeathSaves' })}>{t('charView.reset')}</ActionButton>
              <ActionButton testId="stabilize" disabled={lifeStatus !== 'dying' || Boolean(pending)} onClick={() => void runAction({ type: 'stabilize' })}>{t('charView.stabilize')}</ActionButton>
              {lifeStatus === 'dead' && <ActionButton testId="revive" disabled={!hpValue || hpValue > (character.max_hp ?? 0) || Boolean(pending)} onClick={() => {
                if (hpValue && window.confirm(t('charView.reviveConfirm'))) void runAction({ type: 'revive', hitPoints: hpValue })
              }}>{t('charView.revive')}</ActionButton>}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{t('charView.lifeHint')}</p>
          </div>
        </details>
      </Section>}
        resources={<>
          <Section title={t('charView.spellSlots')} icon={<Sparkles />}>
        <div className="mb-3 flex flex-wrap gap-3 text-sm">{[...new Set((character.derived?.snapshot.spellcastingStats ?? []).map((entry) => entry.ability).concat([...classes.map((entry) => entry.spellcasting_ability), snapshot?.spellcastingAbility].filter((key): key is AbilityKey => ABILITY_KEYS.includes(key as AbilityKey))))].map((key) => <span key={key} data-testid={`spell-stats-${key}`}>{t(`character.${key}`)} · {isZh ? '法术攻击' : 'Spell attack'} {signed(computedAbilityModifiers[key] + (effectiveStats.proficiencyBonus ?? 0))} · DC {8 + computedAbilityModifiers[key] + (effectiveStats.proficiencyBonus ?? 0)}</span>)}</div>
        <div className="grid gap-2">
          {spellSlots.map((total, index) => total > 0 && (
            <div key={index} className="flex flex-wrap gap-2 items-center justify-between rounded border border-border px-3 py-2 text-sm">
              <span>{t('charView.levelSlot', { level: index + 1 })}<SlotPips total={total} used={spellSlotsUsed[index] ?? 0} /></span>
              <span className="flex items-center gap-2">
                <strong data-testid={`regular-remaining-${index + 1}`}>{Math.max(0, total - (spellSlotsUsed[index] ?? 0))} / {total}</strong>
                <ActionButton testId={`spend-regular-${index + 1}`} disabled={(spellSlotsUsed[index] ?? 0) >= total || Boolean(pending)} onClick={() => void runAction({ type: 'spendSpellSlot', pool: 'regular', level: index + 1 })}>{t('charView.use')}</ActionButton>
                <ActionButton testId={`return-regular-${index + 1}`} disabled={!(spellSlotsUsed[index] ?? 0) || Boolean(pending) || lifeStatus === 'dead'} onClick={() => void runAction({ type: 'returnSpellSlot', pool: 'regular', level: index + 1 })}>{isZh ? '返还' : 'Return'}</ActionButton>
              </span>
            </div>
          ))}
          {pactSlotsTotal > 0 && (
            <div className="flex flex-wrap gap-2 items-center justify-between rounded border border-primary/50 px-3 py-2 text-sm">
              <span>{t('charView.pactSlot', { level: snapshot?.pactLevel ?? 0 })}<SlotPips total={pactSlotsTotal} used={character.pact_slots_used} pact /></span>
              <span className="flex items-center gap-2">
                <strong data-testid="pact-remaining">{pactSlotsRemaining} / {pactSlotsTotal}</strong>
                <ActionButton testId="spend-pact" disabled={pactSlotsRemaining === 0 || Boolean(pending)} onClick={() => void runAction({ type: 'spendSpellSlot', pool: 'pact' })}>{t('charView.use')}</ActionButton>
                <ActionButton testId="return-pact" disabled={!character.pact_slots_used || Boolean(pending) || lifeStatus === 'dead'} onClick={() => void runAction({ type: 'returnSpellSlot', pool: 'pact' })}>{isZh ? '返还' : 'Return'}</ActionButton>
              </span>
            </div>
          )}
          <SpellSlotSpendingNotice regular={spellSlots} used={spellSlotsUsed} pactTotal={pactSlotsTotal} pactUsed={character.pact_slots_used} zh={isZh}/>
          <CreatedSpellSlots character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction} />
          {!spellSlots.some((count) => count > 0) && pactSlotsTotal === 0 && !readCombatForStats(character.combat_state_json).classState.sorcerer.createdSlots.some((slot) => slot.total) && <span className="text-sm text-muted-foreground">{t('charView.none')}</span>}
        </div>
      </Section>
          <Section title={t('charView.resources')} icon={<BedDouble />}>
        <div className="grid gap-2">
          {Object.entries(resources).map(([resourceId, resource]) => (
            <div key={resourceId} data-testid={`resource-${resourceId}`} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border px-3 py-2 text-sm">
              <span>{(!isZh && resource.sourceId ? resource.nameEn : resource.name) || formatId(resourceId)} · {Math.max(0, resource.max - resource.used)} / {resource.max} · {resource.reset === 'short' ? t('charView.shortRest') : t('charView.longRest')} · {resource.sourceId ? (isZh ? '规则资源' : 'Rule resource') : (isZh ? '自定义' : 'Custom')}{resource.inactive ? (isZh ? ' · 当前不可用，保留已用次数' : ' · Unavailable; spending retained') : ''}{resource.used > resource.max ? (isZh ? ` · 已用 ${resource.used}，上限变更不返还` : ` · ${resource.used} spent; capacity changes do not refund uses`) : ''}</span>
              <span className="flex flex-wrap gap-2">
                <input className="w-16 rounded border border-border bg-background px-2" type="number" min="1" value={resourceAmounts[resourceId] ?? '1'} onChange={(e) => setResourceAmounts({ ...resourceAmounts, [resourceId]: e.target.value })} aria-label={isZh ? '资源数量' : 'Resource amount'} />
                <ActionButton disabled={Boolean(pending) || lifeStatus === 'dead' || !asPositiveInteger(resourceAmounts[resourceId] ?? '1') || Number(resourceAmounts[resourceId] ?? '1') > Math.max(0, resource.max - resource.used)} onClick={() => void runAction({ type: 'useFeatureResource', resourceId, amount: Number(resourceAmounts[resourceId] ?? '1') })}>{t('charView.use')}</ActionButton>
                <ActionButton disabled={Boolean(pending) || lifeStatus === 'dead' || !asPositiveInteger(resourceAmounts[resourceId] ?? '1') || Number(resourceAmounts[resourceId] ?? '1') > resource.used} onClick={() => void runAction({ type: 'returnFeatureResource', resourceId, amount: Number(resourceAmounts[resourceId] ?? '1') })}>{isZh ? '返还' : 'Return'}</ActionButton>
                {!resource.sourceId && <>
                  <ActionButton disabled={Boolean(pending)} onClick={() => { setEditingResource(resourceId); setResourceName(resource.name ?? resourceId); setResourceMax(String(resource.max)); setResourceReset(resource.reset) }}>{isZh ? '修改' : 'Edit'}</ActionButton>
                  <ActionButton disabled={Boolean(pending)} onClick={() => void runAction({ type: 'removeResource', resourceId })}>{t('charView.remove')}</ActionButton>
                </>}
              </span>
            </div>
          ))}
        </div>
        {Object.keys(resources).length === 0 && <p className="text-sm text-muted-foreground">{t('charView.noResources')}</p>}
        <details open={Boolean(editingResource)} className="border-t border-border pt-2"><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">{isZh ? '管理资源' : 'Manage resources'}</summary>
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          <input className="min-w-40 rounded border border-border bg-background px-2 py-1 text-sm" aria-label={t('charView.resourceName')} value={resourceName} onChange={(event) => setResourceName(event.target.value)} placeholder={t('charView.resourceName')} />
          <input className="w-24 rounded border border-border bg-background px-2 py-1 text-sm" type="number" min="1" value={resourceMax} onChange={(event) => setResourceMax(event.target.value)} aria-label={t('charView.maxUses')} />
          <select className="rounded border border-border bg-background px-2 py-1 text-sm" value={resourceReset} onChange={(event) => setResourceReset(event.target.value as 'short' | 'long')}>
            <option value="short">{t('charView.shortRest')}</option>
            <option value="long">{t('charView.longRest')}</option>
          </select>
          <ActionButton disabled={Boolean(pending) || !resourceName.trim() || !asPositiveInteger(resourceMax)} onClick={addResource}>{editingResource ? (isZh ? '保存修改' : 'Save changes') : t('charView.addResource')}</ActionButton>
          {editingResource && <ActionButton disabled={Boolean(pending)} onClick={() => { setEditingResource(null); setResourceName(''); setResourceMax('1') }}>{isZh ? '取消' : 'Cancel'}</ActionButton>}
        </div></details>
      </Section>
        </>}
        rest={<details data-testid="rest-controls" className="rounded-lg border border-border bg-card p-4"><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">{isZh ? '休息与生命骰' : 'Rest & Hit Dice'}</summary><div className="mt-3 space-y-3"><CharacterRestControls character={character} busy={Boolean(pending)} onAction={runAction} /><p className="text-sm text-muted-foreground">{t('charView.restEligibility')}</p></div></details>}
      />}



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
              return (
                <div
                  key={skillId}
                  data-testid={`skill-${skillId}`}
                  className="flex items-center justify-between rounded border border-border px-2.5 py-1.5 text-sm"
                >
                  <span>
                    {isZh ? SKILL_LABELS[skillId] ?? formatId(skillId) : formatId(skillId)}
                    {ability && <small className="ml-1.5 text-[11px] font-semibold text-muted-foreground">({t(`character.${ability}`)})</small>}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{state}</span>
                    <strong className="font-mono">{signed(bonus)}</strong>
                  </span>
                </div>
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





      {activeTab === 'features' && <Section title={t('charView.featuresCount', { count: character.features.length })} icon={<BookOpen />} panelId="character-panel-features">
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
              <details key={`${feature.feature_id}-${index}`} className="group border border-border bg-[#faf8f3] shadow-[inset_3px_0_0_var(--color-primary)]">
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
        ) : <p className="text-sm text-muted-foreground">{t('charView.noFeatures')}</p>}
      </Section>}

      {activeTab === 'spells' && (
        <Section title={t('charView.spellsCount', { count: character.spells.length })} icon={<Sparkles />} panelId="character-panel-spells">
          {(pactSlotsTotal > 0 || specialCastingNotices.length > 0) && (
            <details data-testid="spellcasting-overview" className="group mb-5 border border-border bg-[#f3f0e9]" open>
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
          <div className="space-y-5">
            <ArtificerCantripControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            <PsionicLearningControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            <PsionicLearningControls clockwork character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            <SorcererLearningPanel character={character} zh={isZh}/>
            <ArtificerPreparationControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            <WizardPreparationControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            <ArtificerRitualControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            <WizardRitualControls character={character} zh={isZh} busy={Boolean(pending)} onAction={runAction}/>
            {[...spellsByLevel.entries()].sort(([a], [b]) => a - b).map(([level, spells]) => (
              <div key={level}>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{level === 0 ? t('charView.cantrips') : t('charView.spellLevel', { level })}</p>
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
                    const methodLabels=[...castingMethods.map(spellMethodLabel),...wizardCastOptions(character,spell.spell_id).map(option=>option.mode==='mastery'?(isZh?'法术精通（免位）':'Spell Mastery (no slot)'):(isZh?'招牌法术（免位）':'Signature Spells (no slot)'))]
                    return (
                    <details key={spell.spell_id} className="group border border-border bg-[#faf8f3] open:shadow-[inset_3px_0_0_var(--color-primary)]">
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
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
          {character.spells.length === 0 && <p className="text-sm text-muted-foreground">{t('charView.noSpells')}</p>}
        </Section>
      )}

      {activeTab === 'equipment' && <Section title={t('charView.equipmentCount', { count: character.inventory.length })} icon={<Backpack />} panelId="character-panel-equipment">
        <CharacterInventoryControls character={character} busy={Boolean(pending)} onAction={runAction} />
        <p data-testid="inventory-weight-summary" className="text-sm">{automaticTotalWeight} / {automaticCarryingCapacity ?? '?'} lb {automaticCarryingCapacity !== null && automaticTotalWeight > automaticCarryingCapacity ? (isZh ? '· 超出承载能力' : '· Over carrying capacity') : ''}</p>
      </Section>}
      {activeTab === 'equipment' && <Section title={t('charView.currency')}>
        <CharacterCurrencyControls character={character} busy={Boolean(pending)} onAction={runAction} />
      </Section>}

      {activeTab === 'abilities' && <Section title={t('charView.customOverrides')} icon={<SlidersHorizontal />}>
        <div className="grid gap-3 sm:grid-cols-2">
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
      </Section>}

      {activeTab === 'abilities' && character.notes && <Section title={t('charView.notes')}><p className="whitespace-pre-wrap text-sm text-muted-foreground">{character.notes}</p></Section>}
      {character.derived_error && <p role="alert" className="text-sm text-amber-600">{isZh ? '规则计算暂不可用，当前显示已保存的数值。请刷新重试。' : 'Rules are temporarily unavailable. Showing saved values; refresh to retry.'}</p>}

      {activeTab === 'abilities' && snapshot && (snapshot.warnings ?? []).length > 0 && (
        <Section title={t('charView.ruleDiagnostics')}><ul className="list-disc space-y-1 pl-5 text-sm text-amber-600">{snapshot.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></Section>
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

function VitalStat({
  icon,
  label,
  value,
  suffix,
  testId,
  accent = false,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  value: string | number
  suffix?: string
  testId?: string
  accent?: boolean
  onClick?: () => void
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`relative w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring flex min-h-16 items-center gap-2 border-b border-r border-border px-3 py-2 sm:px-4 ${accent ? 'bg-primary/[0.055]' : 'bg-card'}`}>
      {accent && <span className="absolute inset-y-0 left-0 w-1 bg-primary" />}
      <span className="flex size-9 shrink-0 items-center justify-center border border-border bg-[#f4f0e8] text-primary [&>svg]:size-4" aria-hidden="true">{icon}</span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-muted-foreground">{label}</span>
        <span data-testid={testId} className="mt-0.5 block truncate text-xl font-bold tracking-tight tabular-nums">{value}{suffix && <small className="ml-1 text-xs font-semibold text-muted-foreground">{suffix}</small>}</span>
      </span>
    </Tag>
  )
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

function SlotPips({ total, used, pact = false }: { total: number; used: number; pact?: boolean }) {
  return <span aria-hidden="true" className="mt-2 flex gap-1.5">{Array.from({ length: Math.min(total, 12) }, (_, i) => <span key={i} className={`size-3 rounded-full border ${i < total - used ? pact ? 'border-[#355a50] bg-[#355a50]' : 'border-[#8b691f] bg-[#8b691f]' : 'border-[#9a9488] bg-transparent'}`} />)}</span>
}
