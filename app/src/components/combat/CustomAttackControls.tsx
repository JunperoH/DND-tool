import { FavoredWeaponControls } from './FavoredWeaponControls';
import { DomainDamageOptions, GuidedStrikeControl } from './DomainDamageOptions';
import { clericDamageChoiceSchema } from '../../../shared/cleric-domain-state';
import { domainDamageReady, thunderOrLightning } from '../../../shared/cleric-domain-effects';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { CustomAttackRecord } from '../../../shared/custom-attack-state';
import { customAttacks, pendingCustomAttack, customAttackIssue, customDamageParts } from '../../../shared/custom-attacks';
import { readCombatState } from '../../../shared/combat';
import { activeConditions, attackConditionMode } from '../../../shared/conditions';
import { combatAbilityModifier, combatProficiency } from '../../../shared/combat-character';
import { damageLabels } from '../../../shared/combat-rolls';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>; presetId: string};
const numbers = (value: string) => value.trim() ? value.trim().split(/[\s,，]+/).map(Number) : [];
const valid = (values: number[], count: number, sides: number) => values.length === count && values.every(n => Number.isInteger(n) && n >= 1 && n <= sides);
export function CustomAttackControls(props: Props) {
  const combat = readCombatState(props.character.combat_state_json), pending = pendingCustomAttack(combat, props.presetId);
  return <CustomAttackForm key={`${props.presetId}:${pending?.attackId ?? 'ready'}`} {...props}/>;
}
function CustomAttackForm({character, zh, busy, onAction, presetId}: Props) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, onAction);
  const preset = combat.presets.find(p => p.id === presetId && p.sourceType === 'custom' && p.attack), pending = pendingCustomAttack(combat, presetId);
  const records = customAttacks(combat).filter(r => r.presetId === presetId);
  const [target, setTarget] = useState(''), [creature, setCreature] = useState(true), [raw, setRaw] = useState('');
  const [mode, setMode] = useState<'normal' | 'advantage' | 'disadvantage'>('normal'), [source, setSource] = useState<'normal' | 'surge'>('normal');
  const [fear, setFear] = useState(false), [ignoreInvisible, setIgnoreInvisible] = useState(false), [notCharmer, setNotCharmer] = useState(false), [free, setFree] = useState(false), [hostile, setHostile] = useState(true);
  const conditions = activeConditions(character, combat), effective = attackConditionMode(character, combat, mode, false, {attackTarget: {target: target.trim(), creature}, attribute: preset?.attackAbility, fearSourceVisible: fear, ignoreInvisibility: ignoreInvisible}).mode;
  const count = effective === 'normal' ? 1 : 2, dice = numbers(raw);
  const issue = preset ? customAttackIssue(character, combat, preset, source, free) : 'Preset unavailable';
  const bonus = preset ? preset.attackBonus + (preset.attackAbility === 'none' ? 0 : combatAbilityModifier(character, preset.attackAbility)) + (preset.attackProficiency ? combatProficiency(character) : 0) : 0;
  return <section data-testid="custom-attack-controls" className="min-w-0 space-y-3 text-sm">
    <p>{l('自定义攻击按预设分类记录一次动作、附赠动作或反应。需要法术位或职业资源时，请使用相应武器、法术或特性来源的预设。', 'Custom attacks record one action, bonus action or reaction using the preset category. Use a weapon, spell or feature preset when its rules require spell slots or class resources.')}</p>
    {!pending && preset && <>
      <label className="block">{l('攻击目标', 'Attack target')}<input data-testid="custom-attack-target" className={combatInput} value={target} maxLength={100} disabled={busy} onChange={e => setTarget(e.target.value)}/></label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={creature} disabled={busy} onChange={e => setCreature(e.target.checked)}/>{l('目标是生物', 'Target is a creature')}</label>
      {preset.category === 'action' && <label className="block">{l('动作来源', 'Action source')}<select data-testid="custom-attack-source" className={combatInput} value={source} onChange={e => setSource(e.target.value as typeof source)} disabled={busy}><option value="normal">{l('普通动作', 'Normal action')}</option><option value="surge" disabled={!combat.classState.attacks.surgeAvailable}>{l('已获得的动作如潮', 'Available Action Surge')}</option></select></label>}
      {preset.category === 'other' && <label className="flex min-h-11 items-center gap-2"><input data-testid="custom-free-confirm" type="checkbox" checked={free} onChange={e => setFree(e.target.checked)}/>{l('已与DM确认，本次攻击不需要动作', 'Confirmed with the DM: this attack requires no action')}</label>}
      <label className="block">{l('其他优势／劣势', 'Other advantage / disadvantage')}<select data-testid="custom-attack-mode" className={combatInput} value={mode} disabled={busy} onChange={e => setMode(e.target.value as typeof mode)}>{(['normal', 'advantage', 'disadvantage'] as const).map((v, i) => <option key={v} value={v}>{(zh ? ['普通', '优势', '劣势'] : ['Normal', 'Advantage', 'Disadvantage'])[i]}</option>)}</select></label>
      {conditions.has('frightened') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fear} onChange={e => setFear(e.target.checked)}/>{l('看得见恐惧来源', 'Fear source is visible')}</label>}
      {conditions.has('invisible') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={ignoreInvisible} onChange={e => setIgnoreInvisible(e.target.checked)}/>{l('目标可以看见本人', 'Target can see you')}</label>}
      {conditions.has('charmed') && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={notCharmer} onChange={e => setNotCharmer(e.target.checked)}/>{l('目标不是魅惑本人的生物', 'Target is not your charmer')}</label>}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={hostile} onChange={e => setHostile(e.target.checked)}/>{l('攻击敌对目标', 'Attacking a hostile target')}</label>
      <p data-testid="custom-attack-formula">{count}d20 {effective === 'advantage' ? l('取高', 'keep highest') : effective === 'disadvantage' ? l('取低', 'keep lowest') : ''} {bonus >= 0 ? '+' : '−'} {Math.abs(bonus)}</p>
      <label className="block">{l('原始命中骰点（空格分隔，留空自动）', 'Raw attack dice (space-separated; blank to roll)')}<input data-testid="custom-attack-raw" className={combatInput} value={raw} onChange={e => setRaw(e.target.value)} disabled={busy}/></label>
      <button data-testid="custom-attack-roll" className={combatPrimary} disabled={busy || !!issue || !target.trim() || (conditions.has('charmed') && !notCharmer) || (!!raw.trim() && !valid(dice, count, 20))}
        onClick={e => {if (e.detail < 2) void resolution.run({ability: 'custom-preset-attack', presetId, target, creature, source, noActionRequired: free, mode, hostile, fearSourceVisible: fear, ignoreInvisibility: ignoreInvisible, targetNotCharmer: notCharmer, rolls: raw.trim() ? dice : undefined});}}>{l('掷命中并记录动作消耗', 'Roll attack and record action cost')}</button>
      {issue && <p role="status">{l('暂不可攻击：请核对当前回合、动作／反应余量和角色状态。', 'Attack unavailable: check the current turn, available action or reaction, and character conditions.')}</p>}
    </>}
    {pending && <CustomAttackOutcome key={pending.attackId} character={character} zh={zh} busy={busy} onAction={onAction} record={pending}/>}
    {records.filter(r => r.damage && (!r.damage.applied || records.indexOf(r) < 3)).map(r => <div key={r.attackId} data-testid="custom-attack-receipt" className="space-y-2 rounded border border-border p-3">
      {r.d20Minimum&&<p data-testid="custom-trance-receipt">{l('秩序恍惚：保留原骰，低骰按10处理。','Trance of Order: raw dice retained; low dice count as 10.')}</p>}
    <p>{r.name} · {r.target} · {r.outcome === 'miss' ? l('未命中', 'Missed') : r.outcome === 'critical' ? l('暴击', 'Critical hit') : l('命中', 'Hit')} · {l('原始命中', 'Original attack')} {r.total}</p>
      <FavoredWeaponControls character={character} zh={zh} busy={busy} onAction={onAction} attackId={r.attackId}/>
      <p>{l('伤害', 'Damage')} {r.damage!.total}{r.damage!.healing > 0 && ` · ${l('治疗（单独处理）', 'Healing (resolve separately)')} ${r.damage!.healing}`}</p>
      {r.damage!.targetDamage && <p>{l('上述伤害合计已包含往墓之途和所选减免；请勿再次应用。', 'The damage total includes Path to the Grave and selected reductions; do not apply them again.')}</p>}
      {r.damage!.parts.map(p => <p key={p.id}>{zh ? p.name : p.nameEn || p.name} · [{p.dice.join(', ')}] {p.bonus >= 0 ? '+' : '−'} {Math.abs(p.bonus)} = {p.total}</p>)}
      {r.damage!.applied ? <p data-testid="custom-result-applied">{r.outcome === 'miss' ? l('无伤害，不返还动作', 'No damage; action is not refunded') : l('已在目标卡处理', 'Resolved on target sheet')}</p> : <button data-testid="custom-apply-result" className={combatButton} disabled={busy} onClick={() => void resolution.run({ability: 'custom-preset-applied', attackId: r.attackId, damageId: r.damage!.id, appliedOnTargetSheet: true})}>{l('已在目标卡合并伤害、处理减免和治疗', 'Grouped damage, reductions and healing resolved on target sheet')}</button>}
    </div>)}
    {resolution.error && <p role="alert">{l('未保存，请核对目标、骰点及当前动作状态。', 'Not saved; check the target, dice and current action state.')}</p>}
  </section>;
}
function CustomAttackOutcome({character, zh, busy, onAction, record: r}: Omit<Props, 'presetId'> & {record: CustomAttackRecord}) {
  const l = (cn: string, en: string) => zh ? cn : en, combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, onAction);
  const [outcome, setOutcome] = useState<'hit' | 'miss' | 'critical'>(r.outcome === 'critical' ? 'critical' : r.outcome === 'miss' ? 'miss' : 'hit');
  const [enabled, setEnabled] = useState(r.parts.filter(p => p.optional && p.enabled).map(p => p.id)), [physical, setPhysical] = useState(false), [raw, setRaw] = useState<Record<string, string>>({});
  const [domain, setDomain] = useState(() => clericDamageChoiceSchema.parse(undefined));
  const critical = outcome === 'critical', parts = outcome === 'miss' ? [] : customDamageParts(combat, r, enabled);
  const counts = parts.map(p => p.count * (critical && p.critical && p.damageType !== 'healing' ? 2 : 1));
  const rolls = parts.map(p => domain.maximize && thunderOrLightning(p) && p.count > 0 ? [] : numbers(raw[p.id] ?? ''));
  const invalidDice = physical && rolls.some((dice, i) => !(domain.maximize && thunderOrLightning(parts[i]) && parts[i].count > 0) && !valid(dice, counts[i], parts[i].die));
  return <div data-testid="custom-attack-pending" className="space-y-3 rounded border border-border p-3">
{r.d20Minimum&&<p data-testid="custom-trance-pending">{l('秩序恍惚：低骰按10判定，本次最低值随攻击记录保留。','Trance of Order: low dice count as 10; this minimum stays with the attack.')}</p>}
    <p>{r.name} · {r.target} · {l('原始命中', 'Original attack')} <strong>{r.total}</strong> · [{r.dice.join(', ')}]</p>
    <p>{l('沿用本次命中时的目标、骰组和加值。编辑预设、升级或刷新不会改写本击。', 'This attack retains its original target, dice groups and modifiers through preset edits, level changes and reloads.')}</p>
    <GuidedStrikeControl character={character} zh={zh} busy={busy} onAction={onAction} attackId={r.attackId}/>
    <label className="block">{l('命中结果', 'Attack outcome')}<select data-testid="custom-attack-outcome" className={combatInput} value={outcome} disabled={busy || ['miss', 'critical'].includes(r.outcome)} onChange={e => setOutcome(e.target.value as typeof outcome)}>{(['hit', 'miss', 'critical'] as const).map((v, i) => <option key={v} value={v}>{(zh ? ['命中', '未命中', '暴击'] : ['Hit', 'Miss', 'Critical hit'])[i]}</option>)}</select></label>
    {r.parts.filter(p => p.optional).map(p => <label key={p.id} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={enabled.includes(p.id)} disabled={busy || outcome === 'miss'} onChange={e => setEnabled(e.target.checked ? [...enabled, p.id] : enabled.filter(id => id !== p.id))}/>{zh ? p.name : p.nameEn || p.name}{p.condition && ` · ${zh ? p.condition : p.conditionEn || p.condition}`}</label>)}
    {outcome !== 'miss' && <DomainDamageOptions character={character} zh={zh} disabled={busy} parts={parts.filter(p => p.damageType !== 'healing')} value={domain} onChange={v => setDomain(clericDamageChoiceSchema.parse(v))} actionId={`preset:${r.presetId}`} target={r.target} rawDice/>}
    {outcome !== 'miss' && <label className="flex min-h-11 items-center gap-2"><input data-testid="custom-damage-physical" type="checkbox" checked={physical} onChange={e => setPhysical(e.target.checked)}/>{l('录入伤害实体骰', 'Enter physical damage dice')}</label>}
    {parts.map((p, i) => <div key={p.id}><p>{zh ? p.name : p.nameEn || p.name} · {counts[i]}d{p.die} {p.bonus >= 0 ? '+' : '−'} {Math.abs(p.bonus)} · {damageLabels[p.damageType][zh ? 0 : 1]}</p>{physical && !(domain.maximize && thunderOrLightning(p) && p.count > 0) && <label className="block">{l('原始骰点', 'Raw dice')}<input data-testid={`custom-damage-raw-${p.id}`} className={combatInput} value={raw[p.id] ?? ''} onChange={e => setRaw({...raw, [p.id]: e.target.value})}/></label>}</div>)}
    <button data-testid="custom-resolve-result" className={combatPrimary} disabled={busy || invalidDice || (outcome !== 'miss' && !domainDamageReady(character, combat, domain, true, `preset:${r.presetId}`))} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'custom-preset-result', attackId: r.attackId, outcome, enabled, cleric: outcome === 'miss' ? undefined : domain, rolls: outcome === 'miss' ? [] : physical ? rolls : undefined});}}>{l('记录本击结果', 'Resolve this attack')}</button>
    {resolution.error && <p role="alert">{l('未保存，请核对本次命中和原始骰数。', 'Not saved; check this attack and the raw dice count.')}</p>}
  </div>;
}
export function OrphanCustomAttacks(props: Omit<Props, 'presetId'>) {
  const combat = readCombatState(props.character.combat_state_json), ids = [...new Set(customAttacks(combat).filter(r => !r.damage || !r.damage.applied).map(r => r.presetId))]
    .filter(id => !combat.presets.some(p => p.id === id && p.sourceType === 'custom' && p.attack));
  return <>{ids.map(id => <div key={id} className="space-y-2 rounded border border-border p-3" data-testid="orphan-custom-attack"><p>{props.zh ? '已删除或修改预设的待结算攻击' : 'Pending attacks from deleted or changed presets'}</p><CustomAttackControls {...props} presetId={id}/></div>)}</>;
}
