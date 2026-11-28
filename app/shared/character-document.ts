export const CHARACTER_DATA_VERSION = 2 as const;
export const CHARACTER_EXPORT_FORMAT = 'dnd5e-character' as const;

export interface CharacterClassDocument {
  class_id: string;
  subclass_id: string | null;
  level: number;
  hit_die_rolls: string;
  spellcasting_ability: string | null;
}

export interface CharacterLevelChoiceDocument {
  class_id: string;
  level: number;
  choice_type: 'asi' | 'feat';
  ability_scores_json: string | null;
  feat_id: string | null;
  notes?: string | null;
}

export interface CharacterFeatureDocument {
  feature_id: string | null;
  name: string;
  description?: string | null;
  source_type: string | null;
  is_custom?: number;
  level_gained?: number | null;
}

export interface CharacterRuleChoiceDocument {
  choice_id: string;
  option_type: string;
  option_id: string;
  owner_type: string | null;
  owner_id: string | null;
  class_id: string | null;
  level: number;
  name: string | null;
  metadata_json: string | null;
}

export interface CharacterSpellDocument {
  spell_id: string;
  is_prepared: number;
  is_always_prepared: number;
  casting_origin?: 'class' | 'feature' | null;
  spellcasting_source?: string | null;
  grant_owner_type?: string | null;
  grant_owner_id?: string | null;
}

export interface CharacterInventoryDocument {
  instance_id?: string | null;
  equipment_id: string | null;
  custom_name?: string | null;
  custom_weight?: number | null;
  item_details_json?: string | null;
  quantity: number;
  is_equipped: number;
  notes?: string | null;
}

export interface CharacterSaveDocument {
  name: string;
  portrait_data_url: string | null;
  player_name: string | null;
  rule_version: string;
  race_id: string | null;
  subrace_id: string | null;
  background_id: string | null;
  class_id: string | null;
  subclass_id: string | null;
  level: number;
  ability_scores_json: string;
  custom_ability_scores_json: string | null;
  max_hp: number | null;
  current_hp: number | null;
  life_status?: CharacterLifeStatus;
  temp_hp: number;
  death_save_successes: number;
  death_save_failures: number;
  hit_dice_used: number;
  hit_dice_pools_json?: string | null;
  proficiency_bonus: number | null;
  custom_proficiency_bonus: number | null;
  skill_prof_json: string | null;
  saving_throw_prof_json: string | null;
  armor_prof_json: string | null;
  weapon_prof_json: string | null;
  tool_prof_json: string | null;
  language_json: string | null;
  spellcasting_ability_id: string | null;
  spell_slots_total_json: string | null;
  spell_slots_used_json: string | null;
  pact_slots_used: number;
  feature_resources_json: string | null;
  custom_traits_json: string | null;
  gold: number;
  silver: number;
  copper: number;
  notes: string | null;
  data_version: number;
  input_json: string | null;
  computed_snapshot_json: string | null;
  custom_overrides_json: string | null;
  combat_state_json?: string | null;
  _classes: CharacterClassDocument[];
  _level_choices: CharacterLevelChoiceDocument[];
  _features: CharacterFeatureDocument[];
  _rule_choices: CharacterRuleChoiceDocument[];
  _spells: CharacterSpellDocument[];
  _inventory: CharacterInventoryDocument[];
}

export const CHARACTER_MAIN_FIELDS = [
  'name', 'portrait_data_url', 'player_name', 'rule_version', 'race_id', 'subrace_id',
  'background_id', 'class_id', 'subclass_id', 'level',
  'ability_scores_json', 'custom_ability_scores_json',
  'max_hp', 'current_hp', 'temp_hp', 'life_status',
  'death_save_successes', 'death_save_failures', 'hit_dice_used',
  'hit_dice_pools_json',
  'proficiency_bonus', 'custom_proficiency_bonus',
  'skill_prof_json', 'saving_throw_prof_json',
  'armor_prof_json', 'weapon_prof_json', 'tool_prof_json', 'language_json',
  'spellcasting_ability_id', 'spell_slots_total_json', 'spell_slots_used_json',
  'pact_slots_used', 'feature_resources_json',
  'custom_traits_json', 'gold', 'silver', 'copper', 'notes',
  'data_version', 'input_json', 'computed_snapshot_json',
  'custom_overrides_json',
  'combat_state_json',
] as const satisfies readonly (keyof CharacterSaveDocument)[];

