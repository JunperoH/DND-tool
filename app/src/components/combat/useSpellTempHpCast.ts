import { useState } from 'react';
import { castTempHpKinds, type tempHpCastChoiceSchema } from '../../../shared/temp-hp-state';

export function useSpellTempHpCast(spellId: string | undefined, twinned: boolean) {
  const kind = spellId ? castTempHpKinds[spellId] : undefined;
  const [draft, setDraft] = useState<ReturnType<typeof tempHpCastChoiceSchema.parse>>({});
  const needsTarget = !twinned && (kind === 'turn' || kind === 'enhancement' && draft.enhancement === 'bear');
  const blocked = (kind === 'form' && !draft.form) || (kind === 'enhancement' && !draft.enhancement) || (needsTarget && !draft.target);
  const choice = kind && kind !== 'automatic' ? { ...draft, target: needsTarget ? draft.target : undefined } : undefined;
  return { kind, draft, setDraft, needsTarget, blocked, choice };
}
