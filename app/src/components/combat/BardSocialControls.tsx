import {tranceMinimum} from '../../../shared/trance-order-state';
import {tidesReady} from '../../../shared/tides-chaos';
import { combatSlotLabel } from '../../lib/combat-costs';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { ClassCombatSelection } from '../../../shared/class-combat';
import { readCombatState } from '../../../shared/combat';
import { bardSaveDC, bardSocialCheckBonus, socialCheckMode, speechTargetLimit, type BardSocialAbility } from '../../../shared/bard-social';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { parseCombatJson } from '../../../shared/combat-character';
import { combatSlots } from '../../lib/combat-costs';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
const names = (text: string) => text.split(/[,，、\n]/).map((entry) => entry.trim()).filter(Boolean);
export function BardSocialCheck({ disguise = false, ...props }: Props & { disguise?: boolean }) {
  const { character, zh, busy, onAction } = props; const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const [skill, setSkill] = useState<'persuasion' | 'deception'>('persuasion');
  const [mode, setMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal');
  const [fear, setFear] = useState(false); const [physical, setPhysical] = useState(false);
  const [first, setFirst] = useState(''); const [second, setSecond] = useState(''); const [insight, setInsight] = useState('');
  const selectedSkill = disguise ? 'deception' : skill;
  const effectiveMode = socialCheckMode(character, combat, mode, fear);
  const rolls = physical ? [Number(first), ...(effectiveMode === 'normal' ? [] : [Number(second)])] : undefined;
  const bonus = bardSocialCheckBonus(character, selectedSkill) + (disguise ? 5 : 0);
  const resolution = useCombatResolution(character, busy, onAction);
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  const invalid = rolls?.some((value) => !Number.isInteger(value) || value < 1 || value > 20)
    || (disguise && insight.trim() !== '' && (!Number.isInteger(Number(insight)) || Number(insight) < -1000 || Number(insight) > 100000));
  return <div className="space-y-2 text-sm" data-testid={disguise ? 'whisper-disguise-check' : 'class-controls-silver-tongue'}>
    <p>{disguise ? l(`欺瞒加值 ${bonus >= 0 ? '+' : ''}${bonus}，已包含伪装 +5；对抗观察者洞察。`, `Deception modifier ${bonus >= 0 ? '+' : ''}${bonus}, including disguise +5; contested by the observer's Insight.`) : l('魅力（游说／欺瞒）的 d20 低于 10 时视为 10，再加当前技能加值。', 'For Charisma (Persuasion/Deception), treat a d20 below 10 as 10, then add the current skill modifier.')}</p>
    {!disguise && <label className="block"><span>{l('检定技能', 'Check skill')}</span><select className={combatInput} aria-label={l('检定技能', 'Check skill')} value={skill} onChange={(e) => setSkill(e.target.value as typeof skill)}><option value="persuasion">{l('游说', 'Persuasion')}</option><option value="deception">{l('欺瞒', 'Deception')}</option></select></label>}
    <label className="block"><span>{l('检定方式', 'Check mode')}</span><select className={combatInput} aria-label={l('检定方式', 'Check mode')} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="normal">{l('普通', 'Normal')}</option><option value="advantage">{l('优势', 'Advantage')}</option><option value="disadvantage">{l('劣势', 'Disadvantage')}</option></select></label>
    {activeConditions(character, combat).has('frightened') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fear} onChange={(e) => setFear(e.target.checked)} /><span>{l('恐惧来源在视线内', 'Fear source is visible')}</span></label>}
    {mode !== effectiveMode && <p>{l('自身状态已调整本次优势／劣势。', 'Your conditions changed the roll mode.')}</p>}
    {tidesReady(character,combat,'check')&&<p data-testid="social-tides-preview">{l('混乱之潮已选用于本次检定，实际掷骰时消耗；劣势照常抵消。','Tides of Chaos is selected for this check and spent when rolled; disadvantage cancels normally.')}</p>}
    {tranceMinimum(character,combat)>1&&<p data-testid="social-trance-preview">{l('秩序恍惚：选中的低骰按10计算，再加技能及伪装修正。','Trance of Order: treat the selected low die as 10 before adding skill and disguise modifiers.')}</p>}
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={physical} onChange={(e) => setPhysical(e.target.checked)} /><span>{l('录入实体 d20', 'Enter physical d20')}</span></label>
    {physical && <div className="flex flex-wrap gap-2"><label className="min-w-0 flex-1"><span>{l('第一颗 d20', 'First d20')}</span><input className={combatInput} type="number" min={1} max={20} value={first} onChange={(e) => setFirst(e.target.value)} /></label>{effectiveMode !== 'normal' && <label className="min-w-0 flex-1"><span>{l('第二颗 d20', 'Second d20')}</span><input className={combatInput} type="number" min={1} max={20} value={second} onChange={(e) => setSecond(e.target.value)} /></label>}</div>}
    {disguise && <label className="block"><span>{l('观察者洞察合计（可稍后比较）', 'Observer Insight total (optional)')}</span><input className={combatInput} type="number" value={insight} onChange={(e) => setInsight(e.target.value)} /></label>}
    <button className={combatPrimary} disabled={busy || (character.current_hp ?? character.max_hp ?? 0) <= 0 || character.life_status === 'dead' || !!invalid || (disguise && !combat.classState.bard.social.disguise)} onClick={(e) => { if (e.detail < 2) void resolution.run(disguise ? { ability: 'whisper-disguise-check', mode, fearSourceVisible: fear, rolls, insight: insight.trim() ? Number(insight) : undefined } : { ability: 'silver-tongue', skill, mode, fearSourceVisible: fear, rolls }); }}>{l('结算检定', 'Resolve check')}</button>
    {event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}{resolution.error && <p role="alert">{l('未结算，请核对骰点与当前状态。', 'Not resolved; check dice and current conditions.')}</p>}
  </div>;
}

