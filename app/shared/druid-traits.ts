import {hasteLethargy} from './haste-state.js';
import { formHasTrait, rampageSchema } from './druid-battle-state.js';
import {grantMovementDash,spendMovement} from './movement-budget.js';
import {bardCombatStats} from './bard-weapons.js';
import {projectDruidCharacter} from './druid-view.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { advanceWildShapeLife, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { advanceCombatTime } from './combat-time.js';
import { activeConditions, cannotAct } from './conditions.js';
import { resolveIncomingDamage } from './incoming-damage.js';
import { payFormAction } from './druid-specials.js';
import { sorceryBonusUsed } from './sorcerer-combat.js';
import { inkCloudSchema } from './druid-trait-state.js';
import { druidMovement } from './druid-view.js';
import { druidLifeChange } from './druid-runtime.js';

const id = z.string().uuid();
export const druidTraitSelections = [
  z.object({ ability: z.literal('wild-shape-weapon-miss'), hitId: id }),
  z.object({ ability: z.literal('wild-shape-rampage'), hitId: id, reducedToZero: z.literal(true), movement: z.number().int().min(0).max(1000).default(0) }),
  z.object({ ability: z.literal('wild-shape-ink'), shapeId: id, underwater: z.literal(true), location: z.string().trim().min(1).max(100), source: z.enum(['normal', 'surge']).default('normal') }),
  z.object({ ability: z.literal('wild-shape-ink-dash'), id }),
  z.object({ ability: z.literal('wild-shape-ink-dispersed'), id, currentConfirmed: z.literal(true) }),
  z.object({ ability: z.literal('wild-shape-ink-time'), seconds: z.number().int().min(1).max(86400) }),
  z.object({ ability: z.literal('wild-shape-trait-apply'), id, kind: z.enum(['ink', 'drain']) }),
  z.object({ ability: z.literal('close-wild-shape-trait'), id, kind: z.enum(['ink', 'drain']) }),
  z.object({ ability: z.literal('wild-shape-water'), shapeId: id, cause: z.enum(['moved', 'splashed']), units: z.number().int().min(1).max(10000), confirmed: z.literal(true),
    resistant: z.boolean().default(false), vulnerable: z.boolean().default(false), immune: z.boolean().default(false) }),
  z.object({ ability: z.literal('wild-shape-drain-tick'), id, triggerTurn: z.number().int().positive(), roll: z.number().int().min(1).max(4).optional() }),
  z.object({ ability: z.literal('wild-shape-drain-detach'), id, method: z.enum(['self', 'creature-action', 'target-dead']), confirmed: z.literal(true) }),
] as const;
const schema = z.discriminatedUnion('ability', druidTraitSelections);
type Selection = z.infer<typeof schema>;
export const isDruidTrait = (input: { ability: string }): input is Selection => druidTraitSelections.some(s => s.shape.ability.value === input.ability);
function fail(message: string): never { throw new CharacterRuntimeError(message); }

