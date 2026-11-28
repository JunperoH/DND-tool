import {requiresVisibleSpellTargets} from '../../../shared/spell-visible-targets';
import {SurgeSightTargetControls,VisualTargetControls} from './SurgeSightTargetControls';
import {surgeSightAvailable} from '../../../shared/surge-sight';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { TwinDraft } from '../../../shared/spell-twin-choice';
import type { SpellTwinSession } from '../../../shared/spell-twin-state';
import { activeConditions } from '../../../shared/conditions';
import { readCombatState } from '../../../shared/combat';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput } from './styles';

export function SpellTwinControls({ spell, value, onChange, character, zh, busy }: { spell: CharacterRecord['spells'][number]; value: TwinDraft; onChange: (value: TwinDraft) => void; character: CharacterRecord; zh: boolean; busy: boolean }) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat=readCombatState(character.combat_state_json),sight=combat.classState.sorcerer.surge?.seeInvisible;
  return <fieldset className="space-y-2" disabled={busy} data-testid="twin-target-controls">
    <legend className="font-semibold">{l('本次孪生的两个目标', 'Two targets for this twin')}</legend>
    {value.targets.map((name, i) => <div key={i}><label className="block">{l(`孪生目标 ${i + 1}`, `Twin target ${i + 1}`)}<input className={combatInput} maxLength={100} value={name} onChange={e => onChange({ ...value, eligibleCreatures:false, visual:i===0?[null,value.visual?.[1]??null]:[value.visual?.[0]??null,null], surgeSight:i===0?[null,value.surgeSight?.[1]??null]:[value.surgeSight?.[0]??null,null], targets: i === 0 ? [e.target.value, value.targets[1]] : [value.targets[0], e.target.value] })} /></label>
    {(sight||value.surgeSight?.[i])&&<label className="flex min-h-11 items-center gap-2"><input data-testid={`twin-sight-${i}`} type="checkbox" checked={!!value.surgeSight?.[i]} disabled={!value.surgeSight?.[i]&&(!sight||!surgeSightAvailable(character,combat,sight.sourceId))} onChange={e=>{const proof=e.target.checked&&sight?{sourceId:sight.sourceId,lineOfSight:true as const}:null;onChange({...value,eligibleCreatures:false,visual:i===0?[null,value.visual?.[1]??null]:[value.visual?.[0]??null,null],surgeSight:i===0?[proof,value.surgeSight?.[1]??null]:[value.surgeSight?.[0]??null,proof]});}}/>{l('此目标隐形：使用浪涌视力，确认视线和其他视觉条件允许看见','This target is invisible: use surge sight; confirm line of sight and other sight conditions allow seeing it')}</label>}
    {!value.surgeSight?.[i]&&requiresVisibleSpellTargets(spell)&&<VisualTargetControls character={character} target={name} value={value.visual?.[i]??undefined} zh={zh} onChange={visual=>onChange({...value,eligibleCreatures:false,visual:i===0?[visual,value.visual?.[1]??null]:[value.visual?.[0]??null,visual]})}/>}
    {value.surgeSight?.[i]&&<SurgeSightTargetControls character={character} target={name} proof={value.surgeSight[i]!} zh={zh} onChange={proof=>onChange({...value,eligibleCreatures:false,visual:i===0?[null,value.visual?.[1]??null]:[value.visual?.[0]??null,null],surgeSight:i===0?[proof,value.surgeSight?.[1]??null]:[value.surgeSight?.[0]??null,proof]})}/>}</div>)}
    <label className="flex min-h-11 items-center gap-2"><input className="size-4 shrink-0" type="checkbox" checked={value.eligibleCreatures} onChange={e => onChange({ ...value, eligibleCreatures: e.target.checked })} />{l('两个不同生物都满足射程、可见性及本法术目标条件', 'Both distinct creatures meet range, visibility and spell targeting requirements')}</label>
    {activeConditions(character).has('charmed') && <label className="flex min-h-11 items-center gap-2"><input className="size-4 shrink-0" type="checkbox" checked={value.respectsCharmed} onChange={e => onChange({ ...value, respectsCharmed: e.target.checked })} />{l('两个目标均未违反我的魅惑限制', 'Both targets respect my charmed restriction')}</label>}
    <p>{l('共享一次施法及专注；命中、豁免和目标效果分别处理。', 'One casting and one concentration; resolve attacks, saves and effects by target.')}</p>
  </fieldset>;
}
type ResultProps = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
function TwinResult({ session, ...props }: ResultProps & { session: SpellTwinSession }) {
  const [notes, setNotes] = useState(['', '']), resolution = useCombatResolution(props.character, props.busy, props.onAction);
  const l = (cn: string, en: string) => props.zh ? cn : en;
  return <div className="space-y-3 rounded-md border border-success-edge bg-success-surface p-3 text-sm" data-testid="spell-twin-session">
    <p className="font-semibold">{props.zh ? session.cast.name : session.cast.nameEn} · {l('孪生目标效果', 'Twinned target effects')}</p>
    <p>{l(`已支付 ${session.cast.sorceryPoints} 术法点及一次施法费用。`, `${session.cast.sorceryPoints} sorcery points and one casting cost paid.`)}</p>
    <p>{l('按法术条件在各目标卡落实；这里保留处理记录，不代表效果仍在持续。', 'Apply the spell’s conditions on each target sheet. These receipts do not assert the effect is still active.')}</p>
    {session.targets.map((target, i) => <fieldset key={i} disabled={props.busy} className="space-y-2 border-t pt-2" data-testid={`spell-twin-target-${i}`}>
      <legend className="font-semibold">{target.name}</legend>
      {session.cast.twinVisual?.[i]&&<p data-testid="twin-visual-evidence">{l('施法时已确认云雾区域数：','Fog areas confirmed when cast: ')}{session.cast.twinVisual[i]!.fog.length}</p>}
      {session.cast.twinSightSources?.[i]&&<p data-testid="twin-sight-source">{l('施法时通过浪涌视力看见此目标。','This target was seen using surge sight when cast.')}</p>}
      {target.applied ? <p className="[overflow-wrap:anywhere]" data-testid="twin-target-result">{target.note}</p> : <>
        <label className="block">{l('目标效果或未生效原因', 'Target effect or reason it did not apply')}<input className={combatInput} maxLength={500} value={notes[i]} onChange={e => setNotes(notes.map((note, index) => index === i ? e.target.value : note))} /></label>
        <button className={combatButton} data-testid="spell-twin-apply" disabled={!notes[i].trim()} onClick={e => { if (e.detail < 2) void resolution.run({ ability: 'spell-twin-effect', castId: session.cast.id, index: i, note: notes[i], appliedOnTarget: true }); }}>{l('记录目标卡已处理', 'Record applied on target sheet')}</button>
      </>}
    </fieldset>)}
    <button className={combatButton} disabled={props.busy} onClick={() => void resolution.run({ ability: 'close-spell-twin', castId: session.cast.id, resolvedOrCancelled: true })}>{l('关闭孪生效果记录', 'Close twin effect record')}</button>
    {resolution.error && <p role="alert">{l('未保存，请刷新后重试。', 'Not saved; refresh and retry.')}</p>}
  </div>;
}
export function SpellTwinResults({ castId, spellId, orphanOnly, ...props }: ResultProps & { castId?: string; spellId?: string; orphanOnly?: boolean }) {
  return readCombatState(props.character.combat_state_json).classState.spellTwins.filter(entry => castId ? entry.cast.id === castId : orphanOnly
    ? !props.character.spells.some(spell => spell.spell_id === entry.cast.spellId) : entry.cast.spellId === spellId)
    .map(session => <TwinResult key={session.cast.id} {...props} session={session} />);
}
