import { z } from 'zod';
import { DAMAGE_TYPES, type CombatState, type RollRecord } from './combat.js';
import { CharacterRuntimeError } from './character-runtime.js';
import type { DruidTargetEffect } from './druid-hit-state.js';

const id = z.string().uuid();
export const targetCheckFields = { bonus: z.number().int().min(-100).max(100).default(0), mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'),
  rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(), outcome: z.enum(['passed', 'failed']).optional() };
export const druidTargetSelections = [
  z.object({ ability: z.literal('wild-shape-target-save'), id, ...targetCheckFields, immune: z.boolean().default(false), alreadyProne: z.boolean().default(false) }),
  z.object({ ability: z.literal('wild-shape-target-escape'), id, ...targetCheckFields, method: z.enum(['athletics', 'acrobatics', 'strength']), actionConfirmed: z.literal(true) }),
  z.object({ ability: z.literal('wild-shape-web-hit'), id, hit: z.boolean(), immune: z.boolean().default(false) }),
  z.object({ ability: z.literal('wild-shape-web-damage'), id, amount: z.number().int().min(1).max(10000), damageType: z.enum(DAMAGE_TYPES).exclude(['healing']) }),
  z.object({ ability: z.literal('wild-shape-target-apply'), id }),
  z.object({ ability: z.literal('wild-shape-target-end'), id, reason: z.enum(['released', 'stood-up', 'out-of-reach', 'external', 'cancelled']) }),
  z.object({ ability: z.literal('close-wild-shape-target'), id }),
] as const;
const schema = z.discriminatedUnion('ability', druidTargetSelections);
type Selection = z.infer<typeof schema>;
export const isDruidTargetSelection = (input: { ability: string }): input is Selection => druidTargetSelections.some(schema => schema.shape.ability.value === input.ability);
const fail = (message: string): never => { throw new CharacterRuntimeError(message); };
const names = { prone: ['击倒', 'Knockdown'], grapple: ['抓抱', 'Grapple'], web: ['蛛网束缚', 'Web restraint'] } as const;
export const druidTargetStatus = { pending: ['等待力量豁免', 'Awaiting STR save'], 'pending-hit': ['等待命中确认', 'Awaiting hit confirmation'], active: ['效果生效', 'Effect active'], saved: ['豁免成功', 'Save passed'], immune: ['目标免疫', 'Target immune'], ended: ['效果已结束', 'Effect ended'] } as const;

export function targetCheck(combat: CombatState, effect: Pick<DruidTargetEffect, 'target' | 'dc' | 'check'>, input: z.infer<z.ZodObject<typeof targetCheckFields>>, requestId: string, purpose: 'save' | 'check', die: (sides: number) => number, ability: 'STR' | 'DEX' = 'STR') {
  if (input.outcome && input.rolls) fail('Choose either the reported outcome or raw target dice');
  const dice = input.outcome ? [] : input.rolls ?? Array.from({ length: input.mode === 'normal' ? 1 : 2 }, () => die(20));
  if (!input.outcome && dice.length !== (input.mode === 'normal' ? 1 : 2)) fail('Enter one d20 normally, or two d20s for advantage/disadvantage');
  const total = input.outcome ? null : (input.mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)) + input.bonus;
  const passed = input.outcome ? input.outcome === 'passed' : total! >= effect.dc;
  effect.check = { id: requestId, purpose, dice, bonus: input.bonus, total, passed, reported: !!input.outcome };
  if (total !== null) {
    const name = `${effect.target} · ${purpose === 'save' ? ability === 'STR' ? '力量豁免' : '敏捷豁免' : '挣脱检定'}`, nameEn = `${effect.target} · ${purpose === 'save' ? `${ability} save` : 'Escape check'}`;
    combat.history = [{ id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose, manual: !!input.rolls, critical: false, mode: input.mode,
      formula: `${input.mode === 'normal' ? '1d20' : input.mode === 'advantage' ? '2d20kh1' : '2d20kl1'} ${input.bonus >= 0 ? '+' : '-'} ${Math.abs(input.bonus)}`, total,
      rows: [{ name, nameEn, damageType: '', dice, bonus: input.bonus, total }] } satisfies RollRecord, ...combat.history].slice(0, 20);
  }
  return passed;
}

