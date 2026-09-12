import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import { readCombatState } from '../../../shared/combat';
import { artificerMaterialRequirement, resolveArtificerFocus, artificerFocusOptions } from '../../../shared/artificer-focus';
import { artificerFocusSchema, type ArtificerFocusChoice } from '../../../shared/artificer-focus-state';
export function useArtificerFocus(character: CharacterRecord, spell: {material?: string | null} | undefined, castingClass: string | null | undefined) {
  const [itemKey, setItemKey] = useState(''), [held, setHeld] = useState(false), [confirmed, setConfirmed] = useState(false);
  const [materials, setMaterials] = useState<Record<string, string>>({});
  const required = castingClass === 'artificer', requirement = artificerMaterialRequirement({material: spell?.material ?? null});
  const wornArmor = artificerFocusOptions(character).find(o => o.itemKey === itemKey)?.kind === 'arcane-armor';
  const parsed = artificerFocusSchema.safeParse({itemKey, held: wornArmor ? false : held, ...(wornArmor && held ? {worn: true} : {}),
    materials: requirement ? {requirementsConfirmed: confirmed, items: Object.entries(materials).map(([itemKey, quantity]) => ({itemKey, quantity: quantity.trim() ? Number(quantity) : NaN}))} : undefined});
  let choice: ArtificerFocusChoice | undefined;
  if (required && parsed.success) {
    try {resolveArtificerFocus(character, readCombatState(character.combat_state_json), {material: spell?.material ?? null}, parsed.data); choice = parsed.data;} catch { /* Show the incomplete choice, but keep casting disabled. */ }
  }
  return {required, wornArmor, choice, blocked: required && !choice, itemKey, setItemKey, held, setHeld, materials, setMaterials, confirmed, setConfirmed, requirement};
}
