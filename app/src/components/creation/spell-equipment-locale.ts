import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { equipmentCategoryLabel } from '@/lib/equipment-categories';

// Validation keeps these source strings in the store; translate at render time.
export const SPELL_EQUIPMENT_MESSAGES: Record<string, string> = {
  '完整施法者': 'Full caster', '半施法者': 'Half caster',
  '奇械师施法（向上取半）': 'Artificer casting (half, rounded up)',
  '三分之一施法者': 'Third caster', '契约魔法': 'Pact Magic',
  '法术': 'Spells', '已知法术': 'Known spells', '准备法术': 'Prepared spells',
  '已知/准备法术': 'Known / prepared spells', '戏法': 'Cantrips',
  '法术选择': 'Choose spells', '已知': 'Known', '可准备': 'Prepared',
  '按等级规则组选择': 'Choose from level-specific groups',
  'Lv2 解锁施法能力': 'Spellcasting unlocks at level 2',
  '该角色配置没有施法职业，跳过此步骤': 'This character has no spellcasting classes. You can skip this step.',
  '规则授予的法术选择': 'Spells granted by your choices',
  '种族、子职业和专长的法术候选由数据库 choice 组解析，并按来源分别限制数量': 'Choose the spells granted by your race, subclass or feats. Each source has its own selection limit.',
  '自动获得': 'Automatically granted', '清除': 'Clear', '当前规则组没有可用法术': 'No spells are available for this choice',
  '已从其他来源选择': 'Already selected from another source',
  '法术位（施法次数参考，不影响可选法术数量）': 'Spell slots (casting uses; separate from your spell selection limit)',
  '常规法术位（长休恢复）': 'Regular spell slots (recover on a long rest)',
  '搜索法术': 'Search spells', '搜索中文名、英文名、法术 ID 或学派…': 'Search by Chinese or English name, spell ID or school…',
  '清空法术搜索': 'Clear spell search', '清空搜索': 'Clear search',
  '没有可选择的法术（请确认已选择施法职业且等级足够）': 'No spells available. Check your spellcasting class and level.',
  '专注': 'Concentration', '仪式': 'Ritual', '已选': 'Selected', '规则已授予': 'Granted by a rule',
  '选择': 'Choose', '戏法已满': 'Cantrip limit reached', '已满': 'Limit reached',
  '学派:': 'School:', '施法时间:': 'Casting time:', '距离:': 'Range:', '持续:': 'Duration:', '未知': 'Unknown',
  '正在加载职业施法数据…': 'Loading class spellcasting…', '正在加载职业施法数据...': 'Loading class spellcasting…',
  '职业施法数据加载失败，请重新加载': 'Could not load class spellcasting. Retry to continue.',
  '职业施法数据加载失败：': 'Could not load class spellcasting. ',
  '正在加载数据库法术选择…': 'Loading granted spell choices…', '正在加载数据库法术选择...': 'Loading granted spell choices…',
  '数据库法术选择加载失败，请重新加载': 'Could not load granted spell choices. Retry to continue.',
  '数据库法术选择加载失败：': 'Could not load granted spell choices. ',
  '请完成全部数据库法术选择': 'Complete all granted spell choices',
  '正在加载职业法术列表…': 'Loading class spells…', '职业法术列表加载失败，请重新加载': 'Could not load class spells. Retry to continue.',
  '职业法术列表加载失败：': 'Could not load class spells. ', '加载法术列表中...': 'Loading spells…',
  '请按额度选满戏法与已知/准备法术': 'Select your full allowance of cantrips and known or prepared spells',
  '有职业的法术名额超额，请切到「已选」调整。': 'A class exceeds its allowance. Switch to Selected to adjust your choices.',
  '重新加载': 'Retry', '全部': 'All', '全部分类': 'All categories', '全部工具': 'All tools',
  '装备包': 'Equipment package', '自由选购': 'Buy equipment', '固定装备': 'Fixed equipment', '固定': 'Fixed',
  '该职业没有起始装备数据': 'No starting equipment is available for this class',
  '初始资金:': 'Starting funds:', '已花费:': 'Spent:', '剩余:': 'Remaining:',
  '搜索装备名称...': 'Search Chinese or English equipment names…',
  '加载装备列表中...': 'Loading equipment…', '没有找到匹配的装备': 'No matching equipment',
  '伤害:': 'Damage:', '已添加': 'Added', '添加': 'Add', '资金不足': 'Not enough funds',
  '已装备': 'Equipped', '装备': 'Equip', '移除': 'Remove', '修改': 'Change',
  '免费': 'Free', '取消': 'Cancel', '确认': 'Confirm', '关闭': 'Close',
  '该分类下当前没有可选装备': 'No equipment is available in this category',
  '此分类映射异常，请返回并选择其他装备，或联系维护者。': 'This equipment category is unavailable. Choose another option or contact the maintainer.',
  '正在加载起始装备数据…': 'Loading starting equipment…', '正在加载起始装备数据...': 'Loading starting equipment…',
  '起始装备数据加载失败，请重新加载': 'Could not load starting equipment. Retry to continue.',
  '起始装备数据加载失败：': 'Could not load starting equipment. ',
  '无法找到首个职业的起始装备规则': 'No starting equipment rules were found for your first class',
  '起始装备规则格式无效': 'The starting equipment rules have an invalid format',
  '请完成起始装备包的全部选择': 'Complete all starting equipment choices',
  '自由选购金额已超过初始资金': 'Equipment costs exceed your starting funds',
  '冒险装备': 'Adventuring gear', '武器': 'Weapons', '护甲': 'Armor', '工匠工具': 'Artisan’s tools',
  '游戏器具': 'Gaming sets', '乐器': 'Musical instruments', '坐骑与载具': 'Mounts and vehicles',
  '玩家手册 2014': 'Player’s Handbook 2014', '珊娜萨的万事指南': 'Xanathar’s Guide to Everything',
  '塔莎的万事坩埚': 'Tasha’s Cauldron of Everything', '魔邓肯的众敌卷册': 'Mordenkainen’s Tome of Foes',
  '瓦罗的怪物指南': 'Volo’s Guide to Monsters', '多元宇宙的怪物': 'Monsters of the Multiverse',
  '费资本的巨龙宝库': 'Fizban’s Treasury of Dragons', '毕格比巨献：巨人之荣耀': 'Bigby Presents: Glory of the Giants', '未知来源': 'Unknown source',
};

