import type { CombatState } from './combat.js';

/** A covered Wild Shape retains its life pool, but cannot maintain physical holds. */
export function activeDruidBodyId(combat: CombatState) {
  return combat.classState.polymorph ? undefined : combat.classState.druid.shape?.id;
}
