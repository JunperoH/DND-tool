import {z} from 'zod';
import {recordAerialLocation} from './surge-aerial-state.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
const place=z.string().trim().min(1).max(160);
export const isAstralPlane=(plane:string)=>['astral','astral plane','星界'].includes(plane.trim().toLowerCase());
export const planarPositionSchema=z.object({plane:place,location:place.nullable(),eventId:z.string().uuid(),reason:z.enum(['astral-departure','astral-return','local-teleport'])});
export const astralChoice=z.object({plane:place,location:place,transportedInScene:z.literal(true),onOwnTurn:z.boolean().optional()});
export const astralRecord=z.object({id:z.string().uuid(),sourceId:z.string().uuid(),plane:place,location:place,ownEnds:z.number().int().min(0).max(2),returned:z.object({id:z.string().uuid(),location:place,originalOccupied:z.boolean()}).optional()});
export const astralReturn=z.object({ability:z.literal('wild-surge-astral-return'),id:z.string().uuid(),location:place,originalOccupied:z.boolean(),nearestUnoccupied:z.literal(true),returnedInScene:z.literal(true)});
export function createAstral(combat:CombatState,input:z.input<typeof astralChoice>,sourceId:string,id:string){
 const s=astralChoice.parse(input),state=combat.classState.sorcerer.surge??={records:[]},records=state.astral??[],pending=records.filter(r=>!r.returned);
 if(pending.length>=40)throw new CharacterRuntimeError('Resolve pending Astral return records first');
 if((state.planarPosition?isAstralPlane(state.planarPosition.plane):pending.some(r=>r.ownEnds>0))&&!isAstralPlane(s.plane))throw new CharacterRuntimeError('You are already in the Astral Plane; record Astral as the new origin plane');
 const ownTurn=combat.turnMode==='manual'?s.onOwnTurn??true:combat.classState.ownTurn;
 state.astral=[astralRecord.parse({id,sourceId,plane:s.plane,location:s.location,ownEnds:ownTurn?2:1}),...pending,...records.filter(r=>r.returned)].slice(0,40);
 state.planarPosition={plane:'Astral',location:null,eventId:id,reason:'astral-departure'};
 return {summary:`浪涌：从${s.plane}的${s.location}前往星界，下一自己回合结束返回`,summaryEn:`Surge: transported from ${s.location} on ${s.plane} to the Astral Plane until the end of your next turn`};
}
export function endAstralTurn(combat:CombatState){
 if(!combat.classState.ownTurn)return;
 for(const record of combat.classState.sorcerer.surge?.astral??[])if(record.ownEnds>0)record.ownEnds--;
}
export function recordAstralReturn(combat:CombatState,input:z.input<typeof astralReturn>,id:string){
 const s=astralReturn.parse(input),record=combat.classState.sorcerer.surge?.astral?.find(r=>r.id===s.id);
 if(!record||record.ownEnds>0||record.returned)throw new CharacterRuntimeError('Return is recorded only after the end of your next turn');
 if(!s.originalOccupied&&s.location!==record.location)throw new CharacterRuntimeError('Return to the original space when it is unoccupied');
 if(s.originalOccupied&&s.location===record.location)throw new CharacterRuntimeError('Choose the nearest unoccupied space when the original is occupied');
 record.returned={id,location:s.location,originalOccupied:s.originalOccupied};
 recordAerialLocation(combat,s.location);
 combat.classState.sorcerer.surge!.planarPosition={plane:isAstralPlane(record.plane)?'Astral':record.plane,location:s.location,eventId:id,reason:'astral-return'};
 return {summary:`已返回${record.plane}：${s.location}`,summaryEn:`Returned to ${s.location} on ${record.plane}`};
}
