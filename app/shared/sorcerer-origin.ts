import type { CharacterRecord } from './character-document.js';

export const OTHERWORLDLY_WINGS = 'divine-soul--otherworldly-wings--lvl14';
export const DIVINE_MAGIC = 'divine-soul--divine-magic--lvl1';
export const DIVINE_AFFINITY_SPELLS = { good: 'cure-wounds', evil: 'inflict-wounds', law: 'bless', chaos: 'bane', neutrality: 'protection-from-evil-and-good' } as const;
export const divineAffinityOwner = (id: string) => /^divine-soul--option--(good|evil|law|chaos|neutrality)$/.test(id);
export function ownsSorcererOriginFeature(character: CharacterRecord, origin: string, level: number, feature: string) {
  const cls = character.classes.find(entry => entry.class_id === 'sorcerer');
  const actual = cls ?? (!character.classes.length && character.class_id === 'sorcerer' ? character : null);
  return !!actual && actual.subclass_id === origin && actual.level >= level
    && character.features.some(entry => !entry.is_custom && entry.feature_id === feature);
}

export function divineWingAppearance(character: CharacterRecord): 'eagle' | 'bat' | 'dragonfly' | 'spectral' {
  const affinities = ['good', 'law', 'evil', 'chaos', 'neutrality'].filter(affinity =>
    character.features.some(entry => !entry.is_custom && entry.feature_id === `divine-soul--option--${affinity}`));
  if (affinities.length !== 1) return 'spectral';
  return affinities[0] === 'neutrality' ? 'dragonfly' : ['good', 'law'].includes(affinities[0]) ? 'eagle' : 'bat';
}
