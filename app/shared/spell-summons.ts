import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { advanceWildShapeLife, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import { advanceCombatTime } from './combat-time.js';
import { abilityCheckBonus, checkSkillInfo, hasMagicalGuidance, resolveAbilityCheck } from './ability-checks.js';
import { currentAbilityCheckResult } from './ability-check-state.js';
import { geniusIssue } from './artificer-genius.js';
import { combatAbilityModifier } from './combat-character.js';
import { availableMetamagicPoints } from './metamagic-points.js';
import { cannotAct } from './conditions.js';
import { setConcentration } from './concentration.js';
import type { SpellCastRecord } from './spell-cast-state.js';
import { glyphSummonFormation } from './spell-glyph-placement.js';
import { glyphCaster } from './spell-glyph-state.js';
import { spellCastingSaveDC } from './spell-save-rules.js';
import type { SpellTargetsChoice } from './spell-save-state.js';
import { commitDevilContest, devilSkills, isDemonSpell, isTrackedSummon, summonModifierSchema, summonPositionSchema, summonRollMode, type SpellSummon } from './spell-summon-state.js';
import { reconcileSpellTempHp } from './spell-temp-hp.js';

const reference = {castId: z.string().uuid()};
const devilOrderSchema = z.discriminatedUnion('method', [
  z.object({method: z.literal('willing')}),
  z.object({method: z.literal('talisman')}),
  z.object({method: z.literal('contest'), skill: z.enum(devilSkills), insightBonus: summonModifierSchema,
    insightMode: summonRollMode.default('normal'), casterMode: summonRollMode.default('normal'),
    trueNameSpoken: z.boolean().default(false), extraBonus: summonModifierSchema.default(0), extraReason: z.string().trim().max(150).default('')}),
]);
export const spellSummonSelections = [
  z.object({ability: z.literal('spell-summon-place'), ...reference, position: summonPositionSchema}),
  z.object({ability: z.literal('spell-summon-initiative'), ...reference, bonus: summonModifierSchema}),
  z.object({ability: z.literal('spell-summon-command'), ...reference, text: z.string().trim().min(1).max(200)}),
  z.object({ability: z.literal('spell-summon-save'), ...reference, number: z.number().int().min(1), turnEnded: z.literal(true),
    bonus: summonModifierSchema, mode: summonRollMode.default('normal'), trueNameSpoken: z.boolean().default(false)}),
  z.object({ability: z.literal('spell-summon-loss'), ...reference, count: z.number().int().min(1).max(24), zeroHp: z.literal(true)}),
  z.object({ability: z.literal('spell-summon-dismiss'), ...reference, confirmConcentrationEnd: z.literal(true)}),
  z.object({ability: z.literal('spell-summon-linger'), ...reference}),
  z.object({ability: z.literal('spell-summon-time'), ...reference, seconds: z.number().int().min(1).max(86400), elapsedConfirmed: z.literal(true)}),
  z.object({ability: z.literal('spell-summon-close'), ...reference}),
  z.object({ability: z.literal('spell-devil-order'), ...reference, text: z.string().trim().min(1).max(200), order: devilOrderSchema}),
  z.object({ability: z.literal('spell-devil-settle'), ...reference, checkId: z.string().uuid(), resultId: z.string().uuid()}),
  z.object({ability: z.literal('spell-devil-next-turn'), ...reference, beganOwnTurn: z.literal(true)}),
  z.object({ability: z.literal('spell-devil-task-end'), ...reference, status: z.enum(['completed', 'stopped']), confirmed: z.literal(true)}),
] as const;
const selectionSchema = z.discriminatedUnion('ability', spellSummonSelections);
type SummonSelection = z.input<typeof selectionSchema>;
export const isSpellSummonSelection = (selection: {ability: string}): selection is SummonSelection =>
  spellSummonSelections.some(schema => schema.shape.ability.value === selection.ability);
export const spellSummonFollowups = spellSummonSelections.map(schema => schema.shape.ability.value);

function fail(message: string): never {
  throw new CharacterRuntimeError(message);
}

function recordRoll(combat: CombatState, cast: SpellCastRecord, id: string, labels: readonly [string, string], data: {
  target?: string; dice: number[]; sides: number; bonus?: number; total: number; mode?: SpellSummon['saves'][number]['mode']; save?: boolean;
}) {
  const { dice, sides, bonus = 0, total, mode = 'normal' } = data;
  const roll: RollRecord = {
    id, name: `${cast.name} · ${labels[0]}`, nameEn: `${cast.nameEn} · ${labels[1]}`, at: new Date().toISOString(),
    sourceActionId: `spell:${cast.spellId}`, spellLevel: cast.castLevel, target: data.target,
    kind: 'attack', purpose: data.save ? 'save' : 'check', critical: false, manual: false, mode,
    formula: `${dice.length}d${sides}${mode === 'advantage' ? 'kh1' : mode === 'disadvantage' ? 'kl1' : ''}${bonus ? (bonus > 0 ? '+' : '') + bonus : ''}`,
    total, rows: [{name: labels[0], nameEn: labels[1], damageType: '', dice, bonus, total}],
  };
  combat.history = [roll, ...combat.history].slice(0, 20);
}

export function startSpellSummon(character: CharacterRecord, combat: CombatState, cast: SpellCastRecord, die: (sides: number) => number, targets?: SpellTargetsChoice) {
  const kind = cast.spellId;
  if (!isTrackedSummon(kind)) return false;
  if (combat.classState.spellSummons.length >= 40) fail('Close ended summon records before creating another');
  const placement = cast.glyphRelease?.placement;
  const formation = placement?.formation ?? glyphSummonFormation(kind, cast.castLevel, die)!;
  const dc = glyphCaster(cast)?.dc ?? spellCastingSaveDC(character, cast.castingClass)?.dc ?? null;
  if (kind === 'summon-greater-demon' && dc === null) fail('Choose a valid casting source for the demon’s saving throw');
  const position = placement?.summoned ? {name: placement.summoned, location: placement.location, legalSpaces: true as const,
    ward: placement.ward, devil: placement.devil} : undefined;
  if (position) validateSummonPosition(kind, formation.challenge, position);
  combat.classState.spellSummons.unshift({
    cast, kind, formation, dc, phase: position ? 'present' : 'placing', position,
    uncontrolled: kind === 'summon-lesser-demons', completedTurns: 0, saves: [],
    metamagicTarget: targets?.targets.find(row => row.metamagic)?.name.trim(),
    remainingCreatures: formation.count, remainingSeconds: cast.metamagic === 'extended' ? 7200 : 3600, elapsedSinceConcentration: 0,
    devil: kind === 'infernal-calling' ? {immune: false, manualTurn: 1} : undefined,
  });
  if (!placement && formation.die !== undefined) recordRoll(combat, cast, cast.id, ['召唤数量', 'Number summoned'],
    {dice: [formation.die], sides: 6, total: formation.die});
  return true;
}

function validateSummonPosition(kind: SpellSummon['kind'], maxChallenge: number, position: NonNullable<SpellSummon['position']>) {
  if (position.ward && !isDemonSpell(kind)) fail('This summon cannot create a blood circle');
  if (kind === 'infernal-calling') {
    if (!position.devil) fail('Confirm the devil’s CR and the ruby material');
    if (position.devil.challenge > maxChallenge + Number(!!position.devil.talisman))
      fail('The devil’s challenge rating exceeds the limit for this spell slot and talisman');
  } else if (position.devil) fail('Only Infernal Calling has a devil and talisman placement option');
}

export function canCommandDemon(character: CharacterRecord, combat: CombatState, summon: SpellSummon) {
  const canIssueOrder = combat.turnMode === 'manual' ? !summon.command
    : combat.classState.ownTurn && summon.lastCasterCommandTurn !== combat.classState.turn;
  return summon.kind === 'summon-greater-demon' && summon.phase === 'present' && !summon.uncontrolled &&
    !summon.cast.glyphRelease && canIssueOrder && !cannotAct(character, combat) &&
    !combat.classState.concentrationChecks.some(check => check.castId === summon.cast.id && ['unrolled', 'decision'].includes(check.status));
}

export function canRollDemonSave(summon: SpellSummon) {
  return summon.kind === 'summon-greater-demon' && summon.phase === 'present' &&
    !summon.uncontrolled && !!summon.initiative && summon.dc !== null;
}

function canOrderDevil(character: CharacterRecord, combat: CombatState, summon: SpellSummon) {
  const devil = summon.devil;
  if (!devil || summon.phase !== 'present' || !summon.initiative || devil.pending || cannotAct(character, combat)) return false;
  if (combat.classState.concentrationChecks.some(check => check.castId === summon.cast.id && ['unrolled', 'decision'].includes(check.status)))
    return false;
  return combat.turnMode === 'manual' ? devil.lastManualCommand !== devil.manualTurn
    : combat.classState.ownTurn && summon.lastCasterCommandTurn !== combat.classState.turn;
}

function canAdvanceDevilTurn(combat: CombatState, summon: SpellSummon) {
  const devil = summon.devil;
  return combat.turnMode === 'manual' && summon.phase === 'present' && !!devil && !devil.pending &&
    devil.lastManualCommand === devil.manualTurn;
}

function resolveDevilOrder(character: CharacterRecord, runtime: CharacterRuntimeState, combat: CombatState, summon: SpellSummon,
  selection: Extract<z.output<typeof selectionSchema>, {ability: 'spell-devil-order'}>, requestId: string, die: (sides: number) => number) {
  const {devil, position, cast} = summon;
  if (!devil || runtime.currentHp <= 0 || !canOrderDevil(character, combat, summon)) fail('This devil cannot receive another command now');
  const {order, text} = selection;
  const talisman = !!position?.devil?.talisman;
  if (talisman !== (order.method === 'talisman')) fail('Use the command method for this devil’s talisman');
  if (order.method === 'contest' && devil.immune) fail('The devil is immune to verbal commands. Only voluntary service is available');
  summon.lastCasterCommandTurn = combat.classState.turn;
  devil.lastManualCommand = devil.manualTurn;
  if (order.method !== 'contest') {
    devil.last = {text, outcome: order.method};
    devil.task = {text, status: 'active'};
    return [`魔鬼接受命令 · ${text}`, `Devil accepted the command · ${text}`];
  }
  const insightDice = Array.from({length: order.insightMode === 'normal' ? 1 : 2}, () => die(20));
  const insightTotal = (order.insightMode === 'disadvantage' ? Math.min(...insightDice) : Math.max(...insightDice)) + order.insightBonus;
  recordRoll(combat, cast, crypto.randomUUID(), ['魔鬼感知（洞悉）', 'Devil Wisdom (Insight)'],
    {target: position?.name, dice: insightDice, sides: 20, total: insightTotal, bonus: order.insightBonus, mode: order.insightMode});
  // Use the ordinary check engine so conditions, skill proficiency, die floors and rerolls also apply here.
  resolveAbilityCheck(character, runtime, combat, {ability: 'roll-ability-check', attribute: 'cha', skill: order.skill,
    context: `地狱呼唤 · ${position?.name ?? cast.name}`, mode: order.casterMode, extraBonus: order.extraBonus, extraReason: order.extraReason,
    fearSourceVisible: false, sightOnly: false, sightBased: false, hearingOnly: false}, requestId, die,
  {opponentTotal: insightTotal, advantage: order.trueNameSpoken});
  const check = combat.classState.abilityChecks.at(-1)!;
  devil.pending = {checkId: check.id, skill: order.skill, text, trueNameSpoken: order.trueNameSpoken,
    caster: {mode: check.mode, dice: check.original.dice, total: check.original.total, bonus: check.bonus},
    insight: {mode: order.insightMode, dice: insightDice, bonus: order.insightBonus, total: insightTotal}};
  return [`已掷对抗检定 · ${check.original.total} 对 ${insightTotal}`, `Contest rolled · ${check.original.total} vs ${insightTotal}`];
}

function settleControlSave(combat: CombatState, summon: SpellSummon, selection: Extract<z.output<typeof selectionSchema>, {ability: 'spell-summon-save'}>, id: string, die: (sides: number) => number) {
  if (!canRollDemonSave(summon) || selection.number !== summon.completedTurns + 1) fail('This demon turn does not have a pending control save');
  const {cast, dc, position} = summon;
  const aimedMetamagic = summon.metamagicTarget === position?.name;
  const careful = aimedMetamagic && cast.metamagic === 'careful' && cast.turn === combat.classState.turn && selection.number === 1;
  const forceDisadvantage = selection.trueNameSpoken || !!cast.surgeSaveId ||
    (aimedMetamagic && cast.metamagic === 'heightened' && selection.number === 1);
  const advantage = selection.mode === 'advantage', disadvantage = selection.mode === 'disadvantage' || forceDisadvantage;
  const mode = advantage === disadvantage ? 'normal' : advantage ? 'advantage' : 'disadvantage';
  const dice = careful ? [] : Array.from({length: mode === 'normal' ? 1 : 2}, () => die(20));
  const total = careful ? dc! : (mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)) + selection.bonus;
  const passed = total >= dc!;
  const save: SpellSummon['saves'][number] = {id, number: selection.number, dc: dc!, trueNameSpoken: selection.trueNameSpoken, passed,
    dice, bonus: careful ? 0 : selection.bonus, total, mode: careful ? 'normal' as const : mode, careful: careful || undefined};
  summon.saves = [...summon.saves, save].slice(-20);
  summon.completedTurns = selection.number;
  summon.uncontrolled = passed;
  summon.command = undefined;
  if (!careful) recordRoll(combat, cast, id, ['恶魔魅力豁免', 'Demon Charisma save'],
    {target: position?.name, dice, sides: 20, bonus: selection.bonus, total, mode, save: true});
  return passed ? ['魅力豁免成功，失去控制', 'Charisma save passed. The demon is uncontrolled.'] :
    ['魅力豁免失败，仍受控制', 'Charisma save failed. The demon remains controlled.'];
}

