import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import {readCombatState} from '../../../shared/combat';
export function useMistyStep(c:CharacterRecord,spellId?:string){
 const plane=readCombatState(c.combat_state_json).classState.sorcerer.surge?.planarPosition?.plane;
 const [to,setTo]=useState(''),[feet,setFeet]=useState('30'),[confirmedFor,setConfirmedFor]=useState<string>();
 const confirmed=!!plane&&confirmedFor===plane,setConfirmed=(value:boolean)=>setConfirmedFor(value?plane:undefined);
 const active=spellId==='misty-step'&&!!plane;
 const blocked=active&&(!to.trim()||!feet.trim()||!Number.isFinite(Number(feet))||Number(feet)<0||Number(feet)>30||!confirmed);
 return {active,plane,to,setTo,feet,setFeet,confirmed,setConfirmed,blocked,choice:active&&!blocked?{to,feet:Number(feet),destinationPlane:plane,visibleUnoccupied:true as const}:undefined};
}
