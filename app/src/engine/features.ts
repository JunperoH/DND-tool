import { selectedFavoredFoe, FAVORED_ENEMY_FEATURES, effectiveRangerChoices } from '../../shared/ranger-feature-choice.js';
// ============================================================
// Feature Collection — gather features from all sources
// ============================================================
import type {
  CharacterClass, CustomBackgroundDefinition, ResolvedFeatureData, RuleDataProvider,
} from './types.js';
import { parseJson } from './types.js';
import type { SelectedRuleOptionData } from './rule-interpreter.js';
import { resolveOptionFeatureIds } from './rule-sources.js';
import { localizeFeature } from '../lib/feature-localization.js';
import { inheritedRaceTraitIds } from './ancestry.js';

/**
 * Collect all features from race, subrace, classes, subclasses, and background.
 */
export async function collectFeatures(
  classes: CharacterClass[],
  raceId: string,
  subraceId: string | undefined,
  backgroundId: string,
  provider: RuleDataProvider,
  selectedOptions: SelectedRuleOptionData[] = [],
  selectedFeatIds: string[] = [],
  customBackground?: CustomBackgroundDefinition,
): Promise<ResolvedFeatureData[]> {
  selectedOptions = effectiveRangerChoices(selectedOptions);
  const features: ResolvedFeatureData[] = [];
  const selectedFeatureIds = new Set(
    selectedOptions
      .filter((option) => option.optionType === 'class_feature')
      .map((option) => option.optionId),
  );

  const addRaceTrait = async (traitId: string, source: 'race' | 'subrace') => {
    try {
      const trait = await provider.getRaceTrait(traitId);
      features.push({
        id: trait.id,
        name: trait.name_zh || trait.name_en,
        nameEn: trait.name_en,
        description: trait.description_zh || trait.description_en || '',
        descriptionEn: trait.description_en || '',
        source,
        level: 0,
      });
    } catch {
      features.push({
        id: traitId,
        name: traitId,
        nameEn: traitId,
        description: '',
        descriptionEn: '',
        source,
        level: 0,
      });
    }
  };

  // 1. Race traits
  const race = await provider.getRace(raceId);
  const subrace = subraceId ? await provider.getSubrace(subraceId) : undefined;
  for (const traitId of inheritedRaceTraitIds(race, subrace)) {
    await addRaceTrait(traitId, 'race');
  }

  // 2. Subrace traits
  if (subrace) {
    const subTraits = parseJson<string[]>(subrace.traits_json, []);
    for (const traitId of subTraits) {
      await addRaceTrait(traitId, 'subrace');
    }
  }

  // 3. Class features (per class entry)
  for (const cls of classes) {
    // Main class features
    const classFeatures = await provider.getClassFeatures(cls.classId, cls.level);
    const optionFeatureIds = await resolveOptionFeatureIds(
      classFeatures,
      provider,
    );
    for (const f of classFeatures) {
      // Only include base class features (not subclass features)
      if (f.subclass_id) continue;
      if (cls.classId === 'ranger' && selectedFavoredFoe(selectedOptions) && FAVORED_ENEMY_FEATURES.includes(f.id)) continue;
      if ((f.is_optional || optionFeatureIds.has(f.id))
          && !selectedFeatureIds.has(f.id)) {
        continue;
      }
      const localized = localizeFeature(f, 'zh');
      features.push({
        id: f.id,
        name: localized.name,
        nameEn: f.name_en,
        description: localized.description,
        descriptionEn: f.description_en || '',
        source: `class:${cls.classId}`,
        level: f.level,
      });
    }

    // Subclass features
    if (cls.subclassId) {
      const subFeatures = await provider.getSubclassFeatures(cls.subclassId, cls.level);
      const subOptionFeatureIds = await resolveOptionFeatureIds(
        subFeatures,
        provider,
      );
      for (const f of subFeatures) {
        if ((f.is_optional || subOptionFeatureIds.has(f.id))
            && !selectedFeatureIds.has(f.id)) {
          continue;
        }
        const localized = localizeFeature(f, 'zh');
        features.push({
          id: f.id,
          name: localized.name,
          nameEn: f.name_en,
          description: localized.description,
          descriptionEn: f.description_en || '',
          source: `subclass:${cls.subclassId}`,
          level: f.level,
        });
      }
    }
  }

  // 4. Background feature
  try {
    const featureBackgroundId = customBackground?.featureBackgroundId
      || backgroundId;
    const bg = await provider.getBackground(featureBackgroundId);
    if (bg.feature_name_zh || bg.feature_name_en) {
      features.push({
        id: `bg-feature:${featureBackgroundId}`,
        name: bg.feature_name_zh || bg.feature_name_en || '',
        nameEn: bg.feature_name_en || '',
        description: bg.feature_desc_zh || bg.feature_desc_en || '',
        descriptionEn: bg.feature_desc_en || '',
        source: customBackground ? 'custom-background' : 'background',
        level: 0,
      });
    }
  } catch {
    // background might not exist
  }

  // 5. Feats from ASI replacement or race grants.
  for (const featId of [...new Set(selectedFeatIds)]) {
    try {
      const feat = await provider.getFeat(featId);
      features.push({
        id: feat.id,
        name: feat.name_zh || feat.name_en,
        nameEn: feat.name_en,
        description: feat.description_zh || '',
        descriptionEn: '',
        source: 'feat',
        level: 0,
      });
    } catch {
      features.push({
        id: featId,
        name: featId,
        nameEn: featId,
        description: '',
        descriptionEn: '',
        source: 'feat',
        level: 0,
      });
    }
  }

  const nonStacking = new Set(['Extra Attack', 'Unarmored Defense']);
  const seen = new Set<string>();
  const seenIds = new Set<string>();
  return features.filter((feature) => {
    const identity = `${feature.source}:${feature.id}`;
    if (seenIds.has(identity)) return false;
    seenIds.add(identity);
    if (!nonStacking.has(feature.nameEn)) return true;
    if (seen.has(feature.nameEn)) return false;
    seen.add(feature.nameEn);
    return true;
  });
}
