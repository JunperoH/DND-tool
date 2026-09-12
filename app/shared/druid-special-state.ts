import { z } from 'zod';

export const formTargetSize = z.enum(['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan']);
export const druidExternalCheck = z.object({ id: z.string().uuid(), purpose: z.enum(['save', 'check']), dice: z.array(z.number().int().min(1).max(20)).max(2),
  bonus: z.number().int(), total: z.number().int().nullable(), passed: z.boolean(), reported: z.boolean() });
export const druidSpecialDamage = z.object({ id: z.string().uuid(), turn: z.number().int().positive(), formula: z.string(), dice: z.array(z.number().int().positive()).max(40),
  raw: z.number().int().nonnegative(), total: z.number().int().nonnegative(), damageType: z.enum(['acid', 'fire', 'bludgeoning']),
  resistant: z.boolean(), vulnerable: z.boolean(), immune: z.boolean(), half: z.boolean(), applied: z.boolean().default(false), stage: z.enum(['initial', 'ongoing', 'collision', 'contact']) });
export const druidSpecialSchema = z.object({
  id: z.string().uuid(), sourceId: z.string().uuid(), shapeId: z.string().uuid(), formId: z.string(), target: z.string().trim().min(1).max(100),
  actionId: z.string().default(''), proneId: z.string().uuid().nullable().default(null), grappleId: z.string().uuid().nullable().default(null),
  kind: z.enum(['swallow', 'whelm', 'whirlwind', 'burn']), size: formTargetSize.default('Medium'), creature: z.boolean().default(true),
  status: z.enum(['pending-save', 'choose-capture', 'awaiting-impact', 'active', 'needs-release', 'ended']), reason: z.string().default(''),
  formula: z.string(), damageType: z.enum(['acid', 'fire', 'bludgeoning']), dc: z.number().int().nonnegative().default(0),
  initial: z.object({ dice: z.array(z.number().int().positive()).max(3), raw: z.number().int().nonnegative(), manual: z.boolean().default(false) }).nullable().default(null),
  check: druidExternalCheck.nullable().default(null), result: druidSpecialDamage.nullable().default(null), applied: z.boolean().default(false),
  prone: z.boolean().default(false), restrained: z.boolean().default(false), blinded: z.boolean().default(false), waterBreathing: z.boolean().default(false),
  pendingTurns: z.array(z.number().int().positive()).max(40).default([]), lastTickTurn: z.number().int().nonnegative().default(0),
  impact: z.object({ distance: z.number().int().min(0).max(20), direction: z.string().max(100), kind: z.enum(['none', 'object', 'creature']),
    target: z.string().max(100), prone: z.boolean(), proneId: z.string().uuid().nullable().default(null), check: druidExternalCheck.nullable(), result: druidSpecialDamage.nullable() }).nullable().default(null),
});
export type DruidSpecial = z.infer<typeof druidSpecialSchema>;
export const swallowLinkSchema = z.object({ grappleId: z.string().uuid(), size: formTargetSize, blindImmune: z.boolean().default(false), restrainedImmune: z.boolean().default(false) });
export const swallowProfiles: Record<string, { size: 'Small' | 'Medium'; formula: string }> = {
  'giant-frog': { size: 'Small', formula: '2d4' }, 'giant-toad': { size: 'Medium', formula: '3d6' },
};
export const formSizeRank = (size: z.infer<typeof formTargetSize>) => formTargetSize.options.indexOf(size);
