import type { ArcaneRecoveryChoice } from './wizard-state.js';
import type { TempHpSource } from './temp-hp-state.js';
import { relentlessThreshold } from './druid-battle-state.js';
import { emptyCreatedSpellSlots, type CreatedSpellSlots } from './spell-slots.js';
import type { WildShapeForm } from './wild-shape-forms.js';
import type {PolymorphLife} from './polymorph-life.js';
import {advancePolymorphRuntime,applyPolymorphRuntimeAction} from './polymorph-runtime-life.js';

export type ResourceReset = 'short' | 'long';
export type CharacterLifeStatus = 'alive' | 'dying' | 'stable' | 'dead';

export function characterLifeStatus(currentHp: number, failures = 0, stored?: CharacterLifeStatus): CharacterLifeStatus {
  if (currentHp > 0) return 'alive';
  if (stored === 'dead' || failures >= 3) return 'dead';
  return stored === 'stable' ? 'stable' : 'dying';
}

export interface CharacterResourceState {
  name?: string;
  nameEn?: string;
  sourceId?: string;
  /** A removed rule pool retains spending until its normal recovery. */
  inactive?: boolean;
  max: number;
  used: number;
  reset: ResourceReset;
}

export interface HitDiePool { die: number; total: number; used: number; inactive?: boolean }
export type HitDicePools = Record<string, HitDiePool>;

export function availableHitDice(pools: HitDicePools, aggregateUsed: number) {
  const entries = Object.entries(pools);
  if (entries.reduce((sum, [, pool]) => sum + pool.used, 0) !== aggregateUsed) return [];
  return entries.flatMap(([id, pool]) => !pool.inactive && pool.used < pool.total
    ? [{ id, die: pool.die, remaining: pool.total - pool.used }] : []);
}

export type OriginalFormLife = Pick<CharacterRuntimeState,
  'maxHp' | 'currentHp' | 'lifeStatus' | 'deathSaveSuccesses' | 'deathSaveFailures'
  | 'hitDiceTotal' | 'hitDiceUsed' | 'hitDicePools' | 'constitutionModifier'>;
export interface WildShapeLife {
  relentlessUsed?: boolean;
  formId: string;
  remainingSeconds: number;
  original: OriginalFormLife;
}

export function reconcileHitDicePools(
  classes: Array<{ id: string; level: number; hitDie: number }>,
  previous: HitDicePools | null,
  aggregateUsed: number,
): HitDicePools {
  const present = new Set(classes.map(cls => cls.id));
  const retained = Object.entries(previous ?? {}).filter(([id, pool]) => !present.has(id) && pool.used > 0)
    .map(([id, pool]) => [id, {...pool, total: 0, inactive: true}] as const);
  const legacy = !previous || !Object.keys(previous).length;
  return Object.fromEntries([...retained, ...classes.map((cls) => [cls.id, {
    die: cls.hitDie, total: cls.level,
    used: previous?.[cls.id]?.used ?? (legacy && classes.length === 1 ? aggregateUsed : 0),
  }])]);
}

export interface CharacterRuntimeState {
  polymorph?: NonNullable<PolymorphLife['effect']>;
  /** Active HP/Hit Dice live at the top level; the original form stays isolated here. */
  wildShape?: WildShapeLife;
  maxHp: number;
  currentHp: number;
  lifeStatus?: CharacterLifeStatus;
  tempHp: number;
  tempHpSource?: TempHpSource;
  deathSaveSuccesses: number;
  deathSaveFailures: number;
  hitDiceTotal: number;
  hitDiceUsed: number;
  hitDicePools?: HitDicePools;
  constitutionModifier?: number;
  spellSlotsTotal: number[];
  spellSlotsUsed: number[];
  createdSpellSlots?: CreatedSpellSlots;
  pactSlotsTotal: number;
  pactSlotsUsed: number;
  featureResources: Record<string, CharacterResourceState>;
}