export function spellEquipmentText(message: string | null | undefined, language: string): string {
  if (!message) return '';
  if (language.startsWith('zh')) return message;
  if (SPELL_EQUIPMENT_MESSAGES[message] !== undefined) return SPELL_EQUIPMENT_MESSAGES[message];
  const unsupported = message.match(/^尚未实现动态选择类型：(.*)$/);
  if (unsupported) return `This choice type is not supported yet: ${unsupported[1]}`;
  const empty = message.match(/^选择 (.*) 没有解析出候选项。$/);
  if (empty) return `No options were found for choice ${empty[1]}.`;
  return message;
}

const EQUIPMENT_DESCRIPTION_ZH: Record<string, string> = {
  '(a) a greataxe or (b) any martial melee weapon': '(a) 巨斧，或 (b) 任意军用近战武器',
  '(a) two handaxes or (b) any simple weapon': '(a) 两把手斧，或 (b) 任意简易武器',
  '(a) a rapier, (b) a longsword, or (c) any simple weapon': '(a) 刺剑、(b) 长剑，或 (c) 任意简易武器',
  '(a) a diplomat’s pack or (b) an entertainer’s pack': '(a) 外交官套组，或 (b) 艺人套组',
  '(a) a lute or (b) any other musical instrument': '(a) 鲁特琴，或 (b) 任意其他乐器',
  '(a) a mace or (b) a warhammer (if proficient)': '(a) 硬头锤，或 (b) 战锤（需熟练）',
  '(a) scale mail, (b) leather armor, or (c) chain mail (if proficient)': '(a) 鳞甲、(b) 皮甲，或 (c) 链甲（需熟练）',
  '(a) a light crossbow and 20 bolts or (b) any simple weapon': '(a) 轻弩与 20 支弩矢，或 (b) 任意简易武器',
  '(a) a priest’s pack or (b) an explorer’s pack': '(a) 祭司套组，或 (b) 探索者套组',
  'holy symbol': '圣徽', 'druidic focus': '德鲁伊法器', 'any simple weapon': '任意简易武器',
  '(a) a wooden shield or (b) any simple weapon': '(a) 木盾，或 (b) 任意简易武器',
  '(a) a scimitar or (b) any simple melee weapon': '(a) 弯刀，或 (b) 任意简易近战武器',
  '(a) chain mail or (b) leather armor, longbow, and 20 arrows': '(a) 链甲，或 (b) 皮甲、长弓与 20 支箭',
  '(a) a martial weapon and a shield or (b) two martial weapons': '(a) 一把军用武器和一面盾牌，或 (b) 两把军用武器',
  '(a) a light crossbow and 20 bolts or (b) two handaxes': '(a) 轻弩与 20 支弩矢，或 (b) 两把手斧',
  '(a) a dungeoneer’s pack or (b) an explorer’s pack': '(a) 地城探索者套组，或 (b) 探索者套组',
  '(a) a shortsword or (b) any simple weapon': '(a) 短剑，或 (b) 任意简易武器',
  '(a) five javelins or (b) any simple melee weapon': '(a) 五支标枪，或 (b) 任意简易近战武器',
  '(a) scale mail or (b) leather armor': '(a) 鳞甲，或 (b) 皮甲',
  '(a) two shortswords or (b) two simple melee weapons': '(a) 两把短剑，或 (b) 两把简易近战武器',
  '(a) a rapier or (b) a shortsword': '(a) 刺剑，或 (b) 短剑',
  '(a) a shortbow and quiver of 20 arrows or (b) a shortsword': '(a) 短弓与装有 20 支箭的箭袋，或 (b) 短剑',
  '(a) a burglar’s pack, (b) a dungeoneer’s pack, or (c) an explorer’s pack': '(a) 窃贼套组、(b) 地城探索者套组，或 (c) 探索者套组',
  '(a) a component pouch or (b) an arcane focus': '(a) 施法材料包，或 (b) 奥术法器',
  '(a) a scholar’s pack or (b) a dungeoneer’s pack': '(a) 学者套组，或 (b) 地城探索者套组',
  '(a) a quarterstaff or (b) a dagger': '(a) 长棍，或 (b) 匕首',
  '(a) a scholar’s pack or (b) an explorer’s pack': '(a) 学者套组，或 (b) 探索者套组',
};

export function useSpellEquipmentLocale() {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const isZh = language.startsWith('zh');
  const tx = useCallback((message: string | null | undefined) => spellEquipmentText(message, language), [language]);
  const ruleName = useCallback((rule: { name_zh?: string | null; name_en?: string | null; id?: string; option_id?: string } | undefined | null) => {
    if (!rule) return '';
    return (isZh ? rule.name_zh || rule.name_en : rule.name_en || rule.name_zh) || rule.id || rule.option_id || '';
  }, [isZh]);
  const categoryName = useCallback((id: string) => isZh
    ? equipmentCategoryLabel(id)
    : id.replace(/-/g, ' ').replace(/^./, (letter) => letter.toUpperCase()), [isZh]);
  const equipmentDescription = useCallback((description: string) => isZh
    ? EQUIPMENT_DESCRIPTION_ZH[description] ?? description : description, [isZh]);
  return { tx, isZh, ruleName, categoryName, equipmentDescription };
}
