import { setConcentration } from './concentration.js';
import { armorSpellIssue } from './armor-rules.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { classLevel, hasCombatFeature, isRaging } from './combat-character.js';
import { bardSaveDC, speechTargetLimit, advanceBardTime } from './bard-social.js';
import { bardCombatStats } from './bard-weapons.js';
import { cannotAct } from './conditions.js';
import { MAJESTY_FOCUS } from './glamour-state.js';
import { recordSpellTiming } from './spell-timing.js';

export const MANTLE_INSPIRATION = 'glamour--mantle-of-inspiration--lvl3';
export const ENTHRALLING_PERFORMANCE = 'glamour--enthralling-performance--lvl3';
export const MANTLE_MAJESTY = 'glamour--mantle-of-majesty--lvl6';
export const UNBREAKABLE_MAJESTY = 'glamour--unbreakable-majesty--lvl14';
const target = z.string().trim().min(1).max(100);
const outcome = z.enum(['pending', 'passed', 'failed', 'immune']);
export const commandWords = { approach: ['靠近', 'Approach'], drop: ['丢下', 'Drop'], flee: ['逃跑', 'Flee'], grovel: ['匍匐', 'Grovel'], halt: ['停下', 'Halt'] } as const;
export const glamourSelectionSchemas = [
  z.object({ ability: z.literal('mantle-of-inspiration'), targets: z.array(z.object({ name: target, self: z.boolean().default(false), accept: z.boolean().default(true) })).min(1).max(20), visibleWithin60: z.literal(true) }),
  z.object({ ability: z.literal('glamour-move'), grantId: z.string().uuid(), target, move: z.boolean(), reactionAndMovementAvailable: z.boolean().default(false) }),
  z.object({ ability: z.literal('enthralling-performance'), targets: z.array(z.object({ name: target, save: outcome.default('pending') })).min(1).max(20), watchedAndHeardMinute: z.literal(true) }),
  z.object({ ability: z.literal('enthralling-save'), effectId: z.string().uuid(), target, result: z.enum(['passed', 'failed', 'immune']) }),
  z.object({ ability: z.literal('end-enthralling'), effectId: z.string().uuid(), target, reason: z.enum(['damaged', 'bard-attacked', 'witnessed-bard', 'table']) }),
  z.object({ ability: z.literal('mantle-of-majesty'), target, word: z.enum(['approach', 'drop', 'flee', 'grovel', 'halt', 'custom']), customWord: z.string().trim().max(30).default(''),
    visibleWithin60: z.literal(true), canCastVerbal: z.literal(true), spellTimingConfirmed: z.literal(true), understands: z.boolean(), undead: z.boolean(), directlyHarmful: z.boolean(),
    charmedByMe: z.boolean().default(false), save: outcome.default('pending') }),
  z.object({ ability: z.literal('end-mantle-majesty') }),
  z.object({ ability: z.literal('majesty-command-save'), effectId: z.string().uuid(), result: z.enum(['passed', 'failed']) }),
  z.object({ ability: z.literal('end-majesty-command'), effectId: z.string().uuid(), reason: z.enum(['completed', 'unable', 'table']) }),
  z.object({ ability: z.literal('unbreakable-majesty') }),
  z.object({ ability: z.literal('unbreakable-attack'), target, firstAttackThisTurn: z.literal(true), save: z.enum(['pending', 'passed', 'failed']).default('pending') }),
  z.object({ ability: z.literal('unbreakable-save'), effectId: z.string().uuid(), result: z.enum(['passed', 'failed']) }),
  z.object({ ability: z.literal('unbreakable-spell-save'), target, againstMySpell: z.literal(true), bonus: z.number().int().min(-100).max(100), advantage: z.boolean().default(false), rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional() }),
] as const;
type Selection = z.infer<(typeof glamourSelectionSchemas)[number]>;
export const glamourProfiles = {
  'mantle-of-inspiration': { classId: 'bard', level: 3, category: 'bonus', name: '激励光环', nameEn: 'Mantle of Inspiration' },
  'enthralling-performance': { classId: 'bard', level: 3, category: 'other', name: '醉人表演', nameEn: 'Enthralling Performance' },
  'mantle-of-majesty': { classId: 'bard', level: 6, category: 'bonus', name: '统御光环', nameEn: 'Mantle of Majesty' },
  'unbreakable-majesty': { classId: 'bard', level: 14, category: 'bonus', name: '绝对统御', nameEn: 'Unbreakable Majesty' },
} as const;
export type GlamourAbility = keyof typeof glamourProfiles;
const featureIds: Record<GlamourAbility, string> = { 'mantle-of-inspiration': MANTLE_INSPIRATION, 'enthralling-performance': ENTHRALLING_PERFORMANCE, 'mantle-of-majesty': MANTLE_MAJESTY, 'unbreakable-majesty': UNBREAKABLE_MAJESTY };
export function isGlamourAbility(key: string): key is GlamourAbility { return Object.hasOwn(glamourProfiles, key); }
export const glamourFeatureMatches = (id: string, key: string) => isGlamourAbility(key) && featureIds[key] === id;
export function isGlamourSelection(selection: { ability: string }): selection is Selection { return glamourSelectionSchemas.some((schema) => schema.shape.ability.value === selection.ability); }
export const glamourTempHp = (character: CharacterRecord) => { const level = classLevel(character, 'bard'); return level >= 15 ? 14 : level >= 10 ? 11 : level >= 5 ? 8 : 5; };
const key = (text: string) => text.trim().toLocaleLowerCase();
export function glamourCharmedByMe(combat: CombatState, target: string) {
  return combat.classState.bard.glamour.enthralled.some((entry) => key(entry.target) === key(target) && !entry.pending)
    || combat.classState.bard.social.influences.some((entry) => key(entry.target) === key(target) && entry.kind === 'lore' && !entry.pending);
}
export const glamourSaveDisadvantage = (combat: CombatState, target: string) => combat.classState.ownTurn && combat.classState.bard.glamour.vulnerable.some((entry) => key(entry.target) === key(target) && entry.stage === 'current');

