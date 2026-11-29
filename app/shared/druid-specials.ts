import {hasteLethargy} from './haste-state.js';
import { z } from 'zod';
import { activeDruidBodyId } from './druid-body.js';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';
import { cannotAct } from './conditions.js';
import { naturalDamage } from './natural-dice.js';
import { targetKey } from './druid-hit-state.js';
import { targetCheck, targetCheckFields } from './druid-targets.js';
import { druidSpecialSchema, formTargetSize, formSizeRank, type DruidSpecial } from './druid-special-state.js';
import { addDruidSpecial, igniteFormTarget, recordWhirlwindProne, whelmCapacity } from './druid-special-effects.js';

const id = z.string().uuid(), target = z.string().trim().min(1).max(100);
const damageFields = { damageRolls: z.array(z.number().int().min(1).max(10)).max(8).optional(), resistant: z.boolean().default(false), vulnerable: z.boolean().default(false), immune: z.boolean().default(false) };
export const druidSpecialSelections = [
  z.object({ ability: z.literal('wild-shape-area'), shapeId: id, kind: z.enum(['whirlwind', 'whelm']), source: z.enum(['normal', 'surge']).default('normal'),
    targets: z.array(z.object({ target, size: formTargetSize, inSpace: z.literal(true) })).min(1).max(20), damageRolls: damageFields.damageRolls }),
  z.object({ ability: z.literal('wild-shape-special-save'), id, ...targetCheckFields, resistant: damageFields.resistant, vulnerable: damageFields.vulnerable, immune: damageFields.immune,
    grappleImmune: z.boolean().default(false), restrainedImmune: z.boolean().default(false), proneImmune: z.boolean().default(false), waterBreathing: z.boolean().default(false) }),
  z.object({ ability: z.literal('wild-shape-whelm-capture'), id, capture: z.boolean() }),
  z.object({ ability: z.literal('wild-shape-whelm-escape'), id, ...targetCheckFields, method: z.enum(['athletics', 'acrobatics', 'pull-strength']), actionConfirmed: z.literal(true), helperWithin5: z.boolean().default(false) }),
  z.object({ ability: z.literal('wild-shape-whirlwind-impact'), id, distance: z.number().int().min(0).max(20), direction: z.string().trim().min(1).max(100),
    kind: z.enum(['none', 'object', 'creature']), target: z.string().trim().max(100).default(''), ...targetCheckFields, ...damageFields, proneImmune: z.boolean().default(false) }),
  z.object({ ability: z.literal('wild-shape-fire-contact'), shapeId: id, target, cause: z.enum(['touched', 'melee-within5', 'entered-space']), confirmed: z.literal(true), ...damageFields }),
  z.object({ ability: z.literal('wild-shape-special-tick'), id, triggerTurn: z.number().int().positive(), targetTurnConfirmed: z.boolean().default(false), ...damageFields }),
  z.object({ ability: z.literal('wild-shape-special-apply'), id }),
  z.object({ ability: z.literal('wild-shape-special-end'), id, reason: z.enum(['doused', 'released', 'external', 'source-ended']), actionConfirmed: z.boolean().default(false) }),
  z.object({ ability: z.literal('close-wild-shape-special'), id }),
] as const;
const schema = z.discriminatedUnion('ability', druidSpecialSelections);
type Selection = z.infer<typeof schema>;
export const isDruidSpecial = (input: { ability: string }): input is Selection => druidSpecialSelections.some(s => s.shape.ability.value === input.ability);
export const specialNames = { swallow: ['吞咽', 'Swallow'], whelm: ['淹没', 'Whelm'], whirlwind: ['旋风', 'Whirlwind'], burn: ['燃烧', 'Burning'] } as const;
export const specialStatuses = { 'pending-save': ['等待力量豁免', 'Awaiting STR save'], 'choose-capture': ['选择卷入目标', 'Choose a target to contain'],
  'awaiting-impact': ['等待记录抛飞与碰撞', 'Record the fling and collision'], active: ['效果生效', 'Effect active'], 'needs-release': ['形态结束；待裁定脱离', 'Form ended; adjudicate release'], ended: ['效果已结束', 'Effect ended'] } as const;
