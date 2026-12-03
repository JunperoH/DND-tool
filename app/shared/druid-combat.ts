import {hasteLethargy} from './haste-state.js';
import type { EquipmentData } from '../src/engine/types.js';
import { formEquipmentInputSchema } from './druid-equipment-state.js';
import { druidEquipmentSelections, isDruidEquipmentSelection, resolveDruidEquipment, prepareFormEquipment } from './druid-equipment.js';
import { druidRiderSelections, isDruidRider, resolveDruidRider } from './druid-riders.js';
import { druidTargetSelections, isDruidTargetSelection, resolveDruidTarget } from './druid-targets.js';
import { druidSpecialSelections, isDruidSpecial, resolveDruidSpecial } from './druid-specials.js';
import { druidTraitSelections, isDruidTrait, resolveDruidTrait } from './druid-traits.js';
import { advanceDruidTraitTime } from './druid-trait-state.js';
import { druidAttackSchemas, isDruidAttack, resolveDruidAttack } from './druid-attacks.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { applyCharacterRuntimeAction, assumeWildShapeLife, revertWildShapeLife, advanceWildShapeLife, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { hasCombatFeature, combatPactLevel } from './combat-character.js';
import { activeConditions, cannotAct } from './conditions.js';
import { DRUID_FEATURES as F, WILD_SHAPE_RESOURCE, wildShapeLimits, wildShapeFormIssues, wildShapeIssueLabels, type WildShapeForm } from './wild-shape-forms.js';
import { syncDruidRuntime } from './druid-runtime.js';
import { sorceryBonusUsed } from './sorcerer-combat.js';

export const druidSelectionSchemas = [
  ...druidEquipmentSelections,
  ...druidAttackSchemas,
  ...druidRiderSelections,
  ...druidTargetSelections,
  ...druidSpecialSelections,
  ...druidTraitSelections,
  z.object({ ability: z.literal('wild-shape'), formId: z.string().min(1).max(100), seen: z.boolean().default(false), mergeEquipment: z.literal(true).optional(), equipmentChoices: z.array(formEquipmentInputSchema).max(500).optional(),
    timing: z.enum(['action', 'bonus']).default('action') }),
  z.object({ ability: z.literal('end-wild-shape') }),
  z.object({ ability: z.literal('wild-shape-time'), seconds: z.number().int().min(1).max(86400) }),
  z.object({ ability: z.literal('extend-wild-shape') }),
  z.object({ ability: z.literal('combat-wild-shape-healing'), pool: z.enum(['regular', 'pact', 'created']), slotLevel: z.number().int().min(1).max(9),
    rolls: z.array(z.number().int().min(1).max(8)).min(1).max(9).optional() }),
] as const;
const schema = z.discriminatedUnion('ability', druidSelectionSchemas);
type Selection = z.infer<typeof schema>;
export const druidFollowups = [...druidEquipmentSelections.map(s => s.shape.ability.value), ...druidTraitSelections.map(s => s.shape.ability.value), ...druidSpecialSelections.map(s => s.shape.ability.value), 'wild-shape-single-miss', 'wild-shape-target-save', 'wild-shape-target-escape', 'wild-shape-web-hit', 'wild-shape-web-damage', 'wild-shape-target-apply', 'wild-shape-target-end', 'close-wild-shape-target', 'wild-shape-bonus-miss', 'wild-shape-recharge', 'wild-shape-venom', 'wild-shape-venom-applied', 'close-wild-shape-venom', 'wild-shape-roll', 'wild-shape-multiattack', 'wild-shape-miss', 'end-wild-shape', 'wild-shape-time', 'extend-wild-shape', 'combat-wild-shape-healing'] as const;
export const druidProfiles = { 'wild-shape': { classId: 'druid', level: 2, category: 'action' as const, name: '荒野形态', nameEn: 'Wild Shape' } };
export const druidFeatureMatches = (key: string, id: string) => key === 'wild-shape' && [F.wildShape, F.swimmingShape, F.flyingShape, F.combatWildShape, F.elementalShape].some(feature => feature === id);
export const isDruidSelection = (s: { ability: string }): s is Selection => druidSelectionSchemas.some(def => def.shape.ability.value === s.ability);

