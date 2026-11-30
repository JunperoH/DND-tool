import type { CharacterRecord } from '../shared/character-document.js';
import type { CombatState, DicePart } from '../shared/combat.js';
import { combatAbilityModifier, parseCombatJson } from '../shared/combat-character.js';
import { CharacterRuntimeError } from '../shared/character-runtime.js';
import { cannotAct } from '../shared/conditions.js';
import { favoredFoeDie, ownsFavoredFoe, planFavoredFoe } from '../shared/favored-foe.js';
import { FOE_SLAYER } from '../shared/foe-slayer-state.js';
import { ownsFoeSlayer, planFoeSlayer, planFoeSlayerAfter } from '../shared/foe-slayer.js';
import { captureMarkAttack, recordedMarkAttacks } from '../shared/mark-attack.js';
import type { MarkAttackSnapshot } from '../shared/mark-attack-state.js';
import { activeEnemies, enemyLevels } from '../shared/ranger-enemies.js';
import { enemyTypeLabels } from '../shared/ranger-enemy-state.js';
import { FAVORED_FOE_RESOURCE } from '../shared/ranger-feature-choice.js';
import type { SpellRollSession } from '../shared/spell-roll-state.js';

const markChoice = {source: 'mark', beforeEffects: true} as const;

function legal(plan: () => unknown) {
  try {
    plan();
    return true;
  } catch (error) {
    if (error instanceof CharacterRuntimeError) return false;
    throw error;
  }
}

type SlayerWindow = CombatState['classState']['foeSlayerWindows'][number];

function rangerPlan(character: CharacterRecord, combat: CombatState) {
  const state = combat.classState;
  const slayer = ownsFoeSlayer(character) && state.ownTurn && !cannotAct(character, combat) && !state.usedThisTurn.includes(FOE_SLAYER);
  const favored = ownsFavoredFoe(character);
  const enemies = slayer ? activeEnemies(character, combat) : [];
  const markId = state.favoredFoe?.id;
  const markTarget = state.favoredFoe?.target;
  const activeMark = markTarget && slayer && legal(() => planFoeSlayer(character, combat, markChoice,
    captureMarkAttack(character, combat, markTarget, true), 'attack')) ? markTarget : undefined;
  const slayerOptions = {wisdom: combatAbilityModifier(character, 'wis'), types: enemyTypeLabels};
  const attack = slayer && (enemies.length || activeMark) ? {...slayerOptions, enemies, markTarget: activeMark} : undefined;

  function damage(hit: MarkAttackSnapshot, type: DicePart['damageType']) {
    const ownTurnHit = hit.creature && !!hit.target && hit.foe?.ownTurn && hit.foe.turn === state.turn;
    const mark = favored && legal(() => planFavoredFoe(character, combat,
      {mode: 'mark', addDamage: false, replaceConcentration: true}, hit, type));
    const markDamage = mark && legal(() => planFavoredFoe(character, combat,
      {mode: 'mark', addDamage: true, firstHitThisTurn: true, replaceConcentration: true}, hit, type));
    const add = favored && !!markId && legal(() => planFavoredFoe(character, combat,
      {mode: 'damage', markId, addDamage: true, firstHitThisTurn: true}, hit, type));
    const existingSlayer = slayer && legal(() => planFoeSlayer(character, combat, markChoice, hit, 'damage'));
    const newSlayer = slayer && mark && legal(() => planFoeSlayer(character, combat, markChoice, hit, 'damage', true));
    const favoredPlan = mark || add ? {mark, markDamage, add, markId, die: favoredFoeDie(character), concentration: !!combat.concentration} : undefined;
    const slayerPlan = slayer && ownTurnHit && (enemies.length || existingSlayer || newSlayer)
      ? {...slayerOptions, enemies, markTarget: existingSlayer ? hit.target : undefined, newMark: newSlayer} : undefined;
    return favoredPlan || slayerPlan ? {favored: favoredPlan, slayer: slayerPlan} : undefined;
  }

  function after(window: SlayerWindow) {
    if (!slayer || window.closed) return undefined;
    const options = enemies.filter(enemy => window.enemies.some(saved => saved.id === enemy.id)).filter(enemy => {
      const choice = enemy.choice.kind === 'type' ? {type: enemy.choice.type} as const :
        {type: 'humanoid', race: enemy.choice.races[0]} as const;
      return legal(() => planFoeSlayerAfter(character, combat, window.roll.id, {source: 'enemy',
        beforeEffects: true, enemy: {...choice, target: window.attack.target, confirmed: true}}));
    });
    const marked = legal(() => planFoeSlayerAfter(character, combat, window.roll.id, markChoice));
    return options.length || marked ? {...slayerOptions, enemies: options, markTarget: marked ? window.attack.target : undefined,
      rollId: window.roll.id, kind: window.roll.kind, total: window.roll.total} : undefined;
  }
  return {favored, slayer, attack, damage, after};
}

