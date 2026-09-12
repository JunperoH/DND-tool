import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import {readCombatState} from '../../../shared/combat';
import {ownsSorcererOriginFeature} from '../../../shared/sorcerer-origin';
import {TEMPESTUOUS_MAGIC,tempestuousIssue} from '../../../shared/tempestuous-magic';
import {tempestuousChoiceSchema,type TempestuousChoice} from '../../../shared/tempestuous-state';
export function useTempestuousMagic(character:CharacterRecord,spellId:string|undefined,level:number,castingTime:string){
 const [enabled,setEnabled]=useState(false),[timing,setTiming]=useState<TempestuousChoice['timing']>('after'),[feet,setFeet]=useState('10'),[route,setRoute]=useState(''),[confirmed,setConfirmed]=useState(false);
 const combat=readCombatState(character.combat_state_json),eligible=level>0&&ownsSorcererOriginFeature(character,'storm-sorcery',1,TEMPESTUOUS_MAGIC);
 const input=tempestuousChoiceSchema.safeParse({timing,feet:Number(feet),route,movementAvailable:confirmed});
 const pending=combat.classState.sorcerer.tempestuousWindow;
 const pendingCast=pending?.turn===combat.classState.turn?combat.classState.spellCasts.find(c=>c.id===pending.castId&&c.spellId===spellId&&!c.tempestuous):undefined;
 const afterIssue=pendingCast?tempestuousIssue(character,combat,pendingCast.baseLevel,pendingCast.effective.castingTime):null;
 const issue=tempestuousIssue(character,combat,level,castingTime);
 return {pendingCast,afterIssue,afterChoice:input.success?input.data:undefined,enabled,setEnabled,timing,setTiming,feet,setFeet,route,setRoute,confirmed,setConfirmed,eligible,issue,blocked:enabled&&(!eligible||!!issue||!input.success),choice:enabled&&eligible&&input.success?input.data:undefined,last:combat.classState.spellCasts.find(c=>c.spellId===spellId&&c.tempestuous)?.tempestuous};
}
