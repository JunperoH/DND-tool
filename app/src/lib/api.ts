// ============================================================
// API Client — thin wrapper over fetch for rule data
// ============================================================
import type {
  CharacterExportDocument,
  CharacterPatchDocument,
  CharacterRecord,
} from '../../shared/character-document';
import type { CharacterAction } from '../../shared/character-action';

export type { CharacterExportDocument, CharacterRecord } from '../../shared/character-document';
export type { CharacterAction } from '../../shared/character-action';

const BASE = '/api';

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
  if (!res.ok) throw new Error(`API POST ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

async function del<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`API DELETE ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

async function put<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API PUT ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

// ---- Rule data (read-only) ----

export interface RaceSummary {
  id: string;
  index_key: string;
  name_en: string;
  name_zh: string | null;
  speed: number;
  size: string;
  ability_bonuses_json: string | null;
  languages_json: string | null;
  traits_json: string | null;
  subraces_json: string | null;
  subraces: SubraceSummary[];
  choices?: RuleChoiceSummary[];
  grants?: RuleGrantSummary[];
  effects?: RuleEffectSummary[];
}

export interface SubraceSummary {
  id: string;
  index_key: string;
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
  name_en: string;
  name_zh: string | null;
  prerequisite_en: string | null;
  prerequisite_zh: string | null;
  description_zh: string | null;
  ability_increase_json: string | null;
}

export interface FeatDetail extends FeatSummary {
  choices?: RuleChoiceSummary[];
  grants?: RuleGrantSummary[];
  effects?: RuleEffectSummary[];
}

export interface EquipmentSummary {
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
  skillBonuses: Record<string, number>;
  armorProficiencies: string[];
  weaponProficiencies: string[];
  toolProficiencies: string[];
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
  carryingCapacity: number;
  warnings: string[];
}

// ---- API functions ----

export const api = {
  // Races
  getRaces: () => get<RaceSummary[]>('/races'),
  getRace: (id: string) => get<RaceDetail>(`/races/${id}`),
  getRaceTrait: (id: string) => get<RaceTraitSummary>(`/races/traits/${id}`),

  // Classes
  getClasses: () => get<ClassSummary[]>('/classes'),
  getClass: (id: string) => get<ClassSummary & { subclasses: unknown[]; features: FeatureSummary[] }>(`/classes/${id}`),
  getFeatures: (classId: string, level?: number) => {
    const q = level != null ? `?level=${level}` : '';
    return get<FeatureSummary[]>(`/classes/${classId}/features${q}`);
  },

  // Spells
  getSpells: (params?: { level?: number; class?: string }) => {
    const qs = new URLSearchParams();
    if (params?.level !== undefined) qs.set('level', String(params.level));
    if (params?.class) qs.set('class', params.class);
    const q = qs.toString();
    return get<SpellSummary[]>(`/spells${q ? '?' + q : ''}`);
  },

  // Backgrounds
  getBackgrounds: () => get<BackgroundSummary[]>('/backgrounds'),

  // Feats
  getFeats: () => get<FeatSummary[]>('/feats'),
  getFeat: (id: string) => get<FeatDetail>(`/feats/${id}`),

  // Equipment
  getEquipment: (category?: string) => {
    const q = category ? `?category=${category}` : '';
    return get<EquipmentSummary[]>(`/equipment${q}`);
  },

  // Skills
  getSkills: () => get<SkillSummary[]>('/skills'),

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
  createCharacter: (data: CharacterPatchDocument) => post<CharacterRecord>('/characters', data),
  updateCharacter: (id: number, data: CharacterPatchDocument) =>
    put<CharacterRecord>(`/characters/${id}`, data),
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
