import { useState } from 'react';
import type { CharacterAction } from '../../../shared/character-action';
import type { CharacterRecord } from '../../../shared/character-document';
import type { SpellRollSession } from '../../../shared/spell-roll-state';
import type { SpellDamageStage } from '../../../shared/spell-damage-stages';
import { availableSpellDamageStages, boundSpellDamageStageTarget, canTriggerSpellDamage, chaosBoltTypes, lockedStageType, spellStageMatchesRecordedSave, spellStageParts } from '../../../shared/spell-damage-stages';
import { domainDamageReady } from '../../../shared/cleric-domain-effects';
import { readCombatState } from '../../../shared/combat';
import { glyphCreature } from '../../../shared/spell-glyph-state';
import { availableMetamagicPoints } from '../../../shared/metamagic-points';
import { cannotAct } from '../../../shared/conditions';
import { knowsEmpoweredSpell } from '../../../shared/spell-metamagic';
import { combatAbilityModifier } from '../../../shared/combat-character';
import { damageLabels } from '../../lib/combat-presets';
import { affinityReady } from '../../lib/elemental-affinity';
import { DomainDamageOptions } from './DomainDamageOptions';
import { ElementalAffinityChoice, ElementalAffinityReceipt, type AffinityChoice } from './ElementalAffinity';
import { SpellBombardmentControls } from './SpellBombardmentControls';
import { SpellObjectDamage } from './SpellObjectDamage';
import { SpellPresetHealing, SpellPresetParts } from './SpellPresetParts';
import { useSpellPresetRoll } from './useSpellPresetRoll';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = {
  character: CharacterRecord;
  session: SpellRollSession;
  index: number;
  zh: boolean;
  busy: boolean;
  onAction: (action: CharacterAction) => Promise<boolean>;
};
type DamageType = keyof typeof damageLabels;

function diceFormula(part: { count: number; sides: number; bonus: number; divisor?: number; repeat?: number }, factor: number) {
  const count = part.count * factor;
  const value = count ? `${count}d${part.sides}${part.bonus ? ` ${part.bonus < 0 ? '−' : '+'} ${Math.abs(part.bonus)}` : ''}` : String(Math.max(0, part.bonus));
  return part.repeat ? `${part.repeat} × (${value})` : part.divisor ? `(${value}) ÷ ${part.divisor}` : value;
}

