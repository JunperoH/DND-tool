import {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {creatureSizes,type CreatureSize} from './creature-size.js';
import {localTeleportPlane} from './planar-teleport.js';
const place=z.string().trim().min(1).max(160),weight=z.number().finite().nonnegative();
export const dimensionDoorChoice=z.object({
 to:place,feet:z.number().finite().min(0).max(1000),destinationPlane:place.optional(),
 destinationMethod:z.enum(['seen','visualized','distance-direction']),destinationOccupied:z.boolean(),carriedWeight:weight,
 companion:z.object({name:place,size:z.enum(creatureSizes),feet:z.number().finite().min(0).max(5),willing:z.literal(true),gearWeight:weight,carryingCapacity:weight}).optional(),
 failureDice:z.array(z.number().int().min(1).max(6)).length(4).optional(),
});
export type DimensionDoorContext={rangeFeet:500|1000;casterSize:CreatureSize;carryingCapacity:number};
/** Builds a casting outcome. Payment, damage and relocation belong to the caller's transaction. */
export function planDimensionDoor(combat:CombatState,input:z.input<typeof dimensionDoorChoice>,context:DimensionDoorContext,die:(sides:number)=>number){
 const choice=dimensionDoorChoice.parse(input);
 if(![500,1000].includes(context.rangeFeet)||!Number.isFinite(context.carryingCapacity)||context.carryingCapacity<0||!creatureSizes.includes(context.casterSize))throw new CharacterRuntimeError('Resolve caster range, size and carrying capacity first');
 if(choice.feet>context.rangeFeet)throw new CharacterRuntimeError('Dimension Door destination exceeds this casting range');
 if(choice.carriedWeight>context.carryingCapacity)throw new CharacterRuntimeError('Objects exceed your carrying capacity');
 if(choice.companion){
  if(creatureSizes.indexOf(choice.companion.size)>creatureSizes.indexOf(context.casterSize))throw new CharacterRuntimeError('The companion must be your size or smaller');
  if(choice.companion.gearWeight>choice.companion.carryingCapacity)throw new CharacterRuntimeError('The companion exceeds its carrying capacity');
 }
 const plane=localTeleportPlane(combat,choice.destinationPlane);
 if(!choice.destinationOccupied&&choice.failureDice)throw new CharacterRuntimeError('An unoccupied destination does not deal failure damage');
 const failureDice=choice.destinationOccupied?choice.failureDice??Array.from({length:4},()=>z.number().int().min(1).max(6).parse(die(6))):[];
 return {...choice,plane,failed:choice.destinationOccupied,failureDice,forceDamage:failureDice.reduce((a,b)=>a+b,0)};
}
