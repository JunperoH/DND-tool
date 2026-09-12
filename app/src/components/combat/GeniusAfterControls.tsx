import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { currentAbilityCheckResult } from '../../../shared/ability-check-state';
import { geniusIssue, geniusLimit, ownsGenius } from '../../../shared/artificer-genius';
import { combatAbilityModifier } from '../../../shared/combat-character';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';

export function GeniusAfterControls({ character, kind, id, zh, busy, onAction }: {
  character: CharacterRecord; kind: 'check' | 'save'; id: string; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const [confirmed, setConfirmed] = useState(false), [visible, setVisible] = useState(false), [distance, setDistance] = useState('30');
  const resolution = useCombatResolution(character, busy, onAction), combat = readCombatState(character.combat_state_json);
  const check = kind === 'check' ? combat.classState.abilityChecks.find(entry => entry.id === id) : undefined;
  const save = kind === 'save' ? combat.history.find(entry => entry.id === id) : undefined;
  const result = check ? currentAbilityCheckResult(check) : save;
  const open = check ? check.geniusOpen && !check.genius : !!save?.geniusSaveWindow?.open && !save.genius;
  if (!ownsGenius(character) || !open || !result) return null;
  const other = check?.subject === 'target', bonus = combatAbilityModifier(character, 'int'), l = (cn: string, en: string) => zh ? cn : en;
  const validTarget = !other || (visible && !!distance.trim() && Number.isFinite(Number(distance)) && Number(distance) >= 0 && Number(distance) <= 30);
  return <div data-testid="genius-after" className="min-w-0 space-y-2 rounded border border-border p-2">
    <p>{l('追加灵光一闪', 'Add Flash of Genius')} · {l('剩余', 'Remaining')} {Math.max(0, geniusLimit(character) - combat.classState.artificer.geniusUsed)}/{geniusLimit(character)}</p>
    <p data-testid="genius-after-preview">{result.total} {bonus < 0 ? '−' : '+'} {Math.abs(bonus)} = {result.total + bonus}</p>
    {other && <><p>{check?.markEvidence?.target}</p><label className="block">{l('目标距离（尺，最多 30）', 'Target distance (feet, at most 30)')}<input data-testid="genius-after-distance" className={combatInput} type="number" min="0" max="30" value={distance} disabled={busy} onChange={e => setDistance(e.target.value)}/></label>
      <label className="flex min-h-11 items-center gap-2"><input data-testid="genius-after-visible" type="checkbox" checked={visible} disabled={busy} onChange={e => setVisible(e.target.checked)}/>{l('我能看见该目标', 'I can see this target')}</label></>}
    <label className="flex min-h-11 items-center gap-2"><input data-testid="genius-after-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/>{l('仍在结算这次检定或豁免，尚未继续后续效果', 'Still resolving this check or save, before continuing its effects')}</label>
    <button data-testid="genius-after-apply" className={combatPrimary} disabled={busy || !confirmed || !validTarget || !!geniusIssue(character, combat)} onClick={e => {
      if (e.detail < 2) void resolution.run({ ability: 'flash-of-genius-after', stillResolving: true,
        source: check ? {kind: 'check', checkId: check.id, resultId: result.id} : {kind: 'save', rollId: id},
        otherTarget: other ? {distance: Number(distance), visible: true} : undefined });
    }}>{l('消耗反应并追加', 'Spend reaction and add')}</button>
    {!!geniusIssue(character, combat) && <p>{l('当前无法使用，请检查意识、反应和次数。', 'Unavailable: check consciousness, reaction and remaining uses.')}</p>}
    {resolution.error && <p role="alert">{l('未提交。结果或可用时机已变化，请检查当前记录。', 'Not submitted. The result or opportunity changed; check the current record.')}</p>}
  </div>;
}
