import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import type { CharacterRuntimeState } from './character-runtime.js';
import { advanceWildShapeLife, CharacterRuntimeError } from './character-runtime.js';
import type { CombatState, RollRecord } from './combat.js';
import { advanceCombatTime } from './combat-time.js';
import type { SpellCastRecord } from './spell-cast-state.js';
import type { SpellData } from '../src/engine/types.js';
import { openSpellSaves, resolveSpellSaves } from './spell-saves.js';
import type { SpellSaveSession, SpellTargetsChoice } from './spell-save-state.js';
import { reconcileSpellTempHp } from './spell-temp-hp.js';
import { endSpellWard, isTrackedWard, wardPlacementSchema, type SpellWard } from './spell-ward-state.js';

const name = z.string().trim().min(1).max(100);
const turn = z.number().int().positive();
const mode = z.enum(['normal', 'advantage', 'disadvantage']);
const roll = {mode: mode.default('normal'), bonus: z.number().int().min(-100).max(100).default(0)};
const triggerEvent = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('snare-step'), target: name, size: z.enum(['small', 'medium', 'large']), steppedOnGround: z.literal(true)}),
  z.object({kind: z.literal('snare-escape'), turn, targetTurnEnded: z.literal(true)}),
  z.object({kind: z.literal('cordon-entry'), target: name, turn, firstEntry: z.literal(true)}),
  z.object({kind: z.literal('cordon-turn-end'), target: name, turn, endedWithinRange: z.literal(true)}),
  z.object({kind: z.literal('guardian-entry'), target: name, turn, hostileFirstMovement: z.literal(true)}),
]);
const reference = {castId: z.string().uuid()};
export const spellWardSelections = [
  z.object({ability: z.literal('spell-ward-place'), ...reference, placement: wardPlacementSchema}),
  z.object({ability: z.literal('spell-ward-trigger'), ...reference, event: triggerEvent, ...roll}),
  z.object({ability: z.literal('spell-ward-apply'), ...reference, saveId: z.string().uuid(), resistant: z.boolean().default(false),
    vulnerable: z.boolean().default(false), immune: z.boolean().default(false), otherReduction: z.number().int().min(0).max(100).default(0),
    appliedOnTarget: z.literal(true).optional()}),
  z.object({ability: z.literal('spell-ward-check'), ...reference, actor: name, ...roll,
    check: z.discriminatedUnion('kind', [
      z.object({kind: z.literal('investigation'), inspectedCircle: z.literal(true)}),
      z.object({kind: z.literal('arcana'), canReach: z.literal(true), spentAction: z.literal(true)}),
    ])}),
  z.object({ability: z.literal('spell-ward-end'), ...reference, dispelled: z.literal(true)}),
  z.object({ability: z.literal('spell-ward-time'), ...reference, seconds: z.number().int().min(1).max(86400), elapsedConfirmed: z.literal(true)}),
  z.object({ability: z.literal('spell-ward-close'), ...reference}),
] as const;
const schema = z.discriminatedUnion('ability', spellWardSelections);
type WardSelection = z.input<typeof schema>;
export const spellWardFollowups = spellWardSelections.map(item => item.shape.ability.value);
export const isSpellWardSelection = (selection: {ability: string}): selection is WardSelection =>
  spellWardFollowups.some(ability => ability === selection.ability);
const normalize = (value: string) => value.toLowerCase();
function fail(message: string): never { throw new CharacterRuntimeError(message); }

type LiveWard = SpellSaveSession & {ward: SpellWard};

