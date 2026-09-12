import {selfConfusionActive} from './self-confusion.js';
import type {z} from 'zod';
import {confusionAppliedSelection,confusionTurnSelection,confusionTurnSchema} from './confusion-turn-state.js';
import type {SpellSaveSession} from './spell-save-state.js';
import {spellTargetEffectIssue} from './spell-save-state.js';
import type {CombatState,RollRecord} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
export function resolveConfusionTurn(combat:CombatState,session:SpellSaveSession,input:z.input<typeof confusionTurnSelection>|z.input<typeof confusionAppliedSelection>,id:string,die:(sides:number)=>number){
 const selection=input.ability==='spell-confusion-turn'?confusionTurnSelection.parse(input):confusionAppliedSelection.parse(input),target=session.targets[selection.index];
 if(session.cast.spellId!=='confusion'||!target)throw new CharacterRuntimeError('Choose a Confusion target');
 const turns=target.confusionTurns??=[];
 if(selection.ability==='spell-confusion-applied'){
  const record=turns.find(t=>t.id===selection.behaviorId);
  if(!record||record.applied)throw new CharacterRuntimeError('Choose an unresolved Confusion behavior');
  if(record.ownTurn!==undefined&&record.behavior==='attack'&&!record.strike?.damageId){
   if(selection.attackMiss&&record.strike?.attackId){
    if(record.strike.natural===20)throw new CharacterRuntimeError('A natural 20 cannot miss');
    record.strike.damageId=id;record.strike.outcome='miss';
   }else if(record.ownTurn===combat.classState.turn&&combat.classState.ownTurn&&selfConfusionActive(combat,session.cast.id))throw new CharacterRuntimeError('Resolve the designated Confusion attack before applying its behavior');
  }
  if(record.ownTurn!==undefined&&record.behavior==='wander'&&!record.movement&&record.ownTurn===combat.classState.turn&&combat.classState.ownTurn&&selfConfusionActive(combat,session.cast.id))throw new CharacterRuntimeError('Resolve your random-direction movement before applying its behavior');
  record.applied=true;return {summary:`${target.name}：困惑行为已落实`,summaryEn:`${target.name}: Confusion behavior applied`};
 }
 const area=combat.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='confusion'&&(a.selfTargetIndex??0)===selection.index);
 if(area&&(!combat.classState.ownTurn||area.selfTurn!==combat.classState.turn||turns.some(t=>t.ownTurn===combat.classState.turn)))throw new CharacterRuntimeError('Your Confusion behavior is rolled once at the start of your own turn');
 const last=target.saves.at(-1);
 if(!last||last.id!==selection.saveId||last.result!=='failed'||!last.applied||spellTargetEffectIssue(session,selection.index,combat))throw new CharacterRuntimeError('This target must still be affected by its current failed Confusion save');
 if(turns.some(t=>!t.applied))throw new CharacterRuntimeError('Resolve the previous behavior before starting another target turn');
 if(selection.targetTurn!==(turns.at(-1)?.targetTurn??0)+1)throw new CharacterRuntimeError('This target turn was already rolled or skipped');
 if(turns.length>=100)throw new CharacterRuntimeError('This Confusion behavior record is full');
 if(new Set(selection.candidates.map(n=>n.toLocaleLowerCase())).size!==selection.candidates.length)throw new CharacterRuntimeError('List each creature in reach once');
 const roll=selection.roll??die(10);
 if(roll!==1&&selection.direction!==undefined)throw new CharacterRuntimeError('Only behavior 1 rolls a direction');
 const direction=roll===1?selection.direction??die(8):null;
 const chosen=roll>=7&&roll<=8&&selection.candidates.length?(selection.candidates.length===1?0:die(selection.candidates.length)-1):null;
 const behavior=roll===1?'wander':roll<=6?'idle':roll<=8?(chosen===null?'idle':'attack'):'normal';
 const record=confusionTurnSchema.parse({id,at:new Date().toISOString(),saveId:last.id,ownTurn:area?combat.classState.turn:undefined,targetTurn:selection.targetTurn,roll,direction,candidates:selection.candidates,chosen,behavior,applied:false});
 turns.push(record);
 combat.history=[{id,at:record.at,name:`困惑行为 · ${target.name}`,nameEn:`Confusion behavior · ${target.name}`,kind:'damage',purpose:'check',mode:'normal',critical:false,manual:selection.roll!==undefined,formula:'1d10',total:roll,rows:[{name:'困惑d10',nameEn:'Confusion d10',damageType:'',dice:[roll],bonus:0,total:roll}]} satisfies RollRecord,...combat.history].slice(0,20);
 return {summary:`${target.name}：困惑d10=${roll}，请按回执落实本回合行为`,summaryEn:`${target.name}: Confusion d10=${roll}; resolve this turn's behavior from the receipt`};
}