export function BardSocialControls({ ability, ...props }: Props & { ability: BardSocialAbility }) {
  if (ability === 'silver-tongue') return <BardSocialCheck {...props} />;
  return <BardSocialAction ability={ability} {...props} />;
}
function BardSocialAction({ ability, character, zh, busy, onAction }: Props & { ability: Exclude<BardSocialAbility, 'silver-tongue'> }) {
  const l = (cn: string, en: string) => zh ? cn : en; const combat = readCombatState(character.combat_state_json);
  const [target, setTarget] = useState(''); const [source, setSource] = useState(character.name); const [confirmed, setConfirmed] = useState(false);
  const [paymentId, setPaymentId] = useState(''); const [save, setSave] = useState<'pending' | 'passed' | 'failed' | 'immune'>('pending');
  const [hears, setHears] = useState(true); const [language, setLanguage] = useState(true);
  const resolution = useCombatResolution(character, busy, onAction); const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  const resource = parseCombatJson<Record<string, { used: number; max: number }>>(character.feature_resources_json, {})[`rule:bard:${ability}`];
  const left = Math.max(0, (resource?.max ?? 0) - (resource?.used ?? 0)); const slots = combatSlots(character, 1);
  const payment = paymentId || (left > 0 ? 'free' : slots.find((slot) => slot.remaining)?.id || 'free');
  const slot = slots.find((entry) => entry.id === payment); const targets = names(target);
  const speech = ability === 'universal-speech'; const capture = ability === 'mantle-of-whispers'; const terror = ability === 'words-of-terror';
  const invalidTargets = speech ? targets.length < 1 || targets.length > speechTargetLimit(character) || new Set(targets.map((entry) => entry.toLowerCase())).size !== targets.length || targets.some((entry) => entry.length > 100) : !target.trim() || target.trim().length > 100;
  const disabled = busy || cannotAct(character, combat) || !confirmed || invalidTargets || (terror && !source.trim())
    || (speech ? payment === 'free' ? left < 1 : !slot?.remaining : left < 1)
    || (capture ? combat.classState.reactionUsed : !terror && !combat.classState.ownTurn);
  let selection: ClassCombatSelection;
  if (speech) selection = { ability, targets, within60: true, payment: payment === 'free' ? { pool: 'free' } : slot?.pact ? { pool: 'pact' } : { pool: slot?.created ? 'created' : 'regular', level: slot?.level ?? 1 } };
  else if (capture) selection = { ability, persona: target, humanoidDiedWithin30: true };
  else if (terror) selection = { ability, target, source, privateHumanoidMinute: true, save };
  else selection = { ability, target, within30: true, sharesLanguage: language, canHear: hears, save };
  return <div className="space-y-2 text-sm" data-testid={`class-controls-${ability}`}>
    <p>{speech ? l(`免费次数 ${left}/1 · 长休恢复；最多 ${speechTargetLimit(character)} 个目标，持续 1 小时。`, `Free uses ${left}/1 · long rest recovery; up to ${speechTargetLimit(character)} targets for 1 hour.`) : capture ? l(`捕获次数 ${left}/1 · 短休恢复 · 消耗反应；影子保留到使用或长休。`, `Capture uses ${left}/1 · short rest recovery · uses a reaction; keep the shadow until used or a long rest.`) : l(`剩余 ${left}/1 · ${terror ? '短' : '长'}休恢复 · 感知豁免 DC ${bardSaveDC(character)}`, `Uses ${left}/1 · ${terror ? 'short' : 'long'} rest recovery · WIS save DC ${bardSaveDC(character)}`)}</p>
    <label className="block"><span>{speech ? l('目标名单（逗号分隔）', 'Targets (comma separated)') : capture ? l('死者姓名', 'Deceased persona') : l('目标名称', 'Target name')}</span><input className={combatInput} maxLength={speech ? 2000 : 100} value={target} onChange={(e) => setTarget(e.target.value)} /></label>
    {speech && <><label className="block"><span>{l('使用次数或法术位', 'Use or spell slot')}</span><select className={combatInput} aria-label={l('使用次数或法术位', 'Use or spell slot')} value={payment} onChange={(e) => setPaymentId(e.target.value)}><option value="free" disabled={!left}>{l(`每日免费 · ${left}/1`, `Daily free · ${left}/1`)}</option>{slots.map((entry) => <option key={entry.id} value={entry.id} disabled={!entry.remaining}>{l(`${combatSlotLabel(entry, true)} ${entry.level} 环 · ${entry.remaining}/${entry.total}`, `${combatSlotLabel(entry, false)} level ${entry.level} · ${entry.remaining}/${entry.total}`)}</option>)}</select></label><p>{l('只让所选目标理解你的话，不让你理解它们，也不赋予共通语言。', 'Only lets selected targets understand your speech; it does not let you understand them or grant a shared language.')}</p></>}
    {terror && <label className="block"><span>{l('恐惧来源生物', 'Feared creature')}</span><input className={combatInput} maxLength={100} value={source} onChange={(e) => setSource(e.target.value)} /></label>}
    {terror && <p>{l('结算会将已有激励与学院效果推进 1 分钟；更长的交谈可补记时间。', 'Resolution advances existing inspiration and college effects by 1 minute; record extra time for a longer conversation.')}</p>}
    {ability === 'shadow-lore' && <><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={hears} onChange={(e) => setHears(e.target.checked)} /><span>{l('目标能听见低语', 'Target can hear the whisper')}</span></label><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={language} onChange={(e) => setLanguage(e.target.checked)} /><span>{l('我们有共通语言', 'We share a language')}</span></label>{(!hears || !language) && <p>{l('目标自动豁免成功；使用仍消耗次数。', 'Target automatically saves; the use is still spent.')}</p>}</>}
    {(terror || ability === 'shadow-lore') && <label className="block"><span>{l('目标豁免结果', 'Target save outcome')}</span><select className={combatInput} aria-label={l('目标豁免结果', 'Target save outcome')} value={save} disabled={ability === 'shadow-lore' && (!hears || !language)} onChange={(e) => setSave(e.target.value as typeof save)}><option value="pending">{l('待目标掷骰', 'Awaiting target roll')}</option><option value="passed">{l('豁免成功', 'Save passed')}</option><option value="failed">{l('豁免失败', 'Save failed')}</option><option value="immune">{l('目标免疫该状态', 'Target immune to the condition')}</option></select></label>}
    <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{speech ? l('所有目标都在 60 尺内', 'All targets are within 60 ft') : capture ? l('这个类人生物刚在我 30 尺内死亡', 'This humanoid just died within 30 ft of me') : terror ? l('已与这个类人生物独处交谈至少 1 分钟', 'I have spoken to this humanoid alone for at least 1 minute') : l('目标在 30 尺内', 'Target is within 30 ft')}</span></label>
    <button className={combatPrimary} disabled={disabled} onClick={(e) => { if (e.detail < 2) void resolution.run(selection).then((ok) => { if (ok) { setTarget(''); setConfirmed(false); } }); }}>{speech ? l('使用统一言说', 'Use Universal Speech') : capture ? l('以反应捕获影子', 'Capture shadow as a reaction') : terror ? l('结束交谈并施加恐惧', 'Finish conversation & instill fear') : l('使用阴暗学识', 'Use Shadow Lore')}</button>
    {event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}{resolution.error && <p role="alert">{l('未结算，请检查次数、目标与当前回合。', 'Not resolved; check uses, targets and current turn.')}</p>}
  </div>;
}

