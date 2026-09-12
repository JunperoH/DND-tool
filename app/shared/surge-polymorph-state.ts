import {inspirationSaveEvidence} from './inspiration-save-state.js';
import {saveSpellAdjustmentSchema} from './save-spell-adjustment-state.js';
import {bendLuckSaveEvidence} from './bend-luck-state.js';
import {z} from 'zod';
import {spellCastRecordSchema} from './spell-cast-state.js';
export const polymorphChoice=z.object({componentsAvailable:z.literal(true),shapechanger:z.boolean(),saveMode:z.enum(['normal','advantage','disadvantage']).default('normal'),rolls:z.array(z.number().int().min(1).max(20)).min(1).max(2).optional()});
export const surgePolymorphRecord=z.object({inspiration:inspirationSaveEvidence.optional(),spellAdjustments:z.array(saveSpellAdjustmentSchema).max(3).optional(),externalAdjustments:z.array(bendLuckSaveEvidence).max(40).optional(),cast:spellCastRecordSchema,componentsAvailable:z.literal(true),dc:z.number().int(),outcome:z.enum(['pending-save','saved','shapechanger','zero-hp','transformed']),save:z.object({id:z.string().uuid(),mode:z.enum(['normal','advantage','disadvantage']),dice:z.array(z.number().int().min(1).max(20)).min(1).max(2),bonus:z.number().int(),total:z.number().int()}).nullable()});
export const polymorphDispel=z.object({ability:z.literal('wild-surge-polymorph-dispelled'),castId:z.string().uuid(),dispelResolved:z.literal(true)});

export const polymorphResolve=z.object({ability:z.literal('wild-surge-polymorph-resolve'),castId:z.string().uuid(),rollId:z.string().uuid()});
