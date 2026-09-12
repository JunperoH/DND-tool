import {z} from 'zod';
const name=z.string().trim().min(1).max(160),level=z.number().int().min(0).max(9);
const spell=z.object({name,level});
const target=z.object({name,kind:z.enum(['creature','object']),healing:z.number().int().min(0).max(100),dispel:z.boolean(),spells:z.array(spell).max(100),inCube:z.literal(true)});
export const cavalcadeSelections=[
 z.object({ability:z.literal('clockwork-cavalcade'),wildActionId:z.string().uuid().optional(),source:z.enum(['normal','surge']).default('normal'),cube:name,cubeFromYou:z.literal(true),appearance:name.default('Modrons'),selfHealing:z.number().int().min(0).max(100).default(0),selfInCube:z.boolean().default(false),selfDispel:z.boolean().default(false),selfSpells:z.array(z.object({effectId:z.string().min(1).max(160),level:level.optional(),ongoing:z.boolean().default(true)})).max(100).default([]),targets:z.array(target).max(200).default([]),objects:z.array(name).max(200).default([]),allDamagedObjectsIncluded:z.literal(true),allSpellsIncluded:z.literal(true)}),
 z.object({ability:z.literal('cavalcade-applied'),id:z.string().uuid(),kind:z.enum(['target','object']),index:z.number().int().min(0).max(199),appliedInScene:z.literal(true)})
] as const;
export const cavalcadeSchema=z.discriminatedUnion('ability',cavalcadeSelections);
export type CavalcadeSelection=z.input<typeof cavalcadeSchema>;
export const isCavalcade=(s:{ability:string}):s is CavalcadeSelection=>cavalcadeSelections.some(v=>v.shape.ability.value===s.ability);
export const cavalcadeState=z.object({used:z.boolean(),records:z.array(z.object({id:z.string().uuid(),at:z.string().datetime(),cube:name,appearance:name,points:z.number().int().min(0).max(7),selfHealing:z.number().int().min(0).max(100),selfRestored:z.number().int().min(0).max(100),selfEnded:z.array(spell).max(100),targets:z.array(target.extend({applied:z.boolean()})).max(200),objects:z.array(z.object({name,applied:z.boolean()})).max(200)})).max(40)});
