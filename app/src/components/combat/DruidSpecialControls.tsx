import { RollResult } from './RollResult';
import { DomainDamageOptions } from './DomainDamageOptions';
import { clericDamageChoiceSchema } from '../../../shared/cleric-domain-state';
import { naturalDomainReady, naturalSourceId } from '../../../shared/natural-class-combat';
import { NaturalClassControls, type NaturalBardDraft } from './NaturalClassControls';
import { naturalClassDamage, naturalClassOptionsSchema, naturalDiceCount, naturalReckless } from '../../../shared/natural-class-combat';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { activeConditions, attackConditionMode, cannotAct } from '../../../shared/conditions';
import { naturalTargetMode } from '../../../shared/druid-hit-effects';
import { formTargetSize, swallowProfiles } from '../../../shared/druid-special-state';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
const sizeLabels = { Tiny: '微型', Small: '小型', Medium: '中型', Large: '大型', Huge: '巨型', Gargantuan: '超巨型' };
const diceFrom = (text: string) => text.trim() ? text.trim().split(/[\s,，]+/).map(Number) : undefined;
export function DruidSwallowAction({ character, zh, busy, onAction }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), shape = combat.classState.druid.shape!;
  const resolution = useCombatResolution(character, busy, onAction), bite = shape.form.actions.find(a => a.nameEn === 'Bite')!;
  const [chosen, setChosen] = useState(''), [size, setSize] = useState<typeof formTargetSize.options[number]>('Small'), [physical, setPhysical] = useState('');
  const [mode, setMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal'), [source, setSource] = useState<'normal' | 'surge'>('normal');
  const [notCharmer, setNotCharmer] = useState(false), [fearVisible, setFearVisible] = useState(false);
  const [blindImmune, setBlindImmune] = useState(false), [restrainedImmune, setRestrainedImmune] = useState<boolean | null>(null);
  const held = combat.classState.druid.targets.filter(e => e.shapeId === shape.id && e.kind === 'grapple' && e.status === 'active');
  const pending = combat.classState.druid.singleAttacks.find(a => a.shapeId === shape.id && a.turn === combat.classState.turn && a.swallow && !a.damageId);
  const target = pending?.target ?? (held.some(e => e.target === chosen) ? chosen : held[0]?.target ?? '');
  const immuneToRestraint = restrainedImmune ?? !held.find(e => e.target === target)?.restrained;
  const [cleric, setCleric] = useState(() => clericDamageChoiceSchema.parse({}));
  const [classOptions,setClassOptions]=useState(()=>naturalClassOptionsSchema.parse({})),[bard,setBard]=useState<NaturalBardDraft>({slashingTargets:[],move:false});
  const result = combat.history.find(r => r.id === resolution.lastId);
  const dice = diceFrom(physical), conditions = activeConditions(character, combat);
  const effectiveMode = attackConditionMode(character, combat, mode, naturalReckless(character,combat,shape.form,bite), { attackTarget: {target, creature: true}, attribute: 'str', fearSourceVisible: fearVisible, ...naturalTargetMode(combat, target, false, true) }).mode;
  const blocked = busy || !combat.classState.ownTurn || cannotAct(character, combat) || (conditions.has('charmed') && !notCharmer);
  const occupied = combat.classState.druid.specials.some(e => e.kind === 'swallow' && e.shapeId === shape.id && e.status === 'active');
  const sourceUsed = source === 'normal' ? combat.classState.attacks.normalUsed : !combat.classState.attacks.surgeAvailable;
  const sizeInvalid = formTargetSize.options.indexOf(size) > formTargetSize.options.indexOf(swallowProfiles[shape.form.id].size);
  const plan=(critical:boolean)=>{try{return naturalClassDamage(character,combat,shape.form,bite,{creature:true,charge:false,critical,classOptions,target,attackId:pending?.attackId});}catch{return null;}};
  const validDice = (count: number, sides = 20) => !dice || (dice.length === count && dice.every(n => Number.isInteger(n) && n >= 1 && n <= sides));
  return <div className="space-y-2 py-3" data-testid="druid-swallow">
    <strong>{l('吞咽 · 动作', 'Swallow · action')}</strong>
    <p>{l(`对已抓抱的${sizeLabels[swallowProfiles[shape.form.id].size]}或更小目标作一次啮咬；命中后结束抓抱，吞入一个目标。`, `Make one Bite against a grappled ${swallowProfiles[shape.form.id].size} or smaller target. A hit ends that grapple and swallows one target.`)}</p>
    <select className={combatInput} aria-label={l('吞咽目标', 'Swallow target')} value={target} disabled={!!pending} onChange={e => { setChosen(e.target.value); setBlindImmune(false); setRestrainedImmune(null); }}><option value="">{l('先用啮咬抓抱目标', 'Grapple a target with Bite first')}</option>{held.map(e => <option key={e.id} value={e.target}>{e.target}</option>)}</select>
    <select className={combatInput} aria-label={l('吞咽目标体型', 'Swallow target size')} value={pending?.swallow?.size ?? size} disabled={!!pending} onChange={e => setSize(e.target.value as typeof size)}>{formTargetSize.options.map(s => <option key={s} value={s}>{zh ? sizeLabels[s] : s}</option>)}</select>
    <div className="flex flex-wrap gap-3"><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={pending?.swallow?.blindImmune ?? blindImmune} disabled={!!pending} onChange={e => setBlindImmune(e.target.checked)} />{l('吞咽目标免疫目盲', 'Swallow target is immune to blinded')}</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={pending?.swallow?.restrainedImmune ?? immuneToRestraint} disabled={!!pending} onChange={e => setRestrainedImmune(e.target.checked)} />{l('吞咽目标免疫束缚', 'Swallow target is immune to restrained')}</label></div>
    {!pending && <select className={combatInput} aria-label={l('吞咽动作来源', 'Swallow action source')} value={source} onChange={e => setSource(e.target.value as typeof source)}><option value="normal">{l('本回合动作', 'Normal action')}</option>{combat.classState.attacks.surgeAvailable && <option value="surge">{l('动作如潮', 'Action Surge')}</option>}</select>}
    <div className="flex flex-wrap gap-2"><select className={`${combatInput} min-w-0 flex-1`} aria-label={l('吞咽攻击模式', 'Swallow attack mode')} value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="normal">{l('普通', 'Normal')}</option><option value="advantage">{l('优势', 'Advantage')}</option><option value="disadvantage">{l('劣势', 'Disadvantage')}</option></select><input className={`${combatInput} min-w-0 flex-1`} aria-label={l('吞咽实体骰', 'Physical Swallow dice')} value={physical} onChange={e => setPhysical(e.target.value)} placeholder={l('逐颗原始骰；留空自动', 'Raw dice; blank to roll')} /></div>
    {conditions.has('charmed') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={notCharmer} onChange={e => setNotCharmer(e.target.checked)} />{l('此目标未魅惑我', 'This target is not charming me')}</label>}
    {conditions.has('frightened') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fearVisible} onChange={e => setFearVisible(e.target.checked)} />{l('恐惧来源在视线内', 'The source of fear is visible')}</label>}
    <NaturalClassControls character={character} form={shape.form} action={bite} zh={zh} disabled={busy} creature attackAction={false} options={classOptions} onChange={setClassOptions} bard={bard} onBard={setBard}/>
    <DomainDamageOptions character={character} zh={zh} disabled={busy} parts={plan(pending?.natural===20)?.parts ?? []} rawDice target={target} actionId={naturalSourceId(shape.id,bite.id)} value={cleric} onChange={v=>setCleric(clericDamageChoiceSchema.parse(v))}/>
    {plan(pending?.natural===20)&&<p>{l('本次伤害骰数：','Damage dice: ')}{naturalDiceCount(plan(pending?.natural===20)!.parts,pending?.natural===20,cleric.maximize)}</p>}
    <div className="flex flex-wrap gap-2">{!pending ? <button className={combatPrimary} disabled={blocked || !target || occupied || sizeInvalid || sourceUsed || !validDice(effectiveMode === 'normal' ? 1 : 2)} onClick={() => void resolution.run({ ability: 'wild-shape-roll', shapeId: shape.id, actionId: bite.id, kind: 'attack', target, swallow: true, swallowSize: size, swallowBlindImmune: blindImmune, swallowRestrainedImmune: immuneToRestraint, source, mode, rolls: dice, targetNotCharmer: notCharmer, fearSourceVisible: fearVisible })}>{l('吞咽命中', 'Swallow attack')} +{bite.attackBonus}</button> : <>
      {(pending.natural === 20 ? [true] : [false, true]).map(critical => <button key={String(critical)} className={critical ? combatButton : combatPrimary} disabled={blocked || !naturalDomainReady(character,combat,cleric,naturalSourceId(shape.id,bite.id),{target,creature:true,attackId:pending.attackId}) || pending.natural === 1 || !plan(critical) || !validDice(naturalDiceCount(plan(critical)!.parts,critical,cleric.maximize))} onClick={() => void resolution.run({ ability: 'wild-shape-roll', shapeId: shape.id, actionId: bite.id, singleId: pending.id, target, kind: 'damage', cleric, classOptions, bard:{...bard,slashingTargets:bard.slashingTargets.map(s=>s.trim()).filter(Boolean)}, hit: true, critical, rolls: dice, targetNotCharmer: notCharmer }).then(saved => { if (saved) setClassOptions(previous => ({...previous, favoredFoe: undefined})); })}>{critical ? l('吞咽暴击伤害', 'Swallow critical damage') : l('吞咽命中伤害', 'Swallow hit damage')}</button>)}
      <button className={combatButton} disabled={blocked} onClick={() => void resolution.run({ ability: 'wild-shape-single-miss', shapeId: shape.id, id: pending.id })}>{l('吞咽未命中／放弃', 'Swallow missed / forgone')}</button>
    </>}</div>
    {pending && <p>{target} · d20 = {pending.natural} · {l('动作已支付；等待伤害或未命中确认', 'Action paid; resolve damage or confirm a miss')}</p>}
    {occupied && <p>{l('已有一个吞入目标；仍可啮咬抓抱另一个目标。', 'One target is already swallowed; Bite can still grapple another target.')}</p>}
    {result && <><RollResult record={result} zh={zh}/><p>{zh ? combat.classState.events.find(e=>e.id===result.id)?.summary : combat.classState.events.find(e=>e.id===result.id)?.summaryEn}</p></>}
    {resolution.error && <p role="alert">{l('未保存；检查抓抱、体型、行动来源与骰数。', 'Not saved; check the grapple, size, action source and dice.')}</p>}
  </div>;
}

