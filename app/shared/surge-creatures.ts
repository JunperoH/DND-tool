import {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';

export const surgeCreatureKind=(roll:number)=>roll===5||roll===6?'modron':roll===47||roll===48?'unicorn':null;
export const surgeCreatureChoice=z.object({
 creature:z.string().trim().min(1).max(160),location:z.string().trim().min(1).max(160),
 feet:z.number().min(0).max(5),dmControlled:z.literal(true),placedInScene:z.literal(true),
 unoccupied:z.boolean(),
});
export const surgeCreatureRecord=z.object({
 id:z.string().uuid(),sourceId:z.string().uuid(),at:z.string().datetime(),kind:z.enum(['modron','unicorn','flumph']),fearSource:z.string().max(160).optional(),
 creature:z.string().min(1).max(160),location:z.string().min(1).max(160),feet:z.number().min(0).max(60),
 seconds:z.number().int().min(0).max(60),departure:z.object({id:z.string().uuid(),at:z.string().datetime()}).optional(),
}).refine(r=>r.kind==='flumph'?!!r.fearSource:r.feet<=5&&!r.fearSource,{message:'Creature range and fear must match the surge kind'});
export const surgeCreatureDepart=z.object({ability:z.literal('wild-surge-creature-departed'),id:z.string().uuid(),removedFromScene:z.literal(true)});

/** These creatures are controlled by the DM, not commanded using the sorcerer's actions. */
export function createSurgeCreature(combat:CombatState,roll:number,choice:z.input<typeof surgeCreatureChoice>,sourceId:string,id:string){
 const kind=surgeCreatureKind(roll),s=surgeCreatureChoice.parse(choice);
 if(!kind)throw new CharacterRuntimeError('This surge does not create a modron or unicorn');
 if(kind==='modron'&&!s.unoccupied)throw new CharacterRuntimeError('The modron must appear in an unoccupied space');
 const state=combat.classState.sorcerer.surge??={records:[]},records=state.creatures??[];
 const pending=records.filter(r=>r.seconds>0||!r.departure);
 if(pending.length>=40)throw new CharacterRuntimeError('Resolve pending creature departures before creating another');
 state.creatures=[surgeCreatureRecord.parse({id,sourceId,at:new Date().toISOString(),kind,creature:s.creature,location:s.location,feet:s.feet,seconds:60}),...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
 return {summary:`浪涌：${kind==='modron'?'魔冢':'独角兽'}（${s.creature}）出现在${s.location}，距离${s.feet}尺；由DM控制，1分钟后消失`,summaryEn:`Surge: ${kind} (${s.creature}) appears at ${s.location}, ${s.feet} ft away; DM-controlled, disappears in one minute`};
}

export function recordSurgeCreatureDeparture(combat:CombatState,input:z.input<typeof surgeCreatureDepart>,id:string){
 const s=surgeCreatureDepart.parse(input),record=combat.classState.sorcerer.surge?.creatures?.find(r=>r.id===s.id);
 if(!record||record.seconds>0||record.departure)throw new CharacterRuntimeError('Choose a timed-out creature whose disappearance is not yet recorded');
 record.departure={id,at:new Date().toISOString()};
 return {summary:`${record.creature}已在场景中消失`,summaryEn:`${record.creature} has disappeared from the scene`};
}

export const flumphCountSelection=z.object({ability:z.literal('wild-surge-flumph-count'),id:z.string().uuid(),roll:z.number().int().min(1).max(6).optional()});
export const flumphChoice=z.object({creatures:z.array(surgeCreatureChoice.extend({feet:z.number().min(0).max(60),unoccupied:z.literal(true)})).min(1).max(6),frightenedOfCaster:z.literal(true)});
export function createSurgeFlumphs(combat:CombatState,choice:z.input<typeof flumphChoice>,count:number|undefined,sourceId:string,id:string,caster:string){
 const s=flumphChoice.parse(choice);
 if(count===undefined||s.creatures.length!==count)throw new CharacterRuntimeError('Place exactly the recorded 1d6 flumphs');
 if(new Set(s.creatures.map(c=>c.creature.toLocaleLowerCase())).size!==count)throw new CharacterRuntimeError('Use a distinct token for each flumph');
 const state=combat.classState.sorcerer.surge??={records:[]},records=state.creatures??[],pending=records.filter(r=>r.seconds>0||!r.departure);
 if(pending.length+count>40)throw new CharacterRuntimeError('Resolve pending creature departures before placing this group');
 const at=new Date().toISOString();
 const created=s.creatures.map((c,i)=>surgeCreatureRecord.parse({id:i===0?id:crypto.randomUUID(),sourceId,at,kind:'flumph',fearSource:caster,creature:c.creature,location:c.location,feet:c.feet,seconds:60}));
 state.creatures=[...created,...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
 return {summary:`浪涌：${count}只气孢出现于60尺内，由DM控制且恐惧你，1分钟后消失`,summaryEn:`Surge: ${count} flumphs appear within 60 ft, controlled by the DM and frightened of you; disappear in one minute`};
}
