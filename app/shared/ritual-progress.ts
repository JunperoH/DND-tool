import type { CombatState } from './combat.js';
export const ritualRecords = (combat: CombatState) => [...combat.classState.wizardRituals, ...combat.classState.artificer.rituals];
export const activeRitual = (combat: CombatState) => ritualRecords(combat).find(ritual => ritual.status === 'casting');
