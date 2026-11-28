import { useState } from 'react';
import type { CharacterRecord } from '../../../shared/character-document';
import type { CharacterAction } from '../../../shared/character-action';
import { readCombatState } from '../../../shared/combat';
import { WINDING_BOOTS, HELM_AWARENESS, attunementCapacity } from '../../../shared/infusion-attunement';
import { useCombatResolution } from './useCombatResolution';
import { combatInput, combatButton, combatPrimary } from './styles';
type Props = {character: CharacterRecord; zh: boolean; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean>};
const openRest = () => {const node = document.getElementById('character-rest'); const details = node?.closest('details'); if (details) details.open = true; node?.scrollIntoView({block: 'center'});};
export function InfusionAttunementControls({character, zh, busy, onAction, kind = WINDING_BOOTS, onOpenRest = openRest}: Props & {
  kind?: typeof WINDING_BOOTS | typeof HELM_AWARENESS;
  onOpenRest?: () => void;
}) {
  const l = (cn: string, en: string) => zh ? cn : en, state = readCombatState(character.combat_state_json).classState.artificer.infusions, a = state.attunement;
  const item = state.items.find(i => i.kind === kind), attuned = item && a.bonds.some(b => b.infusionId === item.id), resolution = useCombatResolution(character, busy, onAction);
  const [otherItems, setOtherItems] = useState(a.otherItems.join('\n')), [focused, setFocused] = useState(false), [reason, setReason] = useState<'released' | 'distance' | 'other-creature'>('released'), [ended, setEnded] = useState(false);
  const prefix = kind === WINDING_BOOTS ? 'boots' : 'helm';
  if (!item) return null;
  const rest = a.rest && a.rest.eligible.includes(item.id) ? a.rest : null;
  const declaredItems = otherItems.split('\n').map(s => s.trim()).filter(Boolean), full = a.bonds.length + declaredItems.length >= attunementCapacity(character);
  return <div data-testid={`${prefix}-attunement`} className="space-y-2 rounded border border-border p-3">
    <strong data-testid={`${prefix}-attunement-status`}>{attuned ? l('已调谐', 'Attuned') : l('尚未调谐', 'Not attuned')}</strong>
    <p>{l('已登记调谐名额', 'Recorded attunement slots')}: {a.bonds.length + a.otherItems.length}/{attunementCapacity(character)}</p>
    {a.otherItems.length > 0 && <p>{l('其他已登记物品：', 'Other recorded items: ')}{a.otherItems.join('、')}</p>}
    {!rest && <button type="button" className={combatButton} onClick={onOpenRest}>{kind === WINDING_BOOTS ? l('前往短休，专注于这双靴子', 'Open a short rest focused on these boots') : l('前往短休，专注于头盔', 'Open a short rest focused on the helmet')}</button>}
    {!attuned ? <>
      <label className="block">{l('其他已经调谐的物品（不含本页注法，每行一件）', 'Other already-attuned items (excluding tracked infusions, one per line)')}<textarea data-testid={`${prefix}-other-attuned`} className={combatInput} value={otherItems} onChange={e => setOtherItems(e.target.value)} disabled={busy}/></label>
      <label className="flex min-h-11 items-center gap-2"><input data-testid={`${prefix}-focus-rest`} type="checkbox" checked={focused} disabled={busy || !rest} onChange={e => setFocused(e.target.checked)}/>{l('本次完整短休专注并接触此物品，未用于辨识或调谐其他物品', 'This entire short rest focused on and touched this item, without identifying or attuning another item')}</label>
      {full && <p>{l('调谐名额已满，请先核对或解除已有调谐。', 'Attunement slots are full; review or end an existing attunement first.')}</p>}
      <button data-testid={`${prefix}-attune`} className={combatPrimary} disabled={busy || !rest || !focused || full} onClick={e => {if (e.detail < 2 && rest) void resolution.run({ability: 'attune-infusion', infusionId: item.id, restId: rest.id, focusedOnItem: true, otherAttunedItems: declaredItems});}}>{l('完成短休调谐', 'Complete short-rest attunement')}</button>
    </> : <>
      <label className="block">{l('解除调谐原因', 'Reason to end attunement')}<select data-testid={`${prefix}-end-reason`} className={combatInput} value={reason} disabled={busy} onChange={e => {setReason(e.target.value as typeof reason); setEnded(false);}}><option value="released">{l('短休主动解除', 'Voluntary short-rest release')}</option><option value="distance">{l('距离超限至少24小时', 'Distance limit for 24 hours')}</option><option value="other-creature">{l('他人已调谐', 'Attuned by someone else')}</option></select></label>
      <p data-testid={`${prefix}-end-description`}>{reason === 'released' ? l('已另行完成一次完整短休，专注于这件物品以主动解除调谐。', 'Completed another entire short rest focused on this item to voluntarily end attunement.') : reason === 'distance' ? l('这件物品与你相距超过100尺，且持续至少24小时。', 'This item has been more than 100 ft away from you for at least 24 hours.') : l('另一生物已经完成对这件物品的调谐。', 'Another creature has completed attunement to this item.')}</p>
      <label className="flex min-h-11 items-center gap-2"><input data-testid={`${prefix}-end-confirm`} type="checkbox" checked={ended} disabled={busy} onChange={e => setEnded(e.target.checked)}/>{l('确认上述情况已实际发生', 'Confirm this has actually happened')}</label>
      <button data-testid={`${prefix}-end-attunement`} className={combatButton} disabled={busy || !ended || (reason === 'released' && !rest)} onClick={e => {if (e.detail < 2) void resolution.run({ability: 'end-infusion-attunement', infusionId: item.id, reason, confirmed: true, restId: rest?.id});}}>{l('记录解除调谐', 'Record attunement ending')}</button>
    </>}
    {resolution.error && <p role="alert">{l('未保存：请核对可用调谐名额、短休凭据和物品是否可接触。', 'Not saved: check free attunement slots, the short rest and physical access to the item.')}</p>}
  </div>;
}
