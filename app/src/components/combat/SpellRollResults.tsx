import {isSurgeMissile} from '../../../shared/surge-missiles';
import {SurgeMissiles} from './SurgeMissiles';
import {availableMetamagicPoints} from '../../../shared/metamagic-points';
import {RESTORE_BALANCE} from '../../../shared/restore-balance';
import {ownsSorcererOriginFeature} from '../../../shared/sorcerer-origin';
import {combatProficiency} from '../../../shared/combat-character';
import {SpellBombardmentControls} from './SpellBombardmentControls';
import {affinityReady} from '../../lib/elemental-affinity';
import {ElementalAffinityChoice,ElementalAffinityReceipt,type AffinityChoice} from './ElementalAffinity';
import {SpellHealingControls} from './SpellHealingControls';
import {FavoredSpellAttackControls} from './FavoredSpellAttackControls';
import { SpellGraveControls } from './SpellDomainControls';
import { DomainDamageOptions, GuidedStrikeControl } from './DomainDamageOptions';
import { domainDamageReady } from '../../../shared/cleric-domain-effects';
import { glimmerDamagePart } from '../../../shared/infiltrator-glimmer';
import { FoeSlayerReceipt } from './RollResult';
import { FoeSlayerChoiceFields,FoeSlayerAfterControls } from './FoeSlayerControls';
import { ownsFoeSlayer,planFoeSlayer } from '../../../shared/foe-slayer';
import type { FoeSlayerChoice } from '../../../shared/foe-slayer-state';
import { captureMarkAttack } from '../../../shared/mark-attack';
import { FavoredFoeChoiceControl } from './FavoredFoeControls';
import { planFavoredFoe } from '../../../shared/favored-foe';
import type { FavoredFoeChoice } from '../../../shared/favored-foe-state';
import { useSpellPresetRoll } from './useSpellPresetRoll';
import { SpellPresetParts, SpellPresetHealing } from './SpellPresetParts';
import { SpellObjectDamage } from './SpellObjectDamage';
import { FormAttackConditions } from './FormAttackConditions';
import { formAttackAdvantage, formTargetSchema, hasFormAttackTraits } from '../../../shared/druid-battle-state';
import { SpellTwinResults } from './SpellTwinControls';
import { hasSpellDamage } from '../../../shared/spell-damage-source';
import { ManualSpellDamage, SpellRollTargets } from './SpellDamageEntry';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import type { SpellRollSession } from '../../../shared/spell-roll-state';
import { spellAttackDelivery } from '../../../shared/spell-roll-rules';
import { knowsEmpoweredSpell, knowsSeekingSpell } from '../../../shared/spell-metamagic';
import { combatAbilityModifier } from '../../../shared/combat-character';
import { activeConditions, attackConditionMode, cannotAct } from '../../../shared/conditions';
import { damageLabels } from '../../../shared/combat-rolls';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
const numbers = (value: string) => value.trim() ? value.trim().split(/[\s,，]+/).map(Number) : [];
const validDice = (value: number[], count: number, sides: number) => value.length === count && value.every((n) => Number.isInteger(n) && n >= 1 && n <= sides);
function SpellInstance({ session, index, ...props }: Props & { session: SpellRollSession; index: number }) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const instance = session.instances[index], { attack, damage } = instance;
  const resolution = useCombatResolution(character, busy, props.onAction);
  const [favoredFoe, setFavoredFoe] = useState<FavoredFoeChoice>(), [foeRaw, setFoeRaw] = useState('');
  const [target, setTarget] = useState(instance.target), [mode, setMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal');
  const [physical, setPhysical] = useState(false), [raw, setRaw] = useState(''), [damageRaw, setDamageRaw] = useState(''), [hexRaw, setHexRaw] = useState('');
  const [restoreBalance,setRestoreBalance]=useState(false);
  const [wrath, setWrath] = useState(false);
  const [affinity,setAffinity]=useState<AffinityChoice>();
  const elementalAffinity=session.affinityUsed?undefined:affinity;
  const maxType = (type: string) => wrath && ['thunder', 'lightning'].includes(type);
  const [glimmerRaw, setGlimmerRaw] = useState('');
  const [triggerConfirmed, setTriggerConfirmed] = useState(false);
  const [formTarget, setFormTarget] = useState(() => formTargetSchema.parse({})), [eligibleObject, setEligibleObject] = useState(false);
  const [extraRaw, setExtraRaw] = useState<Record<string, string>>({});
  const [type, setType] = useState('');
  const twinType = session.cast.twinTargets && session.profile.damageChoices.length ? session.instances.find(entry => entry.damage)?.damage?.parts[0].type : undefined;
  const chosenType = twinType ?? type;
  const [fear, setFear] = useState(false), [ignoreInvisible, setIgnoreInvisible] = useState(false), [notCharmer, setNotCharmer] = useState(false);
  const [selected, setSelected] = useState<string[]>([]), [rerollRaw, setRerollRaw] = useState('');
  const [seekDie, setSeekDie] = useState(0), [seekRaw, setSeekRaw] = useState(''), [physicalSeek, setPhysicalSeek] = useState(false);
  const combat = readCombatState(character.combat_state_json), conditions = activeConditions(character, combat);
  const [slayerDraft,setSlayerDraft]=useState<{turn:number;kind:'attack'|'damage';value?:FoeSlayerChoice}>();
  const slayerKind=attack?'damage':'attack',slayerTarget=attack?instance.target:target.trim();
  const slayerValue=slayerDraft?.turn===combat.classState.turn&&slayerDraft.kind===slayerKind&&!combat.classState.usedThisTurn.includes('foe-slayer')?slayerDraft.value:undefined;
  const foeSlayer=slayerValue?.source==='enemy'?{...slayerValue,enemy:{...slayerValue.enemy,target:slayerTarget}}:slayerValue;
  let slayerPlan:ReturnType<typeof planFoeSlayer>,slayerValid=true;
  try{slayerPlan=planFoeSlayer(character,combat,foeSlayer,instance.markAttack??captureMarkAttack(character,combat,slayerTarget,formTarget.creature),slayerKind,favoredFoe?.mode==='mark');}catch{slayerValid=false;}
  const slayerAttackBonus=session.profile.attackBonus+(slayerKind==='attack'?(slayerPlan?.bonus??0):0);
  const slayerDamageBonus=(session.profile.parts[0]?.bonus??0)+(slayerKind==='damage'?(slayerPlan?.bonus??0):0);
  const shape = combat.classState.druid.shape;
  const melee = spellAttackDelivery(session.profile) === 'melee';
  const useGlimmer = glimmerDamagePart(combat, instance.markAttack, attack?.id).length > 0;
  const originalMode = attackConditionMode(character, combat, mode, false, { attackTarget: {target: target.trim(), creature: formTarget.creature}, fearSourceVisible: fear, ignoreInvisibility: ignoreInvisible, advantage: !!shape && formAttackAdvantage(shape.form, formTarget, melee) }).mode;
  const balanceAvailable=ownsSorcererOriginFeature(character,'clockwork-soul',1,RESTORE_BALANCE),balanceRemaining=Math.max(0,combatProficiency(character)-(combat.classState.sorcerer.balance?.used??0)),effectiveMode=restoreBalance?'normal':originalMode;
  const count = effectiveMode === 'normal' ? 1 : 2;
  const canAttack = (!restoreBalance||(balanceAvailable&&balanceRemaining>0&&!combat.classState.reactionUsed&&originalMode!=='normal')) && slayerValid && (formTarget.creature || (eligibleObject && !session.cast.twinTargets)) && !cannotAct(character, combat) && (!conditions.has('charmed') || notCharmer) && (!physical || validDice(numbers(raw), count, 20));
  const part = session.profile.parts[0], damageCount = part.count * (instance.outcome === 'critical' ? 2 : 1);
  const hexCount = instance.outcome === 'critical' ? 2 : 1;
  const useHex = instance.markAttack?.creature === true && instance.markAttack.mark?.spellId === 'hex' && session.profile.kind === 'attack';
  const preset = useSpellPresetRoll(session.cast, instance.outcome === 'critical', physical, wrath);
  let foePlan: ReturnType<typeof planFavoredFoe> | undefined;
  try { foePlan = planFavoredFoe(character, combat, favoredFoe, instance.markAttack ?? { target: instance.target, creature: false, mark: null }, part.type); } catch { /* Required confirmations are completed below. */ }
  const foeCount = instance.outcome === 'critical' ? 2 : 1;
  const affinityParts=[...session.profile.parts.map(p=>({id:p.id,type:chosenType||p.type})),...preset.parts.filter(p=>p.damageType!=='healing').map(p=>({id:`preset:${p.id}`,type:p.damageType}))];
  const canDamage = affinityReady(session,affinityParts,elementalAffinity,character) && domainDamageReady(character, combat, {maximize: wrath}, false, `spell:${session.cast.spellId}`) && slayerValid && !!foePlan && (!foePlan.part || !physical || maxType(chosenType || part.type) || validDice(numbers(foeRaw), foeCount, foePlan.part.die)) && preset.valid && (!session.profile.trigger || triggerConfirmed) && (!session.profile.damageChoices.length || session.profile.damageChoices.some((choice) => choice === chosenType))
    && (!physical || (session.profile.parts.every((part, index) => !!session.cast.surgeDamageId || maxType(chosenType || part.type) || validDice(numbers(index === 0 ? damageRaw : extraRaw[part.id] ?? ''), part.count * (instance.outcome === 'critical' ? 2 : 1), part.sides)) && (!useHex || validDice(numbers(hexRaw), hexCount, 6))));
  const remaining = session.empowered ? session.empowered.limit - session.empowered.used : Math.max(1, combatAbilityModifier(character, 'cha'));
  const showEmpower = !session.cast.surgeCasting && !!damage && damage.parts.some(p => /^spell-base(?::\d+)?$/.test(p.id) && !p.maximized && p.dice.some(d => !d.rerolled)) && !damage.empowered && !damage.applied && !damage.locked && knowsEmpoweredSpell(character);
  const selectedDice = selected.map((key) => { const [part, die] = key.split(':').map(Number); return { part, die }; });
  const replacement = numbers(rerollRaw);
  const canEmpower = showEmpower && selected.length > 0 && selected.length <= remaining && !cannotAct(character, combat)
    && (!!session.empowered || availableMetamagicPoints(character) >= 1)
    && (!physical || (replacement.length === selected.length && selectedDice.every((entry, i) => validDice([replacement[i]], 1, damage!.parts[entry.part].sides))));
  const base = { castId: session.cast.id, index };
  const showSeeking = !session.cast.surgeCasting && !!attack && instance.outcome === 'miss' && !session.seeking && knowsSeekingSpell(character);
  const canSeek = showSeeking && !cannotAct(character, combat) && availableMetamagicPoints(character) >= 2
    && seekDie < attack!.dice.length && (!physicalSeek || validDice(numbers(seekRaw), 1, 20));
  return <fieldset disabled={busy} className="min-w-0 space-y-2 border-t border-[#c2d2c9] pt-3" data-testid={`spell-roll-instance-${index}`}>
    <legend className="font-semibold">{session.profile.kind === 'attack' ? l(`第 ${index + 1} 击`, `Attack ${index + 1}`) : l('本次伤害', 'Damage for this cast')}{instance.target ? ` · ${instance.target}` : ''}</legend>
    {session.profile.kind==='attack'&&!damage&&ownsFoeSlayer(character)&&<fieldset disabled={busy||combat.classState.usedThisTurn.includes('foe-slayer')} className="space-y-2 rounded border border-[#c2d2c9] p-3" data-testid="spell-foe-slayer-before"><legend>{l('屠灭众敌','Foe Slayer')} · {attack?l('伤害加值','Damage modifier'):l('命中加值','Attack modifier')}</legend>
      <FoeSlayerChoiceFields value={foeSlayer} target={slayerTarget} zh={zh} onChange={value=>setSlayerDraft({turn:combat.classState.turn,kind:slayerKind,value})}/>
      <p>{l('武器和法术共用本回合一次。实体骰只填写原始点数，加值自动计算。','Weapons and spells share one turn use. Enter raw physical dice; the modifier is added automatically.')}</p>
      {!slayerValid&&<p>{l('当前回合或目标资格不满足，请核对宿敌类型／宿怨标记。','Check this turn and the target’s Favored Enemy / Favored Foe eligibility.')}</p>}
    </fieldset>}
    {!damage && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={physical} onChange={(e) => setPhysical(e.target.checked)} />{l('录入实体骰', 'Enter physical dice')}</label>}
    {session.profile.kind === 'attack' && !attack && <>
      {session.cast.twinTargets ? <p>{l('攻击目标', 'Attack target')}：{target}</p> : <details className="text-sm" data-testid="optional-attack-target"><summary className="w-fit cursor-pointer py-2 text-[#615c54]">{l('目标备注（可选）', 'Target note (optional)')}{target ? ` · ${target}` : ''}</summary><label className="block">{l('攻击目标', 'Attack target')}<input maxLength={100} className={combatInput} value={target} placeholder={l('可留空，直接掷骰', 'Leave blank to roll directly')} onChange={(e) => { setTarget(e.target.value); setFormTarget({ ...formTarget, packTactics: false, bloodFrenzy: false }); setEligibleObject(false); }} /></label><p className="mt-1 text-[#615c54]">{l('需要关联诅咒或其他目标效果时再填写。', 'Add a name to link a curse or other target-specific effect.')}</p></details>}
      <label className="block">{l('攻击方式', 'Attack mode')}<select aria-label={l('攻击方式', 'Attack mode')} className={combatInput} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="normal">{l('普通', 'Normal')}</option><option value="advantage">{l('优势', 'Advantage')}</option><option value="disadvantage">{l('劣势', 'Disadvantage')}</option></select></label>
      {shape && hasFormAttackTraits(shape.form) && <FormAttackConditions form={shape.form} value={formTarget} onChange={setFormTarget} zh={zh} melee={melee} showTarget={false} />}
      {!formTarget.creature && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={eligibleObject} onChange={e => setEligibleObject(e.target.checked)} />{l('此物件符合本法术的攻击目标条件', 'This object is a valid attack target for this spell')}</label>}
      {conditions.has('frightened') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fear} onChange={(e) => setFear(e.target.checked)} />{l('看得见恐惧来源', 'Fear source is visible')}</label>}
      {conditions.has('invisible') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={ignoreInvisible} onChange={(e) => setIgnoreInvisible(e.target.checked)} />{l('目标能看见我，不采用隐形优势', 'Target can see me; ignore invisible advantage')}</label>}
      {conditions.has('charmed') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={notCharmer} onChange={(e) => setNotCharmer(e.target.checked)} />{l('目标不是魅惑我的生物', 'Target is not my charmer')}</label>}
      {balanceAvailable&&<label className="flex min-h-11 items-center gap-2"><input data-testid="spell-restore-balance" type="checkbox" checked={restoreBalance} onChange={e=>{setRestoreBalance(e.target.checked);setRaw('');}}/>{l(`掷骰前使用恢复平衡：我能看见自己；消耗反应与1次（剩余${balanceRemaining}次）`,`Use Restore Balance before rolling: I can see myself; costs a reaction and one use (${balanceRemaining} remain)`)}</label>}
      {restoreBalance&&originalMode==='normal'&&<p>{l('当前没有实际优势或劣势。','There is no effective advantage or disadvantage.')}</p>}
      <p>{l('本次', 'This roll')}: {count}d20 {effectiveMode === 'advantage' ? l('取高', 'keep highest') : effectiveMode === 'disadvantage' ? l('取低', 'keep lowest') : ''} {slayerAttackBonus >= 0 ? '+' : ''}{slayerAttackBonus}</p>
      {physical && <label className="block">{l('命中原始骰点', 'Raw attack dice')}<input className={combatInput} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={count === 2 ? '12, 8' : '12'} /></label>}
      <button className={combatPrimary} data-testid="spell-roll-attack" disabled={!canAttack} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'spell-roll-attack', restoreBalance:restoreBalance?{visible:true}:undefined,foeSlayer, ...base, target, mode, formTarget, eligibleObject, fearSourceVisible: fear, ignoreInvisibility: ignoreInvisible, targetNotCharmer: notCharmer, rolls: physical ? numbers(raw) : undefined }); }}>{l('掷命中', 'Roll attack')}</button>
    </>}
    <ElementalAffinityReceipt session={session} zh={zh}/>
    {attack?.d20Minimum&&<p data-testid="spell-trance-receipt">{l(`秩序恍惚：低于${attack.d20Minimum}的原始d20按${attack.d20Minimum}处理；追踪重掷保留此最低值。`,`Trance of Order: raw d20 below ${attack.d20Minimum} counts as ${attack.d20Minimum}; Seeking retains this minimum.`)}</p>}
    {attack?.restoreBalanceId&&<p data-testid="spell-balance-receipt">{l('恢复平衡已应用：攻击与追踪重掷使用单颗d20。','Restore Balance applied: attack and Seeking reroll use one d20.')}</p>}
    {attack && <p data-testid="spell-attack-result">{l('命中结果', 'Attack total')}: <strong>{attack.total}</strong> · d20 [{attack.dice.join(', ')}] {attack.bonus >= 0 ? '+' : ''}{attack.bonus}</p>}
    <GuidedStrikeControl {...props} attackId={attack?.id}/>
    {!damage && <SpellGraveControls {...props} session={session} index={index}/>}
    {session.profile.kind==='attack'&&<FoeSlayerAfterControls {...props} weaponId={`spell:${session.cast.id}:${index}`}/>}
    <FoeSlayerReceipt evidence={damage?.foeSlayer??attack?.foeSlayer} zh={zh}/>
    {attack && instance.outcome === 'pending' && <div className="flex flex-wrap gap-2">{(['hit', 'miss', 'critical'] as const).map((outcome, i) => <button className={combatButton} key={outcome} data-testid={`spell-outcome-${outcome}`} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'spell-roll-outcome', ...base, attackId: attack.id, outcome }); }}>{(zh ? ['命中', '未命中', '暴击'] : ['Hit', 'Miss', 'Critical hit'])[i]}</button>)}</div>}
    {instance.outcome === 'miss' && <p>{l('未命中，不掷伤害。', 'Missed. No damage roll.')}</p>}
    {attack?.favoredByGods && <p data-testid="favored-attack-receipt">{l('众神眷恩','Favored by the Gods')} · 2d4 [{attack.favoredByGods.dice.join(', ')}] +{attack.favoredByGods.bonus}</p>}
    <FavoredSpellAttackControls key={attack?.id} {...props} session={session} index={index}/>
    {showSeeking && <div className="space-y-2" data-testid="spell-seeking-controls">
      {attack!.dice.length > 1 && <label className="block">{l('追踪重掷哪颗 d20', 'Which d20 to reroll with Seeking')}<select aria-label={l('追踪重掷哪颗 d20', 'Which d20 to reroll with Seeking')} className={combatInput} value={seekDie} onChange={(e) => setSeekDie(Number(e.target.value))}>{attack!.dice.map((value, i) => <option value={i} key={i}>{l(`第 ${i + 1} 颗`, `Die ${i + 1}`)} · {value}</option>)}</select></label>}
      <p>{l('只重掷一颗 d20，沿用本次优势／劣势与加值，必须采用新结果。', 'Reroll one d20, retaining this attack’s mode and modifier. You must use the replacement.')}</p>
      {availableMetamagicPoints(character) < 2 && <p role="status">{l('术法点不足；追踪需要 2 点。', 'Not enough sorcery points; Seeking requires 2.')}</p>}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={physicalSeek} onChange={(e) => setPhysicalSeek(e.target.checked)} />{l('录入追踪实体骰', 'Enter physical Seeking die')}</label>
      {physicalSeek && <label className="block">{l('追踪的新 d20 点数', 'New d20 for Seeking')}<input className={combatInput} value={seekRaw} onChange={(e) => setSeekRaw(e.target.value)} /></label>}
      <button className={combatPrimary} data-testid="spell-seek" disabled={!canSeek} onClick={(e) => { if (e.detail < 2 && canSeek) void resolution.run({ ability: 'spell-seek', ...base, attackId: attack!.id, dieIndex: seekDie, roll: physicalSeek ? numbers(seekRaw)[0] : undefined }); }}>{l('追踪重掷 · 2 术法点', 'Seek · 2 sorcery points')}</button>
    </div>}
    {session.seeking?.index === index && <p data-testid="spell-seeking-result">{l('追踪已结算', 'Seeking resolved')}: [{session.seeking.originalDice.join(', ')}] → [{attack?.dice.join(', ')}] · {l('已消耗 2 术法点', '2 sorcery points spent')}</p>}
    {instance.outcome === 'critical' && <p>{l('暴击：伤害骰加倍，加值只算一次。', 'Critical hit: double damage dice; add modifiers once.')}</p>}
    {!damage && (session.profile.kind === 'save' || ['hit', 'critical'].includes(instance.outcome)) && <>
      {session.profile.trigger && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" data-testid="spell-damage-trigger" checked={triggerConfirmed} onChange={e => setTriggerConfirmed(e.target.checked)} />{zh ? session.profile.trigger.name : session.profile.trigger.nameEn}</label>}
      <p>{damageCount}d{part.sides}{slayerDamageBonus ? ` ${slayerDamageBonus>=0?'+':'−'} ${Math.abs(slayerDamageBonus)}` : ''}{!session.profile.damageChoices.length ? ` · ${damageLabels[part.type][zh ? 0 : 1]}` : ''}</p>
      {session.profile.damageChoices.length > 0 && <label className="block">{l('本次法术伤害类型', 'Damage type for this spell')}<select aria-label={l('本次法术伤害类型', 'Damage type for this spell')} className={combatInput} value={chosenType} disabled={!!twinType} onChange={(e) => setType(e.target.value)}><option value="">{l('选择伤害类型', 'Choose damage type')}</option>{session.profile.damageChoices.map((choice) => <option key={choice} value={choice}>{damageLabels[choice][zh ? 0 : 1]}</option>)}</select></label>}
      {session.profile.parts.slice(1).map(part => <p key={part.id}>{part.count * (instance.outcome === 'critical' ? 2 : 1)}d{part.sides} · {damageLabels[part.type][zh ? 0 : 1]}</p>)}
      {physical && session.profile.parts.slice(1).filter(part => !session.cast.surgeDamageId && !maxType(chosenType || part.type)).map(part => <label className="block" key={part.id}>{l('伤害原始骰点', 'Raw damage dice')} · {damageLabels[part.type][zh ? 0 : 1]}<input className={combatInput} value={extraRaw[part.id] ?? ''} onChange={e => setExtraRaw({ ...extraRaw, [part.id]: e.target.value })} /></label>)}
      {physical && !session.cast.surgeDamageId && !maxType(chosenType || part.type) && <label className="block">{l('伤害原始骰点', 'Raw damage dice')}<input className={combatInput} value={damageRaw} onChange={(e) => setDamageRaw(e.target.value)} placeholder={`${damageCount}d${part.sides}`} /></label>}
      {useHex && <p data-testid="spell-mark-damage">{l('本击自动附加脆弱诅咒', 'This hit automatically adds Hex')} · {instance.target} · {hexCount}d6</p>}
      {physical && useHex && <label className="block">{l('诅咒原始骰点', 'Raw Hex dice')}<input className={combatInput} value={hexRaw} onChange={(e) => setHexRaw(e.target.value)} /></label>}
      {useGlimmer && <p>{l('发光附伤', 'Glimmer bonus damage')} · {instance.outcome === 'critical' ? 2 : 1}d6 · {l('闪电', 'Lightning')}</p>}
      {physical && useGlimmer && !wrath && <label className="block">{l('发光附伤原始骰点', 'Raw glimmer damage dice')}<input data-testid="spell-glimmer-raw" className={combatInput} value={glimmerRaw} onChange={e => setGlimmerRaw(e.target.value)}/></label>}
      {session.profile.kind === 'attack' && <FavoredFoeChoiceControl character={character} value={favoredFoe} onChange={setFavoredFoe} zh={zh} disabled={busy} creature={instance.markAttack?.creature} />}
      {foePlan?.part && <p>{l('宿怨', 'Favored Foe')} · {foeCount}d{foePlan.part.die}</p>}
      {foePlan?.part && physical && !maxType(chosenType || part.type) && <label className="block">{l('宿怨原始骰点', 'Raw Favored Foe dice')}<input className={combatInput} value={foeRaw} onChange={e => setFoeRaw(e.target.value)} /></label>}
      <DomainDamageOptions character={character} zh={zh} disabled={busy} parts={[...session.profile.parts.map(p => ({damageType: chosenType || p.type, count: p.count})), ...preset.parts, ...(useGlimmer ? [{damageType: 'lightning', count: 1}] : [])]} value={{maximize: wrath}} onChange={v => setWrath(!!v?.maximize)} attack={false} rawDice/>
      <SpellPresetParts draft={preset} zh={zh} />
      <ElementalAffinityChoice session={session} parts={affinityParts} value={elementalAffinity} onChange={setAffinity} zh={zh}/>
      <button className={combatPrimary} data-testid="spell-roll-damage" disabled={!canDamage || (physical && useGlimmer && !wrath && !validDice(numbers(glimmerRaw), instance.outcome === 'critical' ? 2 : 1, 6))} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'spell-roll-damage', elementalAffinity, destructiveWrath: wrath, foeSlayer, ...base, favoredFoe, ...preset.choice, triggerConfirmed, damageType: session.profile.damageChoices.find((choice) => choice === chosenType), hex: useHex,
        rolls: physical ? [...session.profile.parts.map((part, index) => session.cast.surgeDamageId || maxType(chosenType || part.type) ? [] : numbers(index === 0 ? damageRaw : extraRaw[part.id] ?? '')), ...(useHex ? [numbers(hexRaw)] : []), ...(useGlimmer ? [wrath ? [] : numbers(glimmerRaw)] : []), ...(foePlan?.part ? [maxType(chosenType || part.type) ? [] : numbers(foeRaw)] : [])] : undefined }); }}>{l('掷本次伤害', 'Roll damage')}</button>
    </>}
    {damage && <div className="space-y-2" data-testid="spell-damage-result">
      <SpellBombardmentControls {...props} session={session} index={index}/>
      {damage.multiplier === 2 && <p>{l('已计入攻城：原始骰与固定加值的合计翻倍。', 'Siege Monster included: twice the sum of raw dice and flat modifiers.')}</p>}
      {session.cast.surgeCasting&&<p data-testid="surge-spell-source">{l('狂野浪涌：3环火球术，以自身为中心，20尺半径；免法术位，禁止超魔。伤害须落实到自身及其他目标卡。','Wild Magic Surge: level-3 Fireball centered on yourself, 20-foot radius; no slot or Metamagic. Apply damage to yourself and other target sheets.')}</p>}
    <p className="font-semibold">{l('减免前伤害', 'Damage before reductions')}: <strong className="text-xl" data-testid="spell-damage-total">{damage.total}</strong></p>
      {damage.parts.map((part, p) => <div className="space-y-1" key={part.id}><p>{part.id === 'class:favored-foe' ? l('宿怨 · ', 'Favored Foe · ') : part.name ? `${zh ? part.name : part.nameEn || part.name} · ` : (part.id === 'hex' || part.id === 'mark:hex') ? l('脆弱诅咒 · ', 'Hex · ') : ''}{damageLabels[part.type][zh ? 0 : 1]} · {part.total}</p><div className="flex flex-wrap gap-2">{part.dice.map((die, d) => {
        const key = `${p}:${d}`, chosen = selected.includes(key);
        return showEmpower && /^spell-base(?::\d+)?$/.test(part.id) && !part.maximized && !die.rerolled ? <button type="button" className={`${combatButton} ${chosen ? 'border-[#355a50] bg-[#dcebe4]' : ''}`} aria-pressed={chosen} aria-label={l(`强效选择第 ${d + 1} 颗 d${part.sides}：${die.value}`, `Empower die ${d + 1}, d${part.sides}: ${die.value}`)} key={key} onClick={() => setSelected((values) => chosen ? values.filter((value) => value !== key) : [...values, key])}>{die.value}</button>
          : <span key={key} className="rounded border border-[#b9ccc5] px-2 py-1 tabular-nums">{die.rerolled ? `${die.original} → ${die.value}` : die.value}</span>;
      })}{part.bonus !== 0 && <span>{part.bonus>=0?'+':''}{part.bonus}</span>}</div></div>)}
      {showEmpower && <div className="space-y-2"><p>{l(`强效：选择要重掷的骰子，当前 ${selected.length}/${remaining}。同组须一次选完；其他射线共享余额。`, `Empowered: choose dice to reroll, ${selected.length}/${remaining}. Select this roll’s dice together; other rays share the remaining allowance.`)}</p>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={physical} onChange={(e) => setPhysical(e.target.checked)} />{l('录入重掷实体骰', 'Enter physical rerolls')}</label>
        {physical && <label className="block">{l('重掷原始骰点', 'Raw replacement dice')}<input className={combatInput} value={rerollRaw} onChange={(e) => setRerollRaw(e.target.value)} /></label>}
        <button className={combatPrimary} data-testid="spell-empower" disabled={!canEmpower} onClick={(e) => { if (e.detail < 2 && canEmpower) void resolution.run({ ability: 'spell-empower', ...base, damageId: damage.id, expectedDamageRevision: damage.revision, dice: selectedDice, rolls: physical ? replacement : undefined }); }}>{session.empowered ? l('使用本次剩余强效骰', 'Use remaining Empowered dice') : l('强效重掷 · 1 术法点', 'Empower · 1 sorcery point')}</button>
      </div>}
      <SpellGraveControls {...props} session={session} index={index}/>
      {session.cast.surgeDamageId&&<p data-testid="spell-surge-maximum">{l('狂野浪涌：本次法术伤害取最大值，其他来源的附加伤害分别处理。','Wild Surge: this spell deals maximum damage; additional damage from other sources is resolved separately.')}</p>}
      {damage.destructiveWrath && <p data-testid="spell-wrath-receipt">{l('毁灭狂怒：已最大化雷鸣／闪电骰，消耗1次引导神力。', 'Destructive Wrath: thunder / lightning dice maximized; 1 Channel Divinity spent.')}</p>}
      {damage.locked && <p>{l('已用于目标伤害，不能继续重掷。', 'Used for target damage; rerolls are closed.')}</p>}
      {!damage.applied && <button className={combatButton} data-testid="spell-roll-applied" onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'spell-roll-applied', ...base, damageId: damage.id, expectedDamageRevision: damage.revision }); }}>{l('伤害已在目标卡处理', 'Damage applied on target sheet')}</button>}
      {damage.applied && <p>{l('已处理目标伤害。', 'Target damage applied.')}</p>}
    </div>}
    <SpellPresetHealing {...props} session={session} index={index} />
    <SpellObjectDamage {...props} session={session} index={index} />
    {resolution.error && <p role="alert">{l('操作未保存，请检查当前条件并重试。', 'Not saved. Check the current conditions and retry.')}</p>}
  </fieldset>;
}
function Session({ session, ...props }: Props & { session: SpellRollSession }) {
  const { zh, busy, character } = props, l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, props.onAction);
  return <div data-testid="spell-roll-session" data-roll-cast-id={session.cast.id} className="min-w-0 space-y-3 rounded-md border border-[#b9ccc5] bg-[#edf3ef] p-3 text-sm">
    <p className="font-semibold">{zh ? session.cast.name : session.cast.nameEn} · {session.profile.kind === 'manual' ? l('本次施法伤害', 'Damage for this cast') : l('本次施法掷骰', 'Rolls for this cast')}</p>
    {session.cast.preset && <p data-testid="spell-cast-preset">{l('来源预设', 'Source preset')} · {session.cast.preset.name}</p>}
    <p>{l(`第 ${session.cast.turn} 回合`, `Turn ${session.cast.turn}`)} · {session.cast.castLevel ? l(`${session.cast.castLevel} 环`, `Level ${session.cast.castLevel}`) : l('戏法', 'Cantrip')} · {new Date(session.cast.at).toLocaleTimeString(zh ? 'zh-CN' : 'en-US')}</p>
    <p>{isSurgeMissile(session)?l('分配七枚飞弹并记录目标结果。','Allocate seven darts and record target results.'):session.profile.kind === 'manual' ? l('施法费用已结算，可分次记录实际触发的伤害。', 'Casting costs are paid; record each damage event as it occurs.') : l('施法费用已结算。先完成重掷，再按目标豁免和抗性处理伤害。', 'Casting costs are paid. Finish rerolls, then apply each target’s saves and resistance.')}</p>
    {session.profile.kind === 'save' && session.profile.savingThrow && <p data-testid="spell-save-summary">{({ str: ['力量', 'STR'], dex: ['敏捷', 'DEX'], con: ['体质', 'CON'], int: ['智力', 'INT'], wis: ['感知', 'WIS'], cha: ['魅力', 'CHA'] }[session.profile.savingThrow.ability])[zh ? 0 : 1]} {l('豁免', 'save')} · DC {session.profile.savingThrow.dc} · {session.profile.savingThrow.success === 'half' ? l('成功伤害减半', 'Half damage on success') : session.profile.savingThrow.success === 'none' ? l('成功不受伤害', 'No damage on success') : l('成功效果按法术规则', 'Resolve success using the spell rules')}</p>}
    {session.cast.spellId === 'arms-of-hadar' && <p>{l('豁免失败的目标在其下一回合前不能执行反应；成功不受此限制。', 'A target that fails cannot take reactions until its next turn; success avoids this restriction.')}</p>}
    {session.cast.damageConversion && <p data-testid="spell-transmutation-result">{l('本次转化', 'Transmuted for this cast')}: {damageLabels[session.cast.damageConversion.from][zh ? 0 : 1]} → {damageLabels[session.cast.damageConversion.to][zh ? 0 : 1]}</p>}
    {session.profile.recovered && <p>{l('此记录按原施法环级补建，未重复扣费。豁免 DC 与命中加值取当前属性；若施法后属性有变，请按桌上结果处理。', 'Restored at the original cast level with no new cost. DC and attack modifier use current attributes; account for any changes since casting.')}</p>}
    {session.seeking && <p>{l('本次施法的追踪已使用，其他射线不能再次使用。', 'Seeking has been used for this cast; other rays cannot use it again.')}</p>}
    {session.empowered && <p>{l(`本次强效已支付 1 术法点，已重掷 ${session.empowered.used}/${session.empowered.limit} 颗。`, `Empowered paid: 1 sorcery point, ${session.empowered.used}/${session.empowered.limit} dice rerolled.`)}</p>}
    {isSurgeMissile(session)?<SurgeMissiles {...props} session={session}/>:session.instances.map((_, index) => session.profile.kind === 'manual' ? <ManualSpellDamage {...props} session={session} index={index} key={index} /> : <SpellInstance {...props} session={session} index={index} key={index} />)}
    {!isSurgeMissile(session) && session.profile.kind === 'manual' && session.instances.length < 20 && session.instances.every(instance => instance.damage) && (session.cast.twinTargets ?? ['']).map((name, i) => <button key={i} data-testid="spell-manual-next" className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'spell-manual-next', castId: session.cast.id, expectedCount: session.instances.length, twinTarget: session.cast.twinTargets ? i : undefined })}>{l('记录下一次伤害', 'Record another damage event')}{name && ` · ${name}`}</button>)}
    {session.profile.kind === 'save' && session.profile.savingThrow && !readCombatState(character.combat_state_json).classState.spellSaves.some(saved => saved.cast.id === session.cast.id) && <SpellRollTargets {...props} session={session} />}
    <details><summary className="min-h-11 cursor-pointer py-3">{l('本次法术规则', 'Rules for this cast')}</summary><p className="whitespace-pre-wrap">{zh ? session.profile.rules : session.profile.rulesEn}</p></details>
    <button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'close-spell-rolls', castId: session.cast.id, resolvedOrCancelled: true })}>{l('关闭本次掷骰记录', 'Close spell roll record')}</button>
  </div>;
}
export function SpellRollResults({ spellId, orphanOnly, ...props }: Props & { spellId?: string; orphanOnly?: boolean }) {
  const sessions = readCombatState(props.character.combat_state_json).classState.spellRolls.filter((entry) => orphanOnly
    ? !props.character.spells.some((spell) => spell.spell_id === entry.cast.spellId) : entry.cast.spellId === spellId);
  const resolution = useCombatResolution(props.character, props.busy, props.onAction);
  const spell = props.character.spells.find(entry => entry.spell_id === spellId);
  const recoverable = spell && hasSpellDamage(spell) ? readCombatState(props.character.combat_state_json).classState.spellCasts.find(cast => cast.spellId === spellId && !cast.rollsOpened && !sessions.some(session => session.cast.id === cast.id)) : null;
  return <div className="space-y-3"><SpellHealingControls {...props} spellId={spellId} orphanOnly={orphanOnly}/><SpellTwinResults {...props} spellId={spellId} orphanOnly={orphanOnly} />{recoverable && <div className="space-y-2 text-sm"><p>{props.zh ? '最近一次施法已扣费，可补记伤害。' : 'The last cast is paid; its damage can be recorded.'}</p><button data-testid="resume-spell-rolls" className={combatButton} disabled={props.busy} onClick={() => void resolution.run({ ability: 'resume-spell-rolls', castId: recoverable.id })}>{props.zh ? '补记本次伤害（不重复扣费）' : 'Record damage for this cast (no new cost)'}</button>{resolution.error && <p role="alert">{props.zh ? '无法补建，请刷新后重试。' : 'Could not restore the record; refresh and retry.'}</p>}</div>}{sessions.map((session) => <Session {...props} session={session} key={session.cast.id} />)}</div>;
}
