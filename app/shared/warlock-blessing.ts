import { z } from 'zod';
import type { CharacterRecord } from './character-document.js';
import { classLevel, combatAbilityModifier, hasCombatFeature } from './combat-character.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState } from './character-runtime.js';

export const BLESSING_FEATURES = ['dark-ones-blessing', 'fiend--dark-one-blessing--lvl1'];
export const blessingSelectionSchema = z.object({
  ability: z.literal('dark-ones-blessing'), target: z.string().trim().min(1).max(100),
  reducedHostileCreatureToZero: z.literal(true), temporaryHp: z.enum(['keep', 'replace']),
});
export function ownsWarlockBlessing(character: CharacterRecord) {
  const subclass = character.classes.find(c => c.class_id === 'warlock')?.subclass_id ?? character.subclass_id;
  return subclass === 'fiend' && hasCombatFeature(character, 'warlock', 1, ...BLESSING_FEATURES);
}
export function blessingAmount(character: CharacterRecord) {
  return Math.max(1, classLevel(character, 'warlock') + combatAbilityModifier(character, 'cha'));
}
/** The tabletop trigger is confirmed explicitly; temporary HP never heals or stacks. */
export function resolveWarlockBlessing(character: CharacterRecord, current: CharacterRuntimeState,
  selection: z.infer<typeof blessingSelectionSchema>) {
  if (!ownsWarlockBlessing(character)) throw new CharacterRuntimeError('Dark One\'s Blessing requires its warlock feature');
  if (current.lifeStatus === 'dead') throw new CharacterRuntimeError('A dead character cannot gain this benefit');
  const amount = blessingAmount(character), previous = current.tempHp;
  const runtime = selection.temporaryHp === 'replace'
    ? applyCharacterRuntimeAction(current, {type: 'gainTempHp', amount, replace: true}) : current;
  return {runtime, amount, previous};
}
