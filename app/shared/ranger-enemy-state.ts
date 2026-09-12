import { z } from 'zod';
export const ENEMY_TYPES = ['aberration','beast','celestial','construct','dragon','elemental','fey','fiend','giant','monstrosity','ooze','plant','undead'] as const;
export const enemyTypeLabels: Record<typeof ENEMY_TYPES[number] | 'humanoid', [string,string]> = {
 aberration:['异怪','Aberration'],beast:['野兽','Beast'],celestial:['天界生物','Celestial'],construct:['构装生物','Construct'],dragon:['龙','Dragon'],elemental:['元素生物','Elemental'],fey:['精类','Fey'],fiend:['邪魔','Fiend'],giant:['巨人','Giant'],monstrosity:['怪兽','Monstrosity'],ooze:['泥怪','Ooze'],plant:['植物','Plant'],undead:['不死生物','Undead'],humanoid:['人形生物','Humanoid'],
};
export const enemyLevelSchema=z.union([z.literal(1),z.literal(6),z.literal(14)]);
export const enemyChoiceSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('type'),type:z.enum(ENEMY_TYPES)}),
 z.object({kind:z.literal('humanoids'),races:z.tuple([z.string().trim().min(1).max(60),z.string().trim().min(1).max(60)])}),
]);
export const savedEnemySchema=z.object({id:z.string().uuid(),level:enemyLevelSchema,choice:enemyChoiceSchema,language:z.string().trim().max(80),speaks:z.boolean()});
export const rangerEnemyStateSchema=z.object({choices:z.array(savedEnemySchema).max(3).refine(rows=>new Set(rows.map(r=>r.level)).size===rows.length)}).default(()=>({choices:[]}));
export const enemyTargetSchema=z.object({target:z.string().trim().min(1).max(100),type:z.enum([...ENEMY_TYPES,'humanoid']),race:z.string().trim().max(60).optional(),confirmed:z.literal(true)});
export const enemyCheckChoiceSchema=enemyTargetSchema.extend({purpose:z.enum(['track','recall'])});
export const enemyEvidenceSchema=z.object({choiceId:z.string().uuid(),level:enemyLevelSchema,choice:enemyChoiceSchema,target:enemyTargetSchema,purpose:z.enum(['track','recall']).optional()});
export type EnemyChoice=z.infer<typeof enemyChoiceSchema>;
export type EnemyTarget=z.infer<typeof enemyTargetSchema>;
export type EnemyCheckChoice=z.infer<typeof enemyCheckChoiceSchema>;
export type EnemyEvidence=z.infer<typeof enemyEvidenceSchema>;
export type SavedEnemy=z.infer<typeof savedEnemySchema>;
export function enemyChoiceLabel(choice:EnemyChoice,zh:boolean){return choice.kind==='type'?enemyTypeLabels[choice.type][zh?0:1]:choice.races.join(' / ');}
