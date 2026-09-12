import {z} from 'zod';
const level=z.number().int().min(1).max(20),id=z.string().min(1).max(160);
export const psionicLearningSchema=z.object({level,initialLevel:level,highestLevel:level,pending:z.array(level).max(19),changes:z.array(z.object({at:level,slot:id,from:id,to:id})).max(19)});
export type PsionicLearning=z.infer<typeof psionicLearningSchema>;
export const psionicReplaceSelection=z.object({ability:z.literal('psionic-replace'),at:level,slot:id,spell:id});

export const clockworkReplaceSelection=psionicReplaceSelection.extend({ability:z.literal('clockwork-replace')});

export const clockworkManifestSelection=z.object({ability:z.literal('clockwork-manifestation'),choice:z.number().int().min(1).max(6).optional()});
