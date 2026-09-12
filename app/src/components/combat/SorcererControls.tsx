import {CavalcadeControls} from './CavalcadeControls';
import {TranceOrderControls} from './TranceOrderControls';
import {RestoreBalanceControls} from './RestoreBalanceControls';
import {BastionLawControls} from './BastionLawControls';
import {WarpingImplosionControls} from './WarpingImplosionControls';
import {RevelationFleshControls} from './RevelationFleshControls';
import {TelepathicSpeechControls} from './TelepathicSpeechControls';
import {WildSurgeControls} from './WildSurgeControls';
import {TidesControls} from './TidesControls';
import {BendLuckControls} from './BendLuckControls';
import {ShadowTransformControls} from './ShadowTransformControls';
import {HoundControls} from './HoundControls';
import {WindSoulControls} from './WindSoulControls';
import {StormFuryControls} from './StormFuryControls';
import {StormGuideControls} from './StormGuideControls';
import {DraconicPresence} from './DraconicPresence';
import {armorEffects} from '../../../shared/armor-rules';
import { useRef, useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { divineFlightSpeed,dragonFlightSpeed } from '../../../shared/sorcerer-movement';
import { cannotAct } from '../../../shared/conditions';
import { parseCombatJson } from '../../../shared/combat-character';
import { CREATE_SLOT_COSTS, SORCERY_POINTS, UNEARTHLY_RECOVERY, sorceryBonusUsed, type SorcererAbility } from '../../../shared/sorcerer-combat';
import { combatSlots, combatSlotLabel, combatSlotPool } from '../../lib/combat-costs';
import { useCombatResolution } from './useCombatResolution';
import { combatButton, combatInput, combatPrimary } from './styles';

type Props = { character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
export function SorcererControls({ ability, ...props }: Props & { ability: SorcererAbility }) {
  const { character, zh, busy, onAction } = props, l = (cn: string, en: string) => zh ? cn : en;
  const combat = readCombatState(character.combat_state_json), resource = parseCombatJson<Record<string, { used: number; max: number }>>(character.feature_resources_json, {})[SORCERY_POINTS];
  const remaining = Math.max(0, (resource?.max ?? 0) - (resource?.used ?? 0));
  const [armorConsent,setArmorConsent]=useState<string[]>([]),[clothing,setClothing]=useState<''|'adapted'|'damage-accepted'>('');
  const armor=armorEffects(character).worn.filter(item=>item.kind!=='shield');
  const armorReady=armorConsent.length===armor.length&&armor.every(item=>armorConsent.includes(item.key));
  const dragonManifested=!!combat.classState.sorcerer.dragonWings;
  const [level, setLevel] = useState(1), [slotId, setSlotId] = useState(''), [overflow, setOverflow] = useState(false);
  const slots = combatSlots(character, 1), slot = slots.find((entry) => entry.id === (slotId || (slots.length === 1 ? slots[0].id : '')));
  const gain = Math.min(resource?.used ?? 0, slot?.level ?? 0), lost = (slot?.level ?? 0) - gain;
  const resolution = useCombatResolution(character, busy, onAction);
  const blocked = busy || cannotAct(character, combat) || (character.current_hp ?? 0) <= 0 || !combat.classState.ownTurn || sorceryBonusUsed(combat);
  const event = combat.classState.events.find((entry) => entry.id === resolution.lastId);
  const recovery = parseCombatJson<Record<string, { used: number; max: number }>>(character.feature_resources_json, {})[UNEARTHLY_RECOVERY];
  const recoveryReady = !!recovery && recovery.used < recovery.max;
  const belowHalf = (character.current_hp ?? 0) * 2 < (character.max_hp ?? 0);
  return <div className="min-w-0 space-y-2 text-sm" data-testid={`sorcerer-${ability}`}>
    {!['telepathic-speech','wild-magic-surge','tides-of-chaos','shadow-walk','wind-soul','storm-fury','storm-guide','dragon-wings','unearthly-recovery', 'otherworldly-wings'].includes(ability) && <p className="font-semibold" data-testid="sorcery-points-status">{l(`术法点 ${remaining} / ${resource?.max ?? 0}`, `Sorcery points ${remaining} / ${resource?.max ?? 0}`)}</p>}
    {ability === 'clockwork-cavalcade' ? <CavalcadeControls {...props}/> : ability === 'trance-of-order' ? <TranceOrderControls {...props}/> : ability === 'restore-balance' ? <RestoreBalanceControls {...props}/> : ability === 'bastion-of-law' ? <BastionLawControls {...props}/> : ability === 'warping-implosion' ? <WarpingImplosionControls {...props}/> : ability === 'revelation-in-flesh' ? <RevelationFleshControls {...props}/> : ability === 'telepathic-speech' ? <TelepathicSpeechControls {...props}/> : ability === 'wild-magic-surge' ? <WildSurgeControls {...props}/> : ability === 'tides-of-chaos' ? <TidesControls {...props}/> : ability === 'bend-luck' ? <BendLuckControls {...props}/> : ability === 'shadow-walk' || ability === 'umbral-form' ? <ShadowTransformControls {...props} ability={ability}/> : ability === 'hound-of-ill-omen' ? <HoundControls {...props}/> : ability === 'wind-soul' ? <WindSoulControls {...props}/> : ability === 'storm-fury' ? <StormFuryControls {...props}/> : ability === 'storm-guide' ? <StormGuideControls {...props}/> : ability === 'draconic-presence' ? <DraconicPresence {...props}/> : ability === 'font-of-magic' ? <p>{l('上限按术士等级计算；长休恢复全部。灵活施法行可直接创造或转换法术位。', 'The maximum follows your sorcerer level; a long rest restores all points. Use the Flexible Casting rows to create or convert slots.')}</p>
      : ability === 'sorcerous-restoration' ? <p>{l(`完成短休时自动恢复最多 4 点，不超过上限；当前可恢复 ${Math.min(4, resource?.used ?? 0)} 点。`, `Completing a short rest automatically restores up to 4 spent points, capped at your maximum; currently ${Math.min(4, resource?.used ?? 0)} points.`)}</p>
      : ability === 'dragon-wings' ? <>
        <p>{l('附赠动作展开或收起；飞行速度等于当前速度。翅膀持续到主动收起，失能不会自动使其消失。','Manifest or dismiss as a bonus action; flying speed equals current speed. Wings persist until dismissed, including through incapacitation.')}</p>
        <p data-testid="dragon-flight-status">{dragonManifested?l(`已展开 · 飞行 ${dragonFlightSpeed(character,combat)??0} 尺`,`Manifested · fly ${dragonFlightSpeed(character,combat)??0} ft`):l('已收起','Dismissed')}</p>
        {!dragonManifested&&<>
          {!!armor.length&&<label className="flex min-h-11 items-center gap-2"><input data-testid="dragon-armor-ready" type="checkbox" checked={armorReady} onChange={e=>setArmorConsent(e.target.checked?armor.map(item=>item.key):[])}/>{l('确认所穿护甲已为龙翼留出空间：','All worn armor accommodates the wings: ')}{armor.map(item=>zh?item.name:item.nameEn).join(', ')}</label>}
          <label className="block">{l('衣物处理','Clothing')}<select data-testid="dragon-clothing" className={combatInput} value={clothing} onChange={e=>setClothing(e.target.value as typeof clothing)}><option value="">{l('确认衣物情况','Confirm clothing')}</option><option value="adapted">{l('衣物已适配，或没有阻挡的衣物','Clothing accommodates wings, or nothing obstructs them')}</option><option value="damage-accepted">{l('接受未适配衣物可能损坏，按桌面裁定记录','Accept possible damage to unadapted clothing; resolve at the table')}</option></select></label>
        </>}
        <button data-testid="dragon-wings" className={combatPrimary} disabled={blocked||(!dragonManifested&&(!clothing||(!!armor.length&&!armorReady)))} onClick={e=>{if(e.detail<2)void resolution.run({ability,manifest:!dragonManifested,bonusAvailable:true,armorKeys:!dragonManifested?armor.map(item=>item.key):[],clothing:clothing||undefined});}}>{dragonManifested?l('收起龙翼 · 附赠动作','Dismiss dragon wings · bonus action'):l('展开龙翼 · 附赠动作','Manifest dragon wings · bonus action')}</button>
        <p>{l('龙翼不提供悬浮；在空中倒地或速度归零时，按飞行规则处理坠落。','Dragon Wings do not grant hover; resolve falling when knocked prone or when speed becomes zero while airborne.')}</p>
      </>
      : ability === 'otherworldly-wings' ? <>
        <p>{l('以附赠动作展开或收起光谱羽翼，获得 30 尺飞行速度。失能或死亡时羽翼消失。', 'Manifest or dismiss spectral wings as a bonus action, granting a flying speed of 30 ft. Incapacitation or death ends the wings.')}</p>
        <p data-testid="divine-flight-status">{combat.classState.sorcerer.wings ? l(`已展开 · 飞行 ${divineFlightSpeed(character, combat) ?? 0} 尺`, `Manifested · fly ${divineFlightSpeed(character, combat) ?? 0} ft`) : l('已收起', 'Dismissed')}</p>
        {combat.classState.sorcerer.wings && <p>{l('羽翼外观：', 'Appearance: ')}{({ eagle: l('鹰翼', 'Eagle wings'), bat: l('蝠翼', 'Bat wings'), dragonfly: l('蜻蜓翼', 'Dragonfly wings'), spectral: l('光谱羽翼（未确定神圣亲和）', 'Spectral wings (affinity not determined)') })[combat.classState.sorcerer.wings.appearance]}</p>}
        <button className={combatPrimary} data-testid="otherworldly-wings" disabled={blocked} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability, manifest: !combat.classState.sorcerer.wings, bonusAvailable: true }); }}>{combat.classState.sorcerer.wings ? l('收起羽翼 · 附赠动作', 'Dismiss wings · bonus action') : l('展开羽翼 · 附赠动作', 'Manifest wings · bonus action')}</button>
        {blocked && <p role="status">{l('需要自己的回合、清醒及可用附赠动作。', 'Requires your own turn, consciousness and an available bonus action.')}</p>}
      </>
      : ability === 'unearthly-recovery' ? <>
        <p>{l('生命值不足上限一半时，以附赠动作恢复上限一半的生命值（向下取整）。每长休一次。', 'When below half your maximum HP, use a bonus action to regain half your maximum HP (rounded down). Once per long rest.')}</p>
        <button className={combatPrimary} data-testid="unearthly-recovery" disabled={blocked || !belowHalf || !recoveryReady} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability, bonusAvailable: true }); }}>{l(`恢复 ${Math.floor((character.max_hp ?? 0) / 2)} 生命值`, `Regain ${Math.floor((character.max_hp ?? 0) / 2)} HP`)}</button>
        <p role="status">{!recoveryReady ? l('本次已使用；长休后恢复。', 'Already used; recharges after a long rest.') : !belowHalf ? l('当前生命值须低于上限的一半。', 'Current HP must be below half your maximum.') : blocked ? l('需要自己的回合及可用附赠动作。', 'Requires your own turn and an available bonus action.') : l('可使用 1 次。', 'One use available.')}</p>
      </>
      : <>
        <p>{l('附赠动作 · 仅自己的回合', 'Bonus action · on your own turn')}</p>
        {ability === 'create-spell-slot' ? <>
          <label className="block space-y-1"><span>{l('创造法术位环级', 'Created slot level')}</span><select className={combatInput} aria-label={l('创造法术位环级', 'Created slot level')} value={level} onChange={(e) => setLevel(Number(e.target.value))}>{CREATE_SLOT_COSTS.map((cost, i) => <option key={i} value={i + 1}>{l(`${i + 1} 环 · ${cost} 术法点`, `Level ${i + 1} · ${cost} sorcery points`)}</option>)}</select></label>
          <p>{l('新法术位单独计数，可用于升环施法或其他合格能力；短休保留，长休消失。', 'The new slot is tracked separately and can upcast spells or pay for eligible abilities. It persists through short rests and vanishes on a long rest.')}</p>
          <button className={combatPrimary} data-testid="create-spell-slot" disabled={blocked || remaining < CREATE_SLOT_COSTS[level - 1]} onClick={(e) => { if (e.detail < 2) void resolution.run({ ability, level, bonusAvailable: true }); }}>{l(`花费 ${CREATE_SLOT_COSTS[level - 1]} 点 · 创造 1 个 ${level} 环位`, `Spend ${CREATE_SLOT_COSTS[level - 1]} points · create one level ${level} slot`)}</button>
        </> : <>
          <label className="block space-y-1"><span>{l('转换的法术位', 'Slot to convert')}</span><select className={combatInput} aria-label={l('转换的法术位', 'Slot to convert')} value={slot?.id ?? ''} onChange={(e) => { setSlotId(e.target.value); setOverflow(false); }}><option value="">{l('选择资源池与环级', 'Choose pool and level')}</option>{slots.map((entry) => <option key={entry.id} value={entry.id} disabled={!entry.remaining}>{combatSlotLabel(entry, zh)} · {l(`${entry.level} 环`, `Level ${entry.level}`)} · {entry.remaining}/{entry.total}</option>)}</select></label>
          {slot && <p>{!slot.remaining ? l('所选法术位已耗尽，请选择其他法术位。', 'The selected slot pool is exhausted; choose another slot.') : !gain ? l('术法点已满。', 'Sorcery points are full.') : l(`消耗 1 个法术位，恢复 ${gain} 术法点。`, `Spend one slot to restore ${gain} sorcery points.`)}</p>}
          {!!slot?.remaining && lost > 0 && gain > 0 && <label className="flex min-h-11 items-start gap-2"><input type="checkbox" className="mt-1 shrink-0" checked={overflow} onChange={(e) => setOverflow(e.target.checked)} /><span>{l(`确认舍弃超过术法点上限的 ${lost} 点`, `Confirm losing ${lost} points that exceed the sorcery point maximum`)}</span></label>}
          <button className={combatPrimary} data-testid="convert-spell-slot" disabled={blocked || !slot?.remaining || !gain || (lost > 0 && !overflow)} onClick={(e) => { if (e.detail < 2 && slot) void resolution.run({ ability, pool: combatSlotPool(slot), level: slot.level, bonusAvailable: true, allowOverflow: overflow }).then((ok) => { if (ok) setOverflow(false); }); }}>{l(`转换法术位 · 恢复 ${gain} 点`, `Convert slot · restore ${gain} points`)}</button>
        </>}
        {sorceryBonusUsed(combat) && <p role="status">{l('本回合附赠动作已使用。', 'Your bonus action was already used this turn.')}</p>}
        {!combat.classState.ownTurn && <p>{l('等待自己的回合开始。', 'Wait until your own turn starts.')}</p>}
      </>}
    {event && <p role="status" className="rounded-md border border-[#b9ccc5] bg-[#edf3ef] p-3">{zh ? event.summary : event.summaryEn}</p>}
    {resolution.error && <p role="alert" className="text-[#a81f2b]">{l('请检查剩余资源、回合及附赠动作；失败不会扣费。', 'Check resources, turn and bonus action; failed resolutions spend nothing.')}</p>}
  </div>;
}

