import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState,RollRecord} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {activeConditions} from './conditions.js';
import {activeTrance,hasTrance} from './trance-order-state.js';
import {glimmerRecords} from './infiltrator-glimmer.js';
import {combineIncomingMode,incomingAttackContext,incomingAttackSelection} from './incoming-attack-state.js';

/** Keep all sources for the receipt; a prohibited advantage cannot cancel disadvantage. */
export function incomingAttackMode(c:CharacterRecord,combat:CombatState,context:z.infer<typeof incomingAttackContext>){
 const conditions=activeConditions(c,combat),advantageSources:string[]=[],disadvantageSources:string[]=[];
 if(context.otherMode==='advantage'||context.otherMode==='both')advantageSources.push('external');
 if(context.otherMode==='disadvantage'||context.otherMode==='both')disadvantageSources.push('external');
 for(const condition of ['blinded','paralyzed','petrified','restrained','stunned','unconscious'] as const)if(conditions.has(condition))advantageSources.push(condition);
 if(combat.classState.effects.reckless)advantageSources.push('reckless');
 if(conditions.has('prone')||conditions.has('unconscious'))(context.distance<=5?advantageSources:disadvantageSources).push('prone');
 if(conditions.has('invisible')&&!context.ignoreInvisibility)disadvantageSources.push('invisible');
 if(combat.classState.monk.dodge&&!conditions.has('incapacitated')&&!conditions.has('blinded')&&context.visibleAttacker)disadvantageSources.push('dodge');
 if(glimmerRecords(combat).some(r=>r.active&&r.target===context.attacker))disadvantageSources.push('glimmer');
 const trance=activeTrance(c,combat),advantage=advantageSources.length>0,disadvantage=disadvantageSources.length>0;
 const mode=combineIncomingMode(advantage,disadvantage,!!trance);
 const criticalOnHit=context.distance<=5&&(conditions.has('paralyzed')||conditions.has('unconscious')); 
 return {mode,criticalOnHit,advantageSources,disadvantageSources,...(trance?{tranceId:trance.id}:{})};
}
export function rollIncomingAttack(c:CharacterRecord,combat:CombatState,input:z.input<typeof incomingAttackSelection>,id:string,die:(sides:number)=>number){
 if(!hasTrance(c))throw new CharacterRuntimeError('This incoming attack roller requires the actual Trance of Order feature');
 if(c.life_status==='dead')throw new CharacterRuntimeError('A dead character cannot be attacked through this roller');
 const s=incomingAttackSelection.parse(input),context=incomingAttackContext.parse(s),plan=incomingAttackMode(c,combat,context),count=plan.mode==='normal'?1:2;
 const dice=s.rolls??Array.from({length:count},()=>die(20));
 if(dice.length!==count||dice.some(n=>!Number.isInteger(n)||n<1||n>20))throw new CharacterRuntimeError('Supply the required raw incoming attack dice');
 const natural=plan.mode==='disadvantage'?Math.min(...dice):Math.max(...dice),total=natural+s.modifier;
 const expression=plan.mode==='normal'?'1d20':plan.mode==='advantage'?'2d20kh1':'2d20kl1';
 const record:RollRecord={id,at:new Date().toISOString(),sourceActionId:'trance:incoming',target:c.name.slice(0,100),name:'对本人的攻击',nameEn:'Attack against you',kind:'attack',mode:plan.mode,manual:!!s.rolls,critical:natural===20,
 incomingAttack:{...context,...plan},formula:`${expression} ${s.modifier>=0?'+':'-'} ${Math.abs(s.modifier)}`,total,
 rows:[{name:s.attacker,nameEn:s.attacker,damageType:'',dice,bonus:s.modifier,total}]};
 combat.history=[record,...combat.history].slice(0,20);return record;
}
