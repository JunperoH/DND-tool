import {LinkedInspiration} from './LinkedInspiration';
import { DancingOrderInput } from './CreationControls';
import { MOTE } from '../../../shared/bard-creation';
import { hasCombatFeature } from '../../../shared/combat-character';
import { songOfRestDie } from '../../../shared/bard-rest';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState, type CombatState } from '../../../shared/combat';
import { bardDie, type BardAbility } from '../../../shared/bard-combat';
import type { InspirationUse } from '../../../shared/bard-state';
import { cannotAct, activeConditions } from '../../../shared/conditions';
import { parseCombatJson } from '../../../shared/combat-character';
import { combatButton, combatInput, combatPrimary } from './styles';
import { useCombatResolution } from './useCombatResolution';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
export function BardControls({ ability, character, zh, busy, onAction }: Props & { ability: BardAbility }) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const resource = parseCombatJson<Record<string, { used: number; max: number; reset: string }>>(character.feature_resources_json, {})['rule:bard:bardic-inspiration'];
  const left = (resource?.max ?? 0) - (resource?.used ?? 0);
  const [target, setTarget] = useState('');
  const [mote, setMote] = useState(true), [commandItem, setCommandItem] = useState(false);
  const [itemOrder, setItemOrder] = useState<'dodge' | 'slam' | 'other'>('slam'), [itemDetail, setItemDetail] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [timing, setTiming] = useState(false);
  const [purpose, setPurpose] = useState<'attack' | 'check' | 'damage'>('attack');
  const [base, setBase] = useState('');
  const [manual, setManual] = useState(false);
  const [roll, setRoll] = useState('');
  const resolution = useCombatResolution(character, busy, onAction);
  const sides = bardDie(character);
  const needsRoll = ability === 'cutting-words' || ability === 'peerless-skill';
  const value = Number(base); const rolled = manual ? Number(roll) : undefined;
  const validRoll = !manual || (roll.trim() && Number.isInteger(rolled) && rolled! >= 1 && rolled! <= sides);
  const noAction = ability === 'peerless-skill' || ability === 'superior-inspiration';
  const disabled = busy || (character.current_hp ?? 0) <= 0 || (!noAction && cannotAct(character, combat))
    || (!['countercharm', 'superior-inspiration'].includes(ability) && left <= 0)
    || (['bardic-inspiration', 'countercharm'].includes(ability) && !combat.classState.ownTurn)
    || (ability === 'bardic-inspiration' && (!target.trim() || !confirmed || target.trim().toLowerCase() === character.name.trim().toLowerCase() || combat.classState.bard.grants.some((entry) => entry.target.toLowerCase() === target.trim().toLowerCase())))
    || (ability === 'superior-inspiration' && (!confirmed || !resource || left !== 0))
    || (ability === 'countercharm' && (!confirmed || combat.classState.bard.countercharmEnds > 0))
    || (needsRoll && (!target.trim() || !timing || !validRoll || !base.trim() || !Number.isInteger(value) || value < -1000 || value > 100000))
    || (ability === 'cutting-words' && (!confirmed || combat.classState.reactionUsed || (purpose === 'damage' && value < 0)));
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  async function resolve() {
    if (disabled || ability === 'song-of-rest') return;
    const result = await resolution.run(ability === 'bardic-inspiration' ? { ability, target, eligibleTarget: true, mote, dancingCommand: commandItem ? { action: itemOrder, detail: itemDetail } : undefined }
      : ability === 'cutting-words' ? { ability, target, purpose, base: value, roll: rolled, eligibleTarget: true, timingConfirmed: true }
      : ability === 'peerless-skill' ? { ability, check: target, base: value, roll: rolled, timingConfirmed: true }
      : ability === 'superior-inspiration' ? { ability, rollingInitiative: true } : { ability, canPerform: true });
    if (result && ability === 'bardic-inspiration') { setTarget(''); setConfirmed(false); }
  }
  if (ability === 'song-of-rest') return <SongOfRestControls character={character} zh={zh} busy={busy} onAction={onAction} />;
  return <div className="space-y-2 text-sm" data-testid={`class-controls-${ability}`}>
    {ability !== 'countercharm' && <p className="tabular-nums">{l('激励', 'Inspiration')} {left}/{resource?.max ?? 0} · 1d{sides} · {resource?.reset === 'short' ? l('短休恢复', 'Short rest recovery') : l('长休恢复', 'Long rest recovery')}</p>}
    {ability === 'bardic-inspiration' && <p>{l('先授予，目标需要时再使用。10 分钟内有效；每个生物只能持有一颗激励骰。', 'Grant now; the target rolls when needed. Lasts 10 minutes; one inspiration die per creature.')}</p>}
    {ability === 'bardic-inspiration' && hasCombatFeature(character, 'bard', 3, MOTE) && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={mote} onChange={(event) => setMote(event.target.checked)} />{l('附带潜能微尘', 'Include Mote of Potential')}</label>}
    {ability === 'bardic-inspiration' && combat.classState.bard.creation.dancing && <><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={commandItem} onChange={(event) => setCommandItem(event.target.checked)} />{l('同时命令舞空物品（同一附赠动作）', 'Also command dancing item (same bonus action)')}</label>{commandItem && <DancingOrderInput zh={zh} action={itemOrder} detail={itemDetail} onChange={(action, detail) => { setItemOrder(action); setItemDetail(detail); }} />}</>}
    {(ability === 'bardic-inspiration' || needsRoll) && <label className="block space-y-1"><span>{ability === 'peerless-skill' ? l('检定名称', 'Ability check name') : l('目标名称', 'Target name')}</span><input className={combatInput} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} /></label>}
    {ability === 'cutting-words' && <select className={combatInput} aria-label={l('嘲讽用途', 'Cutting Words use')} value={purpose} onChange={(e) => setPurpose(e.target.value as typeof purpose)}><option value="attack">{l('攻击掷骰', 'Attack roll')}</option><option value="check">{l('属性检定', 'Ability check')}</option><option value="damage">{l('伤害掷骰', 'Damage roll')}</option></select>}
    {needsRoll && <><label className="block space-y-1"><span>{l('原掷骰合计', 'Original roll total')}</span><input className={combatInput} type="number" value={base} min={purpose === 'damage' ? 0 : -1000} max={100000} onChange={(e) => setBase(e.target.value)} /></label><label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />{l('使用实体激励骰', 'Use physical inspiration die')}</label>{manual && <label className="block space-y-1"><span>{l('激励骰点', 'Inspiration die result')}</span><input className={combatInput} type="number" min={1} max={sides} value={roll} onChange={(e) => setRoll(e.target.value)} /></label>}<label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={timing} onChange={(e) => setTiming(e.target.checked)} /><span>{l('已掷原骰，但尚未宣布成败或造成伤害', 'Original dice rolled; success/failure not announced and damage not dealt')}</span></label></>}
    {ability !== 'peerless-skill' && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{ability === 'bardic-inspiration' ? l('另一生物在 60 尺内、能听见我，且没有其他激励骰', 'Another creature within 60 ft can hear me and has no inspiration die') : ability === 'cutting-words' ? l('60 尺内可见目标能听见我，且不免疫魅惑', 'Visible target within 60 ft can hear me and is not immune to charm') : ability === 'superior-inspiration' ? l('正在掷先攻，且没有剩余激励次数', 'Rolling initiative with no inspiration uses left') : l('现在可以出声表演，且有一个可用动作', 'I can perform audibly now and have an action available')}</span></label>}
    {ability === 'countercharm' && <p>{l('持续到自己下回合结束；自身与 30 尺内能听见的友方对魅惑／恐惧豁免具有优势。', 'Until the end of your next turn: you and allies within 30 ft who can hear gain advantage on charm/fear saves.')}</p>}
    <button className={combatPrimary} data-testid="resolve-class-action" disabled={!!disabled} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void resolve(); }}>{ability === 'bardic-inspiration' ? l('授予激励', 'Grant inspiration') : ability === 'superior-inspiration' ? l('恢复 1 次激励', 'Recover 1 inspiration use') : ability === 'countercharm' ? l('开始反迷惑', 'Start Countercharm') : l('掷骰并结算', 'Roll & resolve')}</button>
    {event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}
    {resolution.error && <p role="alert">{l('未结算，请检查资源、时机与条件。', 'Not resolved; check resources, timing and conditions.')}</p>}
  </div>;
}