export const CHARACTER_RELATION_FIELDS = [
  ['_classes', 'character_classes'],
  ['_level_choices', 'character_level_choices'],
  ['_features', 'character_features'],
  ['_rule_choices', 'character_rule_choices'],
  ['_spells', 'character_spells'],
  ['_inventory', 'character_inventory'],
] as const satisfies readonly [keyof CharacterSaveDocument, string][];

export type CharacterPatchDocument = Partial<CharacterSaveDocument>;

export interface CharacterRecord extends Omit<CharacterSaveDocument,
  '_classes' | '_level_choices' | '_features' | '_rule_choices' | '_spells' | '_inventory'> {
  id: number;
  revision?: number;
  build_revision?: number;
  derived?: {
    snapshot: import('./computed-character.js').ComputedCharacterSnapshot;
    defaults: Record<import('./character-action.js').CharacterOverrideKey, number>;
  };
  derived_error?: string;
  created_at?: string;
  updated_at?: string;
  race_name_en?: string;
  race_name_zh?: string | null;
  subrace_name_en?: string;
  subrace_name_zh?: string | null;
  background_name_en?: string;
  background_name_zh?: string | null;
  classes: Array<CharacterClassDocument & {
    id?: number;
    character_id?: number;
    class_name_en?: string;
    hit_die?: number;
    class_name_zh?: string | null;
    subclass_name_en?: string;
    subclass_name_zh?: string | null;
  }>;
  levelChoices: Array<CharacterLevelChoiceDocument & { id?: number; character_id?: number }>;
  features: Array<CharacterFeatureDocument & {
    source?: string;
    id?: number;
    character_id?: number;
    name_en?: string;
    name_zh?: string | null;
    description_en?: string | null;
    description_zh?: string | null;
  }>;
  ruleChoices: Array<CharacterRuleChoiceDocument & { id?: number; character_id?: number }>;
  spells: Array<CharacterSpellDocument & {
    source?: string;
    listed_classes?: string[];
    sorcerer_review_sources?: string[];
    dc_json?: string | null;
    damage_json?: string | null;
    id?: number;
    character_id?: number;
    name_en?: string;
    name_zh?: string | null;
    level?: number;
    school_id?: string | null;
    casting_time?: string | null;
    range?: string | null;
    components?: string | null;
    material?: string | null;
    duration?: string | null;
    concentration?: number;
    ritual?: number;
    desc_zh?: string | null;
    desc_en?: string | null;
    higher_level_zh?: string | null;
    higher_level_en?: string | null;
  }>;
  inventory: Array<CharacterInventoryDocument & {
    cost_cp?: number;
    source?: string;
    description_en?: string | null;
    description_zh?: string | null;
    id?: number;
    character_id?: number;
    name_en?: string;
    name_zh?: string | null;
    category?: string;
    subcategory?: string | null;
    weight?: number;
    damage_dice?: string | null;
    damage_type_id?: string | null;
    properties_json?: string | null;
    weapon_range_json?: string | null;
    armor_class?: number | null;
    dex_bonus_max?: number | null;
    str_minimum?: number;
    stealth_disadvantage?: number;
  }>;
}

export interface CharacterExportDocument {
  format: typeof CHARACTER_EXPORT_FORMAT;
  version: 1 | typeof CHARACTER_DATA_VERSION;
  exportedAt: string;
  character: CharacterPatchDocument;
}
import type { CharacterLifeStatus } from './character-runtime.js';
