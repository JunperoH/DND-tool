import { SPELL_DAMAGE_TYPES } from './spell-roll-state.js';
import { spellRollDefinitions, type SpellRollDefinition } from './spell-roll-definitions.js';

export type SpellDamageSource = { id?: string | number; spell_id?: string; level?: number | null; duration?: string | null;
  attack_type?: string | null; damage_json?: string | null; dc_json?: string | null; desc_en?: string | null };
const spellId = (spell: SpellDamageSource) => spell.spell_id ?? (typeof spell.id === 'string' ? spell.id : '');
function data(spell: SpellDamageSource): Record<string, unknown> {
  try { const value: unknown = JSON.parse(spell.damage_json ?? 'null'); return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
  catch { return {}; }
}
// These tables describe only one part of a staged, optional, or mixed-type effect.
const manualEffects = new Set(['acid-arrow', 'magic-missile', 'feeblemind', 'flame-strike', 'freezing-sphere']);
const supplementalDamage = new Set(['ravenous-void', 'reality-break']);
/** Missing automation still offers a cast-bound damage log; incidental damage triggers do not. */
export function hasSpellDamage(spell: SpellDamageSource) {
  if (spellRollDefinitions[spellId(spell)] || supplementalDamage.has(spellId(spell))) return true;
  const damage = data(spell);
  if (damage.damage_type && (damage.damage_at_slot_level || damage.damage_at_character_level)) return true;
  const description = spell.desc_en ?? '';
  return /\b\d+d\d+\b[^.!?\n]{0,60}\bdamage\b/i.test(description)
    || /\b(?:takes?|deals?)\s+\d+\s+(?:acid|cold|fire|force|lightning|necrotic|poison|psychic|radiant|thunder|bludgeoning|piercing|slashing)\s+damage\b/i.test(description)
    || /\b(?:takes?|deals?)\s+(?:(?:force|bludgeoning)\s+)?damage\s+equal\b/i.test(description);
}
/** Only a single, typed damage term from a complete level table can become an automatic roll. */
export function automaticSpellDamage(spell: SpellDamageSource, castLevel: number, characterLevel: number): SpellRollDefinition | null {
  const fixed = spellRollDefinitions[spellId(spell)];
  if (fixed) return fixed;
  if (manualEffects.has(spellId(spell)) || (spell.level !== 0 && spell.duration?.trim() !== 'Instantaneous')) return null;
  const damage = data(spell), type = damage.damage_type;
  const damageType = type && typeof type === 'object' && 'index' in type ? SPELL_DAMAGE_TYPES.find(key => key === type.index) : undefined;
  if (!damageType) return null;
  const attack = spell.attack_type === 'melee' || spell.attack_type === 'ranged';
  if (!attack && !spell.dc_json) return null;
  const table = spell.level === 0 ? damage.damage_at_character_level : damage.damage_at_slot_level;
  if (!table || typeof table !== 'object' || Array.isArray(table)) return null;
  const level = spell.level === 0 ? characterLevel : castLevel;
  const entry = Object.entries(table).filter(([key, formula]) => /^\d+$/.test(key) && Number(key) <= level && typeof formula === 'string')
    .sort(([a], [b]) => Number(b) - Number(a))[0];
  if (!entry) return null;
  const parsed = String(entry[1]).match(/^\s*(\d+)d(\d+)(?:\s*\+\s*(\d+))?\s*$/i);
  if (!parsed || Number(parsed[1]) < 1 || Number(parsed[1]) > 50 || ![4,6,8,10,12,20].includes(Number(parsed[2]))) return null;
  return { kind: attack ? 'attack' : 'save', count: Number(parsed[1]), sides: Number(parsed[2]), bonus: Number(parsed[3] ?? 0), type: damageType };
}
