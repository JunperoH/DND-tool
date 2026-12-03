import {surgeMissileSelections,isSurgeMissile,hasMissileAllocation,resolveSurgeMissiles} from './surge-missiles.js';
import {endSurgeInvisibility} from './wild-surge-state.js';
import {tranceMinimum} from './trance-order-state.js';
import {spellAttackD20} from './spell-roll-state.js';
import {resolveBalance} from './restore-balance.js';
import {consumeTides} from './tides-chaos.js';
import {applyBombardment,hasBombardment} from './spell-bombardment.js';
import {elementalAffinitySource,applyElementalAffinity} from './elemental-affinity.js';
import {affinityChoiceSchema} from './elemental-affinity-state.js';
import {empowerPresetHealingSelection,empowerPresetHealing} from './preset-healing.js';
import { applySpellGraveDamage, claimSpellGraveHit } from './spell-domain-damage.js';
import { clericDamageChoiceSchema } from './cleric-domain-state.js';
import { spendDestructiveWrath } from './cleric-domain-effects.js';
import { requireGlimmerDamageConfirmed } from './infiltrator-glimmer.js';
import { GLIMMER_PART } from './infiltrator-glimmer-state.js';
import { claimGlimmerAttack, settleGlimmerDamage, replaceGlimmerAttack } from './infiltrator-glimmer.js';
import { planFoeSlayer,spendFoeSlayer,rememberFoeSlayerRoll } from './foe-slayer.js';
import { foeSlayerChoiceSchema } from './foe-slayer-state.js';
import { planFavoredFoe, settleFavoredFoe } from './favored-foe.js';
import { favoredFoeChoiceSchema } from './favored-foe-state.js';
import { spellPresetRollChoice, rollSpellPresetParts, selectedSpellPresetParts } from './spell-preset-rolls.js';
import { captureMarkAttack, markAttackParts } from './mark-attack.js';
import { formTargetSchema, formAttackAdvantage, formHasTrait, rememberRampageHit, hasFormAttackTraits } from './druid-battle-state.js';
import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CharacterRuntimeState } from './character-runtime.js';
import { advanceWildShapeLife, CharacterRuntimeError } from './character-runtime.js';
import type { CombatState, RollRecord } from './combat.js';
import type { SpellData } from '../src/engine/types.js';
import { isSpellAreaActive, type SpellCastRecord } from './spell-cast-state.js';
import { keepRealityBreakOpen } from './spell-reality-break.js';
import { SPELL_DAMAGE_TYPES, spellRollSessionSchema, type SpellDamageRoll, type SpellRollSession } from './spell-roll-state.js';
import { damageStagesForSession, spellAttackDelivery, spellRollProfile } from './spell-roll-rules.js';
import { availableSpellDamageStages, boundSpellDamageStageTarget, canTriggerSpellDamage, chaosBoltTypes, lockedStageType, spellDamagePartTotal, spellStageMatchesRecordedSave, spellStageSaveBinding, spellStageParts, type SpellDamageStage } from './spell-damage-stages.js';
import { knowsEmpoweredSpell, knowsSeekingSpell } from './spell-metamagic.js';
import {spendMetamagicPoints} from './metamagic-points.js';
import { combatAbilityModifier } from './combat-character.js';
import { activeConditions, attackConditionMode, cannotAct } from './conditions.js';
import { spellSaveSessionSchema, type SpellSaveSession } from './spell-save-state.js';
import { spellTempHpSelections } from './temp-hp-state.js';
import { recordSpellTempHp, reconcileSpellTempHp, resolveSpellTempHp } from './spell-temp-hp.js';
import { advanceCombatTime } from './combat-time.js';
import { glyphCreature } from './spell-glyph-state.js';
import { endSpellWeapon, newSpellWeaponState, spellCriticalMultiplier, spellCriticalThreshold, spellWeaponAttackStatus, spellWeaponControls } from './spell-weapon-state.js';
import { resolveSpellWeapon, spellWeaponSelections } from './spell-weapon.js';
import { setConcentration } from './concentration.js';

const objectModifiers = z.array(z.object({ type: z.enum(SPELL_DAMAGE_TYPES), resistant: z.boolean().default(false), vulnerable: z.boolean().default(false), immune: z.boolean().default(false) })).max(13).default([]);
const common = { castId: z.string().uuid(), index: z.number().int().min(0).max(39) };
const positive = z.number().int().min(1).max(100);
export const spellRollSelectionSchemas = [
  ...spellWeaponSelections,
  ...surgeMissileSelections,
  ...spellTempHpSelections,
  z.object({ability:z.literal('spell-bombardment'),...common,damageId:z.string().uuid(),expectedDamageRevision:z.number().int().min(1),part:z.number().int().min(0).max(25),die:z.number().int().min(0).max(99),roll:positive.optional()}),
  empowerPresetHealingSelection,
  z.object({ability: z.literal('spell-grave-hit'), ...common, attackId: z.string().uuid(), graveId: z.string().uuid(), firstHit: z.literal(true)}),
  z.object({ability: z.literal('spell-grave-damage'), ...common, damageId: z.string().uuid(), expectedDamageRevision: z.number().int().min(1), choice: clericDamageChoiceSchema}),
  z.object({ ability: z.literal('spell-preset-healing-applied'), expectedHealingRevision:z.number().int().min(1).default(1), ...common, damageId: z.string().uuid(), target: z.string().trim().min(1).max(100), appliedOnTarget: z.literal(true) }),
  z.object({ ability: z.literal('spell-object-damage'), ...common, damageId: z.string().uuid(), expectedDamageRevision: z.number().int().min(1), target: z.string().trim().min(1).max(100), eligibleObject: z.literal(true), modifiers: objectModifiers }),
  z.object({ ability: z.literal('spell-object-applied'), ...common, objectId: z.string().uuid() }),
  z.object({ ability: z.literal('spell-twin-effect'), castId: z.string().uuid(), index: z.number().int().min(0).max(1), note: z.string().trim().min(1).max(500), appliedOnTarget: z.literal(true) }),
  z.object({ ability: z.literal('close-spell-twin'), castId: z.string().uuid(), resolvedOrCancelled: z.literal(true) }),
  z.object({ ability: z.literal('resume-spell-rolls'), castId: z.string().uuid() }),
  z.object({ ability: z.literal('spell-manual-damage'), surgeMaximumConfirmed:z.boolean().default(false), elementalAffinity:affinityChoiceSchema.optional(), ...common, ...spellPresetRollChoice, effect: z.string().trim().min(1).max(200), damageTriggered: z.literal(true),
    groups: z.array(z.object({ type: z.enum(SPELL_DAMAGE_TYPES), amount: z.number().int().min(0).max(100000) })).min(1).max(12) }),
  z.object({ ability: z.literal('spell-stage-damage'), ...common, ...spellPresetRollChoice,
    stageId: z.string().min(1).max(48), target: z.string().trim().max(100).default(''), damageTriggered: z.literal(true),
    critical: z.boolean().default(false), destruction: z.boolean().default(false), elementalAffinity: affinityChoiceSchema.optional(),
    temporaryHpSelf: z.boolean().default(false),
    damageType: z.enum(SPELL_DAMAGE_TYPES).optional(), units: z.number().int().min(0).max(10000).default(0) }),
  z.object({ ability: z.literal('spell-stage-chaos-type'), ...common, damageId: z.string().uuid(), expectedDamageRevision: z.number().int().min(1), damageType: z.enum(SPELL_DAMAGE_TYPES) }),
  z.object({ ability: z.literal('spell-manual-next'), castId: z.string().uuid(), expectedCount: z.number().int().min(1).max(40), twinTarget: z.number().int().min(0).max(1).optional() }),
  z.object({ ability: z.literal('spell-roll-targets'), castId: z.string().uuid(), targets: z.array(z.string().trim().min(1).max(100)).min(1).max(40), eligibleTargets: z.literal(true), targetNotCharmer: z.boolean().default(false) }),
  z.object({ ability: z.literal('spell-roll-attack'), restoreBalance:z.object({visible:z.literal(true)}).optional(), foeSlayer: foeSlayerChoiceSchema.optional(), ...common, formTarget: formTargetSchema.optional(), eligibleObject: z.boolean().default(false), target: z.string().trim().max(100).default(''),
    mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'),
    fearSourceVisible: z.boolean().default(false), ignoreInvisibility: z.boolean().default(false), targetNotCharmer: z.boolean().default(false),
    rolls: z.array(z.number().int().min(1).max(20)).min(1).max(2).optional(),
  }),
  z.object({ ability: z.literal('spell-roll-outcome'), ...common, attackId: z.string().uuid(), outcome: z.enum(['hit', 'miss', 'critical']) }),
  z.object({ ability: z.literal('spell-seek'), ...common, attackId: z.string().uuid(), dieIndex: z.number().int().min(0).max(1), roll: z.number().int().min(1).max(20).optional() }),
  z.object({ ability: z.literal('spell-roll-damage'), elementalAffinity:affinityChoiceSchema.optional(), destructiveWrath: z.boolean().default(false), foeSlayer: foeSlayerChoiceSchema.optional(), favoredFoe: favoredFoeChoiceSchema.optional(), ...common, ...spellPresetRollChoice, triggerConfirmed: z.boolean().default(false), damageType: z.enum(SPELL_DAMAGE_TYPES).optional(),
    rolls: z.array(z.array(positive).max(100)).max(12).optional(), hex: z.boolean().default(false),
  }),
  z.object({ ability: z.literal('spell-empower'), ...common, damageId: z.string().uuid(), expectedDamageRevision: z.number().int().min(1),
    dice: z.array(z.object({ part: z.number().int().min(0).max(11), die: z.number().int().min(0).max(99) })).min(1).max(100),
    rolls: z.array(positive).max(100).optional(),
  }),
  z.object({ ability: z.literal('spell-roll-applied'), ...common, damageId: z.string().uuid(), expectedDamageRevision: z.number().int().min(1) }),
  z.object({ ability: z.literal('close-spell-rolls'), castId: z.string().uuid(), resolvedOrCancelled: z.literal(true) }),
] as const;
const schema = z.discriminatedUnion('ability', spellRollSelectionSchemas);
export type SpellRollSelection = z.input<typeof schema>;
export const spellRollFollowups = spellRollSelectionSchemas.map((entry) => entry.shape.ability.value);
export const isSpellRollSelection = (selection: { ability: string }): selection is SpellRollSelection => spellRollFollowups.some((key) => key === selection.ability);
const fail = (message: string): never => { throw new CharacterRuntimeError(message); };

