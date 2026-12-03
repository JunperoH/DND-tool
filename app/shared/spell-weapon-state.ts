import { z } from 'zod';
import type { CombatState } from './combat.js';
import type { SpellCastRecord } from './spell-cast-state.js';
import type { SpellRollSession } from './spell-roll-state.js';
import { glyphCreature } from './spell-glyph-state.js';

const weapons = {
  'spiritual-weapon': { move:20, attacks:1, dice:1, sides:8, critical:20, multiplier:2, creaturesOnly:true, visible:false, unoccupied:false },
  'arcane-sword': { move:20, attacks:1, dice:3, sides:10, critical:20, multiplier:2, creaturesOnly:false, visible:true, unoccupied:false },
  'blade-of-disaster': { move:30, attacks:2, dice:4, sides:12, critical:18, multiplier:3, creaturesOnly:false, visible:true, unoccupied:true },
} as const;
type WeaponId = keyof typeof weapons;
export function spellWeaponRule(spellId: string) {
  return Object.hasOwn(weapons, spellId) ? weapons[spellId as WeaponId] : undefined;
}
export const spellWeaponPosition = z.object({
  location:z.string().trim().min(1).max(120), eligible:z.literal(true),
});
const target = z.object({name:z.string().trim().min(1).max(100), kind:z.enum(['creature','object','structure']), withinFiveFeet:z.literal(true)});
export const spellWeaponTargets = z.array(target).max(2);
export const spellWeaponState = z.object({
  seconds:z.number().int().min(0).max(120),
  position:spellWeaponPosition.optional(),
  initialUsed:z.boolean().default(false),
  lastBonusTurn:z.number().int().positive().optional(),
  reason:z.enum(['elapsed','recast','concentration','ended']).optional(),
  batch:z.object({
    kind:z.enum(['initial','bonus']), turn:z.number().int().positive(), start:z.number().int().min(0).max(39),
    targets:spellWeaponTargets.min(1),
  }).optional(),
});
export function newSpellWeaponState(cast: SpellCastRecord) {
  if (!spellWeaponRule(cast.spellId)) return undefined;
  const fixed = cast.glyphRelease?.placement?.location;
  return spellWeaponState.parse({
    seconds:cast.metamagic === 'extended' ? 120 : 60,
    position:fixed ? {location:fixed,eligible:true} : undefined,
  });
}

export function endSpellWeapon(combat: CombatState, session: SpellRollSession, reason: NonNullable<z.infer<typeof spellWeaponState>['reason']>) {
  if (!session.weapon?.seconds) return;
  session.weapon.seconds = 0;
  session.weapon.reason = reason;
  const glyph = combat.classState.spellGlyphs.find(row => row.state.phase === 'triggered' && row.state.released?.id === session.cast.id);
  if (glyph?.state.phase === 'triggered') glyph.state.remainingSeconds = 0;
}

export function advanceSpellWeaponTime(combat: CombatState, seconds: number) {
  let lostConcentration = false;
  for (const session of combat.classState.spellRolls) {
    if (!session.weapon?.seconds) continue;
    if (seconds >= session.weapon.seconds) {
      endSpellWeapon(combat, session, 'elapsed');
      if (combat.concentrationCastId === session.cast.id) lostConcentration = true;
    } else session.weapon.seconds -= seconds;
  }
  return lostConcentration;
}

function weaponAttackResolved(attack: SpellRollSession['instances'][number], tabletop: boolean) {
  return attack.outcome === 'miss' || !!attack.damage && (tabletop || attack.damage.applied);
}

export function spellWeaponAttackStatus(session: SpellRollSession, combat: CombatState, index: number, tabletop = false) {
  const weapon = session.weapon, batch = weapon?.batch;
  if (!weapon || !batch || index < batch.start || index >= batch.start + batch.targets.length) return null;
  const target = batch.targets[index - batch.start];
  const earlier = session.instances.slice(batch.start, index);
  const ready = !!weapon.seconds && !session.glyphEffectEnded && batch.turn === combat.classState.turn &&
    (batch.kind === 'initial' || combat.classState.ownTurn) && earlier.every(row => weaponAttackResolved(row, tabletop));
  return {target,ready};
}

export function spellWeaponControls(session: SpellRollSession, combat: CombatState, tabletop = false) {
  const weapon = session.weapon, rule = spellWeaponRule(session.cast.spellId);
  if (!weapon || !rule) return undefined;
  const inCastTurn = combat.classState.turn === session.cast.turn;
  const pending = session.instances.some(row => row.attack && !weaponAttackResolved(row, tabletop));
  const unrolled = weapon.batch?.turn === combat.classState.turn &&
    session.instances.slice(weapon.batch.start).some(row => !row.attack);
  const canPlace = !!weapon.seconds && !weapon.position;
  const canInitial = !!weapon.seconds && !!weapon.position && inCastTurn && !weapon.initialUsed;
  const bonusUsed = inCastTurn && !session.cast.glyphRelease && /bonus action/i.test(session.cast.effective.castingTime) ||
    weapon.lastBonusTurn === combat.classState.turn ||
    combat.turnMode === 'tracked' && !!(combat.classState.attacks.bonusUsed || combat.classState.monk.bonusUsed ||
      combat.classState.spellTiming.bonus || combat.classState.twoWeapon);
  const canRepeat = !!weapon.seconds && !!weapon.position && combat.classState.ownTurn &&
    !canInitial && !bonusUsed && !pending && !unrolled;
  return {...weapon, ...rule, canPlace, canInitial, canRepeat, pending, inCastTurn, boundTarget:glyphCreature(session.cast),
    canClose: !weapon.seconds && !pending};
}

export function spellCriticalThreshold(session: SpellRollSession) {
  return session.weapon ? spellWeaponRule(session.cast.spellId)?.critical ?? 20 : 20;
}
export function spellCriticalMultiplier(session: SpellRollSession, partId: string, critical: boolean) {
  if (!critical) return 1;
  return partId === 'spell-base' && session.weapon ? spellWeaponRule(session.cast.spellId)?.multiplier ?? 2 : 2;
}
