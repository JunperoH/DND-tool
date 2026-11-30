import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import { advanceWildShapeLife, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import type { CombatState, RollRecord } from './combat.js';
import { advanceCombatTime } from './combat-time.js';
import { cannotAct } from './conditions.js';
import { hasteLethargy } from './haste-state.js';
import { isSurprised } from './initiative.js';
import { activeRitual } from './ritual-progress.js';
import { selfConfusionTurnIssue } from './self-confusion.js';
import type { SpellCastRecord } from './spell-cast-state.js';
import { faithfulHoundPasswordSchema, faithfulHoundSpellId, type FaithfulHoundSetup } from './spell-faithful-hound-options.js';
import { endSpellFaithfulHound, faithfulHoundOutcome, faithfulHoundPending, faithfulHoundSize, type SpellFaithfulHound } from './spell-faithful-hound-state.js';
import { glyphCaster } from './spell-glyph-state.js';
import { spellCastingSaveDC } from './spell-save-rules.js';
import { reconcileSpellTempHp } from './spell-temp-hp.js';
import { actionSourceAvailable, availableSurgeActions, spendActionSource } from './surge-actions.js';

const ref = {castId:z.string().uuid()};
const target = z.string().trim().min(1).max(100);
const attack = {...ref, attackId:z.string().uuid()};
export const spellFaithfulHoundSelections = [
  z.object({ability:z.literal('spell-faithful-hound-entry'), ...ref, target, size:faithfulHoundSize,
    spoken:z.string().trim().max(100).optional(), enteredWithinThirty:z.literal(true)}),
  z.object({ability:z.literal('spell-faithful-hound-bite'), ...ref, target, hostileWithinFive:z.literal(true),
    turn:z.number().int().positive(), armorClass:z.number().int().min(1).max(100).optional(),
    seen:z.boolean().default(false), advantage:z.boolean().default(false), disadvantage:z.boolean().default(false)}),
  z.object({ability:z.literal('spell-faithful-hound-skip'), ...ref, turn:z.number().int().positive(), noEligibleTarget:z.literal(true)}),
  z.object({ability:z.literal('spell-faithful-hound-outcome'), ...attack, outcome:faithfulHoundOutcome}),
  z.object({ability:z.literal('spell-faithful-hound-damage'), ...attack}),
  z.object({ability:z.literal('spell-faithful-hound-applied'), ...attack, damageId:z.string().uuid(), appliedOnTarget:z.literal(true),
    resistant:z.boolean().default(false), vulnerable:z.boolean().default(false), immune:z.boolean().default(false), reduction:z.number().int().min(0).max(128).default(0)}),
  z.object({ability:z.literal('spell-faithful-hound-distance'), ...ref, feet:z.number().int().min(0).max(100000), casterMoved:z.literal(true)}),
  z.object({ability:z.literal('spell-faithful-hound-dismiss'), ...ref, actionSource:z.enum(['normal','surge']).default('normal'), wildActionId:z.string().uuid().optional()}),
  z.object({ability:z.literal('spell-faithful-hound-dispel'), ...ref, confirmed:z.literal(true)}),
  z.object({ability:z.literal('spell-faithful-hound-time'), ...ref, seconds:z.number().int().min(1).max(86400)}),
  z.object({ability:z.literal('spell-faithful-hound-password'), ...ref, password:faithfulHoundPasswordSchema}),
  z.object({ability:z.literal('spell-faithful-hound-close'), ...ref}),
] as const;
const schema = z.discriminatedUnion('ability', spellFaithfulHoundSelections);
type Selection = z.input<typeof schema>;
export const isSpellFaithfulHoundSelection = (s: {ability:string}): s is Selection =>
  spellFaithfulHoundSelections.some(entry => entry.shape.ability.value === s.ability);

const fail = (message: string): never => { throw new CharacterRuntimeError(message); };

export function startSpellFaithfulHound(character: CharacterRecord, combat: CombatState, cast: SpellCastRecord,
  setup?: FaithfulHoundSetup, storedPassword?: string) {
  if (cast.spellId !== faithfulHoundSpellId) return false;
  const location = cast.glyphRelease?.placement?.location ?? setup?.location;
  if (!location) return fail('Confirm the legal Faithful Hound location when casting');
  const caster = glyphCaster(cast) ?? spellCastingSaveDC(character,cast.castingClass);
  if (!caster) return fail('Choose a casting class for Faithful Hound');
  if (combat.classState.spellFaithfulHounds.length >= 40) return fail('Close older Faithful Hound records first');
  cast.rollsOpened = true;
  combat.classState.spellFaithfulHounds.push({
    cast, location, password:setup?.password ?? storedPassword, attackBonus:caster.attackBonus,
    seconds:cast.metamagic === 'extended' ? 57600 : 28800,
  });
  return true;
}

export function faithfulHoundDismissActions(character: CharacterRecord, combat: CombatState) {
  if (cannotAct(character,combat) || isSurprised(combat) || hasteLethargy(combat) ||
      activeRitual(combat) || selfConfusionTurnIssue(combat,'action')) return [];
  const {ownTurn} = combat.classState;
  return [
    ...(ownTurn && (combat.turnMode === 'manual' || actionSourceAvailable(combat,{source:'normal'})) ? ['normal'] : []),
    ...(ownTurn && actionSourceAvailable(combat,{source:'surge'}) ? ['surge'] : []),
    ...availableSurgeActions(combat).map(action => action.sourceId),
  ];
}

export function faithfulHoundControls(character: CharacterRecord, combat: CombatState, castId: string) {
  const record = combat.classState.spellFaithfulHounds.find(entry => entry.cast.id === castId);
  if (!record) return;
  const pending = faithfulHoundPending(record);
  const window = record.biteTurn;
  const manual = combat.turnMode === 'manual';
  const casterTurn = manual || combat.classState.ownTurn && record.trackedWindowTurn === combat.classState.turn;
  const canBite = !record.ended && !pending && casterTurn && window !== undefined &&
    record.skippedTurn !== window && record.lastBite?.turn !== window;
  const {cast, ...effect} = record;
  void cast;
  return {...effect, canBite, pending, canRecordOwnTurn:manual && !record.ended && !canBite && !pending, canClose:!!record.ended && !pending,
    dismissActions:record.ended ? [] : faithfulHoundDismissActions(character,combat)};
}

function appendRoll(combat: CombatState, record: SpellFaithfulHound, line: Pick<RollRecord,'id'|'kind'|'formula'|'mode'|'critical'|'total'|'rows'|'target'>) {
  const entry: RollRecord = {...line, at:new Date().toISOString(), manual:false,
    name:`${record.cast.name} · ${line.kind === 'attack' ? '咬击' : '穿刺伤害'}`,
    nameEn:`${record.cast.nameEn} · ${line.kind === 'attack' ? 'Bite' : 'Piercing damage'}`,
    sourceActionId:`spell:${faithfulHoundSpellId}`, spellLevel:record.cast.castLevel};
  combat.history = [entry,...combat.history].slice(0,20);
}
const normalizedSpeech = (value: string) => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');

export function resolveSpellFaithfulHound(character: CharacterRecord, current: CharacterRuntimeState, combat: CombatState, input: Selection,
  requestId: string, die: (sides: number) => number) {
  const selection = schema.parse(input), record = combat.classState.spellFaithfulHounds.find(row => row.cast.id === selection.castId);
  if (!record) return fail('Choose a recorded Faithful Hound');
  const {cast} = record, status = faithfulHoundControls(character,combat,cast.id)!;
  const result = (summary: string, summaryEn: string, runtime = current) => ({runtime,name:cast.name,nameEn:cast.nameEn,summary,summaryEn});
  if (selection.ability === 'spell-faithful-hound-close') {
    if (!status.canClose) return fail('End the hound and settle its pending bite before closing the record');
    combat.classState.spellFaithfulHounds = combat.classState.spellFaithfulHounds.filter(row => row !== record);
    return result('已关闭忠犬记录','Faithful Hound record closed');
  }
  if ('attackId' in selection) {
    const bite = record.lastBite;
    if (!bite || bite.id !== selection.attackId || bite.outcome === 'miss') return fail('Choose the current unresolved hound bite');
    if (selection.ability === 'spell-faithful-hound-outcome') {
      if (bite.outcome !== 'pending') return fail('This hound bite outcome is already set');
      bite.outcome = selection.outcome;
      const name = {hit:'命中',critical:'重击',miss:'未命中'}[bite.outcome];
      return result(`${bite.target} · ${name}`, `${bite.target} · ${bite.outcome}`);
    }
    if (bite.outcome === 'pending') return fail('Confirm a hit before rolling the hound’s damage');
    if (selection.ability === 'spell-faithful-hound-damage') {
      if (bite.damage) return fail('This hound bite damage was already rolled');
      const critical = bite.outcome === 'critical', count = critical ? 8 : 4, maximized = !!cast.surgeDamageId;
      const dice = Array.from({length:count}, () => maximized ? 8 : die(8));
      const total = dice.reduce((sum,value) => sum + value,0);
      bite.damage = {id:requestId,dice,total,maximized};
      appendRoll(combat,record,{id:requestId,kind:'damage',formula:`${count}d8`,critical,mode:'normal',total,target:bite.target,
        rows:[{name:'忠犬咬击',nameEn:'Hound bite',damageType:'piercing',dice,bonus:0,total}]});
      return result(`${bite.target} · 穿刺伤害 ${total}`, `${bite.target} · ${total} piercing damage`);
    }
    if (!bite.damage || bite.damage.id !== selection.damageId || bite.damage.applied) return fail('Choose the hound’s current unapplied damage');
    const {resistant,vulnerable,immune,reduction} = selection;
    const reduced = Math.max(0,bite.damage.total - reduction);
    const total = immune ? 0 : Math.floor(reduced / (resistant ? 2 : 1)) * (vulnerable ? 2 : 1);
    bite.damage.applied = {resistant,vulnerable,immune,reduction,total};
    return result(`${bite.target} · 实际穿刺伤害 ${total}`, `${bite.target} · ${total} piercing damage applied`);
  }
  if (record.ended) return fail('Faithful Hound has ended');
  switch (selection.ability) {
    case 'spell-faithful-hound-entry': {
      if (!record.password) return fail('Record the password chosen for this stored hound before settling an entry');
      const alerted = selection.size === 'tiny' ? 'tiny' :
        normalizedSpeech(selection.spoken ?? '') === normalizedSpeech(record.password) ? 'password' : 'barked';
      record.latestEntry = {target:selection.target,size:selection.size,result:alerted};
      return result(`${selection.target} · ${alerted === 'barked' ? '忠犬大声吠叫' : '忠犬保持安静'}`,
        `${selection.target} · ${alerted === 'barked' ? 'hound barks loudly' : 'hound stays quiet'}`);
    }
    case 'spell-faithful-hound-bite':
    case 'spell-faithful-hound-skip': {
      if (!status.canBite || selection.turn !== record.biteTurn) return fail('Wait for a new start of the caster’s turn and settle any pending bite');
      if (selection.ability === 'spell-faithful-hound-skip') {
        record.skippedTurn = selection.turn;
        return result('本回合开始时没有符合条件的目标','No eligible target at the start of this turn');
      }
      const advantage = !selection.seen || selection.advantage;
      const mode = advantage === selection.disadvantage ? 'normal' : advantage ? 'advantage' : 'disadvantage';
      const dice = Array.from({length:mode === 'normal' ? 1 : 2}, () => die(20));
      const natural = mode === 'disadvantage' ? Math.min(...dice) : Math.max(...dice);
      const total = natural + record.attackBonus;
      const outcome = natural === 1 ? 'miss' : natural === 20 ? 'critical' :
        selection.armorClass === undefined ? 'pending' : total >= selection.armorClass ? 'hit' : 'miss';
      record.lastBite = {id:requestId,turn:selection.turn,target:selection.target,mode,dice,total,outcome,armorClass:selection.armorClass};
      const formula = mode === 'normal' ? '1d20' : mode === 'advantage' ? '2d20kh1' : '2d20kl1';
      const bonus = record.attackBonus;
      appendRoll(combat,record,{id:requestId,kind:'attack',formula:`${formula}${bonus < 0 ? '' : '+'}${bonus}`,
        total,mode,critical:outcome === 'critical',target:selection.target,
        rows:[{name:'忠犬咬击',nameEn:'Hound bite',damageType:'',dice,bonus,total}]});
      return result(`${selection.target} · 忠犬咬击 ${total}`, `${selection.target} · Hound bite attack ${total}`);
    }
    case 'spell-faithful-hound-distance':
      record.casterDistance = selection.feet;
      if (selection.feet > 100) endSpellFaithfulHound(combat,record,'too-far');
      return result(`施法者距忠犬 ${selection.feet} 尺`, `Caster is ${selection.feet} ft from the hound`);
    case 'spell-faithful-hound-dismiss':
      if (selection.wildActionId && selection.actionSource === 'surge') return fail('Choose only one action source');
      if (!status.dismissActions.includes(selection.wildActionId ?? selection.actionSource))
        return fail('Dismissal requires an available action');
      spendActionSource(combat,{source:selection.actionSource,wildActionId:selection.wildActionId},requestId);
      endSpellFaithfulHound(combat,record,'dismissed');
      return result('已使用动作解散忠犬','Spent an action to dismiss the hound');
    case 'spell-faithful-hound-dispel':
      endSpellFaithfulHound(combat,record,'dispelled');
      return result('忠犬已被驱散','Faithful Hound was dispelled');
    case 'spell-faithful-hound-time':
      advanceCombatTime(combat,selection.seconds);
      return result(`已推进 ${selection.seconds} 秒游戏时间`, `Advanced ${selection.seconds} seconds of game time`,
        reconcileSpellTempHp(combat,advanceWildShapeLife(current,selection.seconds)));
    case 'spell-faithful-hound-password':
      if (!cast.glyphRelease || record.password) return fail('A hound’s original password cannot be changed');
      record.password = selection.password;
      return result('已补录旧刻纹释放时的忠犬口令','Recorded the original password for this older glyph');
  }
}