function closeSpellRollRecord(combat: CombatState, session: SpellRollSession) {
  const { spellCasts, spellRolls } = combat.classState;
  const cast = spellCasts.find(entry => entry.id === session.cast.id);
  if (cast) cast.rollsOpened = true;
  spellRolls.splice(spellRolls.indexOf(session), 1);
}

export function retireOldSpellRoll(combat: CombatState, tabletop = false) {
  const { spellCasts, spellRolls, spellSaves, sorcerer } = combat.classState;
  if (spellRolls.length < 40) return;
  const recent = new Set(spellCasts.map(cast => cast.id));
  const linked = new Set([...spellSaves, ...sorcerer.healing].map(({cast}) => cast.id));
  const simple = spellRolls.filter(session => {
    const { cast, profile } = session;
    return profile.kind !== 'manual' && !session.weapon && (tabletop || !session.surgeMissiles) &&
      /^instantaneous$/i.test(cast.effective.duration.trim()) && !cast.effective.concentration &&
      !cast.glyphRelease && !cast.glyphRuneType && !cast.twinTargets && !linked.has(cast.id);
  });
  const applied = simple.find(({instances}) => instances.every(({damage}) =>
    damage?.applied && !damage.stage && (!damage.healing?.length || damage.healingApplied) &&
    !damage.objects?.some(object => !object.applied)));
  // Keep recent rolls and active effects available.
  const unused = applied ? undefined : simple.find(session => {
    const { cast, profile, instances } = session;
    return (profile.kind === 'attack' || profile.kind === 'save') && !recent.has(cast.id) &&
      instances.every(instance => !instance.attack && !instance.damage && instance.outcome === 'pending');
  });
  const finishedTabletop = tabletop ? simple.find(({cast, instances, surgeMissiles}) =>
    !recent.has(cast.id) && (surgeMissiles || instances.every(row => row.outcome === 'miss' || row.damage && !row.damage.stage))) : undefined;
  const retired = applied ?? unused ?? finishedTabletop;
  if (retired) closeSpellRollRecord(combat, retired);
}

export function openSpellRolls(character: CharacterRecord, combat: CombatState, spell: SpellData, cast: SpellCastRecord) {
  if (cast.dimensionDoor || cast.guardianNatureForm === 'tree') { cast.rollsOpened = true; return; }
  const definition = spellRollProfile(character, spell, cast);
  if (!definition) return;
  if(cast.heartStorm&&definition.profile.damageChoices.length)definition.profile.damageChoices=[cast.heartStorm.triggerType];
  retireOldSpellRoll(combat);
  const weapon = definition.profile.kind === 'attack' ? newSpellWeaponState(cast) : undefined;
  if (weapon && cast.spellId === 'spiritual-weapon') for (const past of combat.classState.spellRolls) {
    if (past.cast.spellId === cast.spellId) endSpellWeapon(combat, past, 'recast');
  }
  cast.rollsOpened = true;
  combat.classState.spellRolls.push(spellRollSessionSchema.parse({ cast, weapon, affinitySource:elementalAffinitySource(character), profile: definition.profile, empowered: null,
    instances: Array.from({ length: definition.instances }, (_, index) => ({ target: definition.profile.kind === 'save' ? '' : glyphCreature(cast) ?? cast.twinTargets?.[index] ?? '', outcome: 'pending', attack: null, damage: null })),
  }));
}
const presetHistory = (cast: SpellCastRecord) => cast.preset ? { castId: cast.id, id: cast.preset.id, name: cast.preset.name } : undefined;
function damageHistory(session: SpellRollSession, damage: SpellDamageRoll, index: number, historyId: string): RollRecord {
  return { ...(damage.destructiveWrath || damage.grave ? {spellDomain: {castId: session.cast.id, index, damageId: damage.id}} : {}), id: historyId, foeSlayer:damage.foeSlayer, favoredFoe: session.instances[index].favoredFoe, spellPreset: presetHistory(session.cast), sourceActionId: `spell:${session.cast.spellId}`, spellLevel: session.cast.castLevel,
    name: `${session.cast.preset?.name ?? session.cast.name} · ${damage.stage?.name ?? index + 1}`.slice(0, 180), nameEn: `${session.cast.preset?.name ?? session.cast.nameEn} · ${damage.stage?.nameEn ?? index + 1}`.slice(0, 180), at: new Date().toISOString(),
    target: damage.stage?.target || (session.profile.kind === 'attack' || session.cast.twinTargets ? session.instances[index].target : undefined), markAttack: session.instances[index].markAttack,
    ...(damage.stage?.result === 'temporary-hp' ? { purpose: 'healing' as const } : {}),
    kind: 'damage', mode: 'normal', critical: session.instances[index].outcome === 'critical', manual: damage.manual,
    formula: (damage.multiplier ? '2 × (' : '') + (damage.effect || damage.parts.map((part) => {
      const value = part.dice.length ? `${part.dice.length}d${part.sides}${part.bonus ? `+${part.bonus}` : ''}` : String(part.bonus);
      return `${part.repeat ? `${part.repeat} × (${value})` : part.divisor ? `(${value}) ÷ ${part.divisor}` : value} [${part.type}]`;
    }).join(' + ')) + (damage.multiplier ? ')' : ''), total: damage.total,
    rows: damage.parts.map((part) => ({ name: part.name ?? (part.id === 'class:favored-foe' ? '宿怨' : (part.id === 'hex' || part.id === 'mark:hex') ? '脆弱诅咒' : session.cast.name), nameEn: part.nameEn ?? (part.id === 'class:favored-foe' ? 'Favored Foe' : (part.id === 'hex' || part.id === 'mark:hex') ? 'Hex' : session.cast.nameEn),
      damageType: part.type, ...(part.maximized ? {maximized: true} : {}), dice: part.dice.map((die) => die.value), bonus: part.bonus, total: part.total })),
  };
}
function recordPresetDamage(session: SpellRollSession, selection: Extract<SpellRollSelection, { ability: 'spell-roll-damage' | 'spell-manual-damage' | 'spell-stage-damage' }> & { presetParts: string[]; presetConditionsConfirmed: boolean }, damage: SpellDamageRoll, combat: CombatState, requestId: string, die: (sides: number) => number, character:CharacterRecord, runtime:CharacterRuntimeState) {
  const maximize = selection.ability === 'spell-roll-damage' ? selection.destructiveWrath : selection.ability === 'spell-stage-damage' && selection.destruction;
  const preset = rollSpellPresetParts(session.cast, selection, session.instances[selection.index].outcome === 'critical', die, maximize);
  damage.presetParts = selection.presetParts;
  damage.presetConditionsConfirmed = selection.presetConditionsConfirmed;
  damage.manual ||= !!selection.presetRolls;
  for (const part of preset) {
    if (part.type === 'healing') (damage.healing ??= []).push({ ...part, type: 'healing' });
    else damage.parts.push({ ...part, type: part.type, total: part.total * (damage.multiplier ?? 1) });
  }
  damage.total = damage.parts.reduce((sum, part) => sum + part.total, 0);
  runtime=applyElementalAffinity(character,runtime,combat,session,damage,selection.index,selection.elementalAffinity);
  append(combat, damageHistory(session, damage, selection.index, requestId));
  if (damage.healing?.length) {
    const healing = damage.healing;
    damage.healingId=crypto.randomUUID();damage.healingWindow={turn:combat.classState.turn,open:true};
    append(combat, { ...damageHistory(session, damage, selection.index, damage.healingId), adjustmentOf: requestId,
      targetDamage: undefined, foeSlayer:undefined, purpose: 'healing', target: undefined, critical: false, total: healing.reduce((sum, part) => sum + part.total, 0),
      formula: healing.map(part => `${part.dice.length}d${part.sides}+${part.bonus}`).join(' + '),
      rows: healing.map(part => ({ name: part.name ?? session.cast.name, nameEn: part.nameEn, damageType: 'healing', dice: part.dice.map(die => die.value), bonus: part.bonus, total: part.total })) });
  }
  return runtime;
}
function append(combat: CombatState, record: RollRecord) { combat.history = [record, ...combat.history].slice(0, 20); }
function previousSymbolDamageIndex(session: SpellRollSession, saves?: SpellSaveSession) {
  if (!session.cast.symbol) return -1;
  return session.instances.findIndex(({damage}) => {
    const stage = damage?.stage;
    return !!damage && !!stage?.symbolEvent && stage.symbolEvent !== 'activation' &&
      (damage.applied || saves?.targets.some(target => target.saves.some(save => save.id === stage.save?.id && save.applied)));
  });
}

