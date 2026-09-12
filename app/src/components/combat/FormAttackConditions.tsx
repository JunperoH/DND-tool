import type { WildShapeForm } from '../../../shared/wild-shape-form-schema';
import { formHasTrait, type FormTarget } from '../../../shared/druid-battle-state';
import { combatInput } from './styles';

export function FormAttackConditions({ form, value, onChange, zh, melee, disabled = false, showTarget = true }: {
  form: WildShapeForm; value: FormTarget; onChange: (value: FormTarget) => void; zh: boolean; melee: boolean; disabled?: boolean; showTarget?: boolean;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  return <fieldset disabled={disabled} className="min-w-0 space-y-2 text-sm" data-testid="form-attack-conditions">
    {showTarget && <label className="block">{l('本次攻击目标', 'Target for this attack')}<input className={combatInput} maxLength={100} value={value.target} onChange={e => onChange({ ...value, target: e.target.value, packTactics: false, bloodFrenzy: false })} /></label>}
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={value.creature} onChange={e => onChange({ ...value, creature: e.target.checked, packTactics: false, bloodFrenzy: false })} />{l('目标是生物', 'Target is a creature')}</label>
    {formHasTrait(form, 'Pack Tactics') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={value.packTactics} disabled={!value.creature} onChange={e => onChange({ ...value, packTactics: e.target.checked })} />{l('集群战术：目标旁 5 尺内有未失能盟友', 'Pack Tactics: a non-incapacitated ally is within 5 ft. of the target')}</label>}
    {formHasTrait(form, 'Blood Frenzy') && melee && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={value.bloodFrenzy} disabled={!value.creature} onChange={e => onChange({ ...value, bloodFrenzy: e.target.checked })} />{l('嗜血：此生物当前未满生命', 'Blood Frenzy: this creature is below full HP')}</label>}
    {formHasTrait(form, 'Siege Monster') && !value.creature && <p>{l('攻城：物件／建筑伤害翻倍，包含固定加值。', 'Siege Monster: double damage to objects and structures, including flat bonuses.')}</p>}
    {formHasTrait(form, 'Rampage') && melee && <p>{l('命中生物的伤害可在形态行动中触发狂暴冲杀。', 'Damage from a melee hit on a creature can trigger Rampage in form actions.')}</p>}
  </fieldset>;
}
