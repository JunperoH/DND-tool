import {hasteLethargy} from './haste-state.js';
import { formHasTrait } from './druid-battle-state.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState } from './combat.js';
import type { WildShapeForm } from './wild-shape-form-schema.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { beginAttackAction, attackProfile } from './attack-actions.js';
import { cannotAct } from './conditions.js';

type Single = CombatState['classState']['druid']['singleAttacks'][number];
type Payment = NonNullable<Single['payment']>;
export type NaturalActionSource = 'normal' | 'surge' | 'haste' | 'other' | 'reaction' | 'rampage';
function fail(message: string): never { throw new CharacterRuntimeError(message); }
export function naturalMelee(action: WildShapeForm['actions'][number]) {
  return /^Melee(?: or Ranged)? Weapon Attack:/i.test(action.descriptionEn.trim());
}
export function naturalPayment(character: CharacterRecord, combat: CombatState, action: WildShapeForm['actions'][number], input: {
  source: NaturalActionSource; reason: string; actionAvailable: boolean; opportunityConfirmed: boolean; creature: boolean; rampageId?: string;
}, requestId: string, single?: Single): Payment | null {
  if (single) {
    if (single.payment?.kind === 'action') {
      const sequence = combat.classState.attacks.action, strike = sequence?.strikes[single.payment.index];
      if (!sequence || sequence.id !== single.payment.id || sequence.expired || !strike || strike.attackId !== single.attackId || strike.damageId) fail('This paid Attack action strike has expired');
    }
    if (single.payment?.kind === 'rampage' && combat.classState.druid.rampage?.id !== single.payment.id) fail('The paid Rampage attack has expired');
    return single.payment;
  }
  if(hasteLethargy(combat)&&input.source!=='reaction')fail('Haste lethargy prevents taking an Attack action');
  if (cannotAct(character, combat)) fail('A natural attack requires the ability to act');
  if (input.source === 'reaction') {
    if (!input.creature || !naturalMelee(action) || !input.opportunityConfirmed || combat.classState.reactionUsed) fail('Confirm an eligible opportunity attack with one melee attack and an available reaction');
    combat.classState.reactionUsed = true;
    return { kind: 'reaction' };
  }
  if (!combat.classState.ownTurn) fail('An Attack action requires your own turn');
  if (input.source === 'rampage') {
    const rampage = combat.classState.druid.rampage;
    if (!rampage || rampage.id !== input.rampageId || rampage.shapeId !== combat.classState.druid.shape?.id || rampage.turn !== combat.classState.turn || rampage.used || action.nameEn !== 'Bite' || !formHasTrait(combat.classState.druid.shape?.form, 'Rampage')) fail('Choose the unused Bite from the current paid Rampage');
    rampage.used = true;
    return { kind: 'rampage', id: rampage.id };
  }
  let sequence = combat.classState.attacks.action;
  if (!sequence || sequence.expired || sequence.strikes.every(s => s.damageId)) {
    if ((input.source === 'haste' || input.source === 'other') && !input.actionAvailable) fail('Confirm the additional action is available');
    beginAttackAction(character, combat, { source: input.source, reason: input.reason }, requestId);
    sequence = combat.classState.attacks.action!;
  }
  if (sequence.pactOnly) fail('A natural weapon is not the designated pact weapon');
  if (sequence.source !== input.source) fail('Continue the current Attack action before choosing a different action source');
  const index = sequence.strikes.findIndex(s => !s.damageId), strike = sequence.strikes[index];
  if (!strike || strike.attackId) fail('Resolve or forgo the current attack before another strike');
  if (index >= (sequence.source === 'haste' ? 1 : attackProfile(character).count)) fail('Extra Attack is no longer available');
  strike.formSource = { shapeId: combat.classState.druid.shape!.id, actionId: action.id };
  return { kind: 'action', id: sequence.id, index };
}
export function settleNaturalPayment(combat: CombatState, payment: Payment | null, id: string, kind: 'attack' | 'damage' | 'miss', natural: number | null, critical = false, effectOnly = false) {
  if (payment?.kind !== 'action') return;
  const sequence = combat.classState.attacks.action;
  if (!sequence || sequence.id !== payment.id || sequence.expired) fail('The paid Attack action is no longer available');
  const strike = sequence.strikes[payment.index];
  if (kind === 'attack') { strike.attackId = id; strike.natural = natural; strike.outcome = natural === 20 ? 'critical' : natural === 1 ? 'miss' : 'pending'; }
  if (kind !== 'attack' || effectOnly) {
    strike.damageId = id;
    if (kind !== 'attack') strike.outcome = kind === 'miss' ? 'skipped' : critical ? 'critical' : 'hit';
  }
  if (sequence.strikes.every(s => s.damageId)) combat.classState.attacks.completedAction = true;
}
