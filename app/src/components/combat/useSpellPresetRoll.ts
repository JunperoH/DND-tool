import { useState } from 'react';
import type { SpellCastRecord } from '../../../shared/spell-cast-state';
import { selectedSpellPresetParts } from '../../../shared/spell-preset-rolls';
export function useSpellPresetRoll(cast: SpellCastRecord, critical: boolean) {
  const [selected, setSelected] = useState(() => (cast.preset?.parts ?? []).filter(part => part.optional && part.enabled).map(part => part.id));
  const [confirmed, setConfirmed] = useState(false);
  const parts = selectedSpellPresetParts(cast, selected);
  const needsConfirmation = parts.some(part => part.condition.trim() || part.conditionEn?.trim());
  const valid = !needsConfirmation || confirmed;
  return { cast, critical, parts, confirmed, needsConfirmation, valid, setConfirmed,
    toggle: (id: string, checked: boolean) => { setSelected(checked ? [...selected, id] : selected.filter(value => value !== id)); setConfirmed(false); },
    choice: { presetParts: selected, presetConditionsConfirmed: needsConfirmation && confirmed },
  };
}
