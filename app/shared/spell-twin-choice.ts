import {surgeVisualEvidenceSchema} from './surge-visibility-state.js';
import {surgeSightChoice} from './surge-sight-state.js';
import { z } from 'zod';

export const spellTwinChoiceSchema = z.object({
  visual:z.tuple([surgeVisualEvidenceSchema.nullable(),surgeVisualEvidenceSchema.nullable()]).optional(),
  surgeSight:z.tuple([surgeSightChoice.nullable(),surgeSightChoice.nullable()]).optional(),
  targets: z.tuple([z.string().trim().min(1).max(100), z.string().trim().min(1).max(100)]),
  eligibleCreatures: z.literal(true), respectsCharmed: z.boolean().default(false),
}).refine(value => value.targets[0].toLowerCase() !== value.targets[1].toLowerCase(), 'Choose two different creatures');
export type SpellTwinChoice = z.input<typeof spellTwinChoiceSchema>;

// Installed 2014 descriptions audited for creature-only targets. Upcasting and
// total-level beam growth are checked separately, before any resource payment.
const singleCreature = new Set(`chill-touch frostbite infestation mind-sliver poison-spray ray-of-frost sacred-flame shocking-grasp thorn-whip toll-the-dead vicious-mockery guidance resistance spare-the-dying message eldritch-blast
animal-friendship beast-bond charm-person chromatic-orb command compelled-duel cure-wounds dissonant-whispers guiding-bolt healing-word heroism hideous-laughter inflict-wounds jump longstrider mage-armor protection-from-evil-and-good ray-of-sickness shield-of-faith witch-bolt
animal-messenger barkskin beast-sense blindness-deafness darkvision enhance-ability earthbind hold-person invisibility lesser-restoration mind-spike phantasmal-force protection-from-poison ray-of-enfeeblement spider-climb suggestion tasha-mind-whip
bestow-curse gaseous-form haste protection-from-energy revivify tongues banishment charm-monster death-ward dominate-beast elemental-bane freedom-of-movement greater-invisibility phantasmal-killer polymorph raulothim-psychic-lance
dominate-person geas greater-restoration hold-monster modify-memory raise-dead skill-empowerment harm heal flesh-to-stone mental-prison true-seeing irresistible-dance finger-of-death power-word-pain regenerate resurrection dominate-monster feeblemind maze mind-blank power-word-stun foresight imprisonment power-word-heal power-word-kill true-resurrection`.split(/\s+/));
const upcastTargets = new Set('animal-friendship charm-person command heroism longstrider blindness-deafness enhance-ability hold-person invisibility tasha-mind-whip banishment charm-monster elemental-bane hold-monster'.split(' '));
const objects = new Set('fire-bolt disintegrate enlarge-reduce levitate true-polymorph remove-curse magic-weapon elemental-weapon mending light'.split(' '));
const multiple = new Set('acid-splash magic-missile scorching-ray ice-knife chaos-bolt dragon-breath sanctuary hex hunters-mark'.split(' '));
export type TwinSpellSource = { id?: string | number; spell_id?: string; level?: number | null; range?: string | null };
export function twinEligibility(spell: TwinSpellSource, castLevel: number, characterLevel: number) {
  const id = spell.spell_id ?? (typeof spell.id === 'string' ? spell.id : '');
  if (!Number.isInteger(castLevel) || castLevel < (spell.level ?? 0) || castLevel > 9 || (spell.level === 0 && castLevel !== 0)) return 'twinLevel' as const;
  if (/^self\b/i.test((spell.range ?? '').trim())) return 'twinSelf' as const;
  if (objects.has(id)) return 'twinObject' as const;
  if (multiple.has(id) || (id === 'eldritch-blast' && characterLevel >= 5) || (upcastTargets.has(id) && castLevel > (spell.level ?? 0))) return 'twinMultiple' as const;
  return singleCreature.has(id) ? null : 'twinUnknown' as const;
}

export type TwinDraft = Omit<SpellTwinChoice, 'eligibleCreatures'> & { eligibleCreatures: boolean };
export const emptyTwinDraft = (): TwinDraft => ({ targets: ['', ''], eligibleCreatures: false, respectsCharmed: false });
export const twinChoice = (draft: TwinDraft): SpellTwinChoice | undefined => draft.eligibleCreatures ? { ...draft, eligibleCreatures: true } : undefined;
