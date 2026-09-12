import {tranceMinimum} from './trance-order-state.js';
import {tidesReady,consumeTides} from './tides-chaos.js';
import { abilityCheckMode, rememberAbilityCheck } from './ability-checks.js';
import { spellPoolName } from './spell-slots.js';
import { advanceCombatTime as advanceBardTime } from './combat-time.js';
export { advanceCombatTime as advanceBardTime } from './combat-time.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { combatAbilityModifier, combatProficiency, hasCombatFeature, parseCombatJson } from './combat-character.js';

export const SILVER_TONGUE = 'eloquence--silver-tongue--lvl3';
export const UNIVERSAL_SPEECH = 'eloquence--universal-speech--lvl6';
export const WORDS_OF_TERROR = 'whispers--words-of-terror--lvl3';
export const MANTLE_OF_WHISPERS = 'whispers--mantle-of-whispers--lvl6';
export const SHADOW_LORE = 'whispers--shadow-lore--lvl14';
const target = z.string().trim().min(1).max(100);
const check = { mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'), fearSourceVisible: z.boolean().default(false),
  rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional() };
const save = z.enum(['pending', 'passed', 'failed', 'immune']);
export const bardSocialSelectionSchemas = [
  z.object({ ability: z.literal('silver-tongue'), skill: z.enum(['persuasion', 'deception']), ...check }),
  z.object({ ability: z.literal('universal-speech'), targets: z.array(target).min(1).max(20), within60: z.literal(true),
    payment: z.discriminatedUnion('pool', [z.object({ pool: z.literal('free') }), z.object({ pool: z.enum(['regular', 'created']), level: z.number().int().min(1).max(9) }), z.object({ pool: z.literal('pact') })]) }),
  z.object({ ability: z.literal('words-of-terror'), target, source: target, privateHumanoidMinute: z.literal(true), save: save.default('pending') }),
  z.object({ ability: z.literal('mantle-of-whispers'), persona: target, humanoidDiedWithin30: z.literal(true) }),
  z.object({ ability: z.literal('use-whisper-shadow'), shadowId: z.string().uuid() }),
  z.object({ ability: z.literal('end-whisper-disguise') }),
  z.object({ ability: z.literal('whisper-disguise-check'), ...check, insight: z.number().int().min(-1000).max(100000).optional() }),
  z.object({ ability: z.literal('shadow-lore'), target, within30: z.literal(true), sharesLanguage: z.boolean(), canHear: z.boolean(), save: save.default('pending') }),
  z.object({ ability: z.literal('bard-social-save'), effectId: z.string().uuid(), result: z.enum(['passed', 'failed', 'immune']) }),
  z.object({ ability: z.literal('end-bard-influence'), effectId: z.string().uuid(), reason: z.enum(['target-attacked', 'ally-witnessed', 'caster-party-harmed', 'table']) }),
  z.object({ ability: z.literal('bard-social-time'), minutes: z.number().int().min(1).max(480) }),
] as const;
type Selection = z.infer<(typeof bardSocialSelectionSchemas)[number]>;
export const bardSocialProfiles = {
  'silver-tongue': { classId: 'bard', level: 3, category: 'other', name: '巧舌如簧', nameEn: 'Silver Tongue' },
  'universal-speech': { classId: 'bard', level: 6, category: 'action', name: '统一言说', nameEn: 'Universal Speech' },
  'words-of-terror': { classId: 'bard', level: 3, category: 'other', name: '恶毒言辞', nameEn: 'Words of Terror' },
  'mantle-of-whispers': { classId: 'bard', level: 6, category: 'reaction', name: '低语光环', nameEn: 'Mantle of Whispers' },
  'shadow-lore': { classId: 'bard', level: 14, category: 'action', name: '阴暗学识', nameEn: 'Shadow Lore' },
} as const;
export type BardSocialAbility = keyof typeof bardSocialProfiles;
export function isBardSocialAbility(key: string): key is BardSocialAbility { return Object.hasOwn(bardSocialProfiles, key); }
export function isBardSocialSelection(selection: { ability: string }): selection is Selection { return bardSocialSelectionSchemas.some((schema) => schema.shape.ability.value === selection.ability); }
const featureIds: Record<BardSocialAbility, string> = { 'silver-tongue': SILVER_TONGUE, 'universal-speech': UNIVERSAL_SPEECH, 'words-of-terror': WORDS_OF_TERROR, 'mantle-of-whispers': MANTLE_OF_WHISPERS, 'shadow-lore': SHADOW_LORE };
export const bardSocialFeatureMatches = (id: string, key: string) => isBardSocialAbility(key) && featureIds[key] === id;
export const bardSaveDC = (character: CharacterRecord) => 8 + combatProficiency(character) + combatAbilityModifier(character, 'cha');
export const speechTargetLimit = (character: CharacterRecord) => Math.max(1, combatAbilityModifier(character, 'cha'));
export function bardSocialCheckBonus(character: CharacterRecord, skill: 'persuasion' | 'deception') {
  const snapshot = character.derived?.snapshot;
  // The server re-derives this snapshot for every command; saved snapshots may be stale.
  if (snapshot?.skillBonuses[skill] !== undefined) return snapshot.skillBonuses[skill];
  const proficient = parseCombatJson<string[]>(character.skill_prof_json, []).includes(skill);
  const proficiency = combatProficiency(character);
  return combatAbilityModifier(character, 'cha') + (proficient ? proficiency : hasCombatFeature(character, 'bard', 2, 'jack-of-all-trades') ? Math.floor(proficiency / 2) : 0);
}
export function socialCheckMode(character: CharacterRecord, combat: CombatState, mode: 'normal' | 'advantage' | 'disadvantage', fearSourceVisible: boolean) {
  return abilityCheckMode(character,combat,'cha',mode,fearSourceVisible);
}