export function resolveGlamour(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, selection: Selection, requestId: string, die: (sides: number) => number) {
  let runtime = current; let name = '魅惑学院', nameEn = 'College of Glamour', summary = '', summaryEn = '';
  const state = combat.classState.bard.glamour;
  const spend = (resource: string) => { runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: `rule:bard:${resource}` }); };
  const own = () => { if (!combat.classState.ownTurn) throw new CharacterRuntimeError('Use this ability on your own turn'); };
  const validateTargets = (targets: string[]) => {
    if (targets.length > speechTargetLimit(character) || new Set(targets.map(key)).size !== targets.length) throw new CharacterRuntimeError('Choose unique targets within your current Charisma limit');
  };
  const wardResult = (entry: typeof state.attackers[number], result: 'passed' | 'failed') => {
    entry.result = result;
    if (result === 'passed') {
      if (!state.vulnerable.some((other) => key(other.target) === key(entry.target) && other.stage === 'next')) {
        if (state.vulnerable.length >= 40) throw new CharacterRuntimeError('Too many saving throw penalties');
        state.vulnerable.push({ target: entry.target, stage: 'next' });
      }
    }
    summary = `${entry.target} 魅力豁免${result === 'passed' ? '成功，本回合可以攻击你；你的下一回合，对你法术的豁免具有劣势' : '失败，本回合不能攻击你；换目标，否则该次攻击浪费'}`;
    summaryEn = `${entry.target} CHA save ${result === 'passed' ? 'passed: may attack you this turn; saves against your spells have disadvantage on your next turn' : 'failed: cannot attack you this turn; choose a different target or waste the attack'}`;
  };
  switch (selection.ability) {
    case 'mantle-of-inspiration': {
      own(); validateTargets(selection.targets.map((entry) => entry.name));
      if (selection.targets.filter((entry) => entry.self).length > 1 || selection.targets.some((entry) => entry.self !== (key(entry.name) === key(character.name)))) throw new CharacterRuntimeError('Identify yourself consistently in the target list');
      spend('bardic-inspiration'); const hp = glamourTempHp(character);
      const self = selection.targets.find((entry) => entry.self);
      if (self?.accept) runtime = applyCharacterRuntimeAction(runtime, { type: 'gainTempHp', amount: hp, replace: true });
      state.inspiration = { id: requestId, hp, open: true, targets: selection.targets.map((entry) => ({ name: entry.name, self: entry.self, accepted: entry.accept, movement: entry.accept ? 'pending' : 'declined' })) };
      name = '激励光环'; nameEn = 'Mantle of Inspiration';
      summary = `消耗 1 次诗人激励；${selection.targets.filter((entry) => entry.accept).map((entry) => entry.name).join('、') || '无目标'} 获得 ${hp} 临时生命，不叠加；现在可用各自反应移动，不触发借机攻击`;
      summaryEn = `Spent 1 Bardic Inspiration use; ${selection.targets.filter((entry) => entry.accept).map((entry) => entry.name).join(', ') || 'no target'} gains ${hp} temporary HP, not stacked; may immediately move using their own reactions, without opportunity attacks`;
      break;
    }
    case 'glamour-move': {
      const grant = state.inspiration; const target = grant?.targets.find((entry) => key(entry.name) === key(selection.target));
      if (!grant?.open || grant.id !== selection.grantId || !target?.accepted || target.movement !== 'pending') throw new CharacterRuntimeError('This immediate movement opportunity is no longer available');
      if (selection.move) {
        if (!selection.reactionAndMovementAvailable) throw new CharacterRuntimeError('Confirm the target can move and has its reaction');
        if (target.self) {
          if (cannotAct(character, combat) || combat.classState.reactionUsed || !(bardCombatStats(character, combat).speed! > 0)) throw new CharacterRuntimeError('Your reaction or movement is unavailable');
          combat.classState.reactionUsed = true;
        }
      }
      target.movement = selection.move ? 'moved' : 'declined';
      name = '激励移动'; nameEn = 'Inspiration movement';
      summary = `${target.name} ${selection.move ? '使用自己的反应移动至多自身速度，不触发借机攻击；在目标卡落实' : '放弃本次移动；临时生命保留'}`;
      summaryEn = `${target.name} ${selection.move ? 'uses its own reaction to move up to its speed without opportunity attacks; apply on target sheet' : 'declines movement; temporary HP retained'}`;
      break;
    }
    case 'enthralling-performance': {
      validateTargets(selection.targets.map((entry) => entry.name));
      spend('enthralling-performance'); advanceBardTime(combat, 60); const dc = bardSaveDC(character);
      for (const target of selection.targets) if (target.save === 'pending' || target.save === 'failed') {
        state.enthralled = state.enthralled.filter((entry) => key(entry.target) !== key(target.name));
        if (state.enthralled.length >= 40) throw new CharacterRuntimeError('Too many enthralled targets');
        state.enthralled.push({ id: requestId, target: target.name, dc, pending: target.save === 'pending', secondsLeft: 3600 });
      }
      name = '醉人表演'; nameEn = 'Enthralling Performance';
      summary = `完成 1 分钟表演，消耗 1 次；${selection.targets.map((entry) => `${entry.name}：${entry.save === 'pending' ? '待豁免' : entry.save === 'failed' ? '魅惑' : entry.save === 'immune' ? '免疫' : '豁免成功'}`).join('；')}，感知 DC ${dc}；失败最多魅惑 1 小时`;
      summaryEn = `Completed 1 minute performing, spent 1 use; ${selection.targets.map((entry) => `${entry.name}: ${entry.save === 'pending' ? 'save pending' : entry.save === 'failed' ? 'charmed' : entry.save === 'immune' ? 'immune' : 'save passed'}`).join('; ')}, WIS DC ${dc}; failed targets charmed up to 1 hour`;
      break;
    }
    case 'enthralling-save':
    case 'end-enthralling': {
      const effect = state.enthralled.find((entry) => entry.id === selection.effectId && key(entry.target) === key(selection.target));
      if (!effect || (selection.ability === 'enthralling-save' && !effect.pending)) throw new CharacterRuntimeError('Choose a current enthralling effect or pending save');
      if (selection.ability === 'enthralling-save' && selection.result === 'failed') effect.pending = false;
      else state.enthralled = state.enthralled.filter((entry) => entry !== effect);
      name = '醉人表演'; nameEn = 'Enthralling Performance';
      summary = `${effect.target}：${selection.ability === 'enthralling-save' && selection.result === 'failed' ? '魅惑生效，持续时间不重置' : '效果已结束，不返还次数'}`;
      summaryEn = `${effect.target}: ${selection.ability === 'enthralling-save' && selection.result === 'failed' ? 'charmed, duration not reset' : 'effect ended, no refund'}`;
      break;
    }
    case 'mantle-of-majesty': {
      own(); const armorIssue = armorSpellIssue(character); if (armorIssue) throw new CharacterRuntimeError(armorIssue); if (isRaging(character, combat)) throw new CharacterRuntimeError('Cannot cast Command while raging');
      if (selection.word === 'custom' && (!selection.customWord || /\s/.test(selection.customWord))) throw new CharacterRuntimeError('Command requires one word');
      recordSpellTiming(combat, 1, '1 bonus action');
      const starting = !state.majestySeconds || combat.concentration !== MAJESTY_FOCUS;
      if (starting) { spend('mantle-of-majesty'); state.majestySeconds = 60; setConcentration(combat, MAJESTY_FOCUS); }
      const ineffective = selection.undead || !selection.understands || selection.directlyHarmful;
      const automatic = !ineffective && (selection.charmedByMe || glamourCharmedByMe(combat, selection.target));
      // Command does not impose charmed; immunity to charm does not grant immunity to this spell.
      if (selection.save === 'immune' && !ineffective && !automatic) throw new CharacterRuntimeError('Command is not a charm effect; record its actual eligibility and save');
      const pending = !automatic && selection.save === 'pending';
      const word = selection.word === 'custom' ? selection.customWord : commandWords[selection.word][0];
      const wordEn = selection.word === 'custom' ? selection.customWord : commandWords[selection.word][1];
      if (!ineffective && (pending || automatic || selection.save === 'failed')) {
        if (state.commands.length >= 40) throw new CharacterRuntimeError('Too many pending commands');
        state.commands.push({ id: requestId, target: selection.target, word: selection.word === 'custom' ? word : selection.word, dc: bardSaveDC(character), pending, automatic, disadvantage: glamourSaveDisadvantage(combat, selection.target), secondsLeft: 6 });
      }
      name = '统御光环'; nameEn = 'Mantle of Majesty';
      summary = `${starting ? '消耗 1 次统御光环，开始 1 分钟专注；' : ''}以附赠动作施放命令术「${word}」，不消耗法术位；${selection.target} ${ineffective ? '不受影响' : automatic ? '被你魅惑，自动豁免失败' : pending ? `待感知豁免 DC ${bardSaveDC(character)}` : selection.save === 'passed' ? '豁免成功' : '豁免失败，下回合执行命令'}`;
      summaryEn = `${starting ? 'Spent 1 Mantle of Majesty use; concentration for 1 minute. ' : ''}Bonus action Command: ${wordEn}, no spell slot; ${selection.target} ${ineffective ? 'unaffected' : automatic ? 'charmed by you, automatically fails the save' : pending ? `WIS save pending, DC ${bardSaveDC(character)}` : selection.save === 'passed' ? 'save passed' : 'save failed, follows command next turn'}`;
      break;
    }
    case 'end-mantle-majesty':
      if (!state.majestySeconds) throw new CharacterRuntimeError('Mantle of Majesty is not active');
      state.majestySeconds = 0; if (combat.concentration === MAJESTY_FOCUS) setConcentration(combat, '');
      summary = '结束统御光环专注，不返还次数；已施放的命令继续结算'; summaryEn = 'Ended Mantle concentration; no refund. Already cast commands still resolve';
      break;
    case 'majesty-command-save':
    case 'end-majesty-command': {
      const command = state.commands.find((entry) => entry.id === selection.effectId);
      if (!command || (selection.ability === 'majesty-command-save' && !command.pending)) throw new CharacterRuntimeError('Choose a current command or pending save');
      if (selection.ability === 'majesty-command-save' && selection.result === 'failed') command.pending = false;
      else state.commands = state.commands.filter((entry) => entry !== command);
      summary = `${command.target}：${selection.ability === 'majesty-command-save' && selection.result === 'failed' ? '豁免失败，下回合执行命令' : '命令已结束'}`;
      summaryEn = `${command.target}: ${selection.ability === 'majesty-command-save' && selection.result === 'failed' ? 'save failed, follow command next turn' : 'command ended'}`;
      break;
    }
    case 'unbreakable-majesty':
      own(); if (state.unbreakableSeconds) throw new CharacterRuntimeError('Unbreakable Majesty is already active');
      spend('unbreakable-majesty'); state.unbreakableSeconds = 60;
      name = '绝对统御'; nameEn = 'Unbreakable Majesty'; summary = '以附赠动作开启绝对统御，持续 1 分钟或直到失能；每回合首次攻击你的生物需魅力豁免'; summaryEn = 'Bonus action: Unbreakable Majesty for 1 minute or until incapacitated; each creature first attacking you on a turn must make a CHA save';
      break;
    case 'unbreakable-attack': {
      if (!hasCombatFeature(character, 'bard', 14, UNBREAKABLE_MAJESTY) || !state.unbreakableSeconds) throw new CharacterRuntimeError('Unbreakable Majesty is not active');
      if (state.attackers.some((entry) => key(entry.target) === key(selection.target))) throw new CharacterRuntimeError('This attacker already has a check on this turn');
      if (state.attackers.length >= 40) throw new CharacterRuntimeError('Too many attackers');
      const entry = { id: requestId, target: selection.target, dc: bardSaveDC(character), result: selection.save };
      state.attackers.push(entry);
      name = '绝对统御'; nameEn = 'Unbreakable Majesty';
      if (selection.save === 'pending') { summary = `${selection.target} 本回合首次攻击你：待魅力豁免 DC ${entry.dc}`; summaryEn = `${selection.target}'s first attack on you this turn: CHA save pending, DC ${entry.dc}`; }
      else wardResult(entry, selection.save);
      break;
    }
    case 'unbreakable-save': {
      const entry = state.attackers.find((entry) => entry.id === selection.effectId);
      if (!entry || entry.result !== 'pending' || !state.unbreakableSeconds) throw new CharacterRuntimeError('This attacker save has expired or was resolved');
      name = '绝对统御'; nameEn = 'Unbreakable Majesty'; wardResult(entry, selection.result);
      break;
    }
    case 'unbreakable-spell-save': {
      if (!glamourSaveDisadvantage(combat, selection.target)) throw new CharacterRuntimeError('No Unbreakable Majesty spell-save penalty for this target on this turn');
      const count = selection.advantage ? 1 : 2;
      const dice = selection.rolls ?? Array.from({ length: count }, () => die(20));
      if (dice.length !== count || dice.some((roll) => !Number.isInteger(roll) || roll < 1 || roll > 20)) throw new CharacterRuntimeError('Invalid d20 results for target saving throw');
      const total = Math.min(...dice) + selection.bonus;
      name = '绝对统御 · 目标豁免'; nameEn = 'Unbreakable Majesty · target save';
      combat.history = [{ id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose: 'check', formula: `${count === 1 ? '1d20' : '2d20kl1'} ${selection.bonus < 0 ? '-' : '+'} ${Math.abs(selection.bonus)}`, total, mode: count === 1 ? 'normal' : 'disadvantage', critical: false, manual: !!selection.rolls, rows: [{ name, nameEn, dice, damageType: '', bonus: selection.bonus, total }] } satisfies RollRecord, ...combat.history].slice(0, 20);
      summary = `${selection.target} 对你法术的豁免：${total}；${selection.advantage ? '优势抵消劣势' : '使用劣势'}，本回合后续豁免仍适用`;
      summaryEn = `${selection.target}'s save against your spell: ${total}; ${selection.advantage ? 'advantage cancels disadvantage' : 'disadvantage'}, applies to further saves this turn`;
      break;
    }
  }
  return { runtime, name, nameEn, summary, summaryEn };
}
