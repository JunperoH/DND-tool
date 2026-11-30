// ============================================================
// EquipmentStep — Equipment package & free purchase
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { XIcon } from 'lucide-react';
import { useWizardStore } from '@/stores/character-creation';
import {
  api,
  type BackgroundSummary,
  type ClassSummary,
  type EquipmentSummary,
} from '@/lib/api';
import { CUSTOM_BACKGROUND_ID } from '@/lib/custom-background';
import {
  Card,
  CardContent,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  equipmentCategoryLabel,
  filterEquipmentByCategory,
} from '@/lib/equipment-categories';
import { useSpellEquipmentLocale } from './spell-equipment-locale';

// ---- Constants ----

const CATEGORY_FILTERS = [
  { value: '', label: '全部' },
  { value: 'weapon', label: '武器' },
  { value: 'armor', label: '护甲' },
  { value: 'adventuring-gear', label: '冒险装备' },
  { value: 'tools', label: '全部工具' },
  { value: 'artisans-tools', label: '工匠工具' },
  { value: 'gaming-sets', label: '游戏器具' },
  { value: 'musical-instruments', label: '乐器' },
  { value: 'mounts-and-vehicles', label: '坐骑与载具' },
];

const DEFAULT_STARTING_GOLD = 100;

// ---- Helpers ----

