import assert from 'node:assert/strict';
import { reconcileFeatureResources } from '../shared/character-resources.js';
import {
  applyCharacterRuntimeAction,
  type CharacterRuntimeState,
} from '../shared/character-runtime.js';

const baseState: CharacterRuntimeState = {
  maxHp: 20,
  currentHp: 12,
  tempHp: 5,
  deathSaveSuccesses: 0,
  deathSaveFailures: 0,
  hitDiceTotal: 5,
  hitDiceUsed: 2,
  spellSlotsTotal: [4, 3],
  spellSlotsUsed: [1, 0],
  pactSlotsTotal: 2,
  pactSlotsUsed: 1,
  featureResources: {
    'second-wind': { max: 1, used: 1, reset: 'short' },
    'arcane-recovery': { max: 1, used: 1, reset: 'long' },
  },
};

function apply(
  action: Parameters<typeof applyCharacterRuntimeAction>[1],
  state: CharacterRuntimeState = baseState,
) {
  return applyCharacterRuntimeAction(state, action);
}

console.log('\n=== Character Runtime State Machine ===');

{
  const features = ['second-wind', 'action-surge-1-use', 'ki'];
  const resources = reconcileFeatureResources([{ class_id: 'fighter', level: 3 }, { class_id: 'monk', level: 2 }], features, { cha: 0, wis: 0 }, {});
  assert.equal(resources['rule:fighter:second-wind'].max, 1);
  assert.equal(resources['rule:monk:ki'].max, 2);
  resources['rule:monk:ki'].used = 1;
  resources.custom = { name: 'Session', max: 2, used: 1, reset: 'long' };
  const upgraded = reconcileFeatureResources([{ class_id: 'fighter', level: 3 }, { class_id: 'monk', level: 5 }], features, { cha: 0, wis: 0 }, resources);
  assert.equal(upgraded['rule:monk:ki'].max, 5);
  assert.equal(upgraded['rule:monk:ki'].used, 1);
  assert.deepEqual(upgraded.custom, resources.custom);
  assert.deepEqual(reconcileFeatureResources([], [], { cha: 0, wis: 0 }, upgraded)['rule:monk:ki'], {...upgraded['rule:monk:ki'], max: 0, inactive: true});
  const shared = reconcileFeatureResources([{ class_id: 'paladin', level: 3 }, { class_id: 'cleric', level: 1 }], ['channel-divinity'], { cha: 0, wis: 0 }, {});
  shared['rule:channel-divinity'].used = 1;
  const multiclass = reconcileFeatureResources([{ class_id: 'paladin', level: 3 }, { class_id: 'cleric', level: 2 }], ['channel-divinity', 'channel-divinity-1-rest'], { cha: 0, wis: 0 }, shared);
  assert.equal(multiclass['rule:channel-divinity'].used, 1, 'shared Channel Divinity keeps its identity on multiclass level up');
}

{
  const mixed = { ...baseState, constitutionModifier: -2, hitDiceUsed: 3, hitDicePools: {
    fighter: { die: 10, total: 3, used: 2 }, wizard: { die: 6, total: 2, used: 1 },
  } };
  const spent = apply({ type: 'spendHitDie', classId: 'wizard', roll: 1 }, mixed);
  assert.equal(spent.currentHp, mixed.currentHp, 'negative CON cannot produce negative healing');
  assert.equal(spent.hitDicePools?.wizard.used, 2);
  assert.equal(spent.hitDiceUsed, 4);
  assert.throws(() => apply({ type: 'spendHitDie', classId: 'wizard', roll: 7 }, mixed));
  assert.throws(() => apply({ type: 'longRest' }, mixed), 'mixed used dice require a recovery choice');
  const rested = apply({ type: 'longRest', recoverHitDice: { fighter: 1, wizard: 1 } }, mixed);
  assert.equal(rested.hitDiceUsed, 1);
  assert.equal(rested.hitDicePools?.fighter.used, 1);
  assert.throws(() => apply({ type: 'longRest', recoverHitDice: { fighter: 2, wizard: 1 } }, mixed));
  const old = { ...mixed, hitDicePools: { fighter: { die: 10, total: 3, used: 0 }, wizard: { die: 6, total: 2, used: 0 } } };
  assert.throws(() => apply({ type: 'spendHitDie', classId: 'fighter', roll: 5 }, old));
  assert.deepEqual(apply({ type: 'allocateHitDice', used: { fighter: 2, wizard: 1 } }, old).hitDicePools, mixed.hitDicePools);
  assert.throws(() => apply({ type: 'allocateHitDice', used: { fighter: 1, wizard: 1 } }, old));
}

