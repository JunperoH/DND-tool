import type { CharacterRecord } from '../../shared/character-document';
import type { CombatAction } from './combat-presets';
import { isUnpreparedSpell } from '../../shared/spell-source';

/** A compact starting set, independent of persisted favorites and remaining uses. */
export function recommendCombatActions(actions: CombatAction[], character: Pick<CharacterRecord, 'inventory'>): CombatAction[] {
  const equipped = new Set(character.inventory.filter(item => item.is_equipped).map(item => item.equipment_id));
  const candidates = actions.filter(action => !action.unavailable && (
    action.preset || action.weapon || action.classAbility === 'wild-shape' ||
    (action.category !== 'other' && (action.classAbility || action.parts.length || action.spell))
  )).filter(action => !action.spell || !isUnpreparedSpell(action.spell));
  const score = (action: CombatAction) => action.preset ? 100
    : action.classAbility === 'wild-shape' ? 95
    : action.weapon && equipped.has(action.sourceId) ? 90
    : action.spell?.level === 0 && (action.attackBonus !== undefined || action.save) ? 85
    : action.category === 'reaction' ? 80
    : action.classAbility ? 75
    : action.spell ? 60 - (action.spell.level ?? 0) : 40;
  const ranked = [...candidates].sort((a, b) => score(b) - score(a));
  // Reserve a place for each turn timing so a large spellbook cannot crowd out reactions.
  const selected = new Set<CombatAction>();
  for (const category of ['action', 'bonus', 'reaction'] as const) {
    const action = ranked.find(entry => entry.category === category);
    if (action) selected.add(action);
  }
  for (const action of ranked) {
    if (selected.size >= 8) break;
    selected.add(action);
  }
  return ranked.filter(action => selected.has(action));
}
