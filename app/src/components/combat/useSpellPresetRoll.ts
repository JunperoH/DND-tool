import { useState } from 'react';
import type { SpellCastRecord } from '../../../shared/spell-cast-state';
import { presetDiceCount, selectedSpellPresetParts } from '../../../shared/spell-preset-rolls';
const numbers = (raw: string) => raw.trim() ? raw.trim().split(/[\s,，]+/).map(Number) : [];
export function useSpellPresetRoll(cast: SpellCastRecord, critical: boolean, physical: boolean, maximize = false) {
  const [selected, setSelected] = useState(() => (cast.preset?.parts ?? []).filter(part => part.optional && part.enabled).map(part => part.id));
  const [confirmed, setConfirmed] = useState(false), [raw, setRaw] = useState<Record<string, string>>({});
  const parts = selectedSpellPresetParts(cast, selected);
  const needsConfirmation = parts.some(part => part.condition.trim() || part.conditionEn?.trim());
  const maximized = (part: typeof parts[number]) => maximize && part.count > 0 && ['lightning', 'thunder'].includes(part.damageType);
  const rolls = parts.map(part => maximized(part) ? [] : numbers(raw[part.id] ?? ''));
  const valid = (!needsConfirmation || confirmed) && (!physical || parts.every((part, index) => maximized(part) || rolls[index].length === presetDiceCount(part, critical) && rolls[index].every(value => Number.isInteger(value) && value >= 1 && value <= part.die)));
  return { cast, critical, physical, maximized, parts, selected, raw, confirmed, needsConfirmation, valid, setRaw, setConfirmed,
    toggle: (id: string, checked: boolean) => { setSelected(checked ? [...selected, id] : selected.filter(value => value !== id)); setConfirmed(false); },
    choice: { presetParts: selected, presetConditionsConfirmed: needsConfirmation && confirmed, presetRolls: physical ? rolls : undefined },
  };
}