export function resolveBardSocial(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState,
  selection: Selection, requestId: string, die: (sides: number) => number) {
  let runtime = current; let name = '学院效果', nameEn = 'College effects', summary = '', summaryEn = '';
  const state = combat.classState.bard.social;
  const spend = (key: string) => { runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: `rule:bard:${key}` }); };
  const ownTurn = () => { if (!combat.classState.ownTurn) throw new CharacterRuntimeError('Use this action on your own turn'); };
  const requireMantle = () => { if (!hasCombatFeature(character, 'bard', 6, MANTLE_OF_WHISPERS)) throw new CharacterRuntimeError('Mantle of Whispers requires bard level 6 and its feature'); };
  const addInfluence = (kind: 'terror' | 'lore', target: string, source: string, outcome: z.infer<typeof save>) => {
    const dc = bardSaveDC(character);
    if (outcome === 'pending' || outcome === 'failed') {
      if (state.influences.length >= 40) throw new CharacterRuntimeError('Too many active college effects');
      state.influences.push({ id: requestId, kind, target, source, dc, pending: outcome === 'pending', secondsLeft: kind === 'terror' ? 3600 : 28800 });
    }
    const cn = outcome === 'pending' ? '等待目标感知豁免' : outcome === 'passed' ? '目标豁免成功，无效果' : outcome === 'immune' ? '目标免疫，无效果' : kind === 'terror' ? `恐慌于 ${source}，最多 1 小时` : '被你魅惑，最多 8 小时';
    const en = outcome === 'pending' ? 'awaiting target WIS save' : outcome === 'passed' ? 'save passed, no effect' : outcome === 'immune' ? 'target immune, no effect' : kind === 'terror' ? `frightened of ${source}, up to 1 hour` : 'charmed by you, up to 8 hours';
    summary = `${target} · DC ${dc}：${cn}；已消耗 1 次，在目标卡落实`;
    summaryEn = `${target} · DC ${dc}: ${en}; spent 1 use, apply on target sheet`;
  };
  switch (selection.ability) {
    case 'silver-tongue':
    case 'whisper-disguise-check': {
      const disguised = selection.ability === 'whisper-disguise-check';
      if (disguised) { requireMantle(); if (!state.disguise) throw new CharacterRuntimeError('No active Mantle disguise'); }
      const skill = disguised ? 'deception' : selection.skill;
      const mode = socialCheckMode(character, combat, selection.mode, selection.fearSourceVisible);
      const count = mode === 'normal' ? 1 : 2;
      const dice = selection.rolls ?? Array.from({ length: count }, () => die(20));
      if (dice.length !== count || dice.some((value) => !Number.isInteger(value) || value < 1 || value > 20)) throw new CharacterRuntimeError('Invalid d20 results for current check mode');
      const rolled = mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice);
      const silver = hasCombatFeature(character, 'bard', 3, SILVER_TONGUE);
      const floor=Math.max(silver?10:1,tranceMinimum(character,combat)),tides=tidesReady(character,combat,'check');
      const effective = Math.max(floor, rolled);
      const bonus = bardSocialCheckBonus(character, skill) + (disguised ? 5 : 0); const total = effective + bonus;
      name = disguised ? '低语伪装检定' : skill === 'persuasion' ? '巧舌如簧 · 游说' : '巧舌如簧 · 欺瞒';
      nameEn = disguised ? 'Mantle disguise check' : `Silver Tongue · ${skill === 'persuasion' ? 'Persuasion' : 'Deception'}`;
      const d20 = mode === 'normal' ? '1d20' : mode === 'advantage' ? '2d20kh1' : '2d20kl1';
      const rows: RollRecord['rows'] = [{ name, nameEn, damageType: '', dice, bonus, total: rolled + bonus }];
      if (effective > rolled) rows.push({ name: silver?'巧舌如簧：d20 视为 10':'秩序恍惚：d20 视为 10', nameEn: silver?'Silver Tongue: treat d20 as 10':'Trance of Order: treat d20 as 10', damageType: '', dice: [], bonus: effective - rolled, total: effective - rolled });
      combat.history = [{ id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose: 'check', mode, critical: false, manual: !!selection.rolls,
        formula: `${floor>1 ? `max(10, ${d20})` : d20} ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)}`, total, rows } satisfies RollRecord, ...combat.history].slice(0, 20);
      rememberAbilityCheck(combat, { id: requestId, name, nameEn, attribute: 'cha', skill, mode, bonus, floor, context: disguised ? 'Mantle of Whispers disguise' : '', original: { id: requestId, dice, total, manual: !!selection.rolls } });
      consumeTides(character,combat,'check',requestId);
      summary = `d20 ${rolled}${effective !== rolled ? ' → 10' : ''}，加值 ${bonus >= 0 ? '+' : ''}${bonus}，合计 ${total}${disguised ? '（含伪装 +5）' : tides?'；已消耗混乱之潮':'；不消耗次数'}`;
      summaryEn = `d20 ${rolled}${effective !== rolled ? ' → 10' : ''}, modifier ${bonus >= 0 ? '+' : ''}${bonus}, total ${total}${disguised ? ' (includes disguise +5)' : tides?'; Tides of Chaos spent':'; no resource cost'}`;
      if (disguised && selection.insight !== undefined) {
        summary += `；对方洞察 ${selection.insight}，${selection.insight > total ? '看穿伪装；其他观察者不自动看穿' : '未看穿伪装（平手维持现状）'}`;
        summaryEn += `; observer Insight ${selection.insight}, ${selection.insight > total ? 'sees through the disguise; other observers do not automatically do so' : 'does not see through it (ties preserve the situation)'}`;
      }
      break;
    }
    case 'universal-speech': {
      ownTurn();
      const keys = selection.targets.map((entry) => entry.toLocaleLowerCase());
      if (selection.targets.length > speechTargetLimit(character) || new Set(keys).size !== keys.length) throw new CharacterRuntimeError('Choose unique targets within the current Charisma limit');
      if (state.speech.length >= 40) throw new CharacterRuntimeError('Too many Universal Speech effects');
      if (selection.payment.pool === 'free') spend('universal-speech');
      else runtime = applyCharacterRuntimeAction(runtime, selection.payment.pool === 'pact' ? { type: 'spendSpellSlot', pool: 'pact' } : { type: 'spendSpellSlot', pool: selection.payment.pool, level: selection.payment.level });
      state.speech.push({ id: requestId, targets: selection.targets, secondsLeft: 3600 });
      name = '统一言说'; nameEn = 'Universal Speech';
      summary = `${selection.targets.join('、')} 在 1 小时内能理解你的话；${selection.payment.pool === 'free' ? '使用每日免费次数' : `消耗${selection.payment.pool === 'pact' ? '契约位' : `${selection.payment.level} 环${spellPoolName(selection.payment.pool, true)}位`}`}。不会让你理解对方或赋予共通语言。`;
      summaryEn = `${selection.targets.join(', ')} can understand your speech for 1 hour; ${selection.payment.pool === 'free' ? 'spent daily free use' : `spent ${selection.payment.pool === 'pact' ? 'a pact slot' : `a ${spellPoolName(selection.payment.pool, false).toLowerCase()} level ${selection.payment.level} slot`}`}. Does not let you understand them or grant a shared language.`;
      break;
    }
    case 'words-of-terror':
      spend('words-of-terror'); advanceBardTime(combat, 60);
      name = '恶毒言辞'; nameEn = 'Words of Terror'; addInfluence('terror', selection.target, selection.source, selection.save);
      summary += '；已完成至少 1 分钟独处交谈'; summaryEn += '; completed at least 1 minute speaking alone';
      break;
    case 'mantle-of-whispers':
      if (combat.classState.reactionUsed) throw new CharacterRuntimeError('Reaction already used');
      if (state.shadows.length >= 20) throw new CharacterRuntimeError('Too many retained shadows');
      spend('mantle-of-whispers'); combat.classState.reactionUsed = true;
      state.shadows.push({ id: requestId, persona: selection.persona });
      name = '低语光环'; nameEn = 'Mantle of Whispers';
      summary = `以反应捕获 ${selection.persona} 的影子；使用前保留至长休，短休只恢复捕获次数`;
      summaryEn = `Reaction captured ${selection.persona}'s shadow; retained until used or a long rest. A short rest restores capture uses`;
      break;
    case 'use-whisper-shadow': {
      requireMantle(); ownTurn(); const shadow = state.shadows.find((entry) => entry.id === selection.shadowId);
      if (!shadow) throw new CharacterRuntimeError('Choose a retained shadow');
      state.shadows = state.shadows.filter((entry) => entry.id !== shadow.id);
      state.disguise = { id: requestId, persona: shadow.persona, secondsLeft: 3600 };
      name = '低语伪装'; nameEn = 'Mantle disguise';
      summary = `以动作消耗影子，伪装为健康在世的 ${shadow.persona}，持续 1 小时；仅获得会向泛泛之交分享的信息，不含秘密`;
      summaryEn = `Action consumed the shadow; disguised as ${shadow.persona}, healthy and alive, for 1 hour. Gain casual-acquaintance information, not secrets`;
      break;
    }
    case 'end-whisper-disguise':
      requireMantle(); ownTurn(); if (!state.disguise) throw new CharacterRuntimeError('No active Mantle disguise');
      state.disguise = null; name = '低语伪装'; nameEn = 'Mantle disguise';
      summary = '以附赠动作结束伪装，影子不返还'; summaryEn = 'Bonus action ended the disguise; shadow not returned';
      break;
    case 'shadow-lore':
      ownTurn(); spend('shadow-lore'); name = '阴暗学识'; nameEn = 'Shadow Lore';
      addInfluence('lore', selection.target, character.name, !selection.sharesLanguage || !selection.canHear ? 'passed' : selection.save);
      if (!selection.sharesLanguage || !selection.canHear) { summary += '；无共通语言或听不见，自动豁免成功'; summaryEn += '; no shared language or cannot hear: automatic success'; }
      break;
    case 'bard-social-save': {
      const effect = state.influences.find((entry) => entry.id === selection.effectId);
      if (!effect?.pending) throw new CharacterRuntimeError('Choose a current pending college save');
      if (selection.result === 'failed') effect.pending = false;
      else state.influences = state.influences.filter((entry) => entry.id !== effect.id);
      summary = `${effect.target}：${selection.result === 'failed' ? `豁免失败，${effect.kind === 'terror' ? '恐慌' : '魅惑'}生效；持续时间不重置` : selection.result === 'passed' ? '豁免成功，无效果' : '免疫，无效果'}；不返还次数`;
      summaryEn = `${effect.target}: ${selection.result === 'failed' ? `save failed, ${effect.kind === 'terror' ? 'frightened' : 'charmed'}; duration not reset` : selection.result === 'passed' ? 'save passed, no effect' : 'immune, no effect'}; no refund`;
      break;
    }
    case 'end-bard-influence': {
      const effect = state.influences.find((entry) => entry.id === selection.effectId);
      if (!effect) throw new CharacterRuntimeError('College effect is no longer active');
      if ((effect.kind === 'terror' && selection.reason === 'caster-party-harmed') || (effect.kind === 'lore' && ['target-attacked', 'ally-witnessed'].includes(selection.reason))) throw new CharacterRuntimeError('This event does not end this college effect');
      state.influences = state.influences.filter((entry) => entry.id !== effect.id);
      summary = `${effect.target} 的${effect.kind === 'terror' ? '恐慌' : '魅惑'}效果已按桌面事件结束，不返还次数`;
      summaryEn = `Ended ${effect.target}'s ${effect.kind === 'terror' ? 'fear' : 'charm'} for the recorded table event; no refund`;
      break;
    }
    case 'bard-social-time':
      advanceBardTime(combat, selection.minutes * 60);
      summary = `经过 ${selection.minutes} 分钟，推进激励与学院效果；保留未使用的影子`;
      summaryEn = `${selection.minutes} minutes passed; inspiration and college durations advanced, unused shadows retained`;
      break;
  }
  return { runtime, name, nameEn, summary, summaryEn };
}
