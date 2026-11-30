import { abilityCheckMode, cannotMakeCheck } from '../shared/ability-checks.js';
import { CHECK_ABILITIES } from '../shared/ability-check-state.js';
import type { CharacterRecord } from '../shared/character-document.js';
import { combatProficiency } from '../shared/combat-character.js';
import type { CombatState } from '../shared/combat.js';
import { activeConditions, cannotAct } from '../shared/conditions.js';
import { ownsDragonAncestor } from '../shared/dragon-ancestor.js';
import { canCheckMarkedTarget } from '../shared/mark-checks.js';
import { activeEnemies } from '../shared/ranger-enemies.js';
import { enemyTypeLabels } from '../shared/ranger-enemy-state.js';
import { RESTORE_BALANCE } from '../shared/restore-balance.js';
import { selfConfusionActive } from '../shared/self-confusion.js';
import { ownsSorcererOriginFeature } from '../shared/sorcerer-origin.js';
import { hasToolExpertise, toolCheckPreviews } from '../shared/tool-checks.js';
import { tidesReady } from '../shared/tides-chaos.js';
import { tranceMinimum } from '../shared/trance-order-state.js';

export function desktopCheckContext(character: CharacterRecord, combat: CombatState) {
  const conditions = activeConditions(character, combat);
  const balanceUses = ownsSorcererOriginFeature(character, 'clockwork-soul', 1, RESTORE_BALANCE)
    ? Math.max(0, combatProficiency(character) - (combat.classState.sorcerer.balance?.used ?? 0)) : 0;
  return {
    frightened: conditions.has('frightened'),
    blocked: cannotMakeCheck(character, combat),
    dragonAncestor: ownsDragonAncestor(character),
    restoreBalance: !conditions.has('blinded') && !cannotAct(character, combat) &&
      !combat.classState.reactionUsed && !selfConfusionActive(combat) &&
      (combat.classState.sorcerer.balance?.records.filter(record => !record.applied).length ?? 0) < 40 ? balanceUses : 0,
  };
}

export function desktopAbilityChecks(character: CharacterRecord, combat: CombatState) {
  const mark = combat.classState.targetMark;
  return {
    ...desktopCheckContext(character, combat),
    revision: character.revision,
    tidesArmed: tidesReady(character, combat, 'check'),
    visualSurge: (combat.classState.sorcerer.surge?.eye?.seconds ?? 0) > 0,
    hunter: mark?.cast.spellId === 'hunters-mark' && canCheckMarkedTarget(character, combat, mark)
      ? {castId: mark.cast.id, target: mark.target} : undefined,
    enemies: activeEnemies(character, combat).flatMap<{id: string; type: keyof typeof enemyTypeLabels; label: string; labelEn?: string; race?: string}>(({id, choice}) => choice.kind === 'type'
      ? [{id, type: choice.type, label: enemyTypeLabels[choice.type][0], labelEn: enemyTypeLabels[choice.type][1], race: undefined}]
      : choice.races.map((race, index) => ({id: `${id}:${index}`, type: 'humanoid' as const, label: race, race}))),
  };
}

export function desktopToolChecks(character: CharacterRecord, combat: CombatState) {
  const expertise = hasToolExpertise(character);
  const options = toolCheckPreviews(character, combat, tranceMinimum(character, combat));
  if (!options.length) return { expertise, options };

  const context = desktopCheckContext(character, combat);
  const modes = ['normal', 'advantage', 'disadvantage'] as const;
  const modeOptions = (attribute: typeof CHECK_ABILITIES[number], fearSourceVisible: boolean) =>
    Object.fromEntries(modes.map(mode => [mode, abilityCheckMode(character, combat, attribute, mode, fearSourceVisible)]));
  return {
    expertise, ...context,
    modes: Object.fromEntries(CHECK_ABILITIES.map(attribute => [attribute, {
      usual: modeOptions(attribute, false),
      afraid: context.frightened ? modeOptions(attribute, true) : undefined,
    }])),
    options,
  };
}