export function StagedSpellDamage({ stages, ...props }: Props & { stages: SpellDamageStage[] }) {
  const { character, session, index, busy, zh } = props;
  const l = (cn: string, en: string) => zh ? cn : en, local = zh ? 0 : 1;
  const resolution = useCombatResolution(character, busy, props.onAction);
  const instance = session.instances[index];
  const [choice, setChoice] = useState(''), [targetDraft, setTarget] = useState(instance.target);
  const [type, setType] = useState<DamageType>(), [units, setUnits] = useState('');
  const [critical, setCritical] = useState(false), [confirmed, setConfirmed] = useState(false);
  const [temporaryHpSelf, setTemporaryHpSelf] = useState(false);
  const [maximize, setMaximize] = useState(false), [affinity, setAffinity] = useState<AffinityChoice>();
  const preset = useSpellPresetRoll(session.cast, critical);
  const combat = readCombatState(character.combat_state_json);
  const saveSession = combat.classState.spellSaves.find(entry => entry.cast.id === session.cast.id);
  const typedTargets = stages.flatMap(stage => {
    const name = boundSpellDamageStageTarget(stage);
    return name !== undefined && availableSpellDamageStages(session, [stage], index, name).length ? [name] : [];
  });
  const realityBreak = session.cast.spellId === 'reality-break';
  const hasTypedTargets = !!(session.cast.prismaticSpray || session.cast.symbol || realityBreak);
  const boundTarget = glyphCreature(session.cast);
  const target = boundTarget ?? (session.cast.twinTargets ? instance.target : hasTypedTargets && !typedTargets.includes(targetDraft) ? typedTargets[0] ?? '' : targetDraft);
  const stageOptions = availableSpellDamageStages(session, stages, index, target).filter(stage => canTriggerSpellDamage(session, combat, stage));
  const available = stageOptions.filter(stage => spellStageMatchesRecordedSave(stage, saveSession, target));
  const stage = available.find(entry => entry.id === choice) ?? available[0];
  const locked = stage && lockedStageType(session, stage);
  const options = stage?.parts.flatMap(part => typeof part.type === 'string' ? [] : part.type) ?? [];
  const damageType = locked ?? options.find(option => option === type);
  const unitsValue = units === '' ? stage?.units?.min ?? 0 : Number(units);
  const validUnits = !stage?.units || Number.isInteger(unitsValue) && unitsValue >= stage.units.min && unitsValue <= stage.units.max;
  const parts = stage ? spellStageParts(stage, session.cast, damageType ?? options[0], validUnits ? unitsValue : stage.units?.min) : [];
  const usePreset = session.cast.spellId !== 'wish' || stage?.onlyPreset;
  const presetParts = usePreset ? preset.parts : [];
  const affinityParts = [...parts, ...presetParts.filter(part => part.damageType !== 'healing').map(part => ({ id: `preset:${part.id}`, type: part.damageType }))];
  const elementalAffinity = session.affinityUsed || stage?.chaos || stage?.result ? undefined : affinity;
  const hasRequiredTarget = !stage?.chaos && !stage?.limit?.perTarget || !!stage?.self || !!target.trim();
  const eligible = !!stage && hasRequiredTarget && (!options.length || !!damageType) && validUnits && confirmed && (!usePreset || preset.valid) && (!stage.onlyPreset || !!presetParts.length) &&
    affinityReady(session, affinityParts.map(part => ({ id: part.id, type: part.type ?? '' })), elementalAffinity, character) &&
    domainDamageReady(character, combat, { maximize }, false, `spell:${session.cast.spellId}`);

  return <fieldset className="min-w-0 space-y-3 border-t border-success-edge pt-3" disabled={busy} data-testid={`spell-stage-instance-${index}`}>
    <legend className="font-semibold">{l(`伤害事件 ${index + 1}`, `Damage event ${index + 1}`)}</legend>
    {instance.damage ? <StageResult {...props} /> : !stage ? <div className="space-y-2">
      <p>{realityBreak ? l('在目标回合开始掷 d10，完成分支要求后可掷伤害。', 'Roll the d10 at the start of the target’s turn, then complete its effect before rolling damage.') : session.cast.prismaticSpray ? l('完成目标的敏捷豁免后，若掷出伤害光束，可在这里掷伤害。', 'Resolve the target’s Dexterity save first. Its damaging rays can then be rolled here.') : session.cast.symbol ? l('结算光球内目标的体质豁免后，可掷死亡徽记的伤害。', 'Resolve a creature’s Constitution save before rolling Death Symbol damage.') : stageOptions.length ? l('当前目标的豁免结果没有触发这些阶段。', 'This target’s save did not trigger the available phases.') : l('当前目标没有可用的伤害阶段。', 'No damage phase is available for this target.')}</p>
      {!boundTarget && !session.cast.twinTargets && !hasTypedTargets && <label className="block space-y-1">{l('目标名称', 'Target name')}<input data-testid="spell-stage-target" className={combatInput} maxLength={100} value={target} onChange={event => { setTarget(event.target.value); setConfirmed(false); }} /></label>}
    </div> : <>
      {stages.length > 1 && !hasTypedTargets ? <label className="block space-y-1">{l('伤害阶段', 'Damage phase')}
        <select data-testid="spell-damage-stage" className={combatInput} value={stage.id} onChange={event => {
          setChoice(event.target.value); setType(undefined); setUnits(''); setCritical(false); setConfirmed(false); setTemporaryHpSelf(false); setAffinity(undefined); setMaximize(false);
        }}>
          {stages.map(entry => <option key={entry.id} value={entry.id} disabled={!available.includes(entry)}>{entry.label[local]}</option>)}
        </select>
      </label> : <p className="font-semibold">{stage.label[local]}</p>}
      {session.cast.glyphRuneType ? <p>{l('爆炸范围内的受影响目标共用这组伤害骰。', 'Affected creatures share this damage roll.')}</p>
        : hasTypedTargets && !session.cast.twinTargets ? <label className="block space-y-1">{l('结算目标', 'Target')}
        <select data-testid={realityBreak ? 'reality-break-damage-target' : session.cast.symbol ? 'symbol-damage-target' : 'prismatic-ray-target'} className={combatInput} value={target} onChange={event => {
          setTarget(event.target.value); setConfirmed(false); setAffinity(undefined); setMaximize(false);
        }}>{typedTargets.map(name => <option key={name} value={name}>{name || l('初次触发时光球内的目标', 'Targets in the sphere at activation')}</option>)}</select></label>
        : boundTarget || stage.self || session.cast.twinTargets || temporaryHpSelf ? <p>{l('结算目标', 'Target')} · {stage.self || temporaryHpSelf ? character.name : target}</p> :
        <label className="block space-y-1">{stage.chaos || stage.limit?.perTarget ? l('目标名称', 'Target name') : l('目标名称（多目标共用这组骰时留空）', 'Target name (leave blank to share this roll)')}
          <input data-testid="spell-stage-target" className={combatInput} maxLength={100} value={target} onChange={event => { setTarget(event.target.value); setConfirmed(false); }} />
        </label>}
      {options.length > 0 && <label className="block space-y-1">{l('原始伤害类型', 'Original damage type')}
        <select data-testid="spell-stage-type" className={combatInput} value={damageType ?? ''} disabled={!!locked} onChange={event => {
          setType(options.find(option => option === event.target.value)); setAffinity(undefined); setMaximize(false); setConfirmed(false);
        }}>
          <option value="">{l('选择伤害类型', 'Choose damage type')}</option>
          {options.map(option => <option key={option} value={option}>{damageLabels[option][local]}</option>)}
        </select>
      </label>}
      {stage.units && <label className="block space-y-1">{stage.units.label[local]}
        <input data-testid="spell-stage-units" className={combatInput} type="number" min={stage.units.min} max={stage.units.max} value={units === '' ? stage.units.min : units}
          onChange={event => { setUnits(event.target.value); setConfirmed(false); }} />
      </label>}
      {!!stage.critical && <label className="flex min-h-10 items-center gap-2"><input data-testid="spell-stage-critical" type="checkbox" checked={critical} onChange={event => setCritical(event.target.checked)} />{l('这次攻击暴击', 'This attack critically hit')}</label>}
      {!stage.onlyPreset && <p className="font-semibold tabular-nums" data-testid="spell-stage-formula">{parts.map(part => `${diceFormula(part, critical ? stage.critical ?? 1 : 1)}${stage.chaos || !part.type || options.length && !damageType ? '' : ` ${damageLabels[part.type][local]}`}`).join(' + ')}</p>}
      {stage.note && <p className="text-muted-foreground">{stage.note[local]}</p>}
      {stage.save && !stage.save.outcome && stage.save.success !== 'full' && <p className="text-muted-foreground">{stage.save.success === 'half' ? l('目标豁免成功减半，失败承受全伤。', 'A successful save halves damage. A failed save takes full damage.') : l('目标豁免成功免伤。', 'A successful save avoids this damage.')}</p>}
      {!stage.chaos && !stage.result && <>
        <DomainDamageOptions character={character} zh={zh} disabled={busy} attack={false}
          parts={[...parts.map(part => ({ damageType: part.type ?? '', count: part.count })), ...presetParts]}
          value={{ maximize }} onChange={value => setMaximize(!!value?.maximize)} />
        <ElementalAffinityChoice session={session} parts={affinityParts.map(part => ({ id: part.id, type: part.type ?? '' }))} value={elementalAffinity} onChange={setAffinity} zh={zh} />
      </>}
      {usePreset && <SpellPresetParts draft={preset} zh={zh} />}
      {stage.result === 'temporary-hp' && <label className="flex min-h-10 items-center gap-2"><input type="checkbox" data-testid="spell-stage-temp-hp-self" checked={temporaryHpSelf}
        onChange={event => { setTemporaryHpSelf(event.target.checked); setConfirmed(false); }} />{l('本次亡灵目标是本人', 'My character is this undead target')}</label>}
      <label className="flex min-h-10 items-center gap-2"><input data-testid="spell-stage-confirm" type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />{l('本阶段已实际触发', 'This phase has actually triggered')}</label>
      <button data-testid="spell-stage-roll" className={combatPrimary} disabled={busy || !eligible} onClick={event => {
        if (event.detail < 2 && eligible) void resolution.run({ ability: 'spell-stage-damage', castId: session.cast.id, index, stageId: stage.id,
          damageTriggered: true, critical, target, damageType, units: stage.units ? unitsValue : undefined, destruction: maximize, elementalAffinity,
          temporaryHpSelf: stage.result === 'temporary-hp' && temporaryHpSelf, ...(usePreset ? preset.choice : {}) });
      }}>{stage.onlyPreset ? l('掷预设效果', 'Roll preset effects') : stage.result ? l('掷临时生命值', 'Roll temporary hit points') : parts.every(part => part.count === 0) ? l('结算固定伤害', 'Resolve fixed damage') : l('掷本阶段伤害', 'Roll damage for this phase')}</button>
      {resolution.error && <p role="alert">{l('伤害未保存，请核对阶段和目标。', 'Damage not saved. Check the phase and target.')}</p>}
    </>}
  </fieldset>;
}

