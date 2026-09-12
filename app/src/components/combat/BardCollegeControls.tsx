import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState, type DicePreset } from '../../../shared/combat';
import { BLADE_FLOURISH, PSYCHIC_BLADES, bardCombatStats, type BardWeaponAbility } from '../../../shared/bard-weapons';
import { type BardCollegeAbility } from '../../../shared/bard-colleges';
import { bardDie } from '../../../shared/bard-combat';
import { hasCombatFeature, parseCombatJson } from '../../../shared/combat-character';
import { cannotAct } from '../../../shared/conditions';
import { buildCombatActions } from '../../lib/combat-presets';
import { WeaponActionControls } from './WeaponActionControls';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
export function BardWeaponControls({ ability, ...props }: Props & { ability: BardWeaponAbility }) {
  const { character, zh, busy, onAction } = props;
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const weapons = buildCombatActions(character).filter((action) => action.weapon && (ability !== 'blade-flourish' || action.weapon.id !== 'unarmed-strike'));
  const [weaponId, setWeaponId] = useState('');
  const weapon = weapons.find((entry) => entry.sourceId === (weaponId || weapons[0]?.sourceId));
  const resolution = useCombatResolution(character, busy, onAction);
  const initialOptions: DicePreset['weaponOptions'] = { mode: 'normal', critical: false, sneak: false, allyNearby: false, stunning: false,
    psychic: ability === 'psychic-blades', ...(ability === 'blade-flourish' ? { flourish: { kind: 'defensive', master: false } } : {}) };
  return <div className="space-y-2 text-sm" data-testid={`class-controls-${ability}`}>
    {ability === 'blade-flourish' ? <><p>{l('开始攻击动作时速度 +10 尺；命中后每回合可使用一次剑舞。下方随武器伤害一起结算。', 'Gain +10 ft speed when starting the Attack action; use one Flourish per turn on a hit. Resolve with weapon damage below.')}</p><button className={combatButton} disabled={busy || cannotAct(character, combat) || !combat.classState.ownTurn || combat.classState.bard.flourishSpeed} onClick={() => void resolution.run({ ability: 'swords-attack-action', attackAction: true })}>{l('开始攻击动作 · 速度 +10 尺', 'Start Attack action · speed +10 ft')}</button></>
      : <p>{l('心灵之刃随本击伤害结算，消耗 1 次激励；仅自己的回合、每轮一次，暴击翻倍伤害骰。', 'Resolve Psychic Blades with this hit, spending 1 inspiration use; once per round on your turn. Criticals double its damage dice.')}</p>}
    <select className={combatInput} aria-label={l('学院攻击武器', 'College attack weapon')} value={weapon?.sourceId ?? ''} onChange={(e) => setWeaponId(e.target.value)}>{!weapons.length && <option value="">{l('没有可用武器', 'No available weapon')}</option>}{weapons.map((entry) => <option key={entry.id} value={entry.sourceId}>{zh ? entry.name : entry.nameEn}</option>)}</select>
    {weapon && <WeaponActionControls key={weapon.id} action={weapon} {...props} initialOptions={initialOptions} />}
    {resolution.error && <p role="alert">{l('未开始攻击动作，请检查回合与状态。', 'Attack action not started; check turn and conditions.')}</p>}
  </div>;
}

export function BardCollegeControls({ ability, character, zh, busy, onAction }: Props & { ability: BardCollegeAbility }) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const [target, setTarget] = useState(''); const [confirmed, setConfirmed] = useState(false); const [roll, setRoll] = useState('');
  const resolution = useCombatResolution(character, busy, onAction);
  const infectious = ability === 'infectious-inspiration';
  const resource = parseCombatJson<Record<string, { used: number; max: number }>>(character.feature_resources_json, {})[infectious ? 'rule:bard:infectious-inspiration' : 'rule:bard:bardic-inspiration'];
  const left = (resource?.max ?? 0) - (resource?.used ?? 0); const sides = bardDie(character);
  const manual = roll.trim() ? Number(roll) : undefined;
  const trigger = combat.classState.bard.infectious;
  const disabled = busy || cannotAct(character, combat) || !target.trim() || !confirmed || left <= 0
    || (infectious ? !trigger || combat.classState.reactionUsed || target.trim().toLowerCase() === trigger.target.toLowerCase() || target.trim().toLowerCase() === character.name.trim().toLowerCase() || combat.classState.bard.grants.some((entry) => entry.target.toLowerCase() === target.trim().toLowerCase())
      : !combat.classState.ownTurn || (manual !== undefined && (!Number.isInteger(manual) || manual < 1 || manual > sides)));
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  return <div className="space-y-2 text-sm" data-testid={`class-controls-${ability}`}>
    <p>{infectious ? l(`启悟传播 ${left}/${resource?.max ?? 0} · 长休恢复 · 消耗反应，不消耗诗人激励`, `Infectious Inspiration ${left}/${resource?.max ?? 0} · long rest recovery · uses a reaction, no Bardic Inspiration cost`) : l(`激励 ${left}/${resource?.max ?? 0} · d${sides} · 以附赠动作削减目标下次豁免`, `Inspiration ${left}/${resource?.max ?? 0} · d${sides} · bonus action penalizes the target's next save`)}</p>
    {infectious && <p>{trigger ? l(`${trigger.target} 使用激励成功，现在可传播给另一生物。执行其他操作会结束本次反应时机。`, `${trigger.target} succeeded using inspiration; inspire a different creature now. Another action ends this opportunity.`) : l('在侧栏登记目标使用激励成功后，可以触发这次反应。', 'Record a target’s successful inspiration outcome in the sidebar to trigger this reaction.')}</p>}
    <label className="block space-y-1"><span>{l('目标名称', 'Target name')}</span><input className={combatInput} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} /></label>
    {!infectious && <label className="block space-y-1"><span>{l('激励实体骰点（留空自动掷骰）', 'Physical inspiration die (blank to roll)')}</span><input className={combatInput} type="number" min={1} max={sides} value={roll} onChange={(e) => setRoll(e.target.value)} /></label>}
    <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{infectious ? l('成功目标在 60 尺内；新目标也在 60 尺内、能听见我且没有激励骰', 'Successful target is within 60 ft; the new target is within 60 ft, can hear me and has no inspiration die') : l('目标在 60 尺内，且我能看见它', 'Target is within 60 ft and I can see it')}</span></label>
    <button className={combatPrimary} disabled={disabled} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void resolution.run(infectious ? { ability, triggerId: trigger?.id ?? '', target, eligibleTargets: true } : { ability, target, visibleWithin60: true, roll: manual }).then((ok) => { if (ok) { setTarget(''); setConfirmed(false); } }); }}>{infectious ? l('以反应传播激励', 'Spread inspiration as a reaction') : l('掷骰并施加扰神之词', 'Roll & apply Unsettling Words')}</button>
    {infectious && trigger && <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-infectious' })}>{l('放弃本次传播', 'Decline this opportunity')}</button>}
    {event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}{resolution.error && <p role="alert">{l('未结算，请检查次数、目标与反应时机。', 'Not resolved; check uses, target and reaction timing.')}</p>}
  </div>;
}

