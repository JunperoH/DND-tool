import { automaticSpellDamage } from './spell-damage-source.js';
import type { CombatRules } from './class-combat.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { DAMAGE_TYPES, dicePartSchema } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { hasCombatFeature } from './combat-character.js';
import { activeConditions, cannotAct } from './conditions.js';
import { attackContextSchema } from './effect-state.js';
import { buildRollActions, partFormula, resolvePreset } from './combat-rolls.js';
import { clericDamageChoiceSchema } from './cleric-domain-state.js';
import { applyGraveDamage, attackNatural, closeAttackWindow, currentAttack, DOMAIN_FEATURES, rollTypedDamage, spendDestructiveWrath } from './cleric-domain-effects.js';

export const domainProfiles = {
  'guided-strike': { classId: 'cleric', level: 2, category: 'other', name: '导引打击', nameEn: 'Guided Strike' },
  'war-god-blessing': { classId: 'cleric', level: 6, category: 'reaction', name: '战神祝福', nameEn: 'War God’s Blessing' },
  'destructive-wrath': { classId: 'cleric', level: 2, category: 'other', name: '毁灭狂怒', nameEn: 'Destructive Wrath' },
  'path-to-grave': { classId: 'cleric', level: 2, category: 'action', name: '往墓之途', nameEn: 'Path to the Grave' },
} as const;
export type DomainAbility = keyof typeof domainProfiles;
export const isDomainAbility = (id: string): id is DomainAbility => Object.hasOwn(domainProfiles, id);
export const domainFeatureMatches = (id: string, key: string) => isDomainAbility(key) && DOMAIN_FEATURES[key] === id;
const name = z.string().trim().min(1).max(100);
const warRoll = { self: z.boolean().default(true), sourceId: z.string().min(1).max(160), target: name.optional(), total: z.number().int().min(-100000).max(100000).optional(), natural: z.number().int().min(1).max(20).optional(), beforeOutcome: z.literal(true) };
const domainRoll = {
  actionId: z.string().min(1).max(170), slotLevel: z.number().int().min(1).max(9).optional(),
  enabled: z.array(z.string()).max(40).default([]), critical: z.boolean().default(false), hit: z.boolean().default(false),
  context: attackContextSchema, choice: clericDamageChoiceSchema,
  manual: z.array(z.number().int().min(0).max(100000)).max(24).optional(), beam: z.number().int().min(1).max(4).default(1),
};
export const domainSelectionSchemas = [
  z.object({ ability: z.literal('guided-strike'), ...warRoll }),
  z.object({ ability: z.literal('war-god-blessing'), ...warRoll, within30: z.literal(true), reactionAvailable: z.literal(true) }),
  z.object({ ability: z.literal('destructive-wrath'), ...domainRoll }),
  z.object({ ability: z.literal('cleric-domain-damage'), ...domainRoll }),
  z.object({ ability: z.literal('path-to-grave'), target: name, visibleWithin30: z.literal(true), targetNotCharmer: z.boolean().default(false) }),
  z.object({ ability: z.literal('grave-hit'), graveId: z.string().uuid(), self: z.boolean(), attacker: z.string().trim().min(1).max(200), attackId: z.string().min(1).max(160), firstAlliedHit: z.literal(true) }),
  z.object({ ability: z.literal('grave-external-damage'), graveId: z.string().uuid(), attackId: z.string().min(1).max(160),
    parts: z.array(z.object({ type: z.enum(DAMAGE_TYPES).exclude(['healing']), total: z.number().int().min(0).max(100000) })).min(1).max(20),
    modifiers: z.array(z.object({ type: z.string(), resistant: z.boolean().default(false), immune: z.boolean().default(false) })).max(20).default([]),
  }),
  z.object({ ability: z.literal('end-grave'), graveId: z.string().uuid() }),
] as const;
const domainSchema = z.discriminatedUnion('ability', domainSelectionSchemas);
export type DomainSelection = z.input<typeof domainSchema>;
export const isDomainSelection = (input: { ability: string }): input is DomainSelection => domainSelectionSchemas.some((schema) => schema.shape.ability.value === input.ability);
export const domainFollowups = ['grave-hit', 'grave-external-damage', 'end-grave'];
function fail(message: string): never { throw new CharacterRuntimeError(message); }
export function resolveDomain(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, input: DomainSelection,
  requestId: string, die: (sides: number) => number, rules?: Pick<CombatRules, 'spell'>) {
  character = { ...character, spells: character.spells.map((spell) => {
    const rule = rules?.spell(spell.spell_id);
    return rule ? { ...spell, level: rule.level, name_en: rule.name_en, name_zh: rule.name_zh, casting_time: rule.casting_time, range: rule.range } : spell;
  }) };
  const selection = domainSchema.parse(input), state = combat.classState.cleric.domains;
  let runtime = current, name = '领域能力', nameEn = 'Domain feature', summary = '', summaryEn = '';
  if (isDomainAbility(selection.ability)) {
    const profile = domainProfiles[selection.ability]; name = profile.name; nameEn = profile.nameEn;
    if (!hasCombatFeature(character, 'cleric', profile.level, DOMAIN_FEATURES[selection.ability]) || cannotAct(character, combat)) fail('This domain feature is unavailable');
  }
  const spend = () => { runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: 'rule:channel-divinity' }); };
  const history = (record: RollRecord) => { combat.history = [record, ...combat.history].slice(0, 20); };
  switch (selection.ability) {
    case 'guided-strike': case 'war-god-blessing': {
      const blessing = selection.ability === 'war-god-blessing';
      if (!blessing && !selection.self) fail('Guided Strike only modifies your attack');
      if (blessing && combat.classState.reactionUsed) fail('Your reaction was already used');
      const source = selection.self ? currentAttack(combat) : undefined;
      if (selection.self && (!source || source.id !== selection.sourceId)) fail('Choose your current unresolved attack roll');
      if (source?.favoredByGods) fail('The missed attack was already adjudicated; the before-outcome window is closed');
      if (!selection.self && (!selection.target || selection.total === undefined)) fail('Enter the other creature and its attack total');
      if (state.war.some((entry) => entry.ability === selection.ability && entry.sourceId === selection.sourceId)) fail('This feature already modified that attack');
      const previous = selection.self ? state.war.filter((entry) => entry.sourceId === source!.id).length * 10 : 0;
      const original = selection.self ? source!.total + previous : selection.total!;
      const natural = selection.self ? attackNatural(source!) : selection.natural ?? null;
      spend(); if (blessing) combat.classState.reactionUsed = true;
      const target = selection.self ? character.name : selection.target!;
      const total = original + 10;
      state.war = [{ id: requestId, sourceId: selection.sourceId, ability: selection.ability, target, original, total, natural }, ...state.war].slice(0, 40);
      history({ id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'attack', mode: 'normal', critical: false, manual: true,
        adjustmentOf: selection.sourceId, formula: `${original} + 10`, total,
        rows: [{ name: target, nameEn: target, damageType: '', dice: [], bonus: 10, total }] });
      summary = `${target} 命中 ${original} + 10 = ${total}；消耗 1 次引导神力${blessing ? '及反应' : ''}${natural === 1 ? '；自然 1 仍未命中' : natural === 20 ? '；自然 20 仍是暴击' : '；由 DM 判定命中'}`;
      summaryEn = `${target}: attack ${original} + 10 = ${total}; spent 1 Channel Divinity${blessing ? ' and reaction' : ''}${natural === 1 ? '; natural 1 still misses' : natural === 20 ? '; natural 20 remains critical' : '; DM resolves the hit'}`;
      break;
    }
    case 'path-to-grave': {
      if (!combat.classState.ownTurn) fail('Use this action on your own turn');
      if (activeConditions(character, combat).has('charmed') && !selection.targetNotCharmer) fail('Confirm the target is not charming you');
      if (state.graves.some((grave) => grave.status === 'active' && grave.target.toLowerCase() === selection.target.toLowerCase())) fail('This target already has your active curse');
      if (state.graves.length >= 20) fail('Close older curse records first');
      spend(); state.graves.push({ id: requestId, target: selection.target, secondsLeft: 12, ownEndsLeft: 2, status: 'active', attacker: '', self: false, attackId: null, damageId: null, damageTotal: null, attackSourceId: null, natural: null });
      summary = `${selection.target}：诅咒至你下回合结束；你或盟友的下一次命中使该次攻击全部伤害易伤，随后结束；消耗 1 次引导神力`;
      summaryEn = `${selection.target}: cursed until the end of your next turn; the next hit by you or an ally gains vulnerability to all that attack’s damage, then ends; spent 1 Channel Divinity`;
      break;
    }
    case 'grave-hit': {
      const grave = state.graves.find((entry) => entry.id === selection.graveId);
      if (!grave || grave.status !== 'active') fail('The curse is no longer awaiting a hit');
      if (selection.self) {
        const record = currentAttack(combat);
        if (!record || record.id !== selection.attackId || record.kind !== 'attack' || record.adjustmentOf || attackNatural(record) === 1) fail('Choose the original attack that hit');
        if (record.target && record.target !== grave.target) fail('Choose the curse on this attack target');
        grave.attackSourceId = record.sourceActionId ?? null; grave.natural = attackNatural(record);
      }
      closeAttackWindow(combat);
      grave.status = 'hit'; grave.attacker = selection.self ? character.name : selection.attacker; grave.self = selection.self; grave.attackId = selection.attackId;
      summary = `${grave.target} 的诅咒已用于 ${grave.attacker} 的本次命中；保留该击待结算伤害，不再影响其他攻击`;
      summaryEn = `${grave.target}: curse consumed by ${grave.attacker}’s hit; its pending damage remains, no other attack benefits`;
      break;
    }
    case 'grave-external-damage': {
      const grave = state.graves.find((entry) => entry.id === selection.graveId);
      if (!grave || grave.status !== 'hit' || grave.self || grave.attackId !== selection.attackId) fail('Record the ally’s hit first');
      const rows = selection.parts.map((part) => ({ name: grave.attacker, nameEn: grave.attacker, damageType: part.type, dice: [], bonus: 0, total: part.total }));
      const record: RollRecord = { id: requestId, name: '往墓之途 · 盟友伤害', nameEn: 'Path to the Grave · ally damage', at: new Date().toISOString(), kind: 'damage', mode: 'normal', critical: false, manual: true, formula: rows.map((row) => `${row.total} [${row.damageType}]`).join(' + '), rows, total: rows.reduce((sum, row) => sum + row.total, 0) };
      applyGraveDamage(combat, record, { graveId: grave.id, attackId: selection.attackId, modifiers: selection.modifiers }, true, false); history(record);
      summary = `${grave.target} 本击最终伤害 ${record.total}，在目标卡扣除；不再次消耗引导神力`;
      summaryEn = `${grave.target}: final attack damage ${record.total}; apply on target sheet; no further Channel Divinity cost`; break;
    }
    case 'end-grave': {
      if (!state.graves.some((entry) => entry.id === selection.graveId)) fail('Curse record is unavailable');
      state.graves = state.graves.filter((entry) => entry.id !== selection.graveId);
      summary = '已关闭诅咒记录，不返还次数；目标效果按桌上规则结束'; summaryEn = 'Closed curse record without refund; end external effects by their rules'; break;
    }
    case 'destructive-wrath': case 'cleric-domain-damage': {
      if (cannotAct(character, combat)) fail('Cannot make this damage roll while incapacitated');
      const choice = selection.choice;
      if (selection.ability === 'destructive-wrath') choice.maximize = true;
      if (!choice.maximize && !choice.graveId) fail('Choose a domain damage effect');
      let actions = buildRollActions(character);
      const preset = combat.presets.find((entry) => `preset:${entry.id}` === selection.actionId);
      const source = preset ? resolvePreset(preset, actions, character) : actions.find((entry) => entry.id === selection.actionId);
      if (!source || source.unavailable || source.weapon) fail('Choose an available spell or configured dice preset; weapons use their attack row');
      if (source.spell && automaticSpellDamage(rules?.spell(source.spell.spell_id) ?? source.spell, selection.slotLevel ?? source.spell.level ?? 0, character.level)) fail('Resolve this spell through its paid damage session');
      if (preset?.sourceType === 'custom' && preset.attack) fail('Resolve domain damage from the pending custom attack');
      if (selection.slotLevel !== undefined) {
        if (!source.spell || !source.spell.level || selection.slotLevel < source.spell.level) fail('Choose a valid spell damage level');
        actions = buildRollActions(character, { [source.spell.spell_id]: selection.slotLevel });
      }
      const action = preset ? resolvePreset(preset, actions, character) : actions.find((entry) => entry.id === selection.actionId)!;
      if (action.attackBonus !== undefined && !selection.hit) fail('Confirm the attack hit before damage');
      if (selection.beam > action.beams || (choice.graveId && action.attackBonus === undefined) || (selection.critical && action.save)) fail('This effect requires an attack, not a saving-throw spell');
      if (action.attackBonus !== undefined && activeConditions(character, combat).has('charmed') && !selection.context.targetNotCharmer) fail('Confirm the target is not charming you');
      const parts = action.parts.filter((part) => !part.optional || selection.enabled.includes(part.id)).map((part) => dicePartSchema.parse(part));
      if (!parts.length || new Set(parts.map((part) => part.id)).size !== parts.length) fail('Choose valid, distinct damage groups');
      if (choice.maximize) runtime = spendDestructiveWrath(character, runtime, combat, parts);
      const rows = rollTypedDamage(character, parts, selection.critical, selection.manual, choice.maximize, die);
      const record: RollRecord = { sourceActionId: action.id, spellLevel: selection.slotLevel ?? action.spell?.level ?? undefined, id: requestId, name: action.name, nameEn: action.nameEn, at: new Date().toISOString(), kind: 'damage', mode: 'normal', critical: selection.critical, manual: !!selection.manual,
        formula: parts.map((part) => `${partFormula(part, character, selection.critical)} [${part.damageType}]`).join(' + '), rows, total: rows.reduce((sum, row) => sum + row.total, 0) };
      applyGraveDamage(combat, record, choice, selection.hit); history(record);
      summary = `${action.name}：伤害 ${record.total}${choice.maximize ? '；雷鸣／闪电取最大值，消耗 1 次引导神力' : ''}${choice.graveId ? '；往墓之途已结算，在目标卡落实' : '；按各目标豁免及抗性结算'}；施法消耗沿用施放操作`;
      summaryEn = `${action.nameEn}: damage ${record.total}${choice.maximize ? '; thunder/lightning maximized, spent 1 Channel Divinity' : ''}${choice.graveId ? '; Path to the Grave resolved, apply on target sheet' : '; resolve saves and resistance per target'}; casting costs use the Cast action`;
      break;
    }
  }
  return { runtime, name, nameEn, summary, summaryEn };
}