/** Created slots remain visible even if the feature or class is later removed. */
export function CreatedSpellSlots({ character, zh, busy, onAction }: Props) {
  const slots = readCombatState(character.combat_state_json).classState.sorcerer.createdSlots;
  const lock = useRef(false), [error, setError] = useState(false), l = (cn: string, en: string) => zh ? cn : en;
  if (!slots.some((slot) => slot.total)) return null;
  async function change(type: 'spendSpellSlot' | 'returnSpellSlot', level: number) {
    if (busy || lock.current) return;
    lock.current = true; setError(false);
    try { if (!await onAction({ type, pool: 'created', level })) setError(true); } catch { setError(true); } finally { lock.current = false; }
  }
  return <div className="space-y-2 text-sm" data-testid="created-spell-slots">
    <p className="font-semibold">{l('临时创造法术位', 'Created spell slots')}</p><p className="text-xs">{l('短休保留，长休消失。', 'Persist through short rests; vanish on a long rest.')}</p>
    {slots.map((slot, i) => slot.total > 0 && <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#b9ccc5] bg-[#edf3ef] p-3">
      <span>{l(`${i + 1} 环`, `Level ${i + 1}`)} · <strong data-testid={`created-remaining-${i + 1}`}>{slot.total - slot.used} / {slot.total}</strong></span>
      <div className="flex flex-wrap gap-2"><button className={combatButton} data-testid={`spend-created-${i + 1}`} disabled={busy || slot.used >= slot.total} onClick={(e) => { if (e.detail < 2) void change('spendSpellSlot', i + 1); }}>{l('使用', 'Use')}</button><button className={combatButton} data-testid={`return-created-${i + 1}`} disabled={busy || !slot.used || character.life_status === 'dead'} onClick={(e) => { if (e.detail < 2) void change('returnSpellSlot', i + 1); }}>{l('返还', 'Return')}</button></div>
    </div>)}
    {error && <p role="alert">{l('法术位未更新，请刷新后重试。', 'Slot update failed; refresh and retry.')}</p>}
  </div>;
}
