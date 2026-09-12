import {z} from 'zod';
export const presenceStateSchema=z.object({
 aura:z.object({id:z.string().uuid(),mode:z.enum(['awe','fear']),dc:z.number().int(),remaining:z.number().int().min(0).max(60),ended:z.boolean()}).nullable(),
 targets:z.array(z.object({id:z.string().uuid(),name:z.string().trim().min(1).max(100),immuneSeconds:z.number().int().min(0).max(86400),affectedBy:z.string().uuid().nullable(),
 saves:z.array(z.object({id:z.string().uuid().optional(),at:z.string().datetime().optional(),auraMode:z.enum(['awe','fear']).optional(),roll:z.object({mode:z.enum(['normal','advantage','disadvantage']),dice:z.array(z.number().int().min(1).max(20)).min(1).max(2),bonus:z.number().int(),manualDice:z.boolean(),note:z.string().max(300)}).optional(),auraId:z.string().uuid(),total:z.number().int(),dc:z.number().int(),success:z.boolean(),conditionImmune:z.boolean().default(false)})).max(200)})).max(100)
});
export const presenceSelections=[
 z.object({ability:z.literal('draconic-presence'),wildActionId:z.string().uuid().optional(),mode:z.enum(['awe','fear']),actionAvailable:z.literal(true),source:z.enum(['normal','surge']).default('normal'),replaceConcentration:z.boolean().default(false)}),
 z.object({ability:z.literal('presence-target'),name:z.string().trim().min(1).max(100)}),
 z.object({ability:z.literal('presence-save'),targetId:z.string().uuid(),auraId:z.string().uuid(),hostileTurnStartsWithin60:z.literal(true),number:z.number().int().positive(),total:z.number().int().min(-100).max(100),conditionImmune:z.boolean().default(false)}),
 z.object({ability:z.literal('presence-roll-save'),targetId:z.string().uuid(),auraId:z.string().uuid(),number:z.number().int().positive(),hostileTurnStartsWithin60:z.literal(true),advantage:z.boolean().default(false),disadvantage:z.boolean().default(false),bonus:z.number().int().min(-100).max(100).default(0),rolls:z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(),note:z.string().trim().max(300).default(''),conditionImmune:z.boolean().default(false)}),
 z.object({ability:z.literal('presence-end')}),
 z.object({ability:z.literal('presence-time'),seconds:z.number().int().positive().max(2592000),elapsedInGame:z.literal(true)})
] as const;
export const presenceSchema=z.discriminatedUnion('ability',presenceSelections);
export type PresenceSelection=z.input<typeof presenceSchema>;
export const isPresenceSelection=(s:{ability:string}):s is PresenceSelection=>presenceSelections.some(x=>x.shape.ability.value===s.ability);
