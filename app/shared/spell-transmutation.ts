import { TRANSMUTABLE_TYPES } from './spell-transmutation-state.js';
import { spellRollDefinitions } from './spell-roll-definitions.js';

type Spell = { id?: string | number; spell_id?: string; damage_json?: string | null };
const audited: Record<string, readonly string[]> = {
  'ice-knife': ['cold'], 'meteor-swarm': ['fire'],
  'dragon-breath': ['acid', 'cold', 'fire', 'lightning', 'poison'],
  'illusory-dragon': ['acid', 'cold', 'fire', 'lightning', 'poison'],
  'prismatic-spray': ['acid', 'cold', 'fire', 'lightning', 'poison'],
  'prismatic-wall': ['acid', 'cold', 'fire', 'lightning', 'poison'],
};
/** Damage eligibility is read from audited effects or structured types, not incidental words. */
export function transmutableDamageTypes(spell: Spell) {
  const id = spell.spell_id ?? (typeof spell.id === 'string' ? spell.id : '');
  const definition = spellRollDefinitions[id];
  let candidates: readonly string[] = audited[id] ?? (definition ? definition.choices ?? [definition.type, ...(definition.extraParts ?? []).map(part => part.type)] : []);
  if (!candidates.length) {
    try {
      const data: unknown = JSON.parse(spell.damage_json ?? 'null');
      if (data && typeof data === 'object' && 'damage_type' in data) {
        const type = data.damage_type;
        if (type && typeof type === 'object' && 'index' in type && typeof type.index === 'string') candidates = [type.index];
      }
    } catch { /* An unknown effect needs a rule profile before charging for conversion. */ }
  }
  return TRANSMUTABLE_TYPES.filter((type) => candidates.includes(type));
}