export function resolveDruidTrait(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, raw: Selection, requestId: string, die: (sides: number) => number) {
  const input = schema.parse(raw), druid = combat.classState.druid, shape = druid.shape;
  let runtime = current, name = '形态特性', nameEn = 'Form trait';
  let summary: string, summaryEn: string;
  const own = () => { if (hasteLethargy(combat)) fail('Haste lethargy prevents actions and movement'); if (!combat.classState.ownTurn || cannotAct(character, combat)) fail('Use this on your turn while able to act'); };
  if (input.ability === 'wild-shape-weapon-miss') {
    const hit = druid.weaponHits.find(hit => hit.id === input.hitId && !hit.completed && hit.shapeId === shape?.id && hit.turn === combat.classState.turn);
    if (!hit || hit.natural === 20) fail('Choose an unresolved form weapon hit that is not a natural 20');
    hit.completed = true;
    const attacks = combat.classState.attacks;
    for (const strike of [...(attacks.action?.strikes ?? []), attacks.magic?.strike, attacks.priest?.strike, ...(combat.classState.monk.sequence?.strikes ?? []), combat.classState.monk.missile, combat.classState.twoWeapon]) {
      if (strike?.attackId === hit.id && !strike.damageId) { strike.damageId = requestId; if ('outcome' in strike) strike.outcome = 'miss'; }
    }
    summary = `${hit.target.target}：该次形态武器攻击未命中，已结束`; summaryEn = `${hit.target.target}: form weapon attack missed and closed`;
  } else if (input.ability === 'wild-shape-rampage') {
    own();
    const hit = druid.rampageHits.find(h => h.id === input.hitId && !h.used && h.turn === combat.classState.turn && h.shapeId === shape?.id);
    if (!shape || !formHasTrait(shape.form, 'Rampage') || !hit || sorceryBonusUsed(combat) || (druid.rampage && !druid.rampage.used)) fail('Confirm a current melee attack reduced a creature to zero and your bonus action is available');
    const conditions = activeConditions(character, combat), speed = conditions.has('grappled') || conditions.has('restrained') ? 0 : druidMovement(character)?.walk ?? shape.form.speeds.walk;
    const limit = Math.floor(speed / 2);
    if (input.movement > limit) fail('Rampage movement cannot exceed half the current speed');
    hit.used = true; combat.classState.attacks.bonusUsed = true;
    for (const session of combat.classState.spellRolls) for (const instance of session.instances) {
      if (instance.damage?.id === hit.id) { instance.damage.applied = true; instance.damage.locked = true; }
    }
    druid.rampage = rampageSchema.parse({ id: requestId, shapeId: shape.id, turn: combat.classState.turn, hitId: hit.id, target: hit.target, movement: input.movement, limit });
    name = '狂暴冲杀'; nameEn = 'Rampage'; summary = `${hit.target} 被近战攻击降至 0：附赠动作已用，移动 ${input.movement}/${limit} 尺，可啮咬一次`;
    summaryEn = `${hit.target} reduced to 0 by a melee attack: bonus action spent; moved ${input.movement}/${limit} ft.; one Bite available`;
  } else if (input.ability === 'wild-shape-ink') {
    own();
    const action = shape?.form.actions.find(a => a.nameEn === 'Ink Cloud');
    if (!shape || shape.id !== input.shapeId || !['octopus', 'giant-octopus'].includes(shape.form.id) || action?.usage?.type !== 'recharge after rest') fail('This form has no Ink Cloud');
    if (shape.spentActions[action.id]) fail('Ink Cloud recharges after a short or long rest');
    if (druid.inkClouds.length >= 40) fail('Close old Ink Clouds first');
    payFormAction(combat, input.source);
    const radius = shape.form.id === 'octopus' ? 5 : 20;
    druid.inkClouds.push(inkCloudSchema.parse({ id: requestId, shapeId: shape.id, formId: shape.form.id, location: input.location, radius, remainingSeconds: 60, active: true, dashTurn: combat.classState.turn }));
    shape.spentActions[action.id] = { spentTurn: combat.classState.turn, rechargeTurn: combat.classState.turn };
    name = '墨云'; nameEn = 'Ink Cloud'; summary = `${input.location}：半径 ${radius} 尺，重度遮蔽 1 分钟；动作已使用，本回合可附赠疾走`;
    summaryEn = `${input.location}: ${radius}-ft. radius, heavily obscured for 1 minute; action spent; bonus-action Dash available this turn`;
  } else if (input.ability === 'wild-shape-water') {
    if (!shape || shape.id !== input.shapeId || shape.form.id !== 'fire-elemental') fail('Water Susceptibility requires the current Fire Elemental');
    let applied = 0, triggers = 0;
    const count = input.cause === 'moved' ? input.units : 1;
    while (triggers < count && runtime.wildShape) {
      const result = resolveIncomingDamage(character, runtime, combat, { ability: 'receive-damage', amount: input.cause === 'moved' ? 1 : input.units, damageType: 'cold', resistant: input.resistant, vulnerable: input.vulnerable, immune: input.immune }, requestId, die);
      runtime = result.runtime; applied += result.amount; triggers += 1;
      // Zero damage changes no subsequent water-exposure calculation.
      if (result.amount === 0) { triggers = count; break; }
    }
    name = '遇水受伤'; nameEn = 'Water Susceptibility';
    const rawDamage = input.cause === 'moved' ? triggers : input.units, life = druidLifeChange(current, runtime);
    combat.history = [{ id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', formula: input.cause === 'moved' ? `1 × ${triggers}` : String(input.units), total: applied,
      manual: true, critical: false, mode: 'normal', rows: [{ name, nameEn, damageType: 'cold', dice: [], bonus: rawDamage, total: applied }] } satisfies RollRecord, ...combat.history].slice(0, 20);
    const original = input.cause === 'moved' ? `${input.units * 5} 尺水中移动` : `${input.units} 加仑泼水`;
    summary = `${original}；${triggers} 次触发，原始 ${rawDamage} → 实际 ${applied} 点寒冷；${life.summary}`;
    summaryEn = `${input.cause === 'moved' ? `${input.units * 5} ft. moved in water` : `${input.units} gallons splashed`}; ${triggers} trigger(s), ${rawDamage} → ${applied} cold damage; ${life.summaryEn}`;
  } else if (input.ability === 'wild-shape-ink-time') {
    // This explicit control remains available after the source form ends.
    if (!druid.inkClouds.some(e => e.active)) fail('There is no active Ink Cloud');
    advanceCombatTime(combat, input.seconds); runtime = advanceWildShapeLife(runtime, input.seconds);
    summary = `墨云经过 ${input.seconds} 秒`; summaryEn = `Ink Clouds: ${input.seconds} seconds elapsed`;
  } else if (input.ability === 'wild-shape-ink-dash' || input.ability === 'wild-shape-ink-dispersed') {
    const ink = druid.inkClouds.find(e => e.id === input.id); if (!ink) fail('Choose an existing Ink Cloud');
    if (input.ability === 'wild-shape-ink-dash') {
      own();
      if (!shape || shape.id !== ink.shapeId || ink.dashTurn !== combat.classState.turn || ink.dashUsed || sorceryBonusUsed(combat)) fail('This bonus-action Dash is no longer available');
      ink.dashUsed = true; combat.classState.attacks.bonusUsed = true;
      grantMovementDash(combat,requestId);
      const conditions = activeConditions(character, combat);
      const speed = conditions.has('grappled') || conditions.has('restrained') ? 0 : druidMovement(character)?.swim ?? shape.form.speeds.swim;
      name = '墨云疾走'; nameEn = 'Ink Cloud Dash'; summary = `附赠动作：疾走；按当前移动速度取得额外移动，游泳速度 ${speed} 尺`;
      summaryEn = `Bonus action: Dash; gain extra movement equal to current speed (swim ${speed} ft.)`;
    } else {
      if (!ink.active) fail('This Ink Cloud has already ended');
      ink.active = false; ink.remainingSeconds = 0; ink.reason = 'current'; ink.applied = false;
      summary = '强水流已驱散墨云'; summaryEn = 'A significant current dispersed the ink';
    }
  } else if (input.ability === 'wild-shape-drain-tick' || input.ability === 'wild-shape-drain-detach') {
    const drain = druid.drains.find(e => e.id === input.id); if (!drain) fail('Choose an existing Blood Drain');
    name = '吸血'; nameEn = 'Blood Drain';
    if (input.ability === 'wild-shape-drain-tick') {
      if (!drain.applied || drain.pendingTurns[0] !== input.triggerTurn) fail('Confirm the previous result and resolve the oldest pending blood loss');
      const rolled = input.roll ?? die(4); if (!Number.isInteger(rolled) || rolled < 1 || rolled > 4) fail('Enter one raw d4');
      const total = rolled + 3; drain.pendingTurns.shift(); drain.drained += total;
      drain.result = { id: requestId, die: rolled, total, applied: false }; drain.applied = false;
      combat.history = [{ id: requestId, name: `${drain.target} · 失血`, nameEn: `${drain.target} · Blood loss`, at: new Date().toISOString(), kind: 'damage', purpose: 'hp-loss',
        formula: '1d4+3', total, manual: input.roll !== undefined, critical: false, mode: 'normal', rows: [{ name, nameEn, damageType: '', dice: [rolled], bonus: 3, total }] } satisfies RollRecord, ...combat.history].slice(0, 20);
      summary = `${drain.target}：失去 ${total} HP；累计后续失血 ${drain.drained}${drain.drained >= 10 ? '，应花 5 尺移动脱离' : ''}`;
      summaryEn = `${drain.target}: loses ${total} HP; ongoing blood loss ${drain.drained}${drain.drained >= 10 ? '; spend 5 ft. of movement to detach' : ''}`;
    } else {
      if (!drain.attached) fail('This stirge is already detached');
      if (input.method === 'self') {
        own();
        const conditions = activeConditions(character, combat);
        if (shape?.id !== drain.shapeId || (['grappled', 'restrained', 'paralyzed', 'stunned'] as const).some(c => conditions.has(c))) fail('The attached form must be able to spend 5 ft. of movement');
        spendMovement(combat,{id:requestId,source:'drain-detach',cost:5,speed:bardCombatStats(projectDruidCharacter(character),combat).speed});
      }
      drain.attached = false; drain.reason = input.method; drain.applied = false;
      summary = input.method === 'self' ? '已花 5 尺移动脱离' : input.method === 'target-dead' ? '目标死亡，停止吸血；按规则脱离' : '另一生物已使用动作将吸血蚊移除';
      summaryEn = input.method === 'self' ? 'Spent 5 ft. of movement to detach' : input.method === 'target-dead' ? 'Target died; stop draining and detach as required' : 'A creature used its action to remove the stirge';
    }
  } else {
    const effect = input.kind === 'ink' ? druid.inkClouds.find(e => e.id === input.id) : druid.drains.find(e => e.id === input.id);
    if (!effect) fail('Choose an existing form effect');
    if (input.ability === 'wild-shape-trait-apply') {
      if (effect.applied) fail('This result was already confirmed');
      effect.applied = true; if ('result' in effect && effect.result) effect.result.applied = true;
      summary = '外部目标／区域记录已落实'; summaryEn = 'External target or area record confirmed';
    } else {
      if (!effect.applied || ('active' in effect ? effect.active : effect.attached || effect.pendingTurns.length > 0)) fail('End and confirm this effect, including pending blood loss, before closing it');
      if (input.kind === 'ink') druid.inkClouds = druid.inkClouds.filter(e => e.id !== input.id);
      else druid.drains = druid.drains.filter(e => e.id !== input.id);
      summary = '已关闭结算记录'; summaryEn = 'Resolved record closed';
    }
  }
  return { runtime, name, nameEn, summary, summaryEn };
}
