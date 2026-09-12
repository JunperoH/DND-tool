import type { z } from 'zod';
import { infusionLearningSchema } from './infusion-state.js';

export type InfusionLearning = z.infer<typeof infusionLearningSchema>;
export interface InfusionKnowledge { key: string; minLevel: number; name: string; nameEn: string }
const unlocks = [2, 2, 2, 2, 6, 6, 10, 10, 14, 14, 18, 18];

export function initialInfusionLearning(level: number, knowledge: InfusionKnowledge[]): InfusionLearning {
  return {version: 1, level, highestLevel: level, pendingLevel: null, replacedLevels: [],
    slots: unlocks.filter(unlock => unlock <= level).map((_, index) => ({trainedAt: level, knowledge: knowledge[index]?.key ?? null}))};
}

/** Allocate new knowledge against unused slots or distinct new level-up events.
 * Removed knowledge keeps its slot occupied, so deletion cannot mint a new pick.
 */
export function advanceInfusionLearning(previous: InfusionLearning, level: number, knowledge: InfusionKnowledge[]) {
  const state = structuredClone(previous);
  if (state.level > state.highestLevel || state.slots.length !== unlocks.filter(unlock => unlock <= state.highestLevel).length
    || state.slots.some((slot, index) => slot.trainedAt < unlocks[index] || slot.trainedAt > state.highestLevel)
    || new Set(state.slots.flatMap(slot => slot.knowledge ? [slot.knowledge] : [])).size !== state.slots.filter(slot => slot.knowledge).length
    || new Set(state.replacedLevels).size !== state.replacedLevels.length || state.replacedLevels.some(used => used > state.highestLevel)
    || (state.pendingLevel !== null && (state.pendingLevel !== state.level || state.pendingLevel !== state.highestLevel || state.replacedLevels.includes(state.pendingLevel)))) {
    throw new Error('注法升级记录不一致，请核对原始角色记录 / Inconsistent infusion advancement record; review the original character');
  }
  const opportunities = level > state.highestLevel
    ? Array.from({length: level - state.highestLevel}, (_, i) => state.highestLevel + i + 1)
    : level === state.level && state.pendingLevel !== null ? [state.pendingLevel] : [];
  if (level > state.highestLevel) {
    for (let i = state.slots.length; i < unlocks.length && unlocks[i] <= level; i++) state.slots.push({trainedAt: unlocks[i], knowledge: null});
    state.highestLevel = level;
  }
  knowledge = knowledge.map(entry => {
    const base = entry.key.split('|')[0];
    // Complete an initially unfilled item choice once. Clearing that choice
    // later keeps the remembered item, so it cannot create another free choice.
    if (entry.key.includes('|')) {
      const incomplete = state.slots.find(slot => slot.knowledge === base && slot.trainedAt >= entry.minLevel);
      if (incomplete) incomplete.knowledge = entry.key;
    } else {
      const remembered = state.slots.find(slot => slot.knowledge?.startsWith(`${base}|`));
      if (remembered) return {...entry, key: remembered.knowledge!};
    }
    return entry;
  });
  const wanted = new Set(knowledge.map(item => item.key));
  const additions = knowledge.filter(item => !state.slots.some(slot => slot.knowledge === item.key)).sort((a, b) => b.minLevel - a.minLevel || a.key.localeCompare(b.key));
  const used: number[] = [];
  for (const entry of additions) {
    const free = state.slots.map((slot, index) => ({slot, index}))
      .filter(({slot, index}) => slot.knowledge === null && unlocks[index] <= level && slot.trainedAt >= entry.minLevel)
      .sort((a, b) => a.slot.trainedAt - b.slot.trainedAt)[0];
    if (free) { free.slot.knowledge = entry.key; continue; }
    const at = opportunities.find(at => at >= entry.minLevel && !used.includes(at)
      && state.slots.some((slot, index) => slot.knowledge !== null && !wanted.has(slot.knowledge) && unlocks[index] <= at));
    if (at === undefined) throw new Error('没有可用的注法学习或升级替换机会；每个新奇械师等级只能替换一项，删除知识或重升旧等级不会返还机会 / No infusion learning or replacement opportunity remains; each new artificer level allows one replacement, and deleting knowledge or regaining an old level does not refund it');
    const slot = state.slots.find((slot, index) => slot.knowledge !== null && !wanted.has(slot.knowledge) && unlocks[index] <= at)!;
    slot.knowledge = entry.key; slot.trainedAt = at; used.push(at);
  }
  state.replacedLevels = [...state.replacedLevels, ...used].sort((a, b) => a - b);
  const pending = opportunities.includes(level) && !used.includes(level) ? level : null;
  state.pendingLevel = pending;
  state.level = level;
  return {state, used};
}