function pendingSpellDamageIssue(session: SpellRollSession, stages: SpellDamageStage[], target: string, combat: CombatState, saves?: SpellSaveSession) {
  if (session.instances.some(instance => instance.damage?.stage?.chaos && !instance.damage.stage.typeChosen)) return 'Choose the current Chaos Bolt damage type first';
  const realityBreak = session.cast.spellId === 'reality-break';
  if (session.instances.length >= (session.cast.spellId === 'prismatic-spray' || session.cast.symbol || realityBreak ? 40 : 20) && previousSymbolDamageIndex(session, saves) < 0) return 'This casting has reached its damage record limit';
  const targets = target ? [target] : ['', ...stages.map(boundSpellDamageStageTarget).filter((name): name is string => !!name)];
  const available = (name: string) => availableSpellDamageStages(session, stages, session.instances.length, name)
    .some(stage => canTriggerSpellDamage(session, combat, stage) &&
      (!session.cast.prismaticSpray || spellStageMatchesRecordedSave(stage, saves, name)));
  if (hasMissileAllocation(session) || ((stages.length || session.cast.symbol || realityBreak) && session.instances.some(instance => instance.damage?.stage) &&
    !targets.some(available))) return 'This casting has no remaining damage phase';
  return null;
}

export function spellRollTargetProfile(session: SpellRollSession, stages: SpellDamageStage[]) {
  return session.profile.kind === 'save' || ['ravenous-void', 'reality-break'].includes(session.cast.spellId) || stages.some(stage => stage.save) ? session.profile.savingThrow : undefined;
}

function hasPendingDamageInstance(session: SpellRollSession, target: string) {
  const independent = session.cast.spellId === 'reality-break' && session.cast.twinTargets;
  return session.instances.some(instance => !instance.damage && (!independent || instance.target === target));
}

export function nextSpellDamageTargets(session: SpellRollSession, stages: SpellDamageStage[], combat: CombatState, saves?: SpellSaveSession) {
  if (session.profile.kind !== 'manual' || session.glyphEffectEnded && session.cast.spellId !== 'reality-break') return [];
  return (session.cast.twinTargets ?? ['']).flatMap((name, index) => hasPendingDamageInstance(session, name) ||
    pendingSpellDamageIssue(session, stages, name, combat, saves) ? [] : [{ name, twinTarget: session.cast.twinTargets ? index : undefined }]);
}

