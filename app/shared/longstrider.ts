import {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {longstriderSelections} from './longstrider-state.js';
const schema=z.discriminatedUnion('ability',longstriderSelections);
export function resolveLongstrider(combat:CombatState,input:z.input<typeof schema>,id:string){
 const s=schema.parse(input);
 if(s.ability==='longstrider-time')throw new CharacterRuntimeError('Use shared game time');
 const records=combat.classState.longstrider??[];
 if(s.ability==='longstrider-end'){
  const record=records.find(e=>e.id===s.id);if(!record||record.seconds===0)throw new CharacterRuntimeError('Choose an active Longstrider');
  record.seconds=0;record.ended='dispelled';return {summary:'大步奔行已驱散',summaryEn:'Longstrider dispelled'};
 }
 let duration=s.extended?7200:3600;
 if(s.castId){
  const cast=combat.classState.spellCasts.find(c=>c.id===s.castId);
  if(!cast||cast.spellId!=='longstrider')throw new CharacterRuntimeError('Choose a recorded Longstrider casting');
  if(records.some(e=>e.castId===s.castId))throw new CharacterRuntimeError('This casting has already been recorded on yourself');
  duration=cast.metamagic==='extended'?7200:3600;
 }
 if(s.remainingSeconds>duration)throw new CharacterRuntimeError('Remaining time exceeds this Longstrider duration');
 const retained=records.filter(e=>e.seconds>0||e.castId&&combat.classState.spellCasts.some(c=>c.id===e.castId));
 if(retained.length>=40)throw new CharacterRuntimeError('Resolve existing Longstrider records first');
 combat.classState.longstrider=[{id,castId:s.castId,caster:s.caster,seconds:s.remainingSeconds,initialSeconds:s.remainingSeconds},...retained];
 return {summary:`自身大步奔行：${s.caster}，剩余${s.remainingSeconds}秒；同名效果不叠加`,summaryEn:`Longstrider on self from ${s.caster}: ${s.remainingSeconds}s remaining; same spell does not stack`};
}
