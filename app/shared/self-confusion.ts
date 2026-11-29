import {CharacterRuntimeError} from './character-runtime.js';
import type {CombatState} from './combat.js';
import type {SpellSaveSession} from './spell-save-state.js';
/** Surge Confusion has always created the caster as its first target. Names are display-only. */
export function selfConfusionActive(combat:CombatState,castId?:string){
 return (combat.classState.sorcerer.surge?.areas??[]).some(area=>{
  if(area.cast.spellId!=='confusion'||area.seconds<=0||area.ending||(castId&&area.cast.id!==castId))return false;
  const session=combat.classState.spellSaves.find(s=>s.cast.id===area.cast.id);
  return (session?.targets[area.selfTargetIndex??0]?.saves.at(-1)??area.selfSave)?.result==='failed';
 });
}
export function captureSelfConfusionSave(combat:CombatState,session:SpellSaveSession,index?:number){
 const area=combat.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===session.cast.id&&a.cast.spellId==='confusion');
 if(!area)return;
 if(index===(area.selfTargetIndex??0))area.selfSaveDue=undefined;
 const save=session.targets[area.selfTargetIndex??0]?.saves.at(-1);
 if(save)area.selfSave={id:save.id,result:save.result};
}

export function startSelfConfusionTurn(combat:CombatState){
 for(const area of combat.classState.sorcerer.surge?.areas??[]){
  area.selfSaveDue=undefined;
  if(selfConfusionActive(combat,area.cast.id))area.selfTurn=combat.classState.turn;
 }
}
export function selfConfusionTurnIssue(combat:CombatState,category:'action'|'bonus'='action'){
 if(!combat.classState.ownTurn)return null;
 for(const area of combat.classState.sorcerer.surge?.areas??[]){
  if(area.selfTurn!==combat.classState.turn||!selfConfusionActive(combat,area.cast.id))continue;
  const target=combat.classState.spellSaves.find(s=>s.cast.id===area.cast.id)?.targets[area.selfTargetIndex??0];
  const behavior=target?.confusionTurns?.find(t=>t.ownTurn===combat.classState.turn);
  if(!behavior)return 'Resolve your start-of-turn Confusion behavior first';
  if(behavior.behavior==='attack'&&category==='action')return 'Confusion requires its single designated melee attack';
  if(behavior.behavior==='wander'||behavior.behavior==='idle')return 'Confusion prevents actions this turn';
 }
 return null;
}

/** A repeat save belongs to one actual end of the caster's turn, not to every global turn. */
export function endSelfConfusionTurn(combat:CombatState){
 if(!combat.classState.ownTurn)return;
 for(const area of combat.classState.sorcerer.surge?.areas??[]){
  if(!selfConfusionActive(combat,area.cast.id))continue;
  const save=combat.classState.spellSaves.find(s=>s.cast.id===area.cast.id)?.targets[area.selfTargetIndex??0]?.saves.at(-1)??area.selfSave;
  if(save)area.selfSaveDue={turn:combat.classState.turn,saveId:save.id};
 }
}

export function manualConfusionTurnBoundary(combat: CombatState): 'start' | 'end' | null {
  if (combat.turnMode !== 'manual') return null;
  const areas = (combat.classState.sorcerer.surge?.areas ?? []).filter(area => selfConfusionActive(combat, area.cast.id));
  if (!areas.length) return null;
  const selfTarget = (area: typeof areas[number]) => combat.classState.spellSaves.find(session => session.cast.id === area.cast.id)?.targets[area.selfTargetIndex ?? 0];
  const open = areas.filter(area => area.selfTurn === combat.classState.turn);
  if (open.length) return open.every(area => selfTarget(area)?.confusionTurns?.some(row => row.ownTurn === area.selfTurn && row.applied)) ? 'end' : null;
  return areas.every(area => !area.selfSaveDue && selfTarget(area)?.saves.at(-1)?.applied) ? 'start' : null;
}

export function finishManualConfusionTurn(combat: CombatState) {
  if (manualConfusionTurnBoundary(combat) !== 'end') throw new CharacterRuntimeError('Resolve the current own-turn Confusion behavior first');
  combat.classState.ownTurn = true;
  endSelfConfusionTurn(combat);
  for (const area of combat.classState.sorcerer.surge?.areas ?? []) {
    if (area.cast.spellId === 'confusion' && area.selfTurn === combat.classState.turn) delete area.selfTurn;
  }
  combat.classState.ownTurn = false;
}

/** General sheet editing must not rewrite the saves/behavior that enforce the caster's restrictions. */
export function preserveSelfConfusionEvidence(before:CombatState,edited:CombatState){
 const ids=new Set((before.classState.sorcerer.surge?.areas??[]).filter(a=>a.cast.spellId==='confusion'||a.cast.spellId==='grease').map(a=>a.cast.id));
 const sessions=[...edited.classState.spellSaves.filter(s=>!ids.has(s.cast.id)),...structuredClone(before.classState.spellSaves.filter(s=>ids.has(s.cast.id)))];
 if(sessions.length>40)throw new CharacterRuntimeError('Keep room for active Confusion target records');
 edited.classState.spellSaves=sessions;
}

/** Does not change speed: a prohibition on choosing movement is not speed 0 or forced displacement. */
export function selfConfusionMovementIssue(combat:CombatState){
 if(!combat.classState.ownTurn)return null;
 for(const area of combat.classState.sorcerer.surge?.areas??[]){
  if(area.selfTurn!==combat.classState.turn||!selfConfusionActive(combat,area.cast.id))continue;
  const behavior=combat.classState.spellSaves.find(s=>s.cast.id===area.cast.id)?.targets[area.selfTargetIndex??0]?.confusionTurns?.find(t=>t.ownTurn===combat.classState.turn);
  if(!behavior)return 'Resolve your start-of-turn Confusion behavior first';
  if(behavior.behavior==='idle')return 'Confusion prevents movement this turn';
  if(behavior.behavior==='wander')return 'Resolve all movement in the recorded Confusion direction';
 }
 return null;
}
