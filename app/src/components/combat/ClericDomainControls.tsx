import { automaticSpellDamage } from '../../../shared/spell-damage-source';
import { buildRollActions } from '../../../shared/combat-rolls';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { DAMAGE_TYPES, readCombatState } from '../../../shared/combat';
import type { DomainAbility } from '../../../shared/cleric-domains';
import { channelLeft, currentAttack, thunderOrLightning } from '../../../shared/cleric-domain-effects';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { buildCombatActions, damageLabels, partFormula, resolvePreset, type CombatAction } from '../../lib/combat-presets';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';
import { RollResult } from './RollResult';
import { AttackConditionControls } from './AttackConditionControls';
import { attackContextSchema } from '../../../shared/effect-state';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
function Notice({ character, zh, resolution }: Pick<Props, 'character' | 'zh'> & { resolution: ReturnType<typeof useCombatResolution> }) {
  const combat = readCombatState(character.combat_state_json), event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  return <>{event && <p className="text-sm" role="status">{zh ? event.summary : event.summaryEn}</p>}{resolution.error && <p className="text-sm text-primary" role="alert">{zh ? '请检查能力条件、目标、骰组及剩余次数；失败不会扣费。' : 'Check the feature conditions, target, dice and remaining uses; failures spend nothing.'}</p>}</>;
}
export function ClericDomainControls({ ability, ...props }: Props & { ability: DomainAbility }) {
  if (ability === 'guided-strike' || ability === 'war-god-blessing') return <WarControls {...props} ability={ability} />;
  if (ability === 'destructive-wrath') return <TempestControls {...props} />;
  return <GraveControls {...props} />;
}
function WarControls({ ability, ...props }: Props & { ability: 'guided-strike' | 'war-god-blessing' }) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), attack = currentAttack(combat), blessing = ability === 'war-god-blessing';
  const [self, setSelf] = useState(!blessing), [target, setTarget] = useState(''), [total, setTotal] = useState(''), [confirmed, setConfirmed] = useState(false), [externalId, setExternalId] = useState(() => crypto.randomUUID());
  const resolution = useCombatResolution(character, busy, props.onAction);
  const sourceId = self ? attack?.id : externalId;
  const prior = combat.classState.cleric.domains.war.find((entry) => entry.ability === ability && entry.sourceId === sourceId);
  const validNumber = total.trim() && Number.isInteger(Number(total)) && Math.abs(Number(total)) <= 100000;
  const invalid = busy || cannotAct(character) || channelLeft(character) < 1 || !confirmed || !!prior || (blessing && combat.classState.reactionUsed) || (self ? !attack : !target.trim() || !validNumber);
  return <div className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]" data-testid={`domain-${ability}`}>
    <p>{l(`引导神力剩余 ${channelLeft(character)} 次`, `${channelLeft(character)} Channel Divinity uses left`)}</p>
    {blessing && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={self} onChange={(e) => setSelf(e.target.checked)} />{l('用于自己的命中', 'Apply to my attack')}</label>}
    {self ? <p>{attack ? l(`当前命中 ${attack.total}；可加 10`, `Current attack ${attack.total}; add 10`) : l('先在武器或法术行掷命中骰，再于 DM 判定前使用。', 'Roll an attack in its weapon or spell row, then use this before the DM decides the outcome.')}</p> : <div className="grid min-w-0 gap-2 sm:grid-cols-3"><input className={combatInput} placeholder={l('攻击者', 'Attacker')} aria-label={l('祝福攻击者', 'Blessed attacker')} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} /><input className={combatInput} type="number" aria-label={l('原命中合计', 'Original attack total')} placeholder={l('原命中合计', 'Original attack total')} value={total} onChange={(e) => setTotal(e.target.value)} /></div>}
    <label className="flex min-h-11 items-start gap-2"><input className="mt-1" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{blessing ? l('已看到命中骰，DM 尚未判定；目标在 30 尺内，我有可用反应', 'The attack roll is visible and the DM has not ruled; the creature is within 30 ft and my reaction is available') : l('已看到命中骰，DM 尚未判定命中或未命中', 'I have seen the attack roll; the DM has not yet ruled hit or miss')}</label>
    <button className={combatPrimary} data-testid="resolve-war" disabled={!!invalid} onClick={(e) => { if (e.detail < 2 && sourceId) { const choice = { self, sourceId, target: target.trim() || undefined, total: self ? undefined : Number(total), natural: !self && '' ? 0 : undefined, beforeOutcome: true as const }; void resolution.run(blessing ? { ...choice, ability: 'war-god-blessing', within30: true, reactionAvailable: true } : { ...choice, ability: 'guided-strike' }); } }}>{l('命中 +10 并扣除次数', 'Add +10 and spend use')}</button>
    {!self && prior && <button className={combatButton} onClick={() => { setExternalId(crypto.randomUUID()); setTotal('');  setConfirmed(false); }}>{l('记录另一发攻击', 'Record another attack')}</button>}
    <Notice {...props} resolution={resolution} />
    {combat.classState.cleric.domains.war.filter((entry) => entry.ability === ability).slice(0, 3).map((entry) => <p key={entry.id}>{entry.target}: {entry.original} + 10 = {entry.total}{entry.natural === 1 ? l('；自然 1 仍未命中', '; natural 1 still misses') : entry.natural === 20 ? l('；自然 20 仍是暴击', '; natural 20 remains critical') : ''}</p>)}
  </div>;
}
function TempestControls(props: Props) {
  const { character, zh } = props, actions = buildCombatActions(character), combat = readCombatState(character.combat_state_json);
  const choices = [...combat.presets.map((preset) => resolvePreset(preset, actions, character)), ...actions].filter((action) => !action.weapon && !(action.spell && automaticSpellDamage(action.spell, action.spell.level ?? 0, character.level)) && !(action.sourceType === 'custom' && action.preset?.attack) && !action.unavailable && action.parts.some((part) => thunderOrLightning(part) && part.count > 0));
  const [selected, setSelected] = useState(() => combat.history.find((record) => record.rows.some((row) => row.maximized))?.sourceActionId ?? '');
  const action = choices.find((entry) => entry.id === selected) ?? choices[0];
  return <div className="min-w-0 space-y-2 text-sm" data-testid="domain-destructive-wrath"><p>{zh ? '武器和自定义攻击请在各自行动行确认命中后最大化雷鸣／闪电骰；自动法术请先施放，再在该次伤害中选择；其他伤害骰组可在这里选择。' : 'For weapons and custom attacks, confirm the hit and maximize thunder / lightning dice in their action row. Cast automatic spells first and select it in that damage session. Choose other damage presets here.'}</p>{choices.length ? <><select className={combatInput} aria-label={zh ? '最大化伤害来源' : 'Maximized damage source'} value={action?.id} onChange={(e) => setSelected(e.target.value)}>{choices.map((entry) => <option key={entry.id} value={entry.id}>{zh ? entry.name : entry.nameEn}</option>)}</select>{action && <TempestRoll key={action.id} {...props} action={action} />}</> : <p>{zh ? '先为雷鸣／闪电法术配置并保存骰组。' : 'Configure and save dice for a thunder / lightning spell first.'}</p>}</div>;
}
function TempestRoll({ action, ...props }: Props & { action: CombatAction }) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const [enabled, setEnabled] = useState(action.parts.filter((part) => part.optional && part.enabled).map((part) => part.id));
  const [critical, setCritical] = useState(false), [hit, setHit] = useState(false), [slotLevel, setLevel] = useState(() => readCombatState(character.combat_state_json).history.find((record) => record.sourceActionId === action.id && record.rows.some((row) => row.maximized))?.spellLevel ?? action.spell?.level ?? 0), [context, setContext] = useState(() => attackContextSchema.parse(undefined));
  const rollActions = buildRollActions(character, action.spell && slotLevel ? { [action.spell.spell_id]: slotLevel } : {});
  const currentAction = action.preset ? resolvePreset(action.preset, rollActions, character) : rollActions.find((entry) => entry.id === action.id) ?? action;
  const parts = currentAction.parts.filter((part) => !part.optional || enabled.includes(part.id)), resolution = useCombatResolution(character, busy, props.onAction);
  const result = readCombatState(character.combat_state_json).history.find((entry) => resolution.lastId ? entry.id === resolution.lastId : entry.sourceActionId === action.id && entry.rows.some((row) => row.maximized));
  return <div className="space-y-2">
    {action.spell && action.spell.level! > 0 && <label className="block space-y-1"><span>{l('本次伤害使用的施法环级', 'Spell level for this damage')}</span><input aria-label={l('伤害施法环级', 'Damage spell level')} type="number" min={action.spell.level!} max={9} className={combatInput} value={slotLevel} onChange={(e) => setLevel(Number(e.target.value))} /></label>}
    {currentAction.parts.map((part) => <label key={part.id} className="flex min-h-11 flex-wrap items-center gap-2">{part.optional && <input type="checkbox" checked={enabled.includes(part.id)} onChange={(e) => setEnabled(e.target.checked ? [...enabled, part.id] : enabled.filter((id) => id !== part.id))} />}{zh ? part.name : part.nameEn || part.name} · {partFormula(part, character, critical)} · {damageLabels[part.damageType][zh ? 0 : 1]}</label>)}
    {action.attackBonus !== undefined && <><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={hit} onChange={(e) => setHit(e.target.checked)} />{l('本次攻击已命中', 'This attack hit')}</label><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} />{l('暴击', 'Critical hit')}</label><AttackConditionControls character={character} zh={zh} context={context} onChange={setContext} mode="normal" disabled={busy} /></>}
    <p>{l('只在本次结算扣 1 次引导神力；法术位在法术行的“施放”中结算。目标豁免及抗性按最终伤害另行处理。', 'Spends 1 Channel Divinity for this damage roll. Spend spell slots with Cast in the spell row; resolve target saves and resistance afterward.')}</p>
    <button className={combatPrimary} data-testid="resolve-tempest" disabled={busy || cannotAct(character) || channelLeft(character) < 1 || !parts.some((part) => thunderOrLightning(part) && part.count) || (action.attackBonus !== undefined && !hit) || (slotLevel > 0 && (!Number.isInteger(slotLevel) || slotLevel < (action.spell?.level ?? 0) || slotLevel > 9))} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'destructive-wrath', actionId: action.id, enabled, critical, hit, context, slotLevel: slotLevel || undefined, choice: { maximize: true } }); }}>{l('最大化伤害并扣次数', 'Maximize damage and spend use')}</button>
    <Notice {...props} resolution={resolution} />{result && <RollResult record={result} zh={zh} />}
  </div>;
}
function GraveControls(props: Props) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const [target, setTarget] = useState(''), [visible, setVisible] = useState(false), [notCharmer, setNotCharmer] = useState(false);
  const combat = readCombatState(character.combat_state_json), resolution = useCombatResolution(character, busy, props.onAction), charmed = activeConditions(character, combat).has('charmed');
  return <div className="min-w-0 space-y-2 text-sm" data-testid="domain-path-to-grave"><input className={combatInput} maxLength={100} aria-label={l('诅咒目标', 'Curse target')} placeholder={l('诅咒目标', 'Curse target')} value={target} onChange={(e) => setTarget(e.target.value)} /><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />{l('目标在 30 尺内且我能看见它', 'I can see this creature within 30 ft')}</label>{charmed && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={notCharmer} onChange={(e) => setNotCharmer(e.target.checked)} />{l('目标不是魅惑来源', 'The target is not charming me')}</label>}<button data-testid="resolve-grave" className={combatPrimary} disabled={busy || cannotAct(character) || !combat.classState.ownTurn || channelLeft(character) < 1 || !visible || !target.trim() || (charmed && !notCharmer)} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'path-to-grave', target: target.trim(), visibleWithin30: true, targetNotCharmer: notCharmer }); }}>{l('诅咒目标 · 消耗 1 次', 'Curse target · spend 1 use')}</button><Notice {...props} resolution={resolution} /><GraveResults {...props} /></div>;
}
export function GraveResults(props: Props) {
  const graves = readCombatState(props.character.combat_state_json).classState.cleric.domains.graves;
  return <div className="space-y-3">{graves.map((grave) => <GraveResult key={grave.id} {...props} grave={grave} />)}</div>;
}
type Grave = ReturnType<typeof readCombatState>['classState']['cleric']['domains']['graves'][number];
function GraveResult({ grave, ...props }: Props & { grave: Grave }) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, props.onAction), combat = readCombatState(character.combat_state_json), attack = currentAttack(combat);
  const [self, setSelf] = useState(false), [attacker, setAttacker] = useState(''), [confirmed, setConfirmed] = useState(false), [attackId] = useState(() => crypto.randomUUID());
  const [parts, setParts] = useState([{ type: 'slashing' as Exclude<typeof DAMAGE_TYPES[number], 'healing'>, value: '', modifier: 'normal' }]);
  const result = combat.history.find((entry) => entry.id === grave.damageId);
  const statuses = { active: ['等待你或盟友的首次命中', 'Awaiting the next hit by you or an ally'], hit: ['已用于命中，伤害待录入', 'Hit recorded; damage pending'], resolved: ['伤害已结算，诅咒结束', 'Damage resolved; curse ended'], expired: ['已到期', 'Expired'] };
  return <div className="min-w-0 space-y-2 rounded-md border border-border p-3 text-sm [overflow-wrap:anywhere]" data-testid="grave-result"><strong>{grave.target}</strong><p>{statuses[grave.status][zh ? 0 : 1]}</p>
    {grave.status === 'active' && <><p>{l('持续至你下回合结束；普通豁免伤害和未命中不会消耗诅咒。自身武器／法术伤害可在对应行直接选择本目标。', 'Lasts until the end of your next turn; saving-throw damage and misses do not consume it. Select this target in your weapon / spell damage row.')}</p><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={self} onChange={(e) => setSelf(e.target.checked)} />{l('命中者是我', 'I made the hit')}</label>{!self && <input aria-label={l('命中盟友', 'Ally who hit')} className={combatInput} maxLength={100} value={attacker} onChange={(e) => setAttacker(e.target.value)} placeholder={l('命中盟友', 'Ally who hit')} />}<label className="flex min-h-11 items-start gap-2"><input className="mt-1" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{l('这是诅咒后你或盟友对该目标的首次攻击命中', 'This is the next attack hit on the cursed target by you or an ally')}</label><button data-testid="grave-claim-hit" className={combatButton} disabled={busy || !confirmed || (self ? !attack : !attacker.trim())} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'grave-hit', graveId: grave.id, self, attacker: self ? character.name : attacker.trim(), attackId: self ? attack!.id : attackId, firstAlliedHit: true }); }}>{l('记录命中，保留待结算伤害', 'Record hit; keep damage pending')}</button></>}
    {grave.status === 'hit' && grave.self && <p>{l('返回该次攻击行，选择本目标并结算伤害。', 'Return to that attack row, select this target and resolve its damage.')}</p>}
    {grave.status === 'hit' && !grave.self && <><p>{l(`${grave.attacker}：逐类型录入本击伤害（含暴击、附伤和固定加值，尚未计算抗性／易伤）。`, `${grave.attacker}: enter this attack’s damage by type, including critical dice, riders and flat bonuses, before resistance / vulnerability.`)}</p>{parts.map((part, index) => <div key={index} className="grid min-w-0 gap-2" data-testid="grave-damage-part"><select aria-label={l(`伤害类型 ${index + 1}`, `Damage type ${index + 1}`)} className={combatInput} value={part.type} onChange={(e) => setParts(parts.map((p, i) => i === index ? { ...p, type: e.target.value as typeof part.type } : p))}>{DAMAGE_TYPES.filter((type) => type !== 'healing').map((type) => <option key={type} value={type}>{damageLabels[type][zh ? 0 : 1]}</option>)}</select><input className={combatInput} type="number" min={0} max={100000} aria-label={l(`伤害合计 ${index + 1}`, `Damage total ${index + 1}`)} value={part.value} onChange={(e) => setParts(parts.map((p, i) => i === index ? { ...p, value: e.target.value } : p))} /><select className={combatInput} aria-label={l(`伤害修正 ${index + 1}`, `Damage modifier ${index + 1}`)} value={part.modifier} onChange={(e) => setParts(parts.map((p, i) => i === index ? { ...p, modifier: e.target.value } : p))}><option value="normal">{l('无抗性／已有易伤', 'No resistance / already vulnerable')}</option><option value="resistant">{l('抗性', 'Resistance')}</option><option value="immune">{l('免疫', 'Immunity')}</option></select>{parts.length > 1 && <button className={combatButton} onClick={() => setParts(parts.filter((_, i) => i !== index))}>{l('移除此分项', 'Remove group')}</button>}</div>)}<button className={combatButton} disabled={parts.length >= 14} onClick={() => { const type = DAMAGE_TYPES.find((type) => type !== 'healing' && !parts.some((part) => part.type === type)); if (type && type !== 'healing') setParts([...parts, { type, value: '', modifier: 'normal' }]); }}>{l('添加伤害类型', 'Add damage type')}</button><button data-testid="grave-resolve-damage" className={combatPrimary} disabled={busy || new Set(parts.map((part) => part.type)).size !== parts.length || parts.some((part) => !part.value.trim() || !Number.isInteger(Number(part.value)) || Number(part.value) < 0 || Number(part.value) > 100000)} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'grave-external-damage', graveId: grave.id, attackId: grave.attackId!, parts: parts.map((part) => ({ type: part.type, total: Number(part.value) })), modifiers: parts.map((part) => ({ type: part.type, resistant: part.modifier === 'resistant', immune: part.modifier === 'immune' })) }); }}>{l('结算易伤并结束诅咒', 'Resolve vulnerability and end curse')}</button></>}
    {!result && grave.damageTotal !== null && <p>{l('已结算最终伤害', 'Resolved final damage')}: {grave.damageTotal}</p>}
    {result && <RollResult record={result} zh={zh} />}<Notice {...props} resolution={resolution} /><button className={combatButton} disabled={busy} onClick={() => void resolution.run({ ability: 'end-grave', graveId: grave.id })}>{l('关闭此记录', 'Close record')}</button>
  </div>;
}
