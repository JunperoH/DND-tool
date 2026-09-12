import {activeTrance} from '../../../shared/trance-order-state';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { GlimmerRecord } from '../../../shared/infiltrator-glimmer-state';
import { glimmerRecords, glimmerExternalMode } from '../../../shared/infiltrator-glimmer';
import { readCombatState } from '../../../shared/combat';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
const numbers = (value: string) => value.trim() ? value.trim().split(/[\s,，]+/).map(Number) : undefined;
const validDice = (value: number[] | undefined, count: number, sides: number) => !value || value.length === count && value.every(n => Number.isInteger(n) && n >= 1 && n <= sides);
export function GlimmerControls(props: Props) {
  const records = glimmerRecords(readCombatState(props.character.combat_state_json));
  const visible = records.filter(r => !r.closed || r.claim && r.claim.outcome !== 'miss' && (!r.claim.damageId || !r.claim.applied));
  return <section data-testid="glimmer-controls" className="min-w-0 space-y-3 text-sm">
    <p>{props.zh ? '闪电发射器实际造成闪电伤害后触发：5尺微光，持续至本人下回合开始。目标攻击本人劣势；下一次对它的攻击优势，命中额外1d6闪电。' : 'Triggered when Lightning Launcher deals actual lightning damage: dim light for 5 ft until your next turn starts. Target attacks against you have disadvantage. The next attack against it has advantage and +1d6 lightning on hit.'}</p>
    <p>{props.zh ? '本人武器、徒手、天然及自动法术攻击会关联此效果。队友或桌面其他攻击请在下方记录，避免跳过“下一次攻击”。' : 'Your weapon, unarmed, natural and automated spell attacks link this effect. Record allied or other table attacks below so the next attack is tracked.'}</p>
    {!visible.length && <p>{props.zh ? '尚无待确认伤害或发光目标。先使用渗透者的闪电发射器命中并结算伤害。' : 'No pending damage or glimmer target. Hit with the Infiltrator Lightning Launcher and resolve its damage first.'}</p>}
    {visible.map(record => <GlimmerEntry key={`${record.id}:${record.actualLightning}:${record.claim?.attackId}:${record.claim?.damageId}`} {...props} record={record}/>)}
    {records.filter(r => r.closed).slice(0, 3).map(r => <p data-testid="glimmer-closed" key={r.id}>{r.target} · {props.zh ? '效果已结束／未触发' : 'Effect ended / not triggered'} · {props.zh ? '实际闪电伤害' : 'Actual lightning damage'} {r.actualLightning ?? '—'}{r.claim?.bonus != null && ` · ${props.zh ? '附伤' : 'Bonus damage'} ${r.claim.bonus}`}</p>)}
  </section>;
}
function GlimmerEntry(props: Props & { record: GlimmerRecord }) {
  const { record: r, zh } = props;
  const resolution = useCombatResolution(props.character, props.busy, props.onAction);
  return <div data-testid="glimmer-entry" className="min-w-0 space-y-3 rounded border border-border p-3">
    <strong>{r.target}</strong>
    {r.actualLightning === null && !r.closed ? <GlimmerDamageReceipt {...props}/> : <>
      <p data-testid="glimmer-active">{zh ? '实际闪电伤害' : 'Actual lightning damage'} {r.actualLightning} · {r.active ? (zh ? '发光中：5尺微光，攻击本人劣势' : 'Glimmer active: 5 ft dim light; attacks against you have disadvantage') : (zh ? '持续效果已结束' : 'Ongoing effect ended')}</p>
      {!r.claim && r.active && <ExternalAttack {...props} incoming={false}/>}
      {r.claim && <p data-testid="glimmer-claim">{zh ? '下一次攻击机会已使用' : 'Next attack opportunity used'} · {r.claim.attacker || (zh ? '本人' : 'You')} · {r.claim.total}{r.claim.outcome === 'miss' && ` · ${zh ? '未命中，无附伤' : 'Missed, no bonus damage'}`}{r.claim.bonus !== null && ` · ${zh ? '闪电附伤' : 'Extra lightning damage'} ${r.claim.bonus}`}</p>}
      {r.claim?.external && !r.claim.damageId && r.claim.outcome !== 'miss' && <ExternalResult {...props}/>}
      {r.claim && !r.claim.damageId && r.claim.outcome !== 'miss' && <button className={combatPrimary} disabled={props.busy} onClick={() => void resolution.run({ability: 'glimmer-decline-bonus', effectId: r.id, attackId: r.claim!.attackId, declinedOrMissed: true})}>{zh ? '本击未命中或放弃附伤' : 'This attack missed or I decline its bonus'}</button>}
      {r.claim?.declined && <p>{zh ? '本击附伤已放弃，不返还攻击机会' : 'Bonus declined; attack opportunity not restored'}</p>}
      {r.claim?.damageId && r.claim.outcome !== 'miss' && !r.claim.declined && (r.claim.applied ? <p data-testid="glimmer-bonus-applied">{zh ? '附伤已在目标卡应用' : 'Bonus damage applied on target sheet'}</p> : <button data-testid="glimmer-apply-bonus" className={combatPrimary} disabled={props.busy} onClick={() => void resolution.run({ability: 'glimmer-bonus-applied', effectId: r.id, damageId: r.claim!.damageId!, appliedOnTargetSheet: true})}>{zh ? '已合并攻击伤害并在目标卡处理减免' : 'Combined attack damage and resolved reductions on target sheet'}</button>)}
      {resolution.error && <p role="alert">{zh ? '回执未保存，请核对当前伤害记录。' : 'Receipt not saved; check the current damage record.'}</p>}
      {r.active && <ExternalAttack {...props} incoming/>}
    </>}
  </div>;
}
export function GlimmerDamageReceipt({ character, zh, busy, onAction, record: r }: Props & {record: GlimmerRecord}) {
  const l = (cn: string, en: string) => zh ? cn : en, resolution = useCombatResolution(character, busy, onAction);
  const [amount, setAmount] = useState(''), [confirmed, setConfirmed] = useState(false);
  return <div className="space-y-2" data-testid="glimmer-damage-receipt">
    <p>{r.target} · {l('掷出的闪电伤害', 'Rolled lightning damage')} {r.rolledLightning}</p>
    <label className="block">{l('目标实际受到闪电伤害（减免后，免疫填0）', 'Actual lightning damage taken (after reductions; 0 if immune)')}<input data-testid="glimmer-actual" className={combatInput} type="number" min={0} max={100000} value={amount} onChange={e => setAmount(e.target.value)} disabled={busy}/></label>
    <label className="flex min-h-11 items-center gap-2"><input data-testid="glimmer-applied" type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={busy}/>{l('已在目标卡应用上述伤害', 'This damage has been applied on the target sheet')}</label>
    <button data-testid="glimmer-confirm-damage" className={combatPrimary} disabled={busy || !confirmed || !amount.trim() || !Number.isInteger(Number(amount)) || Number(amount) < 0 || Number(amount) > 100000}
      onClick={e => { if (e.detail < 2) void resolution.run({ability: 'glimmer-actual-damage', effectId: r.id, actualLightning: Number(amount), appliedInScene: true}); }}>{l('记录实际伤害与发光', 'Record actual damage and glimmer')}</button>
    {resolution.error && <p role="alert">{l('未保存，请核对本次伤害是否仍待确认。', 'Not saved; check that this damage is still pending.')}</p>}
  </div>;
}
function ExternalAttack({ character, zh, busy, onAction, record: r, incoming }: Props & {record: GlimmerRecord; incoming: boolean}) {
  const l = (cn: string, en: string) => zh ? cn : en, resolution = useCombatResolution(character, busy, onAction);
  const [attacker, setAttacker] = useState(''), [modifier, setModifier] = useState('0'), [raw, setRaw] = useState(''), [confirmed, setConfirmed] = useState(false);
  const [other, setOther] = useState<'normal' | 'advantage' | 'disadvantage' | 'both'>('normal');
  const mode = glimmerExternalMode(other, incoming, !!activeTrance(character,readCombatState(character.combat_state_json))), count = mode === 'normal' ? 1 : 2, dice = numbers(raw);
  return <div data-testid={incoming ? 'glimmer-incoming' : 'glimmer-external'} className="space-y-2 border-t border-border pt-3">
    <p className="font-medium">{incoming ? l('发光目标攻击本人', 'Glimmer target attacks you') : l('记录其他生物的下一次攻击', 'Record another creature’s next attack')}</p>
    {!incoming && <label className="block">{l('攻击者', 'Attacker')}<input data-testid="glimmer-attacker" className={combatInput} maxLength={100} value={attacker} onChange={e => setAttacker(e.target.value)}/></label>}
    <label className="block">{l('命中加值', 'Attack modifier')}<input data-testid="glimmer-modifier" className={combatInput} type="number" value={modifier} onChange={e => setModifier(e.target.value)}/></label>
    <label className="block">{l('其他优势／劣势来源', 'Other advantage / disadvantage sources')}<select data-testid="glimmer-other-mode" className={combatInput} value={other} onChange={e => setOther(e.target.value as typeof other)}>{(['normal', 'advantage', 'disadvantage', 'both'] as const).map((value, i) => <option key={value} value={value}>{(zh ? ['无', '优势', '劣势', '两者都有'] : ['None', 'Advantage', 'Disadvantage', 'Both'])[i]}</option>)}</select></label>
    <p>{count}d20 · {mode === 'normal' ? l('普通', 'Normal') : mode === 'advantage' ? l('取高', 'Keep highest') : l('取低', 'Keep lowest')}</p>
    <label className="block">{l('原始d20点数（留空自动）', 'Raw d20 results (blank to roll)')}<input data-testid="glimmer-attack-raw" className={combatInput} value={raw} onChange={e => setRaw(e.target.value)}/></label>
    <label className="flex min-h-11 items-center gap-2"><input data-testid="glimmer-attack-confirm" type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>{incoming ? l('此目标正在攻击护甲持有者', 'This target is attacking the armor owner') : l('这是对该目标的下一次攻击，尚未在其他入口记录', 'This is the next attack against this target, not already recorded elsewhere')}</label>
    <button data-testid="glimmer-roll-attack" className={combatPrimary} disabled={busy || !confirmed || !incoming && !attacker.trim() || !modifier.trim() || !Number.isInteger(Number(modifier)) || Math.abs(Number(modifier)) > 1000 || !validDice(dice, count, 20)} onClick={e => {
      if (e.detail >= 2) return;
      const fields = {effectId: r.id, modifier: Number(modifier), otherMode: other, rolls: dice};
      void resolution.run(incoming ? {ability: 'glimmer-incoming', ...fields, attackingArmorOwner: true} : {ability: 'glimmer-external-attack', ...fields, attacker, nextAttackInScene: true});
    }}>{l('结算命中', 'Resolve attack')}</button>
    {resolution.error && <p role="alert">{l('未保存，请核对当前效果与骰点。', 'Not saved; check the current effect and dice.')}</p>}
  </div>;
}
function ExternalResult({character, zh, busy, onAction, record: r}: Props & {record: GlimmerRecord}) {
  const l = (cn: string, en: string) => zh ? cn : en, resolution = useCombatResolution(character, busy, onAction);
  const [outcome, setOutcome] = useState<'hit' | 'miss' | 'critical'>(r.claim?.natural === 20 ? 'critical' : 'hit'), [raw, setRaw] = useState('');
  const count = outcome === 'miss' ? 0 : outcome === 'critical' ? 2 : 1, dice = outcome === 'miss' ? [] : numbers(raw);
  return <div className="space-y-2" data-testid="glimmer-external-result">
    <label className="block">{l('攻击结果', 'Attack outcome')}<select data-testid="glimmer-outcome" className={combatInput} value={outcome} disabled={busy || r.claim?.natural === 20} onChange={e => setOutcome(e.target.value as typeof outcome)}>{(['hit', 'miss', 'critical'] as const).map((v, i) => <option key={v} value={v}>{(zh ? ['命中', '未命中', '暴击'] : ['Hit', 'Miss', 'Critical hit'])[i]}</option>)}</select></label>
    {count > 0 && <label className="block">{l('闪电附伤原始骰点（留空自动）', 'Raw extra lightning dice (blank to roll)')} · {count}d6<input data-testid="glimmer-damage-raw" className={combatInput} value={raw} onChange={e => setRaw(e.target.value)}/></label>}
    <button data-testid="glimmer-resolve-damage" className={combatPrimary} disabled={busy || !validDice(dice, count, 6)} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'glimmer-external-result', effectId: r.id, attackId: r.claim!.attackId, outcome, rolls: dice});}}>{l('记录结果与附伤', 'Record outcome and bonus damage')}</button>
    <p>{l('这里只结算发光附伤；在目标卡合并本次攻击伤害并应用减免。', 'This resolves the glimmer bonus only. Combine it with this attack’s damage and apply reductions on the target sheet.')}</p>
    {resolution.error && <p role="alert">{l('未保存，请核对原始攻击与暴击骰数。', 'Not saved; check the original attack and critical dice count.')}</p>}
  </div>;
}
