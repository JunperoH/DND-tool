import { z } from 'zod';
import { artificerFocusSchema } from './artificer-focus-state.js';
const ids = z.array(z.string().min(1).max(160)).max(30);
export const emptyArtificerPreparation = () => ({prepared: null, rests: 0, open: true, last: null});
export const artificerPreparationStateSchema = z.object({
  prepared: z.array(z.string().min(1).max(160)).max(1000).nullable().default(null), rests: z.number().int().min(0).default(0), open: z.boolean().default(true),
  last: z.object({id: z.string().uuid(), spells: ids, minutes: z.number().int().min(0), rest: z.number().int().min(0),
    focus: z.object({itemKey: z.string(), name: z.string(), nameEn: z.string()}), at: z.string().datetime()}).nullable().default(null),
}).default(emptyArtificerPreparation);
export const artificerPrepareSelectionSchema = z.object({ability: z.literal('prepare-artificer-spells'), spells: ids,
  expectedRest: z.number().int().min(0), tinkered: z.literal(true), focus: artificerFocusSchema});
