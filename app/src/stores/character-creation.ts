import type {AdeptLearning} from '../../shared/adept-advancement';
import type { SorcererBonusLearning } from '@/lib/sorcerer-bonus-spells';
// ============================================================
// Character Creation Wizard — Zustand Store
// ============================================================
import { create } from 'zustand';
import { hitPointMethod, type HitPointMethod } from '@/lib/wizard-hit-points';
import type {
  AbilityKey,
  AbilityScores,
  AbilityBonus,
  CustomBackgroundDefinition,
} from '@/engine/types';
import type { LevelChoice } from '@/engine/types';
import {
  createEmptyCustomBackground,
  normalizeCustomBackground,
} from '@/lib/custom-background';
import {
  EXPANSION_RULE_SOURCES,
  DEFAULT_EXPANSION_RULE_SOURCES,
  type ExpansionRuleSource,
} from '@/lib/source-labels';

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

export interface StepValidation {
  valid: boolean;
  message?: string;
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

export interface WizardState {
  editingBuildRevision: number | null;
  editingAdept: {learning:NonNullable<AdeptLearning>;active:boolean}|null;
  editingSorcererBonuses: SorcererBonusLearning | null;
  editingSpellSources: Record<string, string>;
  // Navigation
  currentStep: number;
  totalSteps: number;
  furthestStep: number;
  stepValidation: Record<number, StepValidation>;
  baselineFingerprint: string | null;

  // Global rules catalog. PHB 2014 is always enabled.
  enabledExpansionSources: ExpansionRuleSource[];

  // Step 0: Race
  raceId: string;
  subraceId: string;

  // Step 1: Class
  classes: WizardClass[];

  // Step 2: Background
  backgroundId: string;
  customBackground: CustomBackgroundDefinition;

  // Step 3: Ability Scores
  abilityMode: AbilityMode;
  baseAbilityScores: AbilityScores;
  abilityScoresAreFinal: boolean;

  // Racial ability bonuses
  racialBonusMode: RacialBonusMode;
  customRacialBonuses: AbilityBonus[];

  // Step 4: Skills
  skillProficiencies: string[];

  // Step 5: Spells
  selectedSpells: string[];

  // Database-backed ASI / feat decisions.
  levelChoices: LevelChoice[];

  // Step 7: Equipment
  inventory: WizardInventoryItem[];
  equipmentMode: EquipmentMode;
  equipmentPackageChoices: Record<number, string>;
  equipmentCategoryChoices: Record<number, string[]>;
  gold: number;
  silver: number;
  copper: number;

  // Step 7: Confirm

  // Feature choices keyed by stable database feature_choices.id.
  featureChoices: Record<string, FeatureChoice[]>;
  characterName: string;
  playerName: string;

