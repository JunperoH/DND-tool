// ============================================================
// EquipmentStep — Equipment package & free purchase
// ============================================================
import { useEffect, useMemo, useRef, useState } from 'react';
import { useWizardStore } from '@/stores/character-creation';
import { api, type ClassSummary, type EquipmentSummary } from '@/lib/api';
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
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// ---- Constants ----

const CATEGORY_ZH: Record<string, string> = {
  'adventuring-gear': '冒险装备',
  armor: '护甲',
  weapon: '武器',
  'artisans-tools': '工匠工具',
  'gaming-set': '游戏器具',
  'musical-instrument': '乐器',
  mount: '坐骑',
  vehicle: '载具',
  ammunition: '弹药',
  // SRD starting-equipment category IDs (may not match equipment table):
  'holy-symbols': '圣徽',
  'druidic-foci': '德鲁伊法器',
  'simple-weapons': '简易武器',
  'martial-weapons': '军用武器',
};

/**
 * Map an SRD category id from starting-equipment JSON to the actual
 * equipment table rows available for the sub-picker. Returns [] if no
 * matching equipment exists (e.g. holy symbols / druidic foci are not
 * imported as separate items).
 */
function filterEquipmentByCategory(
  items: EquipmentSummary[],
  srdCategory: string,
): EquipmentSummary[] {
  switch (srdCategory) {
    case 'simple-weapons':
      return items.filter(
        (e) => e.category === 'weapon' && (e.subcategory ?? '').startsWith('Simple'),
      );
    case 'martial-weapons':
      return items.filter(
        (e) => e.category === 'weapon' && (e.subcategory ?? '').startsWith('Martial'),
      );
    case 'holy-symbols':
    case 'druidic-foci':
      return [];
    default:
      return items.filter((e) => e.category === srdCategory);
  }
}

const CATEGORY_FILTERS = [
  { value: '', label: '全部' },
  { value: 'weapon', label: '武器' },
  { value: 'armor', label: '护甲' },
  { value: 'adventuring-gear', label: '冒险装备' },
  { value: 'artisans-tools', label: '工具' },
  { value: 'musical-instrument', label: '乐器' },
  { value: 'mount', label: '坐骑' },
  { value: 'vehicle', label: '载具' },
];

const DEFAULT_STARTING_GOLD = 100;

// ---- Helpers ----

/** Format an equipment ID (kebab-case) into a readable label */
function formatEquipId(id: string): string {
  return id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Raw API format types */
interface RawItem { equipment: string; quantity: number; }
interface RawGroup { group: RawItem[]; }
interface RawCategory { category: string }
type RawChoice = RawItem | RawGroup | RawCategory;
interface RawOption { desc: string; choose: number; items: RawChoice[]; category?: string }
interface RawStartingEquipment { fixed?: RawItem[]; options?: RawOption[]; }

/** Normalized internal format */
interface EquipChoice {
  id: string;           // unique key for RadioGroup
  label: string;        // display text
  equipmentIds: string[]; // equipment IDs to add to inventory
  category?: string;    // for category options (SRD "any X" pick)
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
  options: { choose: number; desc: string; items: EquipChoice[] }[];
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
    if (opt.category) {
      items.push({
        id: `opt-${gi}-cat`,
        label: `[${CATEGORY_ZH[opt.category] ?? opt.category}]`,
        equipmentIds: [],
        category: opt.category,
      });
    }
    opt.items.forEach((choice, ci) => {
      if (isRawItem(choice)) {
        items.push({
          id: `opt-${gi}-${ci}`,
          label: choice.quantity > 1
            ? `${formatEquipId(choice.equipment)} ×${choice.quantity}`
            : formatEquipId(choice.equipment),
          equipmentIds: [choice.equipment],
        });
        return;
      }
      if (isRawGroup(choice)) {
        const ids = choice.group.map((g) => g.equipment);
        const label = choice.group
          .map((g) => {
            const name = formatEquipId(g.equipment);
            return g.quantity > 1 ? `${name} ×${g.quantity}` : name;
          })
          .join(' + ');
        items.push({ id: `opt-${gi}-${ci}`, label, equipmentIds: ids });
        return;
      }
      if (isRawCategory(choice)) {
        items.push({
          id: `opt-${gi}-${ci}`,
          label: `[${CATEGORY_ZH[choice.category] ?? choice.category}]`,
          equipmentIds: [],
          category: choice.category,
        });
        return;
      }
      items.push({ id: `opt-${gi}-${ci}`, label: '未知', equipmentIds: [] });
    });
    return { choose: opt.choose, desc: opt.desc, items };
  });

  return { fixed, options };
}

