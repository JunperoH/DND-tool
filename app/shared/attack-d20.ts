import type {RollRecord} from './combat.js';
import { keptD20 } from './d20-outcome.js';
/** Effective kept d20; original dice remain unchanged for the audit trail. */
export function attackNatural(record:RollRecord){
 const face = keptD20(record.rows[0]?.dice ?? [], record.mode);
 return face === null ? null : Math.max(record.d20Minimum ?? 1, face);
}