  // Actions
  setStep: (step: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  setStepValidation: (step: number, validation: StepValidation) => void;
  setEnabledExpansionSources: (sources: ExpansionRuleSource[]) => void;

  setRace: (raceId: string, subraceId?: string) => void;
  addClass: (classId: string) => void;
  removeClass: (index: number) => void;
  setClassLevel: (index: number, level: number) => void;
  setClassHitPointMethod: (index: number, level: number, method: HitPointMethod) => void;
  setClassHitDieRoll: (index: number, level: number, value: number) => void;
  setSubclass: (index: number, subclassId: string) => void;
  setBackground: (id: string) => void;
  setCustomBackground: (background: CustomBackgroundDefinition) => void;

  setAbilityMode: (mode: AbilityMode) => void;
  setAbilityScore: (key: AbilityKey, value: number) => void;
  setAbilityScores: (scores: AbilityScores) => void;
  setRacialBonusMode: (mode: RacialBonusMode) => void;
  setCustomRacialBonus: (ability: AbilityKey, bonus: number) => void;
  setCustomRacialBonuses: (bonuses: AbilityBonus[]) => void;
  resetCustomRacialBonuses: () => void;

  toggleSkill: (skill: string) => void;
  setSkillProficiencies: (skills: string[]) => void;

  toggleSpell: (spellId: string) => void;
  setSpells: (spells: string[]) => void;

  setLevelChoice: (
    classId: string,
    level: number,
    choice: LevelChoice | null,
  ) => void;

  toggleFeatureChoice: (
    choiceId: string,
    option: FeatureChoice,
  ) => void;
  setFeatureGroup: (choiceId: string, options: FeatureChoice[]) => void;
  clearFeatureGroup: (choiceId: string) => void;
  pruneFeatureChoices: (classId: string, validChoiceIds: string[]) => void;
  pruneRuleChoices: (ownerTypes: string[], validChoiceIds: string[]) => void;
  pruneChoicesByOptionType: (
    optionType: string,
    validChoiceIds: string[],
    ownerTypes?: string[],
  ) => void;

  addInventoryItem: (equipmentId: string) => void;
  removeInventoryItem: (equipmentId: string) => void;
  setInventoryItems: (equipmentIds: string[], equippedIds?: string[]) => void;
  toggleInventoryEquipped: (equipmentId: string) => void;
  setEquipmentMode: (mode: EquipmentMode) => void;
  setEquipmentPackageChoice: (group: number, choiceId: string | null) => void;
  setEquipmentCategoryChoice: (group: number, equipmentIds: string[]) => void;
  setCurrency: (gold: number, silver: number, copper: number) => void;

  setName: (name: string, playerName?: string) => void;

  hydrate: (snapshot: WizardSnapshot) => void;

  getTotalLevel: () => number;
  reset: () => void;
}

const DEFAULT_SCORES: AbilityScores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };

function normalizeWizardSnapshot(snapshot: WizardSnapshot): WizardSnapshot {
  return {
    version: 2,
    enabledExpansionSources: EXPANSION_RULE_SOURCES.filter((source) =>
      (snapshot.enabledExpansionSources ?? DEFAULT_EXPANSION_RULE_SOURCES).some(enabled => enabled === source)),
    raceId: snapshot.raceId,
    subraceId: snapshot.subraceId,
    classes: snapshot.classes.map((item) => ({
      ...item,
      hitDieRolls: item.hitDieRolls ? [...item.hitDieRolls] : undefined,
      hitPointMethods: item.hitPointMethods ? [...item.hitPointMethods] : undefined,
    })),
    backgroundId: snapshot.backgroundId,
    customBackground: normalizeCustomBackground(snapshot.customBackground),
    abilityMode: snapshot.abilityMode,
    baseAbilityScores: { ...snapshot.baseAbilityScores },
    abilityScoresAreFinal: snapshot.abilityScoresAreFinal,
    racialBonusMode: snapshot.racialBonusMode,
    customRacialBonuses: snapshot.customRacialBonuses.map((item) => ({ ...item })),
    skillProficiencies: [...snapshot.skillProficiencies],
    selectedSpells: [...snapshot.selectedSpells],
    levelChoices: snapshot.levelChoices.map((item) => ({
      ...item,
      abilityIncreases: item.abilityIncreases
        ? { ...item.abilityIncreases }
        : undefined,
    })),
    featureChoices: Object.fromEntries(
      Object.entries(snapshot.featureChoices).map(([key, choices]) => [
        key,
        choices.map((item) => ({ ...item })),
      ]),
    ),
    inventory: snapshot.inventory.map((item) => ({ ...item })),
    equipmentMode: snapshot.equipmentMode
      ?? (snapshot.inventory.length > 0 ? 'free' : 'package'),
    equipmentPackageChoices: { ...(snapshot.equipmentPackageChoices ?? {}) },
    equipmentCategoryChoices: Object.fromEntries(
      Object.entries(snapshot.equipmentCategoryChoices ?? {}).map(([group, ids]) => [
        group,
        [...ids],
      ]),
    ),
    gold: snapshot.gold,
    silver: snapshot.silver,
    copper: snapshot.copper,
    characterName: snapshot.characterName,
    playerName: snapshot.playerName,
  };
}

function invalidateAfter<T extends Pick<WizardState, 'currentStep' | 'furthestStep' | 'stepValidation'>>(
  state: T,
  fromStep: number,
) {
  return {
    furthestStep: Math.min(state.furthestStep, fromStep),
    stepValidation: Object.fromEntries(
      Object.entries(state.stepValidation).filter(([step]) => Number(step) <= fromStep),
    ),
  };
}

export function createWizardSnapshot(state: WizardState): WizardSnapshot {
  return normalizeWizardSnapshot({
    version: 2,
    enabledExpansionSources: [...state.enabledExpansionSources],
    raceId: state.raceId,
    subraceId: state.subraceId,
    classes: state.classes.map((item) => ({ ...item })),
    backgroundId: state.backgroundId,
    customBackground: normalizeCustomBackground(state.customBackground),
    abilityMode: state.abilityMode,
    baseAbilityScores: { ...state.baseAbilityScores },
    abilityScoresAreFinal: state.abilityScoresAreFinal,
    racialBonusMode: state.racialBonusMode,
    customRacialBonuses: state.customRacialBonuses.map((item) => ({ ...item })),
    skillProficiencies: [...state.skillProficiencies],
    selectedSpells: [...state.selectedSpells],
    levelChoices: state.levelChoices.map((item) => ({
      ...item,
      abilityIncreases: item.abilityIncreases
        ? { ...item.abilityIncreases }
        : undefined,
    })),
    featureChoices: Object.fromEntries(
      Object.entries(state.featureChoices).map(([key, choices]) => [
        key,
        choices.map((item) => ({ ...item })),
      ]),
    ),
    inventory: state.inventory.map((item) => ({ ...item })),
    equipmentMode: state.equipmentMode,
    equipmentPackageChoices: { ...state.equipmentPackageChoices },
    equipmentCategoryChoices: Object.fromEntries(
      Object.entries(state.equipmentCategoryChoices).map(([group, ids]) => [
        group,
        [...ids],
      ]),
    ),
    gold: state.gold,
    silver: state.silver,
    copper: state.copper,
    characterName: state.characterName,
    playerName: state.playerName,
  });
}

/** Compare current state against reset/default values. */
export function isWizardStateDirty(state: WizardState): boolean {
  if (state.baselineFingerprint !== null) {
    return JSON.stringify(createWizardSnapshot(state)) !== state.baselineFingerprint;
  }
  return (
    state.raceId !== ''
    || state.subraceId !== ''
    || state.classes.length > 0
    || state.backgroundId !== ''
    || JSON.stringify(state.customBackground) !== JSON.stringify(createEmptyCustomBackground())
    || state.abilityMode !== 'pointbuy'
    || JSON.stringify(state.baseAbilityScores) !== JSON.stringify(DEFAULT_SCORES)
    || state.abilityScoresAreFinal
    || state.racialBonusMode !== 'default'
    || state.customRacialBonuses.length > 0
    || state.skillProficiencies.length > 0
    || state.selectedSpells.length > 0
    || state.levelChoices.length > 0
    || Object.keys(state.featureChoices).length > 0
    || state.inventory.length > 0
    || state.equipmentMode !== 'package'
    || Object.keys(state.equipmentPackageChoices).length > 0
    || Object.keys(state.equipmentCategoryChoices).length > 0
    || state.gold > 0
    || state.silver > 0
    || state.copper > 0
    || state.characterName !== ''
    || state.playerName !== ''
  );
}

export const useWizardStore = create<WizardState>((set, get) => ({
  // Navigation
  currentStep: 0,
  editingBuildRevision: null,
  editingAdept: null,
  editingSorcererBonuses: null,
  editingSpellSources: {},
  totalSteps: 11,
  furthestStep: 0,
  stepValidation: {},
  baselineFingerprint: null,
  enabledExpansionSources: [...DEFAULT_EXPANSION_RULE_SOURCES],

  // Defaults
  raceId: '',
  subraceId: '',
  classes: [],
  backgroundId: '',
  customBackground: createEmptyCustomBackground(),
  abilityMode: 'pointbuy',
  baseAbilityScores: { ...DEFAULT_SCORES },
  abilityScoresAreFinal: false,
  racialBonusMode: 'default',
  customRacialBonuses: [],
  skillProficiencies: [],
  selectedSpells: [],
  levelChoices: [],
  featureChoices: {},
  inventory: [],
  equipmentMode: 'package',
  equipmentPackageChoices: {},
  equipmentCategoryChoices: {},
  gold: 0,
  silver: 0,
  copper: 0,
  characterName: '',
  playerName: '',

  // Navigation
  setStep: (step) => set((s) => ({
    currentStep: Math.max(0, Math.min(step, s.furthestStep, s.totalSteps - 1)),
  })),
  nextStep: () => set((s) => {
    const next = Math.min(s.currentStep + 1, s.totalSteps - 1);
    return {
      currentStep: next,
      furthestStep: Math.max(s.furthestStep, next),
    };
  }),
  prevStep: () => set((s) => ({ currentStep: Math.max(s.currentStep - 1, 0) })),
  setStepValidation: (step, validation) => set((s) => {
    const current = s.stepValidation[step];
    if (current?.valid === validation.valid && current?.message === validation.message) {
      return s;
    }
    return {
      stepValidation: { ...s.stepValidation, [step]: validation },
    };
  }),
  setEnabledExpansionSources: (sources) => set({
    enabledExpansionSources: EXPANSION_RULE_SOURCES.filter((source) =>
      sources.includes(source)),
  }),

  // Race
  setRace: (raceId, subraceId) => set((s) => {
    const nextSubraceId = subraceId || '';
    const raceChanged = s.raceId !== raceId;
    const subraceChanged = s.subraceId !== nextSubraceId;
    if (!raceChanged && !subraceChanged) {
      return { raceId, subraceId: nextSubraceId };
    }

    const featureChoices = Object.fromEntries(
      Object.entries(s.featureChoices).filter(([, choices]) => {
        if (choices.length === 0) return true;
        const ownerType = choices[0].ownerType;
        if (raceChanged) {
          return !['race', 'subrace', 'race_trait'].includes(ownerType);
        }
        if (subraceChanged) {
          return ownerType !== 'subrace' && ownerType !== 'race_trait';
        }
        return true;
      }),
    );
    return {
      raceId,
      subraceId: nextSubraceId,
      racialBonusMode: 'default',
      customRacialBonuses: [],
      featureChoices,
      ...invalidateAfter(s, 1),
    };
  }),

  // Class
  addClass: (classId) => set((s) => ({
    classes: [...s.classes, { classId, level: 1 }],
    ...invalidateAfter(s, 2),
  })),
  removeClass: (index) => set((s) => {
    const removedClassId = s.classes[index]?.classId;
    const featureChoices = removedClassId
      ? Object.fromEntries(
          Object.entries(s.featureChoices).filter(([, choices]) =>
            choices.length === 0
            || choices[0].classId !== removedClassId),
        )
      : s.featureChoices;
    return {
      classes: s.classes.filter((_, i) => i !== index),
      featureChoices,
      levelChoices: removedClassId
        ? s.levelChoices.filter((choice) => choice.classId !== removedClassId)
        : s.levelChoices,
      ...invalidateAfter(s, 2),
    };
  }),
  setClassLevel: (index, level) => set((s) => {
    const classId = s.classes[index]?.classId;
    const featureChoices = classId
      ? Object.fromEntries(
          Object.entries(s.featureChoices).filter(([, choices]) =>
            choices.length === 0
            || choices[0].classId !== classId
            || choices[0].level <= level),
        )
      : s.featureChoices;
    return {
      classes: s.classes.map((c, i) => i === index ? { ...c, level } : c),
      featureChoices,
      levelChoices: classId
        ? s.levelChoices.filter(
            (choice) => choice.classId !== classId || choice.level <= level,
          )
        : s.levelChoices,
      ...invalidateAfter(s, 2),
    };
  }),
  setClassHitPointMethod: (index, level, method) => set((s) => ({
    classes: s.classes.map((cls, i) => {
      if (i !== index || level < 1 || level > cls.level || (i === 0 && level === 1)) return cls;
      const length = Math.max(level, cls.hitDieRolls?.length ?? 0, cls.hitPointMethods?.length ?? 0);
      const hitDieRolls = Array.from({ length }, (_, lv) => cls.hitDieRolls?.[lv] ?? 0);
      const hitPointMethods = Array.from({ length }, (_, lv) => hitPointMethod(cls, lv + 1));
      hitPointMethods[level - 1] = method;
      if (method === 'fixed') hitDieRolls[level - 1] = 0;
      return { ...cls, hitDieRolls, hitPointMethods };
    }),
  })),
  setClassHitDieRoll: (index, level, value) => set((s) => ({
    classes: s.classes.map((cls, i) => {
      if (i !== index || level < 1 || level > cls.level || (i === 0 && level === 1)) return cls;
      const hitDieRolls = Array.from(
        { length: Math.max(level, cls.hitDieRolls?.length ?? 0) },
        (_, lv) => lv === level - 1 ? value : cls.hitDieRolls?.[lv] ?? 0,
      );
      return { ...cls, hitDieRolls };
    }),
  })),
  setSubclass: (index, subclassId) => set((s) => ({
    classes: s.classes.map((c, i) => i === index ? { ...c, subclassId } : c),
    ...invalidateAfter(s, 6),
  })),

  // Background
  setBackground: (id) => set((s) => ({
    backgroundId: id,
    featureChoices: s.backgroundId === id
      ? s.featureChoices
      : Object.fromEntries(
          Object.entries(s.featureChoices).filter(([, choices]) =>
            choices.length === 0 || choices[0].ownerType !== 'background'),
        ),
    ...invalidateAfter(s, 3),
  })),
  setCustomBackground: (background) => set((s) => ({
    customBackground: normalizeCustomBackground(background),
    ...invalidateAfter(s, 3),
  })),

  // Abilities
  setAbilityMode: (mode) => set((s) => ({
    abilityMode: mode,
    ...invalidateAfter(s, 4),
  })),
  setAbilityScore: (key, value) => set((s) => ({
    baseAbilityScores: { ...s.baseAbilityScores, [key]: value },
    ...invalidateAfter(s, 4),
  })),
  setAbilityScores: (scores) => set((s) => ({
    baseAbilityScores: scores,
    ...invalidateAfter(s, 4),
  })),
  setRacialBonusMode: (mode) => set((s) => ({
    racialBonusMode: mode,
    customRacialBonuses: mode === 'default' ? [] : s.customRacialBonuses,
    ...invalidateAfter(s, 4),
  })),
  setCustomRacialBonus: (ability, bonus) => set((s) => {
    const existing = s.customRacialBonuses.filter((b) => b.ability !== ability);
    const updated = bonus > 0
      ? [...existing, { ability, bonus }]
      : existing;
    return {
      customRacialBonuses: updated,
      ...invalidateAfter(s, 4),
    };
  }),
  setCustomRacialBonuses: (bonuses) => set((s) => ({
    customRacialBonuses: bonuses.map((entry) => ({ ...entry })),
    ...invalidateAfter(s, 4),
  })),
  resetCustomRacialBonuses: () => set((s) => ({
    customRacialBonuses: [],
    ...invalidateAfter(s, 4),
  })),

  // Skills
  toggleSkill: (skill) => set((s) => {
    const has = s.skillProficiencies.includes(skill);
    return {
      skillProficiencies: has
        ? s.skillProficiencies.filter(x => x !== skill)
        : [...s.skillProficiencies, skill],
      ...invalidateAfter(s, 5),
    };
  }),
  setSkillProficiencies: (skills) => set((s) => ({
    skillProficiencies: skills,
    ...invalidateAfter(s, 5),
  })),

  // Spells
  toggleSpell: (spellId) => set((s) => {
    const has = s.selectedSpells.includes(spellId);
    return {
      selectedSpells: has
        ? s.selectedSpells.filter(x => x !== spellId)
        : [...s.selectedSpells, spellId],
      ...invalidateAfter(s, 8),
    };
  }),
  setSpells: (spells) => set((s) => ({
    selectedSpells: spells,
    ...invalidateAfter(s, 8),
  })),

  // ASI / Feats
  setLevelChoice: (classId, level, choice) => set((s) => {
    const remaining = s.levelChoices.filter(
      (item) => item.classId !== classId || item.level !== level,
    );
    return {
      levelChoices: choice ? [...remaining, choice] : remaining,
      ...invalidateAfter(s, 7),
    };
  }),

  // Feature choices
  toggleFeatureChoice: (choiceId, option) => set((s) => {
    const current = s.featureChoices[choiceId] || [];
    const has = current.some((choice) => choice.id === option.id);
    const next = has
      ? current.filter((choice) => choice.id !== option.id)
      : [...current, option];
    const featureChoices = { ...s.featureChoices };
    if (next.length === 0) delete featureChoices[choiceId];
    else featureChoices[choiceId] = next;
    return {
      featureChoices,
      ...invalidateAfter(s, s.currentStep),
    };
  }),
  setFeatureGroup: (choiceId, options) => set((s) => {
    const featureChoices = { ...s.featureChoices };
    if (options.length === 0) delete featureChoices[choiceId];
    else featureChoices[choiceId] = options;
    return {
      featureChoices,
      ...invalidateAfter(s, s.currentStep),
    };
  }),
  clearFeatureGroup: (choiceId) => set((s) => {
    const next = { ...s.featureChoices };
    delete next[choiceId];
    return {
      featureChoices: next,
      ...invalidateAfter(s, s.currentStep),
    };
  }),
  pruneFeatureChoices: (classId, validChoiceIds) => set((s) => {
    const valid = new Set(validChoiceIds);
    const next = Object.fromEntries(
      Object.entries(s.featureChoices).filter(([choiceId, choices]) =>
        choices.length === 0
        || choices[0].ownerType !== 'class_feature'
        || choices[0].classId !== classId
        || choices[0].optionType === 'spell'
        || valid.has(choiceId)),
    );
    return { featureChoices: next };
  }),
  pruneRuleChoices: (ownerTypes, validChoiceIds) => set((s) => {
    const owners = new Set(ownerTypes);
    const valid = new Set(validChoiceIds);
    const next = Object.fromEntries(
      Object.entries(s.featureChoices).filter(([choiceId, choices]) =>
        choices.length === 0
        || !owners.has(choices[0].ownerType)
        || valid.has(choiceId)),
    );
    return { featureChoices: next };
  }),
  pruneChoicesByOptionType: (
    optionType,
    validChoiceIds,
    ownerTypes,
  ) => set((s) => {
    const valid = new Set(validChoiceIds);
    const owners = ownerTypes ? new Set(ownerTypes) : null;
    const entries = Object.entries(s.featureChoices);
    const retained = entries.filter(([choiceId, choices]) =>
        choices.length === 0
        || choices[0].optionType !== optionType
        || (owners !== null && !owners.has(choices[0].ownerType))
        || valid.has(choiceId));
    if (retained.length === entries.length) return s;
    return { featureChoices: Object.fromEntries(retained) };
  }),

  // Inventory
  addInventoryItem: (equipmentId) => set((s) => {
    const existing = s.inventory.find(i => i.equipmentId === equipmentId);
    if (existing) {
      return {
        inventory: s.inventory.map(i =>
          i.equipmentId === equipmentId
            ? { ...i, quantity: i.quantity + 1 }
            : i
        ),
        ...invalidateAfter(s, 9),
      };
    }
    return {
      inventory: [...s.inventory, { equipmentId, quantity: 1, isEquipped: false }],
      ...invalidateAfter(s, 9),
    };
  }),
  removeInventoryItem: (equipmentId) => set((s) => ({
    inventory: s.inventory.filter(i => i.equipmentId !== equipmentId),
    ...invalidateAfter(s, 9),
  })),
  setInventoryItems: (equipmentIds, equippedIds = []) => set((s) => {
    const counts = new Map<string, number>();
    const equipped = new Set(equippedIds);
    for (const id of equipmentIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    const inventory = [...counts.entries()].map(([equipmentId, quantity]) => ({
      equipmentId,
      quantity,
      isEquipped: equipped.has(equipmentId),
    }));
    return {
      inventory,
      ...invalidateAfter(s, 9),
    };
  }),
  toggleInventoryEquipped: (equipmentId) => set((s) => ({
    inventory: s.inventory.map((item) => item.equipmentId === equipmentId
      ? { ...item, isEquipped: !item.isEquipped }
      : item),
    ...invalidateAfter(s, 9),
  })),
  setEquipmentMode: (mode) => set((s) => ({
    equipmentMode: mode,
    ...invalidateAfter(s, 9),
  })),
  setEquipmentPackageChoice: (group, choiceId) => set((s) => {
    const equipmentPackageChoices = { ...s.equipmentPackageChoices };
    if (choiceId) equipmentPackageChoices[group] = choiceId;
    else delete equipmentPackageChoices[group];
    return {
      equipmentPackageChoices,
      ...invalidateAfter(s, 9),
    };
  }),
  setEquipmentCategoryChoice: (group, equipmentIds) => set((s) => {
    const equipmentCategoryChoices = { ...s.equipmentCategoryChoices };
    if (equipmentIds.length > 0) equipmentCategoryChoices[group] = [...equipmentIds];
    else delete equipmentCategoryChoices[group];
    return {
      equipmentCategoryChoices,
      ...invalidateAfter(s, 9),
    };
  }),
  setCurrency: (gold, silver, copper) => set((s) => ({
    gold,
    silver,
    copper,
    ...invalidateAfter(s, 9),
  })),

  // Name
  setName: (name, playerName) => set({ characterName: name, playerName: playerName || '' }),

  hydrate: (snapshot) => {
    const normalized = normalizeWizardSnapshot(snapshot);
    set({
    currentStep: 0,
    furthestStep: 10,
    // Persisted characters have already passed the creation pipeline. A later
    // edit may jump directly to the affected step; any actual mutation will
    // invalidate that step and every downstream step again.
    stepValidation: Object.fromEntries(
      Array.from({ length: 10 }, (_, step) => [step, { valid: true }]),
    ),
    baselineFingerprint: JSON.stringify(normalized),
    enabledExpansionSources: normalized.enabledExpansionSources
      ?? [...DEFAULT_EXPANSION_RULE_SOURCES],
    raceId: normalized.raceId,
    subraceId: normalized.subraceId,
    classes: normalized.classes,
    backgroundId: normalized.backgroundId,
    customBackground: normalized.customBackground ?? createEmptyCustomBackground(),
    abilityMode: normalized.abilityMode,
    baseAbilityScores: normalized.baseAbilityScores,
    abilityScoresAreFinal: normalized.abilityScoresAreFinal,
    racialBonusMode: normalized.racialBonusMode,
    customRacialBonuses: normalized.customRacialBonuses,
    skillProficiencies: normalized.skillProficiencies,
    selectedSpells: normalized.selectedSpells,
    levelChoices: normalized.levelChoices,
    featureChoices: Object.fromEntries(
      Object.entries(normalized.featureChoices).map(([key, choices]) => [
        key,
        choices.map((item) => ({ ...item })),
      ]),
    ),
    inventory: normalized.inventory,
    equipmentMode: normalized.equipmentMode!,
    equipmentPackageChoices: normalized.equipmentPackageChoices!,
    equipmentCategoryChoices: Object.fromEntries(
      Object.entries(normalized.equipmentCategoryChoices ?? {}).map(([group, ids]) => [
        group,
        [...ids],
      ]),
    ),
    gold: normalized.gold,
    silver: normalized.silver,
    copper: normalized.copper,
    characterName: normalized.characterName,
    playerName: normalized.playerName,
    });
  },

  // Computed
  getTotalLevel: () => {
    const { classes } = get();
    return classes.reduce((sum, c) => sum + c.level, 0);
  },

  // Reset
  reset: () => set((s) => ({
    editingBuildRevision: null,
    editingAdept: null,
    editingSorcererBonuses: null,
    editingSpellSources: {},
    currentStep: 0,
    furthestStep: 0,
    stepValidation: {},
    baselineFingerprint: null,
    enabledExpansionSources: [...s.enabledExpansionSources],
    raceId: '',
    subraceId: '',
    classes: [],
    backgroundId: '',
    customBackground: createEmptyCustomBackground(),
    abilityMode: 'pointbuy',
    baseAbilityScores: { ...DEFAULT_SCORES },
    abilityScoresAreFinal: false,
    racialBonusMode: 'default',
    customRacialBonuses: [],
    skillProficiencies: [],
    selectedSpells: [],
    levelChoices: [],
    featureChoices: {},
    inventory: [],
    equipmentMode: 'package',
    equipmentPackageChoices: {},
    equipmentCategoryChoices: {},
    gold: 0,
    silver: 0,
    copper: 0,
    characterName: '',
    playerName: '',
  })),
}));
