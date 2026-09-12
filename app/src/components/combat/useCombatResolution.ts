import { useRef, useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { ClassCombatCommand, ClassCombatSelection } from '../../../shared/class-combat';

export function useCombatResolution(character: CharacterRecord, busy: boolean, onAction: (action: CharacterAction) => Promise<boolean>) {
  const retry = useRef<ClassCombatCommand | null>(null);
  const lock = useRef(false);
  const [error, setError] = useState(false);
  const [lastId, setLastId] = useState('');
  async function run(selection: ClassCombatSelection) {
    if (busy || lock.current || !character.revision) return false;
    lock.current = true; setError(false);
    if (!retry.current || JSON.stringify(retry.current.selection) !== JSON.stringify(selection)) retry.current = {
      type: 'resolveClassAction', expectedRevision: character.revision, requestId: crypto.randomUUID(), selection,
    };
    try {
      if (await onAction(retry.current)) { setLastId(retry.current.requestId); retry.current = null; return true; }
      else setError(true);
    } catch { setError(true); }
    finally { lock.current = false; }
    return false;
  }
  return { run, error, lastId };
}