/** Format an equipment ID (kebab-case) into a readable label */
function formatEquipId(id: string): string {
  return id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Raw API format types */
interface RawItem { equipment: string; quantity: number; }
interface RawCategory { category: string; quantity?: number }
interface RawGroup { group: (RawItem | RawCategory)[]; }
type RawChoice = RawItem | RawGroup | RawCategory;
interface RawOption { id?: string; desc: string; desc_zh?: string; choose: number; items: RawChoice[]; category?: string }
interface RawStartingEquipment { fixed?: RawItem[]; options?: RawOption[]; }

/** Normalized internal format */
interface EquipChoice {
  id: string;           // unique key for RadioGroup
  label: string;        // display text
  equipmentIds: string[]; // equipment IDs to add to inventory
  category?: string;    // for category options (SRD "any X" pick)
  categoryCount?: number;
}

function isRawItem(x: RawChoice): x is RawItem {
  return 'equipment' in x;
}
function isRawGroup(x: RawChoice): x is RawGroup {
  return 'group' in x;
}
function isRawCategory(x: RawChoice): x is RawCategory {
  return 'category' in x;
}

/** Normalize raw starting equipment JSON to internal format */
function normalizeStartingEquip(raw: unknown): {
  fixed: { id: string; equipId: string; label: string; qty: number }[];
  options: { choose: number; desc: string; descZh?: string; items: EquipChoice[] }[];
} {
  if (!raw || typeof raw !== 'object') return { fixed: [], options: [] };
  const data = raw as RawStartingEquipment;

  const fixed = (data.fixed || []).map((item, i) => ({
    id: `fixed-${i}`,
    equipId: item.equipment,
    label: formatEquipId(item.equipment),
    qty: item.quantity ?? 1,
  }));

  const options = (data.options || []).map((opt, gi) => {
    // Option-level category (e.g. cleric "holy symbol"): synthesize a single
    // category item that drives the sub-picker. items[] may be empty in this case.
    const items: EquipChoice[] = [];
    const groupKey = opt.id ?? gi;
    if (opt.category) {
      items.push({
        id: `opt-${groupKey}-cat`,
        label: `[${equipmentCategoryLabel(opt.category)}]`,
        equipmentIds: [],
        category: opt.category,
        categoryCount: Math.max(1, opt.choose ?? 1),
      });
    }
    opt.items.forEach((choice, ci) => {
      if (isRawItem(choice)) {
        items.push({
          id: `opt-${groupKey}-${ci}`,
          label: choice.quantity > 1
            ? `${formatEquipId(choice.equipment)} ×${choice.quantity}`
            : formatEquipId(choice.equipment),
          equipmentIds: Array.from(
            { length: Math.max(1, choice.quantity ?? 1) },
            () => choice.equipment,
          ),
        });
        return;
      }
      if (isRawGroup(choice)) {
        const fixedItems = choice.group.filter(isRawItem);
        const categoryItem = choice.group.find(isRawCategory);
        const ids = fixedItems.flatMap((item) => Array.from(
          { length: Math.max(1, item.quantity ?? 1) },
          () => item.equipment,
        ));
        const label = choice.group
          .map((item) => {
            if (isRawCategory(item)) {
              const name = `[${equipmentCategoryLabel(item.category)}]`;
              return (item.quantity ?? 1) > 1
                ? `${name} ×${item.quantity}`
                : name;
            }
            const name = formatEquipId(item.equipment);
            return item.quantity > 1 ? `${name} ×${item.quantity}` : name;
          })
          .join(' + ');
        items.push({
          id: `opt-${groupKey}-${ci}`,
          label,
          equipmentIds: ids,
          category: categoryItem?.category,
          categoryCount: categoryItem
            ? Math.max(1, categoryItem.quantity ?? 1)
            : undefined,
        });
        return;
      }
      if (isRawCategory(choice)) {
        items.push({
          id: `opt-${groupKey}-${ci}`,
          label: `[${equipmentCategoryLabel(choice.category)}]`,
          equipmentIds: [],
          category: choice.category,
          categoryCount: Math.max(1, choice.quantity ?? opt.choose ?? 1),
        });
        return;
      }
      items.push({ id: `opt-${groupKey}-${ci}`, label: '未知', equipmentIds: [] });
    });
    return { choose: opt.choose, desc: opt.desc, descZh: opt.desc_zh, items };
  });

  return { fixed, options };
}

/** Localize display labels without changing the normalized choice IDs. */
function relabelEquipment(
  equip: ReturnType<typeof normalizeStartingEquip>,
  nameFn: (id: string) => string,
  categoryFn: (id: string) => string,
  unknownLabel: string,
): ReturnType<typeof normalizeStartingEquip> {
  return {
    fixed: equip.fixed.map((f) => ({
      ...f,
      label: nameFn(f.equipId),
    })),
    options: equip.options.map((opt) => ({
      ...opt,
      items: opt.items.map((item) => {
        // Rebuild grouped labels from the expanded ID list so quantities are
        // both displayed and persisted correctly.
        const counts = new Map<string, number>();
        for (const id of item.equipmentIds) {
          counts.set(id, (counts.get(id) ?? 0) + 1);
        }
        const newParts = [...counts.entries()].map(([id, quantity]) => {
          const name = nameFn(id);
          return quantity > 1 ? `${name} ×${quantity}` : name;
        });
        if (item.category) {
          const name = `[${categoryFn(item.category)}]`;
          newParts.unshift(
            (item.categoryCount ?? 1) > 1
              ? `${name} ×${item.categoryCount}`
              : name,
          );
        }
        return { ...item, label: newParts.join(' + ') || unknownLabel };
      }),
    })),
  };
}

/** Format a cost in copper pieces to a human-readable gp/sp/cp string. */
function formatCost(costCp: number): string {
  if (costCp === 0) return '免费';
  const gp = Math.floor(costCp / 100);
  const sp = Math.floor((costCp % 100) / 10);
  const cp = costCp % 10;
  const parts: string[] = [];
  if (gp > 0) parts.push(`${gp} gp`);
  if (sp > 0) parts.push(`${sp} sp`);
  if (cp > 0) parts.push(`${cp} cp`);
  return parts.join(' ') || '0 cp';
}

/** Format remaining currency into a display string. */
function formatCurrency(gold: number, silver: number, copper: number): string {
  const parts: string[] = [];
  if (gold > 0) parts.push(`${gold} gp`);
  if (silver > 0) parts.push(`${silver} sp`);
  if (copper > 0) parts.push(`${copper} cp`);
  return parts.length > 0 ? parts.join(', ') : '0 gp';
}

// ---- Component ----

export default function EquipmentStep() {
  const { id: editingId } = useParams<{ id: string }>();
  const isEditing = Boolean(editingId);
  const { tx, isZh, ruleName, categoryName, equipmentDescription } = useSpellEquipmentLocale();
  const store = useWizardStore();
  const {
    classes,
    backgroundId,
    customBackground,
    inventory,
    gold,
    silver,
    copper,
    equipmentMode,
    equipmentPackageChoices: packageChoiceState,
    equipmentCategoryChoices: categoryChoices,
    addInventoryItem,
    removeInventoryItem,
    setInventoryItems,
    toggleInventoryEquipped,
    setEquipmentMode,
    setEquipmentPackageChoice,
    setEquipmentCategoryChoice,
    setCurrency,
    setStepValidation,
  } = store;

  const [allClasses, setAllClasses] = useState<ClassSummary[]>([]);
  const [allBackgrounds, setAllBackgrounds] = useState<BackgroundSummary[]>([]);
  const [allEquipment, setAllEquipment] = useState<EquipmentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Category-option sub-picker: which group is open, and the draft IDs selected within it
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [activeCategoryGroupIdx, setActiveCategoryGroupIdx] = useState<number | null>(null);
  const [categorySelectionDraft, setCategorySelectionDraft] = useState<string[]>([]);

  // ---- Data fetching ----

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getClasses(), api.getBackgrounds(), api.getEquipment()])
      .then(([classData, backgroundData, equipmentData]) => {
        if (cancelled) return;
        setAllClasses(classData);
        setAllBackgrounds(backgroundData);
        setAllEquipment(equipmentData);
        setLoading(false);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : String(error));
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [loadAttempt]);

  // ---- Parse starting equipment from the first class ----

  const firstClass = useMemo(
    () => allClasses.find((c) => c.id === classes[0]?.classId),
    [allClasses, classes],
  );
  const effectiveBackgroundId = backgroundId === CUSTOM_BACKGROUND_ID
    ? customBackground.equipmentBackgroundId : backgroundId;
  const equipmentBackground = allBackgrounds.find(item => item.id === effectiveBackgroundId);

  const startingEquipResult = useMemo(() => {
    try {
      const classPack = JSON.parse(firstClass?.starting_equipment_json ?? '{}') as RawStartingEquipment | null;
      const backgroundOptions = JSON.parse(equipmentBackground?.equipment_options_json ?? '[]') as RawOption[];
      const pack = { ...classPack, options: [...(classPack?.options ?? []), ...backgroundOptions] };
      return { data: normalizeStartingEquip(pack), error: null as string | null };
    } catch (error) {
      return {
        data: { fixed: [], options: [] },
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }, [firstClass, equipmentBackground]);
  const startingEquip = startingEquipResult.data;
  const backgroundEquipment = useMemo(() => {
    try {
      const parsed = JSON.parse(equipmentBackground?.equipment_json ?? '[]') as Array<{
        equipment?: string;
        quantity?: number;
      }>;
      return parsed.flatMap((item) => Array.from(
        { length: Math.max(0, item.quantity ?? 1) },
        () => item.equipment ?? '',
      )).filter(Boolean);
    } catch {
      return [];
    }
  }, [equipmentBackground]);

  const equipmentMap = useMemo(() => {
    const map = new Map<string, EquipmentSummary>();
    for (const eq of allEquipment) map.set(eq.id, eq);
    return map;
  }, [allEquipment]);

  /** Resolve an equipment ID using the active display language. */
  function eqName(id: string) {
    const eq = equipmentMap.get(id);
    return ruleName(eq) || formatEquipId(id);
  }

  // Presentation changes independently of the normalized inventory choices.
  const resolvedEquip = useMemo(() => {
    return relabelEquipment(startingEquip, eqName, categoryName, tx('未知'));
  }, [startingEquip, allEquipment, isZh]); // eslint-disable-line react-hooks/exhaustive-deps

  const packageChoices = useMemo(() => {
    const valid: Record<number, string> = {};
    startingEquip.options.forEach((group, idx) => {
      const selected = packageChoiceState[idx];
      if (selected && group.items.some((item) => item.id === selected)) {
        valid[idx] = selected;
      }
    });
    return valid;
  }, [packageChoiceState, startingEquip]);

// ---- Package mode: compute full list of selected items ----

  const packageItems = useMemo(() => {
    // Collect equipment IDs from fixed items
    const ids: string[] = [...backgroundEquipment];
    for (const item of startingEquip.fixed) {
      for (let index = 0; index < item.qty; index += 1) {
        ids.push(item.equipId);
      }
    }
    // Collect equipment IDs from selected choices
    for (const [groupIdx, choiceId] of Object.entries(packageChoices)) {
      if (!choiceId) continue;
      const gi = Number(groupIdx);
      const group = startingEquip.options[gi];
      if (!group) continue;
      const chosen = group.items.find((item) => item.id === choiceId);
      if (!chosen) continue;
      // Category option: use the user's N-pick sub-selection instead of empty array
      if (chosen.category) {
        ids.push(...chosen.equipmentIds);
        const sub = categoryChoices[gi];
        if (sub && sub.length > 0) ids.push(...sub);
        continue;
      }
      ids.push(...chosen.equipmentIds);
    }
    return ids;
  }, [backgroundEquipment, startingEquip, packageChoices, categoryChoices]);

  // Package mode owns the inventory exactly. Replacing the normalized list
  // avoids duplicate quantities when this step unmounts and is revisited.
  useEffect(() => {
    if (isEditing || equipmentMode !== 'package') return;
    const currentIds = inventory.flatMap((item) => Array.from(
      { length: item.quantity },
      () => item.equipmentId,
    )).sort();
    const desiredIds = [...packageItems].sort();
    const manuallyEquippedIds = new Set(
      inventory
        .filter((item) => item.isEquipped)
        .map((item) => item.equipmentId),
    );
    const equippedIds = packageItems.filter((id) =>
      equipmentMap.get(id)?.category === 'armor'
      || manuallyEquippedIds.has(id));
    const equippedSet = new Set(equippedIds);
    const equippedMismatch = inventory.some(
      (item) => item.isEquipped !== equippedSet.has(item.equipmentId),
    );
    if (currentIds.join('|') !== desiredIds.join('|') || equippedMismatch) {
      setInventoryItems(
        packageItems,
        equippedIds,
      );
    }
  }, [isEditing, equipmentMap, equipmentMode, inventory, packageItems, setInventoryItems]);

  // ---- Free purchase: spending calculations ----

  const totalSpentCp = useMemo(() => {
    let total = 0;
    for (const item of inventory) {
      const eq = equipmentMap.get(item.equipmentId);
      if (eq) total += eq.cost_cp * item.quantity;
    }
    return total;
  }, [inventory, equipmentMap]);

  const startingCp = DEFAULT_STARTING_GOLD * 100;
  const remainingCp = Math.max(0, startingCp - totalSpentCp);
  const remainingGold = Math.floor(remainingCp / 100);
  const remainingSilver = Math.floor((remainingCp % 100) / 10);
  const remainingCopper = remainingCp % 10;

  useEffect(() => {
    if (isEditing) return;
    const target = equipmentMode === 'free'
      ? [remainingGold, remainingSilver, remainingCopper]
      : [0, 0, 0];
    if (gold !== target[0] || silver !== target[1] || copper !== target[2]) {
      setCurrency(target[0], target[1], target[2]);
    }
  }, [
    isEditing,
    copper,
    equipmentMode,
    gold,
    remainingCopper,
    remainingGold,
    remainingSilver,
    setCurrency,
    silver,
  ]);

  const totalWeight = useMemo(() => {
    let w = 0;
    for (const item of inventory) {
      const eq = equipmentMap.get(item.equipmentId);
      if (eq) w += eq.weight * item.quantity;
    }
    return w;
  }, [inventory, equipmentMap]);

  // ---- Free purchase: filtered equipment list ----

  const filteredEquipment = useMemo(() => {
    let items = allEquipment.filter(item => item.category !== 'background-gear');
    if (categoryFilter) {
      items = filterEquipmentByCategory(items, categoryFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      items = items.filter(
        (e) =>
          e.id.toLowerCase().includes(q) || e.name_en.toLowerCase().includes(q) ||
          e.name_zh?.toLowerCase().includes(q),
      );
    }
    return items;
  }, [allEquipment, categoryFilter, searchQuery]);

  const isInInventory = (id: string) => inventory.some((i) => i.equipmentId === id);

  const packageComplete = startingEquip.options.every((group, groupIdx) => {
    const choiceId = packageChoices[groupIdx];
    const choice = group.items.find((item) => item.id === choiceId);
    if (!choice) return false;
    if (!choice.category) return true;
    const candidates = filterEquipmentByCategory(allEquipment, choice.category);
    return candidates.length > 0
      && (categoryChoices[groupIdx]?.length ?? 0)
        === (choice.categoryCount ?? 1);
  });
  const stepValidation = useMemo(() => {
    if (isEditing) return { valid: true };
    if (loading) return { valid: false, message: '正在加载起始装备数据…' };
    if (loadError) return { valid: false, message: '起始装备数据加载失败，请重新加载' };
    if (!firstClass) return { valid: false, message: '无法找到首个职业的起始装备规则' };
    if (startingEquipResult.error) return { valid: false, message: '起始装备规则格式无效' };
    if (equipmentMode === 'package' && !packageComplete) {
      return { valid: false, message: '请完成起始装备包的全部选择' };
    }
    if (equipmentMode === 'free' && totalSpentCp > startingCp) {
      return { valid: false, message: '自由选购金额已超过初始资金' };
    }
    return { valid: true };
  }, [
    isEditing,
    equipmentMode,
    firstClass,
    loadError,
    loading,
    packageComplete,
    startingCp,
    startingEquipResult.error,
    totalSpentCp,
  ]);

  useEffect(() => {
    setStepValidation(9, stepValidation);
  }, [setStepValidation, stepValidation]);

  // ---- Render ----

  if (isEditing) {
    return <Card data-testid="edit-inventory-preserved"><CardContent className="space-y-4 pt-6">
      <h2 className="font-semibold">{isZh ? '保留当前装备与货币' : 'Current inventory and currency'}</h2>
      <p className="text-sm text-muted-foreground">{isZh
        ? '升级保留跑团中获得的物品、穿戴状态和金币。物品变更请在角色卡的装备页操作。'
        : 'Upgrades preserve your loot, equipped items and currency. Manage items on the character sheet Equipment tab.'}</p>
      <p>{gold} gp · {silver} sp · {copper} cp</p>
      <ul className="space-y-2">{inventory.map((item, index) => <li key={index}>
        {item.customName || eqName(item.equipmentId)} ×{item.quantity}
        {item.isEquipped ? (isZh ? ' · 已装备' : ' · Equipped') : ''}
        {item.notes && <p className="text-sm text-muted-foreground">{item.notes}</p>}
      </li>)}</ul>
    </CardContent></Card>;
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        {tx("正在加载起始装备数据...")}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-center">
        <p className="text-sm text-destructive">{tx("起始装备数据加载失败，请重新加载")}</p>
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => {
            setLoading(true);
            setLoadError(null);
            setLoadAttempt((attempt) => attempt + 1);
          }}
        >
          {tx("重新加载")}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Tabs
        value={equipmentMode}
        onValueChange={(value) => {
          const mode = value === 'free' ? 'free' : 'package';
          if (mode === equipmentMode) return;
          setInventoryItems([]);
          setEquipmentMode(mode);
        }}
      >
        <TabsList>
          <TabsTrigger
            value="package"
          >
            {tx("装备包")}
          </TabsTrigger>
          <TabsTrigger
            value="free"
          >
            {tx("自由选购")}
          </TabsTrigger>
        </TabsList>

        {/* ====================================================== */}
        {/* Package mode                                           */}
        {/* ====================================================== */}
        <TabsContent value="package">
          <div className="space-y-6">
            {(!firstClass ||
              !firstClass.starting_equipment_json) && (
              <p className="py-8 text-center text-muted-foreground">
                {tx("该职业没有起始装备数据")}
              </p>
            )}

            {/* Fixed items */}
            {startingEquip.fixed.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">{tx("固定装备")}</h3>
                <div className="grid gap-1.5">
                  {resolvedEquip.fixed.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm"
                    >
                      <Badge variant="secondary" className="text-xs">
                        {tx("固定")}
                      </Badge>
                      <span>{item.label}{item.qty > 1 ? ` ×${item.qty}` : ''}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Option groups */}
            {startingEquip.options.map((group, groupIdx) => {
              // Find the category item, if any (to drive the sub-picker)
              return (
                <div key={groupIdx} className="space-y-2">
                  <h3 className="text-sm font-semibold">
                    {isZh ? `选择 ${group.choose} 项` : `Choose ${group.choose}`}
                    {group.desc && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        ({isZh && group.descZh ? group.descZh : equipmentDescription(group.desc)})
                      </span>
                    )}
                  </h3>
                  <RadioGroup
                    value={packageChoices[groupIdx] || ''}
                    onValueChange={(val: string) => {
                      const group = startingEquip.options[groupIdx];
                      const chosen = group?.items.find((i) => i.id === val);
                      if (chosen?.category) {
                        // Record the choice and open the sub-picker
                        setEquipmentPackageChoice(groupIdx, val);
                        setActiveCategoryGroupIdx(groupIdx);
                        setCategorySelectionDraft(
                          categoryChoices[groupIdx]
                            ? [...categoryChoices[groupIdx]]
                            : [],
                        );
                        setCategoryPickerOpen(true);
                        return;
                      }
                      // Non-category choice: clear any prior category selection
                      setEquipmentCategoryChoice(groupIdx, []);
                      setEquipmentPackageChoice(groupIdx, val);
                    }}
                    className="grid gap-2"
                  >
                    {resolvedEquip.options[groupIdx].items.map((choice) => {
                      const isCat = !!choice.category;
                      const isSelected = packageChoices[groupIdx] === choice.id;
                      const categoryOptionCount = isCat
                        ? filterEquipmentByCategory(
                            allEquipment,
                            choice.category!,
                          ).length
                        : 0;
                      const categorySelected = isCat
                        && isSelected
                        && categoryOptionCount > 0
                        && (categoryChoices[groupIdx]?.length ?? 0)
                          === (choice.categoryCount ?? 1);
                      return (
                        <label
                          key={choice.id}
                          className={cn(
                            'flex cursor-pointer items-center gap-3 rounded-md border border-border px-3 py-2 text-sm transition-colors hover:bg-accent/50',
                            isSelected && 'border-primary bg-primary/5',
                          )}
                        >
                          <RadioGroupItem value={choice.id} />
                          <span className="flex-1">{choice.label}</span>
                          {isCat && categorySelected && (
                            <span className="text-xs text-muted-foreground">
                              {tx('已选')} {categoryChoices[groupIdx]?.length ?? 0} / {choice.categoryCount ?? 1}
                            </span>
                          )}
                          {isCat && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.preventDefault();
                                if (packageChoices[groupIdx] !== choice.id) {
                                  setEquipmentCategoryChoice(groupIdx, []);
                                  setEquipmentPackageChoice(groupIdx, choice.id);
                                }
                                setActiveCategoryGroupIdx(groupIdx);
                                setCategorySelectionDraft(
                                  categoryChoices[groupIdx]
                                    ? [...categoryChoices[groupIdx]]
                                    : [],
                                );
                                setCategoryPickerOpen(true);
                              }}
                            >
                              {tx(categorySelected ? '修改' : '选择')}
                            </Button>
                          )}
                        </label>
                      );
                    })}
                  </RadioGroup>
                </div>
              );
            })}
          </div>
        </TabsContent>

        {/* ====================================================== */}
        {/* Free purchase mode                                     */}
        {/* ====================================================== */}
        <TabsContent value="free">
          <div className="space-y-4">
            {/* Gold tracker */}
            <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-muted/30 p-3">
              <div className="text-sm">
                <span className="text-muted-foreground">{tx("初始资金:")} </span>
                <span className="font-medium">{DEFAULT_STARTING_GOLD} gp</span>
              </div>
              <Separator orientation="vertical" className="h-5" />
              <div className="text-sm">
                <span className="text-muted-foreground">{tx("已花费:")} </span>
                <span className="font-medium text-destructive">
                  {tx(formatCost(totalSpentCp))}
                </span>
              </div>
              <Separator orientation="vertical" className="h-5" />
              <div className="text-sm">
                <span className="text-muted-foreground">{tx("剩余:")} </span>
                <span className="font-medium text-primary">
                  {formatCurrency(remainingGold, remainingSilver, remainingCopper)}
                </span>
              </div>
            </div>

            {/* Search & filter */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <Input
                  placeholder={tx("搜索装备名称...")}
                  value={searchQuery}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setSearchQuery(e.target.value)
                  }
                />
              </div>
              <Select
                value={categoryFilter}
                onValueChange={(val: string | null) => setCategoryFilter(val ?? '')}
              >
                <SelectTrigger className="w-full sm:w-40">
                  <SelectValue placeholder={tx("全部分类")} />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORY_FILTERS.map((cat) => (
                    <SelectItem key={cat.value} value={cat.value}>
                      {tx(cat.label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Equipment browser */}
            <ScrollArea className="h-[360px]">
              {loading ? (
                <div className="flex items-center justify-center py-16 text-muted-foreground">
                  {tx("加载装备列表中...")}
                </div>
              ) : filteredEquipment.length === 0 ? (
                <div className="flex items-center justify-center py-16 text-muted-foreground">
                  {tx("没有找到匹配的装备")}
                </div>
              ) : (
                <div className="grid gap-1.5">
                  {filteredEquipment.map((eq) => {
                    const selected = isInInventory(eq.id);
                    const canAdd = selected || eq.cost_cp <= remainingCp;
                    const toggleEquipment = () => {
                      if (selected) removeInventoryItem(eq.id);
                      else if (canAdd) addInventoryItem(eq.id);
                    };
                    return (
                      <Card
                        key={eq.id}
                        role="button"
                        tabIndex={canAdd ? 0 : -1}
                        aria-disabled={!canAdd}
                        aria-pressed={selected}
                        className={`${canAdd ? 'cursor-pointer hover:bg-accent/50' : 'cursor-not-allowed opacity-45'} transition-colors ${
                          selected
                            ? 'ring-2 ring-primary'
                            : 'ring-1 ring-border'
                        }`}
                        size="sm"
                        onClick={toggleEquipment}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            toggleEquipment();
                          }
                        }}
                      >
                        <CardContent className="flex items-center justify-between py-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm">
                                {ruleName(eq)}
                              </span>
                              {isZh && eq.name_zh && eq.name_en && (
                                <span className="truncate text-xs text-muted-foreground">
                                  {eq.name_en}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                              <span>{tx(formatCost(eq.cost_cp))}</span>
                              <span>{eq.weight} lb</span>
                              <span>
                                {categoryName(eq.category)}
                              </span>
                              {eq.damage_dice && (
                                <span>{tx("伤害:")} {eq.damage_dice}</span>
                              )}
                              {eq.armor_class !== null &&
                                eq.armor_class > 0 && (
                                  <span>AC: {eq.armor_class}</span>
                                )}
                            </div>
                          </div>
                          <Badge
                            variant={selected ? 'default' : 'secondary'}
                            className="ml-2 shrink-0 text-xs"
                          >
                            {tx(selected ? '已添加' : canAdd ? '添加' : '资金不足')}
                          </Badge>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </div>
        </TabsContent>
      </Tabs>

      <Separator />

      {/* Selected inventory summary */}
      {inventory.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">
            {isZh ? `已选装备 (${inventory.length} 件` : `Selected equipment (${inventory.length} items`}
            {totalWeight > 0 && (isZh ? `，总重量 ${totalWeight.toFixed(1)} lb` : `, total weight ${totalWeight.toFixed(1)} lb`)})
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {inventory.map((item) => {
              const eq = equipmentMap.get(item.equipmentId);
              const canEquip = eq?.category === 'armor' || eq?.category === 'weapon';
              return (
                <div
                  key={item.equipmentId}
                  className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {item.customName || ruleName(eq) || item.equipmentId}
                    {item.quantity > 1 && ` ×${item.quantity}`}
                  </span>
                  {canEquip && (
                    <Button
                      type="button"
                      size="sm"
                      variant={item.isEquipped ? 'default' : 'outline'}
                      onClick={() => toggleInventoryEquipped(item.equipmentId)}
                    >
                      {tx(item.isEquipped ? '已装备' : '装备')}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => removeInventoryItem(item.equipmentId)}
                  >
                    {tx("移除")}
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ====================================================== */}
      {/* Category sub-picker Dialog                               */}
      {/* ====================================================== */}
      {activeCategoryGroupIdx !== null && (() => {
        const group = startingEquip.options[activeCategoryGroupIdx];
        const selectedChoiceId = packageChoices[activeCategoryGroupIdx];
        const catChoice = group?.items.find(
          (item) => item.id === selectedChoiceId,
        );
        if (!group || !catChoice?.category) return null;
        const itemsInCategory = filterEquipmentByCategory(
          allEquipment,
          catChoice.category,
        );
        const categoryTarget = catChoice.categoryCount ?? 1;
        return (
          <Dialog
            open={categoryPickerOpen}
            onOpenChange={(open) => {
              setCategoryPickerOpen(open);
              if (!open) {
                // Closing without confirming: clear the option selection
                if (
                  itemsInCategory.length > 0
                  && categorySelectionDraft.length === 0
                ) {
                  setEquipmentPackageChoice(activeCategoryGroupIdx, null);
                }
                setActiveCategoryGroupIdx(null);
              }
            }}
          >
            <DialogContent className="sm:max-w-md" showCloseButton={false}>
              <DialogClose render={<Button variant="ghost" className="absolute top-2 right-2" size="icon-sm" />}>
                <XIcon aria-hidden="true" />
                <span className="sr-only">{tx('关闭')}</span>
              </DialogClose>
              <DialogHeader>
                <DialogTitle>
                  {isZh ? `从「${categoryName(catChoice.category)}」中选择 ${categoryTarget} 项` : `Choose ${categoryTarget} from ${categoryName(catChoice.category)}`}
                </DialogTitle>
              </DialogHeader>
              <ScrollArea className="h-[360px] pr-3">
                {itemsInCategory.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-sm text-muted-foreground">
                    <p>{tx("该分类下当前没有可选装备")}</p>
                    <p className="text-xs">
                      {tx("此分类映射异常，请返回并选择其他装备，或联系维护者。")}
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-1.5">
                    {itemsInCategory.map((eq) => {
                      const isPicked = categorySelectionDraft.includes(eq.id);
                      const atMax =
                        !isPicked &&
                        categorySelectionDraft.length >= categoryTarget;
                      return (
                        <button
                          key={eq.id}
                          type="button"
                          disabled={atMax}
                          onClick={() => {
                            setCategorySelectionDraft((prev) =>
                              prev.includes(eq.id)
                                ? prev.filter((x) => x !== eq.id)
                                : prev.length < categoryTarget
                                  ? [...prev, eq.id]
                                  : prev,
                            );
                          }}
                          className={cn(
                            'flex items-center justify-between rounded-md border px-3 py-2 text-left text-sm transition-colors',
                            isPicked
                              ? 'border-primary bg-primary/10'
                              : atMax
                                ? 'cursor-not-allowed border-border/40 opacity-40'
                                : 'border-border hover:border-foreground/30 hover:bg-accent/50',
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate">
                                {ruleName(eq)}
                              </span>
                              {isZh && eq.name_zh && eq.name_en && (
                                <span className="truncate text-xs text-muted-foreground">
                                  {eq.name_en}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                              <span>{tx(formatCost(eq.cost_cp))}</span>
                              <span>{eq.weight} lb</span>
                            </div>
                          </div>
                          <Badge
                            variant={isPicked ? 'default' : 'secondary'}
                            className="ml-2 shrink-0 text-xs"
                          >
                            {tx(isPicked ? '已选' : atMax ? '已满' : '选择')}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                )}
              </ScrollArea>
              <DialogFooter>
                <span className="mr-auto text-xs text-muted-foreground">
                  {tx('已选')} {categorySelectionDraft.length} / {categoryTarget}
                </span>
                <Button
                  variant="outline"
                  onClick={() => {
                    setEquipmentPackageChoice(activeCategoryGroupIdx, null);
                    setEquipmentCategoryChoice(activeCategoryGroupIdx, []);
                    setCategoryPickerOpen(false);
                    setActiveCategoryGroupIdx(null);
                  }}
                >
                  {tx("取消")}
                </Button>
                <Button
                  disabled={
                    itemsInCategory.length === 0
                    || categorySelectionDraft.length !== categoryTarget
                  }
                  onClick={() => {
                    setEquipmentCategoryChoice(
                      activeCategoryGroupIdx,
                      categorySelectionDraft,
                    );
                    setCategoryPickerOpen(false);
                    setActiveCategoryGroupIdx(null);
                  }}
                >
                  {tx("确认")}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}

    </div>
  );
}
