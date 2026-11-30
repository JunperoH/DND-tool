import { inventoryItemKey } from '../../shared/inventory-identity';
import { DIVINE_MAGIC, divineAffinityOwner } from '../../shared/sorcerer-origin';
import { EYES_OF_THE_DARK } from '../../shared/shadow-magic';
import { createComputedSnapshot } from '../../shared/computed-character';
import type { ComputedCharacter } from '@/engine/types';
import type { AbilityBonus, AbilityScores, LevelChoice } from '@/engine/types';
import { ABILITY_KEYS } from '@/engine/types';
import { computeFinalAbilityScores } from '@/engine/ability-scores';
import { characterLifeStatus } from '../../shared/character-runtime';
import { readCombatState } from '../../shared/combat';
import { isManagedSorcererSpellOwner, sorcererBonusSpells, withoutManagedSorcererSpellChoices } from './sorcerer-bonus-spells';
import { STRIXHAVEN_INITIATE, STRIXHAVEN_MASCOT } from '../engine/strixhaven.js';
import type { FeatureChoice, WizardSnapshot } from '@/stores/character-creation';
import {
  CHARACTER_DATA_VERSION,
  type CharacterSaveDocument,
  type CharacterSpellDocument,
} from '../../shared/character-document';

export type RuntimeCharacterState = Partial<Pick<CharacterSaveDocument,
  | 'current_hp'
  | 'life_status'
  | 'temp_hp'
  | 'death_save_successes'
  | 'death_save_failures'
  | 'hit_dice_used'
  | 'hit_dice_pools_json'
  | 'spell_slots_used_json'
  | 'pact_slots_used'
  | 'feature_resources_json'
  | 'custom_overrides_json'
  | 'combat_state_json'
  | 'custom_ability_scores_json'
  | 'custom_proficiency_bonus'
  | 'portrait_data_url'
  | 'notes'>>;

export interface BuildCharacterDocumentOptions {
  snapshot: WizardSnapshot;
  computed: ComputedCharacter;
  selectedSpells: string[];
  spellcastingSources?: ReadonlyMap<string, string>;
  existing?: RuntimeCharacterState | null;
  generatedAt?: string;
}

interface StoredClassRecord {
  class_id: string;
  subclass_id?: string | null;
  level: number;
  hit_die_rolls?: string | null;
}

interface StoredLevelChoiceRecord {
  class_id?: string;
  level?: number;
  choice_type?: string;
  ability_scores_json?: string | null;
  feat_id?: string | null;
}

interface StoredRuleChoiceRecord {
  choice_id?: string;
  option_id?: string;
  option_type?: string;
  owner_type?: string | null;
  owner_id?: string | null;
  class_id?: string | null;
  level?: number;
  name?: string | null;
  metadata_json?: string | null;
}

interface StoredSpellRecord {
  spell_id: string;
  is_always_prepared?: number;
  grant_owner_id?: string | null;
  spellcasting_source?: string | null;
}

interface StoredInventoryRecord {
  item_details_json?: string | null;
  id?: number;
  instance_id?: string | null;
  equipment_id?: string | null;
  custom_name?: string | null;
  custom_weight?: number | null;
  quantity: number;
  is_equipped: number;
  notes?: string | null;
}

