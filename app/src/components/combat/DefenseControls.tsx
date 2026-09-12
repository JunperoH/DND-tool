import { cannotAct } from '../../../shared/conditions';
import { useEffect, useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { classLevel, combatAbilityModifier, parseCombatJson } from '../../../shared/combat-character';
import { defenseProfiles, returnedMissileWeapon, type DefenseAbility, type DefenseSelection } from '../../../shared/defensive-combat';
import { api, type EquipmentSummary } from '../../lib/api';
import { DamageModifiers, type DamageOptions } from './DamageModifiers';
import { WeaponActionControls } from './WeaponActionControls';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
export function DefenseControls({ ability, character, zh, busy, onAction }: Props & { ability: DefenseAbility }) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const reaction = defenseProfiles[ability].category === 'reaction';
  const deflect = ability === 'deflect-missiles';
  const [amount, setAmount] = useState('');
  const [roll, setRoll] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [catchMissile, setCatch] = useState(false);
  const [save, setSave] = useState<'passed' | 'failed'>('failed');
  const [critical, setCritical] = useState(false);
  const [options, setOptions] = useState<DamageOptions>({ damageType: deflect ? 'piercing' : reaction ? 'bludgeoning' : undefined });
  const resolution = useCombatResolution(character, busy, onAction);
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  const invalid = !amount.trim() || !Number.isInteger(Number(amount)) || Number(amount) < 1 || Number(amount) > 100000
    || (deflect && Boolean(roll.trim()) && (!Number.isInteger(Number(roll)) || Number(roll) < 1 || Number(roll) > 10));
  const disabled = busy || (reaction && cannotAct(character, combat)) || invalid || !confirmed || character.life_status === 'dead' || (reaction && (combat.classState.reactionUsed || (character.current_hp ?? 0) <= 0));
  const common = { ...options, amount: Number(amount), critical, relentless: options.relentless ?? true };
  const selection: DefenseSelection = ability === 'deflect-missiles' ? { ...common, ability, rangedWeaponHit: true, roll: roll.trim() ? Number(roll) : undefined, catchMissile }
    : ability === 'slow-fall' ? { ...common, ability, falling: true } : { ...common, ability, dexteritySaveForHalf: true, save };
  return <div className="min-w-0 space-y-2 text-sm" data-testid={`class-controls-${ability}`}>
    <p>{deflect ? l(`减伤 1d10 ${combatAbilityModifier(character, 'dex') + classLevel(character, 'monk') >= 0 ? '+' : ''}${combatAbilityModifier(character, 'dex') + classLevel(character, 'monk')}；拨挡不消耗气。`, `Reduce by 1d10 ${combatAbilityModifier(character, 'dex') + classLevel(character, 'monk') >= 0 ? '+' : ''}${combatAbilityModifier(character, 'dex') + classLevel(character, 'monk')}; no ki to deflect.`)
      : reaction ? l(`减免最多 ${5 * classLevel(character, 'monk')} 点坠落伤害。`, `Reduce falling damage by up to ${5 * classLevel(character, 'monk')}.`)
        : l('被动：敏捷豁免成功免伤，失败减半，不消耗反应。', 'Passive: no damage on a successful DEX save, half on failure; no reaction cost.')}</p>
    <label className="block space-y-1"><span>{l('减免前伤害（尚未扣血）', 'Damage before reductions (not yet applied)')}</span><input className={combatInput} type="number" min={1} max={100000} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
    {deflect && <><label className="block space-y-1"><span>{l('拨挡 d10（留空自动掷骰）', 'Deflect d10 (blank to roll)')}</span><input className={combatInput} type="number" min={1} max={10} value={roll} onChange={(e) => setRoll(e.target.value)} /></label>
      <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={catchMissile} onChange={(e) => setCatch(e.target.checked)} /><span>{l('飞弹能单手接住，且我有一只空手；减至 0 时接住', 'The missile fits in one hand and I have a free hand; catch if reduced to 0')}</span></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} /><span>{l('本次来袭是暴击', 'Incoming attack is a critical hit')}</span></label></>}
    {!reaction && <label className="block space-y-1"><span>{l('敏捷豁免结果', 'DEX save result')}</span><select className={combatInput} aria-label={l('敏捷豁免结果', 'DEX save result')} value={save} onChange={(e) => setSave(e.target.value as typeof save)}><option value="failed">{l('失败 · 半伤', 'Failed · half damage')}</option><option value="passed">{l('成功 · 免伤', 'Passed · no damage')}</option></select></label>}
    <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{deflect ? l('本次被远程武器攻击命中，反应可用', 'Hit by a ranged weapon attack; reaction available') : reaction ? l('本次是坠落伤害，反应可用', 'This is falling damage; reaction available') : l('本次效果是敏捷豁免成功时伤害减半', 'This effect allows a DEX save for half damage')}</span></label>
    <DamageModifiers character={character} zh={zh} options={options} onChange={setOptions} showDefenses={false} />
    {reaction && combat.classState.reactionUsed && <p>{l('反应已用，自己回合开始时恢复。', 'Reaction used; refreshes at the start of your turn.')}</p>}
    <button className={combatPrimary} data-testid="resolve-class-action" disabled={disabled} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void resolution.run(selection); }}>{l('减伤并结算生命', 'Reduce damage & apply HP')}</button>
    {event && <p role="status" className="text-[#355a50]">{zh ? event.summary : event.summaryEn}</p>}
    {resolution.error && <p role="alert">{l('未结算，请检查伤害、反应与条件。', 'Not resolved; check damage, reaction and conditions.')}</p>}
    {deflect && combat.classState.monk.missile && <ReturnMissileControls key={combat.classState.monk.missile.id} character={character} zh={zh} busy={busy} onAction={onAction} />}
  </div>;
}

