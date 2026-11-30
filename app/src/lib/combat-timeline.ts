import { rollKindLabel, type CombatState } from '../../shared/combat.js';
import { combatSpellCasts, spellCastCost } from './combat-costs.js';

export function combatTimelineEntries(state: CombatState, casts = combatSpellCasts(state)) {
  const events = new Map(state.classState.events.map(event => [event.id, event]));
  const ids = new Set([...state.history, ...casts].map(record => record.id));
  const saveIds = new Set([
    ...state.classState.spellSaves.flatMap(session => session.targets.flatMap(target => target.saves.map(save => save.id))),
    ...state.classState.concentrationChecks.flatMap(check => check.rollIds),
  ]);
  return [
    ...state.history.map(roll => {
      const event = events.get(roll.id);
      return {
        kind: 'roll' as const, id: roll.id, at: roll.at,
        name: roll.name, nameEn: roll.nameEn || roll.name,
        savingThrow: roll.purpose === 'save', total: roll.total,
        detail: rollKindLabel(roll, true), detailEn: rollKindLabel(roll, false),
        extended: event?.summary, extendedEn: event?.summaryEn,
      };
    }),
    ...casts.map(cast => ({
      kind: 'cast' as const, id: cast.id, at: cast.at, name: cast.name, nameEn: cast.nameEn,
      savingThrow: false, detail: spellCastCost(cast, true) || '已施放', detailEn: spellCastCost(cast, false) || 'Cast',
    })),
    ...state.classState.events.filter(event => !ids.has(event.id)).map(event => ({
      kind: 'event' as const, id: event.id, at: event.at, name: event.name, nameEn: event.nameEn,
      savingThrow: saveIds.has(event.id) || /豁免/.test(event.name) || /\b(?:saving throw|save)\b/i.test(event.nameEn),
      detail: event.summary, detailEn: event.summaryEn,
    })),
    ...(state.notes ?? []).map(note => ({ kind: 'note' as const, savingThrow: false, ...note })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}
