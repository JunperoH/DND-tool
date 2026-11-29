import { markAttackSnapshotSchema } from './mark-attack-state.js';
import { druidBattleOptions } from './druid-battle-state.js';
import { z } from 'zod';
import { druidExternalCheck, swallowLinkSchema } from './druid-special-state.js';

type HitProfile = { proneDC?: number; charge?: { damage?: string; type?: string; bonusAction?: string }; grapple?: { dc: number; restrained: boolean; capacity: number }; requiresProne?: boolean; creatureOnly?: boolean; excludesGrappled?: boolean; web?: boolean };
const grapple = (dc: number, restrained = true, capacity = 1): HitProfile => ({ grapple: { dc, restrained, capacity } });
const charge = (proneDC: number, damage?: string, type = 'bludgeoning'): HitProfile => ({ proneDC, charge: { damage, type } });
const pounce = (proneDC: number, bonusAction: string): HitProfile => ({ proneDC, charge: { bonusAction } });
// Explicit 2014 SRD profiles. The installed action remains authoritative for its attack and base damage.
export const druidHitProfiles: Record<string, Record<string, HitProfile>> = {
  wolf: { Bite: { proneDC: 11 } }, 'dire-wolf': { Bite: { proneDC: 13 } }, mastiff: { Bite: { proneDC: 11 } },
  boar: { Tusk: charge(11, '1d6', 'slashing') }, 'giant-boar': { Tusk: charge(13, '2d6', 'slashing') },
  elk: { Ram: charge(13, '2d6'), Hooves: { requiresProne: true, creatureOnly: true } },
  'giant-elk': { Ram: charge(14, '2d6'), Hooves: { requiresProne: true, creatureOnly: true } },
  goat: { Ram: charge(10, '1d4') }, 'giant-goat': { Ram: charge(13, '2d4') }, 'giant-sea-horse': { Ram: charge(11, '2d6') },
  rhinoceros: { Gore: charge(15, '2d8') },
  lion: { Claw: pounce(13, 'Bite') }, tiger: { Claw: pounce(13, 'Bite') }, panther: { Claw: pounce(12, 'Bite') }, 'saber-toothed-tiger': { Claw: pounce(14, 'Bite') },
  elephant: { Gore: pounce(12, 'Stomp'), Stomp: { requiresProne: true, creatureOnly: true } },
  mammoth: { Gore: pounce(18, 'Stomp'), Stomp: { requiresProne: true, creatureOnly: true } },
  triceratops: { Gore: pounce(13, 'Stomp'), Stomp: { requiresProne: true, creatureOnly: true } },
  warhorse: { Hooves: pounce(14, 'Hooves') },
  'constrictor-snake': { Constrict: { ...grapple(14), creatureOnly: true } }, 'giant-constrictor-snake': { Constrict: { ...grapple(16), creatureOnly: true } },
  crocodile: { Bite: { ...grapple(12), creatureOnly: true } },
  'giant-crocodile': { Bite: grapple(16), Tail: { proneDC: 16, excludesGrappled: true } },
  'giant-crab': { Claw: grapple(11, false, 2) }, 'giant-scorpion': { Claw: grapple(12, false, 2) },
  'giant-frog': { Bite: grapple(11) }, 'giant-toad': { Bite: grapple(13) },
  octopus: { Tentacles: grapple(10, false) }, 'giant-octopus': { Tentacles: grapple(16) },
  'giant-spider': { Web: { web: true, creatureOnly: true } },
};

export const druidHitOptionsSchema = z.object({ strengthAttack: z.boolean().optional(), ...druidBattleOptions, creature: z.boolean(), flammable: z.boolean().default(false), charge: z.boolean(), targetProne: z.boolean(), within5: z.boolean(), grappleImmune: z.boolean(), restrainedImmune: z.boolean(),
  targetNotCharmer: z.boolean().default(false), fearSourceVisible: z.boolean().default(false) });
export const naturalPaymentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('action'), id: z.string().uuid(), index: z.number().int().min(0).max(3) }),
  z.object({ kind: z.literal('reaction') }),
  z.object({ kind: z.literal('rampage'), id: z.string().uuid() }),
]);
export const druidSingleAttackSchema = z.object({ markAttack: markAttackSnapshotSchema.optional(), id: z.string().uuid(), shapeId: z.string().uuid(), turn: z.number().int().positive(), actionId: z.string(), target: z.string(),
  payment: naturalPaymentSchema.nullable().default(null),
  attackId: z.string().uuid(), damageId: z.string().uuid().nullable(), natural: z.number().int().min(1).max(20), hitOptions: druidHitOptionsSchema,
  swallow: swallowLinkSchema.nullable().default(null),
  outcome: z.enum(['pending', 'hit', 'critical', 'miss']) });
export const druidTargetEffectSchema = z.object({
  id: z.string().uuid(), shapeId: z.string().uuid(), actionId: z.string(), target: z.string().trim().min(1).max(100), name: z.string(), nameEn: z.string(),
  kind: z.enum(['prone', 'grapple', 'web']), status: z.enum(['pending', 'pending-hit', 'active', 'saved', 'immune', 'ended']),
  dc: z.number().int().positive(), restrained: z.boolean(), capacity: z.number().int().min(1).max(2).default(1),
  applied: z.boolean().default(false), reason: z.string().default(''), natural: z.number().int().min(1).max(20).nullable().default(null),
  webHp: z.number().int().min(0).max(5).nullable().default(null),
  check: druidExternalCheck.nullable().default(null),
  bonus: z.object({ markAttack: markAttackSnapshotSchema.optional(), actionId: z.string(), turn: z.number().int().positive(), eligible: z.boolean().default(false), target: z.string(),
    hitOptions: druidHitOptionsSchema.nullable().default(null),
    attackId: z.string().uuid().nullable().default(null), damageId: z.string().uuid().nullable().default(null), natural: z.number().int().min(1).max(20).nullable().default(null),
    outcome: z.enum(['pending', 'hit', 'critical', 'miss']).default('pending'),
  }).nullable().default(null),
});
export type DruidTargetEffect = z.infer<typeof druidTargetEffectSchema>;
export const targetKey = (name: string) => name.trim().toLowerCase();
