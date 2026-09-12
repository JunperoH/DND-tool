import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { naturalDamage } from '../../../shared/natural-dice';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary, combatFocusSpacing } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
type Venom = ReturnType<typeof readCombatState>['classState']['druid']['venom'][number];
export function DruidRiderResults(props: Props) {
  const venom = readCombatState(props.character.combat_state_json).classState.druid.venom;
  if (!venom.length) return null;
  return <section className={`min-w-0 space-y-3 rounded-lg border border-[#c9c2b8] bg-[#fffdfa] p-4 ${combatFocusSpacing}`} data-testid="venom-results"><h3 className="font-semibold">{props.zh ? '形态攻击 · 毒素豁免与伤害' : 'Form attacks · venom saves and damage'}</h3>{venom.map(rider => <VenomResult key={rider.id} {...props} rider={rider} />)}</section>;
}
function VenomResult({ character, zh, busy, onAction, rider }: Props & { rider: Venom }) {
  const l = (cn: string, en: string) => zh ? cn : en, resolution = useCombatResolution(character, busy, onAction);
  const [outcome, setOutcome] = useState<'' | 'passed' | 'failed'>(''), [physical, setPhysical] = useState(''), [resistant, setResistant] = useState(false), [vulnerable, setVulnerable] = useState(false), [immune, setImmune] = useState(false), [zero, setZero] = useState(false);
  const dice = physical.trim() ? physical.trim().split(/[\s,，]+/).map(Number) : undefined, values = naturalDamage(rider.formula), prevented = outcome === 'passed' && !rider.half;
  const valid = prevented || !dice || (dice.length === values.count && dice.every(n => Number.isInteger(n) && n >= 1 && n <= values.sides));
  return <div className="space-y-2 border-t border-[#d6d0c7] pt-3 text-sm" data-testid="venom-result">
    <p className="break-words font-semibold">{rider.target} · {zh ? rider.name : rider.nameEn}</p>
    <p>{l('体质豁免', 'CON save')} DC {rider.dc} · {rider.formula} {l('毒素', 'poison')} · {rider.half ? l('成功减半', 'Half on success') : l('成功免伤', 'None on success')}</p>
    {!rider.result ? <>
      <select className={`${combatInput} w-full`} aria-label={l('毒素豁免结果', 'Venom save outcome')} value={outcome} onChange={e => setOutcome(e.target.value as typeof outcome)}><option value="">{l('选择目标实际豁免结果', 'Choose the target’s save result')}</option><option value="failed">{l('失败', 'Failed')}</option><option value="passed">{l('成功', 'Passed')}</option></select>
      {!prevented && <input className={`${combatInput} w-full`} aria-label={l('毒素实体骰', 'Physical venom dice')} placeholder={l(`${rider.formula} 原始骰点；留空自动`, `${rider.formula} raw dice; blank to roll`)} value={physical} onChange={e => setPhysical(e.target.value)} />}
      <div className="flex flex-wrap gap-3">{([[resistant, setResistant, '抗性', 'Resistance'], [vulnerable, setVulnerable, '易伤', 'Vulnerability'], [immune, setImmune, '免疫', 'Immunity']] as const).map(([checked, set, cn, en]) => <label className="flex min-h-11 items-center gap-2" key={String(en)}><input type="checkbox" checked={checked} onChange={e => set(e.target.checked)} />{l(cn, en)}</label>)}</div>
      <button className={combatPrimary} data-testid="roll-venom" disabled={busy || !outcome || !valid} onClick={() => outcome && void resolution.run({ ability: 'wild-shape-venom', id: rider.id, outcome, rolls: prevented ? undefined : dice, resistant, vulnerable, immune })}>{prevented ? l('记录豁免免伤', 'Record no damage') : l('结算毒伤', 'Resolve venom damage')}</button>
    </> : <>
      <p data-testid="venom-damage">{l('原始毒伤', 'Rolled poison')} {rider.result.rolled} → {l('实际', 'Adjusted')} <strong>{rider.result.damage}</strong></p>
      {rider.zero && rider.result.damage > 0 && !rider.applied && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={zero} onChange={e => setZero(e.target.checked)} />{l('本次毒伤使目标降至 0 生命', 'This poison reduced the target to 0 HP')}</label>}
      <button className={combatButton} data-testid="apply-venom" disabled={busy || rider.applied} onClick={() => void resolution.run({ ability: 'wild-shape-venom-applied', id: rider.id, reducedToZero: zero })}>{rider.applied ? l('目标伤害已落实', 'Target damage applied') : l('已在目标记录落实伤害', 'Confirm damage on the target')}</button>
      {rider.reducedToZero && <p>{l('目标稳定；中毒持续 1 小时，期间麻痹，即使恢复生命也不立即结束。', 'The target is stable, poisoned for 1 hour and paralyzed while poisoned this way, even after regaining HP.')}</p>}
    </>}
    <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'close-wild-shape-venom', id: rider.id })}>{l('关闭毒素记录', 'Close venom record')}</button>
    {resolution.error && <p role="alert">{l('毒素结果未保存，请检查骰点或刷新角色后重试。', 'Venom result was not saved. Check the dice or refresh the character and retry.')}</p>}
  </div>;
}
