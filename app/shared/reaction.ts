import {selfConfusionActive} from './self-confusion.js';
import type {CharacterRecord} from './character-document.js';
import type {CombatState} from './combat.js';
import {CharacterRuntimeError,type CharacterRuntimeState} from './character-runtime.js';
import {cannotAct} from './conditions.js';
export function spendReaction(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState) {
  if (current.currentHp <= 0 || current.lifeStatus === 'dead') throw new CharacterRuntimeError('A reaction requires a conscious character');
  if (cannotAct(character, combat)) throw new CharacterRuntimeError('An incapacitated character cannot use a reaction');
  if (selfConfusionActive(combat)) throw new CharacterRuntimeError('Confusion prevents reactions');
  if (combat.classState.reactionUsed) throw new CharacterRuntimeError('Your reaction was already used; it returns at the start of your turn');
  combat.classState.reactionUsed = true;
}