export function resolveSpellSummon(character: CharacterRecord, runtime: CharacterRuntimeState, combat: CombatState,
  input: SummonSelection, requestId: string, die: (sides: number) => number) {
  const selection = selectionSchema.parse(input);
  const summon = combat.classState.spellSummons.find(row => row.cast.id === selection.castId);
  if (!summon) return fail('Choose a recorded summon');
  const {cast, position} = summon;
  let summary: string, summaryEn: string;
  switch (selection.ability) {
    case 'spell-summon-place':
      if (summon.phase !== 'placing') fail('This summon is not awaiting placement');
      if (summon.metamagicTarget && selection.position.name !== summon.metamagicTarget)
        fail('Use the summoned creature identified for this casting’s Metamagic');
      validateSummonPosition(summon.kind, summon.formation.challenge, selection.position);
      summon.position = selection.position;
      summon.phase = 'present';
      summary = `${selection.position.name} · ${selection.position.location}`;
      summaryEn = summary;
      break;
    case 'spell-summon-initiative': {
      if (summon.phase !== 'present' || summon.initiative) fail('This summon already has initiative or is not present');
      const rolled = die(20), total = rolled + selection.bonus;
      summon.initiative = {id: requestId, die: rolled, bonus: selection.bonus, total};
      recordRoll(combat, cast, requestId, ['召唤先攻', 'Summoned initiative'],
        {target: position?.name, dice: [rolled], sides: 20, bonus: selection.bonus, total});
      summary = `召唤先攻 ${total}`;
      summaryEn = `Summoned initiative ${total}`;
      break;
    }
    case 'spell-summon-command':
      if (runtime.currentHp <= 0 || !canCommandDemon(character, combat, summon)) fail('This demon cannot receive another command from the caster now');
      summon.lastCasterCommandTurn = combat.classState.turn;
      summon.command = {text: selection.text, demonTurn: summon.completedTurns + 1};
      summary = `命令 · ${selection.text}`;
      summaryEn = `Command · ${selection.text}`;
      break;
    case 'spell-summon-save':
      [summary, summaryEn] = settleControlSave(combat, summon, selection, requestId, die);
      break;
    case 'spell-summon-loss':
      if (!['present', 'pending-linger', 'lingering'].includes(summon.phase) || selection.count > summon.remainingCreatures)
        fail('Choose the actual number of summoned creatures reduced to 0 hit points');
      summon.remainingCreatures -= selection.count;
      if (!summon.remainingCreatures) {
        if (summon.devil) commitDevilContest(combat, summon.devil);
        summon.phase = 'ended';
        summon.endedReason = 'zero-hp';
        summon.remainingSeconds = 0;
        summon.command = undefined;
        if (summon.devil?.task?.status === 'active') summon.devil.task.status = 'stopped';
        if (combat.concentrationCastId === cast.id) setConcentration(combat, '');
        const glyph = combat.classState.spellGlyphs.find(row => row.cast.id === cast.glyphRelease?.glyphId);
        if (glyph?.state.phase === 'triggered') glyph.state.remainingSeconds = 0;
      }
      summary = `剩余 ${summon.remainingCreatures} 个召唤生物`;
      summaryEn = `${summon.remainingCreatures} summoned creatures remain`;
      break;
    case 'spell-summon-dismiss':
      if (combat.concentrationCastId !== cast.id || !cast.effective.concentration) fail('This summon is not your current concentration');
      setConcentration(combat, '');
      summary = '已结束本次召唤的专注';
      summaryEn = 'Concentration on this summon ended';
      break;
    case 'spell-summon-linger': {
      if (summon.phase !== 'pending-linger') fail('This uncontrolled summon has no pending duration roll');
      const dice = summon.devil ? [die(6), die(6), die(6)] : [die(6)];
      const duration = dice.reduce((sum, value) => sum + value, 0);
      if (summon.devil) summon.devil.lingeringDice = dice;
      summon.lingerRoll = duration;
      summon.remainingSeconds = Math.max(0, duration * (summon.devil ? 60 : 6) - summon.elapsedSinceConcentration);
      summon.phase = summon.remainingSeconds ? 'lingering' : 'ended';
      recordRoll(combat, cast, requestId, summon.devil ? ['魔鬼逗留分钟数', 'Devil duration in minutes'] : ['失控逗留轮数', 'Uncontrolled rounds remaining'],
        {target: position?.name, dice, sides: 6, total: duration});
      summary = `掷出 ${duration} ${summon.devil ? '分钟' : '轮'}，尚余 ${summon.remainingSeconds} 秒`;
      summaryEn = `Rolled ${duration} ${summon.devil ? 'minutes' : 'rounds'}. ${summon.remainingSeconds} seconds remain.`;
      break;
    }
    case 'spell-summon-time':
      if (!summon.remainingSeconds || !['present', 'placing', 'lingering'].includes(summon.phase))
        fail('This summon has no running duration');
      advanceCombatTime(combat, selection.seconds);
      runtime = reconcileSpellTempHp(combat, advanceWildShapeLife(runtime, selection.seconds));
      summary = `已推进 ${selection.seconds} 秒游戏时间`;
      summaryEn = `Advanced ${selection.seconds} seconds of game time`;
      break;
    case 'spell-summon-close':
      if (summon.phase !== 'ended') fail('Keep the summon record while any creature or duration roll remains');
      combat.classState.spellSummons = combat.classState.spellSummons.filter(row => row !== summon);
      summary = '召唤记录已关闭';
      summaryEn = 'Summon record closed';
      break;
    case 'spell-devil-order':
      [summary, summaryEn] = resolveDevilOrder(character, runtime, combat, summon, selection, requestId, die);
      break;
    case 'spell-devil-settle': {
      const devil = summon.devil;
      const check = combat.classState.abilityChecks.find(row => row.id === selection.checkId);
      if (!devil || summon.phase !== 'present' || devil.pending?.checkId !== selection.checkId ||
        !check || currentAbilityCheckResult(check).id !== selection.resultId) fail('Settle the current opposed check');
      const outcome = commitDevilContest(combat, devil);
      summary = outcome === 'won' ? '对抗成功，魔鬼开始执行命令' : outcome === 'lost' ? '对抗失败，魔鬼已免疫口头命令' : '对抗平局，维持原状';
      summaryEn = outcome === 'won' ? 'Contest won. The devil carries out the command.' :
        outcome === 'lost' ? 'Contest lost. The devil is now immune to your verbal commands.' : 'Contest tied. The situation is unchanged.';
      break;
    }
    case 'spell-devil-next-turn':
      if (!summon.devil || !canAdvanceDevilTurn(combat, summon)) fail('There is no previous command to advance past');
      summon.devil.manualTurn++;
      summary = '已进入施法者的新回合';
      summaryEn = 'A new caster turn began';
      break;
    case 'spell-devil-task-end':
      if (!summon.devil?.task || summon.devil.task.status !== 'active' || summon.phase !== 'present')
        fail('Choose a command that the devil is still carrying out');
      summon.devil.task.status = selection.status;
      summary = selection.status === 'completed' ? '魔鬼完成命令并回报' : '魔鬼停止执行命令';
      summaryEn = selection.status === 'completed' ? 'The devil completed the command and reported back.' : 'The devil stopped carrying out the command.';
  }
  return {runtime, name: cast.name, nameEn: cast.nameEn, summary, summaryEn};
}

