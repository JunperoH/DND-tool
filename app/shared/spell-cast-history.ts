import type { SpellCastRecord } from './spell-cast-state.js';
import type { CombatState } from './combat.js';
import type { CharacterRecord } from './character-document.js';

export function rememberSpellCast(character: CharacterRecord, combat: CombatState, receipt: SpellCastRecord) {
  let recent = 0;
  combat.classState.spellCasts = [receipt, ...combat.classState.spellCasts].filter(cast => {
    const door = cast.dimensionDoor;
    if (door?.companionPending && (door.casterCharacterId === undefined || door.casterCharacterId === character.id)) return true;
    return recent++ < 20;
  });
}