type Grant = CombatState['classState']['bard']['grants'][number];
function InspirationCard({ grant, character, zh, busy, onAction }: Props & { grant: Grant }) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const [purpose, setPurpose] = useState<InspirationUse>('check');
  const [base, setBase] = useState(''); const [manual, setManual] = useState(false); const [roll, setRoll] = useState('');
  const [timing, setTiming] = useState(false); const [reaction, setReaction] = useState(false); const [spellTarget, setSpellTarget] = useState('');
  const [reroll, setReroll] = useState(true), [second, setSecond] = useState('');
  const [moteKeep, setMoteKeep] = useState<'higher' | 'lower' | 'first' | 'second'>('higher');
  const [moteTarget, setMoteTarget] = useState(''), [nearby, setNearby] = useState(''), [moteRange, setMoteRange] = useState(false);
  const moteCheck = grant.mote && purpose === 'check', moteAttack = grant.mote && purpose === 'attack';
  const moteTargets = nearby.split(/[,，\n]/).map((name) => name.trim()).filter(Boolean);
  const resolution = useCombatResolution(character, busy, onAction);
  const uses: Array<[InspirationUse, string, string]> = [['check', '属性检定', 'Ability check'], ['attack', '攻击掷骰', 'Attack roll'], ['save', '豁免', 'Saving throw']];
  if (grant.valor) uses.push(['weapon-damage', '武器伤害', 'Weapon damage'], ['ac', '本次攻击的 AC', 'AC against this attack']);
  if (grant.magical) uses.push(['spell-damage', '法术单个目标伤害', 'Spell damage to one target'], ['spell-healing', '法术单个目标治疗', 'Spell healing to one target']);
  const value = Number(base); const rolled = manual ? Number(roll) : undefined;
  const disabled = busy || !timing || !base.trim() || !Number.isInteger(value) || value < (['check', 'attack', 'save'].includes(purpose) ? -1000 : 0) || value > 100000
    || (manual && (!roll.trim() || !Number.isInteger(rolled) || rolled! < 1 || rolled! > grant.sides)) || (purpose === 'ac' && !reaction) || (purpose.startsWith('spell-') && !spellTarget.trim())
    || (moteCheck && reroll && manual && (!second.trim() || !Number.isInteger(Number(second)) || Number(second) < 1 || Number(second) > grant.sides))
    || (moteAttack && (!moteTarget.trim() || !moteRange));
  return <article className="space-y-2 rounded-md border border-[#d6d0c7] p-3 text-sm" data-testid="inspiration-target">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong>{grant.target} · d{grant.sides}</strong><span>{l(`剩余 ${grant.roundsLeft * 6} 秒`, `${grant.roundsLeft * 6}s left`)}</span></div>
    {grant.pending?.targetSave&&<p data-testid="inspiration-linked-pending">{l('等待接受者确认最终豁免，随后自动结算激励骰。','Waiting for the recipient’s final save confirmation; the inspiration die will settle automatically.')}</p>}
    {grant.pending ? <><p role="status">{l(`加值 +${grant.pending.bonus}，合计 ${grant.pending.total}。登记结果：`, `Bonus +${grant.pending.bonus}, total ${grant.pending.total}. Record outcome:`)}</p><div className="flex flex-wrap gap-2"><button className={combatPrimary} disabled={busy||!!grant.pending.targetSave} onClick={() => void resolution.run({ ability: 'inspiration-outcome', grantId: grant.id, rollId: grant.pending!.id, succeeded: true })}>{l('成功 · 消耗骰子', 'Success · consume die')}</button><button className={combatButton} disabled={busy||!!grant.pending.targetSave} onClick={() => void resolution.run({ ability: 'inspiration-outcome', grantId: grant.id, rollId: grant.pending!.id, succeeded: false })}>{grant.unfailing ? l('失败 · 保留骰子', 'Failure · keep die') : l('失败 · 消耗骰子', 'Failure · consume die')}</button></div></>
      : <><select className={combatInput} aria-label={l('激励用途', 'Inspiration use')} value={purpose} onChange={(e) => { setPurpose(e.target.value as InspirationUse); setTiming(false); }}>{uses.map(([key, cn, en]) => <option key={key} value={key}>{l(cn, en)}</option>)}</select>
        <label className="block space-y-1"><span>{purpose === 'ac' ? l('目标当前 AC', 'Target current AC') : l('原掷骰／治疗合计', 'Original roll / healing total')}</span><input className={combatInput} type="number" value={base} onChange={(e) => setBase(e.target.value)} /></label>
        {moteCheck && <><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={reroll} onChange={(event) => setReroll(event.target.checked)} />{l('潜能微尘：激励骰再掷一次（自动掷取高）', 'Mote: reroll inspiration (automatic rolls keep higher)')}</label>{reroll && manual && <label className="block space-y-1"><span>{l('第二颗激励骰', 'Second inspiration die')}</span><input className={combatInput} type="number" min={1} max={grant.sides} value={second} onChange={(event) => setSecond(event.target.value)} /></label>}</>}
        {moteCheck && reroll && manual && <label className="block space-y-1"><span>{l('选择激励骰', 'Choose inspiration die')}</span><select className={combatInput} aria-label={l('选择激励骰', 'Choose inspiration die')} value={moteKeep} onChange={(event) => setMoteKeep(event.target.value as typeof moteKeep)}><option value="higher">{l('较高值', 'Higher result')}</option><option value="lower">{l('较低值', 'Lower result')}</option><option value="first">{l('第一颗', 'First die')}</option><option value="second">{l('第二颗', 'Second die')}</option></select></label>}
        {moteAttack && <><label className="block space-y-1"><span>{l('原攻击的目标', 'Original attack target')}</span><input className={combatInput} maxLength={100} value={moteTarget} onChange={(event) => setMoteTarget(event.target.value)} /></label><label className="block space-y-1"><span>{l('附近其他目标（逗号分隔）', 'Other nearby targets (comma separated)')}</span><input className={combatInput} value={nearby} onChange={(event) => setNearby(event.target.value)} /></label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={moteRange} onChange={(event) => setMoteRange(event.target.checked)} />{l('附近所选目标由诗人看见，均在原攻击目标 5 尺内', 'The bard can see the selected nearby creatures, all within 5 ft of the attack target')}</label></>}
        {grant.mote && purpose === 'save' && <p>{l('潜能微尘：使用激励骰后立即获得骰点＋诗人魅力修正的临时生命，至少 1 点；不要求豁免成功。', 'Mote: immediately gain temporary HP equal to the die + bard Charisma modifier, minimum 1; the save need not succeed.')}</p>}
        {purpose.startsWith('spell-') && <label className="block space-y-1"><span>{l('法术影响的目标', 'Affected spell target')}</span><input className={combatInput} maxLength={100} value={spellTarget} onChange={(e) => setSpellTarget(e.target.value)} /></label>}
        <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} /><span>{l('使用实体激励骰', 'Use physical inspiration die')}</span></label>
        {manual && <label className="block space-y-1"><span>{l('激励骰点', 'Inspiration die result')}</span><input className={combatInput} type="number" min={1} max={grant.sides} value={roll} onChange={(e) => setRoll(e.target.value)} /></label>}
        <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={timing} onChange={(e) => setTiming(e.target.checked)} /><span>{['check', 'attack', 'save'].includes(purpose) ? l('目标选择现在使用，尚未宣布成败', 'Target chooses to use it before success/failure is announced') : purpose === 'ac' ? l('已看到攻击骰，尚未确定命中', 'Attack roll seen; hit/miss not determined yet') : l('目标正在结算这次武器伤害或法术', 'Target is resolving this weapon damage or spell')}</span></label>
        {purpose === 'ac' && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={reaction} onChange={(e) => setReaction(e.target.checked)} /><span>{l('目标消耗自己的反应', 'Target spends its own reaction')}</span></label>}
        <button className={combatPrimary} disabled={disabled} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'use-inspiration', grantId: grant.id, purpose, base: value, roll: rolled, timingConfirmed: true, reactionAvailable: reaction, spellTarget: spellTarget.trim() || undefined, moteReroll: moteCheck && reroll, moteKeep: moteCheck && reroll && manual ? moteKeep : 'higher', secondRoll: moteCheck && reroll && manual ? Number(second) : undefined, moteAttack: moteAttack ? { target: moteTarget, nearby: moteTargets, visibleWithin5: true } : undefined }); }}>{l('使用这颗激励骰', 'Use this inspiration die')}</button>
      </>}
    {!grant.pending&&<LinkedInspiration character={character} grant={grant} zh={zh} busy={busy} onAction={onAction}/>}
    <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-inspiration', grantId: grant.id })}>{l('已在桌上使用／结束记录', 'Used at table / end record')}</button>
    {resolution.error && <p role="alert">{l('未结算，请刷新并检查目标记录。', 'Not resolved; refresh and check the target record.')}</p>}
  </article>;
}

