import { z } from 'zod';
export const spellGraveDamageSchema = z.object({
  id: z.string().uuid(), graveId: z.string().uuid(), attackId: z.string().uuid(), sourceRevision: z.number().int().min(1),
  target: z.string().max(100), base: z.number().int(), total: z.number().int(),
  groups: z.array(z.object({type: z.string().max(40), base: z.number().int(), total: z.number().int(), resistant: z.boolean(), immune: z.boolean()})).max(20),
});
