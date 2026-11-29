import {hasteLethargy} from './haste-state.js';
import {endSurgeInvisibility} from './wild-surge-state.js';
import {tranceMinimum} from './trance-order-state.js';
import { requireGlimmerDamageConfirmed } from './infiltrator-glimmer.js';
import { claimGlimmerAttack } from './infiltrator-glimmer.js';
import { captureMarkAttack } from './mark-attack.js';
import { clericDamageChoiceSchema } from './cleric-domain-state.js';
import { rollTypedDamage } from './cleric-domain-effects.js';
import { naturalClassDamage, naturalClassOptionsSchema, naturalBardContextSchema, naturalReckless, settleNaturalClassDamage, settleNaturalGrave, naturalSourceId } from './natural-class-combat.js';
import { druidBattleOptions, formHasTrait, formAttackAdvantage, rememberRampageHit } from './druid-battle-state.js';
export { naturalDamage } from './natural-dice.js';
import { venomProfiles } from './druid-rider-state.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { activeConditions, attackConditionMode, cannotAct } from './conditions.js';
import { DRUID_FEATURES } from './wild-shape-forms.js';
import { hasCombatFeature } from './combat-character.js';
import { naturalHitProfile, naturalTargetMode, validateNaturalHit, rememberNaturalHit } from './druid-hit-effects.js';
import { sorceryBonusUsed } from './sorcerer-combat.js';
import { druidHitOptionsSchema } from './druid-hit-state.js';
import { formTargetSize } from './druid-special-state.js';
import { finishSwallow, igniteFormTarget, prepareSwallow } from './druid-special-effects.js';
import { bloodDrainSchema } from './druid-trait-state.js';
import { payFormAction } from './druid-specials.js';
import { naturalMelee, naturalPayment, settleNaturalPayment } from './druid-economy.js';

export const druidRollSchema = z.object({ cleric: clericDamageChoiceSchema, classOptions: naturalClassOptionsSchema, bard: naturalBardContextSchema, strengthAttack: z.boolean().default(false), ...druidBattleOptions, rampageId: z.string().uuid().optional(), ability: z.literal('wild-shape-roll'), shapeId: z.string().uuid(), actionId: z.string().min(1).max(120),
  sequenceId: z.string().uuid().optional(), index: z.number().int().min(0).max(3).optional(),
  singleId: z.string().uuid().optional(),
  swallow: z.boolean().default(false), swallowSize: formTargetSize.optional(), source: z.enum(['normal', 'surge', 'haste', 'other', 'reaction', 'rampage']).default('normal'), flammable: z.boolean().default(false),
  reason: z.string().trim().max(100).default(''), actionAvailable: z.boolean().default(false), opportunityConfirmed: z.boolean().default(false),
  swallowBlindImmune: z.boolean().default(false), swallowRestrainedImmune: z.boolean().optional(),
  bonusId: z.string().uuid().optional(), creature: z.boolean().default(true), charge: z.boolean().default(false),
  targetProne: z.boolean().default(false), within5: z.boolean().default(true), grappleImmune: z.boolean().default(false), restrainedImmune: z.boolean().default(false),
  targetNotCharmer: z.boolean().default(false), fearSourceVisible: z.boolean().default(false),
  kind: z.enum(['attack', 'damage']), mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'), critical: z.boolean().default(false),
  hit: z.boolean().default(false), target: z.string().trim().min(1).max(100), rolls: z.array(z.number().int().min(1).max(20)).max(40).optional() });
