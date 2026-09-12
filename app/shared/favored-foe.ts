import type { CharacterRecord } from './character-document.js';
import type { CombatState, DicePart } from './combat.js';
import type { MarkAttackSnapshot } from './mark-attack-state.js';
import { favoredFoeChoiceSchema, type FavoredFoeChoice } from './favored-foe-state.js';
import { FAVORED_FOE, FAVORED_FOE_RESOURCE, selectedFavoredFoe } from './ranger-feature-choice.js';
import { classLevel, hasCombatFeature, parseCombatJson } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { setConcentration } from './concentration.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
export function ownsFavoredFoe(character: CharacterRecord) {
  return hasCombatFeature(character, 'ranger', 1, FAVORED_FOE) && selectedFavoredFoe(character.ruleChoices.map(row => ({ choiceId: row.choice_id, optionType: row.option_type, optionId: row.option_id, ownerType: row.owner_type ?? undefined, ownerId: row.owner_id ?? undefined, classId: row.class_id ?? undefined, level: row.level })));
}
export const favoredFoeDie = (character: CharacterRecord): 4 | 6 | 8 => classLevel(character, 'ranger') >= 14 ? 8 : classLevel(character, 'ranger') >= 6 ? 6 : 4;
export function reconcileFavoredFoe(character: CharacterRecord, combat: CombatState) {
  const foe = combat.classState.favoredFoe;
  if (combat.concentration === FAVORED_FOE && (foe?.state !== 'active' || combat.concentrationCastId !== foe.id)) setConcentration(combat, '');
  if (foe?.state !== 'active') return;
  const owned = ownsFavoredFoe(character);
  if (!owned || cannotAct(character, combat) || combat.classState.effects.rage || !foe.remainingSeconds || combat.concentration !== FAVORED_FOE || combat.concentrationCastId !== foe.id) {
    foe.state = 'ended'; foe.endedReason = !owned ? 'source-removed' : !foe.remainingSeconds ? 'duration-expired' : 'concentration-ended';
    if (combat.concentrationCastId === foe.id) setConcentration(combat, '');
  }
}
const fail = (message: string): never => { throw new CharacterRuntimeError(message); };
export function planFavoredFoe(character: CharacterRecord, combat: CombatState, input: FavoredFoeChoice | undefined, attack: MarkAttackSnapshot, damageType: DicePart['damageType']) {
  const choice = input ? favoredFoeChoiceSchema.parse(input) : null;
  const die = favoredFoeDie(character), foe = combat.classState.favoredFoe;
  const plan = { choice, attack, die, part: undefined as DicePart | undefined };
  if (!choice) return plan;
  if (!ownsFavoredFoe(character) || cannotAct(character, combat) || combat.classState.effects.rage) return fail('Choose the real Favored Foe replacement on a conscious ranger who can concentrate');
  if (!attack.target || !attack.creature || damageType === 'healing') return fail('Favored Foe requires an attack hit against a creature');
  if (!attack.foe || attack.foe.turn !== combat.classState.turn || attack.foe.ownTurn !== combat.classState.ownTurn) return fail('Resolve Favored Foe in the turn of this recorded attack');
  if (choice.mode === 'damage') {
    if (!foe || foe.state !== 'active' || foe.id !== choice.markId || attack.foe.markId !== foe.id || foe.target !== attack.target || !foe.remainingSeconds || combat.concentrationCastId !== foe.id || combat.concentration !== FAVORED_FOE) return fail('Use the current Favored Foe target and the mark recorded for this attack');
    if (!choice.addDamage) return fail('Choose damage or leave Favored Foe unchecked');
  } else {
    if (choice.markId) return fail('A new Favored Foe mark cannot reuse a previous mark identity');
    if (combat.concentration && !choice.replaceConcentration) return fail('Confirm ending the current concentration to mark this foe');
    const resource = parseCombatJson<CharacterRuntimeState['featureResources']>(character.feature_resources_json, {})[FAVORED_FOE_RESOURCE];
    if (!resource || resource.used >= resource.max) return fail('No Favored Foe uses remain until a long rest');
  }
  if (choice.addDamage) {
    if (!combat.classState.ownTurn || !choice.firstHitThisTurn || (combat.classState.usedThisTurn.includes(FAVORED_FOE) || foe?.firstDamageTurn === combat.classState.turn)) return fail('Favored Foe damage requires the first damaging hit against the marked foe on your own turn');
    plan.part = { id: 'class:favored-foe', name: '宿怨', nameEn: 'Favored Foe', count: 1, die, bonus: 0, ability: 'none', damageType, optional: false, enabled: true, critical: true, condition: '' };
  }
  return plan;
}
export function settleFavoredFoe(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, plan: ReturnType<typeof planFavoredFoe>, baseDamage: number, requestId: string) {
  const { choice, attack } = plan;
  if (choice?.addDamage && baseDamage <= 0) return fail('The attack must deal damage before adding Favored Foe');
  let runtime = current;
  if (choice?.mode === 'mark') {
    runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: FAVORED_FOE_RESOURCE, amount: 1 });
    setConcentration(combat, FAVORED_FOE, requestId);
    combat.classState.favoredFoe = { id: requestId, target: attack.target, remainingSeconds: 60, state: 'active', endedReason: null, firstDamageTurn: null };
  }
  const foe = combat.classState.favoredFoe;
  if (foe?.state === 'active' && foe.target === attack.target && attack.creature && baseDamage > 0 && combat.classState.ownTurn
    && attack.foe?.turn === combat.classState.turn && (choice?.mode === 'mark' || attack.foe?.markId === foe.id)
    && combat.concentrationCastId === foe.id && ownsFavoredFoe(character)) {
    foe.firstDamageTurn = combat.classState.turn;
    if (!combat.classState.usedThisTurn.includes(FAVORED_FOE)) combat.classState.usedThisTurn.push(FAVORED_FOE);
  }
  return { runtime, evidence: choice && foe ? { id: foe.id, target: foe.target, turn: combat.classState.turn, marked: choice.mode === 'mark', damage: choice.addDamage, die: plan.die } : undefined };
}
