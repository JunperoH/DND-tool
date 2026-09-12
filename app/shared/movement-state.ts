import {z} from 'zod';
export const movementStateSchema=z.object({
 turn:z.number().int().positive(),spent:z.number().nonnegative(),
 dashes:z.array(z.string().uuid()).max(40),
 entries:z.array(z.object({id:z.string().uuid(),source:z.string().min(1).max(80),cost:z.number().nonnegative()})).max(200),
});
