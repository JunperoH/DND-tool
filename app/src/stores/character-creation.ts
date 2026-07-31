// ============================================================
// Character Creation Wizard — Zustand Store
// ============================================================
import { create } from 'zustand';
import type { AbilityKey, AbilityScores, AbilityBonus } from '@/engine/types';
import type { LevelChoice } from '@/engine/types';

export type AbilityMode = 'pointbuy' | 'dice' | 'manual';
export type RacialBonusMode = 'default' | 'tasha';

export interface WizardClass {
  classId: string;
  level: number;
  subclassId?: string;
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

interface WizardState {
  // Navigation
  currentStep: number;
  totalSteps: number;

  // Step 0: Race
  raceId: string;
  subraceId: string;

  // Step 1: Class
  classes: WizardClass[];

  // Step 2: Background
  backgroundId: string;

  // Step 3: Ability Scores
  abilityMode: AbilityMode;
  baseAbilityScores: AbilityScores;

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
  inventory: { equipmentId: string; quantity: number; isEquipped: boolean }[];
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

  setRace: (raceId: string, subraceId?: string) => void;
  addClass: (classId: string) => void;
  removeClass: (index: number) => void;
  setClassLevel: (index: number, level: number) => void;
  setSubclass: (index: number, subclassId: string) => void;
  setBackground: (id: string) => void;

  setAbilityMode: (mode: AbilityMode) => void;
  setAbilityScore: (key: AbilityKey, value: number) => void;
  setAbilityScores: (scores: AbilityScores) => void;
  setRacialBonusMode: (mode: RacialBonusMode) => void;
  setCustomRacialBonus: (ability: AbilityKey, bonus: number) => void;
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
  setCurrency: (gold: number, silver: number, copper: number) => void;

  setName: (name: string, playerName?: string) => void;

  getTotalLevel: () => number;
  reset: () => void;
}

const DEFAULT_SCORES: AbilityScores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };

