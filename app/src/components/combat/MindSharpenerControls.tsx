import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { pendingConcentrationCheck } from '../../../shared/concentration-checks';
import { mindSharpenerIssue, wornMindSharpeners } from '../../../shared/mind-sharpener';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';
type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};

export function MindSharpenerControls({character, zh, busy, onAction}: Props) {
  const combat = readCombatState(character.combat_state_json), check = pendingConcentrationCheck(combat);
  const resolution = useCombatResolution(character, busy, onAction), l = (cn: string, en: string) => zh ? cn : en;
  const worn = wornMindSharpeners(character, combat);
  return <div data-testid="mind-sharpener-controls" className="min-w-0 space-y-2 rounded border border-border p-2 text-sm">
    <p>{l('思维砥石：法术专注豁免失败后，消耗反应与 1 充能改为成功。', 'Mind Sharpener: after a failed spell concentration save, spend your reaction and 1 charge to succeed instead.')}</p>
    {!worn.length && <p>{l('需要穿戴仍有效的思维砥石盔甲或长袍。', 'Wear armor or robes bearing an active Mind Sharpener infusion.')}</p>}
    {worn.map(item => {
      const issue = check ? mindSharpenerIssue(character, combat, check, item.id) : 'failed-save';
      const reasons: Record<string, string> = {spell: l('仅用于维持法术专注。', 'Only for maintaining concentration on a spell.'), 'failed-save': l('等待本次法术专注豁免失败。', 'Requires a current failed spell concentration save.'), incapacitated: l('当前无法使用反应。', 'Cannot take a reaction.'), reaction: l('反应已用。', 'Reaction already spent.'), timing: l('本次掷骰时没有记录有效穿戴，不能事后补穿。', 'This item was not recorded as worn for this roll; equipping it afterwards does not qualify.'), equipment: l('该物品当前未有效穿戴。', 'This item is not currently worn.'), charges: l('充能耗尽，黎明恢复 1d4。', 'Charges exhausted; regain 1d4 at dawn.')};
      return <div key={item.id}>
        <p>{zh ? item.name : item.nameEn} · {item.charges ?? 0}/4 {l('充能', 'charges')}</p>
        {check?.status === 'decision' && <button data-testid="use-mind-sharpener" className={combatPrimary} disabled={busy || !!issue} onClick={event => {if (event.detail < 2) void resolution.run({ability: 'mind-sharpener', checkId: check.id, resultId: check.result!.id, infusionId: item.id, stillResolving: true});}}>{l('消耗反应与 1 充能，专注成功', 'Spend reaction + 1 charge; succeed')}</button>}
        {issue && <p className="text-muted-foreground">{reasons[issue]}</p>}
      </div>;
    })}
    {resolution.error && <p role="alert">{l('未提交，请核对当前结果、装备、反应和充能。', 'Not submitted; check current result, equipment, reaction and charges.')}</p>}
  </div>;
}

export function InfusionDawnControls({character, zh, busy, onAction}: Props) {
  const state = readCombatState(character.combat_state_json).classState.artificer.infusions;
  const items = state.items.filter(item => item.kind === 'mind-sharpener'), spent = items.filter(item => (item.charges ?? 0) < 4);
  const [confirmed, setConfirmed] = useState(false), [manual, setManual] = useState(false), [rolls, setRolls] = useState<Record<string, string>>({});
  const resolution = useCombatResolution(character, busy, onAction), l = (cn: string, en: string) => zh ? cn : en;
  if (!items.length) return null;
  const valid = !manual || spent.every(item => /^[1-4]$/.test(rolls[item.id] ?? ''));
  return <div data-testid="infusion-dawn" className="space-y-2 rounded border border-border p-3">
    <p>{l('思维砥石黎明恢复：每件物品恢复 1d4 已用充能，上限 4。短休或长休不会自动恢复。', 'Mind Sharpener dawn recovery: regain 1d4 expended charges per item, up to 4. Short and long rests do not recover them automatically.')}</p>
    <label className="flex min-h-11 items-center gap-2"><input data-testid="dawn-manual" type="checkbox" checked={manual} disabled={busy} onChange={e => setManual(e.target.checked)}/>{l('录入实体 d4', 'Enter physical d4')}</label>
    {manual && spent.map(item => <label className="block" key={item.id}>{zh ? item.name : item.nameEn}<input data-testid="dawn-die" className={combatInput} inputMode="numeric" value={rolls[item.id] ?? ''} disabled={busy} onChange={e => setRolls({...rolls, [item.id]: e.target.value})}/></label>)}
    <label className="flex min-h-11 items-center gap-2"><input data-testid="dawn-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/>{l('游戏内已到下一次尚未记录的黎明', 'The next unrecorded dawn has arrived in game')}</label>
    <button data-testid="dawn-submit" className={combatPrimary} disabled={busy || !confirmed || !valid} onClick={async event => {
      if (event.detail > 1) return;
      if (await resolution.run({ability: 'infusion-dawn', expectedDawn: state.dawn, nextDawn: true, rolls: manual ? spent.map(item => ({infusionId: item.id, roll: Number(rolls[item.id])})) : undefined})) setConfirmed(false);
    }}>{l('记录黎明并恢复充能', 'Record dawn and recover charges')}</button>
    {resolution.error && <p role="alert">{l('未提交，请核对当前黎明记录和 d4。', 'Not submitted; check current dawn and d4 values.')}</p>}
  </div>;
}
