import {z} from 'zod';
import {bastionDice} from './bastion-law-state.js';
import {graveChoice} from './strength-grave-state.js';
const target=z.object({name:z.string().trim().min(1).max(60),feet:z.number().min(0).max(30)});
export const surgeNecroticChoice=z.object({others:z.array(target).max(100),allCreaturesInRange:z.literal(true),roll:z.number().int().min(1).max(10).optional()});
const ownOptions=z.object({resistant:z.boolean().default(false),vulnerable:z.boolean().default(false),immune:z.boolean().default(false),bastion:bastionDice.optional(),strengthGrave:graveChoice.optional(),relentless:z.boolean().default(false),relentlessRoll:z.number().int().min(1).max(20).optional()});
export const surgeNecroticSelections=[
 z.object({ability:z.literal('wild-surge-necrotic-self-record'),id:z.string().uuid(),finalDamage:z.number().int().min(0).max(200000),note:z.string().trim().min(1).max(300),resolvedAtTable:z.literal(true)}),
 z.object({ability:z.literal('wild-surge-necrotic-self'),id:z.string().uuid(),options:ownOptions}),
 z.object({ability:z.literal('wild-surge-necrotic-target'),id:z.string().uuid(),index:z.number().int().min(0).max(99),finalDamage:z.number().int().min(0).max(100000),note:z.string().trim().max(300).default(''),appliedOnTarget:z.literal(true)}),
 z.object({ability:z.literal('wild-surge-necrotic-heal'),id:z.string().uuid()})
] as const;
export const surgeNecroticRecords=z.array(z.object({id:z.string().uuid(),sourceId:z.string().uuid(),roll:z.number().int().min(1).max(10),others:z.array(target.extend({damage:z.number().int().min(0).max(100000).nullable(),note:z.string().max(300)})).max(100),selfDamageNote:z.string().max(300).optional(),selfDamage:z.number().int().min(0).max(200000).nullable(),healing:z.object({total:z.number().int().min(0).max(10200000),restored:z.number().int().min(0),dead:z.boolean()}).nullable()})).max(40);