function fail(message: string): never { throw new CharacterRuntimeError(message); }
type Mitigation = { resistant: boolean; vulnerable: boolean; immune: boolean };
function rollDamage(formula: string, rolls: number[] | undefined, die: (sides: number) => number) {
  const values = naturalDamage(formula), dice = rolls ?? Array.from({ length: values.count }, () => die(values.sides));
  if (dice.length !== values.count || dice.some(n => !Number.isInteger(n) || n < 1 || n > values.sides)) fail('Enter exactly the printed damage dice');
  return { dice, raw: Math.max(0, dice.reduce((sum, n) => sum + n, 0) + values.bonus) };
}
function damageReceipt(combat: CombatState, effect: Pick<DruidSpecial, 'target' | 'formula' | 'damageType' | 'kind'>, rolled: { dice: number[]; raw: number }, input: Mitigation, id: string,
  stage: NonNullable<DruidSpecial['result']>['stage'], half = false, prevented = false, turn = combat.classState.turn): NonNullable<DruidSpecial['result']> {
  let total = half ? Math.floor(rolled.raw / 2) : rolled.raw;
  if (input.resistant) total = Math.floor(total / 2);
  if (input.vulnerable) total *= 2;
  if (input.immune || prevented) total = 0;
  const result = { id, turn, formula: effect.formula, dice: rolled.dice, raw: rolled.raw, total, damageType: effect.damageType,
    resistant: input.resistant, vulnerable: input.vulnerable, immune: input.immune, half, applied: false, stage };
  const [cn, en] = specialNames[effect.kind], name = `${effect.target} · ${cn}`, nameEn = `${effect.target} · ${en}`;
  combat.history = [{ id, name, nameEn, at: new Date().toISOString(), kind: 'damage', formula: effect.formula, total, manual: false, mode: 'normal', critical: false,
    rows: [{ name, nameEn, damageType: effect.damageType, dice: rolled.dice, bonus: naturalDamage(effect.formula).bonus, total }] } satisfies RollRecord, ...combat.history].slice(0, 20);
  return result;
}
export function formActionIssue(combat: CombatState, source: 'normal' | 'surge') {
  if (hasteLethargy(combat)) return 'Haste lethargy prevents taking a form action';
  const attacks = combat.classState.attacks;
  if (attacks.action && !attacks.action.expired && attacks.action.strikes.some(s => !s.damageId)) return 'Finish the current Attack action first';
  if (source === 'normal' ? attacks.normalUsed : !attacks.surgeAvailable) return 'That action is not available';
  if (combat.classState.druid.singleAttacks.some(a => a.turn === combat.classState.turn && !a.damageId) || (combat.classState.druid.sequence?.turn === combat.classState.turn && combat.classState.druid.sequence.strikes.some(s => !s.damageId))) return 'Finish pending form attacks first';
  return null;
}
export function payFormAction(combat: CombatState, source: 'normal' | 'surge') {
  const issue = formActionIssue(combat, source);
  if (issue) fail(issue);
  if (source === 'normal') combat.classState.attacks.normalUsed = true;
  else combat.classState.attacks.surgeAvailable = false;
}
export function resolveDruidSpecial(character: CharacterRecord, combat: CombatState, raw: Selection, requestId: string, die: (sides: number) => number) {
  const input = schema.parse(raw), shape = activeDruidBodyId(combat) ? combat.classState.druid.shape : null;
  if (input.ability === 'wild-shape-area' || input.ability === 'wild-shape-fire-contact') {
    if (!shape || shape.id !== input.shapeId) fail('This form is no longer active');
    if (input.ability === 'wild-shape-area') {
      if (!combat.classState.ownTurn || cannotAct(character, combat)) fail('Use this action on your turn while able to act');
      const expected = input.kind === 'whirlwind' ? 'air-elemental' : 'water-elemental';
      const action = shape.form.actions.find(a => a.nameEn === specialNames[input.kind][1]);
      if (shape.form.id !== expected || action?.usage?.type !== 'recharge on roll' || action.usage.min_value !== 4) fail('This form does not have that area action');
      if (shape.spentActions[action.id]) fail('This action must recharge before it can be used again');
      if (new Set(input.targets.map(t => targetKey(t.target))).size !== input.targets.length) fail('Use a distinct label for each creature');
      const formula = input.kind === 'whirlwind' ? '3d8+2' : '2d8+4', rolled = rollDamage(formula, input.damageRolls, die);
      payFormAction(combat, input.source);
      for (const t of input.targets) addDruidSpecial(combat, druidSpecialSchema.parse({ id: crypto.randomUUID(), sourceId: requestId, shapeId: shape.id, formId: shape.form.id,
        target: t.target, size: t.size, actionId: action.id, kind: input.kind, status: 'pending-save', formula, damageType: 'bludgeoning', dc: input.kind === 'whirlwind' ? 13 : 15, initial: { ...rolled, manual: !!input.damageRolls } }));
      shape.spentActions[action.id] = { spentTurn: combat.classState.turn, rechargeTurn: combat.classState.turn };
      const name = specialNames[input.kind][0], nameEn = specialNames[input.kind][1];
      damageReceipt(combat, { target: input.targets.map(t => t.target).join('、'), formula, damageType: 'bludgeoning', kind: input.kind }, rolled, { resistant: false, vulnerable: false, immune: false }, requestId, 'initial');
      combat.history[0].manual = !!input.damageRolls;
      return { name, nameEn, summary: `动作：${formula} = ${rolled.raw}；${input.targets.length} 个目标分别作力量豁免；充能 4–6`, summaryEn: `Action: ${formula} = ${rolled.raw}; ${input.targets.length} separate STR saves; recharge 4–6` };
    }
    if (shape.form.id !== 'fire-elemental') fail('Fire Form is not active');
    if (input.cause === 'entered-space') {
      combat.classState.druid.fireEntries = combat.classState.druid.fireEntries.filter(e => e.turn === combat.classState.turn);
      if (combat.classState.druid.fireEntries.some(e => targetKey(e.target) === targetKey(input.target))) fail('Fire Form entry damage already occurred for this target on this turn');
      if (combat.classState.druid.fireEntries.length >= 40) fail('Too many Fire Form entries on this turn');
      combat.classState.druid.fireEntries.push({ target: input.target, turn: combat.classState.turn });
    }
    const effect = input.cause === 'entered-space' ? igniteFormTarget(combat, input.target, requestId) : addDruidSpecial(combat, druidSpecialSchema.parse({
      id: requestId, sourceId: requestId, shapeId: shape.id, formId: shape.form.id, target: input.target, kind: 'burn', status: 'ended', reason: 'contact-only', formula: '1d10', damageType: 'fire' }));
    if (effect.result && !effect.applied) fail('Confirm the previous target result before recording another trigger');
    effect.result = damageReceipt(combat, effect, rollDamage('1d10', input.damageRolls, die), input, requestId, 'contact'); effect.applied = false;
    combat.history[0].manual = !!input.damageRolls;
    return { name: '火焰形态', nameEn: 'Fire Form', summary: `${input.target}：触发 ${effect.result.total} 火焰伤害${input.cause === 'entered-space' ? '，目标开始燃烧' : ''}`, summaryEn: `${input.target}: triggered ${effect.result.total} fire damage${input.cause === 'entered-space' ? '; target ignited' : ''}` };
  }
  const effect = combat.classState.druid.specials.find(e => e.id === input.id) ?? fail('This special form result is no longer available');
  const [name, nameEn] = specialNames[effect.kind];
  let summary: string, summaryEn: string;
  if (input.ability === 'wild-shape-special-save') {
    if (effect.status !== 'pending-save' || !effect.initial) fail('This target save has already been resolved');
    const passed = targetCheck(combat, effect, input, crypto.randomUUID(), 'save', die);
    effect.result = damageReceipt(combat, effect, effect.initial, input, requestId, 'initial', passed && effect.kind === 'whirlwind', passed && effect.kind === 'whelm');
    combat.history[0].manual = effect.initial.manual;
    effect.status = passed ? 'ended' : effect.kind === 'whirlwind' ? 'awaiting-impact' : !input.grappleImmune && formSizeRank(effect.size) <= formSizeRank('Large') && effect.shapeId === shape?.id && !cannotAct(character, combat) ? 'choose-capture' : 'ended';
    effect.reason = passed ? effect.kind === 'whelm' ? 'pushed-out' : 'saved' : effect.status === 'ended' ? 'not-contained' : '';
    effect.prone = !passed && effect.kind === 'whirlwind' && !input.proneImmune;
    if (effect.prone) effect.proneId = recordWhirlwindProne(combat, effect, effect.target);
    effect.restrained = effect.kind === 'whelm' && effect.status === 'choose-capture' && !input.restrainedImmune; effect.waterBreathing = input.waterBreathing;
    summary = `力量豁免 DC ${effect.dc}：${passed ? '成功' : '失败'}；伤害 ${effect.result.raw} → ${effect.result.total}；${specialStatuses[effect.status][0]}`;
    summaryEn = `STR save DC ${effect.dc}: ${passed ? 'passed' : 'failed'}; damage ${effect.result.raw} → ${effect.result.total}; ${specialStatuses[effect.status][1]}`;
  } else if (input.ability === 'wild-shape-whelm-capture') {
    if (effect.kind !== 'whelm' || effect.status !== 'choose-capture' || !effect.applied) fail('Resolve and confirm this Whelm save before choosing a contained target');
    const fits = whelmCapacity(combat, effect);
    if (input.capture && (!fits || effect.shapeId !== shape?.id || cannotAct(character, combat))) fail('Whelm can hold one Large or up to two Medium or smaller creatures');
    if (!input.capture && fits) fail('Choose the creatures that fill the available Whelm capacity first');
    effect.status = input.capture ? 'active' : 'ended'; effect.reason = input.capture ? '' : 'capacity'; effect.applied = false;
    summary = input.capture ? '目标被卷入并抓抱；持续伤害在形态回合开始时结算' : '容量已满，此目标未被卷入';
    summaryEn = input.capture ? 'Target contained and grappled; ongoing damage starts on the form’s turn' : 'Capacity occupied; this target was not contained';
  } else if (input.ability === 'wild-shape-whelm-escape') {
    if (effect.kind !== 'whelm' || effect.status !== 'active') fail('This target is no longer held by Whelm');
    if (input.method === 'pull-strength' && !input.helperWithin5) fail('The helper must be within 5 ft. of the elemental');
    const save = { target: effect.target, dc: 14, check: effect.check };
    const passed = targetCheck(combat, save, input, requestId, 'check', die); effect.check = save.check;
    if (passed) { effect.status = 'ended'; effect.reason = input.method === 'pull-strength' ? 'pulled-out' : 'escaped'; effect.restrained = false; }
    effect.applied = false;
    summary = `使用动作，${input.method === 'pull-strength' ? '援助者力量' : input.method === 'athletics' ? '运动' : '体操'}检定 DC 14：${passed ? '成功脱离' : '失败'}`;
    summaryEn = `Action, ${input.method} check DC 14: ${passed ? 'escaped' : 'failed'}`;
  } else if (input.ability === 'wild-shape-whirlwind-impact') {
    if (effect.kind !== 'whirlwind' || effect.status !== 'awaiting-impact' || effect.impact || !effect.applied) fail('Confirm the failed Whirlwind save before recording one collision');
    if (input.kind === 'creature' && (!input.target || targetKey(input.target) === targetKey(effect.target))) fail('Name the other creature hit by the thrown target');
    if (input.kind !== 'creature' && (input.rolls || input.outcome)) fail('Only a creature struck by another target makes this DEX save');
    const checkState = { target: input.target, dc: 13, check: null as DruidSpecial['check'] };
    const passed = input.kind === 'creature' && targetCheck(combat, checkState, input, crypto.randomUUID(), 'save', die, 'DEX');
    const formula = Math.floor(input.distance / 10) ? `${Math.floor(input.distance / 10)}d6` : '0';
    if (input.kind === 'none' && input.damageRolls?.length) fail('No collision damage dice are needed');
    const result = input.kind === 'none' ? null : damageReceipt(combat, { ...effect, target: input.kind === 'creature' ? input.target : effect.target, formula }, rollDamage(formula, input.damageRolls, die), input, requestId, 'collision', false, passed);
    if (result) combat.history[0].manual = !!input.damageRolls;
    const prone = input.kind === 'creature' && !passed && !input.proneImmune;
    effect.impact = { distance: input.distance, direction: input.direction, kind: input.kind, target: input.target, prone,
      proneId: prone ? recordWhirlwindProne(combat, effect, input.target, true) : null, check: checkState.check, result };
    effect.status = 'ended'; effect.reason = 'flung'; effect.applied = false;
    summary = `抛飞 ${input.distance} 尺，方向 ${input.direction}；${input.kind === 'none' ? '无碰撞' : `碰撞附伤 ${result!.total}`}`;
    summaryEn = `Flung ${input.distance} ft. toward ${input.direction}; ${input.kind === 'none' ? 'no collision' : `collision damage ${result!.total}`}`;
  } else if (input.ability === 'wild-shape-special-tick') {
    if (!effect.applied) fail('Confirm the previous target result before resolving ongoing damage');
    if (effect.kind === 'burn') {
      if (effect.status !== 'active' || combat.classState.ownTurn || !input.targetTurnConfirmed || input.triggerTurn !== combat.classState.turn || effect.lastTickTurn >= input.triggerTurn) fail('Confirm this target’s turn start once per recorded turn outside your own turn');
      effect.lastTickTurn = input.triggerTurn;
    } else {
      if (!['swallow', 'whelm'].includes(effect.kind) || effect.pendingTurns[0] !== input.triggerTurn) fail('Choose the oldest pending source-turn damage');
      effect.pendingTurns.shift();
    }
    effect.result = damageReceipt(combat, effect, rollDamage(effect.formula, input.damageRolls, die), input, requestId, 'ongoing', false, false, input.triggerTurn);
    combat.history[0].manual = !!input.damageRolls; effect.applied = false;
    summary = `回合 ${input.triggerTurn} 持续伤害：${effect.formula} = ${effect.result.raw} → ${effect.result.total}`;
    summaryEn = `Turn ${input.triggerTurn} ongoing damage: ${effect.formula} = ${effect.result.raw} → ${effect.result.total}`;
  } else if (input.ability === 'wild-shape-special-apply') {
    if (effect.applied || effect.status === 'pending-save') fail('Resolve this target result before confirming it');
    effect.applied = true;
    if (effect.result) effect.result.applied = true;
    if (effect.impact?.result) effect.impact.result.applied = true;
    for (const id of [effect.proneId, effect.impact?.proneId, effect.grappleId]) {
      const linked = combat.classState.druid.targets.find(e => e.id === id);
      if (linked) linked.applied = true;
    }
    summary = '伤害及目标状态已落实'; summaryEn = 'Damage and target state confirmed';
  } else if (input.ability === 'wild-shape-special-end') {
    if (!['active', 'needs-release'].includes(effect.status)) fail('This effect cannot be ended at this stage');
    if (input.reason === 'doused' && (effect.kind !== 'burn' || !input.actionConfirmed)) fail('A creature must use an action to douse this fire');
    if (input.reason === 'source-ended' && effect.status !== 'needs-release') fail('Adjudicate release only after the swallowing form ends');
    if (input.reason === 'released' && effect.kind !== 'whelm') fail('Use the actual external ending condition for this effect');
    effect.status = 'ended'; effect.reason = input.reason; effect.restrained = false; effect.blinded = false; effect.applied = false;
    summary = '效果结束；已发生的待结算伤害保留'; summaryEn = 'Effect ended; previously triggered damage remains pending';
  } else {
    if (effect.status !== 'ended' || effect.pendingTurns.length || !effect.applied) fail('Resolve pending damage and confirm the ended effect before closing it');
    combat.classState.druid.specials = combat.classState.druid.specials.filter(e => e.id !== effect.id);
    summary = '特殊形态记录已关闭'; summaryEn = 'Special form record closed';
  }
  return { name, nameEn, summary: `${effect.target}：${summary}`, summaryEn: `${effect.target}: ${summaryEn}` };
}
