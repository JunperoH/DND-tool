import type {DimensionDoorMigrationReview} from '../../shared/dimension-door-state';
import type {ReincarnationAction,ReincarnationSources,ReincarnationPreview,ReincarnationPreviewSelection} from '../../shared/reincarnation-action';
// ============================================================
// API Client — thin wrapper over fetch for rule data
// ============================================================
import type {
  CharacterExportDocument,
  CharacterPatchDocument,
  CharacterRecord,
} from '../../shared/character-document';
import type { CharacterAction } from '../../shared/character-action';
import { useWizardStore } from '@/stores/character-creation';
import { isExpansionRuleSource } from '@/lib/source-labels';
import i18n from '@/i18n';
import type { InfusionReview, InfusionRepair, InfusionRepairPreview } from '../../shared/infusion-review';

export type { CharacterExportDocument, CharacterRecord } from '../../shared/character-document';
export type { CharacterAction } from '../../shared/character-action';

const BASE = '/api';

export class RuleValidationError extends Error {}
async function responseError(response: Response, fallback: string): Promise<Error> {
  const detail = await response.json().catch(() => null) as { error?: string; code?: string; messages?: Array<{ zh: string; en: string }> } | null;
  if (detail && ['invalid-infusion-learning','invalid-sorcerer-learning'].includes(detail.code ?? '') && Array.isArray(detail.messages)) {
    const zh = (i18n.resolvedLanguage ?? i18n.language).startsWith('zh');
    return new RuleValidationError(detail.messages.map(message => zh ? message.zh : message.en).join(zh ? '；' : '; '));
  }
  const zh = (i18n.resolvedLanguage ?? i18n.language).startsWith('zh');
  if (detail?.error === 'Resolve the pending concentration save or end concentration before continuing') return new Error(zh ? '请先处理受伤后的专注豁免，或结束专注。' : detail.error);
  if (response.status === 409) return new Error(zh ? '角色已在其他操作中更新，请刷新后重试。' : 'Character changed; refresh and retry.');
  return new Error(typeof detail?.error === 'string' ? detail.error : fallback);
}

interface SourcedRuleEntity {
  source?: string | null;
}

function ruleSourceEnabled(source: string | null | undefined): boolean {
  if (!isExpansionRuleSource(source)) return true;
  return (useWizardStore.getState().enabledExpansionSources as readonly string[])
    .includes(source!);
}

function filterRuleEntities<T extends SourcedRuleEntity>(items: T[]): T[] {
  return items.filter((item) => ruleSourceEnabled(item.source));
}