function StageResult(props: Props) {
  const { character, session, index, busy, zh } = props, l = (cn: string, en: string) => zh ? cn : en;
  const damage = session.instances[index].damage!;
  const presetOnly = session.cast.spellId === 'wish' && damage.stage?.id === 'preset';
  const parts = presetOnly ? damage.parts.filter(part => part.id !== 'spell-base') : damage.parts;
  const resolution = useCombatResolution(character, busy, props.onAction);
  const [selected, setSelected] = useState<{ part: number; die: number }[]>([]);
  const state = readCombatState(character.combat_state_json);
  const pending = damage.stage?.chaos && !damage.stage.typeChosen;
  const choices = pending ? [...new Set(damage.parts[0].dice.slice(0, 2).map(die => chaosBoltTypes[die.value - 1]))] : [];
  const limit = session.empowered ? session.empowered.limit - session.empowered.used : Math.max(1, combatAbilityModifier(character, 'cha'));
  const canEmpower = !damage.stage?.result && (!damage.stage?.chaos || index === session.instances.length - 1) && !damage.locked && !damage.applied && !damage.empowered && limit > 0 && knowsEmpoweredSpell(character) &&
    !session.cast.surgeCasting && !cannotAct(character, state) && (!!session.empowered || availableMetamagicPoints(character) >= 1);
  const revision = { castId: session.cast.id, index, damageId: damage.id, expectedDamageRevision: damage.revision };
  return <div className="space-y-2" data-testid="spell-stage-result">
    <p>{zh ? damage.stage?.name : damage.stage?.nameEn}{damage.stage?.target && ` · ${damage.stage.target}`}</p>
    {parts.length > 0 && <p className="font-semibold">{damage.stage?.result ? l('临时生命值', 'Temporary hit points') : l('减免前伤害', 'Damage before reductions')} <strong data-testid="spell-damage-total">{damage.total}</strong></p>}
    {parts.map((part, p) => <div key={part.id} className="space-y-1">
      <p>{pending && /^spell-base/.test(part.id) ? l('待选类型', 'Choose type') : damageLabels[part.type][zh ? 0 : 1]} · {diceFormula({ ...part, count: part.dice.length }, 1)} · {part.total}</p>
      <div className="flex flex-wrap gap-1.5">{part.dice.map((die, d) => {
        const active = selected.some(entry => entry.part === p && entry.die === d);
        return canEmpower && /^spell-base(?::\d+)?$/.test(part.id) && !part.maximized && !die.rerolled
          ? <button type="button" key={d} className={combatButton} aria-pressed={active} aria-label={l(`强效骰 ${p + 1}.${d + 1} · ${die.value}`, `Empower die ${p + 1}.${d + 1} · ${die.value}`)} onClick={() => setSelected(active ? selected.filter(entry => entry.part !== p || entry.die !== d) : [...selected, { part: p, die: d }])}>{die.value}</button>
          : <span key={d} className="rounded border border-border px-2 py-1 tabular-nums">{die.rerolled ? `${die.original} → ${die.value}` : die.value}</span>;
      })}</div>
    </div>)}
    {pending && <div className="space-y-2"><p>{l('从前两颗基础 d8 的最终点数对应的类型中选择。', 'Choose a damage type from the final values of the two base d8s.')}</p>
      {choices.map(choice => <button type="button" key={choice} className={combatPrimary} disabled={busy} onClick={() => void resolution.run({ ability: 'spell-stage-chaos-type', ...revision, damageType: choice })}>{damageLabels[choice][zh ? 0 : 1]}</button>)}
    </div>}
    {canEmpower && selected.length > 0 && <button data-testid="spell-empower" className={combatPrimary} disabled={busy || selected.length > limit} onClick={() => void resolution.run({ ability: 'spell-empower', ...revision, dice: selected })}>{l(`强效重掷 ${selected.length}/${limit}`, `Empower ${selected.length}/${limit} dice`)}</button>}
    {!pending && !damage.stage?.result && <SpellBombardmentControls {...props} />}
    <ElementalAffinityReceipt session={session} zh={zh} />
    <SpellPresetHealing {...props} />
    {!pending && !damage.stage?.result && parts.length > 0 && <SpellObjectDamage {...props} />}
    {damage.applied ? <p>{l('目标卡已处理。', 'Applied on target sheet.')}</p> : !pending && !damage.stage?.prismatic && !damage.stage?.symbolEvent && damage.stage?.save?.trigger !== 'break-rift' && !damage.stage?.result && parts.length > 0 &&
      <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'spell-roll-applied', ...revision })}>{l('标记已在目标卡处理', 'Mark applied on target sheet')}</button>}
    {resolution.error && <p role="alert">{l('结算未保存，请刷新查看这组骰。', 'Not saved. Refresh to check this roll.')}</p>}
  </div>;
}
