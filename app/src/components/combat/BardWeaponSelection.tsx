import type { CharacterRecord } from '../../../shared/character-document';
import type { DicePreset } from '../../../shared/combat';
import { MASTER_FLOURISH } from '../../../shared/bard-weapons';
import { hasCombatFeature } from '../../../shared/combat-character';
import { combatInput } from './styles';

export function BardWeaponSelection({ character, zh, options, setOptions, target, setTarget, attackAction, setAttackAction, nearby, setNearby, move, setMove, attackActionLocked }: {
  character: CharacterRecord; zh: boolean; options: NonNullable<DicePreset['weaponOptions']>; setOptions: (options: NonNullable<DicePreset['weaponOptions']>) => void;
  target: string; setTarget: (value: string) => void; attackAction: boolean; setAttackAction: (value: boolean) => void;
  attackActionLocked?: boolean;
  nearby: string; setNearby: (value: string) => void; move: boolean; setMove: (value: boolean) => void;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  if (!options.flourish && !options.psychic) return null;
  return <div className="space-y-2 rounded-md border border-[#d6d0c7] p-3 text-sm" data-testid="bard-weapon-selection">
    <label className="block space-y-1"><span>{l('学院附伤目标', 'College damage target')}</span><input className={combatInput} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} /></label>
    {options.flourish && <><select className={combatInput} aria-label={l('剑舞方式', 'Flourish option')} value={options.flourish.kind} onChange={(e) => { setOptions({ ...options, flourish: { ...options.flourish!, kind: e.target.value as 'defensive' | 'slashing' | 'mobile' } }); setNearby(''); setMove(false); }}><option value="defensive">{l('防御剑舞 · AC 加值', 'Defensive · AC bonus')}</option><option value="slashing">{l('挥砍剑舞 · 附近目标', 'Slashing · nearby targets')}</option><option value="mobile">{l('机动剑舞 · 推离与移动', 'Mobile · push and move')}</option></select>
      {hasCombatFeature(character, 'bard', 14, MASTER_FLOURISH) && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={options.flourish.master} onChange={(e) => setOptions({ ...options, flourish: { ...options.flourish!, master: e.target.checked } })} /><span>{l('大师剑舞：使用 d6，不消耗激励', 'Master’s Flourish: d6 without inspiration cost')}</span></label>}
      <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={attackAction} disabled={attackActionLocked} onChange={(e) => setAttackAction(e.target.checked)} /><span>{l('这是自己回合攻击动作中的一击', 'This strike is part of the Attack action on my turn')}</span></label>
      {options.flourish.kind === 'slashing' && <label className="block space-y-1"><span>{l('其他目标（均可见、在自身 5 尺内；逗号分隔，可留空）', 'Other visible targets within 5 ft of you (comma separated, optional)')}</span><input className={combatInput} maxLength={2000} value={nearby} onChange={(e) => setNearby(e.target.value)} /></label>}
      {options.flourish.kind === 'mobile' && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} /><span>{l('立即消耗反应，移动不超过步行速度，至目标 5 尺内的空位', 'Immediately spend reaction to move up to walking speed to an empty space within 5 ft of target')}</span></label>}
      <p>{l('暴击额外伤害只给主目标；AC、推离距离与其他目标伤害使用第一颗剑舞骰。', 'Critical extra damage affects the primary target; AC, push distance and nearby damage use the first Flourish die.')}</p>
    </>}
  </div>;
}