function requireEnabledRuleEntity<T extends SourcedRuleEntity>(item: T): T {
  if (!ruleSourceEnabled(item.source)) {
    throw new Error('当前规则范围未启用扩展模组');
  }
  return item;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`API ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await responseError(res, `API POST ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

async function del<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`API DELETE ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

async function put<T>(path: string, body: unknown, expected?: { revision?: number; buildRevision?: number }): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(expected?.revision !== undefined ? { 'If-Match': String(expected.revision) } : {}), ...(expected?.buildRevision !== undefined ? { 'If-Unmodified-Build': String(expected.buildRevision) } : {}) },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await responseError(res, res.status === 409 ? 'character-conflict' : `API PUT ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

// ---- Rule data (read-only) ----

export interface RaceSummary {
  id: string;
  index_key: string;
  source?: string;
  name_en: string;
  name_zh: string | null;
  speed: number;
  size: string;
  ability_bonuses_json: string | null;
  languages_json: string | null;
  traits_json: string | null;
  subraces_json: string | null;
  subraces: SubraceSummary[];
  is_customizable?: number;
  choices?: RuleChoiceSummary[];
  grants?: RuleGrantSummary[];
  effects?: RuleEffectSummary[];
}

export interface SubraceSummary {
  id: string;
  index_key: string;
  source?: string;
  name_en: string;
  name_zh: string | null;
  ability_bonuses_json: string | null;
  traits_json: string | null;
  choices?: RuleChoiceSummary[];
  traits?: RaceTraitSummary[];
  grants?: RuleGrantSummary[];
  effects?: RuleEffectSummary[];
}

export interface RaceTraitSummary {
  id: string;
  source?: string;
  name_en: string;
  name_zh: string | null;
  description_en: string | null;
  description_zh: string | null;
  choices?: RuleChoiceSummary[];
  grants?: RuleGrantSummary[];
  effects?: RuleEffectSummary[];
}

export interface RaceDetail extends RaceSummary {
  traits: RaceTraitSummary[];
}

export interface ClassSummary {
  id: string;
  index_key: string;
  source?: string;
  name_en: string;
  name_zh: string | null;
  hit_die: number;
  spellcasting_ability_id: string | null;
  spellcasting_type: string | null;
  saving_throws_json: string | null;
  armor_prof_json: string | null;
  weapon_prof_json: string | null;
  tool_prof_desc_zh: string | null;
  skill_count: number;
  skill_options_json: string | null;
  multiclass_prereq_json: string | null;
  starting_equipment_json: string | null;
  choices?: RuleChoiceSummary[];
  grants?: RuleGrantSummary[];
  effects?: RuleEffectSummary[];
}

export interface SpellSummary {
  id: string;
  index_key: string;
  source?: string;
  name_en: string;
  name_zh: string | null;
  level: number;
  school_id: string | null;
  casting_time: string;
  range: string;
  components: string | null;
  duration: string;
  concentration: number;
  ritual: number;
  school_name_zh: string | null;
}

export interface FeatureSummary {
  id: string;
  index_key: string;
  class_id: string;
  subclass_id: string | null;
  source?: string;
  name_en: string;
  name_zh: string | null;
  level: number;
  description_en: string | null;
  description_zh: string | null;
  choices_json: string | null;
  feature_type: string;
  choices?: RuleChoiceSummary[];
  grants?: RuleGrantSummary[];
  effects?: RuleEffectSummary[];
}

export interface RuleChoiceOptionSummary {
  choice_id: string;
  option_type: string;
  option_id: string;
  name_en: string | null;
  name_zh: string | null;
  sort_order: number;
  is_default: number;
  metadata_json: string | null;
}

export interface RuleChoiceSummary {
  id: string;
  owner_type: string;
  owner_id: string;
  name_en: string;
  name_zh: string | null;
  choice_type: string;
  level: number;
  choose_count: number;
  replace_count: number;
  option_filter_json: string | null;
  condition_json: string | null;
  options?: RuleChoiceOptionSummary[];
}

export interface RuleGrantSummary {
  id: number;
  owner_type: string;
  owner_id: string;
  granted_type: string;
  granted_id: string;
  level: number;
  optional: number;
  condition_json: string | null;
}

export interface RuleEffectSummary {
  id: number;
  owner_type: string;
  owner_id: string;
  effect_type: string;
  target: string | null;
  operation: string;
  value_json: string | null;
  condition_json: string | null;
  level: number;
  priority: number;
}

export interface RuleChoiceResolutionResponse {
  choice: RuleChoiceSummary;
  resolution: {
    source: 'static' | 'dynamic';
    status: 'resolved' | 'missing_data' | 'unsupported';
    option_count: number;
    warnings: string[];
  };
  options: RuleChoiceOptionSummary[];
}

export interface RuleDiagnosticsResponse {
  totals: {
    grants: number;
    effects: number;
    classifiedEffects: number;
  };
  grantTypes: Record<string, number>;
  effectCategories: Record<string, number>;
  invalidGrantTargets: unknown[];
  unsupportedEffects: unknown[];
  malformedPayloads: unknown[];
  duplicateGrants: number;
  duplicateEffects: number;
  ready: boolean;
}

export interface BackgroundSummary {
  id: string;
  index_key: string;
  source?: string;
  name_en: string;
  name_zh: string | null;
  skill_prof_json: string | null;
  tool_prof_desc_en: string | null;
  tool_prof_desc_zh: string | null;
  language_count: number;
  equipment_json: string | null;
  feature_name_en: string | null;
  feature_name_zh: string | null;
  feature_desc_en: string | null;
  feature_desc_zh: string | null;
  choices?: RuleChoiceSummary[];
}

export interface SkillSummary {
  id: string;
  name_en: string;
  name_zh: string | null;
  ability_id: string;
}

export interface FeatSummary {
  id: string;
  index_key: string;
  source?: string;
  name_en: string;
  name_zh: string | null;
  prerequisite_en: string | null;
  prerequisite_zh: string | null;
  description_zh: string | null;
  description_en?: string | null;
  ability_increase_json: string | null;
}

export interface FeatDetail extends FeatSummary {
  choices?: RuleChoiceSummary[];
  grants?: RuleGrantSummary[];
  effects?: RuleEffectSummary[];
}

export interface EquipmentSummary {
  source?: string;
  id: string;
  index_key: string;
  name_en: string;
  name_zh: string | null;
  category: string;
  subcategory: string | null;
  cost_cp: number;
  weight: number;
  damage_dice: string | null;
  damage_type_id: string | null;
  properties_json: string | null;
  weapon_range_json: string | null;
  armor_class: number | null;
  dex_bonus_max: number | null;
  stealth_disadvantage: number;
  str_minimum: number;
}

export interface CharacterClassRecord {
  class_id: string;
  subclass_id: string | null;
  level: number;
  hit_die_rolls: string | null;
  spellcasting_ability: string | null;
}

export interface CharacterSpellRecord {
  id: number;
  spell_id: string;
  is_prepared: number;
  is_always_prepared: number;
  name_en?: string;
  name_zh?: string | null;
  level?: number;
  school_id?: string | null;
}

export interface CharacterInventoryRecord {
  id: number;
  equipment_id: string | null;
  custom_name: string | null;
  quantity: number;
  is_equipped: number;
  notes: string | null;
  name_en?: string;
  name_zh?: string | null;
  category?: string;
  subcategory?: string | null;
  weight?: number;
  armor_class?: number | null;
  dex_bonus_max?: number | null;
  damage_dice?: string | null;
  damage_type_id?: string | null;
  properties_json?: string | null;
  weapon_range_json?: string | null;
}

export interface CharacterWeaponAttackSnapshot {
  equipmentId: string;
  name: string;
  nameEn: string;
  ability: string;
  proficient: boolean;
  attackBonus: number;
  damageDice: string;
  damageBonus: number;
  damageType: string | null;
  properties: string[];
  range: { normal?: number; long?: number } | null;
  isEquipped: boolean;
}

export interface CharacterFeatureRecord {
  feature_id: string | null;
  name: string;
  description: string | null;
  source_type: string | null;
  is_custom: number;
  level_gained: number | null;
}

export interface CharacterComputedSnapshot {
  version: 1 | 2;
  generatedAt: string;
  totalLevel: number;
  abilityScores: Record<string, number>;
  abilityModifiers: Record<string, number>;
  maxHp: number;
  proficiencyBonus: number;
  speed: number;
  armorClass: number;
  initiative: number;
  savingThrowProficiencies: string[];
  skillProficiencies: string[];
  skillExpertise: string[];
  skillHalfProficiency?: Record<string, 'up' | 'down'>;
  skillBonuses: Record<string, number>;
  armorProficiencies: string[];
  weaponProficiencies: string[];
  toolProficiencies: string[];
  toolExpertise?: string[];
  languages: string[];
  resistances: string[];
  visions: string[];
  capabilities: string[];
  spellcastingAbility: string | null;
  effectiveCasterLevel: number;
  spellSlots: number[];
  pactSlots: number;
  pactLevel: number;
  totalWeight: number;
  size?: string;
  carryingCapacity: number;
  weaponAttacks?: CharacterWeaponAttackSnapshot[];
  warnings: string[];
}

// ---- API functions ----

export const api = {
  reincarnationSources: (id:number)=>get<ReincarnationSources>(`/characters/${id}/reincarnation/sources`),
  previewReincarnation: (id:number,selection:ReincarnationPreviewSelection)=>post<ReincarnationPreview>(`/characters/${id}/reincarnation/preview`,selection),
  resolveReincarnation: (id:number,action:ReincarnationAction)=>post<CharacterRecord>(`/characters/${id}/reincarnation`,action),
  // Races
  getRaces: async () => {
    const races = filterRuleEntities(await get<RaceSummary[]>('/races'));
    return races.map((race) => ({
      ...race,
      subraces: filterRuleEntities(race.subraces),
    }));
  },
  getRace: async (id: string) => {
    const race = requireEnabledRuleEntity(
      await get<RaceDetail>(`/races/${id}`),
    );
    return {
      ...race,
      subraces: filterRuleEntities(race.subraces),
      traits: filterRuleEntities(race.traits),
    };
  },
  getRaceTrait: async (id: string) => requireEnabledRuleEntity(
    await get<RaceTraitSummary & SourcedRuleEntity>(`/races/traits/${id}`),
  ),

  // Classes
  getClasses: async () => filterRuleEntities(
    await get<ClassSummary[]>('/classes'),
  ),
  getClass: async (id: string) => {
    const cls = requireEnabledRuleEntity(await get<ClassSummary & {
      subclasses: Array<SourcedRuleEntity & Record<string, unknown> & {
        id: string;
        name_en: string;
        name_zh: string | null;
        unlock_level: number;
      }>;
      features: FeatureSummary[];
    }>(`/classes/${id}`));
    return {
      ...cls,
      subclasses: filterRuleEntities(cls.subclasses),
      features: filterRuleEntities(cls.features),
    };
  },
  getFeatures: async (classId: string, level?: number) => {
    const q = level != null ? `?level=${level}` : '';
    return filterRuleEntities(
      await get<FeatureSummary[]>(`/classes/${classId}/features${q}`),
    );
  },

  // Spells
  getSpells: async (params?: { level?: number; class?: string; subclass?: string }) => {
    const qs = new URLSearchParams();
    if (params?.level !== undefined) qs.set('level', String(params.level));
    if (params?.class) qs.set('class', params.class);
    if (params?.subclass) qs.set('subclass', params.subclass);
    const q = qs.toString();
    return filterRuleEntities(
      await get<SpellSummary[]>(`/spells${q ? '?' + q : ''}`),
    );
  },

  // Backgrounds
  getBackgrounds: async () => filterRuleEntities(
    await get<BackgroundSummary[]>('/backgrounds'),
  ),

  // Feats
  getFeats: async () => filterRuleEntities(
    await get<FeatSummary[]>('/feats'),
  ),
  getFeat: async (id: string) => requireEnabledRuleEntity(
    await get<FeatDetail>(`/feats/${id}`),
  ),

  // Equipment
  getEquipment: (category?: string) => {
    const q = category ? `?category=${category}` : '';
    return get<EquipmentSummary[]>(`/equipment${q}`);
  },

  // Skills
  getSkills: () => get<SkillSummary[]>('/skills'),
  getRuleLabels: () => get<Array<{ id: string; name_en: string; name_zh: string | null }>>('/rules/labels'),

  // Database-driven feature/race/feat choices
  resolveRuleChoice: (
    id: string,
    params?: { maxSpellLevel?: number; excludeOptionIds?: string[] },
  ) => {
    const qs = new URLSearchParams();
    if (params?.maxSpellLevel !== undefined) {
      qs.set('maxSpellLevel', String(params.maxSpellLevel));
    }
    if (params?.excludeOptionIds?.length) {
      qs.set('exclude', params.excludeOptionIds.join(','));
    }
    qs.set('sources', [
      'phb2014',
      ...useWizardStore.getState().enabledExpansionSources,
    ].join(','));
    const query = qs.toString();
    return get<RuleChoiceResolutionResponse>(
      `/rule-choices/${encodeURIComponent(id)}/options${query ? `?${query}` : ''}`,
    );
  },
  getRuleDiagnostics: () =>
    get<RuleDiagnosticsResponse>('/rules/diagnostics'),

  // Characters
  getCharacters: () => get<CharacterRecord[]>('/characters'),
  getCharacter: (id: number) => get<CharacterRecord>(`/characters/${id}`),
  getDimensionDoorMigration: (id:number,castId:string)=>get<DimensionDoorMigrationReview>(`/characters/${id}/dimension-door-migration/${encodeURIComponent(castId)}`),
  getInfusionReview: (id: number) => get<InfusionReview>(`/characters/${id}/infusion-review`),
  previewInfusionRepair: (id: number, expectedRevision: number, keep: string[]) => post<InfusionRepairPreview>(`/characters/${id}/infusion-review/preview`, {expectedRevision, keep}),
  repairInfusions: (id: number, repair: InfusionRepair) => post<CharacterRecord>(`/characters/${id}/infusion-review/confirm`, repair),
  createCharacter: (data: CharacterPatchDocument) => post<CharacterRecord>('/characters', data),
  updateCharacter: (id: number, data: CharacterPatchDocument, expected?: { revision?: number; buildRevision?: number }) =>
    put<CharacterRecord>(`/characters/${id}`, data, expected),
  applyCharacterAction: (id: number, action: CharacterAction) =>
    post<CharacterRecord>(`/characters/${id}/actions`, action),
  copyCharacter: (id: number) =>
    post<CharacterRecord>(`/characters/${id}/copy`, {}),
  exportCharacter: (id: number) =>
    get<CharacterExportDocument>(`/characters/${id}/export`),
  importCharacter: (document: CharacterExportDocument) =>
    post<CharacterRecord>('/characters/import', document),
  deleteCharacter: (id: number) => del<{ success: boolean }>(`/characters/${id}`),
};

export const getWildShapeForms = () => get<import('../../shared/wild-shape-forms').WildShapeForm[]>('/rules/wild-shape-forms');