export type CharacterRuntimeAction =
  | { type: 'takeDamage'; amount: number; critical?: boolean }
  | { type: 'heal'; amount: number }
  | { type: 'gainTempHp'; amount: number; replace?: boolean }
  | { type: 'clearTempHp' }
  | { type: 'stabilize' }
  | { type: 'revive'; hitPoints: number }
  | {
    type: 'recordDeathSave';
    outcome: 'success' | 'failure' | 'criticalSuccess' | 'criticalFailure';
  }
  | { type: 'resetDeathSaves' }
  | { type: 'spendSpellSlot'; pool: 'regular' | 'created'; level: number }
  | { type: 'spendSpellSlot'; pool: 'pact' }
  | { type: 'returnSpellSlot'; pool: 'regular' | 'created'; level: number }
  | { type: 'returnSpellSlot'; pool: 'pact' }
  | { type: 'spendHitDie'; healing: number; requestId?: string; expectedRevision?: number }
  | { type: 'spendHitDie'; classId: string; roll: number; requestId?: string; expectedRevision?: number }
  | { type: 'allocateHitDice'; used: Record<string, number> }
  | { type: 'useFeatureResource'; resourceId: string; amount?: number }
  | { type: 'returnFeatureResource'; resourceId: string; amount?: number }
  | { type: 'shortRest'; requestId?:string;expectedRevision?:number;arcaneRecovery?:ArcaneRecoveryChoice;songOfRest?: { roll?: number } }
  | { type: 'longRest'; endConcentration?: boolean; recoverHitDice?: Record<string, number>; requestId?: string; expectedRevision?: number };

export class CharacterRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CharacterRuntimeError';
  }
}

/** Reserve the exact class pools for a healing spell before applying its separate healing receipt. */
export function reserveSpellHitDice(current: CharacterRuntimeState, ids: readonly string[]) {
  if (characterLifeStatus(current.currentHp, current.deathSaveFailures, current.lifeStatus) === 'dead' || current.polymorph) {
    throw new CharacterRuntimeError('This body cannot spend its Hit Dice for this spell');
  }
  const state = cloneState(current);
  const pools = state.hitDicePools ?? {};
  const sides = ids.map(id => {
    const pool = availableHitDice(pools, state.hitDiceUsed).find(candidate => candidate.id === id);
    if (!pool) throw new CharacterRuntimeError('Choose unspent Hit Dice from the target’s current pools');
    pools[id].used++;
    state.hitDiceUsed++;
    return pool.die;
  });
  return { runtime: state, sides };
}

function positiveInteger(value: number, label: string) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new CharacterRuntimeError(`${label} must be a positive integer`);
  }
}

function cloneState(state: CharacterRuntimeState): CharacterRuntimeState {
  return {
    ...state,
    ...(state.tempHpSource ? {tempHpSource: {...state.tempHpSource}} : {}),
    ...(state.wildShape ? { wildShape: { ...state.wildShape, original: { ...state.wildShape.original,
      hitDicePools: state.wildShape.original.hitDicePools && Object.fromEntries(Object.entries(state.wildShape.original.hitDicePools).map(([id, pool]) => [id, { ...pool }])),
    } } } : {}),
    hitDicePools: state.hitDicePools && Object.fromEntries(Object.entries(state.hitDicePools).map(([id, pool]) => [id, { ...pool }])),
    spellSlotsTotal: [...state.spellSlotsTotal],
    spellSlotsUsed: [...state.spellSlotsUsed],
    ...(state.createdSpellSlots ? { createdSpellSlots: state.createdSpellSlots.map((slot) => ({ ...slot })) } : {}),
    featureResources: Object.fromEntries(
      Object.entries(state.featureResources).map(([id, resource]) => [id, { ...resource }]),
    ),
  };
}

function clearDeathSaves(state: CharacterRuntimeState) {
  state.deathSaveSuccesses = 0;
  state.deathSaveFailures = 0;
}

function restoreResources(state: CharacterRuntimeState, rest: ResourceReset) {
  for (const resource of Object.values(state.featureResources)) {
    if (rest === 'long' || resource.reset === 'short') resource.used = 0;
  }
}

