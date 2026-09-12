import { z } from 'zod';
export const clericBattleStateSchema = z.object({
  keeperUsed: z.boolean().default(false),
  storms: z.array(z.object({
    id: z.string().uuid(), target: z.string().min(1).max(100), dc: z.number().int(), type: z.enum(['lightning', 'thunder']),
    rolled: z.number().int().min(2).max(16), maximized: z.boolean(), save: z.enum(['pending', 'passed', 'failed']),
    resistant: z.boolean(), vulnerable: z.boolean(), immune: z.boolean(), damage: z.number().int().min(0).max(32).nullable(), applied: z.boolean().default(false),
  })).max(20).default([]),
  sentinels: z.array(z.object({
    id: z.string().uuid(), target: z.string().min(1).max(200), self: z.boolean(), normalDamage: z.number().int().min(0).max(100000).nullable(),
    hpLost: z.number().int().min(0).nullable(), tempHpLost: z.number().int().min(0).nullable(), applied: z.boolean(),
  })).max(20).default([]),
  souls: z.array(z.object({
    id: z.string().uuid(), enemy: z.string().min(1).max(100), target: z.string().min(1).max(200), self: z.boolean(),
    hitDice: z.number().int().min(1).max(1000), healing: z.number().int().min(0).max(1000), applied: z.boolean(),
  })).max(20).default([]),
});
export const emptyClericBattleState = () => clericBattleStateSchema.parse({});
