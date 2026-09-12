import { ArmorNotice } from './combat/ArmorNotice';
import { druidEquipmentMode } from '../../shared/druid-equipment';
import { inventoryItemKey, inventoryItemLabel } from '../../shared/inventory-identity';
import { DruidEquipmentRecords } from './combat/DruidEquipmentControls';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type EquipmentSummary, type CharacterRecord, type CharacterAction } from '@/lib/api';
import { isExpansionRuleSource } from '@/lib/source-labels';

type Props = { character: CharacterRecord; busy: boolean; onAction: (action: CharacterAction) => Promise<boolean> };
const field = 'min-h-11 rounded border border-border bg-background px-2 py-1 text-sm';
const button = 'min-h-11 rounded border border-border px-3 text-sm hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40';
function number(value: string, integer = false): number | null {
  const parsed = Number(value);
  return value.trim() !== '' && Number.isFinite(parsed) && parsed >= 0 && (!integer || Number.isSafeInteger(parsed)) ? parsed : null;
}
function useLabels() {
  const { t, i18n } = useTranslation();
  const zh = i18n.resolvedLanguage?.startsWith('zh') ?? true;
  return { t, zh, label: (cn: string, en: string) => zh ? cn : en };
}

function InventoryRow({ item, busy, onAction, toggleTestId, formMode, displayName }: { displayName: string; formMode: ReturnType<typeof druidEquipmentMode>; item: CharacterRecord['inventory'][number]; toggleTestId: string } & Pick<Props, 'busy' | 'onAction'>) {
  const { t, label } = useLabels();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [weight, setWeight] = useState('');
  const [notes, setNotes] = useState('');
  const title = displayName;
  const quantityValue = number(quantity, true);
  const valid = quantityValue !== null && quantityValue > 0 && (weight === '' || number(weight) !== null) && (Boolean(item.equipment_id) || Boolean(name.trim()));
  return <div className="space-y-2 rounded border border-border p-3 text-sm" data-testid={`inventory-row-${item.id}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 break-words"><strong>{title}</strong> × {item.quantity} · {item.custom_weight ?? item.weight ?? 0} lb {item.is_equipped ? `· ${t('charView.equipped')}` : ''}
        {formMode !== 'retained' && <p className="text-muted-foreground">{formMode === 'merged' ? label('已融入形态，暂时无法使用', 'Merged into the form; unavailable') : formMode === 'dropped' ? label('物品在地上，需要先取回', 'On the ground; retrieve before use') : label('需确认此形态能够携带或使用', 'Confirm this form can carry or use it')}</p>}
        {item.notes && <p className="whitespace-pre-wrap text-muted-foreground">{item.notes}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={button} data-testid={toggleTestId} disabled={busy || !item.id || formMode !== 'retained'} onClick={() => item.id && void onAction({ type: 'updateInventory', itemId: item.id, isEquipped: !item.is_equipped })}>{t(item.is_equipped ? 'charView.unequip' : 'charView.equip')}</button>
        <button className={button} disabled={busy} onClick={() => { setName(item.custom_name ?? ''); setQuantity(String(item.quantity)); setWeight(item.custom_weight == null ? '' : String(item.custom_weight)); setNotes(item.notes ?? ''); setEditing(true); }}>{label('修改', 'Edit')}</button>
        <button className={button} disabled={busy || !item.id} onClick={() => item.id && void onAction({ type: 'removeInventory', itemId: item.id })}>{t('charView.remove')}</button>
      </div>
    </div>
    {editing && <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
      <label>{label('自定义名称（标准装备留空恢复默认）', 'Custom name (blank uses the rule name)')}<input className={`${field} w-full`} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>{t('charView.quantity')}<input className={`${field} w-full`} type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
      <label>{label('单件重量 lb（留空使用规则重量）', 'Unit weight in lb (blank uses rule weight)')}<input className={`${field} w-full`} type="number" min="0" step="any" value={weight} onChange={(e) => setWeight(e.target.value)} /></label>
      <label>{t('charView.notes')}<textarea className={`${field} w-full`} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      {!valid && <p role="alert">{label('请填写有效名称、正整数数量和非负重量。', 'Enter a name, a positive whole quantity and a non-negative weight.')}</p>}
      <div className="flex gap-2"><button className={button} disabled={!valid} onClick={() => item.id && void onAction({ type: 'updateInventory', itemId: item.id, customName: name.trim() || null, quantity: quantityValue!, customWeight: weight === '' ? null : number(weight), notes }).then((saved) => { if (saved) setEditing(false); })}>{label('保存修改', 'Save changes')}</button>
        <button className={button} onClick={() => setEditing(false)}>{label('取消', 'Cancel')}</button></div>
    </fieldset>}
  </div>;
}

export function CharacterInventoryControls({ character, busy, onAction }: Props) {
  const { t, zh, label } = useLabels();
  const [items, setItems] = useState<EquipmentSummary[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<'custom' | 'rules'>('custom');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [weight, setWeight] = useState('');
  const [notes, setNotes] = useState('');
  useEffect(() => { let cancelled = false; api.getEquipment().then((data) => { if (!cancelled) { setItems(data); setLoadError(false); } }).catch(() => { if (!cancelled) setLoadError(true); }); return () => { cancelled = true; }; }, [attempt]);
  let enabled: string[] = [];
  try { enabled = JSON.parse(character.input_json ?? '{}').enabledExpansionSources ?? []; } catch { /* Legacy records use core rules. */ }
  const available = items.filter((item) => !isExpansionRuleSource(item.source) || enabled.includes(item.source!));
  const matches = available.filter((item) => `${item.name_en} ${item.name_zh ?? ''} ${item.id}`.toLowerCase().includes(query.toLowerCase()));
  const quantityValue = number(quantity, true);
  const valid = quantityValue !== null && quantityValue > 0 && (weight === '' || number(weight) !== null) && (mode === 'custom' ? Boolean(name.trim()) : available.some((item) => item.id === selected));
  async function add() {
    if (!valid) return;
    if (await onAction({ type: 'addInventory', ...(mode === 'rules' ? { equipmentId: selected } : {}), ...(name.trim() ? { customName: name.trim() } : {}), quantity: quantityValue!, customWeight: weight === '' ? null : number(weight), notes })) {
      setName(''); setQuantity('1'); setWeight(''); setNotes('');
    }
  }
  return <div className="space-y-3">
    <ArmorNotice character={character} zh={zh} />
    {character.inventory.map((item, index) => <InventoryRow key={item.id} item={item} formMode={druidEquipmentMode(character, inventoryItemKey(item, index))} displayName={inventoryItemLabel(character.inventory, inventoryItemKey(item, index), zh)} busy={busy} onAction={onAction} toggleTestId={`toggle-equipment-${item.equipment_id && character.inventory.filter((other) => other.equipment_id === item.equipment_id).length === 1 ? item.equipment_id : item.id}`} />)}
    <DruidEquipmentRecords character={character} zh={zh} busy={busy} onAction={onAction} />
    {!character.inventory.length && <p className="text-sm text-muted-foreground">{t('charView.noEquipment')}</p>}
    <fieldset disabled={busy} className="grid gap-3 border-t border-border pt-3 text-sm sm:grid-cols-2">
      <legend className="font-medium">{t('charView.addItem')}</legend>
      <label>{label('物品类型', 'Item type')} <select className={field} value={mode} onChange={(e) => setMode(e.target.value as 'custom' | 'rules')}><option value="custom">{label('自定义物品', 'Custom item')}</option><option value="rules">{label('规则装备', 'Rule equipment')}</option></select></label>
      {mode === 'rules' && <div className="space-y-2">
        <label>{label('检索已启用来源', 'Search enabled sources')}<input className={`${field} w-full`} value={query} onChange={(e) => { setQuery(e.target.value); setSelected(''); }} /></label>
        <select className={`${field} w-full`} value={selected} onChange={(e) => setSelected(e.target.value)} aria-label={label('选择规则装备', 'Choose rule equipment')}><option value="">{label('请选择', 'Choose an item')}</option>{matches.map((item) => <option key={item.id} value={item.id}>{(zh ? item.name_zh || item.name_en : item.name_en)} · {item.weight ?? 0} lb</option>)}</select>
        {!matches.length && <p>{label('没有匹配物品', 'No matching items')}</p>}
        {loadError && <p role="alert">{label('装备加载失败', 'Could not load equipment')} <button className={button} onClick={() => setAttempt(attempt + 1)}>{label('重试', 'Retry')}</button></p>}
      </div>}
      <label>{t('charView.customItemName')}<input className={`${field} w-full`} data-testid="inventory-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>{t('charView.quantity')}<input className={`${field} w-full`} data-testid="inventory-quantity" type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
      <label>{label('单件重量 lb（留空使用规则重量）', 'Unit weight in lb (blank uses rule weight)')}<input className={`${field} w-full`} data-testid="inventory-weight" type="number" min="0" step="any" value={weight} onChange={(e) => setWeight(e.target.value)} /></label>
      <label>{t('charView.notes')}<textarea className={`${field} w-full`} data-testid="inventory-notes" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      <p className="text-xs text-muted-foreground sm:col-span-2">{label('记录获得的物品，不会扣除货币。数量必须为正整数，重量不得为负。', 'Record acquired items; currency stays unchanged. Quantity must be a positive whole number and weight cannot be negative.')}</p>
      <button className={button} data-testid="add-inventory" disabled={!valid} onClick={() => void add()}>{t('charView.addItem')}</button>
    </fieldset>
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
    <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
      <label>{label('收支', 'Transaction')} <select className={field} value={direction} onChange={(e) => setDirection(e.target.value as 'income' | 'expense')}><option value="income">{label('获得', 'Income')}</option><option value="expense">{label('花费', 'Expense')}</option></select></label>
      {fields.map((key) => <label key={key}>{t(`charView.${key}`)} <input className={`${field} w-24`} data-testid={`delta-${key}`} type="number" min="0" value={delta[key]} onChange={(e) => setDelta({ ...delta, [key]: e.target.value })} /></label>)}
      <button className={button} data-testid="adjust-currency" disabled={!valid} onClick={() => void onAction({ type: 'adjustCurrency', direction, gold: Number(delta.gold), silver: Number(delta.silver), copper: Number(delta.copper) }).then((saved) => { if (saved) setDelta({ gold: '0', silver: '0', copper: '0' }); })}>{label('记录收支', 'Record transaction')}</button>
    </fieldset>
    {next < 0 ? <p role="alert">{label('余额不足，无法支付。', 'Insufficient funds.')}</p> : valid && <p>{label('结算后余额', 'Balance after transaction')}: {Math.floor(next / 100)} gp · {Math.floor(next % 100 / 10)} sp · {next % 10} cp</p>}
    <fieldset disabled={busy} className="flex flex-wrap items-end gap-2 border-t border-border pt-3"><legend>{label('DM 总额校正', 'DM balance correction')}</legend>
      {fields.map((key) => <label key={key}>{t(`charView.${key}`)} <input className={`${field} w-24`} data-testid={`currency-${key}`} type="number" min="0" value={totals[key]} onChange={(e) => setCorrection({ ...totals, [key]: e.target.value })} /></label>)}
      <button className={button} data-testid="save-currency" disabled={!fields.every((key) => number(totals[key], true) !== null)} onClick={() => void onAction({ type: 'setCurrency', gold: Number(totals.gold), silver: Number(totals.silver), copper: Number(totals.copper) }).then((saved) => { if (saved) setCorrection(null); })}>{t('charView.saveCurrency')}</button>
    </fieldset>
  </div>;
}
