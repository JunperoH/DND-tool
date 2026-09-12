import type {CombatState} from './combat.js';
import {isSpellEffect} from './conditions.js';
import {mirrorInstances} from './surge-mirror-state.js';

/** Known cast levels are authoritative; legacy images without a receipt require a level. */
export function cavalcadeSelfSpells(combat:CombatState){
 const effects=combat.selfEffects.filter(isSpellEffect).map(e=>({id:e.id,name:e.name,kind:'effect' as const,level:undefined as number|undefined}));
 const mirrors=mirrorInstances(combat).filter(m=>m.seconds>0&&m.duplicates>0&&!m.ended).map(m=>({
  id:`mirror:${m.castId}`,name:'Mirror Image',kind:'mirror' as const,
  level:m.castLevel??combat.classState.spellCasts.find(c=>c.id===m.castId&&c.spellId==='mirror-image')?.castLevel,
 }));
 return [...effects,...mirrors];
}
