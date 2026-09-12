import { z } from 'zod';
import type { SpellCastRecord } from './spell-cast-state.js';
import { CharacterRuntimeError } from './character-runtime.js';

export const spellPresetRollChoice = {
  presetParts: z.array(z.string().min(1).max(160)).max(12).default([]),
  presetConditionsConfirmed: z.boolean().default(false),
  presetRolls: z.array(z.array(z.number().int().min(1).max(100)).max(100)).max(12).optional(),
};
type Part = NonNullable<SpellCastRecord['preset']>['parts'][number];
export function selectedSpellPresetParts(cast: SpellCastRecord, optionalIds: string[]) {
  return (cast.preset?.parts ?? []).filter(part => !part.optional || optionalIds.includes(part.id));
}
export const presetDiceCount = (part: Pick<Part, 'count' | 'critical' | 'damageType'>, critical: boolean) => part.count * (critical && part.critical && part.damageType !== 'healing' ? 2 : 1);
/** Saved custom groups are declarations by the player, never automatic proof of a
 * class resource, trigger, or mark. Freeze their formula when the source is cast. */
export function rollSpellPresetParts(cast: SpellCastRecord, choice: { presetParts: string[]; presetConditionsConfirmed: boolean; presetRolls?: number[][] }, critical: boolean, die: (sides: number) => number, maximize = false) {
  const configured = cast.preset?.parts ?? [];
  if (new Set(choice.presetParts).size !== choice.presetParts.length || choice.presetParts.some(id => !configured.some(part => part.id === id && part.optional))) throw new CharacterRuntimeError('Choose each optional group from this cast preset once');
  const parts = selectedSpellPresetParts(cast, choice.presetParts);
  if (parts.some(part => part.condition.trim() || part.conditionEn?.trim()) && !choice.presetConditionsConfirmed) throw new CharacterRuntimeError('Confirm the selected preset conditions and any separate resource costs');
  if (choice.presetRolls && choice.presetRolls.length !== parts.length) throw new CharacterRuntimeError('Enter raw dice for each selected preset group');
  return parts.map((part, index) => {
    const count = presetDiceCount(part, critical), maximized = maximize && ['lightning', 'thunder'].includes(part.damageType) && count > 0;
    if (maximized && choice.presetRolls?.[index].length) throw new CharacterRuntimeError('Maximized preset groups use automatic maximum dice');
    const values = maximized ? Array<number>(count).fill(part.die) : choice.presetRolls?.[index] ?? Array.from({ length: count }, () => die(part.die));
    if (values.length !== count || values.some(value => !Number.isInteger(value) || value < 1 || value > part.die)) throw new CharacterRuntimeError(`Enter ${count} raw d${part.die} results for ${part.name}`);
    return { ...(maximized ? {maximized: true} : {}), id: `preset:${part.id}`, name: part.name, nameEn: part.nameEn || part.name, count: part.count, sides: part.die, bonus: part.resolvedBonus,
      type: part.damageType, critical: part.critical, dice: values.map(value => ({ original: value, value, rerolled: false })),
      total: Math.max(0, values.reduce((sum, value) => sum + value, part.resolvedBonus)),
    };
  });
}
