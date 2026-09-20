import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { DAMAGE_TYPES, readCombatState } from '../../../shared/combat';
import { CLERIC_BATTLE_FEATURES, clericBattleProfiles, type ClericBattleAbility } from '../../../shared/cleric-battle';
import { hasTrackedAttackAction } from '../../../shared/attack-actions';
import { combatAbilityModifier, combatProficiency, hasCombatFeature, parseCombatJson } from '../../../shared/combat-character';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { channelLeft, DOMAIN_FEATURES } from '../../../shared/cleric-domain-effects';
import { buildCombatActions, damageLabels, resolvePreset, type CombatAction } from '../../lib/combat-presets';
import { unarmedStrike, UNARMED_STRIKE } from '../../../shared/martial-arts';
import { useCombatResolution } from './useCombatResolution';
import { WeaponActionControls } from './WeaponActionControls';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
type ReceiptKind = 'storm' | 'sentinel' | 'soul';
const resourceFor = (character: CharacterRecord, ability: string) => parseCombatJson<Record<string, { max: number; used: number }>>(character.feature_resources_json, {})[`rule:cleric:${ability}`];
const remaining = (character: CharacterRecord, ability: string) => { const r = resourceFor(character, ability); return Math.max(0, (r?.max ?? 0) - (r?.used ?? 0)); };
const validNumber = (text: string, min: number, max: number) => !!text.trim() && Number.isInteger(Number(text)) && Number(text) >= min && Number(text) <= max;
type Modifiers = { resistant: boolean; vulnerable: boolean; immune: boolean };
function DamageFlags({ value, onChange, zh }: { value: Modifiers; onChange: (value: Modifiers) => void; zh: boolean }) {
  return <div className="flex flex-wrap gap-x-4">{(['resistant', 'vulnerable', 'immune'] as const).map((key, i) => <label key={key} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="shrink-0" checked={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.checked })} />{(zh ? ['该类型抗性', '该类型易伤', '该类型免疫'] : ['Resistance to this type', 'Vulnerability to this type', 'Immunity to this type'])[i]}</label>)}</div>;
}
function Notice({ resolution, zh }: { resolution: ReturnType<typeof useCombatResolution>; zh: boolean }) {
  return resolution.error ? <p role="alert" className="text-sm text-[#a81f2b]">{zh ? '请检查回合、反应、次数和目标条件；结算失败不会扣费。' : 'Check the turn, reaction, uses and target conditions; failed resolutions spend nothing.'}</p> : null;
}
export function ClericBattleControls(props: Props & { ability: ClericBattleAbility }) {
  if (props.ability === 'war-priest') return <WarPriestControls {...props} />;
  if (props.ability === 'wrath-of-the-storm') return <StormControls {...props} />;
  if (props.ability === 'sentinel-death-door') return <SentinelControls {...props} />;
  return <SoulControls {...props} />;
}
function WarPriestControls(props: Props) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), priest = combat.classState.attacks.priest;
  const base = buildCombatActions(character);
  const choices = [...combat.presets.filter((preset) => preset.sourceType === 'weapon' && !preset.weaponOptions?.offhand && !preset.weaponOptions?.flourish).map((preset) => resolvePreset(preset, base, character)), ...base.filter((action) => action.weapon)];
  if (!choices.some((action) => action.sourceId === UNARMED_STRIKE)) choices.push({ id: `weapon:${UNARMED_STRIKE}`, name: '徒手攻击', nameEn: 'Unarmed Strike', sourceType: 'weapon', sourceId: UNARMED_STRIKE, weapon: unarmedStrike, parts: [], beams: 1, range: '5 feet', category: 'bonus', description: '', descriptionEn: '' });
  const [selected, setSelected] = useState(''), [confirmedTurn, setConfirmedTurn] = useState<number | null>(null);
  const bound = priest?.strike.presetId ? `preset:${priest.strike.presetId}` : priest?.strike.weaponId ? `weapon:${priest.strike.weaponId}` : '';
  const action = choices.find((entry) => entry.id === (bound || selected)) ?? choices.find((entry) => !entry.unavailable);
  const afterAttack = hasTrackedAttackAction(combat) || confirmedTurn === combat.classState.turn;
  const bonusUsed = (combat.turnMode === 'tracked' && combat.classState.twoWeapon) || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus || combat.classState.attacks.bonusUsed;
  const blocked = busy || cannotAct(character, combat) || !combat.classState.ownTurn || !!priest?.expired || (!priest && (!afterAttack || !remaining(character, 'war-priest') || !!bonusUsed));
  return <div className="min-w-0 space-y-2 text-sm" data-testid="cleric-battle-war-priest">
    <p>{l(`战争祭司剩余 ${remaining(character, 'war-priest')} 次；附赠动作，一次武器攻击。`, `${remaining(character, 'war-priest')} War Priest uses left; one weapon attack as a bonus action.`)}</p>
    {!priest && <>{hasTrackedAttackAction(combat) ? <p>{l('已开始本回合的攻击动作。', 'The Attack action has been started this turn.')}</p> : <label className="flex min-h-11 items-start gap-2"><input className="mt-1 shrink-0" type="checkbox" checked={confirmedTurn === combat.classState.turn} onChange={(e) => setConfirmedTurn(e.target.checked ? combat.classState.turn : null)} /><span>{l('本回合已在桌上使用攻击动作，且附赠动作可用（施法动作不算）', 'Used the Attack action at the table this turn; bonus action available (casting a spell does not qualify)')}</span></label>}{bonusUsed && <p>{l('本回合附赠动作已使用。', 'Your bonus action was already used this turn.')}</p>}</>}
    <label className="block space-y-1"><span>{l('战争祭司武器', 'War Priest weapon')}</span><select aria-label={l('战争祭司武器', 'War Priest weapon')} className={combatInput} value={action?.id ?? ''} disabled={!!priest?.strike.weaponId || busy} onChange={(e) => setSelected(e.target.value)}>{choices.map((entry: CombatAction) => <option key={entry.id} value={entry.id}>{zh ? entry.name : entry.nameEn}</option>)}</select></label>
    {priest && <p role="status">{l('本次次数及附赠动作已扣除；命中后的伤害结算不会再次扣除。', 'This use and bonus action are spent; resolving its damage does not spend them again.')}</p>}
    {action && <WeaponActionControls key={action.id} {...props} action={action} busy={!!blocked} warPriest sequence={priest ? { source: 'priest', sequenceId: priest.id, index: 0, strike: priest.strike } : undefined} />}
  </div>;
}
function StormControls(props: Props) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, props.onAction);
  const [target, setTarget] = useState(''), [type, setType] = useState<'lightning' | 'thunder'>('lightning'), [confirmed, setConfirmed] = useState(false);
  const [targetNotCharmer, setTargetNotCharmer] = useState(false);
  const charmed = activeConditions(character, combat).has('charmed');
  const [save, setSave] = useState<'pending' | 'passed' | 'failed'>('pending'), [damage, setDamage] = useState(''), [maximize, setMaximize] = useState(false);
  const [flags, setFlags] = useState<Modifiers>({ resistant: false, vulnerable: false, immune: false });
  const canMax = hasCombatFeature(character, 'cleric', 2, DOMAIN_FEATURES['destructive-wrath']);
  const blocked = busy || cannotAct(character, combat) || combat.classState.reactionUsed || !remaining(character, 'wrath-of-the-storm') || !confirmed || !target.trim() || (charmed && !targetNotCharmer) || (damage !== '' && !validNumber(damage, 2, 16)) || (maximize && (!canMax || !channelLeft(character) || (damage !== '' && Number(damage) !== 16)));
  return <div className="min-w-0 space-y-2 text-sm" data-testid="cleric-battle-wrath-of-the-storm">
    <p>{l(`剩余 ${remaining(character, 'wrath-of-the-storm')} 次 · 反应 · 2d8 · 敏捷 DC ${8 + combatProficiency(character) + combatAbilityModifier(character, 'wis')}`, `${remaining(character, 'wrath-of-the-storm')} uses left · Reaction · 2d8 · DEX DC ${8 + combatProficiency(character) + combatAbilityModifier(character, 'wis')}`)}</p>
    <label className="block space-y-1"><span>{l('风暴狂怒目标', 'Wrath target')}</span><input className={combatInput} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} /></label>
    <label className="block space-y-1"><span>{l('风暴狂怒伤害类型', 'Wrath damage type')}</span><select aria-label={l('风暴狂怒伤害类型', 'Wrath damage type')} className={combatInput} value={type} onChange={(e) => setType(e.target.value as typeof type)}><option value="lightning">{l('闪电', 'Lightning')}</option><option value="thunder">{l('雷鸣', 'Thunder')}</option></select></label>
    <label className="flex min-h-11 items-start gap-2"><input className="mt-1 shrink-0" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{l('能看见的生物在 5 尺内攻击命中我，且反应可用', 'A visible creature within 5 ft hit me with an attack; my reaction is available')}</span></label>
    <label className="block space-y-1"><span>{l('目标敏捷豁免', 'Target DEX save')}</span><select aria-label={l('目标敏捷豁免', 'Target DEX save')} className={combatInput} value={save} onChange={(e) => setSave(e.target.value as typeof save)}><option value="pending">{l('待目标掷骰', 'Awaiting target roll')}</option><option value="passed">{l('成功，伤害减半', 'Passed, half damage')}</option><option value="failed">{l('失败，全额伤害', 'Failed, full damage')}</option></select></label>
    {charmed && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={targetNotCharmer} onChange={(e) => setTargetNotCharmer(e.target.checked)} />{l('此目标不是魅惑我的生物', 'This target is not charming me')}</label>}
    <DamageFlags zh={zh} value={flags} onChange={setFlags} />
    <label className="block space-y-1"><span>{l('2d8 合计（留空自动掷骰）', '2d8 total (blank to roll)')}</span><input className={combatInput} type="number" min={2} max={16} value={damage} onChange={(e) => setDamage(e.target.value)} /></label>
    {canMax && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="shrink-0" checked={maximize} onChange={(e) => setMaximize(e.target.checked)} /><span>{l(`毁灭狂怒取 16；消耗 1 次引导神力（剩余 ${channelLeft(character)}）`, `Destructive Wrath: use 16; spend 1 Channel Divinity (${channelLeft(character)} left)`)}</span></label>}
    {combat.classState.reactionUsed && <p>{l('本轮反应已使用，自己下回合开始时恢复。', 'Reaction already used; it returns at the start of your next turn.')}</p>}
    <button className={combatPrimary} data-testid="resolve-storm" disabled={!!blocked} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'wrath-of-the-storm', target: target.trim(), visibleAttackerHitWithin5: true, reactionAvailable: true, damageType: type, save, maximize, targetNotCharmer, damage: damage === '' ? undefined : Number(damage), ...flags }).then((ok) => { if (ok) setConfirmed(false); }); }}>{l('风暴狂怒 · 结算并扣次', 'Wrath · resolve and spend use')}</button>
    <Notice resolution={resolution} zh={zh} /><ClericBattleResults {...props} kind="storm" />
  </div>;
}
function SentinelControls(props: Props) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, props.onAction);
  const [self, setSelf] = useState(true), [target, setTarget] = useState(''), [confirmed, setConfirmed] = useState(false), [damage, setDamage] = useState('');
  const [relentless, setRelentless] = useState(false), [relentlessRoll, setRelentlessRoll] = useState('');
  const canRelentless = !!combat.classState.effects.rage && hasCombatFeature(character, 'barbarian', 11, 'relentless-rage');
  const [type, setType] = useState<Exclude<typeof DAMAGE_TYPES[number], 'healing'> | ''>('');
  const [flags, setFlags] = useState<Modifiers>({ resistant: false, vulnerable: false, immune: false });
  const blocked = busy || cannotAct(character, combat) || combat.classState.reactionUsed || !remaining(character, 'sentinel-death-door') || !confirmed || (self ? !validNumber(damage, 0, 100000) : !target.trim()) || (self && relentless && relentlessRoll !== '' && !validNumber(relentlessRoll, 1, 20));
  return <div className="min-w-0 space-y-2 text-sm" data-testid="cleric-battle-sentinel-death-door">
    <p>{l(`剩余 ${remaining(character, 'sentinel-death-door')} 次 · 反应 · 暴击转为普通命中`, `${remaining(character, 'sentinel-death-door')} uses left · Reaction · Turn a critical into a normal hit`)}</p>
    <label className="block space-y-1"><span>{l('哨卫保护对象', 'Sentinel recipient')}</span><select aria-label={l('哨卫保护对象', 'Sentinel recipient')} className={combatInput} value={self ? 'self' : 'other'} onChange={(e) => { setSelf(e.target.value === 'self'); setConfirmed(false); }}><option value="self">{l('自己', 'Myself')}</option><option value="other">{l('其他生物', 'Another creature')}</option></select></label>
    {self ? <>
      <p>{l('填写普通命中的伤害，保留固定加值；不要将暴击总伤害直接除二。本次会结算自己的受伤。', 'Enter normal-hit damage including flat modifiers; do not simply halve the critical total. This resolves damage to your own HP.')}</p>
      <label className="block space-y-1"><span>{l('普通命中的伤害', 'Normal-hit damage')}</span><input className={combatInput} type="number" min={0} max={100000} value={damage} onChange={(e) => setDamage(e.target.value)} /></label>
      <select aria-label={l('普通命中伤害类型', 'Normal-hit damage type')} className={combatInput} value={type} onChange={(e) => setType(e.target.value as typeof type)}><option value="">{l('已处理减免的伤害', 'Damage after mitigation')}</option>{DAMAGE_TYPES.filter((entry) => entry !== 'healing').map((entry) => <option key={entry} value={entry}>{damageLabels[entry][zh ? 0 : 1]}</option>)}</select>
      {type && <DamageFlags zh={zh} value={flags} onChange={setFlags} />}
      {canRelentless && <><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={relentless} onChange={(e) => setRelentless(e.target.checked)} />{l('降至 0 生命时使用坚韧狂暴', 'Use Relentless Rage if reduced to 0 HP')}</label>{relentless && <label className="block space-y-1"><span>{l('坚韧狂暴 d20（留空自动掷）', 'Relentless Rage d20 (blank to roll)')}</span><input className={combatInput} type="number" min={1} max={20} value={relentlessRoll} onChange={(e) => setRelentlessRoll(e.target.value)} /></label>}</>}
    </> : <label className="block space-y-1"><span>{l('哨卫目标', 'Sentinel target')}</span><input className={combatInput} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} /></label>}
    <label className="flex min-h-11 items-start gap-2"><input type="checkbox" className="mt-1 shrink-0" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{self ? l('我刚被暴击命中，尚未扣血，且反应可用', 'I was just critically hit, damage is not applied yet, and my reaction is available') : l('30 尺内我能看见的目标刚被暴击命中，且反应可用', 'A visible creature within 30 ft was just critically hit; my reaction is available')}</span></label>
    <button className={combatPrimary} data-testid="resolve-sentinel" disabled={!!blocked} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'sentinel-death-door', self, target: self ? undefined : target.trim(), criticalHit: true, reactionAvailable: true, visibleWithin30: !self,
      normalDamage: self ? Number(damage) : undefined, relentless: self && relentless, relentlessRoll: self && relentless && relentlessRoll !== '' ? Number(relentlessRoll) : undefined, damageType: self && type ? type : undefined, ...(self && type ? flags : {}) }).then((ok) => { if (ok) setConfirmed(false); }); }}>{l('取消暴击并扣次', 'Cancel critical and spend use')}</button>
    <Notice resolution={resolution} zh={zh} /><ClericBattleResults {...props} kind="sentinel" />
  </div>;
}
function SoulControls(props: Props) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, props.onAction);
  const [enemy, setEnemy] = useState(''), [hitDice, setHitDice] = useState(''), [target, setTarget] = useState(''), [self, setSelf] = useState(true), [confirmed, setConfirmed] = useState(false);
  const blocked = busy || cannotAct(character, combat) || combat.classState.cleric.battle.keeperUsed || !enemy.trim() || !validNumber(hitDice, 1, 1000) || !confirmed || (!self && !target.trim());
  return <div className="min-w-0 space-y-2 text-sm" data-testid="cleric-battle-keeper-of-souls">
    <p role="status">{combat.classState.cleric.battle.keeperUsed ? l('已使用，等待自己下回合开始。', 'Used; wait until your next turn starts.') : l('可用；不消耗动作或反应。', 'Available; no action or reaction cost.')}</p>
    <label className="block space-y-1"><span>{l('死亡的敌人', 'Enemy who died')}</span><input className={combatInput} maxLength={100} value={enemy} onChange={(e) => setEnemy(e.target.value)} /></label>
    <label className="block space-y-1"><span>{l('敌人的生命骰数量', 'Enemy Hit Dice count')}</span><input className={combatInput} type="number" min={1} max={1000} value={hitDice} onChange={(e) => setHitDice(e.target.value)} /></label>
    <p>{l('填颗数，例如 12d8 填 12；不需要掷骰。', 'Enter the count, e.g. 12 for 12d8; no roll is needed.')}</p>
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="shrink-0" checked={self} onChange={(e) => { setSelf(e.target.checked); setConfirmed(false); }} />{l('治疗自己', 'Heal myself')}</label>
    {!self && <label className="block space-y-1"><span>{l('守魂者治疗目标', 'Soul healing recipient')}</span><input className={combatInput} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} /></label>}
    <label className="flex min-h-11 items-start gap-2"><input type="checkbox" className="mt-1 shrink-0" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{self ? l('能看见的敌人刚在我 60 尺内死亡', 'A visible enemy just died within 60 ft of me') : l('能看见的敌人刚在我 60 尺内死亡，治疗目标也在我 60 尺内', 'A visible enemy just died within 60 ft; the recipient is also within 60 ft')}</span></label>
    <button className={combatPrimary} data-testid="resolve-soul" disabled={!!blocked} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'keeper-of-souls', enemy: enemy.trim(), enemyDiedVisibleWithin60: true, hitDice: Number(hitDice), self, target: self ? undefined : target.trim(), recipientWithin60: !self }).then((ok) => { if (ok) setConfirmed(false); }); }}>{l('守魂者 · 结算治疗', 'Keeper of Souls · resolve healing')}</button>
    <Notice resolution={resolution} zh={zh} /><ClericBattleResults {...props} kind="soul" />
  </div>;
}

