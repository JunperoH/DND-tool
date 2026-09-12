import { relentlessThreshold, reconcileDruidBattle } from './druid-battle-state.js';
import type { CharacterRecord } from './character-document.js';
import { readCombatState, type CombatState, type RollRecord } from './combat.js';
import { revertWildShapeLife, type CharacterRuntimeAction, type CharacterRuntimeState } from './character-runtime.js';
import { activeConditions, cannotAct } from './conditions.js';
import { reconcileNaturalTargets } from './druid-hit-effects.js';
import { reconcileDruidSpecials } from './druid-special-effects.js';
import { reconcileDruidTraits, advanceDruidTraitTime } from './druid-trait-state.js';
import {loadPolymorphRuntime,syncPolymorphRuntime} from './polymorph-storage.js';

/** Reconstitute active vitals from the form while keeping current stored base-body values separate. */
export function loadDruidRuntime(character: CharacterRecord, base: CharacterRuntimeState): CharacterRuntimeState {
  const shape = readCombatState(character.combat_state_json).classState.druid.shape;
  if (!shape || base.lifeStatus === 'dead') return loadPolymorphRuntime(character,base);
  const { maxHp, currentHp, lifeStatus, deathSaveSuccesses, deathSaveFailures, hitDiceTotal, hitDiceUsed, hitDicePools, constitutionModifier } = base;
  return loadPolymorphRuntime(character,{ ...base, maxHp: shape.form.maxHp, currentHp: shape.currentHp, lifeStatus: 'alive', deathSaveSuccesses: 0, deathSaveFailures: 0,
    hitDiceTotal: shape.form.hitDice.count, hitDiceUsed: shape.hitDiceUsed,
    hitDicePools: { [`wild-shape:${shape.form.id}`]: { die: shape.form.hitDice.sides, total: shape.form.hitDice.count, used: shape.hitDiceUsed } },
    constitutionModifier: Math.floor((shape.form.abilityScores.con - 10) / 2),
    wildShape: { formId: shape.form.id, remainingSeconds: shape.remainingSeconds, ...(relentlessThreshold(shape.form.id) ? { relentlessUsed: shape.relentlessUsed } : {}),
      original: { maxHp, currentHp, lifeStatus, deathSaveSuccesses, deathSaveFailures, hitDiceTotal, hitDiceUsed, hitDicePools, constitutionModifier } },
  });
}

export function syncDruidRuntime(combat: CombatState, runtime: CharacterRuntimeState) {
  runtime=syncPolymorphRuntime(combat,runtime);
  if (!runtime.wildShape) combat.classState.druid.shape = null;
  const action = combat.classState.attacks.action;
  for (const strike of action?.strikes ?? []) {
    if (strike.formSource && strike.formSource.shapeId !== combat.classState.druid.shape?.id && !strike.damageId) {
      strike.damageId = strike.attackId ?? action!.id;
      strike.outcome = 'skipped';
    }
  }
  if (action && !action.expired && action.strikes.every(strike => strike.damageId)) combat.classState.attacks.completedAction = true;
  combat.classState.druid.singleAttacks = combat.classState.druid.singleAttacks.filter(attack => {
    if (attack.damageId) return true;
    if (attack.turn !== combat.classState.turn) return false;
    if (attack.payment?.kind !== 'action') return true;
    const strike = action?.strikes[attack.payment.index];
    return action?.id === attack.payment.id && !action.expired && strike?.attackId === attack.attackId && !strike.damageId;
  });
  reconcileDruidTraits(combat);
  reconcileDruidBattle(combat);
  if (!runtime.wildShape) { combat.classState.druid.shape = null; combat.classState.druid.sequence = null; combat.classState.druid.singleAttacks = []; reconcileNaturalTargets(combat); reconcileDruidSpecials(combat); return; }
  const shape = combat.classState.druid.shape;
  if (!shape || shape.form.id !== runtime.wildShape.formId) throw new Error('Active form and life pool do not match');
  shape.relentlessUsed = runtime.wildShape.relentlessUsed ?? false;
  shape.currentHp = runtime.currentHp; shape.hitDiceUsed = runtime.hitDiceUsed;
  shape.remainingSeconds = runtime.wildShape.remainingSeconds;
  combat.classState.druid.singleAttacks = combat.classState.druid.singleAttacks.filter(attack => attack.shapeId === shape.id);
  reconcileNaturalTargets(combat);
  reconcileDruidSpecials(combat);
}

