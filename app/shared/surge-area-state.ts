import {z} from 'zod';
import {spellCastRecordSchema} from './spell-cast-state.js';
export const surgeAreaDefinitions={
 'grease':{level:1,seconds:60,range:'Self (10-foot square on the ground)'},
 'fog-cloud':{level:1,seconds:3600,range:'Self (20-foot-radius sphere)'},
 'confusion':{level:4,seconds:60,range:'Self (10-foot-radius sphere)'},
} as const;
export const surgeAreaSpell=(roll:number)=>roll===13||roll===14?'confusion':roll===19||roll===20?'grease':roll===63||roll===64?'fog-cloud':null;
export const surgeAreaChoice=z.object({location:z.string().trim().min(1).max(160),casterStandingInGrease:z.boolean().default(true)});
export const greaseSelfSchema=z.object({inside:z.boolean(),events:z.array(z.object({id:z.string().uuid(),kind:z.enum(['appeared','entered','turn-end']),turn:z.number().int().min(1),saveId:z.string().optional()})).max(40)});
export const surgeAreaRecord=z.object({greaseSelf:greaseSelfSchema.optional(),cast:spellCastRecordSchema,location:z.string().min(1).max(160),selfSaveDue:z.object({turn:z.number().int().min(0),saveId:z.string().min(1).max(160)}).optional(),selfTurn:z.number().int().min(0).optional(),selfTargetIndex:z.number().int().min(0).max(39).nullable().optional(),selfSave:z.object({id:z.string(),result:z.enum(['passed','failed','immune'])}).optional(),seconds:z.number().int().min(0).max(3600),rules:z.string().max(30000),rulesEn:z.string().max(30000),ending:z.object({id:z.string().uuid(),reason:z.enum(['wind','dispelled','other']),note:z.string().min(1).max(300)}).optional()});
export const surgeAreaEndSelection=z.object({ability:z.literal('wild-surge-area-ended'),castId:z.string().uuid(),reason:z.enum(['wind','dispelled','other']),windMph:z.number().min(10).optional(),note:z.string().trim().min(1).max(300),resolvedAtTable:z.literal(true)});
