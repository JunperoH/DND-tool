import {z} from 'zod';
import {polymorphFormSchema} from './polymorph-form.js';
/** Only active form vitals are stored here; the original body remains in the character record. */
export const polymorphStateSchema=z.object({
 id:z.string().uuid(),sourceId:z.string().uuid(),form:polymorphFormSchema,
 currentHp:z.number().int().positive(),hitDiceUsed:z.number().int().nonnegative(),
 remainingSeconds:z.number().int().min(1).max(3600),
}).refine(s=>s.currentHp<=s.form.maxHp&&s.hitDiceUsed<=s.form.hitDice.count);
