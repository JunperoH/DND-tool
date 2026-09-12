import {z} from 'zod';
import type {CombatState} from './combat.js';
const timed=z.object({sourceId:z.string().uuid(),seconds:z.number().int().min(0).max(60)});
export const surgeManifestations=z.object({shouting:timed.optional(),butterflies:timed.optional(),music:timed.optional()});
export const manifestationLabels={
 shouting:['说话时必须高声喊叫','You must shout when you speak'],
 butterflies:['10尺内飘舞幻影蝴蝶和花瓣','Illusory butterflies and flower petals flutter within 10 ft of you'],
 music:['周围响起微弱空灵的音乐','Faint, ethereal music surrounds you'],
} as const;
export type Manifestation=keyof typeof manifestationLabels;
export function manifestationForRoll(roll:number):Manifestation|undefined{
 return roll===61||roll===62?'shouting':roll===79||roll===80?'butterflies':roll===97||roll===98?'music':undefined;
}
export function activeManifestations(combat:CombatState){
 const effects=combat.classState.sorcerer.surge?.manifestations;
 return (Object.keys(manifestationLabels) as Manifestation[]).flatMap(kind=>effects?.[kind]&&effects[kind]!.seconds>0?[{kind,...effects[kind]!}]:[]);
}
