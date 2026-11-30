import { wildShapeLimits } from '../../shared/wild-shape-forms';
import type { CharacterRecord } from '../../shared/character-document';
import { buildRollActions, type CombatAction } from '../../shared/combat-rolls';
import { classCombatAbilityFor, classCombatProfiles } from '../../shared/class-combat';
import { readCombatState } from '../../shared/combat';
import { EMPOWERED_HEALING } from '../../shared/spell-healing';
import { knownCastMetamagic, knowsEmpoweredSpell, knowsSeekingSpell } from '../../shared/spell-metamagic';
import { combatResource, combatSpellMethods } from './combat-costs';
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
    action.sourceId === EMPOWERED_HEALING ||
    (action.sourceId === 'elemental-affinity' && readCombatState(character.combat_state_json).classState.sorcerer.affinityResistance) ||
    combatResource(character, action));
}

const pointAbilities = new Set(['bend-luck', 'hound-of-ill-omen', 'umbral-form', 'draconic-presence',
  'bastion-of-law', 'revelation-in-flesh', 'trance-of-order', 'clockwork-cavalcade', 'warping-implosion', 'magical-guidance']);

export function sorceryPointUseGroups(character: CharacterRecord, actions = buildCombatActions(character)) {
  const metamagic = knownCastMetamagic(character).length > 0 || knowsEmpoweredSpell(character) || knowsSeekingSpell(character);
  return {
    conversion: actions.filter(({ classAbility }) => classAbility === 'create-spell-slot' || classAbility === 'convert-spell-slot'),
    casting: actions.filter(({ spell }) => spell && (metamagic ||
      combatSpellMethods(character, spell.spell_id, spell.level ?? 0).some(method => method.psionicSorcery || method.shadowDarkness))),
    features: actions.filter(({ classAbility }) => classAbility && pointAbilities.has(classAbility)),
  };
}
