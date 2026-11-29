import { useState } from 'react';
import type { CharacterAction } from '../../../shared/character-action';
import type { CharacterRecord } from '../../../shared/character-document';
import { faithfulHoundSetupSchema, faithfulHoundSpellId } from '../../../shared/spell-faithful-hound-options';
import type { faithfulHoundControls } from '../../../shared/spell-faithful-hound';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

export function useFaithfulHoundSetup(spellId: string | undefined, zh: boolean, busy: boolean) {
  const [location,setLocation] = useState(''), [password,setPassword] = useState(''), [eligible,setEligible] = useState(false);
  if (spellId !== faithfulHoundSpellId) return {blocked:false};
  const l = (cn: string, en: string) => zh ? cn : en;
  const choice = faithfulHoundSetupSchema.safeParse({location,password,eligible});
  return {blocked:!choice.success,choice:choice.data,control:<fieldset className="space-y-2" disabled={busy} data-testid="faithful-hound-setup">
    <legend className="font-semibold">{l('召唤摩登肯忠犬','Conjure Faithful Hound')}</legend>
    <label className="block">{l('忠犬出现位置','Hound position')}<input className={combatInput} maxLength={120} value={location} onChange={event => {setLocation(event.target.value); setEligible(false);}} /></label>
    <label className="block">{l('警戒口令','Watchword')}<input className={combatInput} maxLength={100} value={password} onChange={event => setPassword(event.target.value)} /></label>
    <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={eligible} onChange={event => setEligible(event.target.checked)} />{l('位置在射程内、可见且未被占据','Position is visible, unoccupied and within range')}</label>
  </fieldset>};
}

