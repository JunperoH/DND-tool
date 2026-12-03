import type { AbilityBonus, AbilityScores, CustomBackgroundDefinition, LevelChoice } from '../engine/types.js';
import type { HitPointMethod } from './wizard-hit-points.js';
import type { ExpansionRuleSource } from './source-labels.js';

export type AbilityMode = 'pointbuy' | 'dice' | 'manual';
export type RacialBonusMode = 'default' | 'tasha';
export type EquipmentMode = 'package' | 'free';

export interface WizardClass {
  classId: string;
  level: number;
  subclassId?: string;
  hitDieRolls?: number[];
  hitPointMethods?: HitPointMethod[];
}

export interface FeatureChoice {
  id: string;
  choiceId: string;
  ownerType: string;
  ownerId: string;
  optionType: string;
  classId?: string;
  level: number;
  name_zh: string | null;
  name_en: string;
  metadata_json: string | null;
}

export interface WizardInventoryItem {
  itemDetailsJson?: string | null;
  instanceId?: string;
  equipmentId: string;
  customName?: string;
  customWeight?: number | null;
  quantity: number;
  isEquipped: boolean;
  notes?: string | null;
}

export interface WizardSnapshot {
  version: 2;
  enabledExpansionSources?: ExpansionRuleSource[];
  raceId: string;
  subraceId: string;
  classes: WizardClass[];
  backgroundId: string;
  customBackground?: CustomBackgroundDefinition;
  abilityMode: AbilityMode;
  baseAbilityScores: AbilityScores;
  /** Legacy imports can contain already-settled scores that must not be re-bonused. */
  abilityScoresAreFinal: boolean;
  racialBonusMode: RacialBonusMode;
  customRacialBonuses: AbilityBonus[];
  skillProficiencies: string[];
  selectedSpells: string[];
  levelChoices: LevelChoice[];
  featureChoices: Record<string, FeatureChoice[]>;
  inventory: WizardInventoryItem[];
  equipmentMode?: EquipmentMode;
  equipmentPackageChoices?: Record<number, string>;
  equipmentCategoryChoices?: Record<number, string[]>;
  gold: number;
  silver: number;
  copper: number;
  characterName: string;
  playerName: string;
}
