import {bastionDice} from './bastion-law-state.js';
import {graveChoice} from './strength-grave-state.js';
import {z} from 'zod';
const place=z.string().trim().min(1).max(160),weight=z.number().finite().nonnegative();
export const dimensionDoorDefense=z.object({bastion:bastionDice.optional(),strengthGrave:graveChoice.optional(),external:z.object({source:place,confirmed:z.literal(true),resistant:z.boolean().default(false),vulnerable:z.boolean().default(false),immune:z.boolean().default(false)}).optional()});
export const dimensionDoorChoice=z.object({
 to:place,feet:z.number().finite().min(0).max(1000),destinationPlane:place.optional(),
 destinationMethod:z.enum(['seen','visualized','distance-direction']),destinationOccupied:z.boolean(),carriedWeight:weight,
 companion:z.object({name:place,size:z.enum(['Tiny','Small','Medium','Large','Huge','Gargantuan']),feet:z.number().finite().min(0).max(5),willing:z.literal(true),gearWeight:weight,carryingCapacity:weight}).optional(),
 defense:dimensionDoorDefense.optional(),
 failureDice:z.array(z.number().int().min(1).max(6)).length(4).optional(),
});
export const dimensionDoorCompanionResolution=z.object({id:z.string().uuid(),characterId:z.number().int().positive(),at:z.string().datetime(),plane:place,damage:z.number().int().nonnegative(),defense:dimensionDoorDefense.optional()});
export const dimensionDoorCompanionSelection=z.object({ability:z.literal('dimension-door-companion'),casterId:z.number().int().positive(),casterRevision:z.number().int().nonnegative(),castId:z.string().uuid(),plane:place,confirmed:z.literal(true),defense:dimensionDoorDefense.optional()});
export const dimensionDoorArrival=z.object({casterId:z.number().int().positive(),castId:z.string().uuid(),to:place,failed:z.boolean(),forceDamage:z.number().int().min(0).max(24),resolution:dimensionDoorCompanionResolution});
export const dimensionDoorSceneDamage=z.object({hpBefore:z.number().int().min(0).max(1000000),tempHpBefore:z.number().int().min(0).max(1000000),reduction:z.number().int().min(0).max(1000000).default(0),resistant:z.boolean().default(false),vulnerable:z.boolean().default(false),immune:z.boolean().default(false),defenseSource:place.optional(),concentration:z.object({saveTotal:z.number().int().min(-1000).max(1000).optional()}).optional()});
export const dimensionDoorSceneSelection=z.object({ability:z.literal('dimension-door-scene'),castId:z.string().uuid(),plane:place,damage:dimensionDoorSceneDamage.optional(),appliedInScene:z.literal(true)});
export const dimensionDoorSceneResolution=z.object({id:z.string().uuid(),at:z.string().datetime(),plane:place,damage:z.number().int().nonnegative(),hpAfter:z.number().int().nonnegative().optional(),tempHpAfter:z.number().int().nonnegative().optional(),evidence:dimensionDoorSceneDamage.optional(),concentration:z.enum(['none','maintained','ended']),concentrationDc:z.number().int().min(10).optional()});
export const dimensionDoorLegacyBinding=z.object({id:z.string().uuid(),at:z.string().datetime(),copyIds:z.array(z.number().int().positive()).min(1).max(1000)});
export const dimensionDoorMigrationSelection=z.object({ability:z.literal('dimension-door-migrate'),castId:z.string().uuid(),copies:z.array(z.object({characterId:z.number().int().positive(),revision:z.number().int().positive()})).min(1).max(1000),originalConfirmed:z.literal(true),unresolvedConfirmed:z.literal(true)});
export type DimensionDoorMigrationReview={castId:string;characterId:number;revision:number;claimedBy:number|null;eligible:boolean;copies:{characterId:number;revision:number;name:string;companion:string;to:string;failed:boolean;pending:boolean}[]};
export const dimensionDoorReceipt=dimensionDoorChoice.extend({plane:place.optional(),failed:z.boolean(),failureDice:z.array(z.number().int().min(1).max(6)).max(4),forceDamage:z.number().int().min(0).max(24),selfDamage:z.number().int().nonnegative().optional(),casterCharacterId:z.number().int().positive().optional(),legacyBinding:dimensionDoorLegacyBinding.optional(),companionPending:z.boolean(),companionResolution:dimensionDoorCompanionResolution.optional(),companionSceneResolution:dimensionDoorSceneResolution.optional()});
