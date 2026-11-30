import {requiresVisibleSpellTargets} from '../../../shared/spell-visible-targets';
import {SurgeSightTargetControls,VisualTargetControls} from './SurgeSightTargetControls';
import {readCombatState} from '../../../shared/combat';
import {surgeSightAvailable} from '../../../shared/surge-sight';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CastMetamagic } from '../../../shared/spell-cast-state';
import type { SpellTargetsChoice } from '../../../shared/spell-save-state';
import { combatAbilityModifier } from '../../../shared/combat-character';
import { activeConditions } from '../../../shared/conditions';
import { spellSavingThrow } from '../../../shared/spell-save-rules';
import { combatButton, combatInput } from './styles';

type Props = { character: CharacterRecord; spell: CharacterRecord['spells'][number]; metamagic?: CastMetamagic;
  value: SpellTargetsChoice; onChange: (value: SpellTargetsChoice) => void; busy: boolean; zh: boolean };
export function SpellTargetControls({ character, spell, metamagic, value, onChange, busy, zh }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, careful = metamagic === 'careful', usesMetamagic=careful||metamagic==='heightened';
  const combat=readCombatState(character.combat_state_json),sight=combat.classState.sorcerer.surge?.seeInvisible;
  if (!spellSavingThrow(spell)&&!requiresVisibleSpellTargets(spell)) return null;
  const limit = careful ? Math.max(1, combatAbilityModifier(character, 'cha')) : 1;
  const selected = value.targets.filter((target) => target.metamagic).length;
  function update(index: number, patch: Partial<SpellTargetsChoice['targets'][number]>) {
    onChange({ ...value, eligibleTargets:false, targets: value.targets.map((target, i) => i === index ? { ...target, ...patch } : target) });
  }
  return <fieldset className="space-y-2" disabled={busy} data-testid="spell-target-controls">
    <legend className="font-semibold">{l('本次施法目标', 'Targets for this cast')}{usesMetamagic&&<> · {selected}/{limit} {l('超魔目标', 'Metamagic targets')}</>}</legend>
    {value.targets.map((target, index) => <div className="space-y-1" key={index}>
      <div className="flex gap-2"><input className={combatInput} data-testid={`spell-target-input-${index}`} aria-label={l(`目标 ${index + 1} 姓名`, `Target ${index + 1} name`)} maxLength={100} value={target.name} onChange={(e) => update(index, { name: e.target.value, visual:undefined, surgeSight:undefined })} />
        <button type="button" className={combatButton} disabled={value.targets.length <= 1} aria-label={l(`移除目标 ${index + 1}`, `Remove target ${index + 1}`)} onClick={() => onChange({ ...value, targets: value.targets.filter((_, i) => i !== index) })}>×</button></div>
      {(sight||target.surgeSight)&&<label className="flex min-h-11 items-center gap-2"><input data-testid={`spell-target-sight-${index}`} type="checkbox" checked={!!target.surgeSight} disabled={!target.surgeSight&&(!sight||!surgeSightAvailable(character,combat,sight.sourceId))} onChange={e=>update(index,{visual:undefined,surgeSight:e.target.checked&&sight?{sourceId:sight.sourceId,lineOfSight:true}:undefined})}/><span>{l('目标隐形：使用浪涌视力，确认视线及其他视觉条件允许看见','Invisible target: use surge sight; confirm line of sight and other sight conditions allow seeing it')}</span></label>}
      {target.surgeSight&&<SurgeSightTargetControls character={character} target={target.name} proof={target.surgeSight} zh={zh} onChange={surgeSight=>update(index,{surgeSight})}/>}
      {!target.surgeSight&&requiresVisibleSpellTargets(spell)&&<VisualTargetControls character={character} target={target.name} value={target.visual} zh={zh} onChange={visual=>update(index,{visual})}/>}
      {usesMetamagic&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4" data-testid={`spell-meta-target-${index}`} checked={target.metamagic} onChange={(e) => update(index, { metamagic: e.target.checked })} />
        <span>{careful ? l('谨慎保护此目标', 'Protect this target with Careful Spell') : l('升阶影响此目标的首次豁免', 'Heighten this target’s first save')}</span></label>}
    </div>)}
    {spell.spell_id !== 'reality-break' && <button type="button" className={combatButton} disabled={value.targets.length >= 40} onClick={() => onChange({ ...value, targets: [...value.targets, { name: '', metamagic: careful && selected < limit }] })}>{l('添加目标', 'Add target')}</button>}
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4 shrink-0" data-testid="spell-targets-eligible" checked={value.eligibleTargets} onChange={(e) => onChange({ ...value, eligibleTargets: e.target.checked, carefulSavesNow: careful && e.target.checked })} />
      <span>{careful ? l('目标符合施法条件，受保护者在施法当回合进行豁免', 'Targets are eligible; protected creatures save on the casting turn') : spellSavingThrow(spell)?l('目标符合射程与施法条件，并需进行此法术的豁免', 'Targets meet range and targeting conditions and must save against this spell'):l('目标符合本法术的射程、可见性及目标条件','Targets meet this spell’s range, visibility and targeting requirements')}</span></label>
    {activeConditions(character).has('charmed') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-4 shrink-0" checked={value.targetNotCharmer} onChange={(e) => onChange({ ...value, targetNotCharmer: e.target.checked })} /><span>{l('这些目标不违反魅惑对我的目标限制', 'These targets satisfy my charmed targeting restriction')}</span></label>}
    <p>{!usesMetamagic?l('记录本次法术目标；适用的豁免修正会自动计入。','Record targets for this spell; applicable save modifiers are included automatically.'):careful ? l('自动豁免成功；成功时仍可能受到半数伤害。后续回合的豁免按法术及桌上裁定处理。', 'Automatically succeeds on casting-turn saves; success may still deal half damage. Resolve later saves using the spell and your table’s ruling.')
      : l('只影响所选目标的第一次豁免；目标原有优势与劣势相抵。之后的豁免不再受本次升阶影响。', 'Only the selected target’s first save is affected. Advantage cancels disadvantage; later saves are not heightened.')}</p>
  </fieldset>;
}
