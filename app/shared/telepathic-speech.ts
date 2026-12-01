import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {ownsSorcererOriginFeature} from './sorcerer-origin.js';
import {classLevel,combatAbilityModifier} from './combat-character.js';
import {cannotAct} from './conditions.js';
import {sorceryBonusUsed} from './sorcerer-combat.js';
import {speechSchema,type SpeechSelection} from './telepathic-speech-state.js';
export const hasSpeech=(c:CharacterRecord)=>ownsSorcererOriginFeature(c,'aberrant-mind',1,'aberrant-mind--telepathic-speech--lvl1');
export const speechMiles=(c:CharacterRecord)=>Math.max(1,combatAbilityModifier(c,'cha'));
export function speechAvailable(c:CharacterRecord,combat:CombatState){const s=combat.classState.sorcerer.speech;return !!s&&!s.ended&&s.remaining>0&&hasSpeech(c)&&!cannotAct(c,combat);}
export function resolveSpeech(c:CharacterRecord,combat:CombatState,input:SpeechSelection,id:string){
 const s=speechSchema.parse(input),previous=combat.classState.sorcerer.speech;let summary:string,summaryEn:string;
 if(s.ability==='telepathic-speech-time')throw new CharacterRuntimeError('Use shared game time');
 if(s.ability==='telepathic-speech'){
  if(!hasSpeech(c)||cannotAct(c,combat)||(c.current_hp??0)<=0||!combat.classState.ownTurn||sorceryBonusUsed(combat))throw new CharacterRuntimeError('Telepathic Speech requires Aberrant Mind level 1, your turn and an available bonus action');
  const remaining=classLevel(c,'sorcerer')*60;
  if(!s.atTable&&(!s.target||s.feet===undefined||!s.visibleCreature))throw new CharacterRuntimeError('Confirm a visible creature within 30 feet, or resolve the connection at the table');
  const target=s.atTable?null:s.target??null;
  combat.classState.sorcerer.speech={id,at:new Date().toISOString(),target,remaining,ended:null,distanceMiles:s.atTable||s.feet===undefined?null:s.feet/5280,checked:false,mutualLanguage:false,language:''};combat.classState.attacks.bonusUsed=true;
  const replaces=previous&&!previous.ended&&(!target||previous.target!==target);
  summary=`附赠动作：${target?`与${target}建立传心连接`:'建立传心连接，目标由桌上判定'}，持续${remaining/60}分钟，通信距离${speechMiles(c)}英里${replaces?'。旧连接结束':''}`;
  summaryEn=`Bonus action: linked ${target?`with ${target}`:'at the table'} for ${remaining/60} minutes, with a range of ${speechMiles(c)} miles${replaces?'. Previous link ended':''}`;
 }else{
  if(!previous?.target||!speechAvailable(c,combat))throw new CharacterRuntimeError('A tracked Telepathic Speech connection is required');
  if(s.mutualLanguage&&!s.language)throw new CharacterRuntimeError('Record the language(s) each listener understands');
  previous.distanceMiles=s.distanceMiles;previous.checked=true;previous.mutualLanguage=s.mutualLanguage;previous.language=s.language;
  const available=s.distanceMiles<=speechMiles(c)&&s.mutualLanguage;
  summary=available?`与${previous.target}的双向传心通信条件已确认：${s.language}`:'当前距离或语言条件不满足，连接仍按原时限持续';summaryEn=available?`Two-way telepathic communication with ${previous.target} confirmed: ${s.language}`:'Distance or language prevents communication; the connection retains its original duration';
 }
 return {name:'传心谈话',nameEn:'Telepathic Speech',summary,summaryEn};
}
