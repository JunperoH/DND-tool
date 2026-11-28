import { ArmorNotice } from './combat/ArmorNotice';
import { equipmentSlot } from '../../shared/equipment-slot';
import { EquipmentStats } from './EquipmentStats';
import { InventoryItemInfo } from './InventoryItemInfo';
import { druidEquipmentMode } from '../../shared/druid-equipment';
import { inventoryItemKey, inventoryItemLabel } from '../../shared/inventory-identity';
import { baseEquipmentId, enhancedEquipmentId, equipmentEnhancement, matchesEquipmentSearch, MAX_SPELL_SAVE_DC_BONUS, readItemDetails, type InventoryItemDetails } from '../../shared/magic-equipment';
import { DruidEquipmentRecords } from './combat/DruidEquipmentControls';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { api, type EquipmentSummary, type CharacterRecord, type CharacterAction } from '@/lib/api';
import { isExpansionRuleSource } from '@/lib/source-labels';

type Props = { character: CharacterRecord; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
type InventoryItem = CharacterRecord['inventory'][number];
type ItemValues = { equipmentId: string | null; customName: string | null; customWeight: number | null; quantity: number; notes: string; itemDetails: InventoryItemDetails };
const field = 'min-h-11 rounded border border-border bg-background px-2 py-1 text-sm';
const button = 'min-h-11 rounded border border-border px-3 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40';
function number(value: string, integer = false): number | null {
  const parsed = Number(value);
  return value.trim() !== '' && Number.isFinite(parsed) && parsed >= 0 && (!integer || Number.isSafeInteger(parsed)) ? parsed : null;
}
function useLabels() {
  const { t, i18n } = useTranslation();
  const zh = i18n.resolvedLanguage?.startsWith('zh') ?? true;
  return { t, zh, label: (cn: string, en: string) => zh ? cn : en };
}
const rarities = [
  ['common', '普通', 'Common'], ['uncommon', '非普通', 'Uncommon'], ['rare', '珍稀', 'Rare'],
  ['very-rare', '极珍稀', 'Very rare'], ['legendary', '传说', 'Legendary'], ['artifact', '神器', 'Artifact'], ['custom', 'DM 自定', 'DM defined'],
] as const;

function ItemEditor({ item, items, character, busy, onSave, onCancel }: {
  item?: InventoryItem; items: EquipmentSummary[]; character?: CharacterRecord; busy: boolean;
  onSave: (values: ItemValues) => Promise<void>; onCancel?: () => void;
}) {
  const { t, zh, label } = useLabels();
  const original = readItemDetails(item?.item_details_json);
  const [mode, setMode] = useState<'custom' | 'rules'>(item?.equipment_id ? 'rules' : 'custom');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(item?.equipment_id ?? '');
  const [name, setName] = useState(item?.custom_name ?? '');
  const [quantity, setQuantity] = useState(String(item?.quantity ?? 1));
  const [weight, setWeight] = useState(item?.custom_weight == null ? '' : String(item.custom_weight));
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [bonus, setBonus] = useState(String(equipmentEnhancement(item?.equipment_id)?.bonus ?? 0));
  const [spellSaveDc, setSpellSaveDc] = useState(String(original.spellSaveDcBonus ?? ''));
  const [magical, setMagical] = useState(original.magical ?? !!equipmentEnhancement(item?.equipment_id));
  const [rarity, setRarity] = useState(original.rarity ?? '');
  const [requiresAttunement, setRequiresAttunement] = useState(original.requiresAttunement ?? false);
  const [attuned, setAttuned] = useState(original.attuned ?? false);
  const [chargeMax, setChargeMax] = useState(original.charges ? String(original.charges.max) : '');
  const [chargeCurrent, setChargeCurrent] = useState(original.charges ? String(original.charges.current) : '');
  const [recharge, setRecharge] = useState(original.charges?.recharge ?? '');
  const selectedItem = items.find(entry => entry.id === selected) ?? (selected && item?.equipment_id === selected ? { ...item, id: selected } : undefined);
  const baseId = equipmentEnhancement(selected)?.baseId ?? selected;
  const canEnhance = selectedItem && ['weapon', 'armor'].includes(selectedItem.category ?? '');
  const preview = selectedItem ? { ...selectedItem, id: enhancedEquipmentId(baseId, Number(bonus) || 0),
    armor_class: selectedItem.category === 'armor' && selectedItem.armor_class != null
      ? selectedItem.armor_class - (equipmentEnhancement(selected)?.bonus ?? 0) + (Number(bonus) || 0) : selectedItem.armor_class } : undefined;
  const matches = items.filter(entry => matchesEquipmentSearch(entry, query));
  const quantityValue = number(quantity, true);
  const bonusValue = number(bonus, true);
  const spellSaveDcValue = spellSaveDc === '' ? 0 : number(spellSaveDc, true);
  const chargesValid = chargeMax === '' || (number(chargeMax, true) !== null && Number(chargeMax) > 0 && Number(chargeMax) <= 10000
    && number(chargeCurrent, true) !== null && Number(chargeCurrent) <= Number(chargeMax));
  const valid = quantityValue !== null && quantityValue > 0 && (weight === '' || number(weight) !== null)
    && (mode !== 'rules' || !!selected) && (!!selected || !!name.trim()) && chargesValid
    && bonusValue !== null && bonusValue <= 10 && spellSaveDcValue !== null && spellSaveDcValue <= MAX_SPELL_SAVE_DC_BONUS;
  const previewEquipmentId = selected ? enhancedEquipmentId(baseId, Number(bonus) || 0) : '';
  const previewKey = `${character?.id}:${character?.revision}:${item?.id}:${previewEquipmentId}`;
  const [previewResult, setPreviewResult] = useState<{ key: string; data: Awaited<ReturnType<typeof api.previewEquipment>> | null } | null>(null);
  const acPreview = valid && previewResult?.key === previewKey ? previewResult.data : null;
  const previewFailed = previewResult?.key === previewKey && previewResult.data === null;
  useEffect(() => {
    let current = true;
    if (!character || !item?.id || !valid) return;
    const timer = window.setTimeout(() => {
      api.previewEquipment(character.id, item.id!, previewEquipmentId).then(result => {
        if (current) setPreviewResult({ key: previewKey, data: result.revision === character.revision ? result : null });
      }).catch(() => { if (current) setPreviewResult({ key: previewKey, data: null }); });
    }, 250);
    return () => { current = false; window.clearTimeout(timer); };
  }, [character, item?.id, previewEquipmentId, previewKey, valid]);
  const choose = (id: string) => {
    setSelected(id); const enhancement = equipmentEnhancement(id); setBonus(String(enhancement?.bonus ?? 0));
    if (enhancement) setMagical(true);
    const catalog = items.find(entry => entry.id === id);
    if (catalog?.magic_type) {
      setMagical(true);
      setRarity(rarities.find(([value]) => value === catalog.magic_rarity)?.[0] ?? '');
      setRequiresAttunement(Boolean(catalog.magic_attunement));
      setAttuned(false);
      const charges = catalog.magic_max_charges?.toString() ?? '';
      setChargeMax(charges);
      setChargeCurrent(charges);
      setRecharge(catalog.magic_recharge?.slice(0, 300) ?? '');
    } else if (items.some(entry => entry.id === selected && entry.magic_type)) {
      setMagical(Boolean(enhancement)); setRarity(''); setRequiresAttunement(false); setAttuned(false);
      setChargeMax(''); setChargeCurrent(''); setRecharge('');
    }
  };
  const save = () => onSave({
    equipmentId: selected ? enhancedEquipmentId(baseId, Number(bonus)) : null,
    customName: name.trim() || null, quantity: quantityValue!, customWeight: weight === '' ? null : Number(weight), notes,
    itemDetails: { magical: magical || !!Number(bonus), ...(rarity ? { rarity: rarity as InventoryItemDetails['rarity'] } : {}),
      requiresAttunement, attuned: requiresAttunement && attuned,
      ...(spellSaveDcValue ? { spellSaveDcBonus: spellSaveDcValue } : {}),
      ...(chargeMax !== '' ? { charges: { current: Number(chargeCurrent), max: Number(chargeMax), recharge } } : {}) },
  });
  return <fieldset disabled={busy} className="grid min-w-0 gap-3 border-t border-border pt-3 text-sm @min-[32rem]:grid-cols-2">
    <legend className="font-medium">{item ? label('修改物品', 'Edit item') : t('charView.addItem')}</legend>
    <label>{label('物品名称（留空使用装备名称）', 'Item name (blank uses equipment name)')}<input className={field + ' w-full'} data-testid="inventory-name" maxLength={200} value={name} onChange={event => setName(event.target.value)} placeholder={label('例如：绿盾、DM 赠予的护符', 'e.g. Green Shield, DM gift')} /></label>
    <label>{t('charView.quantity')}<input className={field + ' w-full'} data-testid="inventory-quantity" type="number" min="1" value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
    <details className="@min-[32rem]:col-span-2" open={item ? true : undefined}>
      <summary data-testid={item ? undefined : 'inventory-add-advanced'} className="min-h-10 cursor-pointer py-2 font-semibold">{label('装备来源与高级设置', 'Equipment source & advanced options')}</summary>
      <div className="grid gap-3 @min-[32rem]:grid-cols-2">
    {item && character && <div className="rounded border p-2 @min-[32rem]:col-span-2" data-testid="inventory-ac-preview">
      {acPreview ? <><p>{label('保存后角色 AC：', 'Character AC after saving: ')}{acPreview.armorClass ?? '—'}{acPreview.automaticArmorClass !== acPreview.armorClass && label(`（自动计算 ${acPreview.automaticArmorClass ?? '—'}，当前有手动覆盖）`, ` (automatic ${acPreview.automaticArmorClass ?? '—'}; override active)`)}</p>{acPreview.unequipped.length > 0 && <p>{label('将卸下：', 'Will unequip: ')}{acPreview.unequipped.map(entry => entry.name).join('、')}</p>}</> : <p>{previewFailed ? label('预览暂不可用，请刷新后重试；保存后以实际结果为准。', 'Preview unavailable; refresh and retry. Check the saved result.') : label('正在计算装备变化…', 'Calculating equipment changes…')}</p>}
    </div>}
    <p className="text-xs text-muted-foreground @min-[32rem]:col-span-2">{label('DM 说明供查阅。要参与计算，请填写对应的数值栏。', 'DM notes are for reference. Enter numbers in the relevant fields to include them in calculations.')}</p>
    <label>{label('录入方式', 'Entry method')}<select className={field + ' w-full'} aria-label={label('录入方式', 'Entry method')} value={mode} onChange={event => { setMode(event.target.value as 'custom' | 'rules'); setQuery(''); }}>
      <option value="custom">{label('DM / 自定义物品', 'DM / custom item')}</option><option value="rules">{label('从装备库选择', 'Choose from equipment')}</option>
    </select></label>
    {mode === 'rules' ? <div className="space-y-2">
      <label>{label('检索装备（支持 +1 / +2 / +3）', 'Search equipment (including +1 / +2 / +3)')}<input className={field + ' w-full'} data-testid="inventory-search" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <select className={field + ' w-full'} value={selected} onChange={event => choose(event.target.value)} aria-label={label('选择规则装备', 'Choose rule equipment')}>
        <option value="">{label('请选择', 'Choose an item')}</option>
        {selected && !matches.some(entry => entry.id === selected) && <option value={selected}>{selectedItem ? (zh ? selectedItem.name_zh || selectedItem.name_en : selectedItem.name_en) : selected}</option>}
        {matches.map(entry => <option key={entry.id} value={entry.id}>{zh ? entry.name_zh || entry.name_en : entry.name_en} · {entry.weight ?? 0} lb</option>)}
      </select>
      {!matches.length && <p>{label('没有匹配物品，可切换到 DM / 自定义物品。', 'No match. Use DM / custom item instead.')}</p>}
    </div> : <label>{label('基础装备（可选）', 'Base equipment (optional)')}<select className={field + ' w-full'} aria-label={label('基础装备（可选）', 'Base equipment (optional)')} value={baseId} onChange={event => choose(event.target.value)}>
      <option value="">{label('普通物品，只记录名称和效果', 'Other item: name and effects')}</option>
      {items.filter(entry => !equipmentEnhancement(entry.id)).map(entry => <option key={entry.id} value={entry.id}>{zh ? entry.name_zh || entry.name_en : entry.name_en}</option>)}
    </select></label>}
    {canEnhance && <label>{selectedItem.category === 'weapon' ? label('魔法加值（命中与伤害）', 'Enhancement (attack and damage)') : label('额外 AC（高于基础装备）', 'Extra AC (above base equipment)')}
      <input className={field + ' w-full'} data-testid="inventory-enhancement" type="number" min="0" max="10" value={bonus} onChange={event => setBonus(event.target.value)} />
      <span className="mt-1 block text-xs text-muted-foreground">{selectedItem.category === 'weapon'
        ? label('长剑填 2：命中与伤害各 +2，双手使用仍用 1d10。', 'Longsword +2: +2 attack and damage; two-handed damage stays 1d10.')
        : label('绿盾选“盾牌”并填 1：装备后共提供 +3 AC。', 'Green Shield: select Shield and enter 1; equipped AC contribution is +3.')}</span>
    </label>}
    {preview && <div className="space-y-2 @min-[32rem]:col-span-2" data-testid="inventory-draft-preview"><p className="font-medium">{label('装备数据预览 · 尚未保存', 'Equipment preview · not saved yet')}</p><EquipmentStats equipment={preview} bonus={Number(bonus) || 0} zh={zh} magical={magical} /></div>}
    <label>{label('单件重量 lb（留空使用规则重量）', 'Unit weight in lb (blank uses rule weight)')}<input className={field + ' w-full'} data-testid="inventory-weight" type="number" min="0" step="any" value={weight} onChange={event => setWeight(event.target.value)} /></label>
    <label className="@min-[32rem]:col-span-2">{label('特殊效果 / DM 说明', 'Special effects / DM notes')}<textarea className={field + ' min-h-24 w-full'} data-testid="inventory-notes" maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)} placeholder={label('触发条件、额外伤害、抗性、使用方法等；此处作为规则说明供查阅。', 'Triggers, extra damage, resistance, usage, etc. Stored as reference text.')} /></label>
    <label className="@min-[32rem]:col-span-2">{label('法术豁免 DC 加值', 'Spell save DC bonus')}
      <input className={field + ' w-full'} data-testid="inventory-spell-save-dc" type="number" inputMode="numeric" min="0" max={MAX_SPELL_SAVE_DC_BONUS} step="1" value={spellSaveDc} onChange={event => setSpellSaveDc(event.target.value)} placeholder="0" />
      <span className="mt-1 block text-xs text-muted-foreground">{label('装备后生效；若需要同调，须完成同调。仅提高法术 DC。', 'Applies while equipped and, if required, attuned. Raises spell DC only.')}</span>
    </label>
    <details className="space-y-3 @min-[32rem]:col-span-2" open={!!original.charges || !!original.requiresAttunement || !!original.rarity}>
      <summary className="cursor-pointer py-2 font-medium">{label('魔法属性、同调与充能', 'Magic, attunement and charges')}</summary>
      <div className="grid gap-3 @min-[32rem]:grid-cols-2">
        <label className="flex items-center gap-2"><input type="checkbox" checked={magical || !!(canEnhance && Number(bonus))} onChange={event => setMagical(event.target.checked)} />{label('魔法物品', 'Magical item')}</label>
        <label>{label('稀有度', 'Rarity')}<select className={field + ' w-full'} value={rarity} onChange={event => setRarity(event.target.value as typeof rarity)}>
          <option value="">{label('未指定', 'Unspecified')}</option>{rarities.map(([id, cn, en]) => <option key={id} value={id}>{label(cn, en)}</option>)}
        </select></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={requiresAttunement} onChange={event => setRequiresAttunement(event.target.checked)} />{label('需要同调', 'Requires attunement')}</label>
        {requiresAttunement && <label className="flex items-center gap-2"><input type="checkbox" checked={attuned} onChange={event => setAttuned(event.target.checked)} />{label('已完成同调（状态记录）', 'Attuned (status record)')}</label>}
        <label>{label('最大充能（留空不追踪）', 'Maximum charges (blank disables tracking)')}<input className={field + ' w-full'} data-testid="inventory-charge-max" type="number" min="1" max="10000" value={chargeMax} onChange={event => { setChargeMax(event.target.value); if (chargeCurrent === '') setChargeCurrent(event.target.value); }} /></label>
        {chargeMax !== '' && <label>{label('剩余充能', 'Remaining charges')}<input className={field + ' w-full'} data-testid="inventory-charge-current" type="number" min="0" max={chargeMax} value={chargeCurrent} onChange={event => setChargeCurrent(event.target.value)} /></label>}
        {chargeMax !== '' && <label className="@min-[32rem]:col-span-2">{label('充能恢复规则', 'Recharge rule')}<input className={field + ' w-full'} maxLength={300} value={recharge} onChange={event => setRecharge(event.target.value)} placeholder={label('例如：每天黎明恢复 1d4 次，按 DM 结果手动记录', 'e.g. Recover 1d4 at dawn; record the DM result manually')} /></label>}
      </div>
    </details>
      </div>
    </details>
    {!valid && (item || name || quantity !== '1' || selected) && <p role="alert" className="text-muted-foreground @min-[32rem]:col-span-2">{label('请检查名称或基础装备、数量、重量、加值和充能次数。', 'Check name or base equipment, quantity, weight, enhancement and charges.')}</p>}
    <div className="flex gap-2 @min-[32rem]:col-span-2">
      <button className={button} data-testid={item ? 'save-inventory' : 'add-inventory'} disabled={!valid} onClick={() => void save()}>{item ? label('保存修改', 'Save changes') : t('charView.addItem')}</button>
      {onCancel && <button className={button} onClick={onCancel}>{label('取消', 'Cancel')}</button>}
    </div>
  </fieldset>;
}