export const druidAttackSchemas = [druidRollSchema,
  z.object({ ability: z.literal('wild-shape-multiattack'), shapeId: z.string().uuid(), actionId: z.string(), source: z.enum(['normal', 'surge']).default('normal') }),
  z.object({ ability: z.literal('wild-shape-miss'), shapeId: z.string().uuid(), sequenceId: z.string().uuid(), index: z.number().int().min(0).max(3) }),
  z.object({ ability: z.literal('wild-shape-recharge'), shapeId: z.string().uuid(), actionId: z.string(), roll: z.number().int().min(1).max(6).optional() }),
  z.object({ ability: z.literal('wild-shape-bonus-miss'), shapeId: z.string().uuid(), bonusId: z.string().uuid() }),
  z.object({ ability: z.literal('wild-shape-single-miss'), shapeId: z.string().uuid(), id: z.string().uuid() }),
] as const;
const schema = z.discriminatedUnion('ability', druidAttackSchemas);
type Selection = z.infer<typeof schema>;
export const isDruidAttack = (input: { ability: string }): input is Selection => druidAttackSchemas.some(schema => schema.shape.ability.value === input.ability);
export const naturalActionNames: Record<string, string> = { Bite: '啮咬', Multiattack: '多重攻击', Claw: '爪击', Claws: '爪击', Hooves: '蹄击', Beak: '喙击', Talons: '利爪',
  Ram: '冲撞', Gore: '顶撞', Slam: '拍击', Stomp: '践踏', Sting: '尾针', Fist: '拳击', Rock: '投石', Tusk: '獠牙', Constrict: '缠绕', Tail: '尾击',
  Swallow: '吞咽', Tentacles: '触须', 'Ink Cloud': '墨云', Whirlwind: '旋风', Touch: '触碰', Web: '蛛网', 'Blood Drain': '吸血', Whelm: '淹没' };

