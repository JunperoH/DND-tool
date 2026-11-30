// ============================================================
// D&D 5e Character Engine — Type Definitions
// ============================================================

export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

export interface AbilityScores {
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
}

export const ABILITY_KEYS: AbilityKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** Standard array for quick point-buy preset */
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

/** Point-buy costs for scores 8-15 (27 total points) */
export const POINT_BUY_COST: Record<number, number> = {
  8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9,
};

export const POINT_BUY_TOTAL = 27;
export const POINT_BUY_MIN = 8;
export const POINT_BUY_MAX = 15;

// ---- Data interfaces (matching dnd5e.db rows) ----

export interface AbilityBonus {
  ability: AbilityKey;
  bonus: number;
}

export interface RuleChoiceOptionData {
  choice_id: string;
  option_type: string;
  option_id: string;
  name_en: string | null;
  name_zh: string | null;
  sort_order: number;
  is_default: number;
  metadata_json: string | null;
}

export interface RuleChoiceData {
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
  options?: RuleChoiceOptionData[];
}

export interface RuleGrantData {
  id: number;
  owner_type: string;
  owner_id: string;
  granted_type: string;
  granted_id: string;
  level: number;
  optional: number;
  condition_json: string | null;
}

export interface RuleEffectData {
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

export interface RuleRelationsData {
  choices?: RuleChoiceData[];
  grants?: RuleGrantData[];
  effects?: RuleEffectData[];
}

export interface SpellListData {
  owner_type: 'class' | 'subclass' | string;
  owner_id: string;
  access_type: 'class_list' | 'always_prepared' | 'expanded_list' | string;
  level_granted: number | null;
  always_prepared: number;
  source_document_id: string | null;
  source_locator: string | null;
}

export interface RaceData extends RuleRelationsData {
  id: string;
  name_en: string;
  name_zh: string | null;
  speed: number;
  size: string;
  ability_bonuses_json: string | null;  // AbilityBonus[]
  languages_json: string | null;         // string[]
  traits_json: string | null;            // string[]
  subraces_json: string | null;          // string[]
  traits?: RaceTraitData[];
  subraces?: SubraceData[];
}

export interface SubraceData extends RuleRelationsData {
  id: string;
  race_id: string;
  name_en: string;
  name_zh: string | null;
  ability_bonuses_json: string | null;
  ancestry_overrides_json?: string | null;
  traits_json: string | null;
  traits?: RaceTraitData[];
}

export interface RaceTraitData extends RuleRelationsData {
  id: string;
  name_en: string;
  name_zh: string | null;
  description_en: string | null;
  description_zh: string | null;
  inherited?: number;
}

export interface ClassData extends RuleRelationsData {
  id: string;
  name_en: string;
  name_zh: string | null;
  hit_die: number;
  spellcasting_ability_id: string | null;
  spellcasting_type: string | null;      // 'full' | 'half' | 'tertiary' | 'pact' | null
  saving_throws_json: string | null;     // AbilityKey[]
  armor_prof_json: string | null;
  weapon_prof_json: string | null;
  tool_prof_desc_zh: string | null;
  skill_count: number;
  skill_options_json: string | null;     // string[]
  multiclass_prereq_json: string | null; // Partial<AbilityScores>
}

export interface SubclassData extends RuleRelationsData {
  id: string;
  class_id: string;
  name_en: string;
  name_zh: string | null;
  unlock_level: number;
}

export interface ClassFeatureData extends RuleRelationsData {
  id: string;
  class_id: string;
  subclass_id: string | null;
  name_en: string;
  name_zh: string | null;
  level: number;
  description_en: string | null;
  description_zh: string | null;
  choices_json: string | null;
  feature_type: string;
  is_optional?: number;
}

export interface SpellData {
  attack_type?: 'melee' | 'ranged' | '' | null;
  dc_json?: string | null;
  damage_json?: string | null;
  id: string;
  name_en: string;
  name_zh: string | null;
  level: number;
  school_id: string | null;
  casting_time: string;
  range: string;
  components: string | null;
  material: string | null;
  duration: string;
  concentration: number;
  ritual: number;
  desc_en: string | null;
  desc_zh: string | null;
  lists?: SpellListData[];
}

export interface EquipmentData {
  id: string;
  base_equipment_id?: string;
  enhancement_bonus?: number;
  name_en: string;
  name_zh: string | null;
  category: string;
  subcategory: string | null;
  cost_cp: number;
  weight: number;
  damage_dice: string | null;
  damage_type_id: string | null;
  properties_json: string | null;
  weapon_range_json?: string | null;
  armor_class: number | null;
  dex_bonus_max: number | null;
  stealth_disadvantage: number;
  str_minimum: number;
}

export interface WeaponRange {
  normal: number;
  long?: number;
}

export interface WeaponAttackProfile {
  equipmentId: string;
  attackType?: 'melee' | 'ranged';
  name: string;
  nameEn: string;
  ability: AbilityKey;
  proficient: boolean;
  attackBonus: number;
  damageDice: string;
  damageBonus: number;
  damageType: string | null;
  properties: string[];
  range: WeaponRange | null;
  isEquipped: boolean;
}

export interface BackgroundData extends RuleRelationsData {
  id: string;
  name_en: string;
  name_zh: string | null;
  skill_prof_json: string | null;
  tool_prof_desc_zh: string | null;
  language_count: number;
  equipment_json: string | null;
  feature_name_en: string | null;
  feature_name_zh: string | null;
  feature_desc_en: string | null;
  feature_desc_zh: string | null;
}

export interface FeatData extends RuleRelationsData {
  id: string;
  name_en: string;
  name_zh: string | null;
  prerequisite_en?: string | null;
  prerequisite_zh: string | null;
  description_zh: string | null;
  ability_increase_json: string | null;
}

export interface SkillData {
  id: string;
  name_en: string;
  name_zh: string | null;
  ability_id: AbilityKey;
}

// ---- Character State ----

export interface CharacterClass {
  classId: string;
  subclassId?: string;
  level: number;
  hitDieRolls?: number[];  // actual rolls per level, e.g. [8, 5, 6]
}

export interface CustomBackgroundDefinition {
  name: string;
  skillProficiencies: string[];
  toolProficiencies: string[];
  languages: string[];
  featureBackgroundId: string;
  equipmentBackgroundId: string;
}

export interface CharacterInput {
  proficiencyBonusOverride?: number;
  name: string;
  playerName?: string;
  raceId: string;
  subraceId?: string;
  backgroundId: string;
  customBackground?: CustomBackgroundDefinition;
  classes: CharacterClass[];
  /** Base ability scores BEFORE racial/ASI bonuses */
  baseAbilityScores: AbilityScores;
  /** Legacy documents may only have already-settled final scores. */
  abilityScoresAreFinal?: boolean;
  /** Optional resolved racial bonuses when choices alter the database defaults */
  racialAbilityBonuses?: AbilityBonus[];
  /** Level choices (ASI/Feat) per class per level */
  levelChoices: LevelChoice[];
  /** Feats from non-level sources such as Variant Human. */
  selectedFeatIds?: string[];
  /** Stable database choices used to activate optional rule owners. */
  ruleChoices?: import('./rule-interpreter.js').SelectedRuleOptionData[];
  /** Skill proficiencies chosen */
  skillProficiencies: string[];
  /** Tool proficiencies */
  toolProficiencies?: string[];
  /** Languages chosen beyond racial */
  languages?: string[];
  /** Spells known/prepared */
  spells?: CharacterSpellEntry[];
  /** Inventory items */
  inventory?: InventoryEntry[];
  /** Currency */
  gold?: number;
  silver?: number;
  copper?: number;
  notes?: string;
}

export interface LevelChoice {
  classId: string;
  level: number;
  type: 'asi' | 'feat';
  /** For ASI: which abilities to increase */
  abilityIncreases?: Partial<Record<AbilityKey, number>>;
  /** For feat: which feat */
  featId?: string;
}

export interface CharacterSpellEntry {
  spellId: string;
  isPrepared: boolean;
  isAlwaysPrepared?: boolean;
}

export interface InventoryEntry {
  instanceId?: string;
  equipmentId?: string;
  customName?: string;
  customWeight?: number | null;
  quantity: number;
  isEquipped: boolean;
}

// ---- Computed Character Output ----

export interface ComputedCharacter {
  /** Base racial size; optional for older snapshots. */
  size?: string;
  input: CharacterInput;