export function BardEffectsPanel(props: Props) {
  const { character, zh, busy, onAction } = props;
  const l = (cn: string, en: string) => zh ? cn : en;
  const state = readCombatState(character.combat_state_json).classState.bard;
  const resolution = useCombatResolution(character, busy, onAction);
  const [save, setSave] = useState<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'>('wis');
  const [against, setAgainst] = useState<'charmed' | 'frightened'>('charmed');
  const [disadvantage, setDisadvantage] = useState(false);
  const combat = readCombatState(character.combat_state_json);
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  const lastResult = combat.classState.events.find((entry) => /Inspiration|Countercharm|Song of Rest/.test(entry.nameEn));
  if (!state.grants.length && !state.countercharmEnds && !lastResult) return null;
  return <section className="space-y-3 rounded-lg border border-[#c9c2b8] bg-[#fffdfa] p-4" data-testid="bard-effects">
    <h3 className="font-semibold">{l('激励与表演', 'Inspiration & performance')}</h3>
    {state.grants.map((grant) => <InspirationCard key={grant.id} {...props} grant={grant} />)}
    {state.grants.length > 0 && <><p className="text-sm">{l('外部目标的结果在目标卡落实；自身回合推进计时，场外可手动推进。', 'Apply external results on the target sheet. Your turns advance timers; advance manually outside combat.')}</p><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'inspiration-time', minutes: 1 })}>{l('场外经过 1 分钟', '1 minute passes outside combat')}</button></>}
    {state.countercharmEnds > 0 && <div className="space-y-2 text-sm" data-testid="countercharm-effect"><strong>{l('反迷惑生效', 'Countercharm active')}</strong><p>{l(`经过 ${state.countercharmEnds} 次自身回合结束后到期；30 尺内能听见的友方有效。`, `Expires after ${state.countercharmEnds} ends of your turn; affects allies within 30 ft who can hear.`)}</p><p>{l('自身魅惑／恐惧豁免', 'Your charm / fear saving throw')}</p>
      <select className={combatInput} aria-label={l('反迷惑豁免属性', 'Countercharm save ability')} value={save} onChange={(e) => setSave(e.target.value as typeof save)}>{(['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map((key, i) => <option key={key} value={key}>{(zh ? ['力量', '敏捷', '体质', '智力', '感知', '魅力'] : ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'])[i]}</option>)}</select>
      <select className={combatInput} aria-label={l('豁免的状态', 'Condition saved against')} value={against} onChange={(e) => setAgainst(e.target.value as typeof against)}><option value="charmed">{l('魅惑', 'Charmed')}</option><option value="frightened">{l('恐惧', 'Frightened')}</option></select>
      <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={disadvantage} onChange={(e) => setDisadvantage(e.target.checked)} />{l('同时具有劣势', 'Also has disadvantage')}</label><button className={combatPrimary} disabled={busy || activeConditions(character, combat).has('deafened')} onClick={() => void resolution.run({ ability: 'countercharm-save', save, against, canHear: true, disadvantage })}>{l('掷自身豁免', 'Roll your save')}</button>
      <div className="flex flex-wrap gap-2"><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-countercharm', reason: 'silenced' })}>{l('被噤声 · 结束', 'Silenced · end')}</button><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-countercharm', reason: 'voluntary' })}>{l('自愿结束', 'End voluntarily')}</button></div>
    </div>}
    {(event || lastResult) && <p role="status" className="text-sm">{zh ? (event || lastResult)!.summary : (event || lastResult)!.summaryEn}</p>}
    {resolution.error && <p role="alert">{l('未结算，请检查当前表演与状态。', 'Not resolved; check the current performance and conditions.')}</p>}
  </section>;
}

