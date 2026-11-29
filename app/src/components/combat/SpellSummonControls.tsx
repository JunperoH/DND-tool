import { useState } from 'react';
import type { CharacterAction } from '../../../shared/character-action';
import type { CharacterRecord } from '../../../shared/character-document';
import type { desktopSpellSummon } from '../../../shared/spell-summons';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';
import { DevilPositionFields, SpellDevilControls, devilPlacement, emptyDevilPosition } from './SpellDevilControls';

const signed = (value: number) => value >= 0 ? `+${value}` : String(value);
const challenge = (value: number) => value > 0 && value < 1 ? `1/${1 / value}` : String(value);
const integerWithin = (text: string, min: number, max: number) => text.trim() !== '' && Number.isInteger(Number(text)) && Number(text) >= min && Number(text) <= max;
type WardDraft = {enabled: boolean; location: string; confirmed: boolean};
export const emptyDemonWard: WardDraft = {enabled: false, location: '', confirmed: false};
export const wardReady = (ward: WardDraft) => !ward.enabled || !!ward.location.trim() && ward.confirmed;
export const wardChoice = (ward: WardDraft) => ward.enabled ? {location: ward.location.trim(), freshHumanoidBlood: true as const} : undefined;

export function DemonWardFields({zh, value, onChange}: {zh: boolean; value: WardDraft; onChange: (value: WardDraft) => void}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  return <>
    <label className="flex min-h-10 items-center gap-2">
      <input type="checkbox" checked={value.enabled} onChange={event => onChange({...value, enabled: event.target.checked})} />
      {l('施法时画下鲜血保护圈', 'Draw a protective blood circle as part of the casting')}
    </label>
    {value.enabled && <>
      <label className="block">{l('保护圈位置', 'Protective circle position')}
        <input className={combatInput} maxLength={120} value={value.location} onChange={event => onChange({...value, location: event.target.value})} />
      </label>
      <label className="flex min-h-10 items-center gap-2">
        <input type="checkbox" checked={value.confirmed} onChange={event => onChange({...value, confirmed: event.target.checked})} />
        {l('确认使用了过去 24 小时内被杀死的类人生物鲜血', 'Confirm blood from a humanoid killed within the past 24 hours')}
      </label>
    </>}
  </>;
}

