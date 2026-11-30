import {affinityReady} from '../../lib/elemental-affinity';
import {ElementalAffinityChoice,ElementalAffinityReceipt,type AffinityChoice} from './ElementalAffinity';
import { useSpellPresetRoll } from './useSpellPresetRoll';
import { SpellPresetParts, SpellPresetHealing } from './SpellPresetParts';
import { SpellObjectDamage } from './SpellObjectDamage';
import { readCombatState } from '../../../shared/combat';
import { formHasTrait } from '../../../shared/druid-battle-state';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { SpellRollSession } from '../../../shared/spell-roll-state';
import { SPELL_DAMAGE_TYPES } from '../../../shared/spell-roll-state';
import { damageLabels } from '../../../shared/combat-rolls';
import { activeConditions } from '../../../shared/conditions';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; session: SpellRollSession; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
export function ManualSpellDamage({ session, index, ...props }: Props & { index: number }) {
  const { zh, busy, character } = props, l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, props.onAction);
  const manual = readCombatState(character.combat_state_json).turnMode === 'manual';
  const spell = character.spells.find(entry => entry.spell_id === session.cast.spellId);
  let defaultType = '';
  try { const data = JSON.parse(spell?.damage_json || '{}'); defaultType = data.damage_type?.index || ''; } catch { /* Missing metadata leaves the type selectable. */ }
  const [maximumConfirmed,setMaximumConfirmed]=useState(false);
  const [effect, setEffect] = useState(''), [confirmed, setConfirmed] = useState(false);
  const [groups, setGroups] = useState([{ type: session.cast.damageConversion?.to ?? (SPELL_DAMAGE_TYPES.some(type => type === defaultType) ? defaultType : ''), amount: '' }]);
  const damage = session.instances[index].damage;

  const [affinity,setAffinity]=useState<AffinityChoice>();
  const elementalAffinity=session.affinityUsed?undefined:affinity;
  const preset = useSpellPresetRoll(session.cast, false);
  const affinityParts=[...groups.map((p,i)=>({id:`manual:${i}`,type:p.type})),...preset.parts.filter(p=>p.damageType!=='healing').map(p=>({id:`preset:${p.id}`,type:p.damageType}))];
  const valid = (!session.cast.surgeDamageId||maximumConfirmed) && affinityReady(session,affinityParts,elementalAffinity,character) && preset.valid && (manual || (effect.trim() && confirmed)) && groups.every(group => SPELL_DAMAGE_TYPES.some(type => type === group.type)
    && group.type !== session.cast.damageConversion?.from && /^\d+$/.test(group.amount) && Number(group.amount) <= 100000)
    && new Set(groups.map(group => group.type)).size === groups.length;
  const update = (index: number, patch: Partial<typeof groups[number]>) => setGroups(groups.map((group, i) => i === index ? { ...group, ...patch } : group));
  return <fieldset className="space-y-2 border-t pt-3" disabled={busy} data-testid={`spell-manual-instance-${index}`}>
    <legend className="font-semibold">{l('伤害记录', 'Damage record')} {index + 1}{session.cast.twinTargets && ` · ${session.instances[index].target}`}</legend>
    {!damage && formHasTrait(readCombatState(character.combat_state_json).classState.druid.shape?.form, 'Siege Monster') && <p>{l('填写未计攻城翻倍、未减免的伤害；物件在保存后单独结算。', 'Enter damage before Siege Monster and reductions; resolve objects separately after saving.')}</p>}
    {session.cast.surgeDamageId&&<p data-testid="spell-surge-maximum">{l('狂野浪涌：本次法术应使用减免前最大伤害。','Wild Surge: use this spell’s maximum damage before reductions.')}</p>}
    {damage ? <div className="space-y-2" data-testid="spell-manual-result"><p>{damage.effect}</p><p>{l('减免前伤害', 'Damage before reductions')}: <strong>{damage.total}</strong></p>
      {damage.parts.map(part => <p key={part.id}>{damageLabels[part.type][zh ? 0 : 1]} · {part.total}</p>)}
      <p>{l('已保存；请按目标豁免、抗性及法术条件处理。', 'Saved; apply target saves, resistance and spell conditions.')}</p></div> : <>
      {!manual && <p>{l('此法术包含条件或不同阶段的效果。按本次实际触发的伤害填写，同一类型合并为一项。', 'This spell has conditional or staged effects. Record the damage that actually triggered, combining matching types.')}</p>}
      {manual ? <details><summary className="cursor-pointer py-2">{l('备注（可选）', 'Note (optional)')}</summary><input aria-label={l('伤害备注', 'Damage note')} className={combatInput} maxLength={200} value={effect} onChange={e => setEffect(e.target.value)} /></details> : <label className="block">{l('目标与触发效果', 'Target and triggered effect')}<input className={combatInput} maxLength={200} value={effect} onChange={e => setEffect(e.target.value)} /></label>}
      {groups.map((group, i) => <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" key={i}>
        <label>{l('伤害类型', 'Damage type')} {i + 1}<select aria-label={l(`记录伤害类型 ${i + 1}`, `Recorded damage type ${i + 1}`)} className={combatInput} value={group.type} onChange={e => update(i, { type: e.target.value })}><option value="">{l('选择类型', 'Choose type')}</option>{SPELL_DAMAGE_TYPES.filter(type => type !== session.cast.damageConversion?.from).map(type => <option key={type} value={type}>{damageLabels[type][zh ? 0 : 1]}</option>)}</select></label>
        <label>{l('减免前合计', 'Total before reductions')} {i + 1}<input aria-label={l(`记录伤害合计 ${i + 1}`, `Recorded damage total ${i + 1}`)} className={combatInput} inputMode="numeric" value={group.amount} onChange={e => update(i, { amount: e.target.value })} /></label>
        {groups.length > 1 && <button className={combatButton} onClick={() => setGroups(groups.filter((_, index) => index !== i))}>{l('移除', 'Remove')}</button>}
      </div>)}
      <button className={combatButton} disabled={groups.length >= 12} onClick={() => setGroups([...groups, { type: '', amount: '' }])}>{l('添加伤害类型', 'Add damage type')}</button>
      {!manual && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{l('该效果已触发，填写的是减免前伤害', 'The effect triggered; these are damage totals before reductions')}</label>}
      {session.cast.preset?.parts.length ? <><p>{l('上方填写法术自身伤害，不含下方预设附加项。', 'Enter the spell damage above, excluding the preset groups below.')}</p></> : null}
      {session.cast.surgeDamageId&&<label className="flex min-h-11 items-center gap-2"><input data-testid="spell-manual-maximum" type="checkbox" checked={maximumConfirmed} onChange={e=>setMaximumConfirmed(e.target.checked)}/>{l('已按法术规则填写最大伤害，未计入目标减免','These totals use the spell’s maximum damage before target reductions')}</label>}
      <SpellPresetParts draft={preset} zh={zh} />
      <ElementalAffinityChoice session={session} parts={affinityParts} value={elementalAffinity} onChange={setAffinity} zh={zh}/>
      <button data-testid="spell-manual-save" className={combatPrimary} disabled={!valid} onClick={e => { if (e.detail < 2 && valid) void resolution.run({ ability: 'spell-manual-damage', surgeMaximumConfirmed:maximumConfirmed, elementalAffinity, ...preset.choice, castId: session.cast.id, index, effect: effect.trim() || l('现场伤害记录', 'Table damage record'), damageTriggered: true,
        groups: groups.map(group => ({ type: SPELL_DAMAGE_TYPES.find(type => type === group.type)!, amount: Number(group.amount) })) }); }}>{l('保存本次伤害', 'Save damage')}</button>
    </>}
    <ElementalAffinityReceipt session={session} zh={zh}/>
    <SpellPresetHealing {...props} session={session} index={index} />
    <SpellObjectDamage {...props} session={session} index={index} />
    {resolution.error && <p role="alert">{l('记录未保存，请检查输入后重试。', 'Not saved; check the values and retry.')}</p>}
  </fieldset>;
}