export function resolveDruidTarget(combat: CombatState, raw: Selection, requestId: string, die: (sides: number) => number) {
  const input = schema.parse(raw), effect = combat.classState.druid.targets.find(effect => effect.id === input.id) ?? fail('This form target record is no longer available');
  const name = `${effect.name} · ${names[effect.kind][0]}`, nameEn = `${effect.nameEn} · ${names[effect.kind][1]}`;
  let summary: string, summaryEn: string;
  if (input.ability === 'wild-shape-target-save') {
    if (effect.kind !== 'prone' || effect.status !== 'pending') fail('This knockdown save has already been resolved');
    if (input.immune && input.rolls) fail('No save dice are needed for immunity to prone');
    const passed = input.immune ? true : targetCheck(combat, effect, input, requestId, 'save', die);
    effect.status = input.immune ? 'immune' : passed ? 'saved' : 'active';
    if (effect.bonus) effect.bonus.eligible = !effect.bonus.damageId && !input.immune && (!passed || input.alreadyProne);
    summary = `力量豁免 DC ${effect.dc}：${druidTargetStatus[effect.status][0]}；等待目标结果确认`;
    summaryEn = `STR save DC ${effect.dc}: ${druidTargetStatus[effect.status][1]}; confirm the target result`;
  } else if (input.ability === 'wild-shape-target-escape') {
    if (effect.status !== 'active' || effect.kind === 'prone') fail('This restraint or grapple is no longer active');
    if (effect.kind === 'web' ? input.method !== 'strength' : input.method === 'strength') fail('Use STR for webbing, or Athletics/Acrobatics for a monster grapple');
    const passed = targetCheck(combat, effect, input, requestId, 'check', die);
    if (passed) { effect.status = 'ended'; effect.reason = 'escaped'; }
    effect.applied = false;
    summary = `目标使用动作，以${input.method === 'strength' ? '力量' : input.method === 'athletics' ? '运动' : '体操'}检定挣脱 DC ${effect.dc}：${passed ? '成功' : '失败'}`;
    summaryEn = `Target used an action: ${input.method} escape check DC ${effect.dc} ${passed ? 'passed' : 'failed'}`;
  } else if (input.ability === 'wild-shape-web-hit') {
    if (effect.kind !== 'web' || effect.status !== 'pending-hit') fail('This web attack has already been resolved');
    if (effect.natural === 20 && !input.hit) fail('A natural 20 hits');
    effect.status = !input.hit ? 'ended' : input.immune ? 'immune' : 'active';
    effect.reason = input.hit ? '' : 'missed';
    summary = input.hit ? input.immune ? '命中，目标免疫束缚' : '命中，目标受蛛网束缚' : '蛛网未命中';
    summaryEn = input.hit ? input.immune ? 'Hit; target immune to restraint' : 'Hit; target restrained by webbing' : 'Web attack missed';
  } else if (input.ability === 'wild-shape-web-damage') {
    if (effect.kind !== 'web' || effect.status !== 'active' || !effect.webHp) fail('This webbing is no longer active');
    const damage = ['bludgeoning', 'poison', 'psychic'].includes(input.damageType) ? 0 : input.amount * (input.damageType === 'fire' ? 2 : 1);
    const before = effect.webHp!; effect.webHp = Math.max(0, before - damage);
    if (!effect.webHp) { effect.status = 'ended'; effect.reason = 'web-destroyed'; effect.applied = false; }
    summary = `蛛网受到 ${input.amount} → ${damage} 伤害，生命 ${before} → ${effect.webHp}${effect.webHp ? '' : '；束缚结束'}`;
    summaryEn = `Webbing takes ${input.amount} → ${damage} damage; HP ${before} → ${effect.webHp}${effect.webHp ? '' : '; restraint ends'}`;
  } else if (input.ability === 'wild-shape-target-apply') {
    if (effect.applied || ['pending', 'pending-hit'].includes(effect.status)) fail('Resolve the effect before confirming this target result');
    effect.applied = true;
    summary = `目标结果已落实：${druidTargetStatus[effect.status][0]}`; summaryEn = `Target result confirmed: ${druidTargetStatus[effect.status][1]}`;
  } else if (input.ability === 'wild-shape-target-end') {
    if (!['active', 'pending', 'pending-hit'].includes(effect.status)) fail('This target effect has already ended or been resolved');
    if (input.reason === 'stood-up' && effect.kind !== 'prone') fail('Standing up does not end a grapple or webbing');
    effect.status = 'ended'; effect.reason = input.reason; effect.applied = false;
    if (effect.bonus) effect.bonus.eligible = false;
    summary = '目标效果已结束；请同步目标状态'; summaryEn = 'Target effect ended; update the target record';
  } else {
    if (['active', 'pending', 'pending-hit'].includes(effect.status)) fail('End or resolve the effect before closing its record');
    if (effect.bonus?.attackId && !effect.bonus.damageId && effect.bonus.turn === combat.classState.turn && effect.shapeId === combat.classState.druid.shape?.id) fail('Resolve or forgo the paid bonus attack before closing this record');
    combat.classState.druid.targets = combat.classState.druid.targets.filter(entry => entry.id !== effect.id);
    summary = '目标记录已关闭'; summaryEn = 'Target record closed';
  }
  return { name, nameEn, summary: `${effect.target}：${summary}`, summaryEn: `${effect.target}: ${summaryEn}` };
}
