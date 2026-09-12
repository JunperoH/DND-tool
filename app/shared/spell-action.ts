import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {actionSourceAvailable,consumeSurgeAction,spendActionSource} from './surge-actions.js';
export type SpellActionChoice={actionSource?:'normal'|'surge';wildActionId?:string};
export function spellActionIssue(combat:CombatState,castingTime:string,choice:SpellActionChoice={},separate=false){
 const action=/^1 action$/i.test(castingTime.trim());
 if(choice.wildActionId&&choice.actionSource) return 'Choose only one action source';
 if(separate||!action)return choice.wildActionId||choice.actionSource?'This cast cannot use a separate action source':null;
 if(choice.wildActionId)return actionSourceAvailable(combat,{source:'normal',wildActionId:choice.wildActionId})?null:'The Wild Magic action is unavailable';
 if(!combat.classState.ownTurn)return 'An action spell requires your own turn or an immediate extra action';
 return actionSourceAvailable(combat,{source:choice.actionSource??'normal'})?null:'The selected action was already used or is unavailable';
}
export function spendSpellAction(combat:CombatState,castingTime:string,choice:SpellActionChoice,id:string,separate=false){
 const issue=spellActionIssue(combat,castingTime,choice,separate);if(issue)throw new CharacterRuntimeError(issue);
 if(separate||!/^1 action$/i.test(castingTime.trim()))return;
 if(choice.wildActionId)consumeSurgeAction(combat,choice.wildActionId,id,'spell');
 else spendActionSource(combat,{source:choice.actionSource??'normal'},id);
}

export const spellActionChoice=(value:string)=>value==='surge'?{actionSource:'surge' as const}:{wildActionId:value||undefined};
