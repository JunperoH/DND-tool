import { z } from 'zod';
import type { CombatState } from './combat.js';

export const wardSpells = ['snare', 'cordon-of-arrows', 'guardian-of-faith'] as const;
export const isTrackedWard = (spellId: string): spellId is typeof wardSpells[number] =>
  wardSpells.some(spell => spell === spellId);

const name = z.string().trim().min(1).max(100);
export const wardPlacementSchema = z.object({
  location: z.string().trim().min(1).max(120),
  confirmed: z.literal(true),
  ammunition: z.enum(['arrow', 'bolt']).optional(),
  exempt: z.array(name).max(40).default([]),
});

export const wardStateSchema = z.object({
  kind: z.enum(wardSpells),
  phase: z.enum(['placing', 'active', 'ended']),
  fixedLocation: z.string().trim().max(120).optional(),
  placement: wardPlacementSchema.optional(),
  remainingSeconds: z.number().int().min(0).max(57600),
  remainingAmmo: z.number().int().min(0).max(18).optional(),
  damageDealt: z.number().int().min(0).max(100).optional(),
  caught: name.optional(),
  lastEscapeTurn: z.number().int().positive().optional(),
  endedReason: z.enum(['dispelled', 'time', 'released', 'evaded', 'ammunition', 'damage-limit']).optional(),
  latest: z.object({
    event: z.string(), target: name, total: z.number().int().nullable(), result: z.enum(['passed', 'failed']),
    dice: z.array(z.number().int().min(1).max(20)).max(2), damage: z.number().int().nonnegative().optional(),
  }).optional(),
  visits: z.array(z.object({target: name, turn: z.number().int().positive(), entered: z.boolean(), ended: z.boolean()})).max(40).default([]),
  pending: z.object({target: name, index: z.number().int().min(0).max(39), saveId: z.string().uuid(),
    type: z.enum(['piercing', 'radiant']), rolled: z.number().int().positive(), dealt: z.number().int().nonnegative()}).optional(),
});
export type SpellWard = z.infer<typeof wardStateSchema>;

export function endSpellWard(combat: CombatState, castId: string, ward: SpellWard, reason: NonNullable<SpellWard['endedReason']>) {
  ward.phase = 'ended';
  ward.endedReason = reason;
  ward.caught = undefined;
  ward.remainingSeconds = 0;
  const glyph = combat.classState.spellGlyphs.find(record => record.state.phase === 'triggered' && record.state.released?.id === castId);
  if (glyph?.state.phase === 'triggered') glyph.state.remainingSeconds = 0;
}

export function advanceSpellWardTime(combat: CombatState, seconds: number) {
  for (const session of combat.classState.spellSaves) {
    const ward = session.ward;
    if (!ward || ward.phase === 'ended') continue;
    ward.remainingSeconds = Math.max(0, ward.remainingSeconds - seconds);
    if (!ward.remainingSeconds) endSpellWard(combat, session.cast.id, ward, 'time');
  }
}
