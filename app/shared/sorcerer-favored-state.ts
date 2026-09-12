import { z } from 'zod';
export const favoredAttackEvidenceSchema=z.object({originalId:z.string().uuid(),dice:z.array(z.number().int().min(1).max(4)).length(2),bonus:z.number().int().min(2).max(8)});
