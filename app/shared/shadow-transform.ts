import {recordLocalTeleport} from './planar-teleport.js';
import {recordAerialLocation} from './surge-aerial-state.js';
import {levitatePassageCost} from './levitate-movement.js';
import {selfConfusionMovementIssue,selfConfusionTurnIssue} from './self-confusion.js';
import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import {DAMAGE_TYPES,type CombatState} from './combat.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {activeConditions,cannotAct} from './conditions.js';
import {sorceryBonusUsed,SORCERY_POINTS} from './sorcerer-combat.js';
import {shadowTransformSelections} from './shadow-transform-state.js';
import {spendMovement} from './movement-budget.js';


export const UMBRAL_RESISTANCES=DAMAGE_TYPES.filter(type=>type!=='force'&&type!=='radiant'&&type!=='healing');
export const SHADOW_WALK='shadow-magic--shadow-walk--lvl14',UMBRAL_FORM='shadow-magic--umbral-form--lvl18';
export const hasShadowWalk=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'shadow-magic',14,SHADOW_WALK);
export const hasUmbral=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'shadow-magic',18,UMBRAL_FORM);
export function activeUmbral(c:CharacterRecord,combat:CombatState){const form=combat.classState.sorcerer.umbral;return !!form&&!form.ended&&form.remaining>0&&hasUmbral(c)&&!cannotAct(c,combat);}
const schema=z.discriminatedUnion('ability',shadowTransformSelections);
export type ShadowTransformSelection=z.input<typeof schema>;
export const isShadowTransformSelection=(s:{ability:string}):s is ShadowTransformSelection=>shadowTransformSelections.some(v=>v.shape.ability.value===s.ability);
export function resolveShadowTransform(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:ShadowTransformSelection,id:string){
 const s=schema.parse(input),form=combat.classState.sorcerer.umbral,at=new Date().toISOString();
 const result=(summary:string,summaryEn:string,runtime=current)=>({runtime,name:s.ability==='shadow-walk'?'幽影漫步':'幽暗形态',nameEn:s.ability==='shadow-walk'?'Shadow Walk':'Umbral Form',summary,summaryEn});
 if(s.ability==='umbral-position'){if(!form)throw new CharacterRuntimeError('No Umbral Form position record');form.insideObject=s.insideObject;return result('已按实际位置更新是否处于物体内','Updated whether you are inside an object from actual position');}
 if(s.ability==='umbral-time')throw new CharacterRuntimeError('Use the shared elapsed-time dispatcher');
 if(!combat.classState.ownTurn||cannotAct(c,combat)||current.currentHp<=0)throw new CharacterRuntimeError('This movement or transformation requires your own turn and ability to act');
 if(s.ability==='umbral-move'){
  const issue=selfConfusionMovementIssue(combat);if(issue)throw new CharacterRuntimeError(issue);
  if(!activeUmbral(c,combat)||!form)throw new CharacterRuntimeError('An active Umbral Form is required');
  const conditions=activeConditions(c,combat);if(conditions.has('grappled')||conditions.has('restrained'))throw new CharacterRuntimeError('Your movement is currently prevented');
  const {cost,speed}=levitatePassageCost(c,combat,s.feet,true,s.fixedSupport,s.walkingSpeed);
  spendMovement(combat,{id,source:'umbral',cost,speed});recordAerialLocation(combat,s.route);
  form.move={id,at,feet:s.feet,cost,route:s.route};form.insideObject=s.endsInsideObject;
  return result(`穿过生物／物体${s.feet}尺，消耗${cost}尺移动：${s.route}；${s.endsInsideObject?'仍在物体内':'已到物体外'}`,`Moved through creatures/objects ${s.feet} ft, costing ${cost} ft movement: ${s.route}; ${s.endsInsideObject?'still inside an object':'outside objects'}`);
 }
 const confusion=selfConfusionTurnIssue(combat,'bonus');if(confusion)throw new CharacterRuntimeError(confusion);
 if(sorceryBonusUsed(combat))throw new CharacterRuntimeError('An available bonus action is required');
 if(s.ability==='shadow-walk'){
  if(!hasShadowWalk(c))throw new CharacterRuntimeError('Shadow Walk requires Shadow Magic level 14');
  const plane=recordLocalTeleport(combat,s.to,id,s.destinationPlane);
  combat.classState.sorcerer.shadowWalk={plane,id,at,from:s.from,to:s.to,feet:s.feet,originLight:s.originLight,destinationLight:s.destinationLight};
  if(form)form.insideObject=false;
  combat.classState.attacks.bonusUsed=true;
  return result(`附赠动作：从${s.from}传送至${s.to}，${s.feet}尺；两端为微光或黑暗，落点可见且未占据`,`Bonus action: teleport ${s.feet} ft from ${s.from} to ${s.to}; both in dim light or darkness, destination visible and unoccupied`);
 }
 if(!hasUmbral(c))throw new CharacterRuntimeError('Umbral Form requires Shadow Magic level 18');
 let runtime=current;
 if(s.manifest){runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:6});combat.classState.sorcerer.umbral={id,at,remaining:60,insideObject:form?.insideObject??false,ended:null};}
 else{if(!form||form.ended||!form.remaining)throw new CharacterRuntimeError('No active Umbral Form to dismiss');form.ended='dismissed';form.remaining=0;}
 combat.classState.attacks.bonusUsed=true;
 return result(s.manifest?'附赠动作消耗6术法点，进入幽暗形态，持续1分钟':'以附赠动作解除幽暗形态',s.manifest?'Bonus action, 6 SP: entered Umbral Form for 1 minute':'Dismissed Umbral Form as a bonus action',runtime);
}