export function desktopSpellSummon(character: CharacterRecord, combat: CombatState, castId: string) {
  const summon = combat.classState.spellSummons.find(row => row.cast.id === castId);
  const check = summon?.devil?.pending && combat.classState.abilityChecks.find(row => row.id === summon.devil!.pending!.checkId);
  const devilOptions = summon?.devil && {
    canOrder: canOrderDevil(character, combat, summon),
    canNextTurn: canAdvanceDevilTurn(combat, summon),
    bonuses: devilSkills.map(skill => ({id: skill, name: checkSkillInfo[skill][1], nameEn: checkSkillInfo[skill][2],
      ...abilityCheckBonus(character, 'cha', skill)})),
    check: check && {...check, result: currentAbilityCheckResult(check),
      canGuide: hasMagicalGuidance(character) && availableMetamagicPoints(character) > 0 && check.opportunity && check.outcome === 'failed' && !check.guidance,
      geniusBonus: check.geniusOpen && !check.genius && !geniusIssue(character, combat) ? combatAbilityModifier(character, 'int') : undefined},
  };
  return summon && {...summon, canCommand: canCommandDemon(character, combat, summon), canSave: canRollDemonSave(summon),
    devilOptions,
    canDismiss: combat.concentrationCastId === castId && summon.cast.effective.concentration};
}
