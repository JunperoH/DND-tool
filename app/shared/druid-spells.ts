import type { CharacterRecord } from './character-document.js';
import { readCombatState } from './combat.js';
import { hasCombatFeature, parseCombatJson } from './combat-character.js';
import { DRUID_FEATURES as F } from './wild-shape-forms.js';

export function wildShapeSpellIssue(character: CharacterRecord, spell: { components?: string | null; material?: string | null }, castingClass: string | null) {
  if (!readCombatState(character.combat_state_json).classState.druid.shape) return null;
  if (!hasCombatFeature(character, 'druid', 18, F.beastSpells)) return 'Wild Shape prevents spellcasting before Beast Spells';
  if (castingClass !== 'druid') return 'Beast Spells only permits your druid spells';
  const components = parseCombatJson<unknown>(spell.components, null);
  if (!Array.isArray(components)) return 'Spell components are unavailable';
  if (!components.includes('M')) return null;
  if (!hasCombatFeature(character, 'druid', 20, F.archdruid)) return 'Beast Spells cannot provide material components';
  if (!spell.material || /\b(?:consum\w*|worth|cost\w*)\b|\d[\d,]*\s*(?:cp|sp|ep|gp|pp|gold|silver|copper|platinum)\b/i.test(spell.material)) {
    return 'Archdruid cannot ignore priced or consumed material components';
  }
  return null;
}
