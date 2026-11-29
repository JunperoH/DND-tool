import type { CharacterRecord } from '../shared/character-document.js';
import type { CombatState } from '../shared/combat.js';
import { activeConditions, cannotAct } from '../shared/conditions.js';
import { pendingConcentrationCheck } from '../shared/concentration-checks.js';
import { hasteLethargy } from '../shared/haste-state.js';
import { hasteActionAvailable } from '../shared/haste.js';
import { isSurprised } from '../shared/initiative.js';
import { standingCost } from '../shared/movement-actions.js';
import { currentMovement } from '../shared/movement-budget.js';
import { movementLocomotion, movementSpeeds } from '../shared/movement-speeds.js';
import { ordinaryMovementIssue } from '../shared/ordinary-movement.js';
import { activeRitual } from '../shared/ritual-progress.js';
import { selfConfusionMovementIssue, selfConfusionTurnIssue } from '../shared/self-confusion.js';
import { actionSourceAvailable, availableSurgeActions } from '../shared/surge-actions.js';

export function desktopMovement(character: CharacterRecord, combat: CombatState) {
  if (combat.turnMode !== 'tracked') return undefined;
  const state = combat.classState;
  const ledger = currentMovement(combat);
  const speedSources = movementSpeeds(character, combat);
  const conditions = activeConditions(character, combat);
  const surprised = isSurprised(combat);
  const pending = !!pendingConcentrationCheck(combat);
  const standing = standingCost(character, combat);
  const remaining = (speed: number | null) => speed === null ? null :
    Math.max(0, speed * (1 + ledger.dashes.length) - ledger.spent);
  const mode = (locomotion: Parameters<typeof movementLocomotion>[2], walkingSpeed = false) => {
    const detail = movementLocomotion(character, combat, locomotion, walkingSpeed, speedSources);
    return {...detail, remaining: remaining(detail.speed)};
  };
  const dash = !cannotAct(character, combat) && !surprised && !hasteLethargy(combat) &&
    !selfConfusionTurnIssue(combat) && !activeRitual(combat) && !pending &&
    ledger.dashes.length < 40;
  const dashSources = dash ? [
    ...(state.ownTurn ? [
      ...(actionSourceAvailable(combat, {source: 'normal'}) ? [{id: 'normal', source: 'normal', name: '本回合动作'}] : []),
      ...(actionSourceAvailable(combat, {source: 'surge'}) ? [{id: 'surge', source: 'surge', name: '动作如潮'}] : []),
    ] : []),
    ...availableSurgeActions(combat).map((row, index) => ({id: row.sourceId, source: 'normal',
      name: `狂野浪涌 · 立即额外动作${index ? ` ${index + 1}` : ''}`, wildActionId: row.sourceId})),
  ] : [];
  const last = state.events.find(event => ['Movement', 'Stand up', 'Dash'].includes(event.nameEn));
  return {
    spent: ledger.spent, dashes: ledger.dashes.length, prone: conditions.has('prone'),
    canMove: !pending && !ordinaryMovementIssue(character, combat) && ledger.entries.length < 200 &&
      Object.values(speedSources).some(speed => speed !== null && speed > 0),
    modes: {walk: mode('walk'), climb: mode('climb'), swim: mode('swim'), fly: mode('fly')},
    walking: {climb: mode('climb', true), swim: mode('swim', true)},
    stand: {...standing, ready: !pending && conditions.has('prone') && state.ownTurn && !surprised &&
      !selfConfusionMovementIssue(combat) && ledger.entries.length < 200 &&
      standing.speed !== null && standing.speed > 0 && standing.cost !== null && standing.cost <= (remaining(standing.speed) ?? 0)},
    dashSources,
    last,
  };
}

export function desktopHasteActionReady(character: CharacterRecord, combat: CombatState) {
  return !pendingConcentrationCheck(combat) && hasteActionAvailable(combat) && !cannotAct(character, combat) &&
    !isSurprised(combat) && !selfConfusionTurnIssue(combat) && !activeRitual(combat);
}

export function desktopSpeedEffects(character: CharacterRecord, combat: CombatState) {
  const state = combat.classState;
  const haste = state.haste ?? [], longstrider = state.longstrider ?? [];
  const casts = (spellId: 'haste' | 'longstrider', receipts: {castId?: string}[]) =>
    state.spellCasts.flatMap(cast => {
      if (cast.spellId !== spellId || receipts.some(receipt => receipt.castId === cast.id)) return [];
      if (spellId === 'haste' && cast.id !== combat.concentrationCastId) return [];
      const extended = cast.metamagic === 'extended';
      const duration = (spellId === 'haste' ? 60 : 3600) * (extended ? 2 : 1);
      const available = duration - (spellId === 'haste' ? combat.concentrationElapsedSeconds : 0);
      return available > 0 ? [{id: cast.id, at: cast.at, available, extended, caster: character.name}] : [];
    });
  return {
    canReceive: character.life_status !== 'dead',
    haste: {receipts: haste, casts: casts('haste', haste), actionReady: desktopHasteActionReady(character, combat)},
    longstrider: {receipts: longstrider, casts: casts('longstrider', longstrider)},
  };
}
