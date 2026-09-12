import {z} from 'zod';

export const surgeCastFailure=z.object({
 spellId:z.string().min(1),at:z.string().datetime(),
 reason:z.enum(['polymorph','wild-shape','rage','armor','verbal']),
 message:z.string(),messageEn:z.string(),
});
