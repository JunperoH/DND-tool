import { selectedFavoredFoe, FAVORED_ENEMY_FEATURES, effectiveRangerChoices } from '../../shared/ranger-feature-choice.js';
import type {
  CharacterInput,
  ClassFeatureData,
  RuleDataProvider,
  RuleRelationsData,
} from './types.js';
import { parseJson } from './types.js';
import type {
  RuleSourceData,
  SelectedRuleOptionData,
} from './rule-interpreter.js';
import { classifyRuleEffectTarget, normalizeRuleGrant } from './rule-interpreter.js';
import { inheritedRaceTraitIds, subraceOverrides } from './ancestry.js';
import { backgroundCollege, initiateSpells, selectedCollege, STRIXHAVEN_INITIATE, STRIXHAVEN_MASCOT } from './strixhaven.js';

export interface CollectedRuleSources {
  sources: RuleSourceData[];
  activeIds: string[];
  backgroundFeatIds: string[];
  selectedSpellGrants: Array<{ id: string; spellcastingSource: string; grantOwnerType: string; grantOwnerId: string }>;
}

const STRUCTURED_FEATURE_CHOICE_TYPES = new Set([
  'Archetype Feature',
  'Class Feature',
]);

export async function resolveOptionFeatureIds(
  features: ClassFeatureData[],
  provider: RuleDataProvider,
): Promise<Set<string>> {
  const result = new Set<string>();
  for (const feature of features) {
    for (const choice of feature.choices ?? []) {
      const staticOptions = (choice.options ?? []).filter(
        (option) => option.option_type === 'class_feature',
      );
      for (const option of staticOptions) result.add(option.option_id);
      if (staticOptions.length > 0
          || !STRUCTURED_FEATURE_CHOICE_TYPES.has(choice.choice_type)
          || !provider.resolveRuleChoiceOptions) {
        continue;
      }
      try {
        const resolved = await provider.resolveRuleChoiceOptions(choice.id);
        for (const option of resolved) {
          if (option.option_type === 'class_feature') result.add(option.option_id);
        }
      } catch {
        // The choice resolver reports unsupported/missing candidates separately.
      }
    }
  }
  return result;
}

function relationsSource(
  ownerType: string,
  ownerId: string,
  ownerLevel: number,
  entity: RuleRelationsData,
): RuleSourceData {
  return {
    ownerType,
    ownerId,
    ownerLevel,
    grants: entity.grants ?? [],
    effects: entity.effects ?? [],
  };
}

function selectedOptions(input: CharacterInput): SelectedRuleOptionData[] {
  return effectiveRangerChoices(input.ruleChoices ?? []);
}

/**
 * Load only rule owners that are active for the character. Optional feature
 * rows are excluded unless their stable option ID was selected.
 */
