import { FavoredFoeChoiceControl } from './FavoredFoeControls';
import { ownsFavoredFoe } from '../../../shared/favored-foe';
import type { CharacterRecord } from '../../../shared/character-document';
import type { WildShapeForm } from '../../../shared/wild-shape-form-schema';
import { readCombatState } from '../../../shared/combat';
import { naturalAttackAbility, naturalClassOptionsSchema, type NaturalClassOptions } from '../../../shared/natural-class-combat';
import { naturalMelee } from '../../../shared/druid-economy';
import { BLADE_FLOURISH, PSYCHIC_BLADES, MASTER_FLOURISH } from '../../../shared/bard-weapons';
import { availableDivineStrikes, divineStrikeReady } from '../../../shared/cleric-weapons';
import { hasCombatFeature } from '../../../shared/combat-character';
import { combatSlots, combatSlotPool, combatSlotLabel } from '../../lib/combat-costs';
import { damageLabels } from '../../lib/combat-presets';
import { combatInput } from './styles';

export type NaturalBardDraft = { slashingTargets: string[]; move: boolean };
export function NaturalClassControls({character,form,action,zh,disabled,creature,attackAction,options:raw,onChange,bard,onBard,strength,onStrength}: {
  character:CharacterRecord;form:WildShapeForm;action:WildShapeForm['actions'][number];zh:boolean;disabled:boolean;creature:boolean;attackAction:boolean;
  options?:NaturalClassOptions;onChange:(v:NaturalClassOptions)=>void;bard:NaturalBardDraft;onBard:(v:NaturalBardDraft)=>void;strength?:boolean;onStrength?:(v:boolean)=>void;
}) {
  const l=(a:string,b:string)=>zh?a:b,combat=readCombatState(character.combat_state_json),options=naturalClassOptionsSchema.parse(raw),melee=naturalMelee(action);
  const smite=melee && hasCombatFeature(character,'paladin',2,'divine-smite'),stun=melee && hasCombatFeature(character,'monk',5,'stunning-strike');
  const psychic=hasCombatFeature(character,'bard',3,PSYCHIC_BLADES),flourish=hasCombatFeature(character,'bard',3,BLADE_FLOURISH);
  const domains=availableDivineStrikes(character),unknown=naturalAttackAbility(form,action)===null && melee && (hasCombatFeature(character,'barbarian',1,'rage') || hasCombatFeature(character,'barbarian',2,'reckless-attack'));
  if(!action.damage.length || (!smite&&!stun&&!psychic&&!flourish&&!domains.length&&!unknown&&!ownsFavoredFoe(character)))return null;
  const slots=combatSlots(character,1),slotId=options.smite?(options.smite.pool==='pact'?'pact':`${options.smite.pool}:${options.smite.level}`):'';
  const domain=domains.find(d=>d.featureId===options.divineStrike?.featureId);
  return <fieldset disabled={disabled} className="min-w-0 space-y-2 rounded-md border border-[#d6d0c7] bg-[#fffdfa] p-3 text-sm [overflow-wrap:anywhere]" data-testid="natural-class-options">
    <legend className="px-1 font-medium">{l('随此击结算','Resolve with this hit')}</legend>
    <FavoredFoeChoiceControl character={character} value={options.favoredFoe} onChange={value=>onChange(naturalClassOptionsSchema.parse({...options,favoredFoe:value}))} zh={zh} disabled={disabled} creature={creature} />
    {unknown&&onStrength&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!!strength} onChange={e=>onStrength(e.target.checked)}/>{l('DM 已确认此天然攻击使用力量（原条目有特殊加值）','DM confirms this natural attack uses Strength (the stat block has exceptional modifiers)')}</label>}
    {(smite||options.smite)&&<><label className="block">{l('至圣斩法术位','Divine Smite slot')}<select className={combatInput} aria-label={l('至圣斩法术位','Divine Smite slot')} value={slotId} disabled={!creature} onChange={e=>{const slot=slots.find(s=>s.id===e.target.value);onChange({...options,smite:slot?{pool:combatSlotPool(slot),level:slot.level,undeadOrFiend:false}:undefined});}}><option value="">{l('不加入至圣斩','No Divine Smite')}</option>{slots.map(s=><option key={s.id} value={s.id} disabled={!s.remaining}>{combatSlotLabel(s,zh)} · {s.level} · {s.remaining}/{s.total}</option>)}</select></label>{options.smite&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={options.smite.undeadOrFiend} onChange={e=>onChange({...options,smite:{...options.smite!,undeadOrFiend:e.target.checked}})}/>{l('目标是不死生物或邪魔（额外 1d8）','Target is undead or a fiend (+1d8)')}</label>}</>}
    {(domains.length>0||options.divineStrike)&&<label className="block">{l('神圣打击','Divine Strike')}<select className={combatInput} aria-label={l('神圣打击','Divine Strike')} value={options.divineStrike?.featureId??''} disabled={!creature} onChange={e=>{const d=domains.find(d=>d.featureId===e.target.value);onChange({...options,divineStrike:d?{featureId:d.featureId,damageType:d.types[0]}:undefined});}}><option value="">{l('不加入','Do not add')}</option>{domains.map(d=><option key={d.featureId} value={d.featureId} disabled={!divineStrikeReady(combat)}>{zh?d.name:d.nameEn}</option>)}</select></label>}
    {domain&&domain.types.length>1&&<select className={combatInput} aria-label={l('神圣打击伤害类型','Divine Strike damage type')} value={options.divineStrike!.damageType} onChange={e=>onChange({...options,divineStrike:{...options.divineStrike!,damageType:e.target.value as NonNullable<NaturalClassOptions['divineStrike']>['damageType']}})}>{domain.types.map(t=><option key={t} value={t}>{damageLabels[t]?.[zh?0:1]??t}</option>)}</select>}
    {(stun||options.stunning)&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={options.stunning} disabled={!creature} onChange={e=>onChange({...options,stunning:e.target.checked})}/>{l('震慑拳：消耗 1 气，记录目标体质豁免','Stunning Strike: spend 1 ki and record the target CON save')}</label>}
    {(psychic||options.psychic)&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={options.psychic} disabled={!creature||(!options.psychic&&(!combat.classState.ownTurn||combat.classState.bard.psychicUsed))} onChange={e=>onChange({...options,psychic:e.target.checked})}/>{l('心灵之刃：消耗 1 次激励','Psychic Blades: spend 1 inspiration use')}</label>}
    {(flourish||options.flourish)&&<><label className="block">{l('剑舞','Blade Flourish')}<select className={combatInput} aria-label={l('剑舞','Blade Flourish')} value={options.flourish?.kind??''} onChange={e=>{onChange({...options,flourish:e.target.value?{kind:e.target.value as NonNullable<NaturalClassOptions['flourish']>['kind'],master:false}:undefined});onBard({slashingTargets:[],move:false});}}><option value="">{l('不加入剑舞','No Flourish')}</option>{(['defensive','slashing','mobile'] as const).map((k,i)=><option key={k} value={k} disabled={!creature||!attackAction||!combat.classState.ownTurn||combat.classState.usedThisTurn.includes('blade-flourish')}>{(zh?['防御 · AC 加值','挥砍 · 附近目标','机动 · 推离与移动']:['Defensive · AC','Slashing · nearby targets','Mobile · push and move'])[i]}</option>)}</select></label>{!attackAction&&<p>{l('剑舞需要普通攻击动作；多重攻击、吞咽和附赠／机会攻击不满足。','Flourish needs the Attack action; Multiattack, Swallow, bonus and opportunity attacks do not qualify.')}</p>}</>}
    {options.flourish&&<>
      {hasCombatFeature(character,'bard',14,MASTER_FLOURISH)&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={options.flourish.master} onChange={e=>onChange({...options,flourish:{...options.flourish!,master:e.target.checked}})}/>{l('大师剑舞：d6，不消耗激励','Master’s Flourish: d6, no inspiration cost')}</label>}
      {options.flourish.kind==='slashing'&&<label className="block">{l('其他可见且在自身 5 尺内的目标（逗号分隔）','Other visible targets within 5 ft of you (comma separated)')}<input className={combatInput} value={bard.slashingTargets.join(',')} onChange={e=>onBard({...bard,slashingTargets:e.target.value.split(/[,，]/)})}/></label>}
      {options.flourish.kind==='mobile'&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={bard.move} onChange={e=>onBard({...bard,move:e.target.checked})}/>{l('立即消耗反应，按当前步行速度移至目标 5 尺内的空位','Spend reaction now to move up to walking speed to an unoccupied space within 5 ft of target')}</label>}
      <p>{l('暴击附伤与效果分骰；AC、推离距离和其他目标伤害使用第一颗剑舞骰。','Critical damage has a separate die; AC, push distance and nearby damage use the first Flourish die.')}</p>
    </>}
    <p className="text-[#615c54]">{l('确认命中后随伤害一起扣费；实体骰按下面列出的骰组顺序录入。','Costs are paid with hit damage; enter physical dice in the group order shown below.')}</p>
  </fieldset>;
}