export function startSpellWard(character: CharacterRecord, combat: CombatState, spell: SpellData, cast: SpellCastRecord, targets?: SpellTargetsChoice) {
  const kind = cast.spellId;
  if (!isTrackedWard(kind)) return false;
  const fixedLocation = cast.glyphRelease?.placement?.location;
  const armed = !!fixedLocation && kind !== 'cordon-of-arrows';
  const ward: SpellWard = {
    kind, phase: armed ? 'active' : 'placing', fixedLocation,
    placement: armed ? {location: fixedLocation!, confirmed: true, exempt: []} : undefined,
    remainingSeconds: cast.metamagic === 'extended' ? 57600 : 28800,
    remainingAmmo: kind === 'cordon-of-arrows' ? 4 + 2 * (cast.castLevel - 2) : undefined,
    damageDealt: kind === 'guardian-of-faith' ? 0 : undefined, visits: [],
  };
  const empty = {targets: [], eligibleTargets: true, carefulSavesNow: false, targetNotCharmer: false};
  const planned = cast.metamagic === 'careful' || cast.metamagic === 'heightened' ? targets : undefined;
  openSpellSaves(character, combat, spell, cast, planned ?? empty, true, ward);
  cast.rollsOpened = true;
  return true;
}

function placeWard(ward: SpellWard, choice: z.output<typeof wardPlacementSchema>) {
  if (ward.phase !== 'placing') fail('This ward is not awaiting placement');
  if (ward.fixedLocation && choice.location !== ward.fixedLocation) fail('Use the already confirmed glyph placement');
  const cordon = ward.kind === 'cordon-of-arrows';
  if (cordon && !choice.ammunition) fail('Confirm the type of nonmagical ammunition used');
  if (!cordon && (choice.ammunition || choice.exempt.length)) fail('Only Cordon of Arrows has ammunition or exempt creatures');
  if (new Set(choice.exempt.map(normalize)).size !== choice.exempt.length) fail('List each exempt creature once');
  ward.placement = choice;
  ward.phase = 'active';
}

function recordWardRoll(combat: CombatState, cast: SpellCastRecord, roll: {
  name: string; nameEn: string; id: string; target: string; dice: number[]; total: number; formula: string; bonus: number;
  mode: z.output<typeof mode>; check?: boolean; type?: string;
}) {
  const entry: RollRecord = {
    id: roll.id, target: roll.target, at: new Date().toISOString(), kind: 'damage', purpose: roll.check ? 'check' : undefined,
    name: `${cast.name} · ${roll.name}`, nameEn: `${cast.nameEn} · ${roll.nameEn}`, sourceActionId: `spell:${cast.spellId}`, spellLevel: cast.castLevel,
    formula: roll.formula, mode: roll.mode, total: roll.total, critical: false, manual: false,
    rows: [{name: roll.name, nameEn: roll.nameEn, damageType: roll.type ?? '', dice: roll.dice, bonus: roll.bonus, total: roll.total}],
  };
  combat.history = [entry, ...combat.history].slice(0, 20);
}

function rememberVisit(ward: SpellWard, target: string, turn: number, end: boolean) {
  const saved = ward.visits.find(entry => normalize(entry.target) === normalize(target));
  if (saved && (turn < saved.turn || turn === saved.turn && (end ? saved.ended : saved.entered || saved.ended)))
    fail('This trigger has already been recorded or belongs to an earlier turn');
  const entry = saved?.turn === turn ? saved : {target, turn, entered: false, ended: false};
  if (end) entry.ended = true;
  else entry.entered = true;
  if (entry !== saved) ward.visits = [...ward.visits.filter(candidate => candidate !== saved), entry];
}

