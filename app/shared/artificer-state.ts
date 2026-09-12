import { arcaneArmorStateSchema } from './arcane-armor-state.js';
import { artificerRitualsSchema } from './artificer-ritual-state.js';
import { artificerCantripStateSchema } from './artificer-cantrip-state.js';
import { artificerPreparationStateSchema, emptyArtificerPreparation } from './artificer-preparation-state.js';
import { z } from 'zod';
import { infusionStateSchema, emptyInfusions } from './infusion-state.js';
import { tinkeringStateSchema, emptyTinkering } from './tinkering-state.js';
export const FLASH_OF_GENIUS = 'artificer--flash-of-genius--lvl7';
export const artificerStateSchema = z.object({ arcaneArmor: arcaneArmorStateSchema, geniusUsed: z.number().int().min(0).default(0), infusions: infusionStateSchema.default(emptyInfusions), rituals: artificerRitualsSchema, cantrips: artificerCantripStateSchema, preparation: artificerPreparationStateSchema, tinkering: tinkeringStateSchema.default(emptyTinkering) }).default({ arcaneArmor: {current: null, history: [], restId: null, restCount: 0, thunder: [], fieldUsed: 0, fields: []}, geniusUsed: 0, rituals: [], cantrips: null, preparation: emptyArtificerPreparation(), infusions: emptyInfusions(), tinkering: emptyTinkering() });
export const geniusEvidenceSchema = z.object({
  subject: z.enum(['self', 'other']), target: z.string().max(100),
  bonus: z.number().int(), baseTotal: z.number().int(),
  dc: z.number().int().min(1).max(1000).nullable(),
  outcome: z.enum(['pending', 'passed', 'failed']),
});
export const geniusSaveWindowSchema = z.object({
  save: z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha']),
  dc: z.number().int().min(1).max(1000).nullable(),
  open: z.boolean(),
});
