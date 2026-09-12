import { activeDruidBodyId } from './druid-body.js';
import type { CombatState } from './combat.js';
import type { WildShapeForm } from './wild-shape-forms.js';
import { druidHitProfiles, druidTargetEffectSchema, targetKey } from './druid-hit-state.js';
import { CharacterRuntimeError } from './character-runtime.js';

type HitOptions = { target: string; creature: boolean; charge: boolean; targetProne: boolean; grappleImmune: boolean; restrainedImmune: boolean };
type FormAction = WildShapeForm['actions'][number];
export const naturalHitProfile = (form: WildShapeForm, action: FormAction) => druidHitProfiles[form.id]?.[action.nameEn];
export function naturalAttackDamage(form: WildShapeForm, action: FormAction, charged: boolean) {
  const profile = naturalHitProfile(form, action);
  const extra = charged ? profile?.charge : undefined;
  return extra?.damage ? [...action.damage, { formula: extra.damage, type: extra.type! }] : action.damage;
}
export function naturalTargetMode(combat: CombatState, target: string, prone: boolean, within5: boolean, creature = true) {
  if (!creature) return { advantage: false, disadvantage: false };
  const restrained = combat.classState.druid.targets.some(effect => effect.status === 'active' && effect.restrained && targetKey(effect.target) === targetKey(target))
    || combat.classState.druid.specials.some(effect => effect.kind === 'whelm' && effect.status === 'active' && effect.restrained && targetKey(effect.target) === targetKey(target));
  return { advantage: restrained || (prone && within5), disadvantage: prone && !within5 };
}
export function validateNaturalHit(combat: CombatState, action: FormAction, options: HitOptions) {
  const shape = combat.classState.druid.shape!, profile = naturalHitProfile(shape.form, action);
  if (options.targetProne && !options.creature) throw new CharacterRuntimeError('A prone target must be a creature');
  if ((profile?.creatureOnly || /\bone creature\b/i.test(action.descriptionEn)) && !options.creature) throw new CharacterRuntimeError('This action requires a creature target');
  if (profile?.requiresProne && !options.targetProne) throw new CharacterRuntimeError('This action requires a prone target');
  if (options.charge && !profile?.charge) throw new CharacterRuntimeError('This action cannot trigger Charge or Pounce');
  if (options.charge && profile?.charge?.bonusAction && !options.creature) throw new CharacterRuntimeError('Pounce requires a creature target');
  const held = combat.classState.druid.targets.filter(effect => effect.kind === 'grapple' && effect.shapeId === shape.id && effect.status === 'active');
  if (profile?.excludesGrappled && held.some(effect => targetKey(effect.target) === targetKey(options.target))) throw new CharacterRuntimeError('This attack cannot target a creature you are grappling');
  if (profile?.grapple) {
    const grips = held.filter(effect => effect.actionId === action.id);
    if (grips.length >= profile.grapple.capacity && !grips.some(effect => targetKey(effect.target) === targetKey(options.target))) throw new CharacterRuntimeError('Release a held target before using this attack on another target');
  }
}

/** Open effects at a confirmed hit, independently from the capped roll history. */
export function rememberNaturalHit(combat: CombatState, action: FormAction, options: HitOptions, id: string, name: string, nameEn: string, natural: number | null) {
  const shape = combat.classState.druid.shape!, profile = naturalHitProfile(shape.form, action);
  if (!profile || !options.creature) return;
  const base = { id, shapeId: shape.id, actionId: action.id, target: options.target, name, nameEn };
  let effect;
  if (profile.web) effect = druidTargetEffectSchema.parse({ ...base, kind: 'web', status: natural === 1 ? 'ended' : 'pending-hit', natural, dc: 12, restrained: true, webHp: 5, reason: natural === 1 ? 'missed' : '' });
  else if (profile.grapple) {
    if (combat.classState.druid.targets.some(effect => effect.kind === 'grapple' && effect.status === 'active' && effect.shapeId === shape.id && effect.actionId === action.id && targetKey(effect.target) === targetKey(options.target))) return;
    effect = druidTargetEffectSchema.parse({ ...base, kind: 'grapple', status: options.grappleImmune ? 'immune' : 'active', dc: profile.grapple.dc,
      restrained: profile.grapple.restrained && !options.restrainedImmune && !options.grappleImmune, capacity: profile.grapple.capacity });
  } else if (profile.proneDC && (!profile.charge || options.charge)) {
    const bonusAction = profile.charge?.bonusAction && shape.form.actions.find(a => a.nameEn === profile.charge!.bonusAction);
    effect = druidTargetEffectSchema.parse({ ...base, kind: 'prone', status: 'pending', dc: profile.proneDC, restrained: false,
      bonus: bonusAction ? { actionId: bonusAction.id, turn: combat.classState.turn, target: options.target } : null });
  }
  if (!effect) return;
  if (combat.classState.druid.targets.length >= 40) throw new CharacterRuntimeError('Close older form target records before adding another');
  combat.classState.druid.targets.push(effect);
}

/** A physical grapple ends when its particular form ends; prone and webs do not. */
export function reconcileNaturalTargets(combat: CombatState, incapacitated = false) {
  for (const effect of combat.classState.druid.targets) {
    if (effect.kind !== 'grapple' || effect.status !== 'active') continue;
    if (effect.shapeId !== activeDruidBodyId(combat) || incapacitated) {
      effect.status = 'ended'; effect.reason = incapacitated ? 'incapacitated' : 'form-ended'; effect.applied = false;
    }
  }
}
