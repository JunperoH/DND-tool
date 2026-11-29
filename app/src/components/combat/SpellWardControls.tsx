import { useState } from 'react';
import type { CharacterAction } from '../../../shared/character-action';
import type { CharacterRecord } from '../../../shared/character-document';
import type { SpellWard } from '../../../shared/spell-ward-state';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

const eventNames = {
  'snare-step': ['踏入圈套', 'Stepped into the snare'],
  'snare-escape': ['回合结束 · 挣脱', 'End of turn · escape'],
  'cordon-entry': ['本回合首次进入 30 尺内', 'First entry within 30 feet this turn'],
  'cordon-turn-end': ['目标在 30 尺内结束自己的回合', 'Target ends its turn within 30 feet'],
  'guardian-entry': ['敌对生物本回合首次移动到 10 尺内', 'Hostile creature first moves within 10 feet this turn'],
  investigation: ['智力（调查）', 'Intelligence (Investigation)'],
  arcana: ['智力（奥秘）', 'Intelligence (Arcana)'],
} as const;
type Mode = 'normal' | 'advantage' | 'disadvantage';
const integer = (text: string, min: number, max: number) => !!text.trim() && Number.isInteger(Number(text)) && Number(text) >= min && Number(text) <= max;

function RollFields({zh, bonus, setBonus, mode, setMode, label}: {zh: boolean; bonus: string; setBonus: (value: string) => void;
  mode: Mode; setMode: (value: Mode) => void; label: string}) {
  return <>
    <label className="block">{label}<input className={combatInput} value={bonus} type="number" min={-100} max={100} onChange={event => setBonus(event.target.value)} /></label>
    <label className="block">{zh ? '投掷方式' : 'Roll mode'}<select className={combatInput} value={mode} onChange={event => setMode(event.target.value as Mode)}>
      <option value="normal">{zh ? '普通' : 'Normal'}</option>
      <option value="advantage">{zh ? '优势' : 'Advantage'}</option>
      <option value="disadvantage">{zh ? '劣势' : 'Disadvantage'}</option>
    </select></label>
  </>;
}

