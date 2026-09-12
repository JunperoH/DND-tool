import {z} from 'zod';

export const reincarnationBody=z.object({raceId:z.string().min(1).max(160),subraceId:z.string().min(1).max(160).nullable()});
export const reincarnationBodyChoice=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('roll'),roll:z.number().int().min(1).max(100).optional()}),
 z.object({kind:z.literal('dm'),body:reincarnationBody,ruling:z.string().trim().min(1).max(500)}),
]);
export const reincarnationSoulChoice=z.discriminatedUnion('returns',[
 z.object({returns:z.literal(false),reason:z.enum(['not-humanoid','soul-not-free','unwilling'])}),
 z.object({returns:z.literal(true),humanoid:z.literal(true).optional(),soulFree:z.literal(true),willing:z.literal(true),body:reincarnationBodyChoice}),
]);
const selectedBody=z.object({body:reincarnationBody,roll:z.number().int().min(1).max(100).nullable(),ruling:z.string().max(500).nullable()});
const eventBase=z.object({
 id:z.string().uuid(),windowId:z.string().uuid(),sourceId:z.string().uuid(),at:z.string().datetime(),turn:z.number().int().nonnegative(),
 cause:z.string().min(1).max(160),originalBody:reincarnationBody,humanoid:z.boolean().nullable(),
});
export const reincarnationEvent=z.discriminatedUnion('status',[
 eventBase.extend({status:z.literal('pending-soul')}),
 eventBase.extend({status:z.literal('failed'),reason:z.enum(['not-humanoid','soul-not-free','unwilling'])}),
 eventBase.extend({status:z.literal('pending-body'),selected:selectedBody}),
 eventBase.extend({status:z.literal('revived'),selected:selectedBody,hitPoints:z.number().int().positive(),maxHp:z.number().int().positive(),hpRuling:z.string().trim().min(1).max(500)}),
]);
export const reincarnationWindow=z.object({
 id:z.string().uuid(),sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60),
 repeat:z.enum(['once','within-minute']),triggered:z.number().int().nonnegative(),
});
export const reincarnationState=z.object({windows:z.array(reincarnationWindow).max(40),events:z.array(reincarnationEvent).max(100)});
export type ReincarnationState=z.infer<typeof reincarnationState>;
export type ReincarnationBody=z.infer<typeof reincarnationBody>;
