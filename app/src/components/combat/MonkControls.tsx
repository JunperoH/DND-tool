import { armorSpellIssue } from '../../../shared/armor-rules';
import { SaveOptions } from './SavingThrows';
import { newSaveDraft, saveRerollInput, validSaveReroll } from '../../lib/saving-throw-input';
import { cannotAct, automaticallyFailsSave } from '../../../shared/conditions';
import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { kiSaveDC, monkCombatProfiles, type MonkAbility, type MonkSelection } from '../../../shared/monk-combat';
import { martialArtsAvailable, martialArtsDie, UNARMED_STRIKE } from '../../../shared/martial-arts';
import { classLevel, isRaging, parseCombatJson } from '../../../shared/combat-character';
import { buildCombatActions } from '../../lib/combat-presets';
import { WeaponActionControls } from './WeaponActionControls';
import { combatButton, combatInput, combatPrimary } from './styles';
import { useCombatResolution } from './useCombatResolution';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
export function MonkControls({ ability, character, zh, busy, onAction }: Props & { ability: MonkAbility }) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json);
  const monk = combat.classState.monk;
  const resource = parseCombatJson<Record<string, { used: number; max: number }>>(character.feature_resources_json, {})['rule:monk:ki'];
  const remaining = resource ? Math.max(0, resource.max - resource.used) : 0;
  const [confirmed, setConfirmed] = useState(false);
  const [maneuver, setManeuver] = useState<'dash' | 'disengage'>('dash');
  const [weaponId, setWeaponId] = useState(UNARMED_STRIKE);
  const [target, setTarget] = useState('');
  const [targetSave, setTargetSave] = useState<'pending' | 'passed' | 'failed'>('pending');
  const [saveDraft, setSaveDraft] = useState(newSaveDraft);
  const [save, setSave] = useState<'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha' | 'death'>('str');
  const [manual, setManual] = useState(false);
  const [raw, setRaw] = useState('');
  const [body, setBody] = useState<'invisible' | 'astral'>('invisible');
  const resolution = useCombatResolution(character, busy, onAction);
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  const isSequence = ability === 'martial-arts' || ability === 'flurry-of-blows';
  const bonusAction = monkCombatProfiles[ability].category === 'bonus';
  const needsConfirm = isSequence || ability === 'stunning-strike' || ability === 'diamond-soul' || ability === 'perfect-self' || (ability === 'empty-body' && body === 'astral');
  const cost = ability === 'martial-arts' || ability === 'perfect-self' ? 0 : ability === 'empty-body' ? body === 'invisible' ? 4 : 8 : 1;
  let selection: MonkSelection;
  switch (ability) {
    case 'martial-arts': case 'flurry-of-blows': selection = { ability, afterAttack: true }; break;
    case 'step-of-the-wind': selection = { ability, maneuver }; break;
    case 'stunning-strike': selection = { ability, weaponId, hit: true, meleeAttack: true, target, save: targetSave }; break;
    case 'diamond-soul': selection = { ability, save, failedSave: true, roll: manual ? Number(raw) : undefined, ...(save !== 'death' ? saveRerollInput(character, save, saveDraft) : {}) }; break;
    case 'empty-body': selection = { ability, mode: body, castingTimeCompleted: confirmed }; break;
    case 'perfect-self': selection = { ability, initiativeRolled: true }; break;
    default: selection = { ability };
  }
  const attack = combat.classState.attacks.action;
  const waitingForAttack = ability === 'flurry-of-blows' && attack && (attack.expired || attack.strikes.some((strike) => !strike.damageId));
  const death = ability === 'diamond-soul' && save === 'death' && character.life_status === 'dying';
  const disabled = busy || (ability === 'diamond-soul' && save !== 'death' && !validSaveReroll(character, save, saveDraft)) || !!waitingForAttack || (ability !== 'diamond-soul' && cannotAct(character, combat)) || (ability === 'diamond-soul' && automaticallyFailsSave(character, save, combat)) || (!death && (character.current_hp ?? 0) <= 0) || remaining < cost
    || (bonusAction && (!combat.classState.ownTurn || monk.bonusUsed || !!(combat.turnMode === 'tracked' && combat.classState.twoWeapon) || combat.classState.attacks.bonusUsed))
    || (needsConfirm && !confirmed)
    || (ability === 'martial-arts' && !martialArtsAvailable(character))
    || (ability === 'stunning-strike' && !target.trim())
    || (ability === 'diamond-soul' && ((save === 'death' && !death) || (manual && (!raw.trim() || !Number.isInteger(Number(raw)) || Number(raw) < 1 || Number(raw) > 20))))
    || (ability === 'perfect-self' && remaining !== 0)
    || (ability === 'empty-body' && (body === 'invisible' ? !combat.classState.ownTurn : isRaging(character) || !!armorSpellIssue(character)));
  const sequence = monk.sequence?.source === ability ? monk.sequence : null;
  const unarmed = sequence ? buildCombatActions(character).find((action) => action.sourceId === UNARMED_STRIKE) : undefined;
  const confirmLabel = ability === 'martial-arts' ? l('本回合已用徒手或武僧武器完成攻击动作，附赠动作可用', 'Completed an Attack action with an unarmed strike or monk weapon; bonus action available')
    : ability === 'flurry-of-blows' ? l('刚完成本回合的攻击动作，附赠动作可用', 'Just completed the Attack action on this turn; bonus action available')
    : ability === 'stunning-strike' ? l('本次近战武器攻击（或徒手攻击）已命中目标生物', 'This melee weapon attack or unarmed strike hit the creature')
    : ability === 'diamond-soul' ? l('本次豁免失败，尚未登记失败结果，改用重掷结果', 'This save failed; its failure is not recorded yet; use the reroll')
    : ability === 'perfect-self' ? l('现在掷先攻，且没有剩余气', 'Rolling initiative now with no ki remaining')
    : l('已完成星界投射的 1 小时施法时间', 'Completed the 1-hour casting time of Astral Projection');
  return <div className="space-y-2 text-sm" data-testid={`class-controls-${ability}`}>
    {ability !== 'martial-arts' && <p className="text-[#615c54]">{l(`气 ${remaining}/${resource?.max ?? 0}`, `Ki ${remaining}/${resource?.max ?? 0}`)}{cost ? l(` · 本次消耗 ${cost} 气`, ` · Costs ${cost} ki`) : ''}</p>}
    {isSequence && <p>{l(`逐击结算命中和伤害。武艺骰 d${martialArtsDie(classLevel(character, 'monk'))}；无甲、无盾且只持武僧武器时生效。`, `Resolve each attack and damage separately. Martial Arts die d${martialArtsDie(classLevel(character, 'monk'))} applies without armor, a shield or non-monk weapons.`)}</p>}
    {ability === 'martial-arts' && !martialArtsAvailable(character) && <p>{l('当前装备不满足武艺条件；仍可进行普通徒手攻击。', 'Current equipment prevents Martial Arts; normal unarmed strikes remain available.')}</p>}
    {ability === 'patient-defense' && <p>{l('闪避持续至下一回合开始；失能或速度降至 0 时失效。', 'Dodge until your next turn; lost if incapacitated or speed drops to 0.')}</p>}
    {ability === 'step-of-the-wind' && <label className="block space-y-1"><span>{l('飞檐走壁方式', 'Step of the Wind use')}</span><select aria-label={l('飞檐走壁方式', 'Step of the Wind use')} className={combatInput} value={maneuver} onChange={(e) => setManeuver(e.target.value as typeof maneuver)}><option value="dash">{l('疾走 · 跳跃加倍', 'Dash · double jump')}</option><option value="disengage">{l('撤离 · 跳跃加倍', 'Disengage · double jump')}</option></select></label>}
    {ability === 'stunning-strike' && <>
      <label className="block space-y-1"><span>{l('命中使用的武器', 'Weapon that hit')}</span><select aria-label={l('命中使用的武器', 'Weapon that hit')} className={combatInput} value={weaponId} onChange={(e) => setWeaponId(e.target.value)}><option value={UNARMED_STRIKE}>{l('徒手攻击', 'Unarmed Strike')}</option>{character.inventory.filter((item) => item.category === 'weapon' && item.quantity > 0 && !/ranged/i.test(item.subcategory ?? '')).map((item) => <option key={item.id} value={item.equipment_id ?? ''}>{zh ? item.name_zh || item.name_en : item.name_en || item.name_zh}</option>)}</select></label>
      <label className="block space-y-1"><span>{l('震慑目标', 'Stun target')}</span><input className={combatInput} maxLength={100} value={target} onChange={(e) => setTarget(e.target.value)} /></label>
      <label className="block space-y-1"><span>{l(`目标体质豁免 · DC ${kiSaveDC(character)}`, `Target CON save · DC ${kiSaveDC(character)}`)}</span><select aria-label={l('目标豁免结果', 'Target save result')} className={combatInput} value={targetSave} onChange={(e) => setTargetSave(e.target.value as typeof targetSave)}><option value="pending">{l('待目标掷骰', 'Awaiting target roll')}</option><option value="failed">{l('失败', 'Failed')}</option><option value="passed">{l('成功', 'Passed')}</option></select></label>
    </>}
    {ability === 'empty-body' && body === 'astral' && armorSpellIssue(character) && <p>{armorSpellIssue(character, zh)}</p>}
    {ability === 'diamond-soul' && <>
      {save !== 'death' && <SaveOptions character={character} save={save} zh={zh} value={saveDraft} onChange={setSaveDraft} reroll />}
      <select aria-label={l('金刚魂豁免', 'Diamond Soul save')} className={combatInput} value={save} onChange={(e) => { setSave(e.target.value as typeof save); setConfirmed(false); }}>{['str', 'dex', 'con', 'int', 'wis', 'cha', 'death'].map((key, i) => <option value={key} key={key}>{(zh ? ['力量', '敏捷', '体质', '智力', '感知', '魅力', '死亡豁免'] : ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA', 'Death save'])[i]}</option>)}</select>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />{l('使用实体骰', 'Use physical dice')}</label>
      {manual && <label className="block space-y-1"><span>{l('原始 d20 结果', 'Raw d20 result')}</span><input className={combatInput} type="number" min={1} max={20} value={raw} onChange={(e) => setRaw(e.target.value)} /></label>}
    </>}
    {ability === 'empty-body' && <select aria-label={l('空灵体用途', 'Empty Body use')} className={combatInput} value={body} onChange={(e) => { setBody(e.target.value as typeof body); setConfirmed(false); }}><option value="invisible">{l('隐形与抗性 · 4 气 · 1 分钟', 'Invisibility and resistance · 4 ki · 1 minute')}</option><option value="astral">{l('星界投射 · 8 气 · 仅自身', 'Astral Projection · 8 ki · self only')}</option></select>}
    {needsConfirm && <label className="flex min-h-11 items-center gap-2"><input className="shrink-0" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{confirmLabel}</span></label>}
    {waitingForAttack && <p>{l('先结束当前攻击动作，再使用疾风连击。', 'Finish the current Attack action before using Flurry of Blows.')}</p>}
    {bonusAction && (monk.bonusUsed || (combat.turnMode === 'tracked' && combat.classState.twoWeapon) || combat.classState.attacks.bonusUsed) && <p>{l('本回合已使用附赠动作。', 'A bonus action was used this turn.')}</p>}
    <button data-testid="resolve-class-action" className={combatPrimary} disabled={disabled} onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={(e) => { if (e.detail < 2) void resolution.run(selection); }}>{isSequence ? l(`准备 ${ability === 'flurry-of-blows' ? 2 : 1} 次徒手攻击`, `Prepare ${ability === 'flurry-of-blows' ? 2 : 1} unarmed strike(s)`) : l('使用并结算', 'Use & resolve')}</button>
    {sequence && unarmed && <div className="space-y-3">{sequence.strikes.map((strike, index) => <div key={`${sequence.id}:${index}`} data-testid={`monk-strike-${index}`} className="space-y-2 rounded-lg border border-[#c9c2b8] bg-[#f8f6f1] p-3"><h4 className="font-semibold">{l(`第 ${index + 1} 击`, `Strike ${index + 1}`)}{strike.damageId ? l(' · 已结算', ' · Resolved') : ''}</h4><WeaponActionControls action={unarmed} character={character} zh={zh} busy={busy} onAction={onAction} strike={{ ...strike, sequenceId: sequence.id, index }} /></div>)}</div>}
    {combat.history.find(r=>r.id===resolution.lastId)?.restoreBalanceId && <p data-testid="save-reroll-balance-receipt">{l('本次重掷保留恢复平衡：1d20加原修正；未再次消耗恢复平衡。','This reroll retained Restore Balance: 1d20 plus the original modifiers; no additional use spent.')}</p>}
    {event && <p role="status" className="text-[#355a50]">{zh ? event.summary : event.summaryEn}</p>}
    {resolution.error && <p role="alert" className="text-[#a81f2b]">{l('未结算，请检查条件与剩余气；角色已更新时请刷新。', 'Not resolved. Check conditions and ki; refresh if the character changed.')}</p>}
  </div>;
}

export function MonkEffectsPanel({ character, zh, busy, onAction }: Props) {
  const { classState: { monk } } = readCombatState(character.combat_state_json);
  const l = (cn: string, en: string) => zh ? cn : en;
  const resolution = useCombatResolution(character, busy, onAction);
  if (!monk.dodge && !monk.step && !monk.emptyBodyRounds && !monk.stuns.length) return null;
  return <section className="space-y-2 rounded-lg border border-[#bdcfc6] bg-[#f3f6f3] p-4 text-sm" data-testid="monk-effects"><h3 className="font-bold">{l('武僧效果', 'Monk effects')}</h3>
    {monk.dodge && <p>{l('闪避：可见攻击者具有劣势，敏捷豁免具有优势。至下一回合开始；失能或速度为 0 时失效。', 'Dodge: visible attackers have disadvantage; DEX saves have advantage. Until your next turn; lost if incapacitated or speed is 0.')}</p>}
    {monk.step && <p>{l(`本回合${monk.step === 'dash' ? '疾走' : '撤离'}；跳跃距离加倍。`, `${monk.step === 'dash' ? 'Dash' : 'Disengage'} this turn; double jump distance.`)}</p>}
    {monk.emptyBodyRounds > 0 && <p>{l(`空灵体：隐形，力场以外的伤害抗性；剩余 ${monk.emptyBodyRounds} 轮。`, `Empty Body: invisible, resistance to all damage except force; ${monk.emptyBodyRounds} rounds left.`)}</p>}
    {monk.stuns.map((stun) => <div key={stun.id} className="space-y-2 border-t border-[#bdcfc6] pt-2"><p><strong>{stun.target}</strong> · {l(`体质 DC ${stun.dc} · ${stun.save === 'pending' ? '待豁免' : '震慑'}`, `CON DC ${stun.dc} · ${stun.save === 'pending' ? 'Save pending' : 'Stunned'}`)}</p><p>{l('失败则持续至施术者下一回合结束；在目标角色卡应用状态。', 'On failure, lasts until the end of your next turn; apply the condition on the target sheet.')}</p>{stun.save === 'pending' && <div className="flex flex-wrap gap-2">{(['passed', 'failed'] as const).map((save) => <button key={save} className={combatButton} disabled={busy} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability: 'monk-stun-save', effectId: stun.id, save }); }}>{save === 'passed' ? l('目标豁免成功', 'Target saved') : l('目标豁免失败', 'Target failed save')}</button>)}</div>}</div>)}
    {resolution.error && <p role="alert">{l('更新未完成，请重试。', 'Update failed. Retry.')}</p>}
  </section>;
}
