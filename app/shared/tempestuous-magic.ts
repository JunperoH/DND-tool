import {selfConfusionMovementIssue,selfConfusionTurnIssue} from './self-confusion.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {activeConditions,cannotAct} from './conditions.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {sorceryBonusUsed} from './sorcerer-combat.js';
import {tempestuousChoiceSchema,type TempestuousChoice} from './tempestuous-state.js';
export const TEMPESTUOUS_MAGIC='storm-sorcery--tempestuous-magic--lvl1';
export function tempestuousIssue(character:CharacterRecord,combat:CombatState,level:number,castingTime:string):string|null{
 const confusion=selfConfusionMovementIssue(combat)??selfConfusionTurnIssue(combat,'bonus');if(confusion)return confusion;
 if(!ownsSorcererOriginFeature(character,'storm-sorcery',1,TEMPESTUOUS_MAGIC))return 'Requires Storm Sorcery and Tempestuous Magic';
 if(level<1)return 'A cantrip cannot trigger Tempestuous Magic';
 if(!combat.classState.ownTurn||cannotAct(character,combat)||sorceryBonusUsed(combat)||/bonus action/i.test(castingTime))return 'Requires your own turn and a separate available bonus action';
 if((['grappled','restrained','paralyzed','petrified','stunned','unconscious'] as const).some(c=>activeConditions(character,combat).has(c)))return 'Movement is prevented by a condition';
 return null;
}
export function applyTempestuousMagic(character:CharacterRecord,combat:CombatState,level:number,castingTime:string,input?:TempestuousChoice){
 if(!input)return undefined;
 const choice=tempestuousChoiceSchema.parse(input),issue=tempestuousIssue(character,combat,level,castingTime);
 if(issue)throw new CharacterRuntimeError(issue);
 combat.classState.attacks.bonusUsed=true;
 return choice;
}

export function finishTempestuousMagic(character:CharacterRecord,combat:CombatState,castId:string,input:TempestuousChoice){
 const window=combat.classState.sorcerer.tempestuousWindow,cast=combat.classState.spellCasts.find(c=>c.id===castId);
 if(!window||window.castId!==castId||window.turn!==combat.classState.turn||!cast||cast.tempestuous)throw new CharacterRuntimeError('This immediate post-cast movement is no longer available');
 const choice=applyTempestuousMagic(character,combat,cast.baseLevel,cast.effective.castingTime,{...input,timing:'after'})!;
 cast.tempestuous=choice;
 const {spellRolls,spellSaves,spellTwins,sorcerer,targetMark}=combat.classState;
 for(const record of [...spellRolls,...spellSaves,...spellTwins,...sorcerer.healing]){
  if(record.cast.id===castId)record.cast.tempestuous=choice;
 }
 if(targetMark?.cast.id===castId)targetMark.cast.tempestuous=choice;
 combat.classState.sorcerer.tempestuousWindow=undefined;
 return {name:'暴风魔法',nameEn:'Tempestuous Magic',summary:`紧接${cast.name}之后飞行${choice.feet}尺，${choice.route}；附赠动作，不引发借机攻击`,summaryEn:`Immediately after ${cast.nameEn}: flew ${choice.feet} ft, ${choice.route}; bonus action, no opportunity attacks`};
}