function restoreOriginalForm(state: CharacterRuntimeState) {
  if (!state.wildShape) return;
  Object.assign(state, state.wildShape.original);
  delete state.wildShape;
  state.lifeStatus = characterLifeStatus(state.currentHp, state.deathSaveFailures, state.lifeStatus);
}

/** Source eligibility and resource payment belong to the class command, before assuming its life pool. */
export function assumeWildShapeLife(current: CharacterRuntimeState, form: Pick<WildShapeForm, 'id' | 'maxHp' | 'hitDice' | 'abilityScores'>, durationSeconds: number): CharacterRuntimeState {
  if(current.polymorph)throw new CharacterRuntimeError('Wild Shape is unavailable while Polymorph replaces class features');
  if (current.currentHp <= 0 || current.lifeStatus === 'dead') throw new CharacterRuntimeError('Wild Shape requires a living, conscious character');
  positiveInteger(form.maxHp, 'Form HP'); positiveInteger(form.hitDice.count, 'Form Hit Dice'); positiveInteger(durationSeconds, 'Form duration');
  if (![4, 6, 8, 10, 12, 20].includes(form.hitDice.sides) || !Number.isInteger(form.abilityScores.con) || form.abilityScores.con < 1 || form.abilityScores.con > 30) {
    throw new CharacterRuntimeError('Invalid form Hit Dice or Constitution');
  }
  const state = cloneState(current);
  const { maxHp, currentHp, lifeStatus, deathSaveSuccesses, deathSaveFailures, hitDiceTotal, hitDiceUsed, hitDicePools, constitutionModifier } = state;
  // Transforming again replaces the active form, never nesting or refreshing the original body.
  const original = state.wildShape?.original ?? { maxHp, currentHp, lifeStatus, deathSaveSuccesses, deathSaveFailures, hitDiceTotal, hitDiceUsed, hitDicePools, constitutionModifier };
  state.wildShape = { formId: form.id, remainingSeconds: durationSeconds, original, ...(relentlessThreshold(form.id) ? { relentlessUsed: false } : {}) };
  state.maxHp = form.maxHp; state.currentHp = form.maxHp; state.lifeStatus = 'alive';
  state.hitDiceTotal = form.hitDice.count; state.hitDiceUsed = 0;
  state.hitDicePools = { [`wild-shape:${form.id}`]: { die: form.hitDice.sides, total: form.hitDice.count, used: 0 } };
  state.constitutionModifier = Math.floor((form.abilityScores.con - 10) / 2);
  clearDeathSaves(state);
  return state;
}

/** Also used by expiry and unconsciousness; neither causes overflow damage. */
export function revertWildShapeLife(current: CharacterRuntimeState): CharacterRuntimeState {
  const state = cloneState(current);
  restoreOriginalForm(state);
  return state;
}

function elapseFormTime(state: CharacterRuntimeState, seconds: number) {
  if (!state.wildShape) return;
  state.wildShape.remainingSeconds = Math.max(0, state.wildShape.remainingSeconds - seconds);
  if (!state.wildShape.remainingSeconds) restoreOriginalForm(state);
}

export function advanceWildShapeLife(current: CharacterRuntimeState, seconds: number): CharacterRuntimeState {
  positiveInteger(seconds, 'Elapsed seconds');
  if(current.polymorph)return advancePolymorphRuntime(current,seconds);
  const state = cloneState(current);
  elapseFormTime(state, seconds);
  return state;
}