/** Unconsciousness ends the form; other incapacitating conditions alone do not. */
export function reconcileDruidLife(character: CharacterRecord, combat: CombatState, current: CharacterRuntimeState) {
  syncDruidRuntime(combat, current);
  const conditions = activeConditions({ ...character, current_hp: current.currentHp, life_status: current.lifeStatus }, combat);
  if(current.polymorph){
    // Unconsciousness ends the underlying Wild Shape, but does not end Polymorph at positive HP.
    if(conditions.has('unconscious')&&current.polymorph.original.wildShape){
      const runtime=structuredClone(current);
      runtime.polymorph!.original=structuredClone(current.polymorph.original.wildShape.original);
      syncDruidRuntime(combat,runtime);return runtime;
    }
    return current;
  }
  if (cannotAct({ ...character, current_hp: current.currentHp, life_status: current.lifeStatus }, combat)) {
    combat.classState.druid.singleAttacks = combat.classState.druid.singleAttacks.filter(attack => attack.damageId);
    combat.classState.druid.sequence = null;
    reconcileDruidBattle(combat, true);
  }
  reconcileNaturalTargets(combat, cannotAct({ ...character, current_hp: current.currentHp, life_status: current.lifeStatus }, combat));
  reconcileDruidSpecials(combat, cannotAct({ ...character, current_hp: current.currentHp, life_status: current.lifeStatus }, combat));
  if (!current.wildShape || !conditions.has('unconscious')) return current;
  const runtime = revertWildShapeLife(current);
  syncDruidRuntime(combat, runtime);
  return runtime;
}

export function druidLifeChange(before: CharacterRuntimeState, after: CharacterRuntimeState) {
  if (!before.wildShape) return { summary: `生命 ${before.currentHp} → ${after.currentHp}`, summaryEn: `HP ${before.currentHp} → ${after.currentHp}` };
  if (after.wildShape?.relentlessUsed && !before.wildShape.relentlessUsed) return { summary: '坚韧：形态保持 1 点生命；短休或长休恢复', summaryEn: 'Relentless: form stays at 1 HP; recharges after a short or long rest' };
  return after.wildShape
    ? { summary: `形态生命 ${before.currentHp} → ${after.currentHp}；本体生命 ${after.wildShape.original.currentHp}`, summaryEn: `Form HP ${before.currentHp} → ${after.currentHp}; original HP ${after.wildShape.original.currentHp}` }
    : { summary: `形态结束；本体生命 ${before.wildShape.original.currentHp} → ${after.currentHp}`, summaryEn: `Form ended; original HP ${before.wildShape.original.currentHp} → ${after.currentHp}` };
}

/** Runtime controls use the same active life pool as class actions and leave a readable receipt. */
export function recordDruidRuntime(combat: CombatState, before: CharacterRuntimeState, after: CharacterRuntimeState, action: CharacterRuntimeAction, id: string) {
  if (action.type === 'shortRest' || action.type === 'longRest') {
    const druid = combat.classState.druid;
    druid.weaponHits = [];
    advanceDruidTraitTime(combat, action.type === 'shortRest' ? 3600 : 28800);
    for (const ink of druid.inkClouds) ink.dashUsed = true;
    druid.singleAttacks = []; druid.sequence = null; druid.fireEntries = []; druid.rampage = null; druid.rampageHits = [];
    // A rest closes attack opportunities even when the form survives and the turn number is unchanged.
    for (const target of druid.targets) {
      if (target.bonus && !target.bonus.damageId) {
        target.bonus.eligible = false; target.bonus.damageId = id; target.bonus.outcome = 'miss';
      }
    }
    if (after.wildShape && druid.shape) druid.shape.spentActions = {};
  }
  if (!before.wildShape || !['takeDamage', 'heal', 'spendHitDie', 'shortRest', 'longRest'].includes(action.type)) return;
  const names: Record<string, [string, string]> = { takeDamage: ['形态受伤', 'Form damage'], heal: ['形态治疗', 'Form healing'],
    spendHitDie: ['形态生命骰', 'Form Hit Die'], shortRest: ['短休', 'Short rest'], longRest: ['长休', 'Long rest'] };
  const [name, nameEn] = names[action.type];
  const change = druidLifeChange(before, after), at = new Date().toISOString();
  const amount = 'amount' in action ? `${action.amount}；` : '';
  combat.classState.events = [{ id, name, nameEn, at, summary: amount + change.summary, summaryEn: amount + change.summaryEn }, ...combat.classState.events].slice(0, 20);
  if (action.type === 'spendHitDie' && 'classId' in action) {
    const bonus = before.constitutionModifier ?? 0, total = Math.max(0, action.roll + bonus), die = before.hitDicePools![action.classId].die;
    combat.history = [{ id, name, nameEn, at, kind: 'damage', purpose: 'healing', mode: 'normal', manual: true, critical: false,
      formula: `1d${die} ${bonus >= 0 ? '+' : '-'} ${Math.abs(bonus)}`, total, rows: [{ name, nameEn, damageType: 'healing', dice: [action.roll], bonus, total }] } satisfies RollRecord, ...combat.history].slice(0, 20);
  }
}
