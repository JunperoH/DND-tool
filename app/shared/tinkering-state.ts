import { z } from 'zod';
export const MAGICAL_TINKERING = 'artificer--magical-tinkering--lvl1';
const text = z.string().trim().min(1).max(300);
export const tinkeringPropertySchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('light')}),
  z.object({kind: z.literal('message'), content: text, seconds: z.number().positive().max(6), spoken: z.literal(true)}),
  z.object({kind: z.literal('sensory'), phenomenon: z.enum(['odor', 'sound']), content: text, nonverbal: z.literal(true)}),
  z.object({kind: z.literal('visual'), content: text, textWords: z.number().int().min(0).max(25), wordCountConfirmed: z.literal(true)}),
]);
export const tinkeringObjectSchema = z.object({id: z.string().uuid(), itemKey: z.string().max(160).nullable(),
  name: z.string().min(1).max(100), nameEn: z.string().min(1).max(100), property: tinkeringPropertySchema});
export const tinkeringStateSchema = z.object({objects: z.array(tinkeringObjectSchema).max(100).default([])});
export const emptyTinkering = () => tinkeringStateSchema.parse({});
export const tinkerSelectionSchema = z.object({ability: z.literal('magical-tinkering'),
  target: z.discriminatedUnion('kind', [z.object({kind: z.literal('inventory'), itemKey: z.string().min(1).max(160)}),
    z.object({kind: z.literal('external'), name: z.string().trim().min(1).max(100), distinctObject: z.literal(true)})]),
  tools: z.discriminatedUnion('kind', [z.object({kind: z.literal('inventory'), itemKey: z.string().min(1).max(160)}),
    z.object({kind: z.literal('external'), name: z.string().trim().min(1).max(100), toolType: z.enum(['thieves', 'artisan'])})]),
  property: tinkeringPropertySchema, toolsInHand: z.literal(true), touched: z.literal(true), tiny: z.literal(true), nonmagical: z.literal(true),
  endedIds: z.array(z.string().uuid()).max(100),
});
export const endTinkeringSchema = z.object({ability: z.literal('end-tinkering'), objectId: z.string().uuid(), touched: z.literal(true)});
export const tapTinkeringSchema = z.object({ability: z.literal('tap-tinkering'), objectId: z.string().uuid(), actor: z.string().trim().min(1).max(100), tapped: z.literal(true)});
export const tinkeringSelections = [tinkerSelectionSchema, endTinkeringSchema, tapTinkeringSchema] as const;
export type TinkeringProperty = z.infer<typeof tinkeringPropertySchema>;
export type TinkeringSelection = z.infer<typeof tinkeringSelections[number]>;
