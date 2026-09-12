import { CharacterRuntimeError } from './character-runtime.js';
import { SORCERER_SPELL_UNLOCKS, type SorcererLearning } from './sorcerer-learning-state.js';

export type SorcererKnowledge = { spell: string; minLevel: number; divine: boolean };
const count = (level: number) => SORCERER_SPELL_UNLOCKS.filter(at => at <= level).length;
const reject = () => { throw new CharacterRuntimeError('术士每个新等级只能替换一个已知法术（包括神圣魔法赠法）；删除、休息或重升旧等级不会返还机会 / Each new sorcerer level permits one known-spell replacement, including Divine Magic; deletion, rests and regained levels do not refund it'); };

export function initialSorcererLearning(level: number, knowledge: SorcererKnowledge[], review: string[] = []): SorcererLearning {
  const normal = knowledge.filter(row => !row.divine), divine = knowledge.filter(row => row.divine);
  const issues = [...review];
  if (normal.length > count(level) || divine.length > 1 || new Set(knowledge.map(row => row.spell)).size !== knowledge.length
      || knowledge.some(row => row.minLevel > level)) issues.push('已知法术数量或环级需要核对 / Review the number and levels of known spells');
  return { level, highestLevel: level,
    slots: Array.from({length: count(level)}, (_, index) => ({spell: issues.length ? null : normal[index]?.spell ?? null, trainedAt: level})),
    divine: divine.length === 1 && !issues.length ? {spell: divine[0].spell, trainedAt: level} : null,
    pendingLevels: [], replacedLevels: [], review: issues, changes: [] };
}

/** Deleted rows retain their learning slot. Allocation uses actual class levels, never shared slots. */
export function advanceSorcererLearning(previous: SorcererLearning, level: number, knowledge: SorcererKnowledge[], divineAvailable: boolean): SorcererLearning {
  const state = structuredClone(previous);
  if (state.review.length) throw new CharacterRuntimeError('先核对原角色的术士法术来源及数量，再调整学习记录 / Review the original sorcerer spell sources and counts before changing its learning record');
  if (level < 0 || level > 20 || state.level > state.highestLevel || state.slots.length !== count(state.highestLevel)
      || new Set(state.replacedLevels).size !== state.replacedLevels.length || new Set(state.pendingLevels).size !== state.pendingLevels.length
      || state.replacedLevels.some(at => at > state.highestLevel) || state.pendingLevels.some(at => at > state.highestLevel || state.replacedLevels.includes(at))
      || [...state.slots, ...(state.divine ? [state.divine] : [])].some(slot => slot.trainedAt > state.highestLevel))
    throw new CharacterRuntimeError('术士学习记录不一致 / Inconsistent sorcerer learning record');
  if (new Set(knowledge.map(row => row.spell)).size !== knowledge.length || knowledge.some(row => row.minLevel > level)
      || knowledge.filter(row => !row.divine).length > count(level) || knowledge.filter(row => row.divine).length > Number(divineAvailable))
    throw new CharacterRuntimeError('术士已知法术超出本职业数量、环级或赠法来源限制 / Sorcerer spells exceed the class count, spell level or grant-source limits');
  if (level > state.highestLevel) {
    state.pendingLevels.push(...Array.from({length: level - state.highestLevel}, (_, index) => state.highestLevel + index + 1));
    for (let index = state.slots.length; index < count(level); index++) state.slots.push({spell:null, trainedAt:SORCERER_SPELL_UNLOCKS[index]});
    state.highestLevel = level;
  }
  if (level < state.level) state.pendingLevels = [];
  state.level = level;
  const wanted = new Set(knowledge.map(row => row.spell));
  const old = [...state.slots, ...(state.divine ? [state.divine] : [])].flatMap(slot => slot.spell ? [slot.spell] : []);
  const used: number[] = [];
  const additions = knowledge.filter(row => ![...state.slots, ...(state.divine ? [state.divine] : [])].some(slot => slot.spell === row.spell))
    .sort((a,b) => b.minLevel-a.minLevel || Number(b.divine)-Number(a.divine) || a.spell.localeCompare(b.spell));
  for (const entry of additions) {
    if (entry.divine && !state.divine) state.divine = {spell:null,trainedAt:level};
    const slots = entry.divine ? [state.divine!] : state.slots.slice(0,count(level));
    const empty = slots.filter(slot => slot.spell === null && slot.trainedAt >= entry.minLevel).sort((a,b) => a.trainedAt-b.trainedAt)[0];
    if (empty) { empty.spell = entry.spell; continue; }
    const at = state.pendingLevels.filter(at => at <= level && at >= entry.minLevel && !used.includes(at)).sort((a,b)=>a-b)
      .find(at => slots.some(slot => slot.spell !== null && !wanted.has(slot.spell) && slot.trainedAt < at));
    if (at === undefined) reject();
    const slot = slots.find(slot => slot.spell !== null && !wanted.has(slot.spell) && slot.trainedAt < at!)!;
    slot.spell = entry.spell; slot.trainedAt = at!; used.push(at!);
  }
  // A remembered ordinary spell cannot be relabelled as the bonus spell (or vice versa).
  if (knowledge.some(row => row.divine ? state.divine?.spell !== row.spell : !state.slots.slice(0,count(level)).some(slot => slot.spell === row.spell))) reject();
  state.pendingLevels = state.pendingLevels.filter(at => !used.includes(at));
  state.replacedLevels.push(...used); state.replacedLevels.sort((a,b)=>a-b);
  const learned = knowledge.filter(row=>!old.includes(row.spell)).map(row=>row.spell), forgotten = old.filter(id=>!wanted.has(id));
  if (learned.length || used.length) state.changes = [{at:new Date().toISOString(),level,learned,forgotten,replacedLevels:used},...state.changes].slice(0,40);
  return state;
}