  // Computed abilities
  abilityScores: AbilityScores;
  abilityModifiers: Record<AbilityKey, number>;

  // Combat
  maxHp: number;
  proficiencyBonus: number;
  speed: number;
  armorClass: number;
  initiative: number;

  // Proficiencies
  savingThrowProfs: Set<AbilityKey>;
  skillProfs: Set<string>;
  armorProfs: string[];
  weaponProfs: string[];
  toolProfs: string[];
  toolExpertise: Set<string>;
  languages: string[];
  skillExpertise: Set<string>;
  skillHalfProficiency: Record<string, 'up' | 'down'>;
  skillBonuses: Record<string, number>;

  // Features
  features: ResolvedFeatureData[];
  ruleInterpretation: import('./rule-interpreter.js').RuleInterpretation;
  resistances: string[];
  visions: string[];
  capabilities: string[];
  grantedSpells: Array<{
    id: string;
    prepared: boolean;
    spellcastingSource: string | null;
    grantOwnerType: string;
    grantOwnerId: string;
  }>;

  // Spellcasting
  spellcastingAbility: AbilityKey | null;
  spellcastingStats?: Array<{ classId: string; ability: AbilityKey; attackBonus: number; saveDC: number }>;
  effectiveCasterLevel: number;
  spellSlots: number[];  // [lvl1, lvl2, ..., lvl9]
  pactSlots: number;
  pactLevel: number;

  // Equipment
  totalWeight: number;
  carryingCapacity: number;
  weaponAttacks: WeaponAttackProfile[];

  // Warnings
  warnings: string[];
}

// ---- Data Provider (engine uses this to fetch rule data) ----

export interface RuleDataProvider {
  getRace(id: string): Promise<RaceData>;
  getRaceTrait(id: string): Promise<RaceTraitData>;
  getSubrace(id: string): Promise<SubraceData>;
  getClass(id: string): Promise<ClassData>;
  getSubclass(id: string): Promise<SubclassData>;
  getClassFeatures(classId: string, maxLevel: number): Promise<ClassFeatureData[]>;
  getSubclassFeatures(subclassId: string, maxLevel: number): Promise<ClassFeatureData[]>;
  getSpell(id: string): Promise<SpellData>;
  getSpellClasses?(id: string): Promise<string[]>;
  getEquipment(id: string): Promise<EquipmentData>;
  getBackground(id: string): Promise<BackgroundData>;
  getFeat(id: string): Promise<FeatData>;
  getSkills(): Promise<SkillData[]>;
  /** Resolve dynamic database choices when optional feature rows are not static. */
  resolveRuleChoiceOptions?(id: string): Promise<RuleChoiceOptionData[]>;
  /** Get spells known/prepared count for a class at a given level */
  getSpellsKnownCount?(classId: string, level: number): Promise<number>;
}

export interface ResolvedFeatureData {
  id: string;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  source: string;
  level: number;
}

// ---- Utility ----

export function parseJson<T>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback;
  try { return JSON.parse(json) as T; } catch { return fallback; }
}

export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}