export function DruidAreaAction({ character, zh, busy, onAction, kind }: Props & { kind: 'whirlwind' | 'whelm' }) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), shape = combat.classState.druid.shape!;
  const action = shape.form.actions.find(a => a.nameEn === (kind === 'whelm' ? 'Whelm' : 'Whirlwind'))!, spent = shape.spentActions[action.id];
  const resolution = useCombatResolution(character, busy, onAction);
  const [targets, setTargets] = useState([{ target: '', size: 'Medium' as typeof formTargetSize.options[number] }]);
  const [inSpace, setInSpace] = useState(false), [physical, setPhysical] = useState(''), [recharge, setRecharge] = useState(''), [source, setSource] = useState<'normal' | 'surge'>('normal');
  const dice = diceFrom(physical), count = kind === 'whelm' ? 2 : 3;
  const invalid = !inSpace || targets.some(t => !t.target.trim()) || new Set(targets.map(t => t.target.trim().toLowerCase())).size !== targets.length || (!!dice && (dice.length !== count || dice.some(n => !Number.isInteger(n) || n < 1 || n > 8)));
  const blocked = busy || !combat.classState.ownTurn || cannotAct(character, combat);
  return <div className="space-y-2 py-3" data-testid={`druid-${kind}`}>
    <strong>{kind === 'whelm' ? l('淹没 · 动作 · 2d8+4', 'Whelm · action · 2d8+4') : l('旋风 · 动作 · 3d8+2', 'Whirlwind · action · 3d8+2')}</strong>
    <p>{l(`空间内所有生物分别作力量豁免 DC ${kind === 'whelm' ? 15 : 13}；共同掷一次基础伤害，再记录各目标的结果。`, `Each creature in your space makes a STR save DC ${kind === 'whelm' ? 15 : 13}. Roll base damage once, then resolve each target.`)}</p>
    {targets.map((t, index) => <div className="flex flex-wrap gap-2" key={index} data-testid="form-area-target"><input className={`${combatInput} min-w-0 flex-1`} aria-label={l(`范围目标 ${index + 1}`, `Area target ${index + 1}`)} value={t.target} placeholder={l('不同生物使用不同编号', 'Use distinct target labels')} onChange={e => setTargets(targets.map((v, i) => i === index ? { ...v, target: e.target.value } : v))} /><select className={`${combatInput} w-28`} aria-label={l(`目标体型 ${index + 1}`, `Target size ${index + 1}`)} value={t.size} onChange={e => setTargets(targets.map((v, i) => i === index ? { ...v, size: e.target.value as typeof v.size } : v))}>{formTargetSize.options.map(s => <option key={s} value={s}>{zh ? sizeLabels[s] : s}</option>)}</select>{targets.length > 1 && <button className={combatButton} aria-label={l(`移除目标 ${index + 1}`, `Remove target ${index + 1}`)} onClick={() => setTargets(targets.filter((_, i) => i !== index))}>{l('移除', 'Remove')}</button>}</div>)}
    <button className={combatButton} disabled={targets.length >= 20 || !!spent} onClick={() => setTargets([...targets, { target: '', size: 'Medium' }])}>{l('添加范围目标', 'Add area target')}</button>
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={inSpace} onChange={e => setInSpace(e.target.checked)} />{l('已列出当前处于形态空间内的所有生物', 'All creatures currently in this form’s space are listed')}</label>
    <div className="flex flex-wrap gap-2"><input className={`${combatInput} min-w-0 flex-1`} aria-label={l('范围伤害实体骰', 'Physical area damage dice')} placeholder={l(`${count} 颗 d8；留空自动`, `${count} d8; blank to roll`)} value={physical} onChange={e => setPhysical(e.target.value)} /><select className={`${combatInput} min-w-0 flex-1`} aria-label={l('范围动作来源', 'Area action source')} value={source} onChange={e => setSource(e.target.value as typeof source)}><option value="normal">{l('本回合动作', 'Normal action')}</option>{combat.classState.attacks.surgeAvailable && <option value="surge">{l('动作如潮', 'Action Surge')}</option>}</select></div>
    <button className={combatPrimary} disabled={blocked || invalid || !!spent || (source === 'normal' ? combat.classState.attacks.normalUsed : !combat.classState.attacks.surgeAvailable)} onClick={() => void resolution.run({ ability: 'wild-shape-area', shapeId: shape.id, kind, source, targets: targets.map(t => ({ ...t, inSpace: true })), damageRolls: dice })}>{kind === 'whelm' ? l('施展淹没', 'Use Whelm') : l('施展旋风', 'Use Whirlwind')}</button>
    <p>{l('充能 4–6', 'Recharge 4–6')} · {spent ? l('已用；后续自身回合开始时检查', 'Spent; check at the start of a later turn') : l('可用', 'Ready')}</p>
    {spent && <div className="flex flex-wrap gap-2"><input className={`${combatInput} w-36`} aria-label={l('范围行动充能骰', 'Area action recharge die')} value={recharge} onChange={e => setRecharge(e.target.value)} placeholder={l('1d6；留空自动', '1d6; blank to roll')} /><button className={combatButton} disabled={busy || !combat.classState.ownTurn || spent.rechargeTurn === combat.classState.turn || (!!recharge && (!Number.isInteger(Number(recharge)) || Number(recharge) < 1 || Number(recharge) > 6))} onClick={() => void resolution.run({ ability: 'wild-shape-recharge', shapeId: shape.id, actionId: action.id, roll: recharge ? Number(recharge) : undefined })}>{l('检查范围行动充能', 'Check area action recharge')}</button></div>}
    {resolution.error && <p role="alert">{l('未保存；检查目标、动作、充能及骰数。', 'Not saved; check targets, action, recharge and dice.')}</p>}
  </div>;
}