function SongOfRestControls({ character, zh, busy, onAction }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const [target, setTarget] = useState(''); const [confirmed, setConfirmed] = useState(false); const [roll, setRoll] = useState('');
  const resolution = useCombatResolution(character, busy, onAction);
  const sides = songOfRestDie(character); const manual = roll.trim() ? Number(roll) : undefined;
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  const disabled = busy || cannotAct(character, combat) || !combat.classState.bard.shortRestReady || !confirmed || !target.trim()
    || target.trim().toLowerCase() === character.name.trim().toLowerCase() || combat.classState.bard.restTargets.includes(target.trim().toLowerCase())
    || (manual !== undefined && (!Number.isInteger(manual) || manual < 1 || manual > sides));
  return <div className="space-y-2 text-sm" data-testid="class-controls-song-of-rest"><p>{l(`休憩曲额外治疗 1d${sides}；每个目标在同次短休只结算一次。`, `Song of Rest heals an extra 1d${sides}; once per target per short rest.`)} <a className="underline" href="#character-rest">{l('自身治疗在短休中结算', 'Resolve self healing with the short rest')}</a></p>
    {!combat.classState.bard.shortRestReady && <p>{l('先完成短休，再在这里结算友方的额外治疗。', 'Complete a short rest before resolving extra healing for allies here.')}</p>}
    <label className="block space-y-1"><span>{l('友方目标名称', 'Friendly target name')}</span><input className={combatInput} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} /></label>
    <label className="block space-y-1"><span>{l('休憩曲实体骰点（留空自动掷骰）', 'Physical Song of Rest die (blank to roll)')}</span><input className={combatInput} type="number" min={1} max={sides} value={roll} onChange={(e) => setRoll(e.target.value)} /></label>
    <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{l('本次短休中我进行了表演，目标能听见，且消耗生命骰恢复了 HP', 'I performed during this short rest; the target could hear and regained HP by spending Hit Dice')}</span></label>
    <button className={combatPrimary} disabled={disabled} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'song-of-rest', target, roll: manual, eligibleTarget: true }).then((ok) => { if (ok) { setTarget(''); setConfirmed(false); } }); }}>{l('结算目标的额外治疗', 'Resolve target extra healing')}</button>
    {event && <p role="status">{zh ? event.summary : event.summaryEn}</p>}{resolution.error && <p role="alert">{l('未结算，请检查本次短休与目标。', 'Not resolved; check the current short rest and target.')}</p>}
  </div>;
}
