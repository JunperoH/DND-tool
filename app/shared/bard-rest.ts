import type { CharacterRecord } from './character-document.js';
import type { CombatState, RollRecord } from './combat.js';
import { classLevel, hasCombatFeature } from './combat-character.js';
import { activeConditions, cannotAct } from './conditions.js';
import { applyCharacterRuntimeAction, CharacterRuntimeError, type CharacterRuntimeState, type CharacterRuntimeAction } from './character-runtime.js';

export function hasSongOfRest(character: CharacterRecord) {
  return hasCombatFeature(character, 'bard', 2, 'song-of-rest-d6', 'song-of-rest-d8', 'song-of-rest-d10', 'song-of-rest-d12');
}
export function songOfRestDie(character: CharacterRecord) {
  const level = classLevel(character, 'bard');
  return level >= 17 ? 12 : level >= 13 ? 10 : level >= 9 ? 8 : 6;
}
export function recordSongOfRest(character: CharacterRecord, combat: CombatState, target: string, id: string,
  manual: number | undefined, die: (sides: number) => number) {
  const sides = songOfRestDie(character); const roll = manual ?? die(sides);
  if (!Number.isInteger(roll) || roll < 1 || roll > sides) throw new CharacterRuntimeError('Invalid Song of Rest die');
  const record: RollRecord = { id, name: `休憩曲 · ${target}`, nameEn: `Song of Rest · ${target}`, at: new Date().toISOString(), kind: 'damage', purpose: 'healing',
    formula: `1d${sides}`, total: roll, manual: manual !== undefined, mode: 'normal', critical: false,
    rows: [{ name: '额外治疗', nameEn: 'Extra healing', damageType: 'healing', dice: [roll], bonus: 0, total: roll }] };
  combat.history = [record, ...combat.history].slice(0, 20);
  return roll;
}
/** Hit Dice are spent before the existing rest confirmation. Track actual
 * healing in that window, consume it at rest completion, never replay it at
 * another rest. Other combat activity closes the window. */
export function resolveBardRest(character: CharacterRecord, before: CharacterRuntimeState, after: CharacterRuntimeState,
  combat: CombatState, action: CharacterRuntimeAction, die: (sides: number) => number) {
  const bard = combat.classState.bard;
  if (action.type === 'spendHitDie') {
    bard.hitDiceHealed ||= after.currentHp > before.currentHp;
    bard.shortRestReady = false;
  } else if (action.type === 'shortRest') {
    const healed = bard.hitDiceHealed;
    bard.hitDiceHealed = false; bard.shortRestReady = true; bard.restTargets = [];
    if (action.songOfRest) {
      if (!hasSongOfRest(character) || !healed || cannotAct(character, combat) || activeConditions(character, combat).has('deafened')) throw new CharacterRuntimeError('Song of Rest requires audible performance and Hit Dice healing during this short rest');
      const id = crypto.randomUUID();
      const roll = recordSongOfRest(character, combat, character.name, id, action.songOfRest.roll, die);
      after = applyCharacterRuntimeAction(after, { type: 'heal', amount: roll });
      bard.restTargets.push(character.name.trim().toLowerCase());
      combat.classState.events = [{ id, name: '休憩曲', nameEn: 'Song of Rest', at: new Date().toISOString(),
        summary: `短休完成，休憩曲额外治疗 ${roll}（实际恢复 ${after.currentHp - before.currentHp} HP）`,
        summaryEn: `Short rest completed; Song of Rest rolled ${roll} (${after.currentHp - before.currentHp} HP restored)` }, ...combat.classState.events].slice(0, 20);
    }
  } else if (action.type === 'longRest' || action.type === 'takeDamage' || action.type === 'spendSpellSlot') {
    bard.hitDiceHealed = false; bard.shortRestReady = false; bard.restTargets = [];
  }
  return after;
}
