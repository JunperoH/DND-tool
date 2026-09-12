import { z } from 'zod';
export const PERFECTED_ARMOR = 'armorer--perfected-armor--lvl15';
export const GUARDIAN_REACTION = 'armorer:perfected-guardian';
export const guardianRecordSchema = z.object({
  id: z.string().uuid(), armorId: z.string().uuid(), target: z.string().min(1).max(100),
  at: z.string().datetime(), turn: z.number().int(), restCount: z.number().int(),
  size: z.enum(['Tiny','Small','Medium','Large','Huge']), visible: z.literal(true), targetTurnEnded: z.literal(true),
  distance: z.number().min(0).max(30), dc: z.number().int(), limit: z.number().int(),
  save: z.object({modifier: z.number().int(), mode: z.enum(['normal','advantage','disadvantage']), dice: z.array(z.number().int().min(1).max(20)).min(1).max(2), total: z.number().int(), passed: z.boolean()}),
  status: z.enum(['saved','pull','attack','finished','closed']), reason: z.string().default(''),
  movement: z.object({distance: z.number().min(0).max(25), remaining: z.number().min(0).max(55), destination: z.string().min(1).max(100)}).nullable().default(null),
  weaponId: z.string().nullable().default(null), attackId: z.string().uuid().nullable().default(null), damageId: z.string().uuid().nullable().default(null),
  attackTotal: z.number().int().optional(), damageTotal: z.number().int().optional(),
  outcome: z.enum(['pending','hit','miss','critical']).default('pending'),
});
export type GuardianRecord = z.infer<typeof guardianRecordSchema>;
export const guardianStateSchema = z.object({used: z.number().int().min(0).default(0), reactionSpent: z.boolean().default(false), records: z.array(guardianRecordSchema).max(40).default([])});
export const guardianSelectionSchemas = [
  z.object({ability: z.literal('perfected-guardian'), armorId: z.string().uuid(), target: z.string().trim().min(1).max(100),
    size: z.enum(['Tiny','Small','Medium','Large','Huge']), visible: z.literal(true), targetTurnEnded: z.literal(true),
    distance: z.number().min(0).max(30), saveModifier: z.number().int().min(-1000).max(1000),
    saveMode: z.enum(['normal','advantage','disadvantage']).default('normal'), rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional()}),
  z.object({ability: z.literal('guardian-pull'), pullId: z.string().uuid(), distance: z.number().min(0).max(25), remaining: z.number().min(0).max(55),
    destination: z.string().trim().min(1).max(100), straightUnoccupied: z.literal(true), appliedInScene: z.literal(true)}),
  z.object({ability: z.literal('close-guardian'), pullId: z.string().uuid(), declinedOrInterrupted: z.literal(true)}),
] as const;
