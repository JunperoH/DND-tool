import { useId } from 'react';
import type { CharacterRecord, EquipmentSummary, CharacterAction } from '@/lib/api';
import { parseJson } from '@/engine/types';
import { equipmentEnhancement, readItemDetails } from '../../shared/magic-equipment';
import { inventoryItemKey } from '../../shared/inventory-identity';
import { itemSpellSaveDcEffect } from '../../shared/equipment-spell-dc';
import { druidEquipmentMode } from '../../shared/druid-equipment';
import { projectDruidCharacter } from '../../shared/druid-view';
import { EquipmentStats } from './EquipmentStats';

type Item = CharacterRecord['inventory'][number];
const button = 'min-h-11 rounded border border-border px-3 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40';
const rarityLabels: Record<string, [string, string]> = { common: ['普通', 'Common'], uncommon: ['非普通', 'Uncommon'], rare: ['珍稀', 'Rare'], 'very-rare': ['极珍稀', 'Very rare'], legendary: ['传说', 'Legendary'], artifact: ['神器', 'Artifact'], custom: ['DM 自定', 'DM defined'] };

/** Inventory and combat read the same saved item; opening details never writes to the character. */
export function InventoryItemInfo({ item, character, zh, busy, onAction, equipment, baseName, expanded, onExpandedChange }: {
  item: Item; character: CharacterRecord; zh: boolean; busy: boolean;
  onAction: (action: CharacterAction) => Promise<boolean>; equipment?: EquipmentSummary; baseName?: string;
  expanded: boolean; onExpandedChange: (expanded: boolean) => void;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const contentId = useId();
  const details = readItemDetails(item.item_details_json);
  const spellDc = itemSpellSaveDcEffect(character, item, Math.max(0, character.inventory.indexOf(item)));
  const bonus = equipmentEnhancement(item.equipment_id)?.bonus ?? 0;
  const mode = druidEquipmentMode(character, inventoryItemKey(item));
  const available = mode === 'retained';
  const view = available ? projectDruidCharacter(character) : character;
  const attack = view.derived?.snapshot.weaponAttacks.find(entry => entry.equipmentId === item.equipment_id && entry.isEquipped === !!item.is_equipped)
    ?? view.derived?.snapshot.weaponAttacks.find(entry => entry.equipmentId === item.equipment_id);
  const rule = { ...equipment, ...item, id: item.equipment_id ?? undefined };
  const fixedAc = parseJson<{ armorClass?: number }>(view.custom_overrides_json, {}).armorClass;
  const base = baseName || (zh ? item.name_zh || item.name_en : item.name_en || item.name_zh)?.replace(/\s*\+\d+$/, '');
  let calculation = l('说明记录；使用效果按 DM 裁定。', 'Reference record; effects are adjudicated by the DM.');
  if (!available) calculation = mode === 'merged' ? l('已融入形态，当前无法使用。', 'Merged into the form; unavailable.')
    : mode === 'dropped' ? l('物品在地上，需要先取回。', 'On the ground; retrieve before use.')
      : l('需确认此形态能够携带或使用。', 'Confirm this form can carry or use this item.');
  else if (['weapon', 'armor'].includes(item.category ?? '') && (view.derived_error || !view.derived)) calculation = l('规则计算暂不可用，显示已保存的装备数据。', 'Rules calculation is unavailable; showing saved item data.');
  else if (item.category === 'armor') calculation = !item.is_equipped ? l('未装备，当前不计入角色 AC。', 'Unequipped; not included in character AC.')
    : fixedAc !== undefined ? l('已装备；AC 已手动固定，以上为装备参考值。', 'Equipped; AC is manually fixed. Item values above are for reference.')
      : bonus ? l('已装备，参与自动 AC 计算；额外 AC 已计入。', 'Equipped; included in automatic AC calculation, including extra AC.')
        : l('已装备，按基础装备参与自动 AC 计算。', 'Equipped; base equipment values are included in automatic AC calculation.');
  else if (item.category === 'weapon') calculation = !item.is_equipped ? l('未装备，以上为参考攻击数据。', 'Unequipped; reference attack values are shown above.')
    : attack ? bonus ? l('基础攻击已计算；魔法加值已计入命中和伤害。', 'Base attack calculated; enhancement is included in attack and damage.')
      : l('基础攻击已计算；当前魔法加值为 0。', 'Base attack calculated; current enhancement is 0.')
      : l('基础攻击数据暂不可用。', 'Base attack data is currently unavailable.');
  const changeCharge = (delta: number) => {
    if (item.id && details.charges) void onAction({ type: 'updateInventory', itemId: item.id,
      itemDetails: { ...details, charges: { ...details.charges, current: details.charges.current + delta } } });
  };
  const stats = { equipment: rule, bonus, zh, attack, dexModifier: view.derived?.snapshot.abilityModifiers.dex, magical: details.magical };
  const rarity = details.rarity && rarityLabels[details.rarity];
  return <div className="space-y-2 text-sm">
    <p className="text-xs text-muted-foreground">{item.equipment_id ? l('基础装备：', 'Base equipment: ') + (base || l('名称暂不可用', 'Name unavailable')) : l('自定义物品 · 无基础装备', 'Custom item · no base equipment')}
      {' · '}{l('数量 ', 'Quantity ')}{item.quantity}{' · '}{l('单件重量 ', 'Unit weight ')}{item.custom_weight ?? item.weight ?? 0} lb{item.custom_weight != null ? l('（自定）', ' (custom)') : ''}</p>
    <EquipmentStats {...stats} compact />
    {(!spellDc || ['weapon', 'armor'].includes(item.category ?? '')) && <p data-testid="item-calculation-status" className="text-sm leading-5">{calculation}</p>}
    {spellDc && <p className="rounded border border-border bg-muted/40 px-3 py-2 text-sm" data-testid="item-spell-save-dc">
      <strong>{l('法术豁免 DC', 'Spell save DC')} +{spellDc.bonus}</strong>{' · '}{
        spellDc.status === 'active' ? l('已计入', 'Applied') : spellDc.status === 'unequipped' ? l('未装备，未计入', 'Unequipped; not applied')
          : spellDc.status === 'unattuned' ? l('待同调，未计入', 'Not attuned; not applied') : l('当前不可用，未计入', 'Unavailable; not applied')
      }</p>}
    {details.requiresAttunement && <p className="text-xs text-muted-foreground" data-testid="item-attunement-status">{details.attuned ? l('已同调', 'Attuned') : l('待同调', 'Attunement pending')}</p>}
    {item.notes && <div className="rounded border-l-2 border-border pl-3" data-testid="inventory-saved-effects"><p className="text-xs text-muted-foreground">{l('DM 说明 · 已保存 · 按文字处理', 'DM notes · saved · reference text')}</p><p className="mt-1 line-clamp-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{item.notes}</p></div>}
    {details.charges && <div className="flex flex-wrap items-center gap-2" data-testid={'item-charges-' + item.id}>
      <strong className="tabular-nums">{l('充能', 'Charges')} {details.charges.current} / {details.charges.max}</strong>
      <button className={button} disabled={busy || !available || !item.id || details.charges.current < 1} onClick={() => changeCharge(-1)}>{l('使用 1 次', 'Use 1')}</button>
      <button className={button} disabled={busy || !item.id || details.charges.current >= details.charges.max} onClick={() => changeCharge(1)}>{l('恢复 1 次', 'Restore 1')}</button>
      {details.charges.current === 0 && <span className="text-xs text-muted-foreground">{l('充能已用完', 'No charges remaining')}</span>}
    </div>}
    <button type="button" data-testid="item-details-toggle" aria-expanded={expanded} aria-controls={contentId} className={button} onClick={() => onExpandedChange(!expanded)}>{expanded ? l('收起完整数据与效果', 'Collapse full data and effects') : l('展开完整数据与效果', 'Expand full data and effects')}</button>
    <div id={contentId} hidden={!expanded} className="space-y-3 border-t border-border pt-3" data-testid="item-full-details">
      <EquipmentStats {...stats} />
      <p className="text-xs text-muted-foreground">{l('魔法物品：', 'Magical: ')}{details.magical || bonus ? l('是', 'Yes') : l('未标记', 'Not marked')}{' · '}{l('稀有度：', 'Rarity: ')}{rarity ? l(...rarity) : l('未指定', 'Unspecified')}</p>
      <div data-testid="inventory-full-effects"><p className="font-medium">{l('完整 DM 说明（已保存）', 'Full DM notes (saved)')}</p><p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{item.notes || l('未填写额外效果', 'No extra effects recorded')}</p></div>
      {details.charges?.recharge && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{l('充能恢复：', 'Recharge: ')}{details.charges.recharge}</p>}
    </div>
  </div>;
}
