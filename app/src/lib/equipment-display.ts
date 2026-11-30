import type { EquipmentData, WeaponAttackProfile } from '../engine/types.js';
import { parseJson } from '../engine/types.js';
import { weaponGripDice } from '../../shared/weapon-styles.js';
import { equipmentCategoryLabel } from './equipment-categories.js';

export type EquipmentInfo = Partial<EquipmentData> & { description_zh?: string | null; description_en?: string | null };
const damageNames: Record<string, string> = { slashing: '挥砍', piercing: '穿刺', bludgeoning: '钝击', acid: '强酸', cold: '寒冷', fire: '火焰', force: '力场', lightning: '闪电', necrotic: '黯蚀', poison: '毒素', psychic: '心灵', radiant: '光耀', thunder: '雷鸣' };
const propertiesZh: Record<string, string> = { finesse: '灵巧', light: '轻型', heavy: '重型', thrown: '投掷', 'two-handed': '双手', versatile: '两用', reach: '触及', loading: '装填', ammunition: '弹药', special: '特殊' };
const subtypeZh: Record<string, string> = { 'simple melee': '简易近战武器', 'simple ranged': '简易远程武器', 'martial melee': '军用近战武器', 'martial ranged': '军用远程武器', light: '轻型护甲', medium: '中型护甲', heavy: '重型护甲', shield: '盾牌' };
const signed = (value: number) => value >= 0 ? '+' + value : String(value);
const formula = (dice: string, bonus: number) => dice + (bonus ? ' ' + signed(bonus) : '');

