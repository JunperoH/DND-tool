export type ResourceReset = 'short' | 'long';

export interface CharacterResourceState {
  name?: string;
  max: number;
  used: number;
  reset: ResourceReset;
}

export interface CharacterRuntimeState {
  maxHp: number;
  currentHp: number;
  tempHp: number;
  deathSaveSuccesses: number;
  deathSaveFailures: number;
  hitDiceTotal: number;
  hitDiceUsed: number;
  spellSlotsTotal: number[];
  spellSlotsUsed: number[];
  pactSlotsTotal: number;
  pactSlotsUsed: number;
  featureResources: Record<string, CharacterResourceState>;
}

export type CharacterRuntimeAction =
  | { type: 'takeDamage'; amount: number }
  | { type: 'heal'; amount: number }
  | { type: 'gainTempHp'; amount: number }
  | {
    type: 'recordDeathSave';
    outcome: 'success' | 'failure' | 'criticalSuccess' | 'criticalFailure';
  }
  | { type: 'resetDeathSaves' }
  | { type: 'spendSpellSlot'; pool: 'regular'; level: number }
  | { type: 'spendSpellSlot'; pool: 'pact' }
  | { type: 'spendHitDie'; healing: number }
  | { type: 'useFeatureResource'; resourceId: string }
  | { type: 'shortRest' }
  | { type: 'longRest' };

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

  switch (action.type) {
    case 'takeDamage': {
      positiveInteger(action.amount, 'Damage');
      const absorbed = Math.min(state.tempHp, action.amount);
      state.tempHp -= absorbed;
      const remainingDamage = action.amount - absorbed;
      if (remainingDamage === 0) return state;
      if (state.currentHp === 0) {
        state.deathSaveFailures = Math.min(3, state.deathSaveFailures + 1);
        return state;
      }
      state.currentHp = Math.max(0, state.currentHp - remainingDamage);
      return state;
    }
    case 'heal':
      positiveInteger(action.amount, 'Healing');
      state.currentHp = Math.min(state.maxHp, state.currentHp + action.amount);
      if (state.currentHp > 0) clearDeathSaves(state);
      return state;
    case 'gainTempHp':
      positiveInteger(action.amount, 'Temporary HP');
      state.tempHp = Math.max(state.tempHp, action.amount);
      return state;
    case 'recordDeathSave':
      if (state.currentHp !== 0) {
        throw new CharacterRuntimeError('Death saves can only be recorded at 0 HP');
      }
      if (action.outcome === 'criticalSuccess') {
        state.currentHp = Math.max(1, state.currentHp);
        clearDeathSaves(state);
      } else if (action.outcome === 'criticalFailure') {
        state.deathSaveFailures = Math.min(3, state.deathSaveFailures + 2);
      } else if (action.outcome === 'success') {
        state.deathSaveSuccesses = Math.min(3, state.deathSaveSuccesses + 1);
        if (state.deathSaveSuccesses === 3) clearDeathSaves(state);
      } else {
        state.deathSaveFailures = Math.min(3, state.deathSaveFailures + 1);
      }
      return state;
    case 'resetDeathSaves':
      clearDeathSaves(state);
      return state;
    case 'spendSpellSlot': {
      if (action.pool === 'pact') {
        if (state.pactSlotsUsed >= state.pactSlotsTotal) {
          throw new CharacterRuntimeError('No pact spell slots remaining');
        }
        state.pactSlotsUsed += 1;
        return state;
      }
      positiveInteger(action.level, 'Spell slot level');
      const index = action.level - 1;
      const total = state.spellSlotsTotal[index];
      if (total === undefined || total <= 0) {
        throw new CharacterRuntimeError('Invalid spell slot level');
      }
      const used = state.spellSlotsUsed[index] ?? 0;
      if (used >= total) throw new CharacterRuntimeError('No spell slots remaining at that level');
      while (state.spellSlotsUsed.length <= index) state.spellSlotsUsed.push(0);
      state.spellSlotsUsed[index] = used + 1;
      return state;
    }
    case 'spendHitDie':
      positiveInteger(action.healing, 'Hit-die healing');
      if (state.hitDiceUsed >= state.hitDiceTotal) {
        throw new CharacterRuntimeError('No hit dice remaining');
      }
      state.hitDiceUsed += 1;
      state.currentHp = Math.min(state.maxHp, state.currentHp + action.healing);
      if (state.currentHp > 0) clearDeathSaves(state);
      return state;
    case 'useFeatureResource': {
      const resource = state.featureResources[action.resourceId];
      if (!resource) throw new CharacterRuntimeError('Unknown feature resource');
      if (resource.used >= resource.max) {
        throw new CharacterRuntimeError('No feature resource uses remaining');
      }
      resource.used += 1;
      return state;
    }
    case 'shortRest':
      state.pactSlotsUsed = 0;
      restoreResources(state, 'short');
      return state;
    case 'longRest': {
      state.currentHp = state.maxHp;
      state.tempHp = 0;
      clearDeathSaves(state);
      state.spellSlotsUsed = state.spellSlotsTotal.map(() => 0);
      state.pactSlotsUsed = 0;
      const restoredHitDice = Math.max(1, Math.floor(state.hitDiceTotal / 2));
      state.hitDiceUsed = Math.max(0, state.hitDiceUsed - restoredHitDice);
      restoreResources(state, 'long');
      return state;
    }
  }
}
