import type { SpellCastRecord } from './spell-cast-state.js';
import type { CombatState } from './combat.js';
import type { CharacterRecord } from './character-document.js';
import { CharacterRuntimeError } from './character-runtime.js';

export function rememberSpellCast(character: CharacterRecord, combat: CombatState, receipt: SpellCastRecord) {
  const casts = combat.classState.spellCasts;
  const pending = casts.filter(cast => cast.dimensionDoor?.companionPending &&
    (cast.dimensionDoor.casterCharacterId === undefined || cast.dimensionDoor.casterCharacterId === character.id));
  if (pending.length >= 20) throw new CharacterRuntimeError('Resolve pending Dimension Door companions before recording more casts');
  const other = casts.filter(cast => !pending.includes(cast)).slice(0, 19 - pending.length);
  const keep = new Set([...pending, ...other].map(cast => cast.id));
  combat.classState.spellCasts = [receipt, ...casts.filter(cast => keep.has(cast.id))];
}