{
  const returned = apply({ type: 'returnSpellSlot', pool: 'regular', level: 1 });
  assert.equal(returned.spellSlotsUsed[0], 0);
  assert.throws(() => apply({ type: 'returnSpellSlot', pool: 'regular', level: 1 }, returned));
  assert.equal(apply({ type: 'returnSpellSlot', pool: 'pact' }).pactSlotsUsed, 0);
  const points = { ...baseState, featureResources: { ki: { max: 5, used: 1, reset: 'short' as const } } };
  const spent = apply({ type: 'useFeatureResource', resourceId: 'ki', amount: 3 }, points);
  assert.equal(spent.featureResources.ki.used, 4);
  assert.equal(apply({ type: 'returnFeatureResource', resourceId: 'ki', amount: 2 }, spent).featureResources.ki.used, 2);
  assert.throws(() => apply({ type: 'useFeatureResource', resourceId: 'ki', amount: 5 }, points));
  assert.throws(() => apply({ type: 'returnFeatureResource', resourceId: 'ki', amount: 2 }, points));
}

{
  const result = apply({ type: 'takeDamage', amount: 8 });
  assert.equal(result.tempHp, 0);
  assert.equal(result.currentHp, 9);
  assert.equal(baseState.tempHp, 5, 'the transition must not mutate its input');
  const unconscious = apply(
    { type: 'takeDamage', amount: 3 },
    { ...baseState, currentHp: 0 },
  );
  assert.equal(unconscious.tempHp, 2);
  assert.equal(unconscious.deathSaveFailures, 1, 'temporary HP does not prevent a death-save failure at 0 HP');
  const overflow = apply(
    { type: 'takeDamage', amount: 8 },
    { ...baseState, currentHp: 0 },
  );
  assert.equal(overflow.tempHp, 0);
  assert.equal(overflow.deathSaveFailures, 1);
  console.log('  PASS damage consumes temporary HP before current HP');
}

{
  const result = apply({ type: 'heal', amount: 99 }, {
    ...baseState,
    currentHp: 0,
    deathSaveSuccesses: 2,
    deathSaveFailures: 1,
  });
  assert.equal(result.currentHp, 20);
  assert.equal(result.tempHp, 5);
  assert.equal(result.deathSaveSuccesses, 0);
  assert.equal(result.deathSaveFailures, 0);
  console.log('  PASS healing caps at max HP and clears death saves');
}

{
  assert.equal(apply({ type: 'gainTempHp', amount: 4 }).tempHp, 5);
  assert.equal(apply({ type: 'gainTempHp', amount: 9 }).tempHp, 9);
  console.log('  PASS temporary HP never stacks and keeps the higher value');
}

{
  let state = apply(
    { type: 'recordDeathSave', outcome: 'success' },
    { ...baseState, currentHp: 0 },
  );
  state = apply({ type: 'recordDeathSave', outcome: 'success' }, state);
  state = apply({ type: 'recordDeathSave', outcome: 'criticalSuccess' }, state);
  assert.equal(state.currentHp, 1);
  assert.equal(state.deathSaveSuccesses, 0);
  assert.equal(state.deathSaveFailures, 0);

  state = apply(
    { type: 'recordDeathSave', outcome: 'criticalFailure' },
    { ...baseState, currentHp: 0 },
  );
  assert.equal(state.deathSaveFailures, 2);
  state = apply({ type: 'recordDeathSave', outcome: 'failure' }, state);
  assert.equal(state.deathSaveFailures, 3);
  console.log('  PASS death saves implement critical success and double failure');
}

{
  let state = apply({ type: 'spendSpellSlot', pool: 'regular', level: 1 });
  assert.deepEqual(state.spellSlotsUsed, [2, 0]);
  state = apply({ type: 'spendSpellSlot', pool: 'pact' }, state);
  assert.equal(state.pactSlotsUsed, 2);
  assert.throws(
    () => apply({ type: 'spendSpellSlot', pool: 'pact' }, state),
    /no pact spell slots remaining/i,
  );
  console.log('  PASS regular and pact spell slots remain independent');
}

{
  const result = apply({ type: 'spendHitDie', healing: 6 });
  assert.equal(result.hitDiceUsed, 3);
  assert.equal(result.currentHp, 18);
  assert.throws(
    () => apply({ type: 'spendHitDie', healing: 1 }, { ...baseState, hitDiceUsed: 5 }),
    /no hit dice remaining/i,
  );
  console.log('  PASS hit-die spending heals and consumes one die');
}

