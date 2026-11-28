import { wildShapeLimits } from '../../shared/wild-shape-forms';
import type { CharacterRecord } from '../../shared/character-document';
import { buildRollActions, type CombatAction } from '../../shared/combat-rolls';
import { classCombatAbilityFor, classCombatProfiles } from '../../shared/class-combat';
import { EMPOWERED_HEALING } from '../../shared/spell-healing';
import { combatResource } from './combat-costs';
export * from '../../shared/combat-rolls';

export function buildCombatActions(character: CharacterRecord): CombatAction[] {
  const linked = new Set<string>();
  return buildRollActions(character).flatMap((action) => {
    const ability = action.sourceType === 'feature' ? classCombatAbilityFor(character, action.sourceId) : undefined;
    if (!ability) return [action];
    if (linked.has(ability)) return [];
    linked.add(ability);
    return [{ ...action, ...(ability === 'wild-shape' ? { name: '荒野形态', nameEn: 'Wild Shape' } : {}), classAbility: ability, category: ability === 'wild-shape' ? wildShapeLimits(character).category : classCombatProfiles[ability].category }];
  });
}

export function canUseCombatAction(action: CombatAction, character: CharacterRecord) {
  return Boolean(action.spell || action.weapon || action.preset || action.classAbility || action.parts.length ||
    action.sourceId === EMPOWERED_HEALING || combatResource(character, action));
}
