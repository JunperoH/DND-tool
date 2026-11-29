import { useState } from 'react';
import type { CharacterAction } from '../../../shared/character-action';
import type { CharacterRecord } from '../../../shared/character-document';
import type { desktopSpellSummon } from '../../../shared/spell-summons';
import { GeniusAfterControls } from './GeniusAfterControls';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type DevilDraft = {challenge: string; ruby: boolean; talisman: boolean};
export const emptyDevilPosition: DevilDraft = {challenge: '', ruby: false, talisman: false};
const crLabel = (value: number) => value > 0 && value < 1 ? `1/${1 / value}` : String(value);
const signed = (value: number) => value >= 0 ? `+${value}` : String(value);
export const devilPlacement = (draft: DevilDraft, limit: number) => draft.ruby && draft.challenge !== '' &&
  Number(draft.challenge) <= limit + Number(draft.talisman) ? {
    challenge: Number(draft.challenge), rubyConfirmed: true as const, talisman: draft.talisman ? true as const : undefined,
  } : undefined;

export function DevilPositionFields({limit, zh, value, onChange}: {limit: number; zh: boolean; value: DevilDraft; onChange: (next: DevilDraft) => void}) {
  const max = limit + Number(value.talisman);
  const ratings = [0, 0.125, 0.25, 0.5, ...Array.from({length: max}, (_, index) => index + 1)];
  return <>
    <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={value.talisman} onChange={event => onChange({...value, talisman: event.target.checked, challenge: ''})} />
      {zh ? '持有这名魔鬼的专属护符' : 'You hold this particular devil’s talisman'}
    </label>
    <label className="block">{zh ? '魔鬼挑战等级' : 'Devil challenge rating'} · CR ≤ {max}
      <select className={combatInput} value={value.challenge} onChange={event => onChange({...value, challenge: event.target.value})}>
        <option value="">{zh ? '选择主持人确认的挑战等级' : 'Choose the GM-confirmed rating'}</option>
        {ratings.map(rating => <option key={rating} value={rating}>{crLabel(rating)}</option>)}
      </select>
    </label>
    <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={value.ruby} onChange={event => onChange({...value, ruby: event.target.checked})} />
      {zh ? '确认施法时备有至少 999 GP 的红宝石' : 'Confirm a ruby worth at least 999 GP was available when cast'}
    </label>
  </>;
}

type Summary = NonNullable<ReturnType<typeof desktopSpellSummon>>;
type Mode = 'normal' | 'advantage' | 'disadvantage';
type Skill = 'deception' | 'intimidation' | 'persuasion';
function DiceMode({label, mode, setMode, zh}: {label: string; mode: Mode; setMode: (mode: Mode) => void; zh: boolean}) {
  return <label className="block">{label}<select className={combatInput} value={mode} onChange={event => setMode(event.target.value as Mode)}>
    <option value="normal">{zh ? '普通' : 'Normal'}</option>
    <option value="advantage">{zh ? '优势' : 'Advantage'}</option>
    <option value="disadvantage">{zh ? '劣势' : 'Disadvantage'}</option>
  </select></label>;
}

