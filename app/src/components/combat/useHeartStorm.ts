import {useState} from 'react';
import type {CharacterRecord} from '../../../shared/character-document';
import type {SpellDamageConversion} from '../../../shared/spell-transmutation-state';
import {readCombatState} from '../../../shared/combat';
import {HEART_STORM,stormTriggerTypes} from '../../../shared/heart-storm';
import {ownsSorcererOriginFeature} from '../../../shared/sorcerer-origin';
import {heartStormChoice} from '../../../shared/heart-storm-state';
export function useHeartStorm(character:CharacterRecord,spell:{spell_id:string;level?:number;damage_json?:string|null}|undefined,conversion?:SpellDamageConversion|null){
 const [enabled,setEnabled]=useState(false),[triggerType,setTriggerType]=useState<'lightning'|'thunder'>('lightning'),[damageType,setDamageType]=useState<'lightning'|'thunder'>('lightning'),[confirmed,setConfirmed]=useState(false),[targets,setTargets]=useState([{name:'',resistant:false,immune:false,vulnerable:false}]);
 const types=spell?stormTriggerTypes(spell,conversion):[],eligible=!!spell?.level&&types.length>0&&ownsSorcererOriginFeature(character,'storm-sorcery',6,HEART_STORM),trigger=types.length===1?types[0]:triggerType;
 const parsed=heartStormChoice.safeParse({triggerType:trigger,damageType,targets,visibleWithin10:confirmed});
 return {enabled,setEnabled,triggerType:trigger,setTriggerType,damageType,setDamageType,confirmed,setConfirmed,targets,setTargets,types,eligible,blocked:enabled&&(!eligible||!parsed.success),choice:enabled&&eligible&&parsed.success?parsed.data:undefined,last:readCombatState(character.combat_state_json).classState.spellCasts.find(c=>c.spellId===spell?.spell_id&&c.heartStorm)?.heartStorm};
}
