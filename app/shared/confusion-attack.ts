import type {CombatState} from './combat.js';
import {CharacterRuntimeError} from './character-runtime.js';
import {newAttackStrike} from './attack-state.js';
import {selfConfusionActive,selfConfusionTurnIssue} from './self-confusion.js';
import type {WeaponRollSelection} from './weapon-combat.js';
export function confusionAttack(combat:CombatState,selection:WeaponRollSelection){
 const ref=selection.confusion;if(!ref)return undefined;
 const area=combat.classState.sorcerer.surge?.areas?.find(a=>a.cast.id===ref.castId&&a.cast.spellId==='confusion');
 const target=combat.classState.spellSaves.find(s=>s.cast.id===ref.castId)?.targets[area?.selfTargetIndex??0];
 const behavior=target?.confusionTurns?.find(t=>t.id===ref.behaviorId);
 if(!area||!behavior||behavior.behavior!=='attack'||behavior.chosen===null||behavior.ownTurn!==combat.classState.turn||!combat.classState.ownTurn||behavior.applied)throw new CharacterRuntimeError('Choose the current unresolved self Confusion attack');
 const strike=behavior.strike??newAttackStrike();
 if(selection.kind==='attack'&&(!selfConfusionActive(combat,area.cast.id)||selfConfusionTurnIssue(combat)!=='Confusion requires its single designated melee attack'))throw new CharacterRuntimeError('This Confusion attack is no longer available');
 if(strike.damageId||(selection.kind==='attack'?!!strike.attackId:!strike.attackId))throw new CharacterRuntimeError('This Confusion attack was already used or has no attack roll');
 if(selection.context?.attackTarget?.target!==behavior.candidates[behavior.chosen]||selection.context.attackTarget.creature!==true)throw new CharacterRuntimeError('Attack the creature selected by this Confusion behavior');
 if(selection.options.offhand||selection.options.flourish||selection.bard?.attackAction||selection.afterAttack||selection.offhandAttackId||selection.attackId)throw new CharacterRuntimeError('Confusion grants one melee attack, not an Attack action or bonus attack');
 if(selection.kind==='attack'&&combat.classState.attacks.normalUsed)throw new CharacterRuntimeError('Your action was already spent');
 return {behavior,strike};
}