function settleWardTrigger(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, session: LiveWard,
  input: Extract<z.output<typeof schema>, {ability: 'spell-ward-trigger'}>, requestId: string, die: (sides: number) => number) {
  const {ward, cast} = session, event = input.event;
  if (ward.phase !== 'active' || ward.pending) fail('Arm the ward and settle any pending damage before another trigger');
  const eventWard = event.kind.startsWith('snare-') ? 'snare' : event.kind.startsWith('cordon-') ? 'cordon-of-arrows' : 'guardian-of-faith';
  if (ward.kind !== eventWard) fail('Choose a trigger belonging to this ward');
  const targetName = event.kind === 'snare-escape' ? ward.caught : event.target;
  if (!targetName) fail('Only a creature held by this snare can attempt this save');
  if (event.kind === 'snare-step' && ward.caught)
    fail('This snare has already trapped a creature');
  if (event.kind === 'snare-escape') {
    if (event.turn <= (ward.lastEscapeTurn ?? 0)) fail('This escape save was already recorded for that turn');
    ward.lastEscapeTurn = event.turn;
  }
  if (ward.kind === 'cordon-of-arrows') {
    if (normalize(targetName) === normalize(character.name) || ward.placement?.exempt.some(entry => normalize(entry) === normalize(targetName)))
      fail('Cordon of Arrows ignores its caster and exempt creatures');
    if (!ward.remainingAmmo) fail('No ammunition remains');
  }
  if ('target' in event && 'turn' in event) rememberVisit(ward, targetName, event.turn, event.kind === 'cordon-turn-end');
  let index = session.targets.findIndex(row => normalize(row.name) === normalize(targetName));
  if (index < 0) {
    if (session.targets.length >= 40) fail('This ward has reached its recorded target limit');
    index = session.targets.push({name: targetName, metamagic: null, savesMade: 0, saves: []}) - 1;
  }
  const base = {castId: cast.id, index};
  resolveSpellSaves(character, current, combat, {ability:'spell-target-save', ...base, number:(session.targets[index].saves.at(-1)?.number ?? 0) + 1,
    saveAbility:'dex', result:'roll', advantage:input.mode === 'advantage', disadvantage:input.mode === 'disadvantage', bonus:input.bonus}, requestId, die, true);
  const save = session.targets[index].saves.at(-1)!;
  const passed = save.result === 'passed';
  ward.latest = {event:event.kind, target:targetName, result:passed ? 'passed' : 'failed', total:save.total, dice:save.dice};
  if (ward.kind === 'cordon-of-arrows') ward.remainingAmmo!--;
  if (ward.kind === 'snare' || ward.kind === 'cordon-of-arrows' && passed) {
    resolveSpellSaves(character, current, combat, {ability:'spell-save-applied', ...base, saveId:save.id}, requestId, die, true);
    if (ward.kind === 'snare') {
      if (passed) endSpellWard(combat, cast.id, ward, event.kind === 'snare-step' ? 'evaded' : 'released');
      else ward.caught = targetName;
    } else if (!ward.remainingAmmo) endSpellWard(combat, cast.id, ward, 'ammunition');
  } else {
    const guardian = ward.kind === 'guardian-of-faith';
    const amount = guardian ? 20 : die(6), type = guardian ? 'radiant' : 'piercing';
    ward.pending = {target:targetName, index, saveId:save.id, type, rolled:amount, dealt:passed ? 10 : amount};
    if (!guardian) recordWardRoll(combat, cast, {id:crypto.randomUUID(), name:'警戒箭阵伤害', nameEn:'Cordon of Arrows damage', target:targetName,
      dice:[amount], bonus:0, total:amount, formula:'1d6', mode:'normal', type});
    if (ward.kind === 'cordon-of-arrows' && !ward.remainingAmmo) endSpellWard(combat, cast.id, ward, 'ammunition');
  }
  return [`${targetName} · 敏捷豁免${passed ? '成功' : '失败'}`, `${targetName} · Dexterity save ${passed ? 'passed' : 'failed'}`];
}