export function resolveSpellRolls(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, input: SpellRollSelection, requestId: string,
  die: (sides: number) => number, rules?: { spell: (id: string) => SpellData | null }, tabletop = false) {
  const selection = schema.parse(input);
  if (selection.ability === 'spell-temp-hp-choice' || selection.ability === 'spell-temp-hp-turn' || selection.ability === 'spell-temp-hp-time') {
    let runtime = resolveSpellTempHp(combat, current, selection);
    const record = combat.spellTempHp!.find(entry => entry.castId === selection.castId)!;
    const seconds = selection.ability === 'spell-temp-hp-time' ? selection.seconds : selection.ability === 'spell-temp-hp-turn' ? 6 : 0;
    if (seconds) {
      advanceCombatTime(combat, seconds);
      runtime = reconcileSpellTempHp(combat, advanceWildShapeLife(runtime, seconds));
    }
    return { runtime, name: record.name, nameEn: record.nameEn,
      summary: `当前临时生命 ${runtime.tempHp}${record.status === 'choose' ? `，可换成 ${record.amount}` : ''}`,
      summaryEn: `Current temporary hit points ${runtime.tempHp}${record.status === 'choose' ? `; may replace with ${record.amount}` : ''}` };
  }
  if (selection.ability === 'spell-twin-effect' || selection.ability === 'close-spell-twin') {
    const twin = combat.classState.spellTwins.find(entry => entry.cast.id === selection.castId);
    if (!twin) return fail('This Twinned Spell target record is unavailable');
    let summary: string, summaryEn: string;
    if (selection.ability === 'close-spell-twin') {
      combat.classState.spellTwins = combat.classState.spellTwins.filter(entry => entry !== twin);
      summary = '已关闭孪生目标记录；不返还费用或自动结束专注'; summaryEn = 'Twin target record closed; costs are not refunded and concentration is not ended automatically';
    } else {
      const target = twin.targets[selection.index];
      if (target.applied) return fail('This target effect was already recorded');
      target.applied = true; target.note = selection.note;
      summary = `${target.name}：${target.note}`; summaryEn = `${target.name}: ${target.note}`;
    }
    return { runtime: current, name: twin.cast.name, nameEn: twin.cast.nameEn, summary, summaryEn };
  }
  if (selection.ability === 'resume-spell-rolls') {
    const cast = combat.classState.spellCasts.find(entry => entry.id === selection.castId), spell = cast && rules?.spell(cast.spellId);
    if (!cast || !spell || cast.rollsOpened || combat.classState.spellRolls.some(entry => entry.cast.id === cast.id)) return fail('This cast cannot open another damage record');
    openSpellRolls(character, combat, spell, cast);
    const opened = combat.classState.spellRolls.find(entry => entry.cast.id === cast.id);
    if (!opened) return fail('This spell has no damage to record');
    opened.profile.recovered = true;
    opened.affinitySource=undefined;
    return { runtime: current, name: cast.name, nameEn: cast.nameEn, summary: '已补建伤害记录，沿用原施法环级，不重复扣费；豁免与命中加值使用当前属性', summaryEn: 'Damage record restored at the original cast level without payment; save DC and attack modifier use current attributes' };
  }
  const session = combat.classState.spellRolls.find((entry) => entry.cast.id === selection.castId);
  if (!session) return fail('This spell roll record is unavailable');
  if (selection.ability === 'spell-weapon-time') {
    if (!session.weapon?.seconds) return fail('The floating weapon is no longer active');
    advanceCombatTime(combat, selection.seconds);
    const runtime = reconcileSpellTempHp(combat, advanceWildShapeLife(current, selection.seconds));
    return {runtime,name:session.cast.name,nameEn:session.cast.nameEn,
      summary:`已推进 ${selection.seconds} 秒游戏时间`,summaryEn:`Advanced ${selection.seconds} seconds of game time`};
  }
  if (selection.ability === 'spell-weapon-place' || selection.ability === 'spell-weapon-initial' ||
      selection.ability === 'spell-weapon-bonus' || selection.ability === 'spell-weapon-end') {
    const result = resolveSpellWeapon(character, combat, session, selection, tabletop);
    if (selection.ability === 'spell-weapon-end' && combat.concentrationCastId === session.cast.id) setConcentration(combat, '');
    return {runtime:current,name:session.cast.name,nameEn:session.cast.nameEn,...result};
  }
  const saveSession = combat.classState.spellSaves.find(entry => entry.cast.id === session.cast.id);
  const boundGlyphTarget = glyphCreature(session.cast);
  if (session.glyphEffectEnded && (selection.ability === 'spell-roll-attack' || selection.ability === 'spell-manual-next'))
    return fail('The stored glyph effect has ended');
  if (selection.ability === 'spell-roll-attack' && boundGlyphTarget && (selection.target !== boundGlyphTarget || selection.formTarget?.creature === false))
    return fail('Use the creature that triggered this glyph for the stored spell attack');
  if(session.cast.surgeCasting&&['spell-empower','spell-seek','empower-preset-healing'].includes(selection.ability))return fail('Metamagic cannot affect a Wild Magic Surge spell');
  if(selection.ability==='surge-missile-roll'||selection.ability==='surge-missile-applied'||selection.ability==='surge-missile-bombardment'){
    const result=resolveSurgeMissiles(character,combat,session,selection,requestId,die);
    return {runtime:current,name:session.cast.name,nameEn:session.cast.nameEn,...result};
  }
  if(isSurgeMissile(session)&&selection.ability!=='close-spell-rolls')return fail('Use the seven-missile allocation and damage record for this surge');
  let runtime = current, summary: string, summaryEn: string;
  if (selection.ability === 'close-spell-rolls') {
    if (keepRealityBreakOpen(saveSession, combat)) return fail('Keep this damage record until the Reality Break effect and pending results are settled');
    if (session.weapon && !spellWeaponControls(session, combat, tabletop)?.canClose)
      return fail('End the floating weapon and settle any pending attacks before closing its record');
    if (saveSession?.symbolArea && (saveSession.symbolArea.phase !== 'ended' || saveSession.targets.some(row => row.saves.some(save => save.symbolEvent && save.result !== 'immune' && !save.applied))))
      return fail('End Symbol and settle its pending target saves before closing its damage record');
    closeSpellRollRecord(combat, session);
    summary = '已关闭本次掷骰记录；施法费用不返还'; summaryEn = 'Spell roll record closed; casting costs are not refunded';
  } else if (selection.ability === 'spell-manual-next') {
    if (session.profile.kind !== 'manual' || session.instances.length !== selection.expectedCount) return fail('Finish the current damage record before adding another');
    if (session.cast.twinTargets && selection.twinTarget === undefined) return fail('Choose which twin target triggered this damage');
    const target = selection.twinTarget !== undefined ? session.cast.twinTargets?.[selection.twinTarget] ?? '' : '';
    if (hasPendingDamageInstance(session, target)) return fail('Finish the current damage record before adding another');
    const stages = damageStagesForSession(character, session, saveSession);
    const issue = pendingSpellDamageIssue(session, stages, target, combat, saveSession);
    if (issue) return fail(issue);
    if (session.cast.symbol && session.instances.length >= 40) session.instances.splice(previousSymbolDamageIndex(session, saveSession), 1);
    session.instances.push({ target, outcome: 'pending', attack: null, damage: null });
    summary = '已添加下一次伤害记录，不重复扣法术位'; summaryEn = 'Added another damage record without spending a spell slot';
  } else if (selection.ability === 'spell-roll-targets') {
    if (session.cast.glyphRelease || session.cast.glyphRuneType) return fail('Use the targets recorded at the glyph trigger');
    if (session.cast.symbol) return fail('Add targets from the Symbol area after it activates');
    if (session.cast.twinTargets && (selection.targets.length !== 2 || selection.targets.some((name, i) => name !== session.cast.twinTargets![i]))) return fail('Use the two original twin targets');
    const profile = spellRollTargetProfile(session, damageStagesForSession(character, session));
    if (!profile) return fail('This spell has no available damage saving throw');
    if (['ravenous-void', 'reality-break'].includes(session.cast.spellId) && !isSpellAreaActive(session, combat)) return fail(`${session.cast.nameEn} has ended`);
    if (session.cast.spellId === 'reality-break' && !session.cast.twinTargets && selection.targets.length !== 1) return fail('Reality Break affects one creature');
    if (combat.classState.spellSaves.some(entry => entry.cast.id === selection.castId)) return fail('This cast already has target records');
    if (new Set(selection.targets.map(name => name.toLowerCase())).size !== selection.targets.length) return fail('List each target once');
    if (profile.selfOnly && selection.targets.some(name => name !== character.name)) return fail('This save is only made by the caster');
    if (activeConditions(character, combat).has('charmed') && !selection.targetNotCharmer) return fail('Confirm the targets are not your charmer');
    combat.classState.spellSaves.push(spellSaveSessionSchema.parse({ cast: session.cast, profile,
      targets: selection.targets.map(name => ({ name, metamagic: null, savesMade: 0, saves: [] })) }));
    summary = '已记录本次施法目标，使用施法时的豁免 DC'; summaryEn = 'Targets recorded using this cast’s original save DC';
  } else {
    const instance = session.instances[selection.index];
    if (!instance) return fail('Choose an attack or damage roll from this cast');
    if (selection.ability === 'spell-grave-hit') {
      claimSpellGraveHit(combat, session, selection.index, selection.attackId, selection.graveId, character.name);
      summary = `${instance.target}：往墓之途已绑定本次命中，完成重掷后结算目标伤害`;
      summaryEn = `${instance.target}: Path to the Grave bound to this hit; finish rerolls before target damage`;
    } else if (selection.ability === 'empower-preset-healing') {
      const result=empowerPresetHealing(character,runtime,combat,session,selection,requestId,die);runtime=result.runtime;summary=result.summary;summaryEn=result.summaryEn;
    } else if (selection.ability === 'spell-preset-healing-applied') {
      const damage = instance.damage;
      if (!damage || damage.id !== selection.damageId || !damage.healing?.length || damage.healingApplied || damage.healingRevision!==selection.expectedHealingRevision) return fail('This preset healing is unavailable or already applied');
      damage.healingApplied = true; damage.healingTarget = selection.target;
      const total = damage.healing.reduce((sum, part) => sum + part.total, 0);
      append(combat, { ...damageHistory(session, damage, selection.index, requestId), purpose: 'healing', adjustmentOf: damage.id,
        target: selection.target, formula: damage.healing.map(part => `${part.dice.length}d${part.sides}+${part.bonus}`).join(' + '), total, critical: false,
        rows: damage.healing.map(part => ({ name: part.name ?? session.cast.name, nameEn: part.nameEn, damageType: 'healing', dice: part.dice.map(die => die.value), bonus: part.bonus, total: part.total })) });
      summary = `${selection.target}：已在目标卡处理 ${total} 点预设治疗`; summaryEn = `${selection.target}: ${total} preset healing applied on target sheet`;
    } else if (selection.ability === 'spell-object-applied') {
      const object = instance.damage?.objects?.find(object => object.id === selection.objectId);
      if (!object || object.applied) return fail('This object damage is unavailable or already applied');
      object.applied = true; summary = `${object.target}：物件伤害已落实`; summaryEn = `${object.target}: object damage applied`;
    } else if (selection.ability === 'spell-object-damage') {
      const damage = instance.damage;
      if (!damage || damage.id !== selection.damageId || damage.revision !== selection.expectedDamageRevision || !damage.siegeSource || damage.applied || session.profile.kind === 'attack' ||
          damage.stage?.result || (damage.stage?.chaos && !damage.stage.typeChosen)) return fail('Choose an open non-attack damage result produced with Siege Monster');
      if ((damage.objects?.length ?? 0) >= 40 || damage.objects?.some(object => object.target === selection.target)) return fail('Use a distinct object target or another damage event');
      if (new Set(selection.modifiers.map(row => row.type)).size !== selection.modifiers.length || selection.modifiers.some(row => !damage.parts.some(part => part.type === row.type))) return fail('Choose each existing damage type once');
      const types = [...new Set(damage.parts.map(part => part.type))];
      const groups = types.map(type => {
        const base = damage.parts.filter(part => part.type === type).reduce((sum, part) => sum + part.total, 0) * 2;
        const modifier = selection.modifiers.find(row => row.type === type) ?? { resistant: false, vulnerable: false, immune: false };
        const total = modifier.immune ? 0 : Math.floor(base / (modifier.resistant ? 2 : 1)) * (modifier.vulnerable ? 2 : 1);
        return { type, base, total, resistant: modifier.resistant, vulnerable: modifier.vulnerable, immune: modifier.immune };
      });
      const total = groups.reduce((sum, group) => sum + group.total, 0);
      damage.objects = [...(damage.objects ?? []), { id: requestId, target: selection.target, groups, total, applied: false }]; damage.locked = true;
      append(combat, { ...damageHistory(session, damage, selection.index, requestId), adjustmentOf: damage.id, name: `${session.cast.name} · 攻城 · ${selection.target}`.slice(0, 180), nameEn: `${session.cast.nameEn} · Siege Monster · ${selection.target}`.slice(0, 180),
        formula: `2 × (${damage.total}) → ${total}`, total, targetDamage: { target: selection.target, base: damage.total, total, groups },
        rows: groups.map(group => ({ name: selection.target, nameEn: selection.target, damageType: group.type, dice: [], bonus: group.base, total: group.total })) });
      summary = `${selection.target}：攻城及类型减免后 ${total} 点伤害`; summaryEn = `${selection.target}: ${total} damage after Siege Monster and typed reductions`;
    } else if (selection.ability === 'spell-stage-damage') {
      if (session.profile.kind !== 'manual' || instance.damage || hasMissileAllocation(session)) return fail('This staged damage record is unavailable');
      if (boundGlyphTarget && selection.target && selection.target !== boundGlyphTarget) return fail('Use the creature that triggered this glyph for the stored spell damage');
      const stages = damageStagesForSession(character, session, saveSession);
      const target = session.cast.glyphRuneType ? '' : session.cast.twinTargets ? instance.target : selection.temporaryHpSelf ? character.name : boundGlyphTarget ?? selection.target;
      const stage = availableSpellDamageStages(session, stages, selection.index, target).find(candidate => candidate.id === selection.stageId);
      if (!stage || ((stage.chaos || stage.limit?.perTarget) && !stage.self && !target)) return fail('Choose an available damage trigger and its target');
      if (!canTriggerSpellDamage(session, combat, stage)) return fail('This spell is no longer concentrating');
      if (selection.temporaryHpSelf && (stage.result !== 'temporary-hp' || (session.cast.twinTargets && instance.target !== character.name))) return fail('Select a temporary hit point phase targeting the caster');
      if (stage.onlyPreset && !selectedSpellPresetParts(session.cast, selection.presetParts).length) return fail('Select the dice for the duplicated spell');
      if (selection.presetRolls) return fail('Use electronic dice for a staged spell roll');
      if (!spellStageMatchesRecordedSave(stage, saveSession, target)) return fail('This phase does not match the recorded target save outcome');
      const saveId = spellStageSaveBinding(stage, saveSession, target);
      if (session.glyphEffectEnded && !stage.realityBreak && !saveId && !saveSession?.targets.some(row =>
        (!target || row.name === target) && row.saves.some(save => !save.applied && save.ability === stage.save?.ability &&
          (save.result === 'failed' || save.result === 'passed' && stage.save.success !== 'none'))))
        return fail('The stored glyph effect has ended');
      if (saveId && session.instances.some(row => row.damage?.stage?.id === stage.id && row.damage.stage.save?.id === saveId))
        return fail('Damage was already rolled for this target save and phase');
      if (stage.units ? selection.units < stage.units.min || selection.units > stage.units.max : selection.units !== 0) return fail('Enter the actual quantity for this damage trigger');
      if (selection.critical && !stage.critical) return fail('This spell phase cannot critically hit');
      const typeLock = lockedStageType(session, stage);
      if (typeLock && typeLock !== selection.damageType) return fail('Use the damage type first chosen for this cast');
      if (stage.chaos && (selection.destruction || selection.elementalAffinity)) return fail('Choose Chaos Bolt damage type after rolling');
      instance.target = stage.self ? character.name : target;
      instance.outcome = selection.critical ? 'critical' : 'pending';
      const rolled = spellStageParts(stage, session.cast, selection.damageType, selection.units).map(part => {
        if (!part.type) return fail('Choose the damage type allowed by this phase');
        const count = part.count * (selection.critical ? stage.critical ?? 1 : 1);
        const maximized = count > 0 && !stage.result && (!!session.cast.surgeDamageId || selection.destruction && ['thunder', 'lightning'].includes(part.type));
        const dice = Array.from({ length: count }, () => {
          const value = maximized ? part.sides : die(part.sides);
          return { original: value, value, rerolled: false };
        });
        const result = { ...part, type: part.type, ...(maximized ? { maximized: true } : {}), dice };
        return { ...result, total: spellDamagePartTotal(result) };
      });
      const firstD8 = rolled[0].dice[0]?.value, secondD8 = rolled[0].dice[1]?.value;
      if (stage.chaos) for (const part of rolled) part.type = chaosBoltTypes[firstD8 - 1];
      const damage: SpellDamageRoll = { id: requestId, revision: 1, at: new Date().toISOString(), rolledTurn: combat.classState.turn,
        stage: { id: stage.id, name: stage.label[0], nameEn: stage.label[1], group: stage.limit?.group, target: instance.target || undefined,
          prismatic: stage.prismatic ? true : undefined,
          symbolEvent: stage.symbol?.event,
          save: stage.save && {...stage.save, ...(saveId ? {id: saveId} : {})},
          choice: selection.damageType, typeGroup: stage.typeGroup, result: stage.result, chaos: stage.chaos, typeChosen: stage.chaos ? firstD8 === secondD8 : undefined },
        destructiveWrath: selection.destruction || undefined, healingRevision: 1, healingEmpowered: false, effect: '', parts: rolled,
        siegeSource: formHasTrait(combat.classState.druid.shape?.form, 'Siege Monster'),
        total: rolled.reduce((sum, part) => sum + part.total, 0), applied: false, locked: false, manual: false, empowered: false };
      instance.damage = damage;
      if (stage.realityBreak) saveSession!.targets[stage.realityBreak.index].realityBreak!.damageId = damage.id;
      if (stage.result === 'temporary-hp') {
        runtime = recordSpellTempHp(combat, runtime, session.cast, { self: selection.temporaryHpSelf, amount: damage.total,
          dice: rolled.flatMap(part => part.dice.map(entry => entry.value)), formula: '(5d12) ÷ 2' });
        append(combat, damageHistory(session, damage, selection.index, requestId));
      } else if (session.cast.spellId !== 'wish' || stage.onlyPreset) runtime = recordPresetDamage(session, selection, damage, combat, requestId, die, character, runtime);
      else append(combat, damageHistory(session, damage, selection.index, requestId));
      if (selection.destruction) runtime = spendDestructiveWrath(character, runtime, combat, damage.parts.map(part => ({ damageType: part.type, count: part.count })));
      summary = `${stage.label[0]}：${damage.total}${stage.result === 'temporary-hp' ? ' 点临时生命值' : ' 点减免前伤害'}`;
      summaryEn = `${stage.label[1]}: ${damage.total}${stage.result === 'temporary-hp' ? ' temporary hit points' : ' damage before reductions'}`;
    } else if (selection.ability === 'spell-manual-damage') {
      if (session.cast.spellId === 'ravenous-void') return fail('Roll the sphere damage for a confirmed Ravenous Void event');
      if (session.cast.spellId === 'reality-break') return fail('Use the damage phase selected by the current Reality Break d10');
      if (session.cast.prismaticSpray) return fail('Roll the recorded rays for this Prismatic Spray target');
      if (session.cast.symbol) return fail('Roll the death glyph damage for the confirmed Symbol event');
      if (session.cast.glyphRuneType) return fail('Roll the inscribed rune’s damage using electronic dice');
      if(session.cast.surgeDamageId&&!selection.surgeMaximumConfirmed)return fail('Confirm these spell damage totals use the maximum before reductions');
      if (session.profile.kind !== 'manual' || instance.damage) return fail('This manual damage record is not available');
      if (new Set(selection.groups.map(group => group.type)).size !== selection.groups.length) return fail('Combine damage of the same type into one group');
      if (selection.groups.some(group => group.type === session.cast.damageConversion?.from)) return fail('Use this cast’s transmuted damage type');
      if (!session.cast.twinTargets) instance.target = selection.effect;
      instance.damage = { rolledTurn:hasBombardment(character)?combat.classState.turn:undefined, healingRevision:1,healingEmpowered:false, id: requestId, revision: 1, at: new Date().toISOString(), siegeSource: formHasTrait(combat.classState.druid.shape?.form, 'Siege Monster'), effect: selection.effect, parts: selection.groups.map((group, index) => ({
        id: `manual:${index}`, count: 0, sides: 2, bonus: group.amount, type: group.type, dice: [], total: group.amount,
      })), total: selection.groups.reduce((sum, group) => sum + group.amount, 0), applied: false, locked: false, manual: true, empowered: false };
      runtime=recordPresetDamage(session, selection, instance.damage, combat, requestId, die, character, runtime);
      summary = `${selection.effect}：已记录 ${instance.damage.total} 点减免前伤害`; summaryEn = `${selection.effect}: ${instance.damage.total} damage recorded before reductions`;
    } else if (selection.ability === 'spell-roll-attack' && session.cast.glyphRelease) {
      if (session.profile.kind !== 'attack' || instance.attack || !selection.target) return fail('Choose an open spell attack for the triggered glyph');
      const weaponAttack = spellWeaponAttackStatus(session, combat, selection.index, tabletop);
      if (session.weapon && (!weaponAttack?.ready || selection.target !== weaponAttack.target.name))
        return fail('Choose the next confirmed weapon target on the current turn');
      if (selection.restoreBalance || selection.foeSlayer || selection.eligibleObject && !weaponAttack)
        return fail('Use the glyph’s stored attack bonus against the confirmed target');
      const count = selection.mode === 'normal' ? 1 : 2;
      if (selection.rolls && selection.rolls.length !== count) return fail(`Enter ${count} d20 results`);
      const dice = selection.rolls ?? Array.from({length: count}, () => die(20));
      const raw = spellAttackD20({mode: selection.mode, dice});
      const bonus = session.profile.attackBonus, total = raw + bonus;
      instance.target = selection.target;
      const critical = raw >= spellCriticalThreshold(session);
      instance.outcome = critical ? 'critical' : raw === 1 ? 'miss' : 'pending';
      instance.attack = {id: requestId, at: new Date().toISOString(), dice, mode: selection.mode, bonus, total, manual: !!selection.rolls};
      append(combat, {id: requestId, at: instance.attack.at, sourceActionId: `spell:${session.cast.spellId}`, spellLevel: session.cast.castLevel,
        name: `${session.cast.name} · ${instance.target}`, nameEn: `${session.cast.nameEn} · ${instance.target}`, target: instance.target,
        kind: 'attack', formula: `${selection.mode === 'normal' ? '1d20' : selection.mode === 'advantage' ? '2d20kh1' : '2d20kl1'}+${bonus}`,
        total, manual: instance.attack.manual, mode: selection.mode, critical,
        rows: [{name: '法术攻击', nameEn: 'Spell attack', damageType: '', dice, bonus, total}]});
      summary = `刻纹法术攻击 ${total}`; summaryEn = `Glyph spell attack: ${total}`;
    } else if (selection.ability === 'spell-roll-attack') {
      if (session.cast.twinTargets && selection.target !== session.cast.twinTargets[selection.index]) return fail('Use the original twin target for this attack');
      if (session.profile.kind !== 'attack' || instance.attack) return fail('This spell attack was already rolled or is not available');
      const weaponAttack = spellWeaponAttackStatus(session, combat, selection.index, tabletop);
      if (session.weapon && (!weaponAttack?.ready || selection.target !== weaponAttack.target.name))
        return fail('Choose the next confirmed weapon target on the current turn');
      if (cannotAct(character, combat)) return fail('A conscious character is required to make this spell attack');
      if (activeConditions(character, combat).has('charmed') && !selection.targetNotCharmer) return fail('Confirm this target is not your charmer');
      requireGlimmerDamageConfirmed(combat);
      const shape = combat.classState.druid.shape, target = formTargetSchema.parse({ ...selection.formTarget, target: selection.target,
        ...(weaponAttack ? {creature:weaponAttack.target.kind === 'creature'} : {}) });
      const melee = spellAttackDelivery(session.profile) === 'melee';
      if ((!target.creature && ((!selection.eligibleObject && !weaponAttack) || session.cast.twinTargets)) || (target.packTactics && (!target.creature || !formHasTrait(shape?.form, 'Pack Tactics'))) || (target.bloodFrenzy && (!target.creature || !melee || !formHasTrait(shape?.form, 'Blood Frenzy')))) return fail('Confirm a valid spell target and the current form attack conditions');
      instance.form = shape && hasFormAttackTraits(shape.form) ? { shapeId: shape.id, turn: combat.classState.turn, target, melee, siege: formHasTrait(shape.form, 'Siege Monster'), rampage: combat.classState.ownTurn && melee && target.creature && formHasTrait(shape.form, 'Rampage') } : null;
      const originalMode = attackConditionMode(character, combat, selection.mode, false, { ...selection, attackTarget: target, advantage: !!shape && formAttackAdvantage(shape.form, target, melee) }).mode;
      if(selection.restoreBalance){
        if(originalMode==='normal')return fail('Restore Balance requires actual advantage or disadvantage');
        resolveBalance(character,runtime,combat,{ability:'restore-balance',target:character.name,kind:'attack',context:`${session.cast.name} · ${selection.index+1} → ${selection.target}`.slice(0,200),feet:0,visible:true,beforeRoll:true,originalMode,targetNotCharmer:true},requestId,die);
      }
      const mode=selection.restoreBalance?'normal':originalMode,count=mode==='normal'?1:2;
      if (selection.rolls && selection.rolls.length !== count) return fail(`Enter ${count} d20 results`);
      const dice = selection.rolls ?? Array.from({ length: count }, () => die(20));
      instance.markAttack = captureMarkAttack(character, combat, selection.target, target.creature);
      const foeSlayer=planFoeSlayer(character,combat,selection.foeSlayer,instance.markAttack,'attack');
      if(foeSlayer)foeSlayer.spell={castId:session.cast.id,index:selection.index};
      const bonus=session.profile.attackBonus+(foeSlayer?.bonus??0);
      const minimum=tranceMinimum(character,combat),raw=spellAttackD20({mode,dice,d20Minimum:minimum}),total=raw+bonus;
      const critical = raw >= spellCriticalThreshold(session);
      instance.target = selection.target; instance.outcome = critical ? 'critical' : raw === 1 ? 'miss' : 'pending';
      instance.attack = { d20Minimum:minimum>1?minimum:undefined, restoreBalanceId:selection.restoreBalance?requestId:undefined,foeSlayer, id: requestId, at: new Date().toISOString(), dice, mode, bonus, total, manual: !!selection.rolls };
      const record:RollRecord={ d20Minimum:instance.attack.d20Minimum, restoreBalanceId:instance.attack.restoreBalanceId,id: requestId, foeSlayer, spellPreset: presetHistory(session.cast), sourceActionId: `spell:${session.cast.spellId}`, name: `${session.cast.name} · ${instance.target || `第 ${selection.index + 1} 击`}`,
        nameEn: `${session.cast.nameEn} · ${instance.target || `Attack ${selection.index + 1}`}`, target: instance.target, markAttack: instance.markAttack, at: instance.attack.at, kind: 'attack', formula: `${minimum>1?`max(${minimum}, `:''}${mode==='normal'?'1d20':mode==='advantage'?'2d20kh1':'2d20kl1'}${minimum>1?')':''}+${instance.attack.bonus}`,
        total, manual: !!selection.rolls, mode, critical, rows: [{ name: '法术攻击', nameEn: 'Spell attack', damageType: '', dice, bonus: instance.attack.bonus, total }] };
      claimGlimmerAttack(combat, record); append(combat,record);spendFoeSlayer(combat,foeSlayer);
      rememberFoeSlayerRoll(character,combat,record,instance.markAttack,`spell:${session.cast.id}:${selection.index}`,null,{castId:session.cast.id,index:selection.index,rollId:requestId});
      summary = `第 ${selection.index + 1} 击命中结果 ${total}，确认目标是否被命中`; summaryEn = `Attack ${selection.index + 1}: ${total}; confirm whether it hits the target`;
      if(selection.restoreBalance){const balance=combat.classState.sorcerer.balance!.records.find(r=>r.id===requestId)!;balance.roll=dice[0];balance.manual=!!selection.rolls;balance.applied=true;balance.linkedSpellAttack={castId:session.cast.id,index:selection.index,attackId:requestId};}
      consumeTides(character,combat,'attack',requestId);
      endSurgeInvisibility(combat,'attack');
    } else if (selection.ability === 'spell-roll-outcome') {
      if (!instance.attack || instance.attack.id !== selection.attackId || instance.outcome !== 'pending' || instance.damage) return fail('This attack outcome is no longer pending');
      instance.outcome = selection.outcome;
      summary = `第 ${selection.index + 1} 击${selection.outcome === 'miss' ? '未命中' : selection.outcome === 'critical' ? '暴击' : '命中'}`;
      summaryEn = `Attack ${selection.index + 1}: ${selection.outcome}`;
    } else if (selection.ability === 'spell-seek') {
      const attack = instance.attack;
      if (!attack || attack.id !== selection.attackId || instance.outcome !== 'miss' || instance.damage || session.profile.kind !== 'attack') return fail('Seeking Spell requires this spell’s unresolved missed attack');
      if (session.seeking) return fail('Seeking Spell was already used for this cast');
      if (cannotAct(character, combat) || !knowsSeekingSpell(character)) return fail('An eligible conscious sorcerer must know Seeking Spell');
      if (selection.dieIndex >= attack.dice.length) return fail('Choose one original d20 from the missed attack');
      runtime = spendMetamagicPoints(runtime,2);
      const originalDice = [...attack.dice], replacement = selection.roll ?? die(20);
      session.seeking = { index: selection.index, attackId: attack.id, replacementId: requestId, at: new Date().toISOString(), dieIndex: selection.dieIndex, originalDice, roll: replacement };
      const dice = originalDice.map((value, index) => index === selection.dieIndex ? replacement : value);
      const raw=spellAttackD20({...attack,dice}),total=raw+attack.bonus;
      instance.attack = { ...attack, id: requestId, at: session.seeking.at, dice, total, manual: selection.roll !== undefined };
      const critical = raw >= spellCriticalThreshold(session);
      instance.outcome = critical ? 'critical' : raw === 1 ? 'miss' : 'pending';
      append(combat, { d20Minimum:attack.d20Minimum, restoreBalanceId:attack.restoreBalanceId,id: requestId, foeSlayer:attack.foeSlayer, spellPreset: presetHistory(session.cast), adjustmentOf: attack.id, sourceActionId: `spell:${session.cast.spellId}`,
        name: `${session.cast.name} · ${instance.target} · 追踪`, nameEn: `${session.cast.nameEn} · ${instance.target} · Seeking`,
        at: session.seeking.at, kind: 'attack', formula: `${attack.d20Minimum?`max(${attack.d20Minimum}, `:''}${attack.mode==='normal'?'1d20':attack.mode==='advantage'?'2d20kh1':'2d20kl1'}${attack.d20Minimum?')':''}+${attack.bonus}`, total, manual: selection.roll !== undefined,
        mode: attack.mode, critical, rows: [{ name: '追踪后的法术攻击', nameEn: 'Spell attack after Seeking', damageType: '', dice, bonus: attack.bonus, total }] });
      replaceGlimmerAttack(combat, attack.id, combat.history[0]);
      if(instance.markAttack)rememberFoeSlayerRoll(character,combat,combat.history[0],instance.markAttack,`spell:${session.cast.id}:${selection.index}`,null,{castId:session.cast.id,index:selection.index,rollId:requestId});
      summary = `追踪后命中 ${total}，已消耗 2 术法点；采用新结果并重新确认命中`;
      summaryEn = `Seeking attack total ${total}, 2 sorcery points spent; use the new result and confirm the hit`;
    } else if (selection.ability === 'spell-roll-damage') {
      if(selection.foeSlayer&&session.profile.kind!=='attack')return fail('Foe Slayer requires an attack roll, not a saving throw or ongoing effect');
      if (selection.favoredFoe && session.profile.kind !== 'attack') return fail('Favored Foe requires an attack roll, not a saving throw or ongoing effect');
      if (session.profile.kind === 'manual') return fail('Use the manual damage record for this spell effect');
      if (session.profile.trigger && !selection.triggerConfirmed) return fail('Confirm this spell’s damage trigger');
      if (instance.damage) return fail('Damage for this spell roll was already recorded');
      if (session.profile.kind === 'attack' && !['hit', 'critical'].includes(instance.outcome)) return fail('Confirm this spell attack hit before rolling its damage');
      if (session.profile.damageChoices.length && !session.profile.damageChoices.includes(selection.damageType!)) return fail('Choose this spell’s damage type');
      const twinType = session.cast.twinTargets && session.profile.damageChoices.length ? session.instances.find(entry => entry.damage)?.damage?.parts[0].type : null;
      if (twinType && selection.damageType !== twinType) return fail('Both twin targets use the same chosen damage type');
      if (!session.profile.damageChoices.length && selection.damageType) return fail('This spell has a fixed damage type');
      const parts = session.profile.parts.map((part) => ({ ...part, type: selection.damageType ?? part.type }));
      const marks = session.profile.kind === 'attack' && instance.markAttack ? markAttackParts(instance.markAttack, false, parts[0].type, combat, instance.attack?.id) : [];
      if (selection.hex && !marks.some(part => part.id === 'mark:hex')) return fail('Hex requires this attack to hit its recorded marked target');
      for (const mark of marks) parts.push({ id: mark.id, count: mark.count, sides: mark.die, bonus: mark.bonus, type: mark.damageType === 'lightning' ? 'lightning' : 'necrotic' });
      const favoredFoe = planFavoredFoe(character, combat, selection.favoredFoe, instance.markAttack ?? { target: instance.target, creature: false, mark: null }, parts[0].type);
      const foeSlayer=planFoeSlayer(character,combat,selection.foeSlayer,instance.markAttack??{target:instance.target,creature:false,mark:null},'damage',favoredFoe.choice?.mode==='mark');
      if(foeSlayer){parts[0].bonus+=foeSlayer.bonus;foeSlayer.spell={castId:session.cast.id,index:selection.index};}
      if (favoredFoe.part) parts.push({ id: favoredFoe.part.id, count: 1, sides: favoredFoe.part.die, bonus: 0, type: parts[0].type });
      if (selection.rolls && selection.rolls.length !== parts.length) return fail('Enter raw dice for each damage part');
      const multiplier = session.profile.kind === 'attack' && instance.form?.siege && !instance.form.target.creature ? 2 : 1;
      const rolled = parts.map((part, p) => {
        const count = part.count * spellCriticalMultiplier(session, part.id, instance.outcome === 'critical'), maximized = count > 0 && ((!!session.cast.surgeDamageId && /^spell-base(?::\d+)?$/.test(part.id)) || (selection.destructiveWrath && ['thunder', 'lightning'].includes(part.type)));
        if (maximized && selection.rolls?.[p].length) return fail('Maximized groups use automatic maximum dice');
        const values = maximized ? Array<number>(count).fill(part.sides) : selection.rolls?.[p] ?? Array.from({ length: count }, () => die(part.sides));
        if (values.length !== count || values.some((value) => value > part.sides)) return fail(`Enter ${count} raw d${part.sides} results`);
        return { ...part, ...(maximized ? {maximized: true} : {}), dice: values.map((value) => ({ original: value, value, rerolled: false })), total: Math.max(0,values.reduce((sum, value) => sum + value, part.bonus)) * multiplier };
      });
      const glimmerPart = rolled.find(p => p.id === GLIMMER_PART);
      if (glimmerPart) settleGlimmerDamage(combat, instance.markAttack, instance.attack?.id, requestId, glimmerPart.total, instance.outcome === 'critical');
      instance.damage = { rolledTurn:hasBombardment(character)?combat.classState.turn:undefined, healingRevision:1,healingEmpowered:false, ...(selection.destructiveWrath ? {destructiveWrath: true} : {}), foeSlayer, id: requestId, revision: 1, at: new Date().toISOString(), ...(multiplier === 2 ? { multiplier: 2 as const } : {}), siegeSource: formHasTrait(combat.classState.druid.shape?.form, 'Siege Monster'), effect: '', parts: rolled, total: rolled.reduce((sum, part) => sum + part.total, 0), applied: false, locked: false, manual: !!selection.rolls, empowered: false };
      if (session.profile.kind === 'attack') {
        const foeResult = settleFavoredFoe(character, runtime, combat, favoredFoe, rolled.filter(part => part.id !== 'class:favored-foe').reduce((sum, part) => sum + part.total, 0), requestId);
        runtime = foeResult.runtime; instance.favoredFoe = foeResult.evidence;
      }
      if(foeSlayer&&!foeSlayer.enemy&&!foeSlayer.markId){if(!instance.favoredFoe?.marked)return fail('The new Favored Foe mark was not committed');foeSlayer.markId=instance.favoredFoe.id;}
      spendFoeSlayer(combat,foeSlayer);
      if (instance.form?.rampage && instance.form.shapeId === combat.classState.druid.shape?.id && instance.form.turn === combat.classState.turn && instance.damage.total > 0) rememberRampageHit(combat, requestId, instance.target, true, true);
      runtime=recordPresetDamage(session, selection, instance.damage, combat, requestId, die, character, runtime);
      if (selection.destructiveWrath) runtime = spendDestructiveWrath(character, runtime, combat, instance.damage.parts.map(p => ({damageType: p.type, count: p.count})));
      if(session.profile.kind==='attack'&&instance.markAttack)rememberFoeSlayerRoll(character,combat,damageHistory(session,instance.damage,selection.index,requestId),instance.markAttack,`spell:${session.cast.id}:${selection.index}`,instance.attack?.id??null,{castId:session.cast.id,index:selection.index,rollId:instance.damage.id,revision:instance.damage.revision});
      summary = `第 ${selection.index + 1} 组伤害 ${instance.damage.total}，先完成重掷，再处理目标减免`;
      summaryEn = `Damage roll ${selection.index + 1}: ${instance.damage.total}; finish rerolls before target reductions`;
    } else {
      const damage = instance.damage;
      if (!damage || damage.id !== selection.damageId || damage.revision !== selection.expectedDamageRevision || damage.applied) return fail('This damage result changed or was already applied');
      if (damage.stage?.result === 'temporary-hp') return fail('This roll has already created a temporary hit point result');
      if (selection.ability === 'spell-stage-chaos-type') {
        const stage = damage.stage;
        if (!stage?.chaos || stage.typeChosen || damage.locked) return fail('This Chaos Bolt damage type has already been chosen');
        const types = damage.parts[0].dice.slice(0, 2).map(die => chaosBoltTypes[die.value - 1]);
        if (!types.some(type => type === selection.damageType)) return fail('Choose a type from the two base d8 results');
        for (const part of damage.parts) if (/^spell-base(?::\d+)?$/.test(part.id)) part.type = selection.damageType;
        stage.typeChosen = true;
        damage.revision++;
        append(combat, { ...damageHistory(session, damage, selection.index, requestId), adjustmentOf: damage.id });
        summary = '已确认混乱箭本击伤害类型';
        summaryEn = 'Chaos Bolt damage type confirmed';
      } else if (damage.stage?.chaos && !damage.stage.typeChosen && selection.ability !== 'spell-empower') {
        return fail('Choose the Chaos Bolt damage type before applying or rerolling damage');
      } else if (selection.ability === 'spell-grave-damage') {
        const record = {...damageHistory(session, damage, selection.index, requestId), adjustmentOf: damage.id, spellDomain: {castId: session.cast.id, index: selection.index, damageId: damage.id}};
        applySpellGraveDamage(combat, session, selection.index, selection.choice, record); append(combat, record);
        summary = `${instance.target}：往墓之途及所选减免后 ${record.total} 点伤害，重掷窗口关闭，待在目标卡应用`;
        summaryEn = `${instance.target}: ${record.total} damage after Path to the Grave and selected reductions; rerolls closed, apply on target sheet`;
      } else if (selection.ability === 'spell-bombardment') {
        const r=applyBombardment(character,combat,damage,selection,requestId,die);summary=r.summary;summaryEn=r.summaryEn;
        append(combat,{...damageHistory(session,damage,selection.index,requestId),adjustmentOf:damage.id});
      } else if (selection.ability === 'spell-empower') {
        if (damage.locked) return fail('This damage result was already used for a target');
        if (damage.stage?.chaos && selection.index !== session.instances.length - 1) return fail('This Chaos Bolt has already started another jump');
        if (damage.empowered) return fail('Choose this damage roll’s Empowered dice together before seeing their replacements');
        if (cannotAct(character, combat) || !knowsEmpoweredSpell(character)) return fail('An eligible conscious sorcerer must know Empowered Spell');
        const limit = session.empowered?.limit ?? Math.max(1, combatAbilityModifier(character, 'cha'));
        if ((session.empowered?.used ?? 0) + selection.dice.length > limit) return fail('This cast has no remaining Empowered Spell dice');
        if (new Set(selection.dice.map((entry) => `${entry.part}:${entry.die}`)).size !== selection.dice.length) return fail('Choose each die only once');
        const picked = selection.dice.map((entry) => {
          const part = damage.parts[entry.part], value = part?.dice[entry.die];
          if (!value || value.rerolled || part.maximized || !/^spell-base(?::\d+)?$/.test(part.id)) return fail('Choose original damage dice belonging to this spell');
          return { part, value };
        });
        if (selection.rolls && (selection.rolls.length !== picked.length || selection.rolls.some((value, i) => value > picked[i].part.sides))) return fail('Enter one valid replacement result for each selected die');
        if (!session.empowered) runtime = spendMetamagicPoints(runtime,1);
        picked.forEach(({ part, value }, i) => { value.value = selection.rolls?.[i] ?? die(part.sides); value.rerolled = true; });
        if (damage.stage?.chaos && picked.some(({ value }) => damage.parts[0].dice.slice(0, 2).includes(value))) {
          const [first, second] = damage.parts[0].dice;
          damage.stage.typeChosen = first.value === second.value;
          for (const part of damage.parts) if (/^spell-base(?::\d+)?$/.test(part.id)) part.type = chaosBoltTypes[first.value - 1];
        }
        session.empowered = { limit, used: (session.empowered?.used ?? 0) + picked.length };
        damage.parts.forEach((part) => { part.total = spellDamagePartTotal(part, damage.multiplier); });
        damage.total = damage.parts.reduce((sum, part) => sum + part.total, 0); damage.revision++; damage.manual ||= !!selection.rolls; damage.empowered = true;
        append(combat, { ...damageHistory(session, damage, selection.index, requestId), adjustmentOf: damage.id });
        if(session.profile.kind==='attack'&&instance.markAttack)rememberFoeSlayerRoll(character,combat,combat.history[0],instance.markAttack,`spell:${session.cast.id}:${selection.index}`,instance.attack?.id??null,{castId:session.cast.id,index:selection.index,rollId:damage.id,revision:damage.revision});
        summary = `强效后伤害 ${damage.total}；本次施法剩余 ${limit - session.empowered.used} 颗重掷骰，已支付 1 术法点`;
        summaryEn = `Empowered damage ${damage.total}; ${limit - session.empowered.used} rerolls remain for this cast, 1 sorcery point paid`;
      } else {
        if (damage.stage?.prismatic || damage.stage?.symbolEvent || damage.stage?.save?.trigger === 'break-rift') return fail('Apply the damage in the matching target saving throw result');
        const breakTurn = saveSession?.targets.find(row => row.realityBreak?.damageId === damage.id)?.realityBreak;
        if (breakTurn) breakTurn.damageApplied = true;
        damage.applied = true; summary = '此伤害已在目标卡处理，不再重掷'; summaryEn = 'Damage applied on the target sheet; rerolls are now closed';
      }
    }
  }
  return { runtime, name: session.cast.name, nameEn: session.cast.nameEn, summary, summaryEn };
}
