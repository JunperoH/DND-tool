import { activeDruidBodyId } from './druid-body.js';
import type { CombatState } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { druidSpecialSchema, swallowProfiles, formSizeRank, type DruidSpecial, type formTargetSize } from './druid-special-state.js';
import { druidTargetEffectSchema, targetKey } from './druid-hit-state.js';
import type { z } from 'zod';

function fail(message: string): never { throw new CharacterRuntimeError(message); }
export function addDruidSpecial(combat: CombatState, effect: DruidSpecial) {
  if (combat.classState.druid.specials.length >= 40) fail('Close older special form effects before adding another');
  combat.classState.druid.specials.push(effect);
  return effect;
}
export function prepareSwallow(combat: CombatState, target: string, size: z.infer<typeof formTargetSize>, grappleId?: string, immunities?: { blindImmune?: boolean; restrainedImmune?: boolean }) {
  const shape = combat.classState.druid.shape!, profile = swallowProfiles[shape.form.id];
  if (!profile || !shape.form.actions.some(a => a.nameEn === 'Swallow')) fail('This form cannot swallow');
  if (formSizeRank(size) > formSizeRank(profile.size)) fail('The target is too large to swallow');
  if (combat.classState.druid.specials.some(e => e.kind === 'swallow' && e.shapeId === shape.id && e.status === 'active')) fail('This form already has a swallowed target');
  const grip = combat.classState.druid.targets.find(e => e.kind === 'grapple' && e.shapeId === shape.id && e.status === 'active' && targetKey(e.target) === targetKey(target) && (!grappleId || e.id === grappleId));
  if (!grip) fail('Swallow requires a target currently grappled by this form');
  return { grappleId: grip.id, size, blindImmune: immunities?.blindImmune ?? false, restrainedImmune: immunities?.restrainedImmune ?? !grip.restrained };
}
export function finishSwallow(combat: CombatState, target: string, link: ReturnType<typeof prepareSwallow>, id: string) {
  prepareSwallow(combat, target, link.size, link.grappleId);
  const shape = combat.classState.druid.shape!, grip = combat.classState.druid.targets.find(e => e.id === link.grappleId)!;
  grip.status = 'ended'; grip.reason = 'swallowed'; grip.applied = false;
  return addDruidSpecial(combat, druidSpecialSchema.parse({ id, sourceId: id, shapeId: shape.id, formId: shape.form.id, target, size: link.size, grappleId: grip.id,
    kind: 'swallow', status: 'active', formula: swallowProfiles[shape.form.id].formula, damageType: 'acid', restrained: !link.restrainedImmune, blinded: !link.blindImmune }));
}
export function igniteFormTarget(combat: CombatState, target: string, id: string, creature = true) {
  const existing = combat.classState.druid.specials.find(e => e.kind === 'burn' && e.status === 'active' && targetKey(e.target) === targetKey(target));
  if (existing) return existing;
  const shape = combat.classState.druid.shape!;
  return addDruidSpecial(combat, druidSpecialSchema.parse({ id, sourceId: id, shapeId: shape.id, formId: shape.form.id, target, creature,
    kind: 'burn', status: 'active', formula: '1d10', damageType: 'fire' }));
}
export function reconcileDruidSpecials(combat: CombatState, incapacitated = false) {
  for (const effect of combat.classState.druid.specials) {
    if (effect.kind === 'whelm' && ['active', 'choose-capture'].includes(effect.status) && (effect.shapeId !== activeDruidBodyId(combat) || incapacitated)) {
      effect.status = 'ended'; effect.reason = incapacitated ? 'incapacitated' : 'form-ended'; effect.restrained = false; effect.applied = false;
    }
    if (effect.kind === 'swallow' && effect.status === 'active' && effect.shapeId !== activeDruidBodyId(combat)) {
      effect.status = 'needs-release'; effect.reason = 'form-ended'; effect.applied = false;
    }
  }
}
/** Queue owed damage at the source's turn start; later reversion cannot erase that debt. */
export function druidSpecialTurnStart(combat: CombatState) {
  for (const effect of combat.classState.druid.specials) {
    if (!['swallow', 'whelm'].includes(effect.kind) || effect.status !== 'active' || effect.shapeId !== activeDruidBodyId(combat) || effect.lastTickTurn === combat.classState.turn) continue;
    if (effect.pendingTurns.length >= 40) fail('Resolve pending form damage before advancing another turn');
    effect.pendingTurns.push(combat.classState.turn); effect.lastTickTurn = combat.classState.turn;
  }
}
export function whelmCapacity(combat: CombatState, effect: Pick<DruidSpecial, 'shapeId' | 'target' | 'size'>) {
  const held = combat.classState.druid.specials.filter(e => e.kind === 'whelm' && e.shapeId === effect.shapeId && e.status === 'active');
  if (held.some(e => targetKey(e.target) === targetKey(effect.target))) return false;
  return formSizeRank(effect.size) <= formSizeRank('Large') && (effect.size === 'Large' ? held.length === 0 : held.length < 2 && held.every(e => e.size !== 'Large'));
}
/** Knockdown persists independently of the finished area-damage/collision receipt. */
export function recordWhirlwindProne(combat: CombatState, effect: DruidSpecial, target: string, collision = false) {
  if (combat.classState.druid.targets.length >= 40) fail('Close older form target records before adding another knockdown');
  const id = crypto.randomUUID();
  combat.classState.druid.targets.push(druidTargetEffectSchema.parse({ id, shapeId: effect.shapeId, actionId: effect.actionId || 'Whirlwind', target,
    kind: 'prone', status: 'active', dc: 13, restrained: false, name: collision ? '旋风碰撞' : '旋风', nameEn: collision ? 'Whirlwind collision' : 'Whirlwind' }));
  return id;
}