export function resolveDruidAttack(character: CharacterRecord, combat: CombatState, raw: Selection, requestId: string, die: (sides: number) => number, current: CharacterRuntimeState) {
  const input = schema.parse(raw);
  const shape = combat.classState.druid.shape;
  if (!shape || shape.id !== input.shapeId) throw new CharacterRuntimeError('The form changed; choose its current action');
  if (input.ability === 'wild-shape-recharge') {
    if (combat.classState.polymorph) throw new CharacterRuntimeError('The covered form cannot recharge its natural actions');
    const action = shape.form.actions.find(action => action.id === input.actionId), spent = shape.spentActions[input.actionId];
    if (!combat.classState.ownTurn || !spent || combat.classState.turn <= spent.spentTurn || spent.rechargeTurn === combat.classState.turn) throw new CharacterRuntimeError('Check recharge once at the start of a later turn');
    if (action?.usage?.type !== 'recharge on roll' || action.usage.dice !== '1d6' || !action.usage.min_value) throw new CharacterRuntimeError('This action has no supported recharge roll');
    const roll = input.roll ?? die(6), ready = roll >= action.usage.min_value;
    if (ready) delete shape.spentActions[input.actionId]; else spent.rechargeTurn = combat.classState.turn;
    const name = `${naturalActionNames[action.nameEn] ?? action.nameEn}充能`, nameEn = `${action.nameEn} recharge`;
    combat.history = [{ id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose: 'check', formula: '1d6', total: roll, manual: input.roll !== undefined,
      critical: false, mode: 'normal', rows: [{ name, nameEn, damageType: '', dice: [roll], bonus: 0, total: roll }] } satisfies RollRecord, ...combat.history].slice(0, 20);
    return { name, nameEn, summary: `充能 ${action.usage.min_value}–6：掷出 ${roll}，${ready ? '可再次使用' : '尚未充能'}`, summaryEn: `Recharge ${action.usage.min_value}–6: rolled ${roll}, ${ready ? 'ready' : 'not recharged'}` };
  }
  const continuing = 'singleId' in input && input.singleId ? combat.classState.druid.singleAttacks.find(a => a.id === input.singleId) : input.ability === 'wild-shape-single-miss' ? combat.classState.druid.singleAttacks.find(a => a.id === input.id) : undefined;
  const reaction = continuing ? continuing.payment?.kind === 'reaction' : input.ability === 'wild-shape-roll' && input.source === 'reaction';
  if ((!combat.classState.ownTurn && !reaction) || cannotAct(character, combat)) throw new CharacterRuntimeError('Use this form action on your own turn while able to act');
  if (input.ability === 'wild-shape-roll' && input.source === 'reaction' && (input.swallow || input.sequenceId || input.bonusId)) throw new CharacterRuntimeError('An opportunity attack is one melee attack, not Multiattack or a special action');
  if (input.ability === 'wild-shape-single-miss') {
    const single = combat.classState.druid.singleAttacks.find(attack => attack.id === input.id && attack.shapeId === shape.id && attack.turn === combat.classState.turn && !attack.damageId);
    if (!single) throw new CharacterRuntimeError('That recorded attack is no longer available');
    settleNaturalPayment(combat, single.payment, requestId, 'miss', single.natural);
    single.damageId = requestId; single.outcome = 'miss';
    return { name: '形态攻击', nameEn: 'Form attack', summary: `${single.target}：未命中／放弃此击`, summaryEn: `${single.target}: attack missed or was forgone` };
  }
  const bonusEffect = 'bonusId' in input && input.bonusId ? combat.classState.druid.targets.find(effect => effect.id === input.bonusId) : undefined;
  const bonus = bonusEffect?.bonus;
  if ('bonusId' in input && input.bonusId) {
    const eligible = bonusEffect?.applied && bonusEffect.status !== 'ended' && bonus?.eligible;
    const forgoingPaid = input.ability === 'wild-shape-bonus-miss' && !!bonus?.attackId;
    if (bonusEffect?.shapeId !== shape.id || bonus?.turn !== combat.classState.turn || bonus.damageId || (!eligible && !forgoingPaid))
      throw new CharacterRuntimeError('That Pounce or Trampling Charge follow-up is no longer available');
  }
  if (input.ability === 'wild-shape-bonus-miss') {
    if (!bonus) throw new CharacterRuntimeError('Choose a pending bonus attack');
    bonus.damageId = requestId; bonus.outcome = 'miss';
    return { name: '形态附赠攻击', nameEn: 'Form bonus attack', summary: '附赠攻击未命中／放弃', summaryEn: 'Bonus attack missed or was forgone' };
  }
  if (bonus && input.ability === 'wild-shape-roll') {
    if (input.sequenceId || input.singleId || input.index !== undefined || input.charge || !input.targetProne || !input.creature) throw new CharacterRuntimeError('This follow-up is one bonus attack against the same prone target');
    if (!bonus.attackId && sorceryBonusUsed(combat)) throw new CharacterRuntimeError('Your bonus action is already used');
  }
  if (input.ability === 'wild-shape-multiattack') {
    if (hasteLethargy(combat)) throw new CharacterRuntimeError('Haste lethargy prevents Multiattack');
    if (combat.classState.attacks.action && !combat.classState.attacks.action.expired && combat.classState.attacks.action.strikes.some(s => !s.damageId)) throw new CharacterRuntimeError('Finish the current Attack action before Multiattack');
    if (combat.classState.druid.singleAttacks.some(attack => attack.shapeId === shape.id && attack.turn === combat.classState.turn && !attack.damageId)) throw new CharacterRuntimeError('Finish the recorded form attacks before starting Multiattack');
    if (combat.classState.druid.sequence?.turn === combat.classState.turn && combat.classState.druid.sequence.strikes.some(strike => !strike.damageId)) throw new CharacterRuntimeError('Finish or forgo the current Multiattack strikes first');
    const action = shape.form.actions.find(action => action.id === input.actionId);
    if (!action?.multiattack.length || action.multiattackType !== 'actions') throw new CharacterRuntimeError('Choose a listed Multiattack action');
    const attacks = combat.classState.attacks;
    if (input.source === 'normal' ? attacks.normalUsed : !attacks.surgeAvailable) throw new CharacterRuntimeError('That action is not available');
    const strikes = action.multiattack.flatMap(part => {
      const attack = shape.form.actions.find(entry => entry.nameEn === part.action_name);
      if (!attack || attack.attackBonus === undefined) throw new CharacterRuntimeError('This Multiattack needs separate adjudication');
      return Array.from({ length: part.count }, () => ({ actionId: attack.id, attackId: null, damageId: null, target: '', natural: null, hitOptions: null, outcome: 'pending' as const }));
    });
    if (input.source === 'normal') attacks.normalUsed = true; else attacks.surgeAvailable = false;
    combat.classState.druid.sequence = { id: requestId, shapeId: shape.id, turn: combat.classState.turn, strikes };
    return { name: '多重攻击', nameEn: 'Multiattack', summary: `开始多重攻击，${strikes.length} 击分别结算`, summaryEn: `Multiattack started: resolve ${strikes.length} separate attacks` };
  }
  const sequence = combat.classState.druid.sequence;
  const single = 'singleId' in input && input.singleId ? combat.classState.druid.singleAttacks.find(attack => attack.id === input.singleId) : undefined;
  if ('singleId' in input && input.singleId && (!single || single.shapeId !== shape.id || single.turn !== combat.classState.turn || single.damageId || input.sequenceId || input.bonusId || input.index !== undefined)) throw new CharacterRuntimeError('That recorded attack is no longer available');
  const strike = bonus ?? single ?? (input.sequenceId ? sequence?.strikes[input.index ?? -1] : undefined);
  if (combat.classState.polymorph && input.ability === 'wild-shape-roll' && input.kind === 'damage' && !strike?.attackId) throw new CharacterRuntimeError('Only damage from an already recorded attack can be resolved for the covered form');
  if (input.sequenceId && (!sequence || sequence.id !== input.sequenceId || sequence.shapeId !== shape.id || sequence.turn !== combat.classState.turn || !strike || strike.damageId)) throw new CharacterRuntimeError('That Multiattack strike is no longer available');
  if (input.ability === 'wild-shape-miss') {
    if (!strike) throw new CharacterRuntimeError('Choose a pending Multiattack strike');
    strike.outcome = 'miss'; strike.damageId = requestId;
    return { name: '多重攻击', nameEn: 'Multiattack', summary: `第 ${input.index + 1} 击未命中／放弃`, summaryEn: `Strike ${input.index + 1} missed or was forgone` };
  }
  if (input.index !== undefined && !input.sequenceId) throw new CharacterRuntimeError('Choose the Multiattack sequence for this strike');
  if (strike && (strike.actionId !== input.actionId || (input.kind === 'attack' && strike.attackId))) throw new CharacterRuntimeError('Use the listed action once for this strike');
  if (strike?.target && strike.target !== input.target) throw new CharacterRuntimeError('Resolve damage against the target of this attack');
  if (strike?.natural === 1 && input.kind === 'damage') throw new CharacterRuntimeError('A natural 1 misses');
  if (hasteLethargy(combat) && !reaction && !(input.kind === 'damage' && strike?.attackId)) throw new CharacterRuntimeError('Haste lethargy prevents new form attacks');
  const hitOptions = strike?.hitOptions && input.kind === 'damage' ? strike.hitOptions : druidHitOptionsSchema.parse(input);
  if (input.source === 'rampage' && (input.sequenceId || input.bonusId || input.swallow)) throw new CharacterRuntimeError('Rampage grants one Bite, not another action combination');
  if (shape.form.id === 'stirge') {
    if (!hitOptions.creature) throw new CharacterRuntimeError('Blood Drain targets one creature');
    if (combat.classState.druid.drains.some(e => e.attached && e.shapeId === shape.id)) throw new CharacterRuntimeError('An attached stirge cannot attack; resolve blood loss or detach');
  }
  if (activeConditions(character, combat).has('charmed') && !input.targetNotCharmer) throw new CharacterRuntimeError('Confirm the target is not charming you');
  const action = shape.form.actions.find(action => action.id === input.actionId);
  if (!action || (input.kind === 'attack' ? action.attackBonus === undefined : !action.damage.length)) throw new CharacterRuntimeError('This form action has no matching roll');
  if (!strike && combat.classState.druid.singleAttacks.some(attack => attack.shapeId === shape.id && attack.turn === combat.classState.turn && attack.actionId === action.id && !attack.damageId)) throw new CharacterRuntimeError('Resolve or forgo the recorded attack first');
  validateNaturalHit(combat, action, { ...input, ...hitOptions });
  if ((hitOptions.packTactics && (!hitOptions.creature || !formHasTrait(shape.form, 'Pack Tactics'))) || (hitOptions.bloodFrenzy && (!hitOptions.creature || !naturalMelee(action) || !formHasTrait(shape.form, 'Blood Frenzy')))) throw new CharacterRuntimeError('Confirm the current form trait and a qualifying creature target');
  if (input.swallow && (input.kind !== 'attack' || strike || action.nameEn !== 'Bite' || !input.swallowSize || !input.creature || input.charge)) throw new CharacterRuntimeError('Start Swallow with one Bite attack against a sized, grappled creature');
  const swallowing = single?.swallow ?? (input.swallow ? prepareSwallow(combat, input.target, input.swallowSize!, undefined, { blindImmune: input.swallowBlindImmune, restrainedImmune: input.swallowRestrainedImmune }) : null);
  if (swallowing) prepareSwallow(combat, input.target, swallowing.size, swallowing.grappleId);
  if (input.swallow) {
    if (input.source !== 'normal' && input.source !== 'surge') throw new CharacterRuntimeError('Swallow needs a normal action or Action Surge');
    payFormAction(combat, input.source);
  }
  if (input.kind === 'attack' && action.usage && (action.usage.type !== 'recharge on roll' || action.usage.dice !== '1d6' || !action.usage.min_value)) throw new CharacterRuntimeError('Resolve this limited-use action separately');
  if (input.kind === 'attack' && shape.spentActions[action.id]) throw new CharacterRuntimeError('This action must recharge before it can be used again');
  if (input.kind === 'damage' && !input.hit) throw new CharacterRuntimeError('Confirm the hit before rolling its damage');
  if (input.kind === 'damage' && action.attackBonus === undefined) throw new CharacterRuntimeError('Resolve this saving-throw effect separately');
  const payment = !input.sequenceId && !bonus && !swallowing ? naturalPayment(character, combat, action, input, requestId, single) : null;
  if (input.kind === 'attack') requireGlimmerDamageConfirmed(combat);
  const name = `${shape.form.name} · ${naturalActionNames[action.nameEn] ?? action.nameEn}`, nameEn = `${shape.form.nameEn} · ${action.nameEn}`;
  const mode = attackConditionMode(character, combat, input.mode, naturalReckless(character, combat, shape.form, action, hitOptions.strengthAttack), { attackTarget: {target: input.target, creature: hitOptions.creature}, attribute: 'str', fearSourceVisible: input.fearSourceVisible, ...naturalTargetMode(combat, input.target, hitOptions.targetProne, hitOptions.within5, hitOptions.creature), advantage: formAttackAdvantage(shape.form, hitOptions, naturalMelee(action)) || naturalTargetMode(combat, input.target, hitOptions.targetProne, hitOptions.within5, hitOptions.creature).advantage }).mode;
  const minimum=input.kind==='attack'?tranceMinimum(character,combat):1;
  const critical = input.kind === 'damage' && (strike?.natural === 20 || input.critical);
  let cursor = 0;
  const next = (sides: number) => {
    const value = input.rolls ? input.rolls[cursor++] : die(sides);
    if (!Number.isInteger(value) || value < 1 || value > sides) throw new CharacterRuntimeError('Enter the raw dice shown for this roll');
    return value;
  };
  const plan = input.kind === 'damage' ? naturalClassDamage(character,combat,shape.form,action,{...hitOptions,critical,classOptions:input.classOptions,target:input.target,attackId:strike?.attackId}) : undefined;
  const rows: RollRecord['rows'] = input.kind === 'attack'
    ? [{ name, nameEn, damageType: '', dice: Array.from({ length: mode === 'normal' ? 1 : 2 }, () => next(20)), bonus: action.attackBonus!, total: 0 }]
    : rollTypedDamage(character, plan!.parts, critical, undefined, input.cleric.maximize, next).map((row, index) => {
      const part = plan!.parts[index];
      return { ...row, ...(part.id.startsWith('natural:') && part.nameEn === action.nameEn ? { name, nameEn } : {}) };
    });
  if (input.rolls && cursor !== input.rolls.length) throw new CharacterRuntimeError('The number of physical dice does not match this roll');
  const effectiveD20=input.kind==='attack'?Math.max(minimum,mode === 'disadvantage' ? Math.min(...rows[0].dice) : Math.max(...rows[0].dice)):null;
  if (input.kind === 'attack') rows[0].total = effectiveD20! + rows[0].bonus;
  const classResult = plan ? settleNaturalClassDamage(character,current,combat,{...input,...hitOptions,critical,attackId:strike?.attackId},plan.parts,rows,requestId,payment?.kind === 'action') : undefined;
  const siege = input.kind === 'damage' && !hitOptions.creature && formHasTrait(shape.form, 'Siege Monster');
  if (siege) for (const row of rows) row.total *= 2;
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const formula = input.kind === 'attack' ? `${minimum>1?`max(${minimum}, `:''}${mode === 'normal' ? '1d20' : mode === 'advantage' ? '2d20kh1' : '2d20kl1'}${minimum>1?')':''} ${action.attackBonus! >= 0 ? '+' : '-'} ${Math.abs(action.attackBonus!)}` : plan!.parts.map(part => {
    const count = part.count * (critical && part.critical ? 2 : 1);return `${count ? `${count}d${part.die}` : '0'}${part.bonus ? `${part.bonus >= 0 ? '+' : ''}${part.bonus}` : ''}`;
  }).join(' + ');
  const magical = shape.form.type === 'beast' && hasCombatFeature(character, 'druid', 6, DRUID_FEATURES.primalStrike);
  const record: RollRecord = { d20Minimum:minimum>1?minimum:undefined, favoredFoe: classResult?.favoredFoe, markAttack: plan?.markAttack ?? captureMarkAttack(character, combat, input.target, hitOptions.creature), sourceActionId: naturalSourceId(shape.id, action.id), target: input.target, id: requestId, name, nameEn, at: new Date().toISOString(), kind: input.kind, formula, total, rows,
    ...(siege ? { formula: `2 × (${formula})`, name: `${name} · 攻城`, nameEn: `${nameEn} · Siege Monster` } : {}),
    manual: !!input.rolls, critical, mode: input.kind === 'attack' ? mode : 'normal', magicalAttack: magical };
  if (input.kind === 'damage') settleNaturalGrave(combat, record, input.cleric, { target: input.target, creature: hitOptions.creature, attackId: strike?.attackId });
  if (input.kind === 'damage' && record.total > 0) rememberRampageHit(combat, requestId, input.target, naturalMelee(action), hitOptions.creature);
  if (input.kind === 'damage' && swallowing) finishSwallow(combat, input.target, swallowing, requestId);
  else if (input.kind === 'damage' || naturalHitProfile(shape.form, action)?.web) rememberNaturalHit(combat, action, { ...input, ...hitOptions }, requestId, name, nameEn, effectiveD20);
  if (input.kind === 'damage' && shape.form.id === 'fire-elemental' && action.nameEn === 'Touch' && (hitOptions.creature || hitOptions.flammable)) igniteFormTarget(combat, input.target, requestId, hitOptions.creature);
  if (input.kind === 'damage' && shape.form.id === 'stirge' && action.nameEn === 'Blood Drain') {
    if (combat.classState.druid.drains.length >= 40) throw new CharacterRuntimeError('Close old Blood Drain records first');
    combat.classState.druid.drains.push(bloodDrainSchema.parse({ id: requestId, shapeId: shape.id, target: input.target, attached: true }));
  }
  const venom = venomProfiles[shape.form.id];
  if (input.kind === 'damage' && hitOptions.creature && venom?.action === action.nameEn) {
    if (combat.classState.druid.venom.length >= 40) throw new CharacterRuntimeError('Close older venom records before resolving more attacks');
    combat.classState.druid.venom.push({ id: requestId, target: input.target, name, nameEn, dc: venom.dc, formula: venom.formula, half: venom.half, zero: venom.zero, result: null, applied: false, reducedToZero: false });
  }
  if (input.kind === 'attack') claimGlimmerAttack(combat, record);
  if(input.kind==='attack')endSurgeInvisibility(combat,'attack');
  combat.history = [record, ...combat.history].slice(0, 20);
  if (input.kind === 'attack' && !strike && !naturalHitProfile(shape.form, action)?.web) {
    combat.classState.druid.singleAttacks = combat.classState.druid.singleAttacks.filter(attack => attack.shapeId === shape.id && attack.turn === combat.classState.turn && !attack.damageId);
    combat.classState.druid.singleAttacks.push({ id: requestId, shapeId: shape.id, turn: combat.classState.turn, actionId: action.id, target: input.target,
      markAttack: record.markAttack, attackId: requestId, damageId: null, natural: effectiveD20!, hitOptions, payment, swallow: swallowing, outcome: 'pending' });
  }
  if (input.kind === 'attack' && action.usage) shape.spentActions[action.id] = { spentTurn: combat.classState.turn, rechargeTurn: combat.classState.turn };
  if (strike) {
    strike.target = input.target;
    if (input.kind === 'attack') { strike.attackId = requestId; strike.markAttack = record.markAttack; strike.natural = effectiveD20; strike.hitOptions = hitOptions; }
    else { strike.damageId = requestId; strike.outcome = critical ? 'critical' : 'hit'; }
  }
  if (bonus) combat.classState.attacks.bonusUsed = true;
  settleNaturalPayment(combat, payment, requestId, input.kind, effectiveD20, critical, !!naturalHitProfile(shape.form, action)?.web);
  if (input.kind === 'attack') { combat.classState.attackedThisTurn = true; if (combat.classState.effects.rage) combat.classState.effects.rage.sustained = true; }
  return { runtime: classResult?.runtime ?? current, name, nameEn, summary: `${input.target}：${swallowing ? '吞咽 · ' : ''}${input.kind === 'attack' ? '命中检定' : critical ? '暴击伤害' : '命中伤害'} ${record.formula} = ${record.targetDamage?.base ?? record.total}${siege ? '；攻城：物件伤害翻倍' : ''}${magical ? '；原初打击视为魔法攻击' : ''}${classResult?.summary ? '；'+classResult.summary : ''}${record.targetDamage ? `；往墓之途：目标实际伤害 ${record.total}，等待落实` : ''}`,
    summaryEn: `${input.target}: ${swallowing ? 'Swallow · ' : ''}${input.kind === 'attack' ? 'attack' : critical ? 'critical damage' : 'hit damage'} ${record.formula} = ${record.targetDamage?.base ?? record.total}${siege ? '; Siege Monster doubles object damage' : ''}${magical ? '; Primal Strike counts as magical' : ''}${classResult?.summaryEn ? '; '+classResult.summaryEn : ''}${record.targetDamage ? `; Path to the Grave: target damage ${record.total}, apply on target sheet` : ''}` };
}
