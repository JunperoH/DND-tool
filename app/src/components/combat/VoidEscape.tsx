import { useState } from 'react';
import type { CharacterAction } from '../../../shared/character-action';
import type { CharacterRecord } from '../../../shared/character-document';
import { readCombatState } from '../../../shared/combat';
import { isSpellAreaActive } from '../../../shared/spell-cast-state';
import type { SpellSaveSession } from '../../../shared/spell-save-state';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';

type Mode = 'normal' | 'advantage' | 'disadvantage';

export function VoidEscape({ session, index, character, zh, busy, onAction }: {
  session: SpellSaveSession; index: number; character: CharacterRecord; zh: boolean; busy: boolean;
  onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, onAction);
  const [helper, setHelper] = useState('');
  const [mode, setMode] = useState<Mode>('normal');
  const [modifier, setModifier] = useState('0');
  const [confirmed, setConfirmed] = useState(false);
  const target = session.targets[index];
  const last = target.voidEscape;
  const bonus = Number(modifier);
  const ready = confirmed && modifier.trim() !== '' && Number.isInteger(bonus) && Math.abs(bonus) <= 100;
  const active = isSpellAreaActive(session, readCombatState(character.combat_state_json));
  return <div className="space-y-2" data-testid="ravenous-void-escape">
    {last && <p>{last.helper} · {l('力量检定', 'Strength check')} {last.total} / DC {session.profile.dc} · {last.passed ? l('解除束缚', 'Restraint removed') : l('仍受束缚', 'Still restrained')}</p>}
    {active && <details>
      <summary className="v3-disclosure">{l('挣脱束缚 · 力量检定', 'Escape restraint · Strength check')}</summary>
      <fieldset className="space-y-2" disabled={busy}>
        <p>{l('目标受球体束缚时，可由自己或能触及它的生物花费一个动作检定。', 'A creature restrained by the sphere can use its action to escape, or a creature within reach can use its action to help.')}</p>
        <label className="block">{l('协助者（目标自行挣脱时留空）', 'Helper (leave blank if the target acts)')}
          <input className={combatInput} value={helper} maxLength={100} onChange={e => { setHelper(e.target.value); setConfirmed(false); }} />
        </label>
        <label className="block">{l('掷骰方式', 'Roll mode')}
          <select className={combatInput} value={mode} onChange={e => setMode(e.target.value as Mode)}>
            <option value="normal">{l('普通', 'Normal')}</option>
            <option value="advantage">{l('优势', 'Advantage')}</option>
            <option value="disadvantage">{l('劣势', 'Disadvantage')}</option>
          </select>
        </label>
        <label className="block">{l('力量检定加值', 'Strength check modifier')}
          <input className={combatInput} type="number" min={-100} max={100} value={modifier} onChange={e => setModifier(e.target.value)} />
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          {l('确认目标受球体束缚，检定者符合条件并使用了动作', 'Confirm the target is restrained by the sphere and the eligible creature used its action')}
        </label>
        <button type="button" className={combatPrimary} disabled={!ready} onClick={e => {
          if (e.detail < 2 && ready) void resolution.run({ ability: 'spell-void-escape', castId: session.cast.id,
            index, attempt: (last?.attempt ?? 0) + 1, helper, actionConfirmed: true, mode, bonus });
        }}>{l('掷力量检定', 'Roll Strength check')} · DC {session.profile.dc}</button>
        {resolution.error && <p role="alert">{l('检定未保存，请刷新后核对结果。', 'Check not saved. Refresh to verify the result.')}</p>}
      </fieldset>
    </details>}
  </div>;
}
