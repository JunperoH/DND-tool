import {z} from 'zod';
export const incomingAttackContext=z.object({
 attacker:z.string().trim().min(1).max(100), modifier:z.number().int().min(-1000).max(1000),
 otherMode:z.enum(['normal','advantage','disadvantage','both']).default('normal'),
 distance:z.number().min(0).max(100000), visibleAttacker:z.boolean().default(false), ignoreInvisibility:z.boolean().default(false),
});
export const incomingAttackSelection=incomingAttackContext.extend({ability:z.literal('trance-incoming'),rolls:z.array(z.number().int().min(1).max(20)).min(1).max(2).optional()});
export const incomingAttackEvidence=incomingAttackContext.extend({criticalOnHit:z.boolean(),tranceId:z.string().uuid().optional(),advantageSources:z.array(z.string().max(100)).max(30),disadvantageSources:z.array(z.string().max(100)).max(30)});

export function combineIncomingMode(advantage:boolean,disadvantage:boolean,preventAdvantage:boolean):'normal'|'advantage'|'disadvantage'{
 const allowed=advantage&&!preventAdvantage;
 return allowed===disadvantage?'normal':allowed?'advantage':'disadvantage';
}
