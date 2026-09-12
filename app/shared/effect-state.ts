import { attackTargetSchema } from './mark-attack-state.js';
import { z } from 'zod';
import { formTargetSchema } from './druid-battle-state.js';

export const CONDITIONS = ['blinded', 'charmed', 'deafened', 'frightened', 'grappled', 'incapacitated', 'invisible', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious'] as const;
export type Condition = typeof CONDITIONS[number];
export const conditionLabels: Record<Condition, readonly [string, string]> = {
  blinded: ['目盲', 'Blinded'], charmed: ['魅惑', 'Charmed'], deafened: ['耳聋', 'Deafened'], frightened: ['恐惧', 'Frightened'],
  grappled: ['受擒', 'Grappled'], incapacitated: ['失能', 'Incapacitated'], invisible: ['隐形', 'Invisible'], paralyzed: ['麻痹', 'Paralyzed'],
  petrified: ['石化', 'Petrified'], poisoned: ['中毒', 'Poisoned'], prone: ['倒地', 'Prone'], restrained: ['束缚', 'Restrained'], stunned: ['震慑', 'Stunned'], unconscious: ['昏迷', 'Unconscious'],
};
export const effectIdSchema = z.string().min(1).max(160);
export const selfEffectInputShape = {
  alcoholIntoxication:z.literal(true).optional(),
  name: z.string().trim().min(1).max(100), nameEn: z.string().trim().max(100).default(''),
  kind: z.enum(['other', 'spell', 'disease', 'poison']), fromSpell: z.boolean().default(false),
  conditions: z.array(z.enum(CONDITIONS)).max(CONDITIONS.length).default([]),
  expiry: z.object({ boundary: z.enum(['start-own-turn', 'end-own-turn']), remaining: z.number().int().min(1).max(600) }).nullable().default(null),
};
export const selfEffectSchema = z.object({ surgeSourceId:z.string().uuid().optional(),fearSource:z.string().max(60).optional(),id: effectIdSchema, ...selfEffectInputShape });
export type SelfEffect = z.infer<typeof selfEffectSchema>;
export const attackContextSchema = z.object({
  attackTarget: attackTargetSchema.optional(),
  formTarget: formTargetSchema.nullable().optional(), formAttackId: z.string().uuid().optional(),
  fearSourceVisible: z.boolean().default(false), ignoreInvisibility: z.boolean().default(false), targetNotCharmer: z.boolean().default(false),
}).default(() => ({ fearSourceVisible: false, ignoreInvisibility: false, targetNotCharmer: false }));
export type AttackContext = z.infer<typeof attackContextSchema>;
