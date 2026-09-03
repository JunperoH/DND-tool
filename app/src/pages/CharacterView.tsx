import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  api,
  type CharacterAction,
  type CharacterComputedSnapshot,
  type CharacterRecord,
} from '@/lib/api'
import type { CharacterResourceState } from '../../shared/character-runtime'
import type { CharacterOverrideKey } from '../../shared/character-action'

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

function asNonNegativeInteger(value: string): number | null {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null
}

function asPositiveInteger(value: string): number | null {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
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
  const [hitDieHealing, setHitDieHealing] = useState('1')
  const [currency, setCurrency] = useState({ gold: '0', silver: '0', copper: '0' })
  const [inventoryName, setInventoryName] = useState('')
  const [inventoryQuantity, setInventoryQuantity] = useState('1')
  const [resourceName, setResourceName] = useState('')
  const [resourceMax, setResourceMax] = useState('1')
  const [resourceReset, setResourceReset] = useState<'short' | 'long'>('short')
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
          setCurrency({
            gold: String(data.gold),
            silver: String(data.silver),
            copper: String(data.copper),
          })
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
    () => parseJson<CharacterComputedSnapshot | null>(
      character?.computed_snapshot_json ?? null,
      null,
    ),
    [character?.computed_snapshot_json],
  )

  const runAction = async (action: CharacterAction) => {
    if (!character || pending) return
    setActionError(null)
    setPending(action.type)
    try {
      const updated = await api.applyCharacterAction(character.id, action)
      setCharacter(updated)
      setCurrency({
        gold: String(updated.gold),
        silver: String(updated.silver),
        copper: String(updated.copper),
      })
    } catch {
      setActionError(t('charView.actionFailed'))
    } finally {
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
  const expertise = snapshot?.skillExpertise ?? []
  const toolExpertise = snapshot?.toolExpertise ?? []
  const skillHalfProficiency = snapshot?.skillHalfProficiency ?? {}
  const skillBonusEntries = Object.entries(snapshot?.skillBonuses ?? {})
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
      const key = CLASS_TRANSLATION_KEYS[entry.class_id]
      const name = key ? t(key) : formatId(entry.class_id)
      return `${name}${subclass} Lv.${entry.level}`
    })
    .join(' · ') || '—'
  const spellsByLevel = new Map<number, typeof character.spells>()
  for (const spell of character.spells) {
    const level = spell.level ?? 0
    spellsByLevel.set(level, [...(spellsByLevel.get(level) ?? []), spell])
  }
  const hpValue = asPositiveInteger(hpAmount)
  const hitDieHealingValue = asPositiveInteger(hitDieHealing)
  const pactSlotsTotal = snapshot?.pactSlots ?? 0
  const isZh = i18n.resolvedLanguage?.startsWith('zh') ?? true
  const pactSlotsRemaining = Math.max(0, pactSlotsTotal - character.pact_slots_used)
  const effectiveStats: Record<CharacterOverrideKey, number | null> = {
    armorClass: overrides.armorClass ?? snapshot?.armorClass ?? null,
    speed: overrides.speed ?? snapshot?.speed ?? null,
    initiative: overrides.initiative ?? snapshot?.initiative ?? null,
    maxHp: character.max_hp,
    proficiencyBonus: overrides.proficiencyBonus ?? character.proficiency_bonus,
  }

  const handleCopy = async () => {
    setActionError(null)
    try {
      const copy = await api.copyCharacter(character.id)
      navigate(`/characters/${copy.id}`)
    } catch {
      setActionError(t('charView.copyFailed'))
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
      setActionError(t('charView.exportFailed'))
    }
  }

  const handleDelete = async () => {
    if (!window.confirm(t('charView.deleteConfirm', { name: character.name }))) return
    setActionError(null)
    try {
      await api.deleteCharacter(character.id)
      navigate('/characters')
    } catch {
      setActionError(t('charView.deleteFailed'))
    }
  }

  const saveCurrency = () => {
    const gold = asNonNegativeInteger(currency.gold)
    const silver = asNonNegativeInteger(currency.silver)
    const copper = asNonNegativeInteger(currency.copper)
    if (gold === null || silver === null || copper === null) {
      setActionError(t('charView.nonNegativeInteger'))
      return
    }
    void runAction({ type: 'setCurrency', gold, silver, copper })
  }

  const addInventory = () => {
    const quantity = asPositiveInteger(inventoryQuantity)
    if (!inventoryName.trim() || quantity === null) return
    void runAction({
      type: 'addInventory', customName: inventoryName.trim(), quantity,
    }).then(() => {
      setInventoryName('')
      setInventoryQuantity('1')
    })
  }

  const addResource = () => {
    const max = asPositiveInteger(resourceMax)
    if (!resourceName.trim() || max === null) return
    const resourceId = resourceName.trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `resource-${Date.now()}`
    void runAction({
      type: 'configureResource', resourceId, name: resourceName.trim(), max, reset: resourceReset,
    }).then(() => {
      setResourceName('')
      setResourceMax('1')
    })
  }

  const saveOverride = (key: CharacterOverrideKey) => {
    if (!overrideValues[key].trim()) return
    const value = Number(overrideValues[key])
    if (!Number.isInteger(value)) return
    void runAction({ type: 'setOverride', key, value })
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">{character.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {character.race_id ? formatId(character.race_id) : '—'} · {classLabel}
            {character.player_name && ` · ${t('charView.player')}: ${character.player_name}`}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t('charView.ruleset')} {character.rule_version} · {t('charView.dataVersion')} {character.data_version}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link className="rounded border border-border px-3 py-1.5 hover:bg-muted" to={`/characters/${character.id}/edit`}>{t('charView.editLevel')}</Link>
          <button className="rounded border border-border px-3 py-1.5 hover:bg-muted" onClick={handleCopy}>{t('charView.copy')}</button>
          <button className="rounded border border-border px-3 py-1.5 hover:bg-muted" onClick={handleExport}>{t('charView.export')}</button>
          <button className="rounded border border-destructive/50 px-3 py-1.5 text-destructive hover:bg-destructive/10" onClick={handleDelete}>{t('charView.delete')}</button>
          <Link className="rounded border border-border px-3 py-1.5 text-muted-foreground hover:bg-muted" to="/characters">{t('charView.back')}</Link>
        </div>
      </div>
      {actionError && <p className="rounded border border-destructive/40 p-3 text-sm text-destructive">{actionError}</p>}

      <Section title={t('charView.abilityScores')}>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {ABILITY_KEYS.map((key) => {
            const score = abilities[key] ?? 10
            return (
              <div key={key} className="rounded-lg border border-border bg-muted/30 p-3 text-center">
                <div className="text-xs uppercase text-muted-foreground">{t(`character.${key}`)}</div>
                <div className="text-2xl font-bold">{score}</div>
                <div className="text-sm text-primary">{modifier(score)}</div>
              </div>
            )
          })}
        </div>
      </Section>

      <Section title={t('charView.combatMovement')}>
        <div className="grid grid-cols-2 gap-4 text-center sm:grid-cols-3 lg:grid-cols-6">
          <Stat label={t('charView.hitPoints')} value={`${character.current_hp ?? 0} / ${effectiveStats.maxHp ?? '—'}`} />
          <Stat testId="stat-armorClass" label={t('charView.armorClass')} value={effectiveStats.armorClass ?? '—'} />
          <Stat label={t('charView.initiative')} value={effectiveStats.initiative === null ? '—' : signed(effectiveStats.initiative)} />
          <Stat label={t('charView.speed')} value={effectiveStats.speed === null ? '—' : `${effectiveStats.speed} ft`} />
          <Stat label={t('charView.proficiencyBonus')} value={effectiveStats.proficiencyBonus === null ? '—' : signed(effectiveStats.proficiencyBonus)} />
          <Stat label={t('charView.weight')} value={snapshot ? `${snapshot.totalWeight} / ${snapshot.carryingCapacity} lb` : '—'} />
        </div>
        <div className="grid gap-3 rounded border border-border bg-muted/20 p-3 md:grid-cols-[1fr_auto]">
          <div className="flex flex-wrap gap-5 text-sm">
            <span>{t('charView.currentHp')}: <strong data-testid="hp-current">{character.current_hp ?? 0}</strong></span>
            <span>{t('charView.maxHp')}: <strong>{effectiveStats.maxHp ?? '—'}</strong></span>
            <span>{t('charView.tempHp')}: <strong data-testid="hp-temp">{character.temp_hp}</strong></span>
          </div>
          <div className="flex flex-wrap gap-2">
            <input data-testid="hp-amount" className="w-20 rounded border border-border bg-background px-2 py-1 text-sm" type="number" min="1" value={hpAmount} onChange={(event) => setHpAmount(event.target.value)} aria-label={t('charView.amount')} />
            <ActionButton testId="take-damage" disabled={!hpValue || Boolean(pending)} onClick={() => hpValue && void runAction({ type: 'takeDamage', amount: hpValue })}>{t('charView.takeDamage')}</ActionButton>
            <ActionButton disabled={!hpValue || Boolean(pending)} onClick={() => hpValue && void runAction({ type: 'heal', amount: hpValue })}>{t('charView.heal')}</ActionButton>
            <ActionButton disabled={!hpValue || Boolean(pending)} onClick={() => hpValue && void runAction({ type: 'gainTempHp', amount: hpValue })}>{t('charView.gainTempHp')}</ActionButton>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded border border-border p-3">
            <h3 className="mb-2 text-sm font-medium">{t('charView.deathSaves')}</h3>
            <p className="mb-2 text-sm text-muted-foreground">
              {t('charView.successes')}: {character.death_save_successes}/3 · {t('charView.failures')}: {character.death_save_failures}/3
            </p>
            <div className="flex flex-wrap gap-2">
              <ActionButton disabled={(character.current_hp ?? 0) !== 0 || Boolean(pending)} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'success' })}>{t('charView.saveSuccess')}</ActionButton>
              <ActionButton disabled={(character.current_hp ?? 0) !== 0 || Boolean(pending)} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'failure' })}>{t('charView.saveFailure')}</ActionButton>
              <ActionButton disabled={(character.current_hp ?? 0) !== 0 || Boolean(pending)} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'criticalSuccess' })}>{t('charView.criticalSuccess')}</ActionButton>
              <ActionButton disabled={(character.current_hp ?? 0) !== 0 || Boolean(pending)} onClick={() => void runAction({ type: 'recordDeathSave', outcome: 'criticalFailure' })}>{t('charView.criticalFailure')}</ActionButton>
              <ActionButton onClick={() => void runAction({ type: 'resetDeathSaves' })}>{t('charView.reset')}</ActionButton>
            </div>
          </div>
          <div className="rounded border border-border p-3">
            <h3 className="mb-2 text-sm font-medium">{t('charView.hitDice')}</h3>
            <p className="mb-2 text-sm text-muted-foreground">{t('charView.remaining')}: {Math.max(0, character.level - character.hit_dice_used)} / {character.level}</p>
            <div className="flex gap-2">
              <input className="w-24 rounded border border-border bg-background px-2 py-1 text-sm" type="number" min="1" value={hitDieHealing} onChange={(event) => setHitDieHealing(event.target.value)} aria-label={t('charView.healingRoll')} />
              <ActionButton disabled={!hitDieHealingValue || Boolean(pending)} onClick={() => hitDieHealingValue && void runAction({ type: 'spendHitDie', healing: hitDieHealingValue })}>{t('charView.spendHitDie')}</ActionButton>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <ActionButton testId="short-rest" onClick={() => void runAction({ type: 'shortRest' })}>{t('charView.shortRest')}</ActionButton>
          <ActionButton onClick={() => void runAction({ type: 'longRest' })}>{t('charView.longRest')}</ActionButton>
        </div>
      </Section>

      <Section title={t('charView.proficiencies')}>
        {skillBonusEntries.length > 0 && (
          <div className="mb-4 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {skillBonusEntries.map(([skillId, bonus]) => {
              const state = expertise.includes(skillId)
                ? '双倍熟练'
                : skills.includes(skillId)
                  ? '有熟练'
                  : skillHalfProficiency[skillId]
                    ? '熟练加值的一半'
                    : '无熟练'
              return (
                <div
                  key={skillId}
                  className="flex items-center justify-between rounded border border-border px-2.5 py-1.5 text-sm"
                >
                  <span>{SKILL_LABELS[skillId] ?? formatId(skillId)}</span>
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
          <LabeledTags label={t('charView.savingThrows')} values={savingThrows} empty={t('charView.none')} />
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
      </Section>

      {(resistances.length > 0 || visions.length > 0 || capabilities.length > 0) && (
        <Section title={t('charView.ruleCapabilities')}>
          <div className="grid gap-4 sm:grid-cols-3">
            <LabeledTags label={t('charView.resistances')} values={resistances} empty={t('charView.none')} />
            <LabeledTags label={t('charView.visions')} values={visions} empty={t('charView.none')} />
            <LabeledTags label={t('charView.capabilityTags')} values={capabilities} empty={t('charView.none')} />
          </div>
        </Section>
      )}

      <Section title={t('charView.spellSlots')}>
        <div className="grid gap-2 sm:grid-cols-2">
          {spellSlots.map((total, index) => total > 0 && (
            <div key={index} className="flex items-center justify-between rounded border border-border px-3 py-2 text-sm">
              <span>{t('charView.levelSlot', { level: index + 1 })}</span>
              <span className="flex items-center gap-2">
                <strong data-testid={`regular-remaining-${index + 1}`}>{Math.max(0, total - (spellSlotsUsed[index] ?? 0))} / {total}</strong>
                <ActionButton testId={`spend-regular-${index + 1}`} disabled={(spellSlotsUsed[index] ?? 0) >= total || Boolean(pending)} onClick={() => void runAction({ type: 'spendSpellSlot', pool: 'regular', level: index + 1 })}>{t('charView.use')}</ActionButton>
              </span>
            </div>
          ))}
          {pactSlotsTotal > 0 && (
            <div className="flex items-center justify-between rounded border border-primary/50 px-3 py-2 text-sm">
              <span>{t('charView.pactSlot', { level: snapshot?.pactLevel ?? 0 })}</span>
              <span className="flex items-center gap-2">
                <strong data-testid="pact-remaining">{pactSlotsRemaining} / {pactSlotsTotal}</strong>
                <ActionButton testId="spend-pact" disabled={pactSlotsRemaining === 0 || Boolean(pending)} onClick={() => void runAction({ type: 'spendSpellSlot', pool: 'pact' })}>{t('charView.use')}</ActionButton>
              </span>
            </div>
          )}
          {!spellSlots.some((count) => count > 0) && pactSlotsTotal === 0 && <span className="text-sm text-muted-foreground">{t('charView.none')}</span>}
        </div>
      </Section>

      <Section title={t('charView.resources')}>
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.entries(resources).map(([resourceId, resource]) => (
            <div key={resourceId} className="flex items-center justify-between rounded border border-border px-3 py-2 text-sm">
              <span>{resource.name || formatId(resourceId)} · {resource.max - resource.used} / {resource.max} · {resource.reset === 'short' ? t('charView.shortRest') : t('charView.longRest')}</span>
              <span className="flex gap-2">
                <ActionButton disabled={resource.used >= resource.max || Boolean(pending)} onClick={() => void runAction({ type: 'useFeatureResource', resourceId })}>{t('charView.use')}</ActionButton>
                <ActionButton onClick={() => void runAction({ type: 'removeResource', resourceId })}>{t('charView.remove')}</ActionButton>
              </span>
            </div>
          ))}
        </div>
        {Object.keys(resources).length === 0 && <p className="text-sm text-muted-foreground">{t('charView.noResources')}</p>}
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          <input className="min-w-40 rounded border border-border bg-background px-2 py-1 text-sm" value={resourceName} onChange={(event) => setResourceName(event.target.value)} placeholder={t('charView.resourceName')} />
          <input className="w-24 rounded border border-border bg-background px-2 py-1 text-sm" type="number" min="1" value={resourceMax} onChange={(event) => setResourceMax(event.target.value)} aria-label={t('charView.maxUses')} />
          <select className="rounded border border-border bg-background px-2 py-1 text-sm" value={resourceReset} onChange={(event) => setResourceReset(event.target.value as 'short' | 'long')}>
            <option value="short">{t('charView.shortRest')}</option>
            <option value="long">{t('charView.longRest')}</option>
          </select>
          <ActionButton onClick={addResource}>{t('charView.addResource')}</ActionButton>
        </div>
      </Section>

      <Section title={t('charView.featuresCount', { count: character.features.length })}>
        {character.features.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {character.features.map((feature, index) => (
              <div key={`${feature.feature_id}-${index}`} className="rounded border border-border bg-muted/20 p-2">
                <p className="text-sm font-medium">{feature.name || formatId(feature.feature_id ?? t('charView.unknown'))}</p>
                <p className="text-xs text-muted-foreground">{feature.source_type ?? t('charView.rules')}{feature.level_gained ? ` · Lv.${feature.level_gained}` : ''}</p>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-muted-foreground">{t('charView.noFeatures')}</p>}
      </Section>

      {character.spells.length > 0 && (
        <Section title={t('charView.spellsCount', { count: character.spells.length })}>
          <div className="space-y-3">
            {[...spellsByLevel.entries()].sort(([a], [b]) => a - b).map(([level, spells]) => (
              <div key={level}>
                <p className="mb-1 text-xs font-medium text-muted-foreground">{level === 0 ? t('charView.cantrips') : t('charView.spellLevel', { level })}</p>
                <div className="flex flex-wrap gap-1.5">
                  {spells.map((spell) => (
                    <span key={spell.spell_id} className="rounded border border-border px-2 py-0.5 text-xs" title={spell.name_en}>
                      {(isZh ? spell.name_zh || spell.name_en : spell.name_en || spell.name_zh) || formatId(spell.spell_id)}
                      {spell.is_always_prepared === 1 ? ` · ${t('charView.alwaysPrepared')}` : spell.is_prepared === 1 ? ` · ${t('charView.prepared')}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title={t('charView.equipmentCount', { count: character.inventory.length })}>
        {character.inventory.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {character.inventory.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 rounded border border-border px-3 py-2 text-sm">
                <span>
                  <span>{item.custom_name || (isZh ? item.name_zh || item.name_en : item.name_en || item.name_zh) || formatId(item.equipment_id ?? t('charView.customItem'))}</span>
                  <span className="ml-1 text-muted-foreground">×{item.quantity}</span>
                </span>
                <span className="flex gap-2">
                  <ActionButton disabled={!item.id} onClick={() => item.id && void runAction({ type: 'updateInventory', itemId: item.id, isEquipped: item.is_equipped !== 1 })}>{item.is_equipped === 1 ? t('charView.unequip') : t('charView.equip')}</ActionButton>
                  <ActionButton disabled={!item.id} onClick={() => item.id && void runAction({ type: 'removeInventory', itemId: item.id })}>{t('charView.remove')}</ActionButton>
                </span>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-muted-foreground">{t('charView.noEquipment')}</p>}
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          <input data-testid="inventory-name" className="min-w-48 rounded border border-border bg-background px-2 py-1 text-sm" value={inventoryName} onChange={(event) => setInventoryName(event.target.value)} placeholder={t('charView.customItemName')} />
          <input className="w-20 rounded border border-border bg-background px-2 py-1 text-sm" type="number" min="1" value={inventoryQuantity} onChange={(event) => setInventoryQuantity(event.target.value)} aria-label={t('charView.quantity')} />
          <ActionButton testId="add-inventory" onClick={addInventory}>{t('charView.addItem')}</ActionButton>
        </div>
      </Section>

      <Section title={t('charView.currency')}>
        <p data-testid="currency-summary" className="text-sm">{character.gold} gp · {character.silver} sp · {character.copper} cp</p>
        <div className="flex flex-wrap gap-2">
          {(['gold', 'silver', 'copper'] as const).map((key) => (
            <label key={key} className="text-xs text-muted-foreground">
              {t(`charView.${key}`)}
              <input data-testid={`currency-${key}`} className="ml-2 w-24 rounded border border-border bg-background px-2 py-1 text-sm" type="number" min="0" value={currency[key]} onChange={(event) => setCurrency((current) => ({ ...current, [key]: event.target.value }))} />
            </label>
          ))}
          <ActionButton testId="save-currency" onClick={saveCurrency}>{t('charView.saveCurrency')}</ActionButton>
        </div>
      </Section>

      <Section title={t('charView.customOverrides')}>
        <div className="grid gap-3 sm:grid-cols-2">
          {OVERRIDE_KEYS.map((key) => (
            <div key={key} className="rounded border border-border p-3 text-sm">
              <p className="mb-2 font-medium">{t(`charView.override.${key}`)} · {t('charView.currentDefault')}: {effectiveStats[key] ?? '—'}</p>
              <div className="flex gap-2">
                <input data-testid={`override-${key}`} className="w-24 rounded border border-border bg-background px-2 py-1 text-sm" type="number" value={overrideValues[key]} onChange={(event) => setOverrideValues((current) => ({ ...current, [key]: event.target.value }))} />
                <ActionButton testId={`save-override-${key}`} onClick={() => saveOverride(key)}>{t('charView.apply')}</ActionButton>
                <ActionButton testId={`reset-override-${key}`} disabled={!(key in overrides)} onClick={() => void runAction({ type: 'resetOverride', key })}>{t('charView.restoreDefault')}</ActionButton>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {character.notes && <Section title={t('charView.notes')}><p className="whitespace-pre-wrap text-sm text-muted-foreground">{character.notes}</p></Section>}
      {snapshot && (snapshot.warnings ?? []).length > 0 && (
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
  return <button data-testid={testId} type="button" disabled={disabled} className="rounded border border-border px-2.5 py-1 text-xs hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40" onClick={onClick}>{children}</button>
}

function Stat({ label, value, testId }: { label: string; value: string | number; testId?: string }) {
  return <div><div className="text-xs text-muted-foreground">{label}</div><div data-testid={testId} className="text-xl font-bold">{value}</div></div>
}

function TagList({ values, empty }: { values: string[]; empty: string }) {
  if (values.length === 0) return <span className="text-sm text-muted-foreground">{empty}</span>
  return <div className="flex flex-wrap gap-1.5">{values.map((value) => <span key={value} className="rounded border border-border px-2 py-0.5 text-xs">{formatId(value)}</span>)}</div>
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
                {formatId(value)}
                {expertiseSet.has(value) && (
                  <strong className="text-[10px] font-medium text-primary">
                    双倍熟练
                  </strong>
                )}
              </span>
            ))}
          </div>
        )}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-3 rounded-lg border border-border p-4"><h2 className="text-base font-semibold">{title}</h2>{children}</section>
}
