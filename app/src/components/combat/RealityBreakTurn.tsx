import { useState } from 'react';
import type { CharacterAction } from '../../../shared/character-action';
import type { CharacterRecord } from '../../../shared/character-document';
import { readCombatState } from '../../../shared/combat';
import { damageLabels } from '../../../shared/combat-rolls';
import { realityBreakControls } from '../../../shared/spell-reality-break';
import type { SpellSaveSession } from '../../../shared/spell-save-state';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

export function RealityBreakTurn({ session, index, character, zh, busy, onAction }: {
  session: SpellSaveSession; index: number; character: CharacterRecord; zh: boolean; busy: boolean;
  onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, onAction);
  const [destination, setDestination] = useState('');
  const [eligibleSpace, setEligibleSpace] = useState(false);
  const state = realityBreakControls(session, index, readCombatState(character.combat_state_json));
  if (!state) return null;
  const { active, canRoll, turn, outcome, nextTurn, canPlace, canSkipSave } = state;
  return <div className="space-y-2" data-testid="reality-break-turn">
    {active && <p>{l('受影响期间，目标无法执行反应。', 'The affected target cannot take reactions.')}</p>}
    {turn && outcome && <div className="rounded border border-border p-2" data-testid="reality-break-outcome">
      <p className="font-semibold">{l(`目标回合 ${turn.number}`, `Target turn ${turn.number}`)} · d10 = {turn.face} · {outcome.label[zh ? 0 : 1]}</p>
      <p>{outcome.count}d12 {damageLabels[outcome.type][zh ? 0 : 1]} · {outcome.effect[zh ? 0 : 1]}</p>
      {turn.destination && <p>{l('虫洞落点', 'Wormhole destination')} · {turn.destination}</p>}
      {canPlace && <fieldset className="space-y-2" disabled={busy}>
        <label className="block">{l('虫洞落点', 'Wormhole destination')}
          <input className={combatInput} maxLength={120} value={destination} onChange={event => { setDestination(event.target.value); setEligibleSpace(false); }} />
        </label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={eligibleSpace} onChange={event => setEligibleSpace(event.target.checked)} />
          {l('确认落点是可见的空位，且距目标至多 30 尺', 'Confirm the space is visible, unoccupied and within 30 ft of the target')}</label>
        <button type="button" className={combatPrimary} disabled={!destination.trim() || !eligibleSpace} onClick={event => {
          if (event.detail < 2 && eligibleSpace) void resolution.run({ ability: 'spell-reality-break-destination', castId: session.cast.id,
            index, turnId: turn.id, destination: destination.trim(), eligibleSpace: true });
        }}>{l('记录虫洞落点', 'Record wormhole destination')}</button>
      </fieldset>}
    </div>}
    {canRoll && <button type="button" className={combatPrimary} disabled={busy} onClick={event => {
      if (event.detail < 2) void resolution.run({ ability: 'spell-reality-break-turn', castId: session.cast.id, index, number: nextTurn, turnStarted: true });
    }}>{l('目标回合开始 · 掷 d10', 'Target turn starts · Roll d10')}</button>}
    {canSkipSave && turn && <button type="button" className={combatButton} disabled={busy} onClick={event => {
      if (event.detail < 2) void resolution.run({ ability: 'spell-reality-break-skip-save', castId: session.cast.id, index, turnId: turn.id, turnEnded: true });
    }}>{l('回合结束 · 跳过感知豁免', 'End turn · Skip Wisdom save')}</button>}
    {resolution.error && <p role="alert">{l('结果未保存，请刷新后核对。', 'Result not saved. Refresh to verify it.')}</p>}
  </div>;
}