function UnsettledTarget({ effect, ...props }: Props & { effect: ReturnType<typeof readCombatState>['classState']['bard']['unsettled'][number] }) {
  const { character, zh, busy, onAction } = props; const l = (cn: string, en: string) => zh ? cn : en;
  const [base, setBase] = useState(''); const resolution = useCombatResolution(character, busy, onAction);
  const total = Number(base);
  return <div className="space-y-2 border-t border-[#d6d0c7] pt-2" data-testid="unsettled-target"><strong>{effect.target} · {l('下次豁免', 'Next save')} −{effect.penalty}</strong><label className="block"><span>{l('目标豁免合计（尚未减值）', 'Target save total (before penalty)')}</span><input className={combatInput} type="number" value={base} onChange={(e) => setBase(e.target.value)} /></label><div className="flex flex-wrap gap-2"><button className={combatPrimary} disabled={busy || !base.trim() || !Number.isInteger(total) || total < -1000 || total > 100000} onClick={() => void resolution.run({ ability: 'unsettling-save', effectId: effect.id, base: total })}>{l('应用减值并结束', 'Apply penalty & end')}</button><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-unsettling', effectId: effect.id })}>{l('已在桌上处理', 'Resolved at table')}</button></div>{resolution.error && <p role="alert">{l('未结算，请检查当前效果。', 'Not resolved; check the current effect.')}</p>}</div>;
}
export function BardCollegeEffects(props: Props) {
  const { character, zh } = props; const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json); const state = combat.classState.bard;
  const stats = bardCombatStats(character, combat); const last = state.lastFlourish;
  const hasCollege = hasCombatFeature(character, 'bard', 3, BLADE_FLOURISH, PSYCHIC_BLADES);
  const event = combat.classState.events.find((entry) => entry.nameEn === 'Unsettling Words');
  if (!hasCollege && !state.unsettled.length && !state.infectious && !event) return null;
  return <section className="space-y-2 rounded-lg border border-[#c9c2b8] bg-[#fffdfa] p-4 text-sm" data-testid="bard-college-effects"><h3 className="font-semibold">{l('学院战斗效果', 'College combat effects')}</h3>
    {state.flourishAc > 0 && <p>{l(`防御剑舞 AC +${state.flourishAc}，当前 AC ${stats.armorClass ?? '—'}；自己下回合开始结束。`, `Defensive Flourish AC +${state.flourishAc}; current AC ${stats.armorClass ?? '—'} until your next turn starts.`)}</p>}
    {state.flourishSpeed && <p>{l(`剑舞步行速度 +10 尺，当前 ${stats.speed ?? '—'} 尺；本回合结束到期。`, `Flourish walking speed +10 ft; current ${stats.speed ?? '—'} ft until this turn ends.`)}</p>}
    {state.psychicUsed && <p>{l('本轮心灵之刃已使用；同轮额外回合不恢复。', 'Psychic Blades used this round; an extra turn in the same round does not reset it.')}</p>}
    {last?.kind === 'slashing' && <p>{l(`挥砍其他目标：${last.nearby.join('、') || '无'}，各受 ${last.roll} 伤害。`, `Other Slashing targets: ${last.nearby.join(', ') || 'none'}, ${last.roll} damage each.`)}</p>}
    {last?.kind === 'mobile' && <p>{l(`${last.target} 可推离最多 ${5 + last.roll} 尺${last.moved ? '；已消耗反应移动。' : '。'}`, `${last.target} may be pushed up to ${5 + last.roll} ft${last.moved ? '; reaction spent to move.' : '.'}`)}</p>}
    {state.unsettled.length > 0 && <p>{l('扰神之词在自己下回合开始时到期；只作用于目标下一次豁免。', 'Unsettling Words expires at your next turn’s start; applies only to the target’s next save.')}</p>}
    {state.unsettled.map((effect) => <UnsettledTarget key={effect.id} effect={effect} {...props} />)}
    {event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}
    {state.infectious && <p>{l(`${state.infectious.target} 激励成功；现在可在启悟传播行使用反应。`, `${state.infectious.target} succeeded with inspiration; use the Infectious Inspiration row to react now.`)}</p>}
  </section>;
}