export function SpellSummonControls({summon, character, zh, busy, onAction}: {
  summon: NonNullable<ReturnType<typeof desktopSpellSummon>>; character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, onAction);
  const [name, setName] = useState(''), [location, setLocation] = useState(''), [legal, setLegal] = useState(false);
  const [ward, setWard] = useState(emptyDemonWard);
  const [devilDraft, setDevilDraft] = useState(emptyDevilPosition);
  const [initiativeMod, setInitiativeMod] = useState('');
  const [order, setOrder] = useState('');
  const [saveMod, setSaveMod] = useState(''), [turnEnded, setTurnEnded] = useState(false), [trueName, setTrueName] = useState(false);
  const [mode, setMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal'), [loss, setLoss] = useState('1');
  const ref = {castId: summon.cast.id};
  const greater = summon.kind === 'summon-greater-demon';
  const devil = summon.kind === 'infernal-calling';
  const devilChoice = devil ? devilPlacement(devilDraft, summon.formation.challenge) : undefined;
  const present = summon.phase === 'present', lingering = summon.phase === 'lingering', pending = summon.phase === 'pending-linger';
  const last = summon.saves.at(-1), nextTurn = summon.completedTurns + 1;
  const fromGlyph = summon.cast.glyphRelease?.target;
  const advance = (seconds: number) => void resolution.run({ability: 'spell-summon-time', ...ref, seconds, elapsedConfirmed: true});
  return <section className="space-y-3 rounded border border-border p-3" data-testid="demon-summon">
    <h4 className="font-semibold">{devil ? l('地狱呼唤 · 魔鬼召唤', 'Infernal Calling · summon a devil') : greater ? l('高等恶魔 · 召唤与控制', 'Greater demon · summoning and control') : l('低等恶魔 · 召唤群组', 'Lesser demons · summoned group')}</h4>
    <p data-testid="demon-formation">{summon.formation.die !== undefined && `1d6 = ${summon.formation.die} · `}
      {l(`召唤 ${summon.formation.count} 个`, `Summon ${summon.formation.count}`)} · CR ≤ {challenge(summon.formation.challenge)}
    </p>
    {fromGlyph && <p>{l('刻纹初始攻击目标', 'Initial glyph attack target')} · {fromGlyph}</p>}
    {summon.position && <p>{summon.position.name} · {summon.position.location}{summon.position.devil && ` · CR ${challenge(summon.position.devil.challenge)}`}</p>}
    {summon.position?.ward && present && <p>{l('鲜血保护圈', 'Protective blood circle')} · {summon.position.ward.location} · {l('恶魔无法穿越、损坏保护圈或攻击圈中生物。', 'The demons cannot cross or damage the circle or target creatures inside it.')}</p>}
    {summon.phase === 'placing' && <fieldset className="space-y-2" disabled={busy}>
      <legend>{l('登记召唤位置', 'Place the summoned creature or group')}</legend>
      <label className="block">{devil ? l('魔鬼名称', 'Devil name') : greater ? l('恶魔名称', 'Demon name') : l('主持人确认的恶魔群组', 'GM-confirmed demon group')}
        <input className={combatInput} maxLength={100} value={summon.metamagicTarget ?? name} readOnly={!!summon.metamagicTarget} onChange={event => setName(event.target.value)} />
      </label>
      <label className="block">{l('召唤位置', 'Summoning position')}<input className={combatInput} maxLength={120} value={location} onChange={event => setLocation(event.target.value)} /></label>
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={legal} onChange={event => setLegal(event.target.checked)} />
        {l('确认挑战等级符合上限，位置在射程内、可见且未被占据', 'Confirm the CR limit and unoccupied visible spaces within range')}
      </label>
      {devil ? <DevilPositionFields limit={summon.formation.challenge} zh={zh} value={devilDraft} onChange={setDevilDraft} />
        : <DemonWardFields zh={zh} value={ward} onChange={setWard} />}
      <button className={combatPrimary} disabled={!(summon.metamagicTarget ?? name.trim()) || !location.trim() || !legal || (devil ? !devilChoice : !wardReady(ward))}
        onClick={() => void resolution.run({ability: 'spell-summon-place', ...ref, position: {name: summon.metamagicTarget ?? name.trim(),
          location: location.trim(), legalSpaces: true, ward: devil ? undefined : wardChoice(ward), devil: devilChoice}})}>{l('确认召唤位置', 'Confirm summoning position')}</button>
    </fieldset>}
    {present && !summon.initiative && <fieldset className="space-y-2" disabled={busy}>
      <legend>{devil ? l('魔鬼独立先攻', 'Devil initiative') : greater ? l('恶魔独立先攻', 'Demon initiative') : l('恶魔群组先攻', 'Demon group initiative')}</legend>
      <label className="block">{l('召唤物先攻加值', 'Summoned initiative modifier')}
        <input className={combatInput} type="number" min={-30} max={50} value={initiativeMod} onChange={event => setInitiativeMod(event.target.value)} />
      </label>
      <button className={combatPrimary} disabled={!integerWithin(initiativeMod, -30, 50)}
        onClick={() => void resolution.run({ability: 'spell-summon-initiative', ...ref, bonus: Number(initiativeMod)})}>{l('掷召唤先攻', 'Roll summoned initiative')}</button>
    </fieldset>}
    {summon.initiative && <p>{l('先攻', 'Initiative')} · 1d20 [{summon.initiative.die}] {signed(summon.initiative.bonus)} = {summon.initiative.total}</p>}
    {!devil && (present || pending || lingering) && <p>{l(`剩余 ${summon.remainingCreatures} 个`, `${summon.remainingCreatures} remaining`)} · {summon.uncontrolled
      ? l('敌对，追击最近的非恶魔', 'Hostile. Pursues the nearest non-demons.')
      : l('仍受控制', 'Controlled')}</p>}
    {present && greater && !summon.uncontrolled && !fromGlyph && !summon.command && <p>{l('无命令时，恶魔会攻击触及范围内曾攻击它的生物。', 'Without a command, the demon attacks creatures in reach that attacked it.')}</p>}
    {summon.command && <p>{l(`恶魔第 ${summon.command.demonTurn} 回合命令`, `Command for demon turn ${summon.command.demonTurn}`)} · {summon.command.text}</p>}
    {summon.canCommand && <div className="space-y-2">
      <label className="block">{l('给恶魔的口头命令', 'Verbal command for the demon')}<input className={combatInput} maxLength={200} value={order} placeholder={l('你在自己回合下达的命令', 'An order you gave on your turn')} onChange={event => setOrder(event.target.value)} /></label>
      <button className={combatButton} disabled={busy || !order.trim()} onClick={() => void resolution.run({ability: 'spell-summon-command', ...ref, text: order.trim()})
        .then(saved => { if (saved) setOrder(''); })}>{l('记录命令', 'Record command')}</button>
    </div>}
    {last && <p data-testid="demon-save-result">{l(`第 ${last.number} 回合 · 魅力豁免`, `Turn ${last.number} · Charisma save`)} · DC {last.dc} · {last.careful
      ? l('谨慎法术自动成功', 'Careful Spell automatically passed')
      : `d20 [${last.dice.join(', ')}] ${signed(last.bonus)} = ${last.total} · ${last.passed ? l('成功，失控', 'Passed. Uncontrolled.') : l('失败，仍受控制', 'Failed. Still controlled.')}`}
    </p>}
    {summon.canSave && <fieldset className="space-y-2" disabled={busy}>
      <legend>{l(`恶魔第 ${nextTurn} 回合结束 · 魅力豁免 DC ${summon.dc}`, `End of demon turn ${nextTurn} · Charisma save DC ${summon.dc}`)}</legend>
      <label className="block">{l('恶魔魅力豁免加值', 'Demon Charisma save modifier')}<input className={combatInput} type="number" min={-30} max={50} value={saveMod} onChange={event => setSaveMod(event.target.value)} /></label>
      <label className="block">{l('其他优势或劣势', 'Other advantage or disadvantage')}<select className={combatInput} value={mode} onChange={event => setMode(event.target.value as typeof mode)}>
        <option value="normal">{l('普通', 'Normal')}</option><option value="advantage">{l('优势', 'Advantage')}</option><option value="disadvantage">{l('劣势', 'Disadvantage')}</option>
      </select></label>
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={trueName} onChange={event => setTrueName(event.target.checked)} />{l('念出了恶魔的真名，施加劣势', 'Spoke the demon’s true name, imposing disadvantage')}</label>
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={turnEnded} onChange={event => setTurnEnded(event.target.checked)} />{l('确认该恶魔的回合已经结束', 'Confirm the demon ended its turn')}</label>
      <button className={combatPrimary} disabled={!turnEnded || !integerWithin(saveMod, -30, 50)}
        onClick={() => void resolution.run({ability: 'spell-summon-save', ...ref, number: nextTurn, mode, bonus: Number(saveMod), trueNameSpoken: trueName, turnEnded: true})
          .then(saved => { if (saved) {setTurnEnded(false);setTrueName(false);} })}>{l('掷控制豁免', 'Roll control save')}</button>
    </fieldset>}
    {summon.devil && summon.devilOptions && <SpellDevilControls {...{summon, character, zh, busy, onAction}} />}
    {pending && <button className={combatPrimary} disabled={busy} onClick={() => void resolution.run({ability: 'spell-summon-linger', ...ref})}>
      {devil ? l('掷魔鬼逗留分钟数 · 3d6', 'Roll devil duration · 3d6 minutes') : l('掷失控逗留轮数 · 1d6', 'Roll uncontrolled duration · 1d6 rounds')}
    </button>}
    {summon.lingerRoll !== undefined && <p>{devil ? l('魔鬼逗留', 'Devil duration') : l('失控逗留', 'Uncontrolled duration')} · {
      devil ? `3d6 [${summon.devil?.lingeringDice?.join(', ')}]` : '1d6'} = {summon.lingerRoll} {devil ? l('分钟', 'minutes') : l('轮', 'rounds')}</p>}
    {!!summon.remainingSeconds && <div className="flex flex-wrap items-center gap-2">
      <span>{l(`剩余 ${summon.remainingSeconds} 秒`, `${summon.remainingSeconds} seconds remaining`)}</span>
      <button className={combatButton} disabled={busy} onClick={() => advance(Math.min(6, summon.remainingSeconds))}>{l('推进一轮时间', 'Advance one round of time')}</button>
      <button className={combatButton} disabled={busy} onClick={() => advance(summon.remainingSeconds)}>{l('经过剩余时间', 'Remaining time elapsed')}</button>
    </div>}
    {summon.canDismiss && <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ability: 'spell-summon-dismiss', ...ref, confirmConcentrationEnd: true})}>{l('结束本次专注', 'End concentration on this summon')}</button>}
    {(present || lingering || pending) && <fieldset className="space-y-2" disabled={busy}>
      <legend>{l('召唤物降至 0 生命值', 'Summoned creatures reduced to 0 HP')}</legend>
      {!greater && !devil && <label className="block">{l('本次降至 0 的数量', 'Creatures reduced to 0 HP')}
        <input className={combatInput} type="number" min={1} max={summon.remainingCreatures} value={loss} onChange={event => setLoss(event.target.value)} />
      </label>}
      <button className={combatButton} disabled={!greater && !devil && !integerWithin(loss, 1, summon.remainingCreatures)}
        onClick={() => void resolution.run({ability: 'spell-summon-loss', ...ref, count: greater || devil ? 1 : Number(loss), zeroHp: true})}>{l('登记消失', 'Record disappearance')}</button>
    </fieldset>}
    {summon.phase === 'ended' && <div className="flex flex-wrap items-center gap-2">
      <span>{l('召唤已结束', 'Summon ended')}</span>
      <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ability: 'spell-summon-close', ...ref})}>{l('关闭召唤记录', 'Close summon record')}</button>
    </div>}
    {resolution.error && <p role="alert">{l('召唤记录未更新，请核对当前阶段和输入。', 'The summon was not updated. Check the current phase and input.')}</p>}
  </section>;
}