/** Calculate the same equipment labels and numbers for saved rows and draft previews. */
export function equipmentStatFields({ equipment, bonus, zh, attack, dexModifier, magical = false }: {
  equipment: EquipmentInfo; bonus: number; zh: boolean; magical?: boolean; dexModifier?: number;
  attack?: Pick<WeaponAttackProfile, 'attackBonus' | 'damageDice' | 'damageBonus' | 'proficient' | 'ability'>;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  const subtype = equipment.subcategory?.toLowerCase() ?? '';
  const properties = parseJson<string[]>(equipment.properties_json ?? null, []);
  const damageType = zh ? damageNames[equipment.damage_type_id ?? ''] || equipment.damage_type_id || '' : equipment.damage_type_id || '';
  const range = parseJson<{ normal?: number; long?: number }>(equipment.weapon_range_json ?? null, {});
  const fields: Array<[string, string]> = [];
  if (equipment.category) fields.push([l('类型', 'Type'), zh ? subtypeZh[subtype] || equipmentCategoryLabel(equipment.category) : equipment.subcategory || equipment.category.replaceAll('-', ' ')]);
  if (equipment.category === 'weapon') {
    fields.push([l('基础伤害', 'Base damage'), (equipment.damage_dice ?? '—') + ' ' + damageType]);
    if (properties.includes('versatile')) {
      let twoHanded = '';
      try { twoHanded = weaponGripDice({ id: equipment.id ?? '', name_en: '', name_zh: null, category: 'weapon', subcategory: equipment.subcategory ?? null,
        damage_dice: equipment.damage_dice ?? null, damage_type_id: equipment.damage_type_id ?? null, properties_json: equipment.properties_json ?? null }, 'two', 'melee'); } catch { /* An uncommon weapon may define its two-handed damage in the rule description. */ }
      fields.push([l('双手基础伤害', 'Two-handed base damage'), twoHanded ? twoHanded + ' ' + damageType : l('见装备说明', 'See equipment description')]);
    }
    fields.push([l('魔法加值', 'Enhancement'), l('命中与伤害各 ', 'Attack and damage ') + signed(bonus)]);
    fields.push([l('武器属性', 'Weapon properties'), properties.length ? properties.map(key => zh ? propertiesZh[key] || key : key.replaceAll('-', ' ')).join(' · ') : l('无', 'None')]);
    if (!subtype.includes('ranged')) fields.push([l('近战触及', 'Melee reach'), (properties.includes('reach') ? 10 : 5) + l(' 尺', ' ft')]);
    if (subtype.includes('ranged') || properties.includes('thrown')) fields.push([properties.includes('thrown') ? l('投掷射程', 'Thrown range') : l('射程', 'Range'), range.normal != null ? range.normal + (range.long ? ' / ' + range.long : '') + l(' 尺', ' ft') : l('见装备说明', 'See equipment description')]);
    if (attack) {
      fields.push([l('角色基础命中', 'Character base attack'), 'd20 ' + signed(attack.attackBonus)]);
      fields.push([l('角色基础伤害', 'Character base damage'), formula(attack.damageDice, attack.damageBonus) + ' ' + damageType]);
      fields.push([l('使用属性 / 熟练', 'Ability / proficiency'), (zh ? ({ str: '力量', dex: '敏捷', con: '体质', int: '智力', wis: '感知', cha: '魅力' })[attack.ability] : attack.ability.toUpperCase()) + ' · ' + (attack.proficient ? l('熟练', 'Proficient') : l('不熟练', 'Not proficient'))]);
    }
  }
  if (equipment.category === 'armor' && equipment.armor_class != null) {
    const shield = subtype === 'shield';
    const baseAc = equipment.armor_class - bonus;
    fields.push([shield ? l('基础盾牌 AC', 'Base shield AC') : l('基础护甲 AC', 'Base armor AC'), shield ? signed(baseAc) : String(baseAc)]);
    fields.push([l('额外 AC', 'Extra AC'), signed(bonus)]);
    if (shield) fields.push([l('装备后的 AC 贡献', 'Equipped AC contribution'), l('提供 AC ', 'AC contribution ') + signed(equipment.armor_class)]);
    else {
      const dexCap = subtype === 'heavy' ? 0 : equipment.dex_bonus_max;
      fields.push([l('AC 计算方式', 'AC formula'), String(equipment.armor_class) + (dexCap === 0 ? l('（不加敏捷）', ' (no DEX)') : l(' + 敏捷调整值', ' + DEX modifier') + (dexCap != null ? l('（至多 +', ' (maximum +') + dexCap + l('）', ')') : ''))]);
      if (dexModifier != null) fields.push([l('你的护甲 AC（不含盾牌）', 'Your armor AC (excluding shield)'), String(equipment.armor_class + (dexCap === 0 ? 0 : Math.min(dexModifier, dexCap ?? Infinity)))]);
      fields.push([l('力量要求', 'Strength requirement'), equipment.str_minimum ? String(equipment.str_minimum) : l('无', 'None')]);
      fields.push([l('隐匿检定', 'Stealth checks'), equipment.stealth_disadvantage ? l('劣势', 'Disadvantage') : l('无装备惩罚', 'No equipment penalty')]);
    }
  }
  if (equipment.cost_cp != null) fields.push([l('规则参考价', 'Rule reference price'), bonus > 0 || magical ? l('由 DM 决定', 'Determined by DM') : equipment.cost_cp / 100 + ' gp']);
  const primaryNames = equipment.category === 'weapon'
    ? [attack ? l('角色基础命中', 'Character base attack') : l('基础伤害', 'Base damage'),
      ...(attack ? [l('角色基础伤害', 'Character base damage')] : [l('双手基础伤害', 'Two-handed base damage')]), l('魔法加值', 'Enhancement')]
    : equipment.subcategory?.toLowerCase() === 'shield'
      ? [l('装备后的 AC 贡献', 'Equipped AC contribution'), l('基础盾牌 AC', 'Base shield AC'), l('额外 AC', 'Extra AC')]
      : [l('你的护甲 AC（不含盾牌）', 'Your armor AC (excluding shield)'), l('AC 计算方式', 'AC formula'), l('额外 AC', 'Extra AC')];
  return { full: fields, summary: primaryNames.flatMap(name => fields.filter(field => field[0] === name)) };
}

export function inventoryCalculation({ category, mode, hasStats, equipped, fixedAc, bonus, attack, zh }: {
  category?: string; mode: string; hasStats: boolean; equipped: boolean; fixedAc?: number; bonus: number; attack: boolean; zh: boolean;
}) {
  const l = (cn: string, en: string) => zh ? cn : en;
  let calculation = l('说明记录；使用效果按 DM 裁定。', 'Reference record; effects are adjudicated by the DM.');
  if (mode !== 'retained') calculation = mode === 'merged' ? l('已融入形态，当前无法使用。', 'Merged into the form; unavailable.')
    : mode === 'dropped' ? l('物品在地上，需要先取回。', 'On the ground; retrieve before use.')
      : l('需确认此形态能够携带或使用。', 'Confirm this form can carry or use this item.');
  else if (['weapon', 'armor'].includes(category ?? '') && !hasStats) calculation = l('规则计算暂不可用，显示已保存的装备数据。', 'Rules calculation is unavailable; showing saved item data.');
  else if (category === 'armor') calculation = !equipped ? l('未装备，当前不计入角色 AC。', 'Unequipped; not included in character AC.')
    : fixedAc !== undefined ? l('已装备；AC 已手动固定，以上为装备参考值。', 'Equipped; AC is manually fixed. Item values above are for reference.')
      : bonus ? l('已装备，参与自动 AC 计算；额外 AC 已计入。', 'Equipped; included in automatic AC calculation, including extra AC.')
        : l('已装备，按基础装备参与自动 AC 计算。', 'Equipped; base equipment values are included in automatic AC calculation.');
  else if (category === 'weapon') calculation = !equipped ? l('未装备，以上为参考攻击数据。', 'Unequipped; reference attack values are shown above.')
    : attack ? bonus ? l('基础攻击已计算；魔法加值已计入命中和伤害。', 'Base attack calculated; enhancement is included in attack and damage.')
      : l('基础攻击已计算；当前魔法加值为 0。', 'Base attack calculated; current enhancement is 0.')
      : l('基础攻击数据暂不可用。', 'Base attack data is currently unavailable.');
  return calculation;
}
