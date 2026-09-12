import {z} from 'zod';
import type {CharacterRecord} from './character-document.js';
import type {CombatState,RollRecord} from './combat.js';
import {CharacterRuntimeError,applyCharacterRuntimeAction,type CharacterRuntimeState} from './character-runtime.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {cannotAct} from './conditions.js';
import {SORCERY_POINTS} from './sorcerer-combat.js';
import {bastionCreate,bastionDice} from './bastion-law-state.js';
export const BASTION_LAW='clockwork-soul--bastion-of-law--lvl6';
export function createBastion(c:CharacterRecord,current:CharacterRuntimeState,combat:CombatState,input:z.input<typeof bastionCreate>,id:string){
 const s=bastionCreate.parse(input);
 if(!ownsSorcererOriginFeature(c,'clockwork-soul',6,BASTION_LAW)||!combat.classState.ownTurn||cannotAct(c,combat)||current.currentHp<=0)throw new CharacterRuntimeError('Bastion of Law requires Clockwork Soul level 6, your turn and ability to act');
 if(s.target==='other'&&!s.visible)throw new CharacterRuntimeError('You must be able to see the other creature');
 const attacks=combat.classState.attacks;
 if(s.source==='normal'?attacks.normalUsed:!attacks.surgeAvailable)throw new CharacterRuntimeError('An available action is required');
 const runtime=applyCharacterRuntimeAction(current,{type:'useFeatureResource',resourceId:SORCERY_POINTS,amount:s.points});
 combat.classState.sorcerer.bastion={id,at:new Date().toISOString(),target:s.target,name:s.name,remaining:s.points,points:s.points};
 if(s.source==='normal')attacks.normalUsed=true;else attacks.surgeAvailable=false;
 return runtime;
}
export function spendBastion(combat:CombatState,input:z.input<typeof bastionDice>,target:'self'|'other',id:string,die:(n:number)=>number){
 const s=bastionDice.parse(input),ward=combat.classState.sorcerer.bastion;
 if(!ward||ward.id!==s.wardId||ward.target!==target||ward.remaining<s.count)throw new CharacterRuntimeError('The ward or its remaining dice are unavailable');
 if(s.rolls&&s.rolls.length!==s.count)throw new CharacterRuntimeError('Enter one d8 result for each expended die');
 const dice=s.rolls??Array.from({length:s.count},()=>die(8));
 if(dice.some(v=>!Number.isInteger(v)||v<1||v>8))throw new CharacterRuntimeError('Invalid d8 result');
 const total=dice.reduce((a,b)=>a+b,0);ward.remaining-=s.count;ward.last={id,dice,total};
 const record:RollRecord={id:`${id}:bastion`,at:new Date().toISOString(),name:'律法壁垒',nameEn:'Bastion of Law',kind:'damage',purpose:'reduction',mode:'normal',critical:false,manual:!!s.rolls,formula:`${s.count}d8`,total,rows:[{name:ward.name,nameEn:ward.name,damageType:'',dice,bonus:0,total}]};
 combat.history=[record,...combat.history].slice(0,20);
 return total;
}
