import { readCombatState } from '../shared/combat.js';

/** Turn-limit suites explicitly choose tracking when creating their test actors. */
export function trackedCreationBody(path: string, method: string, body: unknown): unknown {
  if (path !== '/characters' || method !== 'POST') return body;
  if (!body || typeof body !== 'object') throw new Error('A tracked actor needs a character payload');
  const payload = body as { combat_state_json?: string | null };
  return { ...payload, combat_state_json: JSON.stringify({ ...readCombatState(payload.combat_state_json), turnMode: 'tracked' }) };
}
