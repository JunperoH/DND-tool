export interface EquipmentCategoryItem {
  id: string;
  category: string;
  subcategory: string | null;
}

const CATEGORY_LABELS: Record<string, string> = {
  'adventuring-gear': '冒险装备',
  ammunition: '弹药',
  armor: '护甲',
  'arcane-foci': '奥术法器',
  'artisans-tools': '工匠工具',
  'druidic-foci': '德鲁伊法器',
  'equipment-packs': '装备套组',
  'gaming-set': '游戏器具',
  'gaming-sets': '游戏器具',
  'heavy-armor': '重甲',
  'holy-symbols': '圣徽',
  kits: '工具套组',
  'light-armor': '轻甲',
  'martial-melee-weapons': '军用近战武器',
  'martial-ranged-weapons': '军用远程武器',
  'martial-weapons': '军用武器',
  'melee-weapons': '近战武器',
  'medium-armor': '中甲',
  mount: '坐骑与载具',
  'mounts-and-vehicles': '坐骑与载具',
  'mounts-and-other-animals': '坐骑与其他动物',
  'musical-instrument': '乐器',
  'musical-instruments': '乐器',
  'other-tools': '其他工具',
  'ranged-weapons': '远程武器',
  shields: '盾牌',
  'simple-melee-weapons': '简易近战武器',
  'simple-ranged-weapons': '简易远程武器',
  'simple-weapons': '简易武器',
  'standard-gear': '常规装备',
  'tack-harness-and-drawn-vehicles': '鞍具、挽具与畜力车辆',
  tools: '工具',
  vehicle: '坐骑与载具',
  'waterborne-vehicles': '水上载具',
  weapon: '武器',
};

const ARCANE_FOCI = new Set(['crystal', 'orb', 'rod', 'staff', 'wand']);
const DRUIDIC_FOCI = new Set([
  'sprig-of-mistletoe',
  'totem',
  'wooden-staff',
  'yew-wand',
]);
const HOLY_SYMBOLS = new Set(['amulet', 'emblem', 'reliquary']);
const EQUIPMENT_PACKS = new Set([
  'burglars-pack',
  'diplomats-pack',
  'dungeoneers-pack',
  'entertainers-pack',
  'explorers-pack',
  'priests-pack',
  'scholars-pack',
]);
const KITS = new Set([
  'climbers-kit',
  'disguise-kit',
  'forgery-kit',
  'herbalism-kit',
  'healers-kit',
  'mess-kit',
  'poisoners-kit',
]);

export function equipmentCategoryLabel(categoryId: string): string {
  return CATEGORY_LABELS[categoryId] ?? categoryId;
}

export function filterEquipmentByCategory<T extends EquipmentCategoryItem>(
  items: T[],
  categoryId: string,
): T[] {
  switch (categoryId) {
    case 'arcane-foci':
      return items.filter((item) => ARCANE_FOCI.has(item.id));
    case 'druidic-foci':
      return items.filter((item) => DRUIDIC_FOCI.has(item.id));
    case 'holy-symbols':
      return items.filter((item) => HOLY_SYMBOLS.has(item.id));
    case 'equipment-packs':
      return items.filter((item) => EQUIPMENT_PACKS.has(item.id));
    case 'kits':
      return items.filter((item) => KITS.has(item.id));
    case 'simple-weapons':
      return items.filter(
        (item) => item.category === 'weapon'
          && (item.subcategory ?? '').startsWith('Simple'),
      );
    case 'martial-weapons':
      return items.filter(
        (item) => item.category === 'weapon'
          && (item.subcategory ?? '').startsWith('Martial'),
      );
    case 'simple-melee-weapons':
      return items.filter(
        (item) => item.category === 'weapon'
          && item.subcategory === 'Simple Melee',
      );
    case 'simple-ranged-weapons':
      return items.filter(
        (item) => item.category === 'weapon'
          && item.subcategory === 'Simple Ranged',
      );
    case 'martial-melee-weapons':
      return items.filter(
        (item) => item.category === 'weapon'
          && item.subcategory === 'Martial Melee',
      );
    case 'martial-ranged-weapons':
      return items.filter(
        (item) => item.category === 'weapon'
          && item.subcategory === 'Martial Ranged',
      );
    case 'melee-weapons':
      return items.filter(
        (item) => item.category === 'weapon'
          && (item.subcategory ?? '').endsWith('Melee'),
      );
    case 'ranged-weapons':
      return items.filter(
        (item) => item.category === 'weapon'
          && (item.subcategory ?? '').endsWith('Ranged'),
      );
    case 'artisans-tools':
      return items.filter(
        (item) => item.category === 'tools'
          && item.subcategory === "Artisan's Tools",
      );
    case 'gaming-set':
    case 'gaming-sets':
      return items.filter(
        (item) => item.category === 'tools'
          && item.subcategory === 'Gaming Sets',
      );
    case 'musical-instrument':
    case 'musical-instruments':
      return items.filter(
        (item) => item.category === 'tools'
          && item.subcategory === 'Musical Instrument',
      );
    case 'other-tools':
      return items.filter(
        (item) => item.category === 'tools'
          && item.subcategory === 'Other Tools',
      );
    case 'light-armor':
      return items.filter(
        (item) => item.category === 'armor' && item.subcategory === 'Light',
      );
    case 'medium-armor':
      return items.filter(
        (item) => item.category === 'armor' && item.subcategory === 'Medium',
      );
    case 'heavy-armor':
      return items.filter(
        (item) => item.category === 'armor' && item.subcategory === 'Heavy',
      );
    case 'shields':
      return items.filter(
        (item) => item.category === 'armor' && item.subcategory === 'Shield',
      );
    case 'mount':
    case 'vehicle':
      return items.filter((item) => item.category === 'mounts-and-vehicles');
    default:
      return items.filter((item) => item.category === categoryId);
  }
}
