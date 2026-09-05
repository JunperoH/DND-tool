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
  max: number;
  used: number;
  reset: ResourceReset;
}

export interface HitDiePool { die: number; total: number; used: number }
export type HitDicePools = Record<string, HitDiePool>;

export function reconcileHitDicePools(
  classes: Array<{ id: string; level: number; hitDie: number }>,
  previous: HitDicePools | null,
  aggregateUsed: number,
): HitDicePools {
  return Object.fromEntries(classes.map((cls) => [cls.id, {
    die: cls.hitDie, total: cls.level,
    used: Math.min(cls.level, previous?.[cls.id]?.used ?? (classes.length === 1 ? aggregateUsed : 0)),
  }]));
}

export interface CharacterRuntimeState {
  maxHp: number;
  currentHp: number;
  lifeStatus?: CharacterLifeStatus;
  tempHp: number;
  deathSaveSuccesses: number;
  deathSaveFailures: number;
  hitDiceTotal: number;
  hitDiceUsed: number;
  hitDicePools?: HitDicePools;
  constitutionModifier?: number;
  spellSlotsTotal: number[];
  spellSlotsUsed: number[];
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
  | { type: 'spendSpellSlot'; pool: 'regular'; level: number }
  | { type: 'spendSpellSlot'; pool: 'pact' }
  | { type: 'returnSpellSlot'; pool: 'regular'; level: number }
  | { type: 'returnSpellSlot'; pool: 'pact' }
  | { type: 'spendHitDie'; healing: number }
  | { type: 'spendHitDie'; classId: string; roll: number }
  | { type: 'allocateHitDice'; used: Record<string, number> }
  | { type: 'useFeatureResource'; resourceId: string; amount?: number }
  | { type: 'returnFeatureResource'; resourceId: string; amount?: number }
  | { type: 'shortRest' }
  | { type: 'longRest'; recoverHitDice?: Record<string, number> };

export class CharacterRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CharacterRuntimeError';
  }
}

function positiveInteger(value: number, label: string) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new CharacterRuntimeError(`${label} must be a positive integer`);
  }
}

function cloneState(state: CharacterRuntimeState): CharacterRuntimeState {
  return {
    ...state,
    hitDicePools: state.hitDicePools && Object.fromEntries(Object.entries(state.hitDicePools).map(([id, pool]) => [id, { ...pool }])),
    spellSlotsTotal: [...state.spellSlotsTotal],
    spellSlotsUsed: [...state.spellSlotsUsed],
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

export function applyCharacterRuntimeAction(
  current: CharacterRuntimeState,
  action: CharacterRuntimeAction,
): CharacterRuntimeState {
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
      const remainingDamage = action.amount - absorbed;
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
      state.tempHp = action.replace ? action.amount : Math.max(state.tempHp, action.amount);
      return state;
    case 'clearTempHp':
      state.tempHp = 0;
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
        if (!Number.isInteger(used) || used < 0 || used > pool.total) throw new CharacterRuntimeError('Invalid hit-die allocation');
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
        if (pool.used >= pool.total) throw new CharacterRuntimeError('No hit dice remaining in this class');
        pool.used += 1;
        healing = Math.max(0, action.roll + (state.constitutionModifier ?? 0));
      } else {
        if (poolEntries.length > 1) throw new CharacterRuntimeError('Choose a class hit-die pool');
        if (poolEntries.length === 1) poolEntries[0][1].used += 1;
        healing = action.healing;
      }
      if (!Number.isInteger(healing) || healing < 0) {
        throw new CharacterRuntimeError('Hit-die healing must be a non-negative integer');
      }
      if (state.hitDiceUsed >= state.hitDiceTotal) {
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
      if (returning && amount > resource.used) throw new CharacterRuntimeError('Cannot return more than spent');
      if (!returning && resource.used + amount > resource.max) {
        throw new CharacterRuntimeError('No feature resource uses remaining');
      }
      resource.used += returning ? -amount : amount;
      return state;
    }
    case 'shortRest':
      state.pactSlotsUsed = 0;
      restoreResources(state, 'short');
      return state;
    case 'longRest': {
      if (state.currentHp === 0) throw new CharacterRuntimeError('Long rest requires at least 1 HP at its start');
      state.currentHp = state.maxHp;
      state.lifeStatus = 'alive';
      state.tempHp = 0;
      clearDeathSaves(state);
      state.spellSlotsUsed = state.spellSlotsTotal.map(() => 0);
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
