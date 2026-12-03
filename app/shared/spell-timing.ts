import {selfConfusionActive,selfConfusionTurnIssue} from './self-confusion.js';
import type { CombatState } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';

export function reactionSpellIssue(combat: CombatState, castingTime: string) {
  if (!/^1 reaction\b/i.test(castingTime)) return null;
  if (selfConfusionActive(combat)) return 'confusion';
  if (combat.turnMode === 'tracked' && combat.classState.reactionUsed) return 'spent';
  return null;
}

/** The 2014 bonus-action spell restriction includes spells without slot costs. */
export function spellTimingError(combat: CombatState, level: number, castingTime: string) {
  const reactionIssue = reactionSpellIssue(combat, castingTime);
  if (reactionIssue === 'confusion') return 'Confusion prevents reactions';
  const confusionIssue=selfConfusionTurnIssue(combat,/bonus action/i.test(castingTime)?'bonus':'action');if(confusionIssue)return confusionIssue;
  if (combat.turnMode === 'manual') return null;
  const bonus = /bonus action/i.test(castingTime);
  const actionCantrip = level === 0 && /^1 action$/i.test(castingTime.trim());
  const timing = combat.classState.spellTiming;
  if (bonus && (combat.classState.twoWeapon || combat.classState.attacks.bonusUsed || combat.classState.monk.bonusUsed)) return 'A bonus action was already used this turn';
  if (bonus && !combat.classState.ownTurn) return 'Bonus action spells require your own turn';
  if ((bonus && (timing.bonus || timing.other)) || (timing.bonus && !actionCantrip)) {
    return 'A bonus action spell only allows other spells that are one-action cantrips on this turn';
  }
  if (reactionIssue === 'spent') return 'Your reaction was already used';
  return null;
}
export function recordSpellTiming(combat: CombatState, level: number, castingTime: string) {
  const error = spellTimingError(combat, level, castingTime);
  if (error) throw new CharacterRuntimeError(error);
  const bonus = /bonus action/i.test(castingTime);
  const actionCantrip = level === 0 && /^1 action$/i.test(castingTime.trim());
  const timing = combat.classState.spellTiming;
  if (bonus) timing.bonus = true;
  else if (!actionCantrip) timing.other = true;
}