function InventoryRow({ item, items, character, busy, onAction, toggleTestId, formMode, displayName, expanded, onExpandedChange }: {
  displayName: string; formMode: ReturnType<typeof druidEquipmentMode>; item: InventoryItem; items: EquipmentSummary[]; toggleTestId: string;
  expanded: boolean; onExpandedChange: (expanded: boolean) => void;
} & Props) {
  const { t, zh, label } = useLabels();
  const [editing, setEditing] = useState(false);
  const [savedMessage, setSavedMessage] = useState(false);
  const bonus = equipmentEnhancement(item.equipment_id)?.bonus ?? 0;
  const rule = items.find(entry => entry.id === item.equipment_id);
  const base = items.find(entry => entry.id === baseEquipmentId(item.equipment_id ?? ''));
  const baseName = (zh ? base?.name_zh || base?.name_en : base?.name_en) || (zh ? item.name_zh || item.name_en : item.name_en)?.replace(/\s*\+\d+$/, '');
  return <div className="@container h-full min-w-0 space-y-3 rounded border border-border bg-background p-4 text-sm" data-testid={'inventory-row-' + item.id}>
    <div className="flex flex-col items-start gap-3">
      <div className="min-w-0 break-words"><div className="flex flex-wrap items-center gap-2"><strong className="text-base">{displayName}</strong>{item.is_equipped ? '· ' + t('charView.equipped') : label('· 未装备', '· Unequipped')}</div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={button} data-testid={toggleTestId} disabled={busy || !item.id || formMode !== 'retained'} onClick={() => item.id && void onAction({ type: 'updateInventory', itemId: item.id, isEquipped: !item.is_equipped })}>{t(item.is_equipped ? 'charView.unequip' : 'charView.equip')}</button>
        <button className={button} disabled={busy} onClick={() => { setSavedMessage(false); setEditing(true); }}>{label('修改', 'Edit')}</button>
        <button className={button} disabled={busy || !item.id} onClick={() => item.id && void onAction({ type: 'removeInventory', itemId: item.id })}>{t('charView.remove')}</button>
      </div>
    </div>
    <InventoryItemInfo item={item} character={character} equipment={rule} baseName={baseName} zh={zh} busy={busy} onAction={onAction} expanded={expanded} onExpandedChange={onExpandedChange} />
    {savedMessage && <p role="status" className="text-sm font-medium">{displayName}{label(' · 修改已保存', ' · Changes saved')}{item.category === 'weapon' ? label(' · 魔法加值 +', ' · Enhancement +') + bonus : item.category === 'armor' ? label(' · 额外 AC +', ' · Extra AC +') + bonus : ''}</p>}
    {editing && <ItemEditor item={item} items={items} character={character} busy={busy} onCancel={() => setEditing(false)} onSave={async values => {
      if (item.id && await onAction({ type: 'updateInventory', itemId: item.id, ...values })) { setEditing(false); setSavedMessage(true); }
    }} />}
  </div>;
}