export function applyCharacterRuntimeAction(
  current: CharacterRuntimeState,
  action: CharacterRuntimeAction,
): CharacterRuntimeState {
  if(current.polymorph)return applyPolymorphRuntimeAction(current,action);
  const state = cloneState(current);
  state.lifeStatus = characterLifeStatus(state.currentHp, state.deathSaveFailures, state.lifeStatus);
  if (state.lifeStatus === 'dead' && !['revive', 'clearTempHp'].includes(action.type)) {
    throw new CharacterRuntimeError('A dead character requires explicit revival');
  }

  switch (action.type) {
    case 'takeDamage': {
      positiveInteger(action.amount, 'Damage');
      const absorbed = Math.min(state.tempHp, action.amount);
      state.tempHp -= absorbed;
      if (state.tempHp === 0) delete state.tempHpSource;
      let remainingDamage = action.amount - absorbed;
      if (state.wildShape && remainingDamage >= state.currentHp) {
        const threshold = relentlessThreshold(state.wildShape.formId);
        if (threshold && !state.wildShape.relentlessUsed && action.amount <= threshold) {
          state.currentHp = 1; state.wildShape.relentlessUsed = true;
          return state;
        }
        remainingDamage -= state.currentHp;
        restoreOriginalForm(state);
        // The same damage event already consumed temp HP and underwent mitigation.
        // Resolve only the overflow against the original body, including its massive-damage threshold.
        if (remainingDamage === 0) return state;
      }
      if (state.currentHp === 0) {
        // Temporary HP absorbs HP loss, but damage at 0 HP still breaks
        // stability and causes death-save failures (2014 combat rules).
        state.deathSaveFailures = action.amount >= state.maxHp
          ? 3 : Math.min(3, state.deathSaveFailures + (action.critical ? 2 : 1));
        state.lifeStatus = state.deathSaveFailures >= 3 ? 'dead' : 'dying';
        return state;
      }
      if (remainingDamage === 0) return state;
      const excess = remainingDamage - state.currentHp;
      state.currentHp = Math.max(0, state.currentHp - remainingDamage);
      if (state.currentHp === 0) {
        clearDeathSaves(state);
        state.lifeStatus = excess >= state.maxHp ? 'dead' : 'dying';
        if (state.lifeStatus === 'dead') state.deathSaveFailures = 3;
      }
      return state;
    }
    case 'heal':
      positiveInteger(action.amount, 'Healing');
      state.currentHp = Math.min(state.maxHp, state.currentHp + action.amount);
      if (state.currentHp > 0) {
        clearDeathSaves(state);
        state.lifeStatus = 'alive';
      }
      return state;
    case 'gainTempHp':
      positiveInteger(action.amount, 'Temporary HP');
      if (action.replace || action.amount > state.tempHp) delete state.tempHpSource;
      state.tempHp = action.replace ? action.amount : Math.max(state.tempHp, action.amount);
      return state;
    case 'clearTempHp':
      state.tempHp = 0;
      delete state.tempHpSource;
      return state;
    case 'stabilize':
      if (state.currentHp !== 0) throw new CharacterRuntimeError('Stabilization requires 0 HP');
      clearDeathSaves(state);
      state.lifeStatus = 'stable';
      return state;
    case 'revive':
      positiveInteger(action.hitPoints, 'Revival HP');
      if (state.lifeStatus !== 'dead') throw new CharacterRuntimeError('Only a dead character can be revived');
      if (action.hitPoints > state.maxHp) throw new CharacterRuntimeError('Revival HP exceeds maximum HP');
      state.currentHp = action.hitPoints;
      state.lifeStatus = 'alive';
      clearDeathSaves(state);
      return state;
    case 'recordDeathSave':
      if (state.currentHp !== 0) {
        throw new CharacterRuntimeError('Death saves can only be recorded at 0 HP');
      }
      if (state.lifeStatus !== 'dying') throw new CharacterRuntimeError('Only a dying character makes death saves');
      if (action.outcome === 'criticalSuccess') {
        state.currentHp = Math.max(1, state.currentHp);
        clearDeathSaves(state);
        state.lifeStatus = 'alive';
      } else if (action.outcome === 'criticalFailure') {
        state.deathSaveFailures = Math.min(3, state.deathSaveFailures + 2);
      } else if (action.outcome === 'success') {
        state.deathSaveSuccesses = Math.min(3, state.deathSaveSuccesses + 1);
        if (state.deathSaveSuccesses === 3) {
          clearDeathSaves(state);
          state.lifeStatus = 'stable';
        }
      } else {
        state.deathSaveFailures = Math.min(3, state.deathSaveFailures + 1);
      }
      if (state.deathSaveFailures >= 3) state.lifeStatus = 'dead';
      return state;
    case 'resetDeathSaves':
      clearDeathSaves(state);
      if (state.currentHp === 0) state.lifeStatus = 'dying';
      return state;
    case 'spendSpellSlot':
    case 'returnSpellSlot': {
      const returning = action.type === 'returnSpellSlot';
      if (action.pool === 'pact') {
        if (returning && state.pactSlotsUsed === 0) throw new CharacterRuntimeError('No spent pact slots to return');
        if (!returning && state.pactSlotsUsed >= state.pactSlotsTotal) {
          throw new CharacterRuntimeError('No pact spell slots remaining');
        }
        state.pactSlotsUsed += returning ? -1 : 1;
        return state;
      }
      positiveInteger(action.level, 'Spell slot level');
      const index = action.level - 1;
      if (action.pool === 'created') {
        const slot = state.createdSpellSlots?.[index];
        if (!slot || slot.total <= 0) throw new CharacterRuntimeError('No created spell slots at that level');
        if (returning ? slot.used <= 0 : slot.used >= slot.total) throw new CharacterRuntimeError(returning ? 'No spent created slots to return' : 'No created spell slots remaining');
        slot.used += returning ? -1 : 1;
        return state;
      }
      const total = state.spellSlotsTotal[index];
      if (total === undefined || total <= 0) {
        throw new CharacterRuntimeError('Invalid spell slot level');
      }
      const used = state.spellSlotsUsed[index] ?? 0;
      if (returning && used === 0) throw new CharacterRuntimeError('No spent spell slots to return');
      if (!returning && used >= total) throw new CharacterRuntimeError('No spell slots remaining at that level');
      while (state.spellSlotsUsed.length <= index) state.spellSlotsUsed.push(0);
      state.spellSlotsUsed[index] = used + (returning ? -1 : 1);
      return state;
    }
    case 'allocateHitDice': {
      const pools = state.hitDicePools ?? {};
      const allocated = Object.values(pools).reduce((sum, pool) => sum + pool.used, 0);
      if (allocated === state.hitDiceUsed) throw new CharacterRuntimeError('Hit dice are already allocated');
      if (Object.keys(action.used).some((id) => !Object.hasOwn(pools, id))) throw new CharacterRuntimeError('Unknown hit-die pool');
      let total = 0;
      for (const [id, pool] of Object.entries(pools)) {
        const used = action.used[id] ?? 0;
        if (!Number.isInteger(used) || used < pool.used || used > 20) throw new CharacterRuntimeError('Preserve known spending when allocating legacy hit dice');
        pool.used = used;
        total += used;
      }
      if (total !== state.hitDiceUsed) throw new CharacterRuntimeError('Allocation must preserve the recorded spent hit dice');
      return state;
    }
    case 'spendHitDie': {
      const pools = state.hitDicePools ?? {};
      const poolEntries = Object.entries(pools);
      if (poolEntries.length && poolEntries.reduce((sum, [, pool]) => sum + pool.used, 0) !== state.hitDiceUsed) {
        throw new CharacterRuntimeError('Allocate legacy hit dice before spending or recovering them');
      }
      let healing: number;
      if ('classId' in action) {
        const pool = Object.hasOwn(pools, action.classId) ? pools[action.classId] : undefined;
        if (!pool || !Number.isInteger(action.roll) || action.roll < 1 || action.roll > pool.die) throw new CharacterRuntimeError('Invalid hit-die roll');
        if (pool.inactive || pool.used >= pool.total) throw new CharacterRuntimeError('No hit dice remaining in this class');
        pool.used += 1;
        healing = Math.max(0, action.roll + (state.constitutionModifier ?? 0));
      } else {
        if (poolEntries.length > 1) throw new CharacterRuntimeError('Choose a class hit-die pool');
        if (poolEntries.length === 1) {
          if (poolEntries[0][1].inactive || poolEntries[0][1].used >= poolEntries[0][1].total) throw new CharacterRuntimeError('No hit dice remaining in this class');
          poolEntries[0][1].used += 1;
        }
        healing = action.healing;
      }
      if (!Number.isInteger(healing) || healing < 0) {
        throw new CharacterRuntimeError('Hit-die healing must be a non-negative integer');
      }
      if (!poolEntries.length && state.hitDiceUsed >= state.hitDiceTotal) {
        throw new CharacterRuntimeError('No hit dice remaining');
      }
      state.hitDiceUsed += 1;
      state.currentHp = Math.min(state.maxHp, state.currentHp + healing);
      if (state.currentHp > 0) {
        clearDeathSaves(state);
        state.lifeStatus = 'alive';
      }
      return state;
    }
    case 'useFeatureResource':
    case 'returnFeatureResource': {
      const resource = Object.hasOwn(state.featureResources, action.resourceId) ? state.featureResources[action.resourceId] : undefined;
      if (!resource) throw new CharacterRuntimeError('Unknown feature resource');
      const amount = action.amount ?? 1;
      positiveInteger(amount, 'Resource amount');
      const returning = action.type === 'returnFeatureResource';
      if (!returning && resource.inactive) throw new CharacterRuntimeError('This rule resource is currently unavailable');
      if (returning && amount > resource.used) throw new CharacterRuntimeError('Cannot return more than spent');
      if (!returning && resource.used + amount > resource.max) {
        throw new CharacterRuntimeError('No feature resource uses remaining');
      }
      resource.used += returning ? -amount : amount;
      return state;
    }
    case 'shortRest':
      elapseFormTime(state, 60 * 60);
      if (state.wildShape?.relentlessUsed) state.wildShape.relentlessUsed = false;
      state.pactSlotsUsed = 0;
      restoreResources(state, 'short');
      return state;
    case 'longRest': {
      if (state.currentHp === 0) throw new CharacterRuntimeError('Long rest requires at least 1 HP at its start');
      elapseFormTime(state, 8 * 60 * 60);
      if (state.wildShape?.relentlessUsed) state.wildShape.relentlessUsed = false;
      state.currentHp = state.maxHp;
      state.lifeStatus = 'alive';
      state.tempHp = 0;
      delete state.tempHpSource;
      clearDeathSaves(state);
      state.spellSlotsUsed = state.spellSlotsTotal.map(() => 0);
      if (state.createdSpellSlots) state.createdSpellSlots = emptyCreatedSpellSlots();
      state.pactSlotsUsed = 0;
      const restoredHitDice = Math.max(1, Math.floor(state.hitDiceTotal / 2));
      const pools = state.hitDicePools ?? {};
      const entries = Object.entries(pools);
      if (entries.length) {
        if (entries.reduce((sum, [, pool]) => sum + pool.used, 0) !== state.hitDiceUsed) throw new CharacterRuntimeError('Allocate legacy hit dice before spending or recovering them');
        let recovery = action.recoverHitDice;
        if (!recovery && state.hitDiceUsed > 0) {
          if (entries.length > 1) throw new CharacterRuntimeError('Choose which hit dice to recover');
          recovery = { [entries[0][0]]: Math.min(restoredHitDice, entries[0][1].used) };
        }
        if (Object.keys(recovery ?? {}).some((id) => !Object.hasOwn(pools, id))) throw new CharacterRuntimeError('Unknown hit-die pool');
        let count = 0;
        for (const [id, pool] of entries) {
          const amount = recovery?.[id] ?? 0;
          if (!Number.isInteger(amount) || amount < 0 || amount > pool.used) throw new CharacterRuntimeError('Invalid hit-die recovery');
          count += amount;
          pool.used -= amount;
        }
        if (count > restoredHitDice) throw new CharacterRuntimeError('Too many hit dice recovered');
        state.hitDiceUsed -= count;
      } else {
        state.hitDiceUsed = Math.max(0, state.hitDiceUsed - restoredHitDice);
      }
      restoreResources(state, 'long');
      return state;
    }
  }
}
