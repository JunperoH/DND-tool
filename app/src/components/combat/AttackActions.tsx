import {isSurgeAttack} from '../../../shared/surge-actions';
import {creatureSizes,creatureSizeNames,effectiveCreatureSize,maneuverSizeAllowed,type CreatureSize} from '../../../shared/creature-size';
import { useArtificerFocus } from './useArtificerFocus';
import { ArtificerFocusControls } from './ArtificerFocusControls';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import type { CombatState } from '../../../shared/combat';
import { readCombatState } from '../../../shared/combat';
import { attackProfile, type AttackSelection } from '../../../shared/attack-actions';
import { BATTLE_MAGIC, castingSources, unavailableArtificerCantrip } from '../../../shared/spell-source';
import { isRaging } from '../../../shared/combat-character';
import { activeConditions, cannotAct } from '../../../shared/conditions';
import { UNARMED_STRIKE, unarmedStrike } from '../../../shared/martial-arts';
import { buildCombatActions, resolvePreset, type CombatAction } from '../../lib/combat-presets';
import { WeaponActionControls } from './WeaponActionControls';
import { MonkStunningSave } from './MonkStunningSave';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
type ActionState = NonNullable<CombatState['classState']['attacks']['action']>;
const strikeSourceId = (strike?: ActionState['strikes'][number]) => strike?.presetId ? `preset:${strike.presetId}` : strike?.weaponId ? `weapon:${strike.weaponId}` : '';
function weapons(character: CharacterRecord, combat: CombatState) {
  const base = buildCombatActions(character);
  const actions = [...combat.presets.filter((preset) => preset.sourceType === 'weapon' && !preset.weaponOptions?.offhand).map((preset) => resolvePreset(preset, base, character)), ...base.filter((action) => action.weapon)];
  if (!actions.some((action) => action.sourceId === UNARMED_STRIKE)) actions.push({ id: `weapon:${UNARMED_STRIKE}`, name: '徒手攻击', nameEn: 'Unarmed Strike', sourceType: 'weapon', sourceId: UNARMED_STRIKE,
    category: 'action', weapon: unarmedStrike, range: '5 feet', parts: [], beams: 1, description: '', descriptionEn: '' });
  return actions.filter((action) => !action.unavailable);
}
export function AttackActions(props: Props) {
  const { character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), state = combat.classState.attacks, profile = attackProfile(character);
  const [available, setAvailable] = useState(false);
  const [source, setSource] = useState<'normal' | 'surge' | 'haste' | 'other'>('normal');
  const [reason, setReason] = useState('');
  const [pact, setPact] = useState('');
  const resolution = useCombatResolution(character, busy, props.onAction);
  const effectiveSource = source === 'normal' && state.normalUsed && state.surgeAvailable ? 'surge' : source;
  const active = state.action && !state.action.expired && state.action.strikes.some((strike) => !strike.damageId);
  const count = combat.classState.polymorph?0:effectiveSource === 'haste' ? 1 : pact && profile.thirsting ? Math.max(2, profile.count) : profile.count;
  const blocked = busy || !combat.classState.ownTurn || cannotAct(character, combat);
  const formPending = combat.classState.druid.singleAttacks.some(s => s.turn === combat.classState.turn && !s.damageId) || (combat.classState.druid.sequence?.turn === combat.classState.turn && combat.classState.druid.sequence.strikes.some(s => !s.damageId));
  const cannotStart = !!combat.classState.polymorph || blocked || (combat.turnMode === 'tracked' && !available) || !!active || !!formPending || (effectiveSource === 'normal' && state.normalUsed) || (effectiveSource === 'surge' && !state.surgeAvailable)
    || (effectiveSource === 'haste' && state.hasteUsed) || (effectiveSource === 'other' && !reason.trim());
  async function start() {
    if (cannotStart) return;
    if (await resolution.run({ ability: 'start-attack-action', source: effectiveSource, actionAvailable: true, reason: reason.trim(), pactWeaponId: pact || undefined })) setAvailable(false);
  }
  return <div className="space-y-3" data-testid="attack-actions">
    {combat.classState.polymorph&&<p data-testid="polymorph-no-attacks">{l('绵羊形态没有有效攻击；恢复原形后才能再次开始攻击动作。','The sheep form has no effective attacks. Restore your original form before starting another Attack action.')}</p>}
    <div className="space-y-2 rounded-md border border-border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><strong>{l('攻击动作', 'Attack action')} · {l(`${count} 击`, `${count} attacks`)}</strong>
        <button className={combatPrimary} data-testid="start-attack-action" disabled={cannotStart} onClick={() => void start()}>{l('开始攻击动作', 'Start Attack action')}</button></div>
      {!active && <>{combat.turnMode === 'tracked' && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={available} disabled={blocked} onChange={(e) => setAvailable(e.target.checked)} /><span>{effectiveSource === 'haste' ? l('加速术生效且本次额外动作可用', 'Haste is active and its additional action is available') : l('确认本次动作可用', 'Confirm this action is available')}</span></label>}
        <select className={combatInput} aria-label={l('攻击动作来源', 'Attack action source')} value={effectiveSource} disabled={blocked} onChange={(e) => { setSource(e.target.value as typeof source); setAvailable(false); }}>
          <option value="normal" disabled={state.normalUsed}>{l('本回合动作', 'Normal action')}</option><option value="surge" disabled={!state.surgeAvailable}>{l('动作如潮', 'Action Surge')}</option><option value="haste" disabled={state.hasteUsed}>{l('加速术额外动作 · 仅一击', 'Haste action · one attack')}</option><option value="other">{l('其他额外动作', 'Other additional action')}</option>
        </select>
        {effectiveSource === 'other' && <input aria-label={l('额外动作来源说明', 'Additional action source')} className={combatInput} maxLength={100} placeholder={l('填写规则或桌上裁定来源', 'Rule or table ruling that grants the action')} value={reason} onChange={(e) => setReason(e.target.value)} />}
        {profile.thirsting && profile.count < 2 && effectiveSource !== 'haste' && <label className="block space-y-1"><span>{l('本次契约武器', 'Pact weapon for this action')}</span><select aria-label={l('本次契约武器', 'Pact weapon for this action')} className={combatInput} value={pact} onChange={(e) => setPact(e.target.value)}><option value="">{l('普通攻击，不使用渴血之刃', 'Normal attack without Thirsting Blade')}</option>{weapons(character, combat).filter((action) => !action.preset && action.sourceId !== UNARMED_STRIKE).map((action) => <option key={action.id} value={action.sourceId}>{zh ? action.name : action.nameEn}</option>)}</select></label>}
      </>}
      {resolution.error && <p role="alert">{l('未能开始攻击动作，请检查回合与动作来源。', 'Could not start the Attack action; check the turn and source.')}</p>}
    </div>
    {state.action && <ActionSequence key={state.action.id} {...props} action={state.action} />}
    <MagicFollowupAttack {...props} />
  </div>;
}
export function MagicFollowupAttack({ castId, ...props }: Props & { castId?: string }) {
  const { character, zh } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), magic = combat.classState.attacks.magic;
  if (!magic || (castId && magic.id !== castId)) return null;
  return <div className="space-y-2 rounded-md border border-frame bg-card p-3" data-testid="attack-sequence-magic">
    <h3 className="font-semibold">{magic.featureId === BATTLE_MAGIC ? l('战斗魔法', 'Battle Magic') : l('战争魔法', 'War Magic')} · {l('附赠攻击', 'Bonus attack')}</h3>
    <p className="text-sm text-muted-foreground">{zh ? magic.spellName : magic.spellNameEn} → {l('一次武器攻击，本回合有效', 'one weapon attack this turn')}</p>
    {magic.expired ? <p className="text-sm">{l('本次机会已失效', 'This opportunity expired')}</p> : <SequenceStrike key={magic.id} {...props} source="magic" sequenceId={magic.id} index={0} strike={magic.strike} actions={weapons(character, combat).filter(action => !action.preset?.weaponOptions?.flourish)} />}
  </div>;
}
function ActionSequence(props: Props & { action: ActionState }) {
  const { action, character, zh, busy } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const [selectedIndex, setIndex] = useState<number | null>(null);
  const [preferredAction, setPreferredAction] = useState(() => strikeSourceId([...action.strikes].reverse().find((strike) => strike.weaponId)));
  const index = selectedIndex ?? Math.max(0, action.strikes.findIndex((strike) => !strike.damageId));
  const resolution = useCombatResolution(character, busy, props.onAction);
  const lastRecord = combat.history.find((record) => action.strikes.some((strike) => strike.damageId === record.id || strike.attackId === record.id));
  const done = action.strikes.filter((strike) => strike.damageId).length;
  const choices = weapons(character, combat).filter((weapon) => !action.pactOnly || weapon.sourceId === action.pactOnly);
  return <section className="space-y-3 rounded-md border border-border p-3" data-testid="attack-sequence-action">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{l('本次攻击动作', 'Current Attack action')} · {done}/{action.strikes.length}</h3>
      <button className={combatButton} disabled={busy || action.expired || done === action.strikes.length || (!combat.classState.ownTurn&&!isSurgeAttack(combat,action.id)) || cannotAct(character, combat)} onClick={() => void resolution.run({ ability: 'finish-attack-action', sequenceId: action.id })}>{l('结束，放弃余下攻击', 'Finish; forgo remaining attacks')}</button></div>
    <div className="flex flex-wrap gap-2" aria-label={l('选择本击', 'Choose attack')}>{action.strikes.map((strike, i) => <button key={i} className={`${combatButton} ${i === index ? 'bg-raised' : ''}`} aria-pressed={i === index} onClick={() => setIndex(i)}>{l(`第 ${i + 1} 击`, `Attack ${i + 1}`)}{strike.damageId ? ' ✓' : ''}</button>)}</div>
    {lastRecord && <p role="status" className="text-sm text-success">{l('最近一次结算', 'Last roll')}: {lastRecord.total} · {lastRecord.formula}</p>}
    {combat.classState.monk.stuns.filter(stun => action.strikes.some(strike => strike.damageId === stun.id)).map(stun =>
      <MonkStunningSave key={stun.id} stun={stun} {...{character, busy, zh}} onAction={props.onAction} />)}
    {action.expired ? <p className="text-sm">{l('本次攻击动作已失效', 'This Attack action expired')}</p> : <SequenceStrike key={`${action.id}:${index}`} {...props} source="action" sequenceId={action.id} index={index} strike={action.strikes[index]} actions={choices} preferredAction={preferredAction} onSelectAction={setPreferredAction}
      cantrip={attackProfile(character).cantrip && !action.cantripUsed && action.source !== 'haste'} maneuver={action.source !== 'haste' && !action.pactOnly} onResolved={() => setIndex(null)} />}
    {resolution.error && <p role="alert">{l('未能结束，请刷新后重试。', 'Could not finish; refresh and retry.')}</p>}
  </section>;
}
function SequenceStrike(props: Props & { source: 'action' | 'magic'; sequenceId: string; index: number; strike: ActionState['strikes'][number]; actions: CombatAction[]; cantrip?: boolean; maneuver?: boolean; onResolved?: () => void; preferredAction?: string; onSelectAction?: (id: string) => void }) {
  const { character, zh, busy, strike, actions, source, sequenceId, index } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const [selected, setSelected] = useState(strikeSourceId(strike) || actions.find((action) => action.id === props.preferredAction)?.id || actions.find((action) => !action.preset && character.inventory.some((item) => item.is_equipped && item.equipment_id === action.sourceId))?.id || actions[0]?.id || '');
  const [kind, setKind] = useState<'weapon' | 'cantrip' | 'grapple' | 'shove'>('weapon');
  const [bonus, setBonus] = useState(false);
  const [spellId, setSpell] = useState('');
  const [castingClass, setCastingClass] = useState('');
  const [target, setTarget] = useState('');
  const [targetSize,setTargetSize]=useState<CreatureSize|''>('');
  const ownSize=effectiveCreatureSize(character,combat);
  const invalidSize=!!ownSize&&!targetSize||!!targetSize&&maneuverSizeAllowed(character,targetSize,combat)===false;
  const [outcome, setOutcome] = useState<'success' | 'failure'>('success');
  const [confirmed, setConfirmed] = useState(false);
  const [targetNotCharmer, setTargetNotCharmer] = useState(false);
  const charmed = activeConditions(character, combat).has('charmed');
  const resolution = useCombatResolution(character, busy, props.onAction);
  const action = strike.attackId ? actions.find((entry) => entry.id === strikeSourceId(strike)) : actions.find((entry) => entry.id === selected) ?? actions[0];
  const blocked = busy || cannotAct(character, combat) || (!combat.classState.ownTurn&&!(source==='action'&&isSurgeAttack(combat,sequenceId)));
  const cantrips = character.spells.filter((spell) => spell.level === 0 && !unavailableArtificerCantrip(character, spell) && /^1 action$/i.test(spell.casting_time ?? ''));
  const spell = cantrips.find((spell) => spell.spell_id === spellId);
  const sources = spell ? castingSources(character, spell) : [];
  const artificerFocus = useArtificerFocus(character, spell, castingClass || (sources.length === 1 ? sources[0] : undefined));
  const sourceRequired = sources.length > 1;
  const bonusBlocked = source === 'magic' && ((combat.turnMode === 'tracked' && combat.classState.twoWeapon) || combat.classState.monk.bonusUsed || combat.classState.spellTiming.bonus || (combat.classState.attacks.bonusUsed && !strike.attackId));
  async function maneuver() {
    if (blocked || invalidSize || !confirmed || !target.trim() || (charmed && !targetNotCharmer) || (kind !== 'grapple' && kind !== 'shove')) return;
    const selection: AttackSelection = { ability: 'sequence-maneuver', sequenceId, index, maneuver: kind, targetSize:targetSize||undefined, target: target.trim(), outcome, resolvedAtTable: true, targetNotCharmer };
    if (await resolution.run(selection)) props.onResolved?.();
  }
  if (strike.damageId) return <p className="text-sm" data-testid="sequence-strike-complete">{l('本击已结束', 'This attack is complete')} · {zh ? ({ hit: '命中', critical: '暴击', miss: '未命中', spell: '已替换为戏法', maneuver: '已结算特殊攻击', skipped: '已放弃', pending: '' }[strike.outcome]) : strike.outcome}</p>;
  if (strike.formSource) return <p className="text-sm" data-testid="sequence-natural-strike">{l('此击已记录天然攻击命中，请在形态行动中结算伤害或确认未命中。', 'This strike has a recorded natural attack. Resolve its damage or confirm a miss in Form actions.')}</p>;
  return <div className="space-y-2 text-sm" data-testid="sequence-current-strike">
    {source === 'action' && combat.classState.druid.shape && !strike.attackId && <p>{l('也可在形态行动中选择天然攻击，共用本次攻击次数。', 'You may also choose a natural weapon in Form actions, using a strike from this Attack action.')}</p>}
    {!strike.attackId && (props.cantrip || props.maneuver) && <select aria-label={l('本击方式', 'Attack option')} className={combatInput} value={kind} disabled={blocked} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="weapon">{l('武器或徒手攻击', 'Weapon or unarmed strike')}</option>{props.cantrip && <option value="cantrip">{l('剑咏：替换为戏法', 'Bladesinging: replace with cantrip')}</option>}{props.maneuver && <><option value="grapple">{l('擒抱（录入桌上判定）', 'Grapple (table result)')}</option><option value="shove">{l('推撞（录入桌上判定）', 'Shove (table result)')}</option></>}</select>}
    {source === 'magic' && !strike.attackId && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={bonus} disabled={blocked || !!bonusBlocked} onChange={(e) => setBonus(e.target.checked)} /><span>{l('确认附赠动作可用', 'Confirm a bonus action is available')}</span></label>}
    {kind === 'weapon' && action && <><select aria-label={l('本击武器或预设', 'Weapon or preset for this attack')} className={combatInput} value={action.id} disabled={blocked || !!strike.attackId} onChange={(e) => { setSelected(e.target.value); props.onSelectAction?.(e.target.value); }}>{actions.map((entry) => <option key={entry.id} value={entry.id}>{zh ? entry.name : entry.nameEn}</option>)}</select>
      <WeaponActionControls key={action.id} action={action} character={character} zh={zh} busy={blocked || !!bonusBlocked || (source === 'magic' && !strike.attackId && !bonus)} onAction={props.onAction}
        sequence={{ sequenceId, source, index, strike }} onSequenceResolved={props.onResolved} />
    </>}
    {kind === 'weapon' && !action && <p role="alert">{l('本击原武器或预设已不可用，请恢复来源，或放弃本击。', 'The original weapon or preset is unavailable. Restore it or forgo this attack.')}</p>}
    {kind === 'cantrip' && <><select aria-label={l('替换戏法', 'Replacement cantrip')} className={combatInput} value={spellId} onChange={(e) => { setSpell(e.target.value); setCastingClass(''); }}><option value="">{l('选择一个单动作戏法', 'Choose a one-action cantrip')}</option>{cantrips.map((spell) => <option key={spell.spell_id} value={spell.spell_id}>{zh ? spell.name_zh || spell.name_en : spell.name_en}</option>)}</select>
      {sourceRequired && <select aria-label={l('戏法所属职业', 'Cantrip casting class')} className={combatInput} value={castingClass} onChange={(e) => setCastingClass(e.target.value)}><option value="">{l('选择施法职业', 'Choose casting class')}</option>{sources.map((id) => <option key={id} value={id}>{zh ? ({ bard: '吟游诗人', wizard: '法师', cleric: '牧师', druid: '德鲁伊', paladin: '圣武士', ranger: '游侠', sorcerer: '术士', warlock: '邪术师', artificer: '奇械师', fighter: '战士', rogue: '游荡者' } as Record<string, string>)[id] ?? id : id}</option>)}</select>}
      <ArtificerFocusControls character={character} draft={artificerFocus} zh={zh} busy={blocked}/>
      <button className={combatPrimary} disabled={blocked || artificerFocus.blocked || !spell || isRaging(character, combat) || (sourceRequired && !sources.includes(castingClass))} onClick={() => { if (spell) void resolution.run({ ability: 'cast-spell', spellId: spell.spell_id, castingClass: castingClass || undefined, artificerFocus: artificerFocus.choice, attackReplacement: { sequenceId, index } }).then((saved) => { if (saved) props.onResolved?.(); }); }}>{l('施放并替换本击', 'Cast and replace this attack')}</button>
    </>}
    {(kind === 'grapple' || kind === 'shove') && <><p>{l('当前体型：','Current size: ')}{ownSize?(zh?creatureSizeNames[ownSize]:ownSize):l('需在桌上确认','confirm at the table')}</p><select aria-label={l('目标体型','Target size')} className={combatInput} value={targetSize} onChange={e=>setTargetSize(e.target.value as CreatureSize|'')}><option value="">{l('选择目标体型','Choose target size')}</option>{creatureSizes.map(size=><option key={size} value={size}>{zh?creatureSizeNames[size]:size}</option>)}</select>{targetSize&&maneuverSizeAllowed(character,targetSize,combat)===false&&<p role="alert">{l('目标比你大超过一级，不能擒抱或推撞。','The target is more than one size larger; you cannot grapple or shove it.')}</p>}<input aria-label={l('特殊攻击目标', 'Maneuver target')} className={combatInput} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} placeholder={l('目标', 'Target')} /><select aria-label={l('特殊攻击结果', 'Maneuver result')} className={combatInput} value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)}><option value="success">{l('成功', 'Success')}</option><option value="failure">{l('失败', 'Failure')}</option></select><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{l('已在桌上核对体型、触及、空手要求和对抗结果', 'Size, reach, free hand and contest resolved at the table')}</span></label><button className={combatPrimary} disabled={blocked || invalidSize || !confirmed || !target.trim() || (charmed && !targetNotCharmer)} onClick={() => void maneuver()}>{l('记录，消耗本击', 'Record and use this attack')}</button></>}
    {charmed && (kind === 'grapple' || kind === 'shove') && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={targetNotCharmer} onChange={(e) => setTargetNotCharmer(e.target.checked)} /><span>{l('目标不是魅惑我的生物', 'The target is not charming me')}</span></label>}
    {bonusBlocked && <p>{l('本回合附赠动作已使用', 'A bonus action was already used this turn')}</p>}
    {resolution.error && <p role="alert">{l('结算失败，请检查条件后重试。', 'Resolution failed; check the conditions and retry.')}</p>}
  </div>;
}