export function BardSocialEffects(props: Props) {
  const { character, zh, busy, onAction } = props; const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json); const state = combat.classState.bard.social;
  const resolution = useCombatResolution(character, busy, onAction); const [minutes, setMinutes] = useState('1');
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  const actionBlocked = busy || cannotAct(character, combat) || !combat.classState.ownTurn;
  if (!state.speech.length && !state.influences.length && !state.shadows.length && !state.disguise && !event) return null;
  const duration = (seconds: number) => l(`${Math.ceil(seconds / 60)} 分钟`, `${Math.ceil(seconds / 60)} min`);
  return <section className="space-y-3 rounded-lg border border-[#c9c2b8] bg-[#fffdfa] p-4 text-sm" data-testid="bard-social-effects"><h3 className="font-semibold">{l('学院交流与伪装', 'College speech & disguises')}</h3>
    {state.speech.map((entry) => <p key={entry.id} className="break-words">{l('理解你的话', 'Understand your speech')}：{entry.targets.join(', ')} · {duration(entry.secondsLeft)}</p>)}
    {state.shadows.map((shadow) => <div key={shadow.id} className="space-y-2 border-t border-[#d6d0c7] pt-2"><strong className="break-words">{l('保留的影子', 'Retained shadow')}：{shadow.persona}</strong><button className={combatButton} disabled={actionBlocked} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'use-whisper-shadow', shadowId: shadow.id }); }}>{l(`以动作化身 · ${shadow.persona}`, `Action: adopt ${shadow.persona}`)}</button></div>)}
    {state.disguise && <div className="space-y-2 border-t border-[#d6d0c7] pt-2" data-testid="whisper-disguise"><strong>{l('当前伪装', 'Current disguise')}：{state.disguise.persona} · {duration(state.disguise.secondsLeft)}</strong><p>{l('可借用泛泛之交会知道的记忆，不包含秘密。', 'Use memories shared with casual acquaintances, not secrets.')}</p><BardSocialCheck disguise {...props} /><button className={combatButton} disabled={actionBlocked} onClick={() => void resolution.run({ ability: 'end-whisper-disguise' })}>{l('以附赠动作结束伪装', 'End disguise as a bonus action')}</button></div>}
    {state.influences.map((effect) => <div key={effect.id} data-testid={`bard-influence-${effect.kind}`} className="space-y-2 border-t border-[#d6d0c7] pt-2"><strong className="break-words">{effect.target} · {effect.kind === 'terror' ? l(`恐慌于 ${effect.source}`, `Frightened of ${effect.source}`) : l('被你魅惑', 'Charmed by you')} · {duration(effect.secondsLeft)}</strong>
      {effect.pending ? <><p>{l('待感知豁免', 'WIS save pending')} · DC {effect.dc}</p><div className="flex flex-wrap gap-2">{(['passed', 'failed', 'immune'] as const).map((result) => <button key={result} className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'bard-social-save', effectId: effect.id, result })}>{result === 'passed' ? l('豁免成功', 'Save passed') : result === 'failed' ? l('豁免失败', 'Save failed') : l('免疫', 'Immune')}</button>)}</div></> : <p>{l('豁免失败，已生效；在目标卡落实状态。', 'Save failed; effect active. Apply the condition on the target sheet.')}</p>}
      {effect.kind === 'terror' ? <><p>{l('目标被攻击／伤害，或目击盟友被攻击／伤害时结束。豁免成功的目标不知道你曾尝试恐吓。', 'Ends if the target is attacked/damaged or witnesses an ally attacked/damaged. A successful save leaves no hint of the attempt.')}</p><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-bard-influence', effectId: effect.id, reason: 'target-attacked' })}>{l('目标被攻击或受伤 · 结束', 'Target attacked or hurt · end')}</button><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-bard-influence', effectId: effect.id, reason: 'ally-witnessed' })}>{l('目击盟友被攻击或受伤 · 结束', 'Witnessed ally attacked or hurt · end')}</button></> : <><p>{l('不会为你冒生命危险或作战，除非原本就愿意。你并不知道其秘密。你或盟友攻击、伤害目标或迫使其豁免时结束。', 'Will not risk its life or fight for you unless already inclined. You do not learn its secret. Ends if you or an ally attack, damage, or force it to save.')}</p><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-bard-influence', effectId: effect.id, reason: 'caster-party-harmed' })}>{l('我方攻击、伤害或迫使豁免 · 结束', 'Our party attacked, harmed or forced a save · end')}</button></>}
      <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-bard-influence', effectId: effect.id, reason: 'table' })}>{l('桌上已解除 · 移除记录', 'Ended at table · remove record')}</button>
    </div>)}
    <div className="flex flex-wrap items-end gap-2 border-t border-[#d6d0c7] pt-3"><label className="min-w-0 flex-1"><span>{l('经过的游戏时间', 'Elapsed game time')}</span><select className={combatInput} aria-label={l('经过的游戏时间', 'Elapsed game time')} value={minutes} onChange={(e) => setMinutes(e.target.value)}><option value="1">{l('1 分钟', '1 minute')}</option><option value="60">{l('1 小时', '1 hour')}</option><option value="480">{l('8 小时', '8 hours')}</option></select></label><button className={combatButton} disabled={busy} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'bard-social-time', minutes: Number(minutes) }); }}>{l('推进时间', 'Advance time')}</button></div>
    <p className="text-xs text-[#52645c]">{l('同时推进诗人激励与学院效果；短休按 1 小时、长休按 8 小时。更长休息可补记时间。', 'Advances inspiration and college effects together. Short rests count as 1 hour and long rests as 8; record extra time for longer rests.')}</p>
    {event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}{resolution.error && <p role="alert">{l('未更新，请检查当前效果与行动条件。', 'Not updated; check the current effect and action requirements.')}</p>}
  </section>;
}
