import {z} from 'zod';
export const surgeActions=z.array(z.object({
 sourceId:z.string().uuid(),turn:z.number().int().min(1),
 expired:z.boolean(),used:z.object({id:z.string().uuid(),kind:z.enum(['spell','attack','other'])}).nullable(),
})).max(40);
