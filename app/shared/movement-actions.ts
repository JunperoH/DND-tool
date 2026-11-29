import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {activeConditions,effectiveSelfEffects} from './conditions.js';
import {isSurprised} from './initiative.js';
import {selfConfusionMovementIssue} from './self-confusion.js';
import {grantMovementDash,spendMovement} from './movement-budget.js';
import {closeSurgeActions,spendActionSource} from './surge-actions.js';
import {movementSpeeds,hasMovementAthlete} from './movement-speeds.js';
export const dashSelection=z.object({ability:z.literal('ordinary-dash'),source:z.enum(['normal','surge']).default('normal'),wildActionId:z.string().uuid().optional()});
export const standSelection=z.object({ability:z.literal('stand-up'),canStand:z.literal(true)});
export function resolveDash(combat:CombatState,s:z.input<typeof dashSelection>,id:string){
 const choice=dashSelection.parse(s);
 if(!combat.classState.ownTurn&&!choice.wildActionId)throw new CharacterRuntimeError('Dash requires your turn or an immediate Wild Magic action');
 if(choice.wildActionId&&choice.source!=='normal')throw new CharacterRuntimeError('Choose only one action source');
 spendActionSource(combat,choice,id);grantMovementDash(combat,id);
 return {summary:'消耗所选动作疾走；本回合增加等于当前速度的移动额度',summaryEn:'Spent the selected action to Dash; gain additional movement equal to current speed this turn'};
}
export function standingCost(c:CharacterRecord,combat:CombatState){
 const speed=movementSpeeds(c,combat).walk;
 return {speed,cost:hasMovementAthlete(c,combat)?5:speed===null?null:Math.floor(speed/2)};
}
export function resolveStand(c:CharacterRecord,combat:CombatState,input:z.input<typeof standSelection>,id:string){
 standSelection.parse(input);
 const issue=selfConfusionMovementIssue(combat);
 if(!combat.classState.ownTurn||isSurprised(combat)||issue)throw new CharacterRuntimeError(issue??'Stand up on your own turn when not surprised');
 if(!activeConditions(c,combat).has('prone'))throw new CharacterRuntimeError('You are not prone');
 const {speed,cost}=standingCost(c,combat);if(speed===null||speed<=0||cost===null)throw new CharacterRuntimeError('Standing requires a known, positive speed');
 spendMovement(combat,{id,source:'stand-up',cost,speed});
 const active=new Set(effectiveSelfEffects(c,combat).filter(e=>e.conditions.includes('prone')).map(e=>e.id));
 combat.selfEffects=combat.selfEffects.flatMap(effect=>{
  if(!active.has(effect.id))return [effect];
  const conditions=effect.conditions.filter(condition=>condition!=='prone');
  return conditions.length||effect.kind!=='other'||effect.fromSpell||effect.alcoholIntoxication ? [{...effect,conditions}] : [];
 });
 closeSurgeActions(combat);
 return {summary:`消耗${cost}尺移动起身；其他状态保留`,summaryEn:`Spent ${cost} ft movement to stand up; other conditions remain`};
}