export function DruidFireForm({ character, zh, busy, onAction }: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), shape = combat.classState.druid.shape!;
  const resolution = useCombatResolution(character, busy, onAction), [target, setTarget] = useState(''), [physical, setPhysical] = useState(''), [confirmed, setConfirmed] = useState(false);
  const [cause, setCause] = useState<'touched' | 'melee-within5' | 'entered-space'>('entered-space'), [resistant, setResistant] = useState(false), [vulnerable, setVulnerable] = useState(false), [immune, setImmune] = useState(false);
  const dice = diceFrom(physical);
  const entryUsed = cause === 'entered-space' && combat.classState.druid.fireEntries.some(e => e.turn === combat.classState.turn && e.target.trim().toLowerCase() === target.trim().toLowerCase());
  return <div className="space-y-2 border-t border-[#c9c2b8] pt-3" data-testid="druid-fire-form"><strong>{l('火焰形态 · 触发伤害 1d10', 'Fire Form · triggered 1d10 damage')}</strong>
    <p>{l('触碰或 5 尺内近战命中会受伤；每回合首次进入某生物空间还会点燃它。触发本身不消耗动作或反应。', 'Touching or a melee hit within 5 ft. causes damage. First entry into each creature’s space on a turn also ignites it. This trigger uses no action or reaction.')}</p>
    <input className={combatInput} aria-label={l('火焰形态目标', 'Fire Form target')} value={target} onChange={e => { setTarget(e.target.value); setConfirmed(false); }} placeholder={l('生物的唯一名称或编号', 'Unique creature name or number')} />
    <select className={combatInput} aria-label={l('火焰触发原因', 'Fire trigger cause')} value={cause} onChange={e => { setCause(e.target.value as typeof cause); setConfirmed(false); }}><option value="entered-space">{l('本回合首次进入此生物空间', 'First entry into this creature’s space this turn')}</option><option value="touched">{l('该生物触碰了形态', 'The creature touched the elemental')}</option><option value="melee-within5">{l('该生物在 5 尺内近战命中形态', 'The creature hit the elemental in melee within 5 ft.')}</option></select>
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{l('上述触发实际发生', 'This trigger actually occurred')}</label>
    <input className={combatInput} aria-label={l('火焰触发实体骰', 'Physical Fire Form die')} value={physical} onChange={e => setPhysical(e.target.value)} placeholder={l('1d10；留空自动', '1d10; blank to roll')} />
    <div className="flex flex-wrap gap-3">{[[l('火焰抗性', 'Fire resistance'), resistant, setResistant], [l('火焰易伤', 'Fire vulnerability'), vulnerable, setVulnerable], [l('火焰免疫', 'Fire immunity'), immune, setImmune]].map(([label, checked, set]) => <label key={String(label)} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={checked as boolean} onChange={e => (set as (value: boolean) => void)(e.target.checked)} />{String(label)}</label>)}</div>
    <button className={combatPrimary} disabled={busy || entryUsed || !target.trim() || !confirmed || (!!dice && (dice.length !== 1 || !Number.isInteger(dice[0]) || dice[0] < 1 || dice[0] > 10))} onClick={() => { void resolution.run({ ability: 'wild-shape-fire-contact', shapeId: shape.id, target, cause, confirmed: true, damageRolls: dice, resistant, vulnerable, immune }); setConfirmed(false); }}>{l('记录火焰触发', 'Record Fire Form trigger')}</button>
    {entryUsed && <p>{l('本回合已对该目标触发进入空间伤害。', 'Entry damage has already triggered for this target on this turn.')}</p>}
    {resolution.error && <p role="alert">{l('未保存；检查本回合是否已对同一目标触发，或先确认上一条目标结果。', 'Not saved; check for an entry already recorded this turn, or confirm the previous target result.')}</p>}
  </div>;
}
