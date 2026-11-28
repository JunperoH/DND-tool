import type { CharacterRecord } from './character-document.js';
import { readCombatState, type CombatState } from './combat.js';

/** The table decides when an action is available. Never advance time, expire
 * effects, refill resources or discard an unfinished attack to unlock it. */
export function manualActionState(saved: CombatState): CombatState {
  if (saved.turnMode === 'tracked') return saved;
  const combat = structuredClone(saved);
  const state = combat.classState;
  if (!state.ownTurn && state.effects.reckless) state.effects.recklessAttackEnded = true;
  state.ownTurn = true;
  state.reactionUsed = false;
  state.usedThisTurn = [];
  state.spellTiming = { bonus: false, other: false };
  state.attacks.normalUsed = false;
  state.attacks.hasteUsed = false;
  state.attacks.bonusUsed = false;
  state.monk.bonusUsed = false;
  if (state.artificer.arcaneArmor.guardian) state.artificer.arcaneArmor.guardian.reactionSpent = false;
  state.bard.psychicUsed = false;
  state.sorcerer.healingUsedTurn = null;
  delete state.sorcerer.bombardmentTurn;
  if (state.favoredFoe) state.favoredFoe.firstDamageTurn = null;
  // Completed receipts remain in history; pending attack/damage pairs stay bound.
  if (state.twoWeapon?.damageId || state.twoWeapon?.expired) state.twoWeapon = null;
  if (state.attacks.priest?.strike.damageId || state.attacks.priest?.expired) state.attacks.priest = null;
  for (const attack of state.customAttacks ?? []) attack.costActive = false;
  return combat;
}

export function manualActionCharacter(character: CharacterRecord): CharacterRecord {
  const saved = readCombatState(character.combat_state_json);
  return saved.turnMode === 'tracked' ? character : { ...character, combat_state_json: JSON.stringify(manualActionState(saved)) };
}