export function SpellDevilControls({summon, character, zh, busy, onAction}: {
  summon: Summary; character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, onAction);
  const [text, setText] = useState('');
  const [method, setMethod] = useState<'contest' | 'willing'>('contest');
  const [skill, setSkill] = useState<Skill>('persuasion');
  const [insight, setInsight] = useState(''), [extra, setExtra] = useState(''), [reason, setReason] = useState('');
  const [casterMode, setCasterMode] = useState<Mode>('normal'), [insightMode, setInsightMode] = useState<Mode>('normal');
  const [trueName, setTrueName] = useState(false), [dieIndex, setDieIndex] = useState(0);
  const devil = summon.devil!, options = summon.devilOptions!;
  const castId = summon.cast.id;
  const talisman = !!summon.position?.devil?.talisman;
  const actual = talisman ? 'talisman' : devil.immune ? 'willing' : method;
  const bonus = options.bonuses.find(entry => entry.id === skill);
  const check = options.check, pending = devil.pending;
  const validBonus = (value: string) => Number.isInteger(Number(value)) && Number(value) >= -30 && Number(value) <= 50;
  const ready = text.trim() && (actual !== 'contest' || insight.trim() && validBonus(insight) && validBonus(extra) && (!Number(extra) || reason.trim()));
  const outcome = {willing: l('自愿服从', 'Willing service'), talisman: l('护符命令', 'Talisman command'),
    won: l('对抗成功', 'Contest won'), lost: l('对抗失败', 'Contest lost'), tied: l('对抗平局，维持原状', 'Contest tied. The situation is unchanged.')};
  const showRoll = (roll: {dice: number[]; bonus: number; total: number}) => `d20 [${roll.dice.join(', ')}] ${signed(roll.bonus)} = ${roll.total}`;
  return <div className="space-y-2" data-testid="infernal-orders">
    {summon.phase === 'present' && <p>{talisman ? l('护符使该魔鬼服从命令。', 'The talisman compels this devil.')
      : devil.immune ? l('魔鬼已免疫口头命令，仍可自愿提供服务。', 'The devil is immune to verbal commands and can still serve willingly.')
      : l('魔鬼由主持人操控。每个施法者回合可尝试下达一次口头命令。', 'The GM controls the devil. You can attempt one verbal command on each of your turns.')}</p>}
    {devil.last && <div data-testid="infernal-order-result">
      <p>{outcome[devil.last.outcome]} · {devil.last.text}</p>
      {devil.last.contest && <p>{l('施法者', 'Caster')} {showRoll(devil.last.contest.caster)} · {l('魔鬼洞悉', 'Devil Insight')} {showRoll(devil.last.contest.insight)}</p>}
    </div>}
    {devil.task && <div className="flex flex-wrap items-center gap-2">
      <span>{devil.task.text} · {devil.task.status === 'active' ? l('执行中', 'In progress') : devil.task.status === 'completed' ? l('已完成并回报', 'Completed and reported back') : l('已停止', 'Stopped')}</span>
      {devil.task.status === 'active' && summon.phase === 'present' && <>
        <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ability: 'spell-devil-task-end', castId, status: 'completed', confirmed: true})}>{l('登记命令完成并回报', 'Record task completed and reported')}</button>
        <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ability: 'spell-devil-task-end', castId, status: 'stopped', confirmed: true})}>{l('登记停止执行', 'Record task stopped')}</button>
      </>}
    </div>}
    {check && pending && <fieldset className="space-y-2" disabled={busy} data-testid="infernal-contest">
      <legend className="font-semibold">{l('结算魅力对抗洞悉', 'Resolve Charisma vs Insight')}</legend>
      <p>{zh ? check.name : check.nameEn} · {showRoll({...check.result, bonus: check.bonus})}
        {check.floor > 1 && l(` · d20 最低视为 ${check.floor}`, ` · d20 minimum ${check.floor}`)}</p>
      <p>{l('魔鬼感知（洞悉）', 'Devil Wisdom (Insight)')} · {showRoll(pending.insight)}</p>
      <GeniusAfterControls {...{character, zh, busy, onAction}} kind="check" id={check.id} />
      {check.canGuide && <div className="flex flex-wrap items-center gap-2">
        <label>{l('重掷的 d20', 'd20 to reroll')} <select className={combatInput} value={dieIndex} onChange={event => setDieIndex(Number(event.target.value))}>
          {check.result.dice.map((die, index) => <option key={index} value={index}>{index + 1} · {die}</option>)}
        </select></label>
        <button className={combatButton} onClick={() => void resolution.run({ability: 'magical-guidance', checkId: check.id, resultId: check.result.id, dieIndex, stillResolving: true})}>{l('魔法指引 · 消耗 1 术法点重掷', 'Magical Guidance · spend 1 point to reroll')}</button>
      </div>}
      <button className={combatPrimary} onClick={() => void resolution.run({ability: 'spell-devil-settle', castId, checkId: check.id, resultId: check.result.id}).then(saved => {if (saved) setDieIndex(0);})}>
        {l('确认对抗结果', 'Confirm contest result')}
      </button>
    </fieldset>}
    {options.canOrder && <fieldset className="space-y-2" disabled={busy}>
      <legend className="font-semibold">{l('本回合口头命令', 'Verbal command this turn')}</legend>
      <label className="block">{l('给魔鬼的口头命令', 'Verbal command for the devil')}<input className={combatInput} maxLength={200} value={text} onChange={event => setText(event.target.value)} /></label>
      {!talisman && !devil.immune && <label className="block">{l('命令方式', 'Command method')}<select className={combatInput} value={method} onChange={event => setMethod(event.target.value as typeof method)}>
        <option value="contest">{l('魅力对抗洞悉', 'Charisma vs Insight')}</option>
        <option value="willing">{l('主持人确认魔鬼自愿服从', 'GM confirms that the devil is willing')}</option>
      </select></label>}
      {actual === 'contest' && <>
        <label className="block">{l('施法者魅力技能', 'Caster Charisma skill')}<select className={combatInput} value={skill} onChange={event => setSkill(event.target.value as Skill)}>
          {options.bonuses.map(row => <option key={row.id} value={row.id}>{zh ? row.name : row.nameEn} {signed(row.bonus)}</option>)}
        </select></label>
        {bonus && bonus.floor > 1 && <p>{l(`技能骰最低 ${bonus.floor}`, `Skill die minimum ${bonus.floor}`)}</p>}
        <DiceMode zh={zh} label={l('施法者其他优势或劣势', 'Caster other advantage or disadvantage')} mode={casterMode} setMode={setCasterMode} />
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={trueName} onChange={event => setTrueName(event.target.checked)} />{l('念出魔鬼真名，施法者获得优势', 'Spoke the devil’s true name, granting caster advantage')}</label>
        <label className="block">{l('魔鬼洞悉加值', 'Devil Insight modifier')}<input className={combatInput} type="number" min={-30} max={50} value={insight} onChange={event => setInsight(event.target.value)} /></label>
        <DiceMode zh={zh} label={l('魔鬼洞悉投掷方式', 'Devil Insight roll mode')} mode={insightMode} setMode={setInsightMode} />
        <label className="block">{l('施法者其他调整', 'Other caster modifier')}<input className={combatInput} type="number" min={-30} max={50} value={extra} onChange={event => setExtra(event.target.value)} /></label>
        {!!Number(extra) && <label className="block">{l('调整来源', 'Modifier source')}<input className={combatInput} maxLength={150} value={reason} onChange={event => setReason(event.target.value)} /></label>}
      </>}
      <button className={combatPrimary} disabled={!ready} onClick={() => void resolution.run({ability: 'spell-devil-order', castId, text: text.trim(),
        order: actual === 'contest' ? {method: actual, skill, insightBonus: Number(insight), insightMode,
          casterMode, trueNameSpoken: trueName, extraBonus: Number(extra), extraReason: reason.trim()} : {method: actual}})
        .then(saved => {if (saved) {setText(''); setTrueName(false);}})}>
        {actual === 'contest' ? l('掷双方对抗检定', 'Roll both opposed checks') : actual === 'talisman' ? l('用护符下达命令', 'Command with talisman') : l('确认魔鬼自愿服从', 'Confirm willing service')}
      </button>
    </fieldset>}
    {options.canNextTurn && <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ability: 'spell-devil-next-turn', castId, beganOwnTurn: true})}>
      {l('已进入我的下一回合', 'My next turn has begun')}
    </button>}
    {resolution.error && <p role="alert">{l('魔鬼命令未保存，请核对当前回合和结果。', 'The devil command was not saved. Check the current turn and result.')}</p>}
  </div>;
}