/** Compare current state against reset/default values. */
export function isWizardStateDirty(state: WizardState): boolean {
  return (
    state.raceId !== ''
    || state.subraceId !== ''
    || state.classes.length > 0
    || state.backgroundId !== ''
    || state.abilityMode !== 'pointbuy'
    || JSON.stringify(state.baseAbilityScores) !== JSON.stringify(DEFAULT_SCORES)
    || state.racialBonusMode !== 'default'
    || state.customRacialBonuses.length > 0
    || state.skillProficiencies.length > 0
    || state.selectedSpells.length > 0
    || state.levelChoices.length > 0
    || Object.keys(state.featureChoices).length > 0
    || state.inventory.length > 0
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
  totalSteps: 10,

  // Defaults
  raceId: '',
  subraceId: '',
  classes: [],
  backgroundId: '',
  abilityMode: 'pointbuy',
  baseAbilityScores: { ...DEFAULT_SCORES },
  racialBonusMode: 'default',
  customRacialBonuses: [],
  skillProficiencies: [],
  selectedSpells: [],
  levelChoices: [],
  featureChoices: {},
  inventory: [],
  gold: 0,
  silver: 0,
  copper: 0,
  characterName: '',
  playerName: '',

  // Navigation
  setStep: (step) => set({ currentStep: Math.max(0, Math.min(step, get().totalSteps - 1)) }),
  nextStep: () => set((s) => ({ currentStep: Math.min(s.currentStep + 1, s.totalSteps - 1) })),
  prevStep: () => set((s) => ({ currentStep: Math.max(s.currentStep - 1, 0) })),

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
    return { raceId, subraceId: nextSubraceId, featureChoices };
  }),

  // Class
  addClass: (classId) => set((s) => ({
    classes: [...s.classes, { classId, level: 1 }],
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
    };
  }),
  setClassLevel: (index, level) => set((s) => {
    const classId = s.classes[index]?.classId;
    return {
      classes: s.classes.map((c, i) => i === index ? { ...c, level } : c),
      levelChoices: classId
        ? s.levelChoices.filter(
            (choice) => choice.classId !== classId || choice.level <= level,
          )
        : s.levelChoices,
    };
  }),
  setSubclass: (index, subclassId) => set((s) => ({
    classes: s.classes.map((c, i) => i === index ? { ...c, subclassId } : c),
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
  })),

  // Abilities
  setAbilityMode: (mode) => set({ abilityMode: mode }),
  setAbilityScore: (key, value) => set((s) => ({
    baseAbilityScores: { ...s.baseAbilityScores, [key]: value },
  })),
  setAbilityScores: (scores) => set({ baseAbilityScores: scores }),
  setRacialBonusMode: (mode) => set(() => ({
    racialBonusMode: mode,
    customRacialBonuses: mode === 'default' ? [] : [],
  })),
  setCustomRacialBonus: (ability, bonus) => set((s) => {
    const existing = s.customRacialBonuses.filter((b) => b.ability !== ability);
    const updated = bonus > 0
      ? [...existing, { ability, bonus }]
      : existing;
    return { customRacialBonuses: updated };
  }),
  resetCustomRacialBonuses: () => set({ customRacialBonuses: [] }),

  // Skills
  toggleSkill: (skill) => set((s) => {
    const has = s.skillProficiencies.includes(skill);
    return {
      skillProficiencies: has
        ? s.skillProficiencies.filter(x => x !== skill)
        : [...s.skillProficiencies, skill],
    };
  }),
  setSkillProficiencies: (skills) => set({ skillProficiencies: skills }),

  // Spells
  toggleSpell: (spellId) => set((s) => {
    const has = s.selectedSpells.includes(spellId);
    return {
      selectedSpells: has
        ? s.selectedSpells.filter(x => x !== spellId)
        : [...s.selectedSpells, spellId],
    };
  }),
  setSpells: (spells) => set({ selectedSpells: spells }),

  // ASI / Feats
  setLevelChoice: (classId, level, choice) => set((s) => {
    const remaining = s.levelChoices.filter(
      (item) => item.classId !== classId || item.level !== level,
    );
    return {
      levelChoices: choice ? [...remaining, choice] : remaining,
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
    };
  }),
  setFeatureGroup: (choiceId, options) => set((s) => {
    const featureChoices = { ...s.featureChoices };
    if (options.length === 0) delete featureChoices[choiceId];
    else featureChoices[choiceId] = options;
    return { featureChoices };
  }),
  clearFeatureGroup: (choiceId) => set((s) => {
    const next = { ...s.featureChoices };
    delete next[choiceId];
    return { featureChoices: next };
  }),
  pruneFeatureChoices: (classId, validChoiceIds) => set((s) => {
    const valid = new Set(validChoiceIds);
    const next = Object.fromEntries(
      Object.entries(s.featureChoices).filter(([choiceId, choices]) =>
        choices.length === 0
        || choices[0].ownerType !== 'class_feature'
        || choices[0].classId !== classId
        || choices[0].optionType !== 'class_feature'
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
    const next = Object.fromEntries(
      Object.entries(s.featureChoices).filter(([choiceId, choices]) =>
        choices.length === 0
        || choices[0].optionType !== optionType
        || (owners !== null && !owners.has(choices[0].ownerType))
        || valid.has(choiceId)),
    );
    return { featureChoices: next };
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
      };
    }
    return {
      inventory: [...s.inventory, { equipmentId, quantity: 1, isEquipped: false }],
    };
  }),
  removeInventoryItem: (equipmentId) => set((s) => ({
    inventory: s.inventory.filter(i => i.equipmentId !== equipmentId),
  })),
  setCurrency: (gold, silver, copper) => set({ gold, silver, copper }),

  // Name
  setName: (name, playerName) => set({ characterName: name, playerName: playerName || '' }),

  // Computed
  getTotalLevel: () => {
    const { classes } = get();
    return classes.reduce((sum, c) => sum + c.level, 0);
  },

  // Reset
  reset: () => set({
    currentStep: 0,
    raceId: '',
    subraceId: '',
    classes: [],
    backgroundId: '',
    abilityMode: 'pointbuy',
    baseAbilityScores: { ...DEFAULT_SCORES },
    racialBonusMode: 'default',
    customRacialBonuses: [],
    skillProficiencies: [],
    selectedSpells: [],
    levelChoices: [],
    featureChoices: {},
    inventory: [],
    gold: 0,
    silver: 0,
    copper: 0,
    characterName: '',
    playerName: '',
  }),
}));