export function ClericBattleResults({ kind, ...props }: Props & { kind?: ReceiptKind }) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const state = readCombatState(character.combat_state_json).classState.cleric.battle, resolution = useCombatResolution(character, busy, props.onAction);
  const abilityFor = { storm: 'wrath-of-the-storm', sentinel: 'sentinel-death-door', soul: 'keeper-of-souls' } as const;
  const show = (value: ReceiptKind) => kind ? kind === value : !hasCombatFeature(character, 'cleric', clericBattleProfiles[abilityFor[value]].level, CLERIC_BATTLE_FEATURES[abilityFor[value]]);
  const controls = (type: ReceiptKind, id: string, applied: boolean, pending = false) => <div className="flex flex-wrap gap-2">
    {!applied && <button className={combatButton} disabled={busy || pending} onClick={() => void resolution.run({ ability: 'cleric-battle-receipt', kind: type, id, mode: 'applied' })}>{l('已在目标卡处理', 'Applied on target sheet')}</button>}
    <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'cleric-battle-receipt', kind: type, id, mode: 'dismiss' })}>{l('关闭记录', 'Close record')}</button>
  </div>;
  return <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
    {show('storm') && state.storms.map((entry) => <div key={entry.id} data-testid="storm-result" className="space-y-2 rounded-md border border-[#b9ccc5] bg-[#edf3ef] p-3">
      <p className="font-semibold">{entry.target} · {l('风暴狂怒', 'Wrath of the Storm')}</p><p>2d8 {damageLabels[entry.type][zh ? 0 : 1]} = {entry.rolled}{entry.maximized ? l('（毁灭狂怒）', ' (Destructive Wrath)') : ''} · {l('敏捷 DC', 'DEX DC')} {entry.dc}</p>
      <p>{entry.save === 'pending' ? l('等待敏捷豁免', 'DEX save pending') : entry.save === 'passed' ? l('豁免成功，先减半向下取整', 'Save passed; halve and round down first') : l('豁免失败', 'Save failed')}{entry.resistant ? l(' · 抗性', ' · Resistance') : ''}{entry.vulnerable ? l(' · 易伤', ' · Vulnerability') : ''}{entry.immune ? l(' · 免疫', ' · Immunity') : ''}</p>
      {entry.damage !== null && <p data-testid="storm-final-damage" className="text-lg font-semibold">{l('目标伤害', 'Target damage')}: {entry.damage}{entry.applied ? l(' · 已处理', ' · Applied') : ''}</p>}
      {entry.save === 'pending' && <div className="flex flex-wrap gap-2">{(['passed', 'failed'] as const).map((save) => <button key={save} className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'storm-save', id: entry.id, save })}>{save === 'passed' ? l('目标豁免成功', 'Target save passed') : l('目标豁免失败', 'Target save failed')}</button>)}</div>}
      {controls('storm', entry.id, entry.applied, entry.save === 'pending')}
    </div>)}
    {show('sentinel') && state.sentinels.map((entry) => <div key={entry.id} data-testid="sentinel-result" className="space-y-2 rounded-md border border-[#b9ccc5] bg-[#edf3ef] p-3"><p className="font-semibold">{entry.target} · {l('暴击已转为普通命中', 'Critical changed to a normal hit')}</p><p>{l('取消所有由暴击触发的效果。', 'Cancel all effects triggered by the critical hit.')}</p>{entry.self ? <p>{l(`普通命中伤害 ${entry.normalDamage}；临时生命减少 ${entry.tempHpLost}，生命减少 ${entry.hpLost}`, `Normal-hit damage ${entry.normalDamage}; temp HP lost ${entry.tempHpLost}, HP lost ${entry.hpLost}`)}</p> : <p>{entry.applied ? l('已在目标卡处理', 'Applied on target sheet') : l('在目标卡结算普通命中伤害。', 'Resolve normal-hit damage on the target sheet.')}</p>}{controls('sentinel', entry.id, entry.applied)}</div>)}
    {show('soul') && state.souls.map((entry) => <div key={entry.id} data-testid="soul-result" className="space-y-2 rounded-md border border-[#b9ccc5] bg-[#edf3ef] p-3"><p className="font-semibold">{entry.target} · {l('守魂者', 'Keeper of Souls')}</p><p>{l(`${entry.enemy}：${entry.hitDice} 颗生命骰；${entry.self ? '实际恢复' : '可恢复'} ${entry.healing} 生命`, `${entry.enemy}: ${entry.hitDice} Hit Dice; ${entry.self ? 'restored' : 'can restore'} ${entry.healing} HP`)}</p>{entry.applied && <p>{l('已处理', 'Applied')}</p>}{controls('soul', entry.id, entry.applied)}</div>)}
    <Notice resolution={resolution} zh={zh} />
  </div>;
}
