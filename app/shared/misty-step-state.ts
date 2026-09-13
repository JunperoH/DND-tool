import {z} from 'zod';
const place=z.string().trim().min(1).max(160);
export const mistyStepChoice=z.object({to:place,feet:z.number().min(0).max(30),destinationPlane:place.optional(),visibleUnoccupied:z.literal(true)});
export const mistyStepReceipt=mistyStepChoice.extend({plane:place.optional()});