type View = NonNullable<ReturnType<typeof faithfulHoundControls>>;
type Size = NonNullable<View['latestEntry']>['size'];
const readInteger = (text: string, min: number, max: number) => /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max;
export function SpellFaithfulHoundControls({hound, castId, character, zh, busy, onAction}: {
  hound: View; castId: string; character: CharacterRecord; zh: boolean; busy: boolean;
  onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character,busy,onAction);
  const [intruder,setIntruder] = useState(''), [size,setSize] = useState<Size>('medium'), [spoken,setSpoken] = useState(''), [entered,setEntered] = useState(false);
  const [target,setTarget] = useState(''), [ac,setAc] = useState(''), [eligible,setEligible] = useState(false);
  const [seen,setSeen] = useState(false), [advantage,setAdvantage] = useState(false), [disadvantage,setDisadvantage] = useState(false);
  const [resistant,setResistant] = useState(false), [vulnerable,setVulnerable] = useState(false), [immune,setImmune] = useState(false);
  const [reduction,setReduction] = useState('0'), [applied,setApplied] = useState(false);
  const [distance,setDistance] = useState(''), [moved,setMoved] = useState(false);
  const [seconds,setSeconds] = useState('6'), [dismissSource,setDismissSource] = useState(''), [oldPassword,setOldPassword] = useState('');
  const end = {elapsed:l('时限结束','Duration expired'),'too-far':l('施法者已离开 100 尺范围','Caster moved more than 100 feet away'),
    dismissed:l('已使用动作解散','Dismissed using an action'),dispelled:l('已被驱散','Dispelled')};
  const barks = {barked:l('忠犬大声吠叫','Hound barks loudly'),password:l('口令正确，保持安静','Correct watchword; stays quiet'),
    tiny:l('微型生物，保持安静','Tiny creature; stays quiet')};
  const labels = {tiny:l('微型','Tiny'),small:l('小型','Small'),medium:l('中型','Medium'),large:l('大型','Large'),huge:l('巨型','Huge'),gargantuan:l('超巨型','Gargantuan')};
  const outcomes = {pending:l('待裁定','Awaiting ruling'),hit:l('命中','Hit'),miss:l('未命中','Miss'),critical:l('重击','Critical hit')};
  const {lastBite:bite,latestEntry,biteTurn} = hound;
  const damage = bite?.damage;
  const action = hound.dismissActions.includes(dismissSource) ? dismissSource : hound.dismissActions[0];
  let total = 0;
  if (damage && !immune) total = Math.floor(Math.max(0,damage.total-Number(reduction))/(resistant ? 2 : 1))*(vulnerable ? 2 : 1);
  return <fieldset disabled={busy} data-testid="spell-faithful-hound" className="min-w-0 space-y-2 rounded border border-success-edge p-3">
    <legend className="font-semibold">{l('摩登肯忠犬 · 警戒与咬击','Faithful Hound · watch and bite')}</legend>
    <p>{l('守卫位置','Watch position')} · {hound.location}{hound.password ? ` · ${l('口令','Watchword')} ${hound.password}` : ''}</p>
    <p role="status">{hound.ended ? end[hound.ended] : l(`剩余 ${hound.seconds} 秒`,`${hound.seconds} seconds remaining`)}</p>
    {!hound.ended && !hound.password && <div className="space-y-2">
      <label className="block">{l('旧刻纹的原警戒口令','Original watchword for older glyph')}<input className={combatInput} maxLength={100} value={oldPassword} onChange={event => setOldPassword(event.target.value)} /></label>
      <button className={combatButton} disabled={!oldPassword.trim()} onClick={() => void resolution.run({ability:'spell-faithful-hound-password',castId,password:oldPassword})}>{l('记录原口令','Record original watchword')}</button>
    </div>}
    {latestEntry && <p role="status">{latestEntry.target} · {barks[latestEntry.result]}</p>}
    {!hound.ended && hound.password && <details><summary className="v3-disclosure">{l('登记生物进入 30 尺警戒范围','Record a creature entering watch range')}</summary>
      <label className="block">{l('进入的生物','Creature entering')}<input className={combatInput} maxLength={100} value={intruder} onChange={event => {setIntruder(event.target.value);setEntered(false);}} /></label>
      <label className="block">{l('生物体型','Creature size')}<select className={combatInput} value={size} onChange={event => {setSize(event.target.value as Size);setEntered(false);}}>
        {Object.entries(labels).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <label className="block">{l('实际念出的口令（可留空）','Watchword actually spoken (optional)')}<input className={combatInput} maxLength={100} value={spoken} onChange={event => setSpoken(event.target.value)} /></label>
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={entered} onChange={event => setEntered(event.target.checked)} />{l('此生物确实进入忠犬 30 尺内','Creature actually entered within 30 feet of the hound')}</label>
      <button className={combatButton} disabled={!intruder.trim() || !entered} onClick={async () => {
        if (await resolution.run({ability:'spell-faithful-hound-entry',castId,target:intruder,size,spoken,enteredWithinThirty:true})) {setIntruder('');setSpoken('');setEntered(false);}
      }}>{l('检查是否警戒吠叫','Check for a bark')}</button>
    </details>}
    {hound.canBite && biteTurn !== undefined && <fieldset className="space-y-2 rounded border p-3">
      <legend>{l('回合开始 · 忠犬咬击','Start of turn · hound bite')}</legend>
      <label className="block">{l('咬击目标','Bite target')}<input className={combatInput} maxLength={100} value={target} onChange={event => {setTarget(event.target.value);setEligible(false);}} /></label>
      <label className="block">{l('目标 AC（可留空）','Target AC (optional)')}<input className={combatInput} type="number" min={1} max={100} value={ac} onChange={event => setAc(event.target.value)} /></label>
      <p>{l('忠犬能看见隐形生物和以太位面，并无视幻术。','The hound sees invisible and ethereal creatures and ignores illusions.')}</p>
      {([
        [eligible,setEligible,l('回合开始时，目标是距忠犬 5 尺内的敌对生物','Hostile creature is within 5 feet of the hound at turn start')],
        [seen,setSeen,l('目标能看见忠犬','The target can see the hound')],
        [advantage,setAdvantage,l('有其他优势来源','Other source of advantage')],
        [disadvantage,setDisadvantage,l('有劣势来源','Source of disadvantage')],
      ] as const).map(([value,set,label]) => <label key={label} className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={value} onChange={event => set(event.target.checked)} />{label}</label>)}
      <button className={combatPrimary} disabled={!target.trim() || !eligible || (!!ac && !readInteger(ac,1,100))} onClick={async () => {
        if (await resolution.run({ability:'spell-faithful-hound-bite',castId,target,turn:biteTurn,hostileWithinFive:true,
          armorClass:ac ? Number(ac) : undefined,seen,advantage,disadvantage})) {
          setTarget('');setAc('');setEligible(false);setSeen(false);setAdvantage(false);setDisadvantage(false);
        }
      }}>{l('掷忠犬咬击','Roll hound bite')}</button>
      <button className={combatButton} onClick={() => void resolution.run({ability:'spell-faithful-hound-skip',castId,turn:biteTurn,noEligibleTarget:true})}>{l('本回合无合格目标','No eligible target this turn')}</button>
    </fieldset>}
    {!hound.ended && !hound.canBite && !hound.pending && <p>{l('在施法者下一个回合开始时检查咬击。','Check for a bite at the start of the caster’s next turn.')}</p>}
    {hound.canRecordOwnTurn && <button className={combatButton} onClick={() => void resolution.run({ability:'manual-effect',effect:'new-turn'})}>{l('确认自己的新回合','Confirm your next turn')}</button>}
    {bite && <div data-testid="faithful-hound-bite" className="space-y-2 border-t pt-2">
      <p>{bite.target} · d20 [{bite.dice.join(', ')}] {hound.attackBonus < 0 ? '' : '+'}{hound.attackBonus} = {bite.total} · {outcomes[bite.outcome]}{bite.armorClass ? ` · AC ${bite.armorClass}` : ''}</p>
      {bite.outcome === 'pending' && (['hit','miss','critical'] as const).map(outcome => <button className={combatButton} key={outcome} onClick={() => void resolution.run({ability:'spell-faithful-hound-outcome',castId,attackId:bite.id,outcome})}>{outcomes[outcome]}</button>)}
      {(bite.outcome === 'hit' || bite.outcome === 'critical') && !damage && <button className={combatPrimary} onClick={() => void resolution.run({ability:'spell-faithful-hound-damage',castId,attackId:bite.id})}>{l('掷穿刺伤害','Roll piercing damage')} · {bite.outcome === 'critical' ? 8 : 4}d8</button>}
      {damage && <p>{l('穿刺伤害','Piercing damage')} · {damage.dice.join(' + ')} = {damage.total}</p>}
      {damage?.applied && <p>{l('实际伤害已登记','Damage applied')} · {damage.applied.total}</p>}
      {damage && !damage.applied && <>
        <div className="flex flex-wrap gap-3">{([
          [resistant,setResistant,l('抗性','Resistance')],[vulnerable,setVulnerable,l('易伤','Vulnerability')],[immune,setImmune,l('免疫','Immunity')],
        ] as const).map(([value,set,label]) => <label className="flex items-center gap-1" key={label}><input type="checkbox" checked={value} onChange={event => {set(event.target.checked);setApplied(false);}} />{label}</label>)}</div>
        <label className="block">{l('抗性前额外减伤','Other reduction before resistance')}<input className={combatInput} type="number" min={0} max={128} value={reduction} onChange={event => {setReduction(event.target.value);setApplied(false);}} /></label>
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={applied} onChange={event => setApplied(event.target.checked)} />{l('已在目标卡落实实际伤害','Applied the resolved damage on the target sheet')} · {total}</label>
        <button className={combatPrimary} disabled={!applied || !readInteger(reduction,0,128)} onClick={async () => {
          if (await resolution.run({ability:'spell-faithful-hound-applied',castId,attackId:bite.id,damageId:damage.id,
            resistant,vulnerable,immune,reduction:Number(reduction),appliedOnTarget:true})) {
            setResistant(false);setVulnerable(false);setImmune(false);setReduction('0');setApplied(false);
          }
        }}>{l('登记实际穿刺伤害','Confirm piercing damage applied')}</button>
      </>}
    </div>}
    {!hound.ended && <details><summary className="v3-disclosure">{l('距离、计时和解散','Distance, time and dismissal')}</summary>
      <label className="block">{l('施法者移动后距忠犬多少尺','Caster’s distance from the hound after moving')}<input className={combatInput} type="number" min={0} max={100000} value={distance} onChange={event => {setDistance(event.target.value);setMoved(false);}} /></label>
      <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={moved} onChange={event => setMoved(event.target.checked)} />{l('施法者已实际移动至该距离','Caster actually moved to this distance')}</label>
      <button className={combatButton} disabled={!moved || !readInteger(distance,0,100000)} onClick={async () => {
        if (await resolution.run({ability:'spell-faithful-hound-distance',castId,feet:Number(distance),casterMoved:true})) setMoved(false);
      }}>{l('登记施法者距离','Record caster distance')}</button>
      <label className="block">{l('推进游戏时间（秒）','Advance game time (seconds)')}<input className={combatInput} type="number" min={1} max={86400} value={seconds} onChange={event => setSeconds(event.target.value)} /></label>
      <button className={combatButton} disabled={!readInteger(seconds,1,86400)} onClick={() => void resolution.run({ability:'spell-faithful-hound-time',castId,seconds:Number(seconds)})}>{l('推进时间','Advance time')}</button>
      {action && <>
        {hound.dismissActions.length > 1 && <label className="block">{l('解散使用的动作','Action used for dismissal')}<select className={combatInput} value={action} onChange={event => setDismissSource(event.target.value)}>
          {hound.dismissActions.map(source => <option key={source} value={source}>{source === 'normal' ? l('普通动作','Normal action') : source === 'surge' ? l('动作如潮','Action Surge') : l('狂野浪涌立即动作','Immediate Wild Magic action')}</option>)}
        </select></label>}
        <button className={combatButton} onClick={() => void resolution.run({ability:'spell-faithful-hound-dismiss',castId,
          actionSource:action === 'surge' ? 'surge' : 'normal',wildActionId:action === 'normal' || action === 'surge' ? undefined : action})}>{l('用动作解散忠犬','Dismiss hound with an action')}</button>
      </>}
      <button className={combatButton} onClick={() => void resolution.run({ability:'spell-faithful-hound-dispel',castId,confirmed:true})}>{l('登记忠犬被驱散','Record that the hound was dispelled')}</button>
    </details>}
    {hound.canClose && <button className={combatButton} onClick={() => void resolution.run({ability:'spell-faithful-hound-close',castId})}>{l('关闭忠犬记录','Close hound record')}</button>}
    {resolution.error && <p role="alert">{l('操作未保存，请核对当前回合或目标。','The action was not saved. Check the current turn and target.')}</p>}
  </fieldset>;
}