export interface StoredCharacterDocument {
  name: string;
  player_name?: string | null;
  race_id?: string | null;
  subrace_id?: string | null;
  background_id?: string | null;
  ability_scores_json: string;
  skill_prof_json?: string | null;
  input_json?: string | null;
  gold: number;
  silver: number;
  copper: number;
  classes: StoredClassRecord[];
  levelChoices: StoredLevelChoiceRecord[];
  ruleChoices: StoredRuleChoiceRecord[];
  spells: StoredSpellRecord[];
  inventory: StoredInventoryRecord[];
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  try {
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function savedHitDice(character: StoredCharacterDocument, classId: string): number[] {
  const row = character.classes.find((item) => item.class_id === classId);
  return parseJson<number[]>(row?.hit_die_rolls, []);
}

function migrateStoredSnapshot(
  raw: Record<string, unknown>,
  character: StoredCharacterDocument,
): WizardSnapshot | null {
  if ((raw.version !== 1 && raw.version !== 2)
      || typeof raw.raceId !== 'string'
      || !Array.isArray(raw.classes)
      || !Array.isArray(raw.levelChoices)
      || !Array.isArray(raw.customRacialBonuses)
      || !Array.isArray(raw.selectedSpells)
      || !Array.isArray(raw.skillProficiencies)
      || typeof raw.backgroundId !== 'string'
      || typeof raw.baseAbilityScores !== 'object'
      || raw.baseAbilityScores === null
      || typeof raw.featureChoices !== 'object'
      || raw.featureChoices === null) {
    return null;
  }
  const stored = raw as unknown as Omit<WizardSnapshot, 'version' | 'abilityScoresAreFinal'> & {
    version: 1 | 2;
    abilityScoresAreFinal?: boolean;
  };
  return {
    ...stored,
    version: 2,
    abilityScoresAreFinal: raw.version === 2
      ? Boolean(stored.abilityScoresAreFinal)
      : false,
    classes: stored.classes.map((item) => ({
      ...item,
      hitDieRolls: item.hitDieRolls
        ? [...item.hitDieRolls]
        : savedHitDice(character, item.classId),
      hitPointMethods: item.hitPointMethods ? [...item.hitPointMethods] : undefined,
    })),
  };
}

export function restoreCharacterDocument(
  character: StoredCharacterDocument,
): WizardSnapshot {
  const liveInventory = character.inventory.map((item, index) => ({
    ...(Object.hasOwn(item, 'item_details_json') ? { itemDetailsJson: item.item_details_json ?? null } : {}),
    ...(item.instance_id || item.id !== undefined ? { instanceId: inventoryItemKey(item, index) } : {}),
    equipmentId: item.equipment_id ?? '',
    ...(item.custom_name ? { customName: item.custom_name } : {}),
    customWeight: item.custom_weight ?? null,
    quantity: item.quantity,
    isEquipped: item.is_equipped === 1,
    ...(item.notes != null ? { notes: item.notes } : {}),
  }));
  const stored = parseJson<Record<string, unknown> | null>(character.input_json, null);
  if (stored) {
    const migrated = migrateStoredSnapshot(stored, character);
    if (migrated) return {
      ...migrated,
      featureChoices: withoutManagedSorcererSpellChoices(migrated.featureChoices),
      characterName: character.name,
      playerName: character.player_name ?? '',
      inventory: liveInventory,
      gold: character.gold,
      silver: character.silver,
      copper: character.copper,
    };
  }

  const finalScores = parseJson<AbilityScores>(character.ability_scores_json, {
    str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10,
  });
  const levelChoices: LevelChoice[] = character.levelChoices.map((row) => ({
    classId: String(row.class_id ?? ''),
    level: Number(row.level ?? 1),
    type: row.choice_type === 'feat' ? 'feat' : 'asi',
    abilityIncreases: parseJson(
      typeof row.ability_scores_json === 'string' ? row.ability_scores_json : null,
      undefined,
    ),
    featId: typeof row.feat_id === 'string' ? row.feat_id : undefined,
  }));
  const featureChoices: Record<string, FeatureChoice[]> = {};
  const obsoleteBonusChoices = new Set<string>();
  for (const row of character.ruleChoices) {
    if (row.option_type === 'spell' && isManagedSorcererSpellOwner(row.owner_id)) {
      if (row.option_id) obsoleteBonusChoices.add(row.option_id);
      continue;
    }
    const choiceId = String(row.choice_id ?? '');
    if (!choiceId) continue;
    const option: FeatureChoice = {
      id: String(row.option_id ?? ''),
      choiceId,
      ownerType: String(row.owner_type ?? ''),
      ownerId: String(row.owner_id ?? ''),
      optionType: String(row.option_type ?? ''),
      classId: typeof row.class_id === 'string' ? row.class_id : undefined,
      level: Number(row.level ?? 0),
      name_zh: typeof row.name === 'string' ? row.name : null,
      name_en: typeof row.name === 'string' ? row.name : String(row.option_id ?? ''),
      metadata_json: typeof row.metadata_json === 'string' ? row.metadata_json : null,
    };
    featureChoices[choiceId] = [...(featureChoices[choiceId] ?? []), option];
  }
  return {
    version: 2,
    raceId: character.race_id ?? '',
    subraceId: character.subrace_id ?? '',
    classes: character.classes.map((item) => ({
      classId: item.class_id,
      subclassId: item.subclass_id ?? undefined,
      level: item.level,
      hitDieRolls: parseJson<number[]>(item.hit_die_rolls, []),
    })),
    backgroundId: character.background_id ?? '',
    abilityMode: 'manual',
    baseAbilityScores: finalScores,
    abilityScoresAreFinal: true,
    racialBonusMode: 'tasha',
    customRacialBonuses: [],
    skillProficiencies: parseJson(character.skill_prof_json, []),
    selectedSpells: character.spells
      .filter(spell => spell.is_always_prepared !== 1 && !isManagedSorcererSpellOwner(spell.grant_owner_id)
        && (spell.spellcasting_source || !obsoleteBonusChoices.has(spell.spell_id)))
      .map((spell) => spell.spell_id),
    levelChoices,
    featureChoices,
    inventory: liveInventory,
    equipmentMode: character.inventory.length > 0 ? 'free' : 'package',
    equipmentPackageChoices: {},
    equipmentCategoryChoices: {},
    gold: character.gold,
    silver: character.silver,
    copper: character.copper,
    characterName: character.name,
    playerName: character.player_name ?? '',
  };
}

/** Rebase settled scores against the same racial/ASI/feat contributions that
 * the editor will apply. Unknown historical/manual adjustments remain in the
 * residual base scores. Re-running this migration is a no-op.
 */
export async function prepareLegacyCharacterForEditing(
  snapshot: WizardSnapshot,
  loadFeatAbilityIncrease: (featId: string) => Promise<string | null>,
  racialBonuses: AbilityBonus[] = [],
): Promise<WizardSnapshot> {
  if (!snapshot.abilityScoresAreFinal) return snapshot;
  const choices = Object.values(snapshot.featureChoices).flat();
  const featIds = [...new Set([
    ...snapshot.levelChoices.flatMap((choice) => choice.type === 'feat' && choice.featId ? [choice.featId] : []),
    ...choices.filter((choice) => choice.optionType === 'feat').map((choice) => choice.id),
  ])];
  // Failed rule lookup must block editing, otherwise an unknown bonus could be
  // silently applied for a second time on the next save.
  const featBonuses = await Promise.all(featIds.map(loadFeatAbilityIncrease));
  for (const choice of choices) {
    if (choice.ownerType === 'feat' && choice.optionType === 'ability_score'
        && ABILITY_KEYS.includes(choice.id as keyof AbilityScores)) {
      featBonuses.push(JSON.stringify({ [choice.id]: 1 }));
    }
  }
  const contributions = computeFinalAbilityScores(
    { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
    racialBonuses, snapshot.levelChoices, featBonuses,
  );
  const baseAbilityScores = { ...snapshot.baseAbilityScores };
  for (const ability of ABILITY_KEYS) baseAbilityScores[ability] -= contributions[ability];
  return {
    ...snapshot,
    baseAbilityScores,
    abilityScoresAreFinal: false,
    racialBonusMode: snapshot.racialBonusMode === 'tasha' && snapshot.customRacialBonuses.length > 0 ? 'tasha' : 'default',
  };
}

export function buildCharacterDocument({
  snapshot: draft,
  computed,
  selectedSpells,
  spellcastingSources,
  existing,
  generatedAt = new Date().toISOString(),
}: BuildCharacterDocumentOptions): CharacterSaveDocument {
  const activeBonus = sorcererBonusSpells(draft.classes, readCombatState(existing?.combat_state_json).classState.sorcerer);
  const snapshot = {
    ...draft,
    featureChoices: withoutManagedSorcererSpellChoices(draft.featureChoices),
    selectedSpells: draft.selectedSpells.filter(id => !activeBonus?.ids.includes(id)),
  };
  const obsoleteBonusChoices = new Set(Object.values(draft.featureChoices).flat()
    .filter(choice => choice.optionType === 'spell' && isManagedSorcererSpellOwner(choice.ownerId))
    .map(choice => choice.id));
  const retainedSpells = new Set([
    ...snapshot.selectedSpells,
    ...Object.values(snapshot.featureChoices).flat().filter(choice => choice.optionType === 'spell').map(choice => choice.id),
  ]);
  const ordinarySpells = new Set(snapshot.selectedSpells);
  const distinctFeatureSpells = new Set(computed.grantedSpells.filter(spell => spell.grantOwnerType === 'background'
    || spell.grantOwnerType === 'feat' && [STRIXHAVEN_INITIATE, STRIXHAVEN_MASCOT].includes(spell.grantOwnerId)).map(spell => spell.id));
  const ordinaryAndSelectedGrants = selectedSpells.filter(id =>
    !activeBonus?.ids.includes(id) && (!obsoleteBonusChoices.has(id) || retainedSpells.has(id))
    && (!distinctFeatureSpells.has(id) || ordinarySpells.has(id)));
  const primaryClass = snapshot.classes[0];
  const totalLevel = snapshot.classes.reduce((sum, item) => sum + item.level, 0);
  const customOverrides = parseJson<Partial<Record<'maxHp', number>>>(
    existing?.custom_overrides_json,
    {},
  );
  const persistedMaxHp = Number.isInteger(customOverrides.maxHp)
    && (customOverrides.maxHp ?? 0) > 0
    ? customOverrides.maxHp as number
    : computed.maxHp;
  const persistedCurrentHp = Math.min(
    persistedMaxHp,
    Math.max(0, existing?.current_hp ?? persistedMaxHp),
  );
  const previousSpellSlotsUsed = parseJson<number[]>(
    existing?.spell_slots_used_json,
    [],
  );
  const slotCount = Math.max(computed.spellSlots.length, previousSpellSlotsUsed.length);
  const persistedSpellSlotsUsed = slotCount > 0
    ? JSON.stringify(Array.from({length: slotCount}, (_, index) => Math.max(0, previousSpellSlotsUsed[index] ?? 0)))
    : null;
  const persistedSpells = new Map<string, CharacterSpellDocument>(
    ordinaryAndSelectedGrants.map((spellId) => [
      spellId,
      {
        spell_id: spellId,
        is_prepared: 0,
        is_always_prepared: 0,
        casting_origin: 'class' as const,
        spellcasting_source: spellcastingSources?.get(spellId) ?? (
          snapshot.classes.length === 1 && snapshot.classes[0].classId === 'sorcerer' && snapshot.classes[0].subclassId === 'divine-soul' ? 'sorcerer' : null
        ),
        grant_owner_type: null,
        grant_owner_id: null,
      },
    ]),
  );
  const grants = computed.grantedSpells.filter(spell => !isManagedSorcererSpellOwner(spell.grantOwnerId));
  if (activeBonus && computed.grantedSpells.some(spell => spell.grantOwnerId === activeBonus.owner)) {
    grants.push(...activeBonus.ids.map(id => ({
      id,
      prepared: false,
      spellcastingSource: 'sorcerer',
      grantOwnerType: 'class_feature',
      grantOwnerId: activeBonus.owner,
    })));
  }
  for (const spell of grants) {
    const ordinary = persistedSpells.get(spell.id);
    persistedSpells.set(spell.id, {
      spell_id: spell.id,
      is_prepared: spell.prepared ? 1 : 0,
      is_always_prepared: spell.prepared ? 1 : 0,
      casting_origin: ordinary ? 'class' : 'feature',
      spellcasting_source: ordinary && distinctFeatureSpells.has(spell.id)
        ? ordinary.spellcasting_source
        : spell.grantOwnerId === EYES_OF_THE_DARK && ordinary?.spellcasting_source
          ? ordinary.spellcasting_source : spell.spellcastingSource,
      grant_owner_type: spell.grantOwnerType,
      grant_owner_id: spell.grantOwnerId,
    });
  }
  if (snapshot.classes.some(cls => cls.classId === 'sorcerer' && cls.subclassId === 'divine-soul')
      && computed.features.some(feature => feature.id === DIVINE_MAGIC)) {
    for (const choice of Object.values(snapshot.featureChoices).flat()) {
      if (choice.optionType !== 'spell' || choice.ownerType !== 'class_feature' || !divineAffinityOwner(choice.ownerId)
          || !computed.features.some(feature => feature.id === choice.ownerId) || !persistedSpells.has(choice.id)) continue;
      persistedSpells.set(choice.id, {spell_id: choice.id, is_prepared: 0, is_always_prepared: 0,
        casting_origin: 'feature', spellcasting_source: 'sorcerer', grant_owner_type: 'class_feature', grant_owner_id: choice.ownerId});
    }
  }
  const baseFeatures = computed.features.map((feature) => ({
    feature_id: feature.id,
    name: feature.name,
    description: feature.description,
    source_type: feature.source,
    level_gained: feature.level,
  }));
  const companionFeatures = Object.values(snapshot.featureChoices).flatMap(
    (choices) => choices
      .filter((choice) => choice.optionType === 'companion')
      .map((choice) => ({
        feature_id: choice.id,
        name: choice.name_zh || choice.name_en || choice.id,
        description: '职业特性选择的野兽伙伴',
        source_type: 'choice',
        level_gained: choice.level,
      })),
  );
  const features = [
    ...new Map(
      [...baseFeatures, ...companionFeatures].map((feature) => [
        feature.feature_id,
        feature,
      ]),
    ).values(),
  ];
  const computedSnapshot = createComputedSnapshot(computed, generatedAt);
  return {
    name: snapshot.characterName,
    portrait_data_url: existing?.portrait_data_url ?? null,
    player_name: snapshot.playerName.trim() || null,
    race_id: snapshot.raceId,
    subrace_id: snapshot.subraceId || null,
    background_id: snapshot.backgroundId,
    class_id: primaryClass?.classId ?? '',
    subclass_id: primaryClass?.subclassId || null,
    level: totalLevel,
    rule_version: 'phb2014',
    data_version: CHARACTER_DATA_VERSION,
    input_json: JSON.stringify(snapshot),
    computed_snapshot_json: JSON.stringify(computedSnapshot),
    ability_scores_json: JSON.stringify(computed.abilityScores),
    custom_ability_scores_json: existing?.custom_ability_scores_json ?? null,
    skill_prof_json: JSON.stringify([...computed.skillProfs]),
    saving_throw_prof_json: JSON.stringify([...computed.savingThrowProfs]),
    armor_prof_json: JSON.stringify(computed.armorProfs),
    weapon_prof_json: JSON.stringify(computed.weaponProfs),
    tool_prof_json: JSON.stringify(computed.toolProfs),
    language_json: JSON.stringify(computed.languages),
    custom_traits_json: JSON.stringify({
      resistances: computed.resistances,
      visions: computed.visions,
      capabilities: computed.capabilities,
      stats: computed.ruleInterpretation.stats,
      diagnostics: computed.ruleInterpretation.diagnostics,
    }),
    gold: snapshot.gold,
    silver: snapshot.silver,
    copper: snapshot.copper,
    max_hp: persistedMaxHp,
    current_hp: persistedCurrentHp,
    life_status: characterLifeStatus(persistedCurrentHp, existing?.death_save_failures, existing?.life_status),
    temp_hp: existing?.temp_hp ?? 0,
    death_save_successes: persistedCurrentHp === 0 ? existing?.death_save_successes ?? 0 : 0,
    death_save_failures: persistedCurrentHp === 0 ? existing?.death_save_failures ?? 0 : 0,
    hit_dice_used: Math.max(0, existing?.hit_dice_used ?? 0),
    hit_dice_pools_json: existing?.hit_dice_pools_json ?? null,
    custom_proficiency_bonus: existing?.custom_proficiency_bonus ?? null,
    spell_slots_used_json: persistedSpellSlotsUsed,
    pact_slots_used: Math.max(0, existing?.pact_slots_used ?? 0),
    feature_resources_json: existing?.feature_resources_json ?? '{}',
    custom_overrides_json: existing?.custom_overrides_json ?? '{}',
    combat_state_json: existing?.combat_state_json ?? null,
    notes: existing?.notes ?? null,
    proficiency_bonus: computed.proficiencyBonus,
    spellcasting_ability_id: computed.spellcastingAbility,
    spell_slots_total_json: computed.spellSlots.length > 0
      ? JSON.stringify(computed.spellSlots)
      : null,
    _classes: snapshot.classes.map((item) => ({
      class_id: item.classId,
      subclass_id: item.subclassId || null,
      level: item.level,
      hit_die_rolls: JSON.stringify(item.hitDieRolls ?? []),
      spellcasting_ability: null,
    })),
    _level_choices: snapshot.levelChoices.map((choice) => ({
      class_id: choice.classId,
      level: choice.level,
      choice_type: choice.type,
      ability_scores_json: choice.abilityIncreases
        ? JSON.stringify(choice.abilityIncreases)
        : null,
      feat_id: choice.featId || null,
    })),
    _spells: [...persistedSpells.values()],
    _inventory: snapshot.inventory.map((item) => ({
      ...(item.itemDetailsJson !== undefined ? { item_details_json: item.itemDetailsJson } : {}),
      ...(item.instanceId ? { instance_id: item.instanceId } : {}),
      equipment_id: item.equipmentId || null,
      ...(item.customName ? { custom_name: item.customName } : {}),
      custom_weight: item.customWeight ?? null,
      quantity: item.quantity,
      is_equipped: item.isEquipped ? 1 : 0,
      ...(item.notes != null ? { notes: item.notes } : {}),
    })),
    _features: features,
    _rule_choices: Object.values(snapshot.featureChoices).flatMap((choices) =>
      choices.map((choice) => ({
        choice_id: choice.choiceId,
        option_type: choice.optionType,
        option_id: choice.id,
        owner_type: choice.ownerType,
        owner_id: choice.ownerId,
        class_id: choice.classId || null,
        level: choice.level,
        name: choice.name_zh || choice.name_en,
        metadata_json: choice.metadata_json,
      })),
    ),
  };
}
