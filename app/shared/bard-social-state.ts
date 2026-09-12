import { z } from 'zod';

const target = z.string().trim().min(1).max(100);
export const bardSocialStateSchema = z.object({
  speech: z.array(z.object({ id: z.string().uuid(), targets: z.array(target).min(1).max(20), secondsLeft: z.number().int().min(1).max(3600) })).max(40).default([]),
  influences: z.array(z.object({ id: z.string().uuid(), kind: z.enum(['terror', 'lore']), target, source: target,
    dc: z.number().int(), pending: z.boolean(), secondsLeft: z.number().int().min(1).max(28800) })).max(40).default([]),
  shadows: z.array(z.object({ id: z.string().uuid(), persona: target })).max(20).default([]),
  disguise: z.object({ id: z.string().uuid(), persona: target, secondsLeft: z.number().int().min(1).max(3600) }).nullable().default(null),
}).refine((state) => {
  const ids = [...state.speech, ...state.influences, ...state.shadows, ...(state.disguise ? [state.disguise] : [])].map((entry) => entry.id);
  return new Set(ids).size === ids.length && state.speech.every((entry) => new Set(entry.targets.map((value) => value.toLocaleLowerCase())).size === entry.targets.length);
});
export const emptyBardSocialState = () => bardSocialStateSchema.parse({});
export type BardSocialState = z.infer<typeof bardSocialStateSchema>;

/** Elapsed game time, never wall-clock time or another creature's turn. */
export function advanceBardSocialTime(state: BardSocialState, seconds: number) {
  state.speech = state.speech.filter((entry) => (entry.secondsLeft -= seconds) > 0);
  state.influences = state.influences.filter((entry) => (entry.secondsLeft -= seconds) > 0);
  if (state.disguise && (state.disguise.secondsLeft -= seconds) <= 0) state.disguise = null;
}
