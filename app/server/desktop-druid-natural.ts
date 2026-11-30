import { z } from 'zod';
import type { CharacterRecord } from '../shared/character-document.js';
import { CharacterRuntimeError } from '../shared/character-runtime.js';
import { DOMAIN_FEATURES, thunderOrLightning } from '../shared/cleric-domain-effects.js';
import { hasCombatFeature } from '../shared/combat-character.js';
import type { CombatState } from '../shared/combat.js';
import { druidRollSchema, naturalActionNames } from '../shared/druid-attacks.js';
import { markAttackForRoll } from '../shared/mark-attack.js';
import { naturalClassDamage, naturalDomainReady, naturalSourceId } from '../shared/natural-class-combat.js';
import { desktopNaturalRanger } from './desktop-spell-ranger.js';

export const desktopNaturalDamageInput = druidRollSchema.pick({
  shapeId: true, actionId: true, singleId: true, sequenceId: true, index: true,
  bonusId: true, creature: true, strengthAttack: true, charge: true,
  classOptions: true, cleric: true,
}).extend({ target: z.string().trim().max(100).default('') });

type NaturalDamageInput = z.infer<typeof desktopNaturalDamageInput>;

function previewStrike(combat: CombatState, input: NaturalDamageInput) {
  const { druid, turn } = combat.classState;
  const references = [input.singleId, input.sequenceId, input.bonusId].filter(Boolean);
  if (references.length > 1 || (input.index !== undefined) !== !!input.sequenceId) {
    throw new CharacterRuntimeError('Choose one current natural attack');
  }
  if (!references.length) return undefined;
  const sequence = druid.sequence;
  const effect = input.bonusId ? druid.targets.find(row => row.id === input.bonusId && row.shapeId === input.shapeId) : undefined;
  const strike = input.singleId
    ? druid.singleAttacks.find(row => row.id === input.singleId && row.shapeId === input.shapeId && row.turn === turn)
    : input.sequenceId
      ? sequence && sequence.shapeId === input.shapeId && sequence.id === input.sequenceId && sequence.turn === turn
        ? sequence.strikes[input.index!] : undefined
      : effect?.bonus?.turn === turn ? effect.bonus : undefined;
  if (!strike || strike.damageId || strike.actionId !== input.actionId ||
      (strike.target && strike.target !== input.target)) {
    throw new CharacterRuntimeError('Choose the original target and the current pending strike');
  }
  return strike;
}

/** Share V4's dice and eligibility planning while leaving the character and rolls untouched. */
export function desktopNaturalDamage(character: CharacterRecord, combat: CombatState, input: NaturalDamageInput) {
  const shape = combat.classState.druid.shape;
  const action = shape?.form.actions.find(row => row.id === input.actionId);
  if (!shape || shape.id !== input.shapeId || !action?.damage.length) {
    throw new CharacterRuntimeError('Choose the current form and a damaging action');
  }
  const strike = previewStrike(combat, input);
  if (combat.classState.polymorph && !strike?.attackId) {
    throw new CharacterRuntimeError('Choose an already recorded attack for a covered form');
  }
  const { creature, charge, strengthAttack } = strike?.hitOptions ?? input;
  const attackId = strike?.attackId;
  const source = naturalSourceId(shape.id, action.id);
  const favored = input.target ? desktopNaturalRanger(character, combat,
    markAttackForRoll(character, combat, input.target, creature, attackId),
    action.damage[0].type as Parameters<typeof desktopNaturalRanger>[3]) : undefined;
  const graves = creature ? combat.classState.cleric.domains.graves.filter(grave =>
    grave.target === input.target && (grave.status === 'active' ||
      (grave.status === 'hit' && grave.self && grave.attackId === attackId &&
        (!grave.attackSourceId || grave.attackSourceId === source)))) : [];

  function preview(critical: boolean) {
    if (strike?.natural === 1 || (strike?.natural === 20 && !critical)) return undefined;
    try {
      const { parts } = naturalClassDamage(character, combat, shape!.form, action!, {
        target: input.target, attackId, creature, charge, strengthAttack,
        classOptions: input.classOptions, critical,
      });
      const canMaximize = hasCombatFeature(character, 'cleric', 2, DOMAIN_FEATURES['destructive-wrath']) &&
        parts.some(part => thunderOrLightning(part) && part.count > 0);
      const allowedTypes = new Set<string>(parts.map(part => part.damageType));
      const types = input.cleric.modifiers.map(part => part.type);
      const ready = (!input.cleric.maximize || canMaximize) &&
        (!input.cleric.graveId || graves.some(grave => grave.id === input.cleric.graveId)) &&
        (input.cleric.graveId || (!types.length && !input.cleric.firstHit)) &&
        new Set(types).size === types.length && types.every(type => allowedTypes.has(type)) &&
        naturalDomainReady(character, combat, input.cleric, source, { target: input.target, creature, attackId });
      return {
        ready: !!ready, canMaximize,
        parts: parts.map(part => ({
          id: part.id, name: part.nameEn === action!.nameEn ? naturalActionNames[action!.nameEn] ?? part.name : part.name,
          nameEn: part.nameEn, damageType: part.damageType, die: part.die, bonus: part.bonus,
          count: part.count * (critical && part.critical ? 2 : 1),
          maximized: !!input.cleric.maximize && canMaximize && thunderOrLightning(part) && part.count > 0,
        })),
      };
    } catch (error) {
      if (!(error instanceof CharacterRuntimeError)) throw error;
      return { ready: false, canMaximize: false, parts: [] };
    }
  }

  return { favored, graves, normal: preview(false), critical: preview(true) };
}
