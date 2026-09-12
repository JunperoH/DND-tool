import {z} from 'zod';
import {reincarnationSoulChoice} from './reincarnation-state.js';
const ids=z.array(z.string().min(1).max(160)).max(200);
const scores=z.object({str:z.number().int().positive(),dex:z.number().int().positive(),con:z.number().int().positive(),int:z.number().int().positive(),wis:z.number().int().positive(),cha:z.number().int().positive()});
export const reincarnationSourceReview=z.object({confirmed:z.literal(true),skills:ids,tools:ids,languages:ids,spells:ids,sharedSpells:z.array(z.object({spellId:z.string().min(1),classId:z.string().min(1).nullable(),prepared:z.boolean()})).max(200).optional(),legacyBaseScores:scores.optional()});
const option=z.object({choiceId:z.string().min(1),optionType:z.string().min(1),optionId:z.string().min(1),ownerType:z.string().min(1),ownerId:z.string().min(1)});
export const reincarnationPreviewInput=z.object({eventId:z.string().uuid(),review:reincarnationSourceReview.optional(),choices:z.array(option).max(100).default([])});
const command={requestId:z.string().uuid(),expectedRevision:z.number().int().nonnegative(),eventId:z.string().uuid()};
export const reincarnationAction=z.discriminatedUnion('type',[
 z.object({...command,type:z.literal('soul'),choice:reincarnationSoulChoice}),
 z.object({...command,type:z.literal('finish'),review:reincarnationSourceReview.optional(),choices:z.array(option).max(100).default([]),hitPoints:z.number().int().positive(),hpRuling:z.string().trim().min(1).max(500)}),
]);
export type ReincarnationAction=z.infer<typeof reincarnationAction>;
export type ReincarnationReview=z.infer<typeof reincarnationSourceReview>;
export type ReincarnationPreviewSelection=z.infer<typeof reincarnationPreviewInput>;
export interface ReincarnationSources{
 revision:number;
 known:Record<'skills'|'tools'|'languages'|'spells',string[]>;
 uncertain:Record<'skills'|'tools'|'languages'|'spells',string[]>;
 removedSpells:string[];
 sharedSpells:Array<{spellId:string;classIds:string[];level:number}>;
 ready:boolean;
}
export interface ReincarnationPreview{
 revision:number;eventId:string;ready:boolean;
 source:Omit<ReincarnationSources,'revision'>;
 missing:import('../src/engine/types.js').RuleChoiceData[];
 groups:import('../src/engine/types.js').RuleChoiceData[];
 snapshot:import('./computed-character.js').ComputedCharacterSnapshot;
 body:import('./reincarnation-state.js').ReincarnationBody;
 maxHp:number;
 featIssues:Array<{featId:string;name:string;nameEn:string;prerequisite:string;prerequisiteEn:string}>;
}