/** Clear legacy acknowledgement gates for finished tabletop results. */
export function completeTabletopFormResults(combat: CombatState) {
  const {specials, targets, inkClouds, drains} = combat.classState.druid;
  for (const target of targets) {
    if (target.status !== 'pending' && target.status !== 'pending-hit') target.applied = true;
  }
  for (const effect of specials) {
    if (effect.status === 'pending-save') continue;
    effect.applied = true;
    if (effect.result) effect.result.applied = true;
    if (effect.impact?.result) effect.impact.result.applied = true;
  }
  for (const cloud of inkClouds) cloud.applied = true;
  for (const drain of drains) {
    drain.applied = true;
    if (drain.result) drain.result.applied = true;
  }
}
const fail = (message: string): never => { throw new CharacterRuntimeError(message); };

export function resolveDruid(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, raw: Selection, requestId: string,
  die: (sides: number) => number, lookup?: (id: string) => WildShapeForm | null, inventorySource = character, equipmentLookup?: (id: string) => EquipmentData | null) {
  const input = schema.parse(raw);
  if (isDruidEquipmentSelection(input)) return { runtime: current, ...resolveDruidEquipment(inventorySource, combat, input, equipmentLookup) };
  if (isDruidTrait(input)) return resolveDruidTrait(character, current, combat, input, requestId, die);
  if (isDruidSpecial(input)) return { runtime: current, ...resolveDruidSpecial(character, combat, input, requestId, die) };
  if (isDruidTargetSelection(input)) return { runtime: current, ...resolveDruidTarget(combat, input, requestId, die) };
  if (isDruidRider(input)) return { runtime: current, ...resolveDruidRider(combat, input, requestId, die) };
  let runtime = current;
  const limits = wildShapeLimits(character);
  let name = '荒野形态', nameEn = 'Wild Shape';
  let summary: string, summaryEn: string;
  const shape = combat.classState.druid.shape;
  const bonusAction = input.ability === 'end-wild-shape' || input.ability === 'combat-wild-shape-healing' || (input.ability === 'wild-shape' && input.timing === 'bonus');
  if (bonusAction && sorceryBonusUsed(combat)) fail('Your bonus action is already used');
  const active = () => shape && runtime.wildShape ? shape : fail('Wild Shape is not active');
  const onTurn = () => {
    if (hasteLethargy(combat)) fail('Haste lethargy prevents actions and bonus actions');
    if (!combat.classState.ownTurn || cannotAct(character, combat)) fail('This Wild Shape action requires your own turn and the ability to act');
  };
  const pay = (uses: number) => {
    if (!limits.enabled) fail('Wild Shape is not available');
    if (!limits.unlimited) runtime = applyCharacterRuntimeAction(runtime, { type: 'useFeatureResource', resourceId: WILD_SHAPE_RESOURCE, amount: uses });
  };
  if (input.ability === 'wild-shape') {
    onTurn();
    const form = lookup?.(input.formId) ?? fail('Choose an installed 2014 form');
    const issues = wildShapeFormIssues(character, form);
    if (issues.length) fail(wildShapeIssueLabels[issues[0]][1]);
    if (form.type === 'beast' && !input.seen) fail('Confirm that you have seen this beast before');
    if (input.timing === 'bonus' && limits.category !== 'bonus') fail('Bonus-action transformation requires Combat Wild Shape');
    if (input.timing === 'action' && combat.classState.attacks.normalUsed) fail('Your action is already used');
    if (!input.mergeEquipment && !input.equipmentChoices) fail('Choose how your equipment transforms');
    const equipmentChoices = prepareFormEquipment(inventorySource, combat, input.equipmentChoices);
    pay(form.type === 'elemental' ? 2 : 1);
    runtime = assumeWildShapeLife(runtime, form, limits.durationMinutes * 60);
    combat.classState.druid.sequence = null;
    combat.classState.druid.shape = { id: requestId, form: structuredClone(form), currentHp: form.maxHp, hitDiceUsed: 0,
      remainingSeconds: limits.durationMinutes * 60, equipment: equipmentChoices.some(choice => choice.mode === 'retained') ? 'selected' : 'merged', equipmentChoices, spentActions: {}, freeze: null, relentlessUsed: false };
    if (input.timing === 'action') combat.classState.attacks.normalUsed = true;
    summary = `${input.timing === 'bonus' ? '附赠动作' : '动作'}：变为${form.name}，生命 ${form.maxHp}；已记录装备处理${limits.unlimited ? '；无限次' : `；消耗 ${form.type === 'elemental' ? 2 : 1} 次`}`;
    summaryEn = `${input.timing === 'bonus' ? 'Bonus action' : 'Action'}: become ${form.nameEn}, HP ${form.maxHp}; equipment choices recorded; ${limits.unlimited ? 'unlimited uses' : `${form.type === 'elemental' ? 2 : 1} uses spent`}`;
  } else if (input.ability === 'end-wild-shape') {
    onTurn(); active(); runtime = revertWildShapeLife(runtime);
    summary = `附赠动作：恢复原形，生命 ${runtime.currentHp}`; summaryEn = `Bonus action: revert, HP ${runtime.currentHp}`;
  } else if (input.ability === 'wild-shape-time') {
    active(); runtime = advanceWildShapeLife(runtime, input.seconds); advanceDruidTraitTime(combat, input.seconds);
    summary = `经过 ${input.seconds} 秒；${runtime.wildShape ? `剩余 ${runtime.wildShape.remainingSeconds} 秒` : '已恢复原形'}`;
    summaryEn = `${input.seconds} seconds elapsed; ${runtime.wildShape ? `${runtime.wildShape.remainingSeconds} seconds remain` : 'reverted'}`;
  } else if (input.ability === 'extend-wild-shape') {
    active(); if (!limits.enabled || activeConditions(character, combat).has('unconscious')) fail('Wild Shape cannot be extended now');
    // Extending the duration is not a new transformation: retain the current form HP and spent Hit Dice.
    pay(1);
    runtime = { ...runtime, wildShape: { ...runtime.wildShape!, remainingSeconds: limits.durationMinutes * 60 } };
    summary = `延长荒野形态，生命仍为 ${runtime.currentHp}；剩余 ${limits.durationMinutes} 分钟`;
    summaryEn = `Extend Wild Shape; HP stays ${runtime.currentHp}; ${limits.durationMinutes} minutes remain`;
  } else if (isDruidAttack(input)) {
    return { runtime, ...resolveDruidAttack(character, combat, input, requestId, die, runtime) };
  } else {
    onTurn(); active();
    if (!hasCombatFeature(character, 'druid', 2, F.combatWildShape)) fail('Combat Wild Shape is not available');
    if (input.pool === 'pact' && combatPactLevel(character) !== input.slotLevel) fail('Pact slot level does not match');
    const dice = input.rolls ?? Array.from({ length: input.slotLevel }, () => die(8));
    if (dice.length !== input.slotLevel || dice.some(n => !Number.isInteger(n) || n < 1 || n > 8)) fail('Enter one d8 per slot level');
    runtime = applyCharacterRuntimeAction(runtime, input.pool === 'pact' ? { type: 'spendSpellSlot', pool: 'pact' } : { type: 'spendSpellSlot', pool: input.pool, level: input.slotLevel });
    const total = dice.reduce((sum, n) => sum + n, 0), before = runtime.currentHp;
    runtime = applyCharacterRuntimeAction(runtime, { type: 'heal', amount: total });
    name = '战斗荒野形态治疗'; nameEn = 'Combat Wild Shape healing';
    const roll: RollRecord = { id: requestId, name, nameEn, at: new Date().toISOString(), kind: 'damage', purpose: 'healing',
      formula: `${input.slotLevel}d8`, total, manual: !!input.rolls, mode: 'normal', critical: false,
      rows: [{ name, nameEn, damageType: 'healing', dice, bonus: 0, total }] };
    combat.history = [roll, ...combat.history].slice(0, 20);
    summary = `附赠动作：消耗 ${input.slotLevel} 环${input.pool === 'pact' ? '契约位' : input.pool === 'created' ? '临时法术位' : '法术位'}；治疗 ${total}，形态生命 ${before} → ${runtime.currentHp}`;
    summaryEn = `Bonus action: spent ${input.pool} level ${input.slotLevel} slot; rolled healing ${total}, form HP ${before} → ${runtime.currentHp}`;
  }
  if (bonusAction) combat.classState.attacks.bonusUsed = true;
  syncDruidRuntime(combat, runtime);
  return { runtime, name, nameEn, summary, summaryEn };
}
