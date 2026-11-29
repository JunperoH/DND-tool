import type { CharacterRecord } from '../shared/character-document.js';
import type { CombatState } from '../shared/combat.js';
import { classLevel } from '../shared/combat-character.js';
import { ARTIFICER_CANTRIP_UNLOCKS } from '../shared/artificer-cantrip-state.js';
import { cantripLearningSummary, reconcileArtificerCantrips } from '../shared/artificer-cantrips.js';
import { readSpellList } from './routes/spells.js';

export function desktopArtificerCantrips(character: CharacterRecord, combat: CombatState) {
  const level = classLevel(character, 'artificer');
  if (!level) return undefined;
  const catalog = readSpellList({classId: 'artificer', level: 0});
  const ids = new Set(catalog.map(row => String(row.id)));
  const rules = {spell: (id: string) => ids.has(id) ? {level: 0} : null,
    spellClasses: (id: string) => ids.has(id) ? ['artificer'] : []};
  const artificer = {...combat.classState.artificer, cantrips: structuredClone(combat.classState.artificer.cantrips)};
  const draft = {...combat, classState: {...combat.classState, artificer}};
  reconcileArtificerCantrips(character, draft, rules);
  const state = artificer.cantrips!;
  const names = new Map(character.spells.map(row => [row.spell_id, row.name_zh || row.name_en || row.spell_id]));
  for (const row of catalog) names.set(String(row.id), String(row.name_zh || row.name_en || row.id));
  const count = ARTIFICER_CANTRIP_UNLOCKS.filter(unlock => unlock <= level).length;
  return {
    level, slots: state.slots.slice(0, count), reserved: state.slots.slice(count).filter(Boolean),
    unlocks: ARTIFICER_CANTRIP_UNLOCKS, pending: state.pendingLevels, review: state.review,
    receipt: state.changes[0], names: Object.fromEntries(names), catalog,
    ...cantripLearningSummary(state, level),
  };
}