export function resolveSpellWard(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, input: WardSelection,
  requestId: string, die: (sides: number) => number) {
  const selection = schema.parse(input);
  const session = combat.classState.spellSaves.find(row => row.cast.id === selection.castId);
  if (!session?.ward) fail('Choose an active or ended ward record');
  const {ward, cast} = session;
  let runtime = current, summary: string, summaryEn: string;
  switch (selection.ability) {
    case 'spell-ward-place':
      placeWard(ward, selection.placement);
      summary = `已布置 · ${selection.placement.location}`;
      summaryEn = `Placed · ${selection.placement.location}`;
      break;
    case 'spell-ward-trigger':
      [summary, summaryEn] = settleWardTrigger(character, current, combat, {...session, ward}, selection, requestId, die);
      break;
    case 'spell-ward-apply': {
      const pending = ward.pending;
      if (!pending || pending.saveId !== selection.saveId) fail('Choose the ward’s current pending damage');
      const reference = {castId:cast.id,index:pending.index,saveId:pending.saveId};
      const {type, rolled, dealt} = pending, {resistant, vulnerable, immune, otherReduction} = selection;
      const group = {type, amount:rolled, resistant, vulnerable, immune};
      const reduced = immune ? 0 : Math.floor(dealt / (resistant ? 2 : 1)) * (vulnerable ? 2 : 1);
      const final = Math.max(0, reduced - otherReduction);
      resolveSpellSaves(character, current, combat, {ability:'spell-save-damage', ...reference, damageUsesThisSave:true,
        mode:otherReduction ? 'final' : 'base', groups:otherReduction ? [{type, amount:final}] : [group]}, requestId, die, true);
      resolveSpellSaves(character, current, combat, {ability:'spell-save-applied', ...reference}, requestId, die, true);
      if (ward.latest) ward.latest.damage = final;
      ward.pending = undefined;
      if (ward.kind === 'guardian-of-faith') {
        ward.damageDealt = (ward.damageDealt ?? 0) + final;
        if (ward.damageDealt >= 60 && ward.phase === 'active') endSpellWard(combat, cast.id, ward, 'damage-limit');
      }
      summary = `${pending.target} · 实际伤害 ${final}`;
      summaryEn = `${pending.target} · ${final} damage dealt`;
      break;
    }
    case 'spell-ward-check': {
      if (ward.kind !== 'snare' || ward.phase !== 'active') fail('Choose an active Snare for this check');
      const arcana = selection.check.kind === 'arcana';
      if (arcana && !ward.caught) fail('Choose a creature still caught in this snare');
      const dice = Array.from({length:selection.mode === 'normal' ? 1 : 2}, () => die(20));
      const total = (selection.mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice)) + selection.bonus;
      const passed = total >= session.profile.dc;
      const [name, nameEn] = arcana ? ['智力（奥秘）', 'Intelligence (Arcana)'] : ['智力（调查）', 'Intelligence (Investigation)'];
      recordWardRoll(combat, cast, {id:requestId, name, nameEn, target:selection.actor, dice, mode:selection.mode, check:true,
        bonus:selection.bonus, total, formula:`${dice.length}d20${selection.bonus >= 0 ? '+' : ''}${selection.bonus}`});
      ward.latest = {event:selection.check.kind,target:selection.actor,dice,total,result:passed ? 'passed' : 'failed'};
      if (arcana && passed) endSpellWard(combat, cast.id, ward, 'released');
      summary = `${selection.actor} · ${name} ${total} / DC ${session.profile.dc}`;
      summaryEn = `${selection.actor} · ${nameEn} ${total} / DC ${session.profile.dc}`;
      break;
    }
    case 'spell-ward-end':
      if (ward.phase === 'ended') fail('This ward has already ended');
      endSpellWard(combat, cast.id, ward, 'dispelled');
      summary = '法术效果已被解除';
      summaryEn = 'The ward was dispelled';
      break;
    case 'spell-ward-time':
      if (!ward.remainingSeconds) fail('This ward has no remaining duration');
      advanceCombatTime(combat, selection.seconds);
      runtime = reconcileSpellTempHp(combat, advanceWildShapeLife(current, selection.seconds));
      summary = `已推进 ${selection.seconds} 秒游戏时间`;
      summaryEn = `Advanced ${selection.seconds} seconds of game time`;
      break;
    case 'spell-ward-close':
      if (ward.phase !== 'ended' || ward.pending) fail('End this ward and settle its pending damage before closing it');
      combat.classState.spellSaves = combat.classState.spellSaves.filter(row => row !== session);
      summary = '已关闭结算记录';
      summaryEn = 'Ward record closed';
  }
  return {runtime, name:cast.name, nameEn:cast.nameEn, summary, summaryEn};
}
