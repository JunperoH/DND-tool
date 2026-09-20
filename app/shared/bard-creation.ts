import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { classLevel, combatAbilityModifier, combatProficiency, hasCombatFeature, combatPactLevel } from './combat-character.js';
import { cannotAct } from './conditions.js';
import { CONDITIONS } from './effect-state.js';
import { creationSizeSchema, creationSizes, dancingOrderSchema, dancingIncapacitated, dancingCannotMove, reconcileCreation, type DancingItem } from './creation-state.js';

export const MOTE = 'creation--mote-of-potential--lvl3';
export const CREATE = 'creation--performance-of-creation--lvl3';
export const ANIMATE = 'creation--animating-performance--lvl6';
export const CRESCENDO = 'creation--creative-crescendo--lvl14';
const name = z.string().trim().min(1).max(100);
const payment = z.discriminatedUnion('pool', [z.object({ pool: z.literal('free') }), z.object({ pool: z.enum(['regular', 'created']), level: z.number().int().min(1).max(9) }), z.object({ pool: z.literal('pact') })]);
const itemInput = z.object({ name, size: creationSizeSchema, value: z.number().nonnegative() });
export const creationSelectionSchemas = [
  z.object({ ability: z.literal('performance-of-creation'), items: z.array(itemInput).min(1).max(20), removeIds: z.array(z.string().max(100)).max(20).default([]), supportedSpaceWithin10: z.literal(true), payment }),
  z.object({ ability: z.literal('end-created-item'), itemId: z.string().max(100), reason: z.enum(['consumed', 'destroyed', 'table']) }),
  z.object({ ability: z.literal('animating-performance'), name, size: creationSizeSchema, sourceItemId: z.string().max(100).optional(), eligibleItemWithin30: z.literal(true), payment }),
  z.object({ ability: z.literal('command-dancing-item'), order: dancingOrderSchema }),
  z.object({ ability: z.literal('dancing-turn'), phase: z.enum(['start', 'end']) }),
  z.object({ ability: z.literal('dancing-action'), action: z.enum(['dodge', 'other']), detail: z.string().trim().max(100).default('') }),
  z.object({ ability: z.literal('dancing-attack'), target: name, visibleWithin5: z.literal(true), reaction: z.boolean().default(false), opportunityConfirmed: z.boolean().default(false),
    mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'), rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional() }),
  z.object({ ability: z.literal('dancing-damage'), attackId: z.string().uuid(), outcome: z.enum(['hit', 'miss', 'critical']), rolls: z.array(z.number().int().min(1).max(10)).min(1).max(2).optional() }),
  z.object({ ability: z.literal('dancing-hp'), change: z.enum(['damage', 'heal']), amount: z.number().int().min(1).max(100000), damageType: z.enum(['settled', 'poison', 'psychic', 'other']).default('settled') }),
  z.object({ ability: z.literal('dancing-condition'), condition: z.enum([...CONDITIONS, 'exhaustion', 'form-change']), active: z.boolean() }),
  z.object({ ability: z.literal('dancing-speed'), target: name, self: z.boolean().default(false), item: z.boolean().default(false), delta: z.union([z.literal(-10), z.literal(10)]), startsTurnWithin10: z.literal(true) }),
  z.object({ ability: z.literal('mote-thunder-save'), burstId: z.string().uuid(), target: name, result: z.enum(['passed', 'failed']) }),
  z.object({ ability: z.literal('end-mote-thunder'), burstId: z.string().uuid() }),
] as const;
type Selection = z.infer<(typeof creationSelectionSchemas)[number]>;
export const creationProfiles = {
  'performance-of-creation': { classId: 'bard', level: 3, category: 'action', name: '造物表演', nameEn: 'Performance of Creation' },
  'animating-performance': { classId: 'bard', level: 6, category: 'action', name: '活化表演', nameEn: 'Animating Performance' },
} as const;
export type CreationAbility = keyof typeof creationProfiles;
export const isCreationAbility = (key: string): key is CreationAbility => Object.hasOwn(creationProfiles, key);
export const creationFeatureMatches = (id: string, key: string) => id === (key === 'performance-of-creation' ? CREATE : key === 'animating-performance' ? ANIMATE : '');
export function isCreationSelection(selection: { ability: string }): selection is Selection { return creationSelectionSchemas.some((schema) => schema.shape.ability.value === selection.ability); }
export function creationLimits(character: CharacterRecord) {
  const level = classLevel(character, 'bard'), crescendo = hasCombatFeature(character, 'bard', 14, CRESCENDO);
  return { count: crescendo ? Math.max(2, combatAbilityModifier(character, 'cha')) : 1, size: level >= 14 ? 'huge' : level >= 6 ? 'large' : 'medium', value: crescendo ? null : 20 * level, seconds: combatProficiency(character) * 3600 } as const;
}
export const dancingAttackBonus = (character: CharacterRecord) => combatAbilityModifier(character, 'cha') + combatProficiency(character);
export function commandDancingItem(character: CharacterRecord, combat: CombatState, order: z.infer<typeof dancingOrderSchema>) {
  if (!combat.classState.ownTurn || cannotAct(character, combat)) throw new CharacterRuntimeError('Command the item on your own turn while able to act');
  if (!combat.classState.bard.creation.dancing) throw new CharacterRuntimeError('No active dancing item');
  if (order.action === 'other' && !order.detail) throw new CharacterRuntimeError('Describe the commanded action');
  combat.classState.bard.creation.dancing.order = order;
}
export function resolveCreation(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, selection: Selection, requestId: string, die: (sides: number) => number) {
  let runtime = current, title = '创造学院', titleEn = 'College of Creation', summary = '', summaryEn = '';
  const state = combat.classState.bard.creation;
  const key = (value: string) => value.trim().toLowerCase();
  const own = () => { if (!combat.classState.ownTurn) throw new CharacterRuntimeError('Use this ability on your own turn'); };
  const spend = (ability: CreationAbility, minimum: number, cost: z.infer<typeof payment>) => {
    if (cost.pool === 'free') runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: `rule:bard:${ability}` });
    else {
      const level = cost.pool !== 'pact' ? cost.level : combatPactLevel(character);
      if (level < minimum) throw new CharacterRuntimeError(`This ability requires a level ${minimum} or higher slot`);
      runtime = applyCharacterRuntimeAction(runtime, cost.pool !== 'pact' ? { type: 'spendSpellSlot', pool: cost.pool, level } : { type: 'spendSpellSlot', pool: 'pact' });
    }
  };
  const activeItem = (): DancingItem => { if (!state.dancing) throw new CharacterRuntimeError('No active dancing item'); return state.dancing; };
  const actionAllowed = (item: DancingItem, action: 'slam' | 'dodge' | 'other', detail = '') => {
    if (item.phase !== 'active' || item.actionUsed || dancingIncapacitated(item)) throw new CharacterRuntimeError('The item needs its own turn and an available action');
    if (!cannotAct(character, combat) && (item.order.action !== action || (action === 'other' && item.order.detail !== detail))) throw new CharacterRuntimeError('This action was not commanded on your preceding turn');
    if (action === 'other' && !detail) throw new CharacterRuntimeError('Describe the action');
    item.actionUsed = true;
  };
  const record = (label: string, labelEn: string, sides: number, count: number, bonus: number, mode: 'normal' | 'advantage' | 'disadvantage', manual?: number[], damage = false) => {
    const rolls = manual ?? Array.from({ length: count }, () => die(sides));
    if (rolls.length !== count || rolls.some((value) => !Number.isInteger(value) || value < 1 || value > sides)) throw new CharacterRuntimeError('Invalid dancing item dice');
    const rolled = damage ? rolls.reduce((sum, value) => sum + value, 0) : mode === 'disadvantage' ? Math.min(...rolls) : Math.max(...rolls);
    const total = rolled + bonus;
    combat.history = [{ id: requestId, name: label, nameEn: labelEn, at: new Date().toISOString(), kind: damage ? 'damage' : 'attack', formula: `${count}d${sides}${!damage && count === 2 ? mode === 'advantage' ? 'kh1' : 'kl1' : ''} + ${bonus}`, total, mode, critical: damage && count === 2, manual: !!manual,
      rows: [{ name: label, nameEn: labelEn, dice: rolls, bonus, total, damageType: damage ? 'force' : '' }] } satisfies RollRecord, ...combat.history].slice(0, 20);
    return { rolled, total };
  };
  switch (selection.ability) {
    case 'performance-of-creation': {
      own(); const limits = creationLimits(character);
      if (selection.items.length > limits.count || selection.items.some((item) => creationSizes.indexOf(item.size) > creationSizes.indexOf(limits.size) || (limits.value !== null && item.value > limits.value))) throw new CharacterRuntimeError('Created items exceed the current quantity, size or value limit');
      if (new Set(selection.removeIds).size !== selection.removeIds.length || selection.removeIds.some((id) => !state.items.some((item) => item.id === id))) throw new CharacterRuntimeError('Choose current items to replace');
      const retained = limits.count === 1 ? [] : state.items.filter((item) => !selection.removeIds.includes(item.id));
      const all = [...retained, ...selection.items];
      if (all.length > limits.count || all.filter((item) => creationSizes.indexOf(item.size) > 1).length > 1) throw new CharacterRuntimeError('Choose enough previous items to replace; only one may be larger than Small');
      spend(selection.ability, 2, selection.payment);
      state.items = [...retained, ...selection.items.map((item, index) => ({ ...item, id: `${requestId}:${index}`, secondsLeft: limits.seconds }))];
      reconcileCreation(combat, false);
      title = '造物表演'; titleEn = 'Performance of Creation';
      summary = `以动作创造 ${selection.items.map((item) => item.name).join('、')}，持续 ${limits.seconds / 3600} 小时；已支付本次费用，替换的旧物立即消失`;
      summaryEn = `Action: created ${selection.items.map((item) => item.name).join(', ')} for ${limits.seconds / 3600} hours; cost paid, replaced items vanish`;
      break;
    }
    case 'end-created-item': {
      const item = state.items.find((item) => item.id === selection.itemId); if (!item) throw new CharacterRuntimeError('Created item has expired');
      state.items = state.items.filter((entry) => entry !== item); reconcileCreation(combat, false);
      summary = `${item.name} 已消耗、摧毁或结束，不返还费用`; summaryEn = `${item.name} consumed, destroyed or ended; no refund`; break;
    }
    case 'animating-performance': {
      own(); if (creationSizes.indexOf(selection.size) > 3) throw new CharacterRuntimeError('Animate a Large or smaller item');
      const source = selection.sourceItemId ? state.items.find((item) => item.id === selection.sourceItemId) : null;
      if (selection.sourceItemId && (!source || source.name !== selection.name || source.size !== selection.size)) throw new CharacterRuntimeError('Choose the current created item with its actual size');
      spend(selection.ability, 3, selection.payment);
      const maxHp = 10 + 5 * classLevel(character, 'bard');
      state.dancing = { id: requestId, name: selection.name, size: selection.size, sourceItemId: source?.id ?? null, hp: maxHp, maxHp, secondsLeft: 3600, conditions: [], order: { action: 'dodge', detail: '' }, phase: 'waiting', actionUsed: false, reactionUsed: false, dodging: false, attack: null };
      title = '活化表演'; titleEn = 'Animating Performance';
      summary = `以动作活化 ${selection.name}，HP ${maxHp}，AC 16，持续 1 小时；原活化物品恢复无生命状态`;
      summaryEn = `Action: animated ${selection.name}, HP ${maxHp}, AC 16, for 1 hour; previous dancing item becomes inanimate`; break;
    }
    case 'command-dancing-item':
      commandDancingItem(character, combat, selection.order);
      summary = '以附赠动作命令舞空物品，在它紧随其后的回合执行'; summaryEn = 'Bonus action: commanded the dancing item for its turn immediately after yours'; break;
    case 'dancing-turn': {
      const item = activeItem();
      if (selection.phase === 'start') {
        if (item.phase === 'active' || (combat.turnMode === 'tracked' && (combat.classState.ownTurn || item.phase !== 'available'))) throw new CharacterRuntimeError('The item takes one turn immediately after yours');
        item.phase = 'active'; item.actionUsed = false; item.reactionUsed = false; item.dodging = false; item.attack = null;
        summary = '舞空物品回合开始；恢复其反应，按命令行动，未收到命令时只能闪避'; summaryEn = 'Dancing item turn starts; its reaction resets. Follow its order, or Dodge without an order';
      } else {
        if (item.phase !== 'active') throw new CharacterRuntimeError('The item turn is not active');
        item.phase = 'done'; item.attack = null; state.dance = [];
        summary = '舞空物品回合结束'; summaryEn = 'Dancing item turn ended';
      } break;
    }
    case 'dancing-action': {
      const item = activeItem(); actionAllowed(item, selection.action, selection.detail);
      item.dodging = selection.action === 'dodge' && !dancingCannotMove(item);
      summary = `${item.name} 使用动作：${selection.action === 'dodge' ? '闪避，到其下回合开始' : selection.detail}`;
      summaryEn = `${item.name} takes ${selection.action === 'dodge' ? 'Dodge until its next turn starts' : selection.detail}`; break;
    }
    case 'dancing-attack': {
      const item = activeItem(); if (dancingIncapacitated(item)) throw new CharacterRuntimeError('The item cannot attack while incapacitated');
      if (item.attack && !item.attack.damageDone) throw new CharacterRuntimeError('Resolve the previous attack first');
      if (selection.reaction) { if (!selection.opportunityConfirmed || item.reactionUsed) throw new CharacterRuntimeError('Confirm an opportunity attack and the item reaction'); item.reactionUsed = true; }
      else actionAllowed(item, 'slam');
      const advantage = selection.mode === 'advantage' || item.conditions.includes('invisible');
      const disadvantage = selection.mode === 'disadvantage' || item.conditions.some((condition) => ['blinded', 'prone', 'restrained'].includes(condition));
      const mode = advantage === disadvantage ? 'normal' : advantage ? 'advantage' : 'disadvantage';
      const result = record('舞空物品 · 力场猛击命中', 'Dancing item · Slam attack', 20, mode === 'normal' ? 1 : 2, dancingAttackBonus(character), mode, selection.rolls);
      item.attack = { id: requestId, target: selection.target, reaction: selection.reaction, outcome: result.rolled === 20 ? 'critical' : result.rolled === 1 ? 'miss' : 'pending', total: result.total, damageDone: false };
      summary = `${item.name} 对 ${selection.target} 力场猛击：命中 ${result.total}；${selection.reaction ? '消耗物品的反应' : '消耗物品的动作'}，请确认命中后结算伤害`;
      summaryEn = `${item.name} Slam against ${selection.target}: attack ${result.total}; ${selection.reaction ? 'item reaction' : 'item action'} spent, confirm hit before damage`; break;
    }
    case 'dancing-damage': {
      const item = activeItem(), attack = item.attack;
      if (!attack || attack.id !== selection.attackId || attack.damageDone) throw new CharacterRuntimeError('Choose a current unresolved item attack');
      if (attack.outcome === 'miss' && selection.outcome !== 'miss') throw new CharacterRuntimeError('A natural 1 misses');
      if (attack.outcome === 'critical' && selection.outcome !== 'critical') throw new CharacterRuntimeError('A natural 20 is a critical hit');
      attack.damageDone = true; attack.outcome = selection.outcome;
      const total = selection.outcome === 'miss' ? 0 : record('舞空物品 · 力场伤害', 'Dancing item · Force damage', 10, selection.outcome === 'critical' ? 2 : 1, combatProficiency(character), 'normal', selection.rolls, true).total;
      summary = `${attack.target}：${total} 力场伤害，在目标卡落实；不再消耗动作或资源`; summaryEn = `${attack.target}: ${total} force damage, apply on target sheet; no additional action or resource cost`; break;
    }
    case 'dancing-hp': {
      const item = activeItem(); const immune = selection.change === 'damage' && ['poison', 'psychic'].includes(selection.damageType);
      const amount = immune ? 0 : selection.amount;
      item.hp = selection.change === 'heal' ? Math.min(item.maxHp, item.hp + amount) : Math.max(0, item.hp - amount);
      summary = `${item.name} ${immune ? '免疫本次伤害' : `HP ${item.hp}/${item.maxHp}`}；不改变诗人的生命`; summaryEn = `${item.name}: ${immune ? 'immune to this damage' : `HP ${item.hp}/${item.maxHp}`}; bard HP unchanged`;
      if (!item.hp) { state.dancing = null; summary += '，恢复无生命状态'; summaryEn += '; becomes inanimate'; } break;
    }
    case 'dancing-condition': {
      const item = activeItem(), immune = ['charmed', 'frightened', 'poisoned', 'petrified', 'exhaustion', 'form-change'].includes(selection.condition);
      if (!immune && CONDITIONS.includes(selection.condition as typeof CONDITIONS[number])) {
        const condition = selection.condition as typeof CONDITIONS[number];
        item.conditions = item.conditions.filter((entry) => entry !== condition);
        if (selection.active) item.conditions.push(condition);
      }
      reconcileCreation(combat, false);
      summary = immune ? '舞空物品免疫该状态或形态变化' : '已更新舞空物品的状态'; summaryEn = immune ? 'Dancing item is immune to this condition or form change' : 'Dancing item condition updated'; break;
    }
    case 'dancing-speed': {
      const item = activeItem();
      if (dancingIncapacitated(item)) throw new CharacterRuntimeError('An incapacitated item cannot use Irrepressible Dance');
      if (selection.self !== (key(selection.target) === key(character.name)) || (selection.self && !combat.classState.ownTurn) || (selection.item && (selection.self || key(selection.target) !== key(item.name) || item.phase !== 'active'))) throw new CharacterRuntimeError('Identify the creature whose turn is starting');
      if (state.dance.some((entry) => key(entry.target) === key(selection.target))) throw new CharacterRuntimeError('This target already has this turn speed adjustment');
      state.dance.push({ target: selection.target, self: selection.self, item: selection.item, delta: selection.delta });
      summary = `${selection.target} 本回合步行速度 ${selection.delta > 0 ? '+' : ''}${selection.delta} 尺；不消耗反应`; summaryEn = `${selection.target}: ${selection.delta > 0 ? '+' : ''}${selection.delta} ft walking speed until this turn ends; no reaction`; break;
    }
    case 'mote-thunder-save': {
      const target = state.bursts.find((burst) => burst.id === selection.burstId)?.targets.find((target) => key(target.name) === key(selection.target));
      if (!target || target.save !== 'pending') throw new CharacterRuntimeError('No pending Mote save');
      target.save = selection.result; summary = `${target.name} 已登记潜能微尘豁免`; summaryEn = `${target.name}: Mote save recorded`; break;
    }
    case 'end-mote-thunder':
      if (!state.bursts.some((burst) => burst.id === selection.burstId)) throw new CharacterRuntimeError('Mote result is no longer active');
      state.bursts = state.bursts.filter((burst) => burst.id !== selection.burstId); summary = '潜能微尘结果已在目标卡落实'; summaryEn = 'Mote results applied on target sheets'; break;
  }
  return { runtime, name: title, nameEn: titleEn, summary, summaryEn };
}
