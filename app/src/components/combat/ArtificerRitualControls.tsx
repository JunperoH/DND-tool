import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { classLevel } from '../../../shared/combat-character';
import { activeRitual } from '../../../shared/ritual-progress';
import { activeArtificerRitual, artificerRitualSpell, artificerRitualIssue, requireArtificerRitual } from '../../../shared/artificer-rituals';
import { ritualCastingSeconds } from '../../../shared/wizard-rituals';
import { useArtificerFocus } from './useArtificerFocus';
import { ArtificerFocusControls } from './ArtificerFocusControls';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';
type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>; spellId?: string};
export function ArtificerRitualControls(props: Props) {
  const records = readCombatState(props.character.combat_state_json).classState.artificer.rituals.filter(record => !props.spellId || record.spellId === props.spellId);
  if (!classLevel(props.character, 'artificer') && !records.length) return null;
  return <ArtificerRitualForm key={JSON.stringify([props.character.id, props.spellId, records[0]?.id, records[0]?.status, records[0]?.elapsed, records[0]?.consumedBy])} {...props}/>;
}
function ArtificerRitualForm({character, zh, busy, onAction, spellId}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), active = activeArtificerRitual(combat), other = activeRitual(combat);
  const spells = character.spells.filter(spell => (!spellId || spell.spell_id === spellId) && artificerRitualSpell(character, combat, spell.spell_id));
  const records = combat.classState.artificer.rituals.filter(record => !spellId || record.spellId === spellId);
  const [choice, setChoice] = useState(spellId ?? spells[0]?.spell_id ?? ''), [ready, setReady] = useState(false), [maintained, setMaintained] = useState(false);
  const [recordId, setRecordId] = useState(records[0]?.id ?? ''), [used, setUsed] = useState(false), [target, setTarget] = useState(''), [effect, setEffect] = useState(''), [applied, setApplied] = useState(false);
  const selected = artificerRitualSpell(character, combat, choice), focus = useArtificerFocus(character, selected ?? undefined, 'artificer');
  const record = records.find(entry => entry.id === recordId) ?? records[0], resolution = useCombatResolution(character, busy, onAction);
  let canComplete = false;
  if (active) {try {requireArtificerRitual(character, combat, active.id); canComplete = true;} catch { /* The localized warning below explains that the original requirements must remain valid. */ }}
  const remaining = active ? Math.max(0, active.seconds - active.elapsed) : 0;
  const time = (seconds: number) => l(`${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`, `${Math.floor(seconds / 60)} min ${seconds % 60} sec`);
  return <section data-testid="artificer-ritual-controls" className="my-3 min-w-0 space-y-2 rounded border border-border p-3 text-sm">
    <p className="font-semibold">{l('奇械师仪式施法', 'Artificer ritual casting')}</p>
    <p>{l('必须已准备且带仪式标签；使用奇械师法器，全程维持专注并逐回合投入动作。比正常施法多 10 分钟，不消耗法术位，不能升环。', 'The ritual must be prepared. Use an artificer focus, maintain concentration and spend each turn’s action casting. Add 10 minutes to normal casting time; no spell slot or upcasting.')}</p>
    {!spells.length && !active && <p>{l('请先在奇械师准备清单中选择一个仪式法术。', 'Prepare an eligible artificer ritual first.')}</p>}
    {!other && selected && <>
      {!spellId && <label className="block">{l('已准备的仪式', 'Prepared ritual')}<select data-testid="artificer-ritual-spell" className={combatInput} disabled={busy} value={choice} onChange={e => {setChoice(e.target.value); setReady(false); focus.setHeld(false); focus.setConfirmed(false); focus.setMaterials({});}}>{spells.map(spell => <option key={spell.spell_id} value={spell.spell_id}>{(zh ? spell.name_zh : spell.name_en) || spell.name_en || spell.spell_id}</option>)}</select></label>}
      <p>{l('总施法时间', 'Total casting time')} · {time(ritualCastingSeconds(selected.casting_time ?? '')!)}</p>
      <ArtificerFocusControls character={character} draft={focus} zh={zh} busy={busy} ritual/>
      <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="artificer-ritual-ready" type="checkbox" disabled={busy} checked={ready} onChange={e => setReady(e.target.checked)}/><span>{l('言语、姿势及材料条件均满足；使用此法器和绑定材料持续施法。', 'Verbal, somatic and material requirements are met; I will maintain casting with this focus and the bound materials.')}</span></label>
      <button data-testid="artificer-ritual-start" className={combatPrimary} disabled={busy || !ready || focus.blocked || !!artificerRitualIssue(character, combat, choice)} onClick={e => {if (e.detail < 2 && focus.choice) void resolution.run({ability: 'start-artificer-ritual', spellId: choice, focus: focus.choice, componentsReady: true});}}>{l('开始仪式', 'Begin ritual')}</button>
    </>}
    {active && (!spellId || active.spellId === spellId) && <>
      <p data-testid="artificer-ritual-progress">{zh ? active.name : active.nameEn} · {l('施法中，剩余', 'Casting; remaining')} {time(remaining)}</p>
      <p>{l('绑定法器', 'Bound focus')}：{zh ? active.focus.name : active.focus.nameEn}</p>
      {!canComplete && <p role="status">{l('原施法资格、法器或材料已不可用；请核对状态或中断本次仪式。', 'Original eligibility, focus or materials are unavailable. Review the state or cancel this attempt.')}</p>}
      <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="artificer-ritual-maintained" type="checkbox" disabled={busy} checked={maintained} onChange={e => setMaintained(e.target.checked)}/><span>{l('确认所记录的时间已经过去，全程持握同一工具法器或穿着同一奥术护甲、具备材料条件、维持专注并逐回合投入动作。', 'The recorded time has passed; I held the same focus or wore the same Arcane Armor, provided the materials, maintained concentration and spent each turn’s action casting.')}</span></label>
      <div className="flex flex-wrap gap-2">
        {remaining > 60 && <button data-testid="artificer-ritual-advance" className={combatButton} disabled={busy || !maintained || !canComplete} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'advance-artificer-ritual', ritualId: active.id, seconds: 60, maintainedCasting: true});}}>{l('记录已施法 1 分钟', 'Record 1 minute of casting')}</button>}
        <button data-testid="artificer-ritual-finish" className={combatPrimary} disabled={busy || !maintained || !canComplete} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'finish-artificer-ritual', ritualId: active.id, maintainedCasting: true});}}>{l('完成并补记剩余时间', 'Complete and record remaining time')}</button>
        <button data-testid="artificer-ritual-cancel" className={combatButton} disabled={busy} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'cancel-artificer-ritual', ritualId: active.id});}}>{l('中断仪式', 'Cancel ritual')}</button>
      </div>
    </>}
    {other && (!active || (spellId && active.spellId !== spellId)) && <p>{l('另一个仪式正在施放，请先完成或中断。', 'Another ritual is in progress; complete or cancel it first.')}</p>}
    {records.length > 1 && <select aria-label={l('选择奇械师仪式记录', 'Choose artificer ritual record')} className={combatInput} value={record?.id} disabled={busy} onChange={e => {setRecordId(e.target.value); setUsed(false); setTarget(''); setEffect(''); setApplied(false);}}>{records.map((entry, index) => <option key={entry.id} value={entry.id}>{records.length - index} · {zh ? entry.name : entry.nameEn} · {entry.status === 'completed' ? l('完成', 'Completed') : entry.status === 'casting' ? l('施法中', 'Casting') : l('中断', 'Interrupted')}</option>)}</select>}
    {record?.focus.materials && <div data-testid="artificer-ritual-materials" className="space-y-2 rounded border border-border p-2">
      <p>{zh ? record.focus.materials.requirementZh : record.focus.materials.requirement}</p>
      <p>{record.consumedBy ? l('材料已从背包扣除，请勿再次手动扣除。', 'Materials deducted from inventory; do not deduct them again.') : record.focus.materials.consumed ? l('材料已绑定，尚未扣除。完成时自动扣除；若已提前实际消耗，请在下方记录。', 'Materials bound but not yet deducted. Completion deducts them; record any earlier actual consumption below.') : l('有价材料已核验，数量保留。', 'Priced materials verified; quantities retained.')}</p>
      {record.focus.materials.items.map(item => <p key={item.itemKey}>{zh ? item.name : item.nameEn} × {item.quantity}</p>)}
      {!record.consumedBy && record.focus.materials.consumed && record.status !== 'completed' && <>
        <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="artificer-ritual-material-used" type="checkbox" checked={used} disabled={busy} onChange={e => setUsed(e.target.checked)}/><span>{l('这些材料已在施法中实际消耗，中断也不返还。', 'These materials were actually consumed during casting; interruption does not refund them.')}</span></label>
        <button data-testid="artificer-ritual-material-consume" className={combatButton} disabled={busy || !used} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'consume-artificer-ritual-materials', ritualId: record.id, actuallyConsumed: true});}}>{l('记录已消耗材料', 'Record consumed materials')}</button>
      </>}
    </div>}
    {record?.status === 'interrupted' && <p data-testid="artificer-ritual-interrupted">{l('此仪式已中断。重试需重新计时，已消耗材料不返还，未消耗法术位。', 'This ritual was interrupted. A retry starts over, consumed materials are not refunded, and no spell slot was spent.')}</p>}
    {record?.status === 'completed' && <div data-testid="artificer-ritual-result" className="space-y-2">
      <p>{zh ? record.name : record.nameEn} · {l('仪式已完成，未消耗法术位', 'Ritual complete, no spell slot spent')} · {time(record.seconds)}</p>
      {record.effect ? <p>{record.target}：{record.effect}</p> : <>
        <label className="block">{l('目标或影响范围', 'Target or affected area')}<input data-testid="artificer-ritual-target" className={combatInput} maxLength={100} value={target} disabled={busy} onChange={e => setTarget(e.target.value)}/></label>
        <label className="block">{l('实际效果记录', 'Effect outcome')}<textarea data-testid="artificer-ritual-effect" className={combatInput} maxLength={1000} value={effect} disabled={busy} onChange={e => setEffect(e.target.value)}/></label>
        <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="artificer-ritual-applied" type="checkbox" checked={applied} disabled={busy} onChange={e => setApplied(e.target.checked)}/><span>{l('已按规则在目标或场景落实效果。', 'The spell’s effects have been resolved on the target or scene.')}</span></label>
        <button data-testid="artificer-ritual-record" className={combatPrimary} disabled={busy || !target.trim() || !effect.trim() || !applied} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'record-artificer-ritual-effect', ritualId: record.id, target: target.trim(), effect: effect.trim(), appliedOnTarget: true});}}>{l('记录目标效果', 'Record target outcome')}</button>
      </>}
    </div>}
    {resolution.error && <p role="alert">{l('仪式操作未保存，请核对准备清单、专注、法器和材料状态。', 'Ritual action was not saved. Check preparation, concentration, focus and materials.')}</p>}
  </section>;
}