export function CharacterInventoryControls({ character, busy, onAction }: Props) {
  const { t, zh, label } = useLabels();
  const [items, setItems] = useState<EquipmentSummary[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [addKey, setAddKey] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'equipped' | 'special'>('all');
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState(false);
  const [removal, setRemoval] = useState<{ id: number; name: string; deadline: number } | null>(null);
  const removalLock = useRef(false);
  async function commitRemoval() {
    if (!removal || busy || removalLock.current) return;
    removalLock.current = true;
    try { await onAction({ type: 'removeInventory', itemId: removal.id }); }
    finally { removalLock.current = false; setRemoval(null); }
  }
  const commitExpiredRemoval = useEffectEvent(commitRemoval);
  useEffect(() => {
    if (!removal || busy) return;
    const timer = window.setTimeout(() => void commitExpiredRemoval(), Math.max(0, removal.deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [removal, busy]);
  const [addMessage, setAddMessage] = useState<{ afterId: number; equipmentId: string | null; customName: string | null } | null>(null);
  useEffect(() => { let cancelled = false; api.getEquipment(undefined, true).then(data => { if (!cancelled) { setItems(data); setLoadError(false); } }).catch(() => { if (!cancelled) setLoadError(true); }); return () => { cancelled = true; }; }, [attempt]);
  let enabled: string[] = [];
  try { enabled = JSON.parse(character.input_json ?? '{}').enabledExpansionSources ?? []; } catch { /* Legacy records use core rules. */ }
  const available = items.filter(item => !isExpansionRuleSource(item.source) || enabled.includes(item.source!));
  const visibleInventory = character.inventory.filter(item => [item.custom_name, item.name_zh, item.name_en, item.notes].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
    .filter(item => {
      const details = readItemDetails(item.item_details_json);
      return filter === 'all' || (filter === 'equipped' ? !!item.is_equipped : !!(item.custom_name || item.notes || details.magical || details.rarity || details.requiresAttunement || details.charges || details.spellSaveDcBonus || equipmentEnhancement(item.equipment_id)));
    });
  const visibleItems = new Set(visibleInventory);
  const addedItem = addMessage && character.inventory.find(item => (item.id ?? 0) > addMessage.afterId && (item.equipment_id ?? null) === addMessage.equipmentId && (item.custom_name ?? null) === addMessage.customName);
  let fixedAc: number | undefined;
  try { fixedAc = JSON.parse(character.custom_overrides_json ?? '{}').armorClass; } catch { /* Legacy records may lack overrides. */ }
  return <div className="space-y-3">
    {(['armor', 'shield'] as const).some(slot => character.inventory.filter(item => item.is_equipped && equipmentSlot(item) === slot).length > 1) && <p role="alert" className="rounded border p-3">{label('发现多件同槽装备，请核对并重新装备要保留的护甲或盾牌。', 'Multiple items occupy one armor slot. Review and equip the armor or shield you intend to keep.')}</p>}
    {fixedAc !== undefined && <div role="status" className="flex flex-wrap items-center gap-3 rounded border border-border bg-muted p-3 text-sm">
      <p>{label('AC 已手动固定为 ', 'AC is manually fixed at ')}{fixedAc}{label('，装备变化不会改变此数值。当前装备自动 AC：', '; equipment changes do not change it. Automatic AC with current equipment: ')}{character.derived?.defaults.armorClass ?? '—'}。</p>
      <button className={button} disabled={busy} onClick={() => void onAction({ type: 'resetOverride', key: 'armorClass' })}>{label('恢复自动 AC', 'Restore automatic AC')}</button>
    </div>}
    <ArmorNotice character={character} zh={zh} />
    <DruidEquipmentRecords character={character} busy={busy} onAction={onAction} zh={zh} />
    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-muted/40 p-3 text-sm" data-testid="inventory-current-ac"><p>{label('当前角色 AC：', 'Current character AC: ')}<strong className="text-lg tabular-nums">{character.derived?.snapshot.armorClass ?? '—'}</strong>{fixedAc === undefined ? label(' · 随装备自动计算', ' · Calculated from equipment') : label(' · 手动固定', ' · Manually fixed')}</p></div>
    <label className="v3-inventory-search block text-sm">
      <span className="v3-inventory-search-title">{label('搜索背包物品、基础装备或效果', 'Search inventory items, base equipment or effects')}</span>
      <span className="v3-inventory-search-field block">
        <Search className="v3-inventory-search-icon hidden" size={16} aria-hidden="true" />
        <input className={field + ' w-full'} aria-label={label('搜索背包', 'Search inventory')} placeholder={label('搜索背包物品、基础装备或效果', 'Search inventory items, base equipment or effects')} value={query} onChange={event => setQuery(event.target.value)} />
      </span>
    </label>
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="v3-inventory-filters flex flex-wrap gap-2" role="group" aria-label={label('背包筛选', 'Inventory filter')}>
      {(['all', 'equipped', 'special'] as const).map(value => <button key={value} className={button + (filter === value ? ' bg-muted font-semibold' : '')} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === 'all' ? label('全部', 'All') : value === 'equipped' ? label('已装备', 'Equipped') : label('特殊物品', 'Special items')}</button>)}
    </div><button className="v3-small-button v3-primary" data-testid="open-add-inventory" aria-expanded={adding} onClick={() => { setAdding(!adding); setAddMessage(null); }}>{adding ? label('收起添加', 'Hide add form') : label('添加物品', 'Add item')}</button></div>
    {removal && <div className="v3-inventory-toast" data-testid="inventory-remove-toast">
      <p role="status">{removal.name} · {label('即将移除', 'Removal pending')}</p>
      <button type="button" className="v3-small-button" disabled={busy} onClick={() => { if (!removalLock.current) setRemoval(null); }}>{label('撤销', 'Undo')}</button>
      <button type="button" className="v3-small-button" disabled={busy} onClick={() => void commitRemoval()}>{label('立即移除', 'Remove now')}</button>
    </div>}
    <div hidden={!adding} className="@container rounded border border-border p-3"><ItemEditor key={addKey} items={available} busy={busy} onCancel={() => { setAdding(false); setAddKey(key => key + 1); }} onSave={async values => {
      if (await onAction({ type: 'addInventory', ...values, equipmentId: values.equipmentId ?? undefined, customName: values.customName ?? undefined })) { setAddKey(key => key + 1); setQuery(''); setFilter('all'); setAdding(false); setAddMessage({ afterId: Math.max(0, ...character.inventory.map(item => item.id ?? 0)), equipmentId: values.equipmentId, customName: values.customName }); }
    }} /></div>
    {addMessage && addedItem && <p role="status" className="rounded border border-border bg-muted/40 p-3 text-sm font-medium">{inventoryItemLabel(character.inventory, inventoryItemKey(addedItem), zh)}{label(' · 物品已保存', ' · Item saved')}{addedItem.category === 'weapon' ? label(' · 魔法加值 +', ' · Enhancement +') + (equipmentEnhancement(addedItem.equipment_id)?.bonus ?? 0) : addedItem.category === 'armor' ? label(' · 额外 AC +', ' · Extra AC +') + (equipmentEnhancement(addedItem.equipment_id)?.bonus ?? 0) : ''}</p>}
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
    {character.inventory.map((item, index) => <div className="min-w-0" key={inventoryItemKey(item, index)} hidden={!visibleItems.has(item) || (!!removal && item.id === removal.id)}><InventoryRow item={item} items={available} character={character} busy={busy} onAction={async action => {
      setAddMessage(null);
      if (action.type !== 'removeInventory') return onAction(action);
      if (removal) return false;
      setRemoval({ id: action.itemId, name: inventoryItemLabel(character.inventory, inventoryItemKey(item, index), zh), deadline: Date.now() + 5000 });
      return true;
    }}
      displayName={inventoryItemLabel(character.inventory, inventoryItemKey(item, index), zh)} formMode={druidEquipmentMode(character, inventoryItemKey(item, index))}
      expanded={!!expandedItems[inventoryItemKey(item, index)]} onExpandedChange={expanded => setExpandedItems(previous => ({ ...previous, [inventoryItemKey(item, index)]: expanded }))}
      toggleTestId={'toggle-equipment-' + (item.equipment_id && character.inventory.filter(entry => entry.equipment_id === item.equipment_id).length === 1 ? item.equipment_id : item.id)} /></div>)}
    </div>
    {!character.inventory.length && <p className="text-sm text-muted-foreground">{t('charView.noEquipment')}</p>}
    {character.inventory.length > 0 && !visibleInventory.length && <p className="text-sm text-muted-foreground">{label('没有匹配的已保存物品。', 'No matching saved items.')}</p>}
    {loadError && <p role="alert">{label('装备加载失败；仍可记录自定义物品。', 'Equipment failed to load; custom items can still be recorded.')} <button className={button} onClick={() => setAttempt(attempt + 1)}>{label('重试', 'Retry')}</button></p>}
  </div>;
}

export function CharacterCurrencyControls({ character, busy, onAction }: Props) {
  const { t, label } = useLabels();
  const [direction, setDirection] = useState<'income' | 'expense'>('income');
  const [delta, setDelta] = useState({ gold: '0', silver: '0', copper: '0' });
  const [correction, setCorrection] = useState<Record<'gold' | 'silver' | 'copper', string> | null>(null);
  const fields = ['gold', 'silver', 'copper'] as const;
  const amount = Number(delta.gold) * 100 + Number(delta.silver) * 10 + Number(delta.copper);
  const balance = character.gold * 100 + character.silver * 10 + character.copper;
  const next = balance + (direction === 'income' ? amount : -amount);
  const valid = fields.every((key) => number(delta[key], true) !== null) && Number.isSafeInteger(amount) && amount > 0 && Number.isSafeInteger(next) && next >= 0;
  const totals = correction ?? { gold: String(character.gold), silver: String(character.silver), copper: String(character.copper) };
  return <div className="space-y-3 text-sm">
    <p data-testid="currency-summary">{character.gold} gp · {character.silver} sp · {character.copper} cp</p>
    <div className="flex flex-wrap gap-2">
      {(['income', 'expense'] as const).map(value => <button type="button" className="v3-small-button" key={value} disabled={busy || (value === 'expense' && balance < 100)}
        onClick={() => void onAction({ type: 'adjustCurrency', direction: value, gold: 1, silver: 0, copper: 0 })}>
        {value === 'income' ? '+1 gp' : '−1 gp'}</button>)}
    </div>
    <details className="border-t border-border">
      <summary className="v3-disclosure">{label('调整收支', 'Adjust balance')}</summary>
      <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
        <label>{label('收支', 'Transaction')} <select className={field} value={direction} onChange={(e) => setDirection(e.target.value as 'income' | 'expense')}><option value="income">{label('获得', 'Income')}</option><option value="expense">{label('花费', 'Expense')}</option></select></label>
        {fields.map((key) => <label key={key}>{t(`charView.${key}`)} <input className={`${field} w-24`} data-testid={`delta-${key}`} type="number" min="0" value={delta[key]} onChange={(e) => setDelta({ ...delta, [key]: e.target.value })} /></label>)}
        <button className={button} data-testid="adjust-currency" disabled={!valid} onClick={() => void onAction({ type: 'adjustCurrency', direction, gold: Number(delta.gold), silver: Number(delta.silver), copper: Number(delta.copper) }).then((saved) => { if (saved) setDelta({ gold: '0', silver: '0', copper: '0' }); })}>{label('记录收支', 'Record transaction')}</button>
      </fieldset>
      {next < 0 ? <p role="alert">{label('余额不足，无法支付。', 'Insufficient funds.')}</p> : valid && <p>{label('结算后余额', 'Balance after transaction')}: {Math.floor(next / 100)} gp · {Math.floor(next % 100 / 10)} sp · {next % 10} cp</p>}
    </details>
    <details className="border-t border-border" data-testid="currency-correction">
      <summary className="v3-disclosure">{label('校正总额', 'Correct total')}</summary>
      <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
        {fields.map((key) => <label key={key}>{t(`charView.${key}`)} <input className={`${field} w-24`} data-testid={`currency-${key}`} type="number" min="0" value={totals[key]} onChange={(e) => setCorrection({ ...totals, [key]: e.target.value })} /></label>)}
        <button className={button} data-testid="save-currency" disabled={!fields.every((key) => number(totals[key], true) !== null)} onClick={() => void onAction({ type: 'setCurrency', gold: Number(totals.gold), silver: Number(totals.silver), copper: Number(totals.copper) }).then((saved) => { if (saved) setCorrection(null); })}>{t('charView.saveCurrency')}</button>
      </fieldset>
    </details>
  </div>;
}