/** Re-label normalized equipment using Chinese names from the equipment database. */
function relabelWithZh(
  equip: ReturnType<typeof normalizeStartingEquip>,
  nameFn: (id: string) => string,
): ReturnType<typeof normalizeStartingEquip> {
  return {
    fixed: equip.fixed.map((f) => ({
      ...f,
      label: nameFn(f.equipId),
    })),
    options: equip.options.map((opt) => ({
      ...opt,
      items: opt.items.map((item) => {
        if (item.equipmentIds.length === 0) return item; // category — keep as-is
        if (item.equipmentIds.length === 1) {
          const name = nameFn(item.equipmentIds[0]);
          // Preserve quantity from original label
          const qtyMatch = item.label.match(/×(\d+)$/);
          return { ...item, label: qtyMatch ? `${name} ×${qtyMatch[1]}` : name };
        }
        // Group: rebuild label with Chinese names
        const parts = item.label.split(' + ');
        const newParts = item.equipmentIds.map((id, i) => {
          const name = nameFn(id);
          const qtyMatch = parts[i]?.match(/×(\d+)$/);
          return qtyMatch ? `${name} ×${qtyMatch[1]}` : name;
        });
        return { ...item, label: newParts.join(' + ') };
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
  const store = useWizardStore();
  const {
    classes,
    inventory,
    gold,
    silver,
    copper,
    addInventoryItem,
    removeInventoryItem,
    setCurrency,
  } = store;

  const [activeTab, setActiveTab] = useState('package');
  const [allClasses, setAllClasses] = useState<ClassSummary[]>([]);
  const [allEquipment, setAllEquipment] = useState<EquipmentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Package-mode local state: which item is chosen from each option group
  const [packageChoiceState, setPackageChoices] = useState<Record<number, string>>({});

  // For "category" options: committed N-item selection per group
  const [categoryChoices, setCategoryChoices] = useState<Record<number, string[]>>({});

  // Category-option sub-picker: which group is open, and the draft IDs selected within it
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [activeCategoryGroupIdx, setActiveCategoryGroupIdx] = useState<number | null>(null);
  const [categorySelectionDraft, setCategorySelectionDraft] = useState<string[]>([]);

  // ---- Data fetching ----

  useEffect(() => {
    Promise.all([
      api.getClasses().then(setAllClasses).catch(console.error),
      api.getEquipment().then(setAllEquipment).catch(console.error),
    ]).finally(() => setLoading(false));
  }, []);

  // ---- Parse starting equipment from the first class ----

  const firstClass = useMemo(
    () => allClasses.find((c) => c.id === classes[0]?.classId),
    [allClasses, classes],
  );

  const startingEquip = useMemo(() => {
    if (!firstClass?.starting_equipment_json) return { fixed: [], options: [] };
    try {
      const raw = JSON.parse(firstClass.starting_equipment_json);
      return normalizeStartingEquip(raw);
    } catch {
      return { fixed: [], options: [] };
    }
  }, [firstClass]);

  // Resolve equipment names to Chinese once the equipment database loads
  const resolvedEquip = useMemo(() => {
    return relabelWithZh(startingEquip, eqName);
  }, [startingEquip, allEquipment]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Initialise currency & package choices ----

  useEffect(() => {
    if (gold === 0 && silver === 0 && copper === 0) {
      setCurrency(DEFAULT_STARTING_GOLD, 0, 0);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

  // ---- Equipment lookup map ----

  const equipmentMap = useMemo(() => {
    const map = new Map<string, EquipmentSummary>();
    for (const eq of allEquipment) map.set(eq.id, eq);
    return map;
  }, [allEquipment]);

  /** Resolve an equipment ID to its display name, preferring Chinese */
  const eqName = (id: string) => {
    const eq = equipmentMap.get(id);
    return eq?.name_zh || eq?.name_en || formatEquipId(id);
  };

// ---- Package mode: compute full list of selected items ----

  const packageItems = useMemo(() => {
    // Collect equipment IDs from fixed items
    const ids: string[] = [];
    for (const item of startingEquip.fixed) {
      ids.push(item.equipId);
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
        const sub = categoryChoices[gi];
        if (sub && sub.length > 0) ids.push(...sub);
        continue;
      }
      ids.push(...chosen.equipmentIds);
    }
    return ids;
  }, [startingEquip, packageChoices, categoryChoices]);

  // Track which items were added by the package so we only remove those on sync
  const prevPackageItemsRef = useRef<string[]>([]);

  // Sync package items into the store inventory whenever they change
  useEffect(() => {
    if (activeTab !== 'package') return;
    // Remove only the items that were previously added by the package
    for (const id of prevPackageItemsRef.current) {
      removeInventoryItem(id);
    }
    // Add current package items
    for (const id of packageItems) {
      addInventoryItem(id);
    }
    prevPackageItemsRef.current = [...packageItems];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, packageItems.join(',')]);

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
    let items = allEquipment;
    if (categoryFilter) {
      items = items.filter((e) => e.category === categoryFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      items = items.filter(
        (e) =>
          e.name_en.toLowerCase().includes(q) ||
          e.name_zh?.toLowerCase().includes(q),
      );
    }
    return items;
  }, [allEquipment, categoryFilter, searchQuery]);

  const isInInventory = (id: string) => inventory.some((i) => i.equipmentId === id);

  // ---- Render ----

  return (
    <div className="space-y-6">
      <Tabs defaultValue="package">
        <TabsList>
          <TabsTrigger
            value="package"
            onClick={() => setActiveTab('package')}
          >
            装备包
          </TabsTrigger>
          <TabsTrigger
            value="free"
            onClick={() => setActiveTab('free')}
          >
            自由选购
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
                该职业没有起始装备数据
              </p>
            )}

            {/* Fixed items */}
            {startingEquip.fixed.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">固定装备</h3>
                <div className="grid gap-1.5">
                  {resolvedEquip.fixed.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm"
                    >
                      <Badge variant="secondary" className="text-[10px]">
                        固定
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
              const categoryChoice = group.items.find((i) => i.category);
              const categorySelected =
                categoryChoice != null &&
                packageChoices[groupIdx] === categoryChoice.id &&
                (categoryChoices[groupIdx]?.length ?? 0) > 0;
              return (
                <div key={groupIdx} className="space-y-2">
                  <h3 className="text-sm font-semibold">
                    选择 {group.choose} 项
                    {group.desc && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        ({group.desc})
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
                        setPackageChoices((prev) => ({
                          ...prev,
                          [groupIdx]: val,
                        }));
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
                      setCategoryChoices((prev) => {
                        if (!prev[groupIdx]) return prev;
                        const next = { ...prev };
                        delete next[groupIdx];
                        return next;
                      });
                      setPackageChoices((prev) => ({
                        ...prev,
                        [groupIdx]: val,
                      }));
                    }}
                    className="grid gap-2"
                  >
                    {resolvedEquip.options[groupIdx].items.map((choice) => {
                      const isCat = !!choice.category;
                      const isSelected = packageChoices[groupIdx] === choice.id;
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
                              已选 {categoryChoices[groupIdx].length} / {group.choose}
                            </span>
                          )}
                          {isCat && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.preventDefault();
                                setActiveCategoryGroupIdx(groupIdx);
                                setCategorySelectionDraft(
                                  categoryChoices[groupIdx]
                                    ? [...categoryChoices[groupIdx]]
                                    : [],
                                );
                                setCategoryPickerOpen(true);
                              }}
                            >
                              {categorySelected ? '修改' : '选择'}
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
                <span className="text-muted-foreground">初始资金: </span>
                <span className="font-medium">{DEFAULT_STARTING_GOLD} gp</span>
              </div>
              <Separator orientation="vertical" className="h-5" />
              <div className="text-sm">
                <span className="text-muted-foreground">已花费: </span>
                <span className="font-medium text-destructive">
                  {formatCost(totalSpentCp)}
                </span>
              </div>
              <Separator orientation="vertical" className="h-5" />
              <div className="text-sm">
                <span className="text-muted-foreground">剩余: </span>
                <span className="font-medium text-primary">
                  {formatCurrency(remainingGold, remainingSilver, remainingCopper)}
                </span>
              </div>
            </div>

            {/* Search & filter */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <Input
                  placeholder="搜索装备名称..."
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
                  <SelectValue placeholder="全部分类" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORY_FILTERS.map((cat) => (
                    <SelectItem key={cat.value} value={cat.value}>
                      {cat.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Equipment browser */}
            <ScrollArea className="h-[360px]">
              {loading ? (
                <div className="flex items-center justify-center py-16 text-muted-foreground">
                  加载装备列表中...
                </div>
              ) : filteredEquipment.length === 0 ? (
                <div className="flex items-center justify-center py-16 text-muted-foreground">
                  没有找到匹配的装备
                </div>
              ) : (
                <div className="grid gap-1.5">
                  {filteredEquipment.map((eq) => {
                    const selected = isInInventory(eq.id);
                    return (
                      <Card
                        key={eq.id}
                        className={`cursor-pointer transition-colors hover:bg-accent/50 ${
                          selected
                            ? 'ring-2 ring-primary'
                            : 'ring-1 ring-border'
                        }`}
                        size="sm"
                        onClick={() =>
                          selected
                            ? removeInventoryItem(eq.id)
                            : addInventoryItem(eq.id)
                        }
                      >
                        <CardContent className="flex items-center justify-between py-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm">
                                {eq.name_zh || eq.name_en}
                              </span>
                              {eq.name_zh && (
                                <span className="truncate text-xs text-muted-foreground">
                                  {eq.name_en}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                              <span>{formatCost(eq.cost_cp)}</span>
                              <span>{eq.weight} lb</span>
                              <span>
                                {CATEGORY_ZH[eq.category] || eq.category}
                              </span>
                              {eq.damage_dice && (
                                <span>伤害: {eq.damage_dice}</span>
                              )}
                              {eq.armor_class !== null &&
                                eq.armor_class > 0 && (
                                  <span>AC: {eq.armor_class}</span>
                                )}
                            </div>
                          </div>
                          <Badge
                            variant={selected ? 'default' : 'secondary'}
                            className="ml-2 shrink-0 text-[10px]"
                          >
                            {selected ? '已添加' : '添加'}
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
            已选装备 ({inventory.length} 件
            {totalWeight > 0 && `，总重量 ${totalWeight.toFixed(1)} lb`})
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {inventory.map((item) => {
              const eq = equipmentMap.get(item.equipmentId);
              return (
                <Badge
                  key={item.equipmentId}
                  variant="outline"
                  className="cursor-pointer text-xs hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => removeInventoryItem(item.equipmentId)}
                >
                  {eq?.name_zh || eq?.name_en || item.equipmentId}
                  {item.quantity > 1 && ` x${item.quantity}`}
                  <span className="ml-1 opacity-50">x</span>
                </Badge>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            点击标签可移除装备
          </p>
        </div>
      )}

      {/* ====================================================== */}
      {/* Category sub-picker Dialog                               */}
      {/* ====================================================== */}
      {activeCategoryGroupIdx !== null && (() => {
        const group = startingEquip.options[activeCategoryGroupIdx];
        const catChoice = group?.items.find((i) => i.category);
        if (!group || !catChoice?.category) return null;
        const itemsInCategory = filterEquipmentByCategory(
          allEquipment,
          catChoice.category,
        );
        return (
          <Dialog
            open={categoryPickerOpen}
            onOpenChange={(open) => {
              setCategoryPickerOpen(open);
              if (!open) {
                // Closing without confirming: clear the option selection
                if (categorySelectionDraft.length === 0) {
                  setPackageChoices((prev) => {
                    const next = { ...prev };
                    delete next[activeCategoryGroupIdx];
                    return next;
                  });
                }
                setActiveCategoryGroupIdx(null);
              }
            }}
          >
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>
                  从「{CATEGORY_ZH[catChoice.category] ?? catChoice.category}」中选择 {group.choose} 项
                </DialogTitle>
              </DialogHeader>
              <ScrollArea className="h-[360px] pr-3">
                {itemsInCategory.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-sm text-muted-foreground">
                    <p>该分类下当前没有可选装备</p>
                    <p className="text-xs">
                      （圣徽 / 德鲁伊法器等抽象类别不在装备表中，由 DM 自行决定）
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-1.5">
                    {itemsInCategory.map((eq) => {
                      const isPicked = categorySelectionDraft.includes(eq.id);
                      const atMax =
                        !isPicked &&
                        categorySelectionDraft.length >= group.choose;
                      return (
                        <button
                          key={eq.id}
                          type="button"
                          disabled={atMax}
                          onClick={() => {
                            setCategorySelectionDraft((prev) =>
                              prev.includes(eq.id)
                                ? prev.filter((x) => x !== eq.id)
                                : prev.length < group.choose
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
                                {eq.name_zh || eq.name_en}
                              </span>
                              {eq.name_zh && (
                                <span className="truncate text-xs text-muted-foreground">
                                  {eq.name_en}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                              <span>{formatCost(eq.cost_cp)}</span>
                              <span>{eq.weight} lb</span>
                            </div>
                          </div>
                          <Badge
                            variant={isPicked ? 'default' : 'secondary'}
                            className="ml-2 shrink-0 text-[10px]"
                          >
                            {isPicked ? '已选' : atMax ? '已满' : '选择'}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                )}
              </ScrollArea>
              <DialogFooter>
                <span className="mr-auto text-xs text-muted-foreground">
                  已选 {categorySelectionDraft.length} / {group.choose}
                </span>
                <Button
                  variant="outline"
                  onClick={() => {
                    setPackageChoices((prev) => {
                      const next = { ...prev };
                      delete next[activeCategoryGroupIdx];
                      return next;
                    });
                    setCategoryChoices((prev) => {
                      const next = { ...prev };
                      delete next[activeCategoryGroupIdx];
                      return next;
                    });
                    setCategoryPickerOpen(false);
                    setActiveCategoryGroupIdx(null);
                  }}
                >
                  取消
                </Button>
                <Button
                  disabled={categorySelectionDraft.length !== group.choose}
                  onClick={() => {
                    setCategoryChoices((prev) => ({
                      ...prev,
                      [activeCategoryGroupIdx]: [...categorySelectionDraft],
                    }));
                    setCategoryPickerOpen(false);
                    setActiveCategoryGroupIdx(null);
                  }}
                >
                  确认
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        );
      })()}

    </div>
  );
}
