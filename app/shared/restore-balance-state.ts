import {z} from 'zod';
const kind=z.enum(['attack','check','save','other']);
export const balanceSelections=[
 z.object({ability:z.literal('restore-balance'),target:z.string().trim().min(1).max(100),kind,context:z.string().trim().min(1).max(200),feet:z.number().min(0).max(60),visible:z.literal(true),beforeRoll:z.literal(true),originalMode:z.enum(['advantage','disadvantage']),targetNotCharmer:z.boolean().default(false)}),
 z.object({ability:z.literal('balance-roll'),id:z.string().uuid(),roll:z.number().int().min(1).max(20).optional()}),
 z.object({ability:z.literal('balance-applied'),id:z.string().uuid(),appliedToRoll:z.literal(true)})
] as const;
export const balanceSchema=z.discriminatedUnion('ability',balanceSelections);
export type BalanceSelection=z.input<typeof balanceSchema>;
export const isBalanceSelection=(s:{ability:string}):s is BalanceSelection=>balanceSelections.some(v=>v.shape.ability.value===s.ability);
export const balanceState=z.object({used:z.number().int().min(0).max(20),records:z.array(z.object({id:z.string().uuid(),at:z.string().datetime(),target:z.string().min(1).max(100),kind,context:z.string().min(1).max(200),originalMode:z.enum(['advantage','disadvantage']),linkedCheckId:z.string().uuid().optional(),linkedSaveId:z.string().uuid().optional(),linkedWeaponAttack:z.object({weaponId:z.string().min(1).max(160),attackId:z.string().uuid()}).optional(),linkedSpellAttack:z.object({castId:z.string().uuid(),index:z.number().int().min(0).max(19),attackId:z.string().uuid()}).optional(),roll:z.number().int().min(1).max(20).nullable(),manual:z.boolean(),applied:z.boolean()})).max(40)});
