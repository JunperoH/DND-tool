import {z} from 'zod';
const place=z.string().trim().min(1).max(160),weight=z.number().finite().nonnegative();
export const dimensionDoorChoice=z.object({
 to:place,feet:z.number().finite().min(0).max(1000),destinationPlane:place.optional(),
 destinationMethod:z.enum(['seen','visualized','distance-direction']),destinationOccupied:z.boolean(),carriedWeight:weight,
 companion:z.object({name:place,size:z.enum(['Tiny','Small','Medium','Large','Huge','Gargantuan']),feet:z.number().finite().min(0).max(5),willing:z.literal(true),gearWeight:weight,carryingCapacity:weight}).optional(),
 failureDice:z.array(z.number().int().min(1).max(6)).length(4).optional(),
});
export const dimensionDoorReceipt=dimensionDoorChoice.extend({plane:place.optional(),failed:z.boolean(),failureDice:z.array(z.number().int().min(1).max(6)).max(4),forceDamage:z.number().int().min(0).max(24),selfDamage:z.number().int().nonnegative().optional(),companionPending:z.boolean()});
