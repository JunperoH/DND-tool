import { z } from 'zod';

export const faithfulHoundSpellId = 'faithful-hound';
export const faithfulHoundPasswordSchema = z.string().trim().min(1).max(100);
export const faithfulHoundSetupSchema = z.object({
  location: z.string().trim().min(1).max(120),
  password: faithfulHoundPasswordSchema,
  eligible: z.literal(true),
});
export type FaithfulHoundSetup = z.infer<typeof faithfulHoundSetupSchema>;
export const isFaithfulHoundRoll = (roll: {sourceActionId?: string}) => roll.sourceActionId === `spell:${faithfulHoundSpellId}`;
