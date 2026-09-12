import type { CharacterRuntimeAction, CharacterRuntimeState } from './character-runtime.js';
import type { CombatState, RollRecord } from './combat.js';

/** Base-body rolls need the same receipt as form rolls; rests also record the selected recovery. */
export function recordHitDiceHistory(combat: CombatState, before: CharacterRuntimeState, after: CharacterRuntimeState, action: CharacterRuntimeAction, id: string) {
  const at = new Date().toISOString();
  if (action.type === 'spendHitDie' && !before.wildShape) {
    const name = '生命骰', nameEn = 'Hit Die', bonus = before.constitutionModifier ?? 0;
    const pool = 'classId' in action ? before.hitDicePools?.[action.classId] : undefined;
    const total = 'roll' in action ? Math.max(0, action.roll + bonus) : action.healing;
    const formula = pool ? `1d${pool.die} ${bonus >= 0 ? '+' : '-'} ${Math.abs(bonus)}` : String(total);
    combat.history = [{id, name, nameEn, at, kind: 'damage', purpose: 'healing', mode: 'normal', manual: true, critical: false, formula, total,
      rows: [{name, nameEn, damageType: 'healing', dice: 'roll' in action ? [action.roll] : [], bonus: pool ? bonus : total, total}]} satisfies RollRecord, ...combat.history].slice(0, 20);
    combat.classState.events = [{id, name, nameEn, at,
      summary: `${formula} = ${total}；实际恢复 ${after.currentHp - before.currentHp} HP；生命骰已用 ${before.hitDiceUsed} → ${after.hitDiceUsed}`,
      summaryEn: `${formula} = ${total}; ${after.currentHp - before.currentHp} HP restored; spent Hit Dice ${before.hitDiceUsed} → ${after.hitDiceUsed}`}, ...combat.classState.events].slice(0, 20);
  }
  if (action.type === 'longRest') {
    const original = before.wildShape && !after.wildShape ? before.wildShape.original : before;
    const count = original.hitDiceUsed - after.hitDiceUsed;
    const dice = Object.entries(original.hitDicePools ?? {}).flatMap(([key, pool]) => {
      const recovered = pool.used - (after.hitDicePools?.[key]?.used ?? 0);
      return recovered > 0 ? [`d${pool.die} × ${recovered}`] : [];
    }).join(', ');
    combat.classState.events = [{id, name: '长休生命骰恢复', nameEn: 'Long rest Hit Dice recovery', at,
      summary: `恢复 ${count} 枚生命骰${dice ? `（${dice}）` : ''}；已用 ${original.hitDiceUsed} → ${after.hitDiceUsed}`,
      summaryEn: `Recovered ${count} Hit Dice${dice ? ` (${dice})` : ''}; spent ${original.hitDiceUsed} → ${after.hitDiceUsed}`}, ...combat.classState.events].slice(0, 20);
  }
}
