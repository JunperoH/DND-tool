import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { blessingAmount } from '../../../shared/warlock-blessing';
import { readCombatState } from '../../../shared/combat';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';

export function WarlockBlessingControls({character, zh, busy, onAction}: {
  character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en, amount = blessingAmount(character);
  const [target, setTarget] = useState(''), [confirmed, setConfirmed] = useState(false);
  const [choice, setChoice] = useState<'keep' | 'replace'>('replace');
  const resolution = useCombatResolution(character, busy, onAction);
  return <section data-testid="warlock-blessing" className="min-w-0 space-y-2 text-sm">
    <p>{l(`无需动作或次数。你将敌对生物降至 0 HP 时，获得 ${amount} 临时生命（邪术师等级＋魅力修正，至少 1）。`, `No action or limited uses. When you reduce a hostile creature to 0 HP, gain ${amount} temporary HP (warlock level + Charisma modifier, minimum 1).`)}</p>
    <label className="block">{l('被你击倒的敌对生物', 'Hostile creature you reduced to 0 HP')}<input className={combatInput} data-testid="blessing-target" maxLength={100} value={target} onChange={e => {setTarget(e.target.value);setConfirmed(false);}} /></label>
    <label className="flex min-h-11 items-start gap-2"><input className="mt-1 shrink-0" type="checkbox" data-testid="blessing-confirm" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/><span>{l('确认是我将该敌对生物的生命降至 0。', 'I confirm that I reduced this hostile creature to 0 HP.')}</span></label>
    <label className="block">{l('临时生命处理', 'Temporary HP choice')}<select className={combatInput} data-testid="blessing-choice" value={choice} onChange={e => setChoice(e.target.value as 'keep' | 'replace')}>
      <option value="replace">{l(`替换：${character.temp_hp} → ${amount}`, `Replace: ${character.temp_hp} → ${amount}`)}</option>
      <option value="keep">{l(`保留现有 ${character.temp_hp}，放弃新值`, `Keep current ${character.temp_hp}; decline the new amount`)}</option>
    </select></label>
    <p>{l('临时生命不叠加、不恢复实际生命，也不会使昏迷中的角色苏醒。', 'Temporary HP does not stack, restore actual HP, or wake an unconscious character.')}</p>
    <button className={combatPrimary} data-testid="blessing-apply" disabled={busy || !confirmed || !target.trim() || character.life_status === 'dead'} onClick={async e => {
      if (e.detail < 2 && await resolution.run({ability:'dark-ones-blessing',target:target.trim(),reducedHostileCreatureToZero:true,temporaryHp:choice})) {setConfirmed(false);setTarget('');}
    }}>{l('记录触发并处理临时生命', 'Record trigger and resolve temporary HP')}</button>
    {readCombatState(character.combat_state_json).classState.events.filter(e => e.nameEn === "Dark One's Blessing").slice(0, 3).map(e => <p key={e.id} data-testid="blessing-receipt" className="break-words rounded border border-border p-2">{zh ? e.summary : e.summaryEn}</p>)}
    {resolution.error && <p role="alert">{l('操作未保存，请核对特性、等级和最新角色状态。', 'Not saved; check the feature, level and current character state.')}</p>}
  </section>;
}