export function desktopNaturalRanger(
  character: CharacterRecord, combat: CombatState, hit: MarkAttackSnapshot, type: DicePart['damageType'],
) {
  return rangerPlan(character, combat).damage(hit, type)?.favored;
}

export function desktopSpellRanger(character: CharacterRecord, combat: CombatState, rolls: SpellRollSession | undefined) {
  if (rolls?.profile.kind !== 'attack') return undefined;
  const plan = rangerPlan(character, combat);
  if (!plan.slayer && !plan.favored) return undefined;
  const firstType = rolls.profile.parts[0].type;
  return {
    attack: plan.attack,
    instances: rolls.instances.map((row, index) => {
      const hit = row.markAttack;
      const damage = hit && row.attack && !row.damage && ['hit', 'critical'].includes(row.outcome) ? plan.damage(hit, firstType) : undefined;
      const windows = plan.slayer ? combat.classState.foeSlayerWindows.flatMap(window => {
        if (window.spell?.castId !== rolls.cast.id || window.spell.index !== index) return [];
        const options = plan.after(window);
        return options ? [options] : [];
      }) : [];
      return {...damage, windows};
    }),
  };
}

export function desktopWeaponRanger(character: CharacterRecord, combat: CombatState) {
  const state = combat.classState;
  const plan = rangerPlan(character, combat);
  const resource = parseCombatJson<Record<string, {max: number; used: number}>>(character.feature_resources_json, {})[FAVORED_FOE_RESOURCE];
  const damage: Record<string, NonNullable<ReturnType<typeof plan.damage>>> = {};
  if (plan.slayer || plan.favored) {
    const settled = new Set(combat.history.flatMap(roll => roll.weaponDamageOf ? [roll.weaponDamageOf] : []));
    for (const [id, attack] of recordedMarkAttacks(combat)) {
      if (attack.foe?.turn !== state.turn || settled.has(id)) continue;
      // Weapon and natural attack riders inherit the real damage type when settled.
      const options = plan.damage(attack, 'bludgeoning');
      if (options) damage[id] = options;
    }
  }
  return {
    enemies: activeEnemies(character, combat), enemyLevels: enemyLevels(character), types: enemyTypeLabels,
    marked: state.favoredFoe, die: favoredFoeDie(character), wisdom: combatAbilityModifier(character, 'wis'),
    uses: resource ? {remaining: Math.max(0, resource.max - resource.used), total: resource.max} : undefined,
    attack: plan.attack, damage,
    slayer: state.foeSlayerWindows.flatMap(window => {
      if (window.attack.foe?.turn !== state.turn) return [];
      const adjustment = window.adjustmentId ? combat.history.find(roll => roll.id === window.adjustmentId) : undefined;
      if (window.closed && !adjustment) return [];
      return [{rollId: window.roll.id, total: window.roll.total, kind: window.roll.kind, target: window.attack.target,
        attackId: window.attackId, weaponId: window.weaponId, spell: window.spell, closed: window.closed, adjustment, options: plan.after(window)}];
    }),
  };
}
