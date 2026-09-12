import type { CharacterRecord } from '../../../shared/character-document';
import { artificerFocusOptions } from '../../../shared/artificer-focus';
import { inventoryItemKey, inventoryItemLabel } from '../../../shared/inventory-identity';
import { formEquipmentMode } from '../../../shared/druid-equipment-state';
import { readCombatState } from '../../../shared/combat';
import type { useArtificerFocus } from './useArtificerFocus';
import { combatInput } from './styles';
export function ArtificerFocusControls({character, draft, zh, busy, ritual = false}: {character: CharacterRecord; draft: ReturnType<typeof useArtificerFocus>; zh: boolean; busy: boolean; ritual?: boolean}) {
  if (!draft.required) return null;
  const l = (cn: string, en: string) => zh ? cn : en, options = artificerFocusOptions(character), combat = readCombatState(character.combat_state_json);
  const items = character.inventory.filter(item => item.quantity > 0 && formEquipmentMode(combat.classState.druid, inventoryItemKey(item)) === 'retained');
  return <div data-testid="artificer-focus" className="min-w-0 space-y-2 rounded border border-border p-2 text-sm">
    <label className="block">{l('奇械师法器', 'Artificer focus')}<select data-testid="artificer-focus-item" className={combatInput} disabled={busy} value={draft.itemKey} onChange={e => {draft.setItemKey(e.target.value); draft.setHeld(false);}}><option value="">{l('选择熟练工具或自己的注法物品', 'Choose proficient tools or your infused item')}</option>{options.map(item => <option key={item.itemKey} value={item.itemKey}>{zh ? item.name : item.nameEn} · {item.kind === 'arcane-armor' ? l('穿着的奥术护甲', 'Worn Arcane Armor') : item.kind === 'infusion' ? l('自己的注法', 'Your infusion') : l('熟练工具', 'Proficient tools')}</option>)}</select></label>
    {!options.length && <p>{l('暂无可用法器。将持有的工具放入背包，并记录具体工具熟练；借来的工具也可登记。普通奥术法器或魔法工艺物件不能替代。', 'No eligible focus. Add held tools to inventory and record the specific proficiency; borrowed tools can be listed too. Ordinary arcane foci and Magical Tinkering objects do not qualify.')}</p>}
    <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="artificer-focus-held" type="checkbox" disabled={busy} checked={draft.held} onChange={e => draft.setHeld(e.target.checked)}/><span>{draft.wornArmor ? l('我正穿着此奥术护甲，以它作为本次奇械师施法法器；姿势和额外材料仍需满足。', 'I wear this Arcane Armor as my artificer focus; somatic and additional material requirements still apply.') : l('我正手持这个法器。本次奇械师法术包含材料成分，精妙法术也不能省略法器。', 'I hold this focus. This artificer spell has a material component; Subtle Spell does not remove the focus requirement.')}</span></label>
    {draft.requirement && <div data-testid="artificer-materials" className="space-y-2">
      <p className="break-words">{l('法器不能代替下列有价或消耗材料：', 'The focus cannot replace these priced or consumed materials:')} {zh ? draft.requirement.requirementZh : draft.requirement.requirement}</p>
      <p>{draft.requirement.consumed ? ritual ? l('开始时绑定材料，完成时自动扣除；若施法过程中已实际消耗，可提前记录，中断不返还。', 'Bind materials at the start; completion deducts them. Earlier actual consumption can be recorded and is not refunded on interruption.') : l('成功施放时从背包扣除所选数量；失败不扣。', 'A successful cast removes the selected quantities; failures do not.') : l('核对并保留这些材料，不消耗数量。', 'Verify and retain these materials; quantities are not consumed.')}</p>
      {items.map(item => {const key = inventoryItemKey(item), selected = Object.hasOwn(draft.materials, key); return <div key={key} className="flex flex-wrap items-center gap-2"><label className="flex min-h-11 min-w-0 flex-1 items-center gap-2"><input data-testid="focus-material-select" type="checkbox" checked={selected} disabled={busy} onChange={e => draft.setMaterials(previous => {const next = {...previous}; if (e.target.checked) next[key] = '1'; else delete next[key]; return next;})}/><span className="break-words">{inventoryItemLabel(character.inventory, key, zh)} ×{item.quantity}</span></label>{selected && <input data-testid="focus-material-quantity" aria-label={l('材料数量', 'Material quantity')} className={`${combatInput} max-w-24`} type="number" min="1" max={item.quantity} disabled={busy} value={draft.materials[key]} onChange={e => draft.setMaterials(previous => ({...previous, [key]: e.target.value}))}/>}</div>;})}
      <label className="flex min-h-11 items-start gap-2 py-2"><input data-testid="focus-material-confirm" type="checkbox" disabled={busy} checked={draft.confirmed} onChange={e => draft.setConfirmed(e.target.checked)}/><span>{l('确认所选材料满足原文的品种、数量、价值与使用方式；按背包条目的实际单位扣除。', 'The selected items meet the stated kind, amount, value and handling requirements; quantities use the inventory entries’ actual units.')}</span></label>
    </div>}
  </div>;
}

export function ArtificerCastReceipt({character, spellId, zh}: {character: CharacterRecord; spellId: string; zh: boolean}) {
  const cast = readCombatState(character.combat_state_json).classState.spellCasts.find(c => c.spellId === spellId);
  const focus = cast?.artificerFocus;
  if (!focus) return null;
  return <div data-testid="artificer-focus-receipt" className="min-w-0 space-y-1 rounded border border-border p-2 text-sm">
    <p className="break-words">{focus.kind === 'arcane-armor' ? zh ? '本次穿戴法器' : 'Focus worn for this cast' : zh ? '本次手持法器' : 'Focus held for this cast'} · {zh ? focus.name : focus.nameEn}</p>
    <p>{zh ? '材料成分 M 已包含；法器本身不按施法次数消耗。' : 'Material component M included; casting does not expend the focus.'}</p>
    {focus.materials && <><p className="break-words">{zh ? focus.materials.requirementZh : focus.materials.requirement}</p><p>{focus.materials.consumed ? zh ? '本次已消耗' : 'Consumed for this cast' : zh ? '已核对，材料保留' : 'Verified; materials retained'}: {focus.materials.items.map(i => `${zh ? i.name : i.nameEn} ×${i.quantity}`).join(' · ')}</p></>}
  </div>;
}