export function SpellWardControls({ward, castId, character, zh, busy, onAction}: {ward: SpellWard & {dc: number}; castId: string; character: CharacterRecord;
  zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, onAction);
  const [location, setLocation] = useState(''), [placed, setPlaced] = useState(false);
  const [ammo, setAmmo] = useState<'arrow' | 'bolt'>('arrow'), [exempt, setExempt] = useState('');
  const [target, setTarget] = useState(''), [turn, setTurn] = useState('1'), [triggered, setTriggered] = useState(false);
  const [size, setSize] = useState<'small' | 'medium' | 'large'>('medium');
  const [eventKind, setEventKind] = useState<'cordon-entry' | 'cordon-turn-end'>('cordon-entry');
  const [bonus, setBonus] = useState('0'), [mode, setMode] = useState<Mode>('normal');
  const [actor, setActor] = useState(''), [checked, setChecked] = useState(false), [checkKind, setCheckKind] = useState<'investigation' | 'arcana'>('investigation');
  const [checkBonus, setCheckBonus] = useState('0'), [checkMode, setCheckMode] = useState<Mode>('normal');
  const [resistant, setResistant] = useState(false), [vulnerable, setVulnerable] = useState(false), [immune, setImmune] = useState(false);
  const [reduction, setReduction] = useState('0'), [applied, setApplied] = useState(false);
  const {pending, latest, caught} = ward;
  const snare = ward.kind === 'snare', cordon = ward.kind === 'cordon-of-arrows';
  const placement = ward.fixedLocation ?? location.trim(), ignored = exempt.split(/[,，\n]/).map(value => value.trim()).filter(Boolean);
  const event = snare ? caught ? {kind:'snare-escape' as const, turn:Number(turn), targetTurnEnded:true as const}
      : {kind:'snare-step' as const, target:target.trim(), size, steppedOnGround:true as const}
    : cordon && eventKind === 'cordon-entry' ? {kind:'cordon-entry' as const, target:target.trim(), turn:Number(turn), firstEntry:true as const}
    : cordon ? {kind:'cordon-turn-end' as const, target:target.trim(), turn:Number(turn), endedWithinRange:true as const}
    : {kind:'guardian-entry' as const, target:target.trim(), turn:Number(turn), hostileFirstMovement:true as const};
  const arcana = !!caught && checkKind === 'arcana';
  const final = pending ? Math.max(0, (immune ? 0 : Math.floor(pending.dealt / (resistant ? 2 : 1)) * (vulnerable ? 2 : 1)) - (Number(reduction) || 0)) : 0;
  const placeReason = snare ? l('已在触及的地面画出 5 尺半径的绳圈', 'The 5-foot rope circle was laid on reachable ground')
    : cordon ? l('已把所选非魔法弹药插入射程内的地面', 'The chosen nonmagical ammunition was planted within range')
    : l('守卫已在射程内可见、未被占据的位置出现', 'The guardian appeared in an unoccupied visible space within range');
  const triggerReason = event.kind === 'snare-step' ? l('目标实际踏入了圈套内的地面', 'Target stepped onto ground inside the circle')
    : event.kind === 'snare-escape' ? l('受束缚目标已结束自己的回合', 'The restrained creature ended its turn')
    : eventNames[event.kind][zh ? 0 : 1];
  const advance = (seconds: number) => void resolution.run({ability:'spell-ward-time',castId,seconds,elapsedConfirmed:true});
  return <section className="space-y-3 rounded border border-border p-3" data-testid="spell-ward">
    <header className="space-y-1">
      <h4 className="font-semibold">{snare ? l('圈套术 · 触发与挣脱', 'Snare · triggering and escape')
        : cordon ? l('警戒箭阵 · 弹药与触发', 'Cordon of Arrows · ammunition and triggers')
        : l('信仰守卫 · 移动触发', 'Guardian of Faith · movement triggers')}</h4>
      <p>{l('法术豁免', 'Spell save')} DC {ward.dc} {ward.placement && ` · ${ward.placement.location}`}</p>
      {cordon && <p data-testid="ward-ammo">{l('剩余弹药', 'Ammunition remaining')} · {ward.remainingAmmo}</p>}
      {!snare && !cordon && <div>
        <p data-testid="ward-damage-dealt">{l('累计实际伤害', 'Total damage dealt')} · {ward.damageDealt} / 60</p>
        <progress aria-label={l('累计实际伤害', 'Total damage dealt')} className="w-full accent-primary" value={Math.min(60, ward.damageDealt ?? 0)} max={60} />
      </div>}
      {ward.placement?.exempt.length ? <p>{l('豁免名单', 'Exempt creatures')} · {ward.placement.exempt.join('、')}</p> : null}
      {caught && <p>{caught} · {l('束缚，倒吊在离地 3 尺处', 'Restrained and hanging 3 feet above the ground')}</p>}
      {ward.phase === 'ended' && <p>{l('法术效果已结束', 'Ward has ended')}</p>}
    </header>
    {ward.phase === 'placing' && <fieldset className="space-y-2" disabled={busy}>
      <legend>{l('登记布置', 'Record placement')}</legend>
      <label className="block">{l('布置位置', 'Placement position')}<input className={combatInput} value={placement} maxLength={120} readOnly={!!ward.fixedLocation} onChange={event => setLocation(event.target.value)} /></label>
      {cordon && <>
        <label className="block">{l('弹药类型', 'Ammunition type')}<select className={combatInput} value={ammo} onChange={event => setAmmo(event.target.value as typeof ammo)}>
          <option value="arrow">{l('箭', 'Arrows')}</option><option value="bolt">{l('弩矢', 'Bolts')}</option>
        </select></label>
        <label className="block">{l('豁免名单（每行一个）', 'Exempt creatures (one per line)')}<textarea className={combatInput} value={exempt} onChange={event => setExempt(event.target.value)} /></label>
      </>}
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={placed} onChange={event => setPlaced(event.target.checked)} />{placeReason}</label>
      <button className={combatPrimary} disabled={!placement || !placed || ignored.length > 40 || ignored.some(value => value.length > 100) ||
        new Set(ignored.map(value => value.toLowerCase())).size !== ignored.length}
        onClick={() => void resolution.run({ability:'spell-ward-place',castId,placement:{location:placement,confirmed:true,ammunition:cordon ? ammo : undefined,exempt:ignored}})}>
        {l('确认布置', 'Confirm placement')}
      </button>
    </fieldset>}
    {ward.phase === 'active' && !pending && <fieldset className="space-y-2" disabled={busy}>
      <legend>{l('触发敏捷豁免', 'Trigger Dexterity save')}</legend>
      {!caught && <label className="block">{l('触发目标', 'Triggering target')}<input className={combatInput} maxLength={100} value={target} onChange={event => setTarget(event.target.value)} /></label>}
      {snare && !caught && <label className="block">{l('目标体型', 'Target size')}<select className={combatInput} value={size} onChange={event => setSize(event.target.value as typeof size)}>
        <option value="small">{l('小型', 'Small')}</option><option value="medium">{l('中型', 'Medium')}</option><option value="large">{l('大型', 'Large')}</option>
      </select></label>}
      {cordon && <label className="block">{l('弹药触发方式', 'Ammunition trigger')}<select className={combatInput} value={eventKind} onChange={event => {setEventKind(event.target.value as typeof eventKind);setTriggered(false);}}>
        {(['cordon-entry','cordon-turn-end'] as const).map(kind => <option key={kind} value={kind}>{eventNames[kind][zh ? 0 : 1]}</option>)}
      </select></label>}
      {'turn' in event && <label className="block">{l('触发回合编号', 'Trigger turn number')}<input className={combatInput} type="number" min={1} value={turn} onChange={event => setTurn(event.target.value)} />
        <span>{l('同一回合沿用相同编号。', 'Keep the same number for events on the same turn.')}</span></label>}
      <RollFields {...{zh, bonus, setBonus, mode, setMode}} label={l('敏捷豁免加值', 'Dexterity save modifier')} />
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={triggered} onChange={event => setTriggered(event.target.checked)} />{triggerReason}</label>
      <button className={combatPrimary} disabled={!triggered || !integer(bonus,-100,100) || !caught && !target.trim() || 'turn' in event && !integer(turn,1,Number.MAX_SAFE_INTEGER)}
        onClick={() => void resolution.run({ability:'spell-ward-trigger',castId,event,bonus:Number(bonus),mode}).then(saved => {if (saved) setTriggered(false);})}>
        {l('掷敏捷豁免', 'Roll Dexterity save')}
      </button>
    </fieldset>}
    {snare && ward.phase === 'active' && <details>
      <summary className="min-h-10 cursor-pointer">{l('调查圈套或用奥秘解除', 'Investigate or release the snare with Arcana')}</summary>
      <fieldset className="space-y-2" disabled={busy}>
        {caught && <label className="block">{l('检定目的', 'Check purpose')}<select className={combatInput} value={checkKind} onChange={event => {setCheckKind(event.target.value as typeof checkKind);setChecked(false);}}>
          <option value="investigation">{l('调查 · 发现圈套', 'Investigation · discover the snare')}</option>
          <option value="arcana">{l('奥秘 · 解除束缚', 'Arcana · free the creature')}</option>
        </select></label>}
        <label className="block">{l('检定者', 'Creature making the check')}<input className={combatInput} maxLength={100} value={actor} onChange={event => setActor(event.target.value)} /></label>
        <RollFields zh={zh} bonus={checkBonus} setBonus={setCheckBonus} mode={checkMode} setMode={setCheckMode} label={arcana ? l('奥秘检定加值', 'Arcana modifier') : l('调查检定加值', 'Investigation modifier')} />
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} />
          {arcana ? l('检定者可触及受束缚生物并已花费动作', 'Creature can reach the restrained target and spent its action') : l('检定者正在调查圈套位置', 'Creature is investigating the location of the snare')}
        </label>
        <button className={combatButton} disabled={!actor.trim() || !checked || !integer(checkBonus,-100,100)}
          onClick={() => void resolution.run({ability:'spell-ward-check',castId,actor:actor.trim(),mode:checkMode,bonus:Number(checkBonus),
            check:arcana ? {kind:'arcana',canReach:true,spentAction:true} : {kind:'investigation',inspectedCircle:true}}).then(saved => {if (saved) setChecked(false);})}>
          {arcana ? l('掷智力（奥秘）', 'Roll Intelligence (Arcana)') : l('掷智力（调查）', 'Roll Intelligence (Investigation)')}
        </button>
      </fieldset>
    </details>}
    {latest && <p data-testid="ward-latest">{latest.target} · {eventNames[latest.event as keyof typeof eventNames]?.[zh ? 0 : 1]} · {latest.total ?? '—'} · {
      latest.result === 'passed' ? l('成功', 'Passed') : l('失败', 'Failed')}{latest.damage !== undefined && l(` · 实际伤害 ${latest.damage}`, ` · ${latest.damage} damage dealt`)}</p>}
    {pending && <fieldset className="space-y-2" disabled={busy} data-testid="ward-pending-damage">
      <legend>{l('本次实际伤害', 'Actual damage dealt')} · {pending.target}</legend>
      <p>{cordon ? '1d6' : l('固定', 'Fixed')} {pending.rolled} · {cordon ? l('穿刺', 'Piercing') : l('光耀', 'Radiant')} · {l('豁免后', 'After save')} {pending.dealt}</p>
      <div className="flex flex-wrap gap-3">
        <label><input type="checkbox" checked={resistant} onChange={event => setResistant(event.target.checked)} /> {l('抗性', 'Resistance')}</label>
        <label><input type="checkbox" checked={vulnerable} onChange={event => setVulnerable(event.target.checked)} /> {l('易伤', 'Vulnerability')}</label>
        <label><input type="checkbox" checked={immune} onChange={event => setImmune(event.target.checked)} /> {l('伤害免疫', 'Damage immunity')}</label>
      </div>
      <label className="block">{l('其他减伤', 'Other reduction')}<input className={combatInput} type="number" min={0} max={100} value={reduction} onChange={event => setReduction(event.target.value)} /></label>
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={applied} onChange={event => setApplied(event.target.checked)} />{l('已在目标卡落实', 'Applied on the target sheet')} · {final}</label>
      <button className={combatPrimary} disabled={!applied || !integer(reduction,0,100)} onClick={() => void resolution.run({ability:'spell-ward-apply',castId,saveId:pending.saveId,
        resistant,vulnerable,immune,otherReduction:Number(reduction),appliedOnTarget:true}).then(saved => {if (saved) {setApplied(false);setResistant(false);setVulnerable(false);setImmune(false);setReduction('0');}})}>
        {l('登记实际伤害', 'Record damage dealt')}
      </button>
    </fieldset>}
    <div className="flex flex-wrap items-center gap-2">
      {ward.remainingSeconds > 0 && <>
        <span>{l(`剩余 ${ward.remainingSeconds} 秒`, `${ward.remainingSeconds} seconds remaining`)}</span>
        <button className={combatButton} disabled={busy} onClick={() => advance(ward.remainingSeconds)}>{l('经过剩余时间', 'Remaining time elapsed')}</button>
        <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ability:'spell-ward-end',castId,dispelled:true})}>{l('已解除魔法', 'Dispelled')}</button>
      </>}
      {ward.phase === 'ended' && !pending && <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ability:'spell-ward-close',castId})}>{l('关闭结算记录', 'Close ward record')}</button>}
    </div>
    {resolution.error && <p role="alert">{l('结算未保存，请核对触发回合和目标资格。', 'The event was not saved. Check the trigger turn and target eligibility.')}</p>}
  </section>;
}
