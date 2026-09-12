import {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {activeHaste,hasteLethargy,hasteRecordSchema,endHaste} from './haste-state.js';
export const receiveHasteSchema=z.object({castId:z.string().uuid().optional(),caster:z.string().trim().min(1).max(100),remainingSeconds:z.number().int().min(1).max(120),extended:z.boolean().default(false),willingSelfAndSpellResolved:z.literal(true),concentrationMaintained:z.literal(true)});
export function receiveHaste(combat:CombatState,input:z.input<typeof receiveHasteSchema>,id:string){
 const s=receiveHasteSchema.parse(input),records=combat.classState.haste??[];
 if(records.some(e=>e.id===id))throw new CharacterRuntimeError('This Haste receipt already exists');
 let maximum=s.extended?120:60;
 if(s.castId){
  const cast=combat.classState.spellCasts.find(c=>c.id===s.castId);
  if(!cast||cast.spellId!=='haste'||combat.concentrationCastId!==cast.id)throw new CharacterRuntimeError('Choose your actual Haste casting with concentration still active');
  if(records.some(e=>e.castId===cast.id))throw new CharacterRuntimeError('This casting has already been recorded on yourself');
  maximum=(cast.metamagic==='extended'?120:60)-combat.concentrationElapsedSeconds;
 }
 if(s.remainingSeconds>maximum)throw new CharacterRuntimeError('Remaining time exceeds this Haste casting');
 const retained=records.filter(e=>e.seconds>0||e.lethargy||e.castId&&combat.classState.spellCasts.some(c=>c.id===e.castId));
 if(retained.length>=40)throw new CharacterRuntimeError('Resolve existing Haste effects before recording another');
 const record=hasteRecordSchema.parse({id,castId:s.castId,caster:s.caster,seconds:s.remainingSeconds,initialSeconds:s.remainingSeconds});
 combat.classState.haste=[record,...retained];return record;
}
export function endRecordedHaste(combat:CombatState,id:string,reason:'dispelled'|'concentration-ended'){
 const record=combat.classState.haste?.find(e=>e.id===id);
 if(!record||record.seconds<=0)throw new CharacterRuntimeError('Choose an active Haste effect');
 endHaste(combat,record,reason);
}
export function hasteActionAvailable(combat:CombatState){return combat.classState.ownTurn&&activeHaste(combat)&&!hasteLethargy(combat)&&!combat.classState.attacks.hasteUsed;}
/** Every allowed Haste action must consume this same once-per-turn allowance. */
export function consumeHasteAction(combat:CombatState){
 if(!hasteActionAvailable(combat))throw new CharacterRuntimeError('An active Haste effect and its unused own-turn action are required');
 combat.classState.attacks.hasteUsed=true;
}
