import { createCharacterRecord } from '../server/character-store.js';
import { readCombatState } from '../shared/combat.js';

/** Legacy turn-rule suites explicitly opt into tracking; the product defaults to manual recording. */
export function createTrackedCharacterRecord(...[db, payload, rules]: Parameters<typeof createCharacterRecord>) {
  return createCharacterRecord(db, { ...payload, combat_state_json: JSON.stringify({ ...readCombatState(payload.combat_state_json), turnMode: 'tracked' }) }, rules);
}