export function SpellRollTargets({ session, ...props }: Props) {
  const { zh, busy, character } = props, l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, props.onAction);
  const [targets, setTargets] = useState(['']), [eligible, setEligible] = useState(false), [notCharmer, setNotCharmer] = useState(false);
  const valid = targets.every(name => name.trim()) && new Set(targets.map(name => name.trim().toLowerCase())).size === targets.length
    && eligible && (!activeConditions(character).has('charmed') || notCharmer);
  return <fieldset className="space-y-2 border-t pt-3" disabled={busy} data-testid="spell-roll-target-entry">
    <legend className="font-semibold">{l('按目标记录豁免与伤害', 'Record saves and damage by target')}</legend>
    {targets.map((name, i) => <div className="flex gap-2" key={i}><input className={combatInput} aria-label={l(`伤害目标 ${i + 1}`, `Damage target ${i + 1}`)} maxLength={100} value={name} onChange={e => setTargets(targets.map((name, index) => i === index ? e.target.value : name))} />
      {targets.length > 1 && <button className={combatButton} aria-label={l(`移除伤害目标 ${i + 1}`, `Remove damage target ${i + 1}`)} onClick={() => setTargets(targets.filter((_, index) => index !== i))}>×</button>}</div>)}
    {session.cast.spellId !== 'reality-break' && <button className={combatButton} disabled={targets.length >= 40} onClick={() => setTargets([...targets, ''])}>{l('添加伤害目标', 'Add damage target')}</button>}
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={eligible} onChange={e => setEligible(e.target.checked)} />{l('这些目标在效果范围内，需要进行本次豁免', 'These targets are in the effect and must make this save')}</label>
    {activeConditions(character).has('charmed') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={notCharmer} onChange={e => setNotCharmer(e.target.checked)} />{l('这些目标不违反魅惑限制', 'These targets satisfy the charmed restriction')}</label>}
    <button data-testid="spell-roll-open-targets" className={combatButton} disabled={!valid} onClick={e => { if (e.detail < 2 && valid) void resolution.run({ ability: 'spell-roll-targets', castId: session.cast.id, targets, eligibleTargets: true, targetNotCharmer: notCharmer }); }}>{l('记录目标豁免', 'Record target saves')}</button>
    {resolution.error && <p role="alert">{l('目标未保存，请检查后重试。', 'Targets were not saved; check and retry.')}</p>}
  </fieldset>;
}
