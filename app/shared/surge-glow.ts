import type {z} from 'zod';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {glowChoice,glowSelections} from './surge-glow-state.js';
export function createGlow(combat:CombatState,input:z.input<typeof glowChoice>,sourceId:string,id:string){
 const s=glowChoice.parse(input),state=combat.classState.sorcerer.surge??={records:[]},records=state.glows??[];
 const pending=records.filter(r=>r.seconds>0||r.targets.some(t=>t.blind||!t.synced)||combat.selfEffects.some(e=>e.id===`glow:${r.id}`));
 if(pending.length>=40)throw new CharacterRuntimeError('Resolve ongoing light and blindness records before another glow');
 state.glows=[{id,sourceId,seconds:60,includeSelf:s.includeSelf,targets:[]},...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
 return {summary:`发出30尺明亮光照一分钟；5尺内目标回合结束时目盲至其下一回合结束${s.includeSelf?'；DM裁定包含自身':''}`,summaryEn:`Bright light in a 30-ft radius for one minute; creatures ending their turns within 5 ft are blinded until their next turn ends${s.includeSelf?'; DM ruling includes yourself':''}`};
}
export function glowOwnTurnEnd(combat:CombatState){
 const glows=combat.classState.sorcerer.surge?.glows?.filter(r=>r.includeSelf&&r.seconds>0)??[];
 if(combat.selfEffects.length+glows.filter(r=>!combat.selfEffects.some(e=>e.id===`glow:${r.id}`)).length>40)throw new CharacterRuntimeError('Make room for triggered blindness before ending your turn');
 for(const r of glows){const existing=combat.selfEffects.find(e=>e.id===`glow:${r.id}`);if(existing){existing.expiry={boundary:'end-own-turn',remaining:1};continue;}
 combat.selfEffects.push({id:`glow:${r.id}`,name:'浪涌明亮光照造成的目盲',nameEn:'Blinded by surge bright light',kind:'other',fromSpell:false,conditions:['blinded'],expiry:{boundary:'end-own-turn',remaining:1}});}
}
export function nextGlowTargetTurn(combat: CombatState, name: string) {
 const key = name.trim().toLowerCase();
 const turns = (combat.classState.sorcerer.surge?.glows ?? []).flatMap(record =>
  record.targets.filter(target => target.name.toLowerCase() === key).map(target => target.lastTurn));
 return Math.max(0, ...turns) + 1;
}
export function resolveGlow(combat:CombatState,s:z.input<typeof glowSelections[number]>,selfName:string,id:string){
 const r=combat.classState.sorcerer.surge?.glows?.find(r=>r.id===s.id);if(!r)throw new CharacterRuntimeError('Choose an existing light record');
 if(s.name.toLowerCase()===selfName.toLowerCase())throw new CharacterRuntimeError('Your own turn and blindness are synchronized automatically');
 let target=r.targets.find(t=>t.name.toLowerCase()===s.name.toLowerCase());
 if(s.ability==='wild-surge-glow-sync'){
  if(!target||target.synced)throw new CharacterRuntimeError('This target state is already synchronized or unavailable');target.synced=true;
  return {summary:`${target.name}的${target.blind?'目盲':'目盲结束'}已在目标卡同步`,summaryEn:`${target.name}: ${target.blind?'blindness':'end of blindness'} synchronized on target sheet`};
 }
 const manual = combat.turnMode === 'manual';
 const turn = manual ? nextGlowTargetTurn(combat,s.name) : combat.classState.turn;
 if (manual) {
  if (s.targetTurn !== turn) throw new CharacterRuntimeError('Record the next confirmed turn ending of this creature');
 } else {
  if(combat.classState.ownTurn)throw new CharacterRuntimeError('Record an external creature ending its own turn, not during your turn');
  if(combat.classState.sorcerer.surge?.glows?.some(record=>record.targets.some(t=>t.name.toLowerCase()===s.name.toLowerCase()&&t.lastTurn===turn)))throw new CharacterRuntimeError('This creature turn ending was already recorded; advance the encounter to its next turn');
 }
 if(!target&&(r.seconds===0||s.feet>5))throw new CharacterRuntimeError('A new target must end its turn within 5 feet while the light is active');
 if(!target&&r.targets.length>=100)throw new CharacterRuntimeError('This glow already tracks 100 scene targets');
 const blind=r.seconds>0&&s.feet<=5&&!s.immune;
 // One actual creature turn ending resolves all overlapping glows on that creature.
 for(const record of combat.classState.sorcerer.surge?.glows??[]){
  const other=record.targets.find(t=>t.name.toLowerCase()===s.name.toLowerCase());
  if(other){other.feet=s.feet;other.lastTurn=turn;other.blind=record.seconds>0&&s.feet<=5&&!s.immune;other.immune=s.immune;other.synced=false;other.eventId=id;}
  else if(record.seconds>0&&s.feet<=5){if(record.targets.length>=100)throw new CharacterRuntimeError('An overlapping glow cannot record more targets');record.targets.push({name:s.name,feet:s.feet,lastTurn:turn,blind:!s.immune,immune:s.immune,synced:false,eventId:id});}
 }
 target=r.targets.find(t=>t.name.toLowerCase()===s.name.toLowerCase());
 return {summary:`${s.name}回合结束，距离${s.feet}尺：${blind?'目盲至其下一回合结束':s.immune?'免疫目盲':'此前目盲已结束，未再次触发'}`,summaryEn:`${s.name} ended its turn at ${s.feet} ft: ${target?.blind?'blinded until its next turn ends':s.immune?'immune to blindness':'previous blindness ended; no new trigger'}`};
}
