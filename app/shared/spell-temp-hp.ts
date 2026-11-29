import type { CharacterRecord } from './character-document.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';
import type { CombatState } from './combat.js';
import { spellCastingSaveDC } from './spell-save-rules.js';
import { combatAbilityModifier } from './combat-character.js';
import type { SpellCastRecord } from './spell-cast-state.js';
import { castTempHpKinds, type tempHpCastChoiceSchema, type SpellTempHp, type SpellTempHpSelection } from './temp-hp-state.js';
import type { z } from 'zod';

type CastChoice = z.infer<typeof tempHpCastChoiceSchema>;

function grant(record: SpellTempHp, runtime: CharacterRuntimeState) {
  record.status = 'applied';
  return {
    ...applyCharacterRuntimeAction(runtime, { type: 'gainTempHp', amount: record.amount, replace: true }),
    tempHpSource: { kind: 'spell' as const, id: record.castId, spellId: record.spellId },
  };
}

function offer(record: SpellTempHp, runtime: CharacterRuntimeState) {
  if (record.amount === 0) { record.status = 'kept'; return runtime; }
  if (runtime.tempHp > 0 && (runtime.tempHpSource?.id !== record.castId || runtime.tempHp >= record.amount)) {
    record.status = runtime.tempHpSource?.id === record.castId ? 'applied' : 'choose';
    return runtime;
  }
  return grant(record, runtime);
}

export function recordSpellTempHp(combat: CombatState, runtime: CharacterRuntimeState, cast: SpellCastRecord, values: Pick<SpellTempHp, 'amount' | 'dice' | 'formula' | 'self' | 'recurring'>) {
  const duration = /(?:up to\s+)?(\d+)\s+(round|minute|hour|day)s?$/i.exec(cast.effective.duration);
  const unitSeconds: Record<string, number> = { round: 6, minute: 60, hour: 3600, day: 86400 };
  const record: SpellTempHp = { ...values, castId: cast.id, spellId: cast.spellId, name: cast.name, nameEn: cast.nameEn,
    seconds: duration ? Number(duration[1]) * unitSeconds[duration[2].toLowerCase()] : null,
    concentration: cast.effective.concentration, status: values.self ? 'waiting' : 'external' };
  const old = (combat.spellTempHp ?? []).filter(entry => entry.castId !== cast.id);
  const protectedRecords = old.filter(entry => entry.castId === runtime.tempHpSource?.id || entry.castId === combat.concentrationCastId);
  combat.spellTempHp = [record, ...protectedRecords, ...old.filter(entry => !protectedRecords.includes(entry))].slice(0, 20);
  return record.self && !record.recurring ? offer(record, runtime) : runtime;
}

export function planSpellTempHp(character: CharacterRecord, combat: CombatState, current: CharacterRuntimeState, cast: SpellCastRecord, choice: CastChoice | undefined, die: (sides: number) => number) {
  const kind = castTempHpKinds[cast.spellId];
  if ((choice?.form && kind !== 'form') || (choice?.enhancement && kind !== 'enhancement') ||
      (choice?.target && kind !== 'turn' && kind !== 'enhancement')) throw new CharacterRuntimeError('This temporary hit point choice does not belong to the spell');
  if (!kind || (kind === 'form' && choice?.form !== 'tree') || (kind === 'enhancement' && choice?.enhancement !== 'bear')) return current;
  const targetsCaster = cast.twinTargets
    ? cast.twinTargets.some(target => target.toLowerCase() === character.name.trim().toLowerCase())
    : choice?.target === 'self';
  const self = kind === 'automatic' || kind === 'form' || targetsCaster;
  if (cast.spellId === 'armor-of-agathys') return recordSpellTempHp(combat, current, cast, { self, amount: 5 * cast.castLevel, dice: [], formula: `5 × ${cast.castLevel}` });
  if (cast.spellId === 'false-life') {
    const dice = [die(4)], bonus = 4 + 5 * (cast.castLevel - 1);
    return recordSpellTempHp(combat, current, cast, { self, amount: dice[0] + bonus, dice, formula: `1d4 + ${bonus}` });
  }
  if (kind === 'enhancement') {
    const dice = [die(6), die(6)];
    return recordSpellTempHp(combat, current, cast, { self, amount: dice[0] + dice[1], dice, formula: '2d6' });
  }
  if (kind === 'turn') {
    const stats = cast.glyphRelease?.caster ?? spellCastingSaveDC(character, cast.castingClass);
    if (!stats) return current;
    const amount = Math.max(0, cast.glyphRelease?.caster.modifier ?? combatAbilityModifier(character, stats.castingAbility));
    return recordSpellTempHp(combat, current, cast, { self, amount, dice: [], formula: String(amount), recurring: true });
  }
  const amount = kind === 'form' ? 10 : 50;
  return recordSpellTempHp(combat, current, cast, { self, amount, dice: [], formula: String(amount) });
}

export function advanceSpellTempHp(combat: CombatState, seconds: number) {
  for (const entry of combat.spellTempHp ?? []) if (entry.seconds !== null) entry.seconds = Math.max(0, entry.seconds - seconds);
}

export function reconcileSpellTempHp(combat: CombatState, current: CharacterRuntimeState) {
  let runtime = current;
  for (const record of combat.spellTempHp ?? []) {
    const ended = record.seconds === 0 || (record.concentration && combat.concentrationCastId !== record.castId);
    if (!ended) continue;
    record.status = 'ended';
    if (runtime.tempHpSource?.kind === 'spell' && runtime.tempHpSource.id === record.castId) runtime = applyCharacterRuntimeAction(runtime, { type: 'clearTempHp' });
  }
  return runtime;
}

export function startHeroismTurn(combat: CombatState, runtime: CharacterRuntimeState) {
  const record = combat.spellTempHp?.find(entry => entry.recurring && entry.self && (!entry.concentration || entry.castId === combat.concentrationCastId) && entry.status !== 'ended' && entry.seconds !== 0);
  return record && runtime.lifeStatus !== 'dead' ? offer(record, runtime) : runtime;
}

export function resolveSpellTempHp(combat: CombatState, current: CharacterRuntimeState, selection: SpellTempHpSelection) {
  const runtime = reconcileSpellTempHp(combat, current);
  const record = combat.spellTempHp?.find(entry => entry.castId === selection.castId);
  if (!record?.self || record.status === 'ended') throw new CharacterRuntimeError('This temporary hit point effect has ended or belongs to another target');
  if (selection.ability === 'spell-temp-hp-choice') {
    if (record.status !== 'choose' || runtime.lifeStatus === 'dead') throw new CharacterRuntimeError('There is no pending temporary hit point choice');
    if (selection.choice === 'replace') return grant(record, runtime);
    record.status = 'kept';
    return runtime;
  }
  if (selection.ability === 'spell-temp-hp-turn') {
    if (!record.recurring || combat.turnMode !== 'manual' || record.status === 'choose' || runtime.lifeStatus === 'dead') throw new CharacterRuntimeError('Confirm only an unresolved Heroism turn in manual combat');
    return startHeroismTurn(combat, runtime);
  }
  if (record.seconds === null || record.seconds === 0) throw new CharacterRuntimeError('This effect has no remaining duration to advance');
  return runtime;
}
