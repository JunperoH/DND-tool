import {z} from 'zod';
export const furyRecords=z.array(z.object({id:z.string().uuid(),at:z.string().datetime(),attacker:z.string().min(1).max(100),base:z.number().int(),damage:z.number().int(),dc:z.number().int(),immune:z.boolean(),resistant:z.boolean(),vulnerable:z.boolean(),applied:z.boolean(),save:z.object({dice:z.array(z.number().int().min(1).max(20)).min(1).max(2),mode:z.enum(['normal','advantage','disadvantage']),bonus:z.number().int(),total:z.number().int(),passed:z.boolean(),feet:z.number().min(0).max(20),manual:z.boolean()}).nullable()})).max(40);
export const furySelections=[
 z.object({ability:z.literal('storm-fury'),attacker:z.string().trim().min(1).max(100),meleeHitNow:z.literal(true),targetNotCharmer:z.boolean().default(false),resistant:z.boolean().default(false),immune:z.boolean().default(false),vulnerable:z.boolean().default(false)}),
 z.object({ability:z.literal('storm-fury-save'),id:z.string().uuid(),advantage:z.boolean().default(false),disadvantage:z.boolean().default(false),bonus:z.number().int().min(-100).max(100).default(0),rolls:z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(),feet:z.number().min(0).max(20),straightAway:z.literal(true)}),
 z.object({ability:z.literal('storm-fury-applied'),id:z.string().uuid(),appliedToTarget:z.literal(true)})
] as const;
export const furySchema=z.discriminatedUnion('ability',furySelections);
export type FurySelection=z.input<typeof furySchema>;
export const isFurySelection=(s:{ability:string}):s is FurySelection=>furySelections.some(x=>x.shape.ability.value===s.ability);
