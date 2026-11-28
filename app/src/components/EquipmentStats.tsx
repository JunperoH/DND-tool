import type { EquipmentData, WeaponAttackProfile } from '@/engine/types';
import { parseJson } from '@/engine/types';
import { weaponGripDice } from '../../shared/weapon-styles';
import { equipmentCategoryLabel } from '@/lib/equipment-categories';

type EquipmentInfo = Partial<EquipmentData> & { description_zh?: string | null; description_en?: string | null };
const damageNames: Record<string, string> = { slashing: '挥砍', piercing: '穿刺', bludgeoning: '钝击', acid: '强酸', cold: '寒冷', fire: '火焰', force: '力场', lightning: '闪电', necrotic: '黯蚀', poison: '毒素', psychic: '心灵', radiant: '光耀', thunder: '雷鸣' };
const propertiesZh: Record<string, string> = { finesse: '灵巧', light: '轻型', heavy: '重型', thrown: '投掷', 'two-handed': '双手', versatile: '两用', reach: '触及', loading: '装填', ammunition: '弹药', special: '特殊' };
const subtypeZh: Record<string, string> = { 'simple melee': '简易近战武器', 'simple ranged': '简易远程武器', 'martial melee': '军用近战武器', 'martial ranged': '军用远程武器', light: '轻型护甲', medium: '中型护甲', heavy: '重型护甲', shield: '盾牌' };
const signed = (value: number) => value >= 0 ? '+' + value : String(value);
const formula = (dice: string, bonus: number) => dice + (bonus ? ' ' + signed(bonus) : '');

/** Item numbers stay visible outside the editor. Draft previews and saved records use the same fields. */
export function EquipmentStats({ equipment, bonus, zh, attack, dexModifier, magical = false, compact = false }: {
  equipment: EquipmentInfo; bonus: number; zh: boolean; magical?: boolean; dexModifier?: number; compact?: boolean;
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
  const visibleFields = compact ? primaryNames.flatMap(name => fields.filter(field => field[0] === name)) : fields;
  if (compact && !visibleFields.length) return null;
  return <div className="@container space-y-2" data-testid={compact ? 'equipment-summary' : 'equipment-stats'}>
    {!!visibleFields.length && <dl className="grid grid-cols-2 gap-x-5 gap-y-2 rounded border border-border bg-muted/40 p-3 @min-[42rem]:grid-cols-3">
      {visibleFields.map(([name, value]) => <div key={name} className="min-w-0"><dt className="text-xs text-muted-foreground">{name}</dt><dd className={'mt-0.5 break-words font-medium tabular-nums' + (compact ? ' text-base' : '')}>{value}</dd></div>)}
    </dl>}
    {!compact && (equipment.description_zh || equipment.description_en) && <details className="rounded border border-border px-3 py-1"><summary className="min-h-11 cursor-pointer py-3 font-medium">{l('基础装备完整说明', 'Full base equipment description')}</summary><p className="pb-3 whitespace-pre-wrap [overflow-wrap:anywhere]">{zh ? equipment.description_zh || equipment.description_en : equipment.description_en || equipment.description_zh}</p></details>}
  </div>;
}
