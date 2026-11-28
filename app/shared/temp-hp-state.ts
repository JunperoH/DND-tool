import { z } from 'zod';
/** A source follows remaining temporary HP, never an equal numerical replacement. */
export const tempHpSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('defensive-field'), id: z.string().uuid(), armorId: z.string().uuid() }),
  z.object({ kind: z.literal('spell'), id: z.string().uuid(), spellId: z.string() }),
]);
export type TempHpSource = z.infer<typeof tempHpSourceSchema>;

export const tempHpCastChoiceSchema = z.object({
  form: z.enum(['tree', 'beast']).optional(),
  enhancement: z.enum(['bear', 'bull', 'cat', 'eagle', 'fox', 'owl']).optional(),
  target: z.enum(['self', 'other']).optional(),
});
export const castTempHpKinds: Readonly<Partial<Record<string, 'automatic' | 'form' | 'enhancement' | 'turn'>>> = {
  'armor-of-agathys': 'automatic', 'false-life': 'automatic', 'tenser-transformation': 'automatic',
  'guardian-of-nature': 'form', 'enhance-ability': 'enhancement', heroism: 'turn',
};
const spellTempHpSchema = z.object({
  castId: z.string().uuid(), spellId: z.string(), name: z.string(), nameEn: z.string(),
  seconds: z.number().int().min(0).nullable(), concentration: z.boolean(), self: z.boolean(),
  recurring: z.boolean().optional(), amount: z.number().int().min(0), dice: z.array(z.number().int().min(1)).max(5),
  formula: z.string(), status: z.enum(['waiting', 'choose', 'applied', 'kept', 'external', 'ended']),
});
export const spellTempHpRecordsSchema = z.array(spellTempHpSchema).max(20);
export type SpellTempHp = z.infer<typeof spellTempHpSchema>;

export const spellTempHpSelections = [
  z.object({ ability: z.literal('spell-temp-hp-choice'), castId: z.string().uuid(), choice: z.enum(['replace', 'keep']) }),
  z.object({ ability: z.literal('spell-temp-hp-turn'), castId: z.string().uuid(), turnStarted: z.literal(true) }),
  z.object({ ability: z.literal('spell-temp-hp-time'), castId: z.string().uuid(), seconds: z.number().int().min(1).max(86400) }),
] as const;
export type SpellTempHpSelection = z.infer<typeof spellTempHpSelections[number]>;
