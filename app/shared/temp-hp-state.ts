import { z } from 'zod';
/** A source follows remaining temporary HP, never an equal numerical replacement. */
export const tempHpSourceSchema = z.object({kind: z.literal('defensive-field'), id: z.string().uuid(), armorId: z.string().uuid()});
export type TempHpSource = z.infer<typeof tempHpSourceSchema>;
