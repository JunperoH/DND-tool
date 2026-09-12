import type { DicePreset } from './combat.js';

// Only named, verified actions are classified here. Passive features, rest-time
// choices, and features that modify another action stay in Other. A word such
// as "reaction" in a rule's description is not evidence that it costs one.
const categories: Partial<Record<DicePreset['category'], string[]>> = {
  action: ['aberrant-mind--warping-implosion--lvl18','storm-sorcery--wind-soul--lvl18','draconic-presence',
    'countercharm', 'channel-divinity-turn-undead', 'divine-intervention',
    'wild-shape-cr-1-4-or-below-no-flying-or-swim-speed', 'wild-shape-cr-1-2-or-below-no-flying-speed', 'wild-shape-cr-1-or-below',
    'stillness-of-mind', 'empty-body', 'divine-sense', 'cleansing-touch', 'primeval-awareness',
    'artificer--magical-tinkering--lvl1', 'armorer--arcane-armor--lvl3',
    'eldritch-invocation-armor-of-shadows', 'eldritch-invocation-beast-speech', 'eldritch-invocation-eldritch-sight',
    'eldritch-invocation-fiendish-vigor', 'eldritch-invocation-mask-of-many-faces', 'eldritch-invocation-misty-visions',
    'eldritch-invocation-one-with-shadows',
  ],
  bonus: ['aberrant-mind--revelation-in-flesh--lvl14','aberrant-mind--telepathic-speech--lvl1','shadow-magic--shadow-walk--lvl14','shadow-magic--umbral-form--lvl18','shadow-magic--hound-of-ill-omen--lvl6','storm-sorcery--tempestuous-magic--lvl1',
    'dragon-wings', 'divine-soul--otherworldly-wings--lvl14', 'divine-soul--unearthly-recovery--lvl18',
    'rage', 'bardic-inspiration-d6', 'bardic-inspiration-d8', 'bardic-inspiration-d10', 'bardic-inspiration-d12',
    'second-wind', 'flurry-of-blows', 'patient-defense', 'step-of-the-wind', 'cunning-action', 'vanish',
    'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot',
  ],
  reaction: ['aberrant-mind--warping-implosion--lvl18','wild-magic--bend-luck--lvl6','storm-sorcery--storm-fury--lvl14','cutting-words', 'deflect-missiles', 'slow-fall', 'uncanny-dodge', 'artificer--flash-of-genius--lvl7'],
};

export function featureActionCategory(featureId: string, featureIds: string[] = []): DicePreset['category'] {
  if (featureId.startsWith('wild-shape-cr-') && featureIds.includes('moon--combat-wild-shape--lvl2')) return 'bonus';
  for (const category of ['action', 'bonus', 'reaction'] as const) if (categories[category]?.includes(featureId)) return category;
  return 'other';
}
