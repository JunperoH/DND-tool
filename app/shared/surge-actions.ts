import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
export function grantSurgeAction(combat:CombatState,sourceId:string){
 const state=combat.classState.sorcerer.surge??={records:[]};
 const records=state.actions??[],pending=records.filter(r=>!r.used&&!r.expired&&r.turn===combat.classState.turn);
 if(records.some(r=>r.sourceId===sourceId))throw new CharacterRuntimeError('This surge action was already granted');
 if(pending.length>=40)throw new CharacterRuntimeError('Resolve pending surge actions first');
 state.actions=[{sourceId,turn:combat.classState.turn,expired:false,used:null},...pending,...records.filter(r=>!pending.includes(r))].slice(0,40);
}
export function consumeSurgeAction(combat:CombatState,sourceId:string,id:string,kind:'spell'|'attack'|'other'){
 const record=combat.classState.sorcerer.surge?.actions?.find(r=>r.sourceId===sourceId);
 if(!record||record.expired||record.used||record.turn!==combat.classState.turn)throw new CharacterRuntimeError('This immediate surge action is unavailable');
 record.used={id,kind};
}
/** Another action closes an unused immediate opportunity; bookkeeping does not. */
export function closeSurgeActions(combat:CombatState,except?:string){
 for(const record of combat.classState.sorcerer.surge?.actions??[])if(!record.used&&record.sourceId!==except)record.expired=true;
}

export const availableSurgeActions=(combat:CombatState)=>(combat.classState.sorcerer.surge?.actions??[]).filter(r=>!r.expired&&!r.used&&r.turn===combat.classState.turn);
export function isSurgeAttack(combat:CombatState,sequenceId:string|undefined){
 return !!sequenceId&&combat.classState.attacks.action?.id===sequenceId&&!combat.classState.attacks.action.expired&&(combat.classState.sorcerer.surge?.actions??[]).some(r=>r.turn===combat.classState.turn&&r.used?.kind==='attack'&&r.used.id===sequenceId);
}

export function actionSourceAvailable(combat:CombatState,choice:{source:'normal'|'surge';wildActionId?:string}){
 return choice.wildActionId?availableSurgeActions(combat).some(r=>r.sourceId===choice.wildActionId):choice.source==='normal'?!combat.classState.attacks.normalUsed:combat.classState.attacks.surgeAvailable;
}
export function spendActionSource(combat:CombatState,choice:{source:'normal'|'surge';wildActionId?:string},id:string){
 if(!actionSourceAvailable(combat,choice))throw new CharacterRuntimeError('The selected action is unavailable');
 if(choice.wildActionId)consumeSurgeAction(combat,choice.wildActionId,id,'other');
 else if(choice.source==='normal')combat.classState.attacks.normalUsed=true;
 else combat.classState.attacks.surgeAvailable=false;
}