{
  const result = apply({ type: 'shortRest' });
  assert.equal(result.pactSlotsUsed, 0);
  assert.equal(result.featureResources['second-wind']?.used, 0);
  assert.equal(result.featureResources['arcane-recovery']?.used, 1);
  assert.deepEqual(result.spellSlotsUsed, [1, 0]);
  console.log('  PASS short rest restores pact slots and short-rest resources only');
}

{
  const result = apply({ type: 'longRest' }, {
    ...baseState,
    currentHp: 1,
    tempHp: 8,
    deathSaveFailures: 2,
    spellSlotsUsed: [4, 2],
    pactSlotsUsed: 2,
    hitDiceUsed: 5,
  });
  assert.equal(result.currentHp, 20);
  assert.equal(result.tempHp, 0);
  assert.equal(result.deathSaveFailures, 0);
  assert.deepEqual(result.spellSlotsUsed, [0, 0]);
  assert.equal(result.pactSlotsUsed, 0);
  assert.equal(result.hitDiceUsed, 3, 'long rest restores half total hit dice');
  assert.equal(result.featureResources['arcane-recovery']?.used, 0);
  console.log('  PASS long rest restores all long-rest state and half the hit dice');
}

assert.throws(() => apply({ type: 'takeDamage', amount: 0 }), /positive integer/i);
assert.throws(() => apply({ type: 'spendSpellSlot', pool: 'regular', level: 3 }), /invalid spell slot level/i);
assert.throws(
  () => apply({ type: 'recordDeathSave', outcome: 'success' }),
  /only be recorded at 0 hp/i,
);
console.log('  PASS invalid commands fail before producing state');

{
  let state = apply({ type: 'recordDeathSave', outcome: 'success' }, {
    ...baseState, currentHp: 0, tempHp: 0, deathSaveSuccesses: 2,
  });
  assert.equal(state.lifeStatus, 'stable');
  assert.equal(state.deathSaveSuccesses, 0);
  assert.throws(() => apply({ type: 'recordDeathSave', outcome: 'success' }, state), /dying/i);
  state = apply({ type: 'takeDamage', amount: 1, critical: true }, state);
  assert.equal(state.lifeStatus, 'dying');
  assert.equal(state.deathSaveFailures, 2);
  state = apply({ type: 'recordDeathSave', outcome: 'failure' }, state);
  assert.equal(state.lifeStatus, 'dead');
  assert.throws(() => apply({ type: 'heal', amount: 5 }, state), /dead/i);
  assert.throws(() => apply({ type: 'longRest' }, state), /dead/i);
  state = apply({ type: 'revive', hitPoints: 1 }, state);
  assert.equal(state.lifeStatus, 'alive');
  assert.equal(state.currentHp, 1);
  assert.equal(state.deathSaveFailures, 0);
  console.log('  PASS stable and dead states persist and require legal transitions');
}
{
  const dead = apply({ type: 'takeDamage', amount: 32 }, { ...baseState, tempHp: 0 });
  assert.equal(dead.lifeStatus, 'dead', '12 HP + 20 max HP is the exact instant-death threshold');
  assert.equal(apply({ type: 'takeDamage', amount: 31 }, { ...baseState, tempHp: 0 }).lifeStatus, 'dying');
  assert.throws(() => apply({ type: 'longRest' }, { ...baseState, currentHp: 0 }), /1 hp/i);
  assert.equal(apply({ type: 'gainTempHp', amount: 2, replace: true }).tempHp, 2);
  assert.equal(apply({ type: 'clearTempHp' }).tempHp, 0);
  console.log('  PASS massive damage, rest eligibility and temporary HP replacement');
}

{
  const result = apply({ type: 'takeDamage', amount: 1, critical: true }, {
    ...baseState, currentHp: 0, lifeStatus: 'stable',
  });
  assert.equal(result.tempHp, 4);
  assert.equal(result.deathSaveFailures, 2);
  assert.equal(result.lifeStatus, 'dying');
  console.log('  PASS damage at 0 HP breaks stability even when temporary HP absorbs it');
}

{
  const stable = { ...baseState, currentHp: 0, lifeStatus: 'stable' as const };
  const noHealing = apply({ type: 'spendHitDie', healing: 0 }, stable);
  assert.equal(noHealing.currentHp, 0);
  assert.equal(noHealing.hitDiceUsed, 3);
  assert.equal(noHealing.lifeStatus, 'stable');
  const healed = apply({ type: 'spendHitDie', healing: 2 }, stable);
  assert.equal(healed.currentHp, 2);
  assert.equal(healed.lifeStatus, 'alive');
  console.log('  PASS eligible short-rest hit dice allow 0 HP and zero healing; only long rest requires positive HP');
}
