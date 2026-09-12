import type {RollRecord} from './combat.js';
/** Effective kept d20; original dice remain unchanged for the audit trail. */
export function attackNatural(record:RollRecord){
 const dice=record.rows[0]?.dice??[];
 return dice.length?Math.max(record.d20Minimum??1,(record.mode==='disadvantage'?Math.min:Math.max)(...dice)):null;
}