function ReturnMissileControls({ character, zh, busy, onAction }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const missile = readCombatState(character.combat_state_json).classState.monk.missile!;
  const resolution = useCombatResolution(character, busy, onAction);
  const [weapons, setWeapons] = useState<EquipmentSummary[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [weaponId, setWeaponId] = useState(missile.weaponId ?? '');
  useEffect(() => {
    let active = true;
    api.getEquipment('weapon').then((items) => { if (active) setWeapons(items.filter((item) => { try { returnedMissileWeapon(item); return true; } catch { return false; } })); })
      .catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, []);
  const weapon = weapons.find((item) => item.id === (missile.weaponId ?? weaponId));
  const returned = weapon ? returnedMissileWeapon(weapon) : undefined;
  const ki = parseCombatJson<Record<string, { used: number; max: number }>>(character.feature_resources_json, {})['rule:monk:ki'];
  return <div className="space-y-2 rounded-lg border border-[#bdcfc6] bg-[#f3f6f3] p-3" data-testid="return-missile">
    <h4 className="font-semibold">{l('已接住飞弹', 'Missile caught')}{missile.damageId ? l(' · 反射已结算', ' · Return resolved') : ''}</h4>
    <p>{l(`气 ${(ki?.max ?? 0) - (ki?.used ?? 0)}/${ki?.max ?? 0} · ${missile.weaponId ? '本次反射已扣 1 气' : '反射时扣 1 气'} · 射程 20／60 尺`, `Ki ${(ki?.max ?? 0) - (ki?.used ?? 0)}/${ki?.max ?? 0} · ${missile.weaponId ? '1 ki already spent for this return' : '1 ki to return'} · Range 20/60 ft`)}</p>
    <p>{l('现在结算反射；执行其他战斗操作或推进回合会结束本次机会。超过 20 尺时按长射程处理劣势。', 'Resolve now; another combat action or turn change ends this opportunity. Beyond 20 ft, apply long-range disadvantage.')}</p>
    <label className="block space-y-1"><span>{l('接住的投掷武器／弹药来源', 'Caught thrown weapon / ammunition source')}</span><select className={combatInput} aria-label={l('接住的投掷武器／弹药来源', 'Caught thrown weapon / ammunition source')} value={missile.weaponId ?? weaponId} disabled={busy || Boolean(missile.weaponId)} onChange={(e) => setWeaponId(e.target.value)}><option value="">{l('选择原来袭武器', 'Choose incoming weapon')}</option>{weapons.map((item) => <option key={item.id} value={item.id}>{zh ? returnedMissileWeapon(item).name_zh : returnedMissileWeapon(item).name_en}</option>)}</select></label>
    {returned && <WeaponActionControls key={returned.id} action={{ id: `returned:${missile.id}`, name: returned.name_zh || returned.name_en, nameEn: returned.name_en,
      sourceType: 'weapon', sourceId: returned.id, category: 'reaction', range: '20/60', description: '', descriptionEn: '', parts: [], beams: 1, weapon: returned,
    }} character={character} zh={zh} busy={busy} onAction={onAction} missile={missile} />}
    {loadFailed && <p role="alert">{l('投射物列表未加载，请刷新后重试。', 'Missile list did not load; refresh to retry.')}</p>}
    <button className={combatButton} disabled={busy} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'return-missile', missileId: missile.id, kind: 'keep', options: {} }); }}>{missile.weaponId ? l('结束本次反应', 'Finish reaction') : l('不反射，结束反应', 'Keep missile & finish reaction')}</button>
    {resolution.error && <p role="alert">{l('更新未完成，请重试。', 'Update failed. Retry.')}</p>}
  </div>;
}
