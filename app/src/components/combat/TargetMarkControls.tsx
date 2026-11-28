import { TargetMarkChecks } from './TargetMarkChecks';
import { emptyMarkDraft, markDraftChoice, type MarkDraft } from '../../lib/target-mark-draft';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { isMarkSpell } from '../../../shared/target-mark-state';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

const abilityNames = { str: ['力量', 'Strength'], dex: ['敏捷', 'Dexterity'], con: ['体质', 'Constitution'], int: ['智力', 'Intelligence'], wis: ['感知', 'Wisdom'], cha: ['魅力', 'Charisma'] } as const;

export function MarkTargetFields({ spellId, character, value, onChange, zh, busy, transfer = false }: {
  spellId: string; character: CharacterRecord; value: MarkDraft; onChange: (value: MarkDraft) => void; zh: boolean; busy: boolean; transfer?: boolean;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  return <div data-testid={transfer ? 'mark-transfer-fields' : 'mark-cast-fields'} className="min-w-0 space-y-2 text-sm">
    <label className="block space-y-1"><span>{l(transfer ? '新标记目标' : '标记目标', transfer ? 'New marked target' : 'Marked target')}</span><input className={combatInput} maxLength={100} value={value.target} disabled={busy} onChange={e => onChange({ ...value, target: e.target.value, eligible: false })} /></label>
    {spellId === 'hex' && !transfer && <label className="block space-y-1"><span>{l('诅咒属性检定', 'Hex ability checks')}</span><select aria-label={l('诅咒属性检定', 'Hex ability checks')} className={combatInput} disabled={busy} value={value.hexAbility} onChange={e => onChange({ ...value, hexAbility: e.target.value as MarkDraft['hexAbility'] })}>{Object.entries(abilityNames).map(([id, names]) => <option key={id} value={id}>{names[zh ? 0 : 1]}</option>)}</select></label>}
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={value.eligible} disabled={busy} onChange={e => onChange({ ...value, eligible: e.target.checked })} /><span>{l('目标是可见且在本次射程内的生物', 'Target is a visible creature within this spell’s range')}</span></label>
    {activeConditions(character).has('charmed') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={value.respectsCharmed} disabled={busy} onChange={e => onChange({ ...value, respectsCharmed: e.target.checked })} /><span>{l('目标不是任何魅惑我的生物', 'Target is not any creature charming me')}</span></label>}
  </div>;
}

export function TargetMarkLifecycle({ spellId, character, zh, busy, onAction }: {
  spellId: string; character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>;
}) {
  const combat = readCombatState(character.combat_state_json), mark = combat.classState.targetMark;
  const resolution = useCombatResolution(character, busy, onAction);
  const [draft, setDraft] = useState(emptyMarkDraft);
  const [zero, setZero] = useState(false);
  const [reason, setReason] = useState<'voluntary' | 'dispelled' | 'concentration-failed'>('voluntary');
  const l = (cn: string, en: string) => zh ? cn : en;
  if (!isMarkSpell(spellId)) return null;
  const cast = combat.classState.spellCasts.find(cast => cast.id === combat.concentrationCastId && cast.spellId === spellId);
  const matching = mark?.cast.spellId === spellId ? mark : null;
  if (!matching && !cast) return null;
  const fixedDraft = { ...draft, hexAbility: matching?.hexAbility ?? draft.hexAbility };
  const choice = markDraftChoice(matching?.state === 'down' && combat.concentrationCastId === matching.cast.id ? fixedDraft : draft, spellId, character);
  const blocked = busy || cannotAct(character, combat);
  const active = matching && matching.state !== 'ended' && combat.concentrationCastId === matching.cast.id && combat.concentration === spellId;
  const canTransfer = active && matching.state === 'down' && combat.classState.ownTurn && combat.classState.turn > (matching.downTurn ?? combat.classState.turn)
    && !combat.classState.attacks.bonusUsed && !combat.classState.monk.bonusUsed && !combat.classState.twoWeapon && !combat.classState.spellTiming.bonus;
  return <section data-testid="target-mark-lifecycle" className="min-w-0 space-y-2 rounded-lg border border-success-edge bg-success-surface p-3 text-sm [overflow-wrap:anywhere]">
    {matching && <>
      <p className="font-semibold">{l('标记目标', 'Marked target')} · {matching.target}</p>
      <p>{active ? l(`专注剩余 ${Math.ceil(matching.remainingSeconds / 60)} 分钟`, `${Math.ceil(matching.remainingSeconds / 60)} minutes of concentration remaining`) : l('此标记已结束', 'This mark has ended')}</p>
      {matching.hexAbility ? <p>{l(`${abilityNames[matching.hexAbility][0]}检定劣势；不影响攻击或豁免。`, `Disadvantage on ${abilityNames[matching.hexAbility][1]} checks; attacks and saves are unaffected.`)}</p> : <p>{l('寻找此目标的感知（察觉／求生）检定具有优势。', 'Advantage on Wisdom (Perception/Survival) checks to find this target.')}</p>}
      <TargetMarkChecks key={`${matching.cast.id}:${matching.target}`} character={character} mark={matching} active={!!active} zh={zh} busy={busy} onAction={onAction} />
      {active && matching.state === 'active' && <><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={zero} disabled={blocked} onChange={e => setZero(e.target.checked)} /><span>{l('确认此目标实际降至 0 生命', 'Confirm this target actually dropped to 0 HP')}</span></label><button className={combatButton} disabled={blocked || !zero} onClick={() => void resolution.run({ ability: 'mark-target-down', castId: matching.cast.id, target: matching.target, actualZeroHp: true }).then(saved => { if (saved) setZero(false); })}>{l('记录目标归零', 'Record target at zero')}</button></>}
      {active && matching.state === 'down' && <>
        <MarkTargetFields spellId={spellId} character={character} value={fixedDraft} onChange={setDraft} transfer zh={zh} busy={blocked} />
        <p>{l('在后续自己的回合用附赠动作转移；不再扣位，也不重置持续时间。', 'Transfer on a subsequent turn of yours with a bonus action; no additional slot or duration reset.')}</p>
        <button className={combatPrimary} disabled={blocked || !canTransfer || !choice || choice.target === matching.target} onClick={() => { if (choice) void resolution.run({ ability: 'transfer-target-mark', castId: matching.cast.id, choice }).then(saved => { if (saved) setDraft(emptyMarkDraft()); }); }}>{l('转移标记', 'Transfer mark')}</button>
      </>}
      {active && <div className="flex flex-wrap gap-2"><select aria-label={l('标记结束原因', 'Reason for ending mark')} className={`${combatInput} flex-1`} value={reason} disabled={busy} onChange={e => setReason(e.target.value as typeof reason)}><option value="voluntary">{l('主动结束', 'End voluntarily')}</option><option value="dispelled">{l('效果被解除', 'Effect dispelled')}</option><option value="concentration-failed">{l('专注失败', 'Concentration failed')}</option></select><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-target-mark', castId: matching.cast.id, reason })}>{l('结束标记', 'End mark')}</button></div>}
    </>}
    {cast && matching?.cast.id !== cast.id && <><p>{l('本次施法已支付，补填目标不再扣位。', 'This casting is paid; attaching target details costs no additional slot.')}</p><MarkTargetFields spellId={spellId} character={character} value={draft} onChange={setDraft} zh={zh} busy={blocked} /><button className={combatButton} disabled={blocked || !choice} onClick={() => { if (choice) void resolution.run({ ability: 'bind-target-mark', castId: cast.id, choice }); }}>{l('补填本次目标', 'Attach target to this cast')}</button></>}
    {resolution.error && <p role="alert">{l('标记状态已变化，请核对专注、目标及附赠动作。', 'Mark state changed; check concentration, target and bonus action.')}</p>}
  </section>;
}