export async function collectRuleSources(
  input: CharacterInput,
  provider: RuleDataProvider,
): Promise<CollectedRuleSources> {
  const totalLevel = input.classes.reduce((sum, item) => sum + item.level, 0);
  const options = selectedOptions(input);
  const selectedFeatureIds = new Set(
    options
      .filter((option) => option.optionType === 'class_feature')
      .map((option) => option.optionId),
  );
  const selectedTraitIds = new Set(
    options
      .filter((option) => option.optionType === 'race_trait')
      .map((option) => option.optionId),
  );
  const sources = new Map<string, RuleSourceData>();
  const activeIds = new Set<string>();

  const addSource = (
    ownerType: string,
    ownerId: string,
    ownerLevel: number,
    entity: RuleRelationsData,
  ) => {
    const key = `${ownerType}:${ownerId}`;
    const source = relationsSource(ownerType, ownerId, ownerLevel, entity);
    const existing = sources.get(key);
    if (!existing) {
      sources.set(key, source);
    } else {
      const grantIds = new Set((existing.grants ?? []).map((grant) => grant.id));
      const effectIds = new Set((existing.effects ?? []).map((effect) => effect.id));
      existing.ownerLevel = Math.max(existing.ownerLevel, ownerLevel);
      existing.grants = [
        ...(existing.grants ?? []),
        ...(source.grants ?? []).filter((grant) => !grantIds.has(grant.id)),
      ];
      existing.effects = [
        ...(existing.effects ?? []),
        ...(source.effects ?? []).filter((effect) => !effectIds.has(effect.id)),
      ];
    }
    activeIds.add(ownerId);
  };

  const race = await provider.getRace(input.raceId);
  const subrace = input.subraceId ? await provider.getSubrace(input.subraceId) : undefined;
  const overrides = subraceOverrides(subrace);
  addSource('race', race.id, totalLevel, {
    grants: race.grants?.filter(grant => grant.granted_type.toLowerCase() !== 'racial trait'
      || !overrides.replaceTraits?.includes(normalizeRuleGrant(grant)?.id ?? grant.granted_id)),
    effects: race.effects?.filter(effect => !overrides.replaceAbilityBonuses
      || classifyRuleEffectTarget(effect.target) !== 'ability'),
  });
  for (const traitId of inheritedRaceTraitIds(race, subrace)) {
    try {
      const trait = await provider.getRaceTrait(traitId);
      addSource('race_trait', trait.id, totalLevel, trait);
    } catch {
      activeIds.add(traitId);
    }
  }

  if (subrace) {
    addSource('subrace', subrace.id, totalLevel, subrace);
    for (const traitId of parseJson<string[]>(subrace.traits_json, [])) {
      try {
        const trait = await provider.getRaceTrait(traitId);
        addSource('race_trait', trait.id, totalLevel, trait);
      } catch {
        activeIds.add(traitId);
      }
    }
  }

  const featureMaps: Array<{
    classId: string;
    classLevel: number;
    features: ClassFeatureData[];
  }> = [];
  for (const characterClass of input.classes) {
    const classData = await provider.getClass(characterClass.classId);
    addSource(
      'class',
      characterClass.classId,
      characterClass.level,
      classData,
    );

    const allFeatures = await provider.getClassFeatures(
      characterClass.classId,
      characterClass.level,
    );
    const optionFeatureIds = await resolveOptionFeatureIds(allFeatures, provider);
    featureMaps.push({
      classId: characterClass.classId,
      classLevel: characterClass.level,
      features: allFeatures,
    });

    for (const feature of allFeatures) {
      const belongsToSelectedSubclass = feature.subclass_id
        ? feature.subclass_id === characterClass.subclassId
        : true;
      if (!belongsToSelectedSubclass) continue;
      if (characterClass.classId === 'ranger' && selectedFavoredFoe(options) && FAVORED_ENEMY_FEATURES.includes(feature.id)) continue;
      if ((feature.is_optional || optionFeatureIds.has(feature.id))
          && !selectedFeatureIds.has(feature.id)) {
        continue;
      }
      addSource('class_feature', feature.id, characterClass.level, feature);
    }

    if (characterClass.subclassId) {
      const subclass = await provider.getSubclass(characterClass.subclassId);
      addSource(
        'subclass',
        characterClass.subclassId,
        characterClass.level,
        subclass,
      );
      const subclassFeatures = await provider.getSubclassFeatures(
        characterClass.subclassId,
        characterClass.level,
      );
      const subclassOptionFeatureIds = await resolveOptionFeatureIds(
        subclassFeatures,
        provider,
      );
      for (const feature of subclassFeatures) {
        if ((feature.is_optional || subclassOptionFeatureIds.has(feature.id))
            && !selectedFeatureIds.has(feature.id)) {
          continue;
        }
        addSource('class_feature', feature.id, characterClass.level, feature);
      }
    }
  }

  for (const selectedId of selectedFeatureIds) {
    if (selectedFavoredFoe(options) && FAVORED_ENEMY_FEATURES.includes(selectedId)) continue;
    const match = featureMaps
      .flatMap((entry) =>
        entry.features.map((feature) => ({ entry, feature })))
      .find(({ feature }) => feature.id === selectedId);
    if (match) {
      addSource(
        'class_feature',
        match.feature.id,
        match.entry.classLevel,
        match.feature,
      );
    }
  }

  for (const selectedId of selectedTraitIds) {
    try {
      const trait = await provider.getRaceTrait(selectedId);
      addSource('race_trait', trait.id, totalLevel, trait);
    } catch {
      activeIds.add(selectedId);
    }
  }

  const backgroundFeatIds: string[] = [];
  const selectedSpellGrants: CollectedRuleSources['selectedSpellGrants'] = [];
  const picks: Record<string, { id: string }[]> = {};
  for (const option of options) (picks[option.choiceId] ??= []).push({ id: option.optionId });
  const background = input.backgroundId && !input.customBackground
    ? await provider.getBackground(input.backgroundId).catch(() => null)
    : null;
  if (background) {
    for (const grant of background.grants ?? []) {
      if (grant.granted_type === 'feat' && !grant.optional && !grant.condition_json && grant.level <= totalLevel) {
        backgroundFeatIds.push(grant.granted_id);
      }
    }
    if (backgroundFeatIds.includes(STRIXHAVEN_INITIATE)) {
      const college = backgroundCollege(input.backgroundId);
      if (college) activeIds.add(college);
      const groups = (background.choices ?? []).filter(choice => choice.level <= totalLevel);
      for (const spell of initiateSpells(groups, picks)) {
        selectedSpellGrants.push({ ...spell, grantOwnerType: 'background', grantOwnerId: input.backgroundId });
      }
    }
  }
  const featIds = new Set([
    ...backgroundFeatIds,
    ...(input.selectedFeatIds ?? []),
    ...input.levelChoices
      .filter((choice) => choice.type === 'feat' && choice.featId)
      .map((choice) => choice.featId!),
    ...options
      .filter((option) => option.optionType === 'feat')
      .map((option) => option.optionId),
  ]);
  for (const featId of featIds) {
    if (featId === STRIXHAVEN_MASCOT && (!featIds.has(STRIXHAVEN_INITIATE) || totalLevel < 4)) continue;
    try {
      const feat = await provider.getFeat(featId);
      addSource('feat', featId, totalLevel, feat);
      if (featId === STRIXHAVEN_INITIATE && !backgroundFeatIds.includes(STRIXHAVEN_INITIATE)) {
        const college = selectedCollege(feat.choices ?? [], picks);
        if (college) {
          activeIds.add(college);
          for (const spell of initiateSpells(feat.choices ?? [], picks)) {
            selectedSpellGrants.push({ ...spell, grantOwnerType: 'feat', grantOwnerId: STRIXHAVEN_INITIATE });
          }
        }
      }
    } catch {
      activeIds.add(featId);
    }
  }

  for (const option of options) {
    if (option.optionType !== 'college') activeIds.add(option.optionId);
    if (option.ownerId) activeIds.add(option.ownerId);
  }

  return {
    sources: [...sources.values()],
    activeIds: [...activeIds],
    backgroundFeatIds,
    selectedSpellGrants,
  };
}
