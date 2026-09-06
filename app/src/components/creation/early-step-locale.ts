import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

// These stable source strings are also used by validation state. Translate only
// when rendering; language changes must never rewrite stored character choices.
export const EARLY_STEP_MESSAGES = {
  '建卡起点': 'Start your character',
  '规则设定': 'Rule sources',
  '玩家手册 2014 始终启用。勾选本次建卡允许使用的扩展模组，后续页面只显示这些来源的内容。': 'The 2014 Player’s Handbook is always enabled. Choose the expansions allowed for this character; later steps show content from these sources.',
  '已启用': 'Enabled', '本扩展': 'expansions', '玩家手册 2014': 'Player’s Handbook 2014',
  '固定启用': 'Always enabled', '十二个基础职业、核心种族、背景、专长与法术规则': 'Twelve core classes, core races, backgrounds, feats and spells',
  '可选扩展模组': 'Optional expansions', '仅核心规则': 'Core rules only', '全部启用': 'Enable all',
  '子职、专长与法术': 'Subclasses, feats and spells', '奇械师、子职与可选规则': 'Artificer, subclasses and optional rules',
  '亚种、血脉与专长': 'Subraces, lineages and feats', '怪物种族与亚种': 'Monstrous races and subraces',
  '多元宇宙可玩种族': 'Playable races of the multiverse', '龙裔、子职、专长与法术': 'Dragonborn, subclasses, feats and spells',
  '巨人主题背景、专长与子职': 'Giant-themed backgrounds, feats and subclasses',
  '修改规则来源会清空已经填写的建卡内容，以免角色继续引用已停用的规则。是否继续？': 'Changing rule sources clears your current character draft because it may use disabled rules. Continue?',
  '珊娜萨的万事指南': 'Xanathar’s Guide to Everything', '塔莎的万事坩埚': 'Tasha’s Cauldron of Everything',
  '魔邓肯的众敌卷册': 'Mordenkainen’s Tome of Foes', '瓦罗的怪物指南': 'Volo’s Guide to Monsters',
  '多元宇宙的怪物': 'Monsters of the Multiverse', '费资本的巨龙宝库': 'Fizban’s Treasury of Dragons',
  '毕格比巨献：巨人之荣耀': 'Bigby Presents: Glory of the Giants', '未知来源': 'Unknown source',
  '加载中...': 'Loading…', '重新加载': 'Retry', '清除': 'Clear', '已选': 'Selected', '已选择': 'Selected',
  '选择种族': 'Choose a race', '种族': 'Race', '子种族 / 变体': 'Subrace / variant',
  '从规则来源分组的菜单中选择，详细能力只显示当前种族。': 'Choose from the menu grouped by rule source. Details below describe the selected race.',
  '请选择子种族': 'Choose a subrace', '该种族没有子种族': 'This race has no subraces', '请先选择种族': 'Choose a race first',
  '基础种族（不使用变体）': 'Base race (no variant)', '速度': 'Speed', '尺': 'ft.', '体型': 'Size',
  '属性加值': 'Ability bonuses', '无固定加值': 'No fixed bonuses', '语言': 'Languages', '种族特性': 'Racial traits',
  '尚未选择种族': 'No race selected', '选择后将在这里显示属性、语言与种族特性。': 'Select a race to see ability bonuses, languages and racial traits.',
  '正在加载种族规则选择...': 'Loading racial choices…', '种族详细规则加载失败：': 'Could not load race details. ',
  '种族规则选择加载失败：': 'Could not load racial choices. ', '种族规则选择': 'Racial choices',
  '以下候选项直接来自 PHB 2014 规则数据库': 'Options come from your enabled rule sources.',
  '种族数据加载失败': 'Could not load races', '无法连接规则数据库，请确认本地规则服务正在运行后重试。': 'Cannot connect to the rule database. Check that the local rule service is running, then retry.',
  '正在加载种族数据…': 'Loading races…', '种族数据加载失败，请重新加载': 'Could not load races. Retry to continue.',
  '请选择一个种族': 'Choose a race', '请选择该种族的一个子种族': 'Choose a subrace for this race',
  '种族详细规则加载失败': 'Could not load race details', '正在加载种族规则选择…': 'Loading racial choices…',
  '种族规则选择加载失败': 'Could not load racial choices', '请完成全部种族规则选择': 'Complete all racial choices',
  '选择职业': 'Choose classes', '支持多职业，可添加多个职业进行兼职': 'Choose more than one class to create a multiclass character.',
  '总等级:': 'Total level:', '豁免:': 'Saving throws:', '可选技能 (': 'Skill choices (', '等级:': 'Level:', '已选职业:': 'Selected classes:',
  '完整施法者': 'Full caster', '半施法者': 'Half caster', '奇械师施法（向上取半）': 'Artificer casting (half, rounded up)',
  '三分之一施法者': 'Third caster', '契约魔法': 'Pact Magic', '无': 'None', '无法术位': 'No spell slots',
  '正在加载职业数据…': 'Loading classes…', '职业数据加载失败，请重新加载': 'Could not load classes. Retry to continue.',
  '请至少选择一个职业': 'Choose at least one class', '角色总等级必须在 1–20 级之间': 'Total character level must be between 1 and 20',
  '职业数据加载失败：': 'Could not load classes. ', '背景数据加载失败：': 'Could not load backgrounds. ',
  '选择背景': 'Choose a background', '背景决定了你的角色在冒险之前的经历和身份': 'Your background describes your character’s life and experiences before adventuring.',
  '自设背景': 'Custom background', '任选两项技能熟练，工具熟练与额外语言合计任选两项。': 'Choose two skill proficiencies, plus a total of two tool proficiencies or extra languages.',
  '特性和初始装备分别借用一个既有背景。': 'Choose a feature and starting equipment from existing backgrounds.',
  '工具熟练:': 'Tool proficiencies:', '已选背景:': 'Selected background:', '背景选择加载失败：': 'Could not load background choices. ',
  '背景规则选择': 'Background choices', '配置自设背景': 'Customize your background', '背景名称': 'Background name',
  '例如：边境抄写员': 'For example: Frontier Scribe', '技能熟练（选 2 项）': 'Skill proficiencies (choose 2)',
  '工具与额外语言（合计选 2 项）': 'Tools and extra languages (choose 2 total)', '工具熟练': 'Tool proficiencies', '额外语言': 'Extra languages',
  '借用背景特性': 'Background feature', '借用背景装备包': 'Background equipment package', '请选择': 'Choose an option',
  '正在加载背景数据…': 'Loading backgrounds…', '背景数据加载失败，请重新加载': 'Could not load backgrounds. Retry to continue.',
  '请选择一个背景': 'Choose a background', '正在加载背景规则选择…': 'Loading background choices…',
  '背景规则选择加载失败': 'Could not load background choices', '请完成全部背景规则选择': 'Complete all background choices',
  '请填写自设背景名称': 'Enter a custom background name', '请选择两项不同的技能熟练': 'Choose two different skill proficiencies',
  '工具熟练与额外语言需合计选择两项': 'Choose a total of two tool proficiencies or extra languages',
  '请选择一个既有背景特性': 'Choose an existing background feature', '请选择一个既有背景装备包': 'Choose an existing background equipment package',
  '属性分配': 'Ability scores', '购点法': 'Point buy', '掷骰法': 'Roll dice', '自由输入': 'Manual entry',
  '剩余': 'Remaining', '点': 'points', '标准数组': 'Standard array', '需分配全部 27 点（还差': 'Allocate all 27 points (remaining:', '点）': 'points)',
  '花费': 'Cost', '购点费用参考': 'Point buy costs', '掷骰法 (4d6 去最低)': 'Roll dice (4d6, drop lowest)',
  '每次投 4 枚骰子，去掉最低值，将剩余 3 枚的和作为属性值。生成 5 组，选 1 组分配。': 'Roll four dice, drop the lowest, and add the other three. Generate five sets and choose one to assign.',
  '掷骰': 'Roll dice', '重新掷骰': 'Roll again', '选择一组数值（点击选取）': 'Choose a set of scores', '第': 'Set', '组': 'set', '总': 'Total', '修': 'Mods',
  '已选第': 'Selected set', '组 — 掷出的值': '— rolled values', '选择': 'Choose', '全部分配完成': 'All scores assigned',
  '点击"掷骰"按钮生成 5 组属性值': 'Select “Roll dice” to generate five sets of ability scores.',
  '自由输入属性值，范围 1–30。适用于 DM 自定义或特殊规则的角色。': 'Enter scores from 1 to 30, for characters using custom or special rules approved by your DM.',
  '加载种族数据...': 'Loading race data…', '正在加载种族属性加值…': 'Loading racial ability bonuses…',
  '种族属性加值': 'Racial ability bonuses', '加值方式': 'Bonus allocation', '默认加值': ' default bonuses', '种族加值': 'Racial bonuses',
  '来源规则自定义分配': 'Assign bonuses from source rules', '自定义分配（塔莎规则）': 'Customize bonuses (Tasha’s rules)',
  '该种族无属性加值': 'This race has no ability bonuses', '原始加值包:': 'Original bonuses:', '分配完成': 'Assignment complete',
  '请选择属性': 'Choose an ability', '属性总览': 'Ability score summary', '属性': 'Ability', '基础值': 'Base', '最终值': 'Total', '修正': 'Modifier', '不足27点': 'Allocate all 27 points',
  '每一笔种族加值必须分配给不同属性': 'Assign each racial bonus to a different ability', '种族加值不能令属性超过 20': 'Racial bonuses cannot raise an ability score above 20',
  '技能与熟练项': 'Skills and proficiencies', '加载失败：': 'Could not load data. ', '背景技能': 'Background skills', '种族技能': 'Racial skills',
  '职业技能选择': 'Class skill choices', '清空职业技能': 'Clear class skills',
  '当前职业没有可选技能；多职业只有吟游诗人、游侠和游荡者额外获得一个技能。': 'No skill choices for these classes. Multiclassing into bard, ranger or rogue grants one additional skill.',
  '职业工具与乐器': 'Class tools and instruments', '当前工具熟练': 'Current tool proficiencies', '双倍熟练': 'Expertise', '有熟练': 'Proficient',
  '重复熟练替代': 'Replace duplicate proficiencies',
  '2014规则：从两个来源获得同一种熟练时，不会变成双倍熟练；请为每个重复项选择一个同类且尚未熟练的替代项。': 'Under the 2014 rules, receiving a proficiency twice does not grant expertise. Replace each duplicate with an untrained proficiency of the same type.',
  '双倍熟练（专精）': 'Expertise (double proficiency)',
  '只能从已经熟练的项目中选择；游荡者还可以选择盗贼工具。计算时加入两倍熟练加值。': 'Choose a proficiency you already have. Rogues can also choose thieves’ tools. Expertise adds twice your proficiency bonus.',
  '熟练状态': 'Proficiency state',
  '状态由种族、背景、职业选择与职业特性自动决定；这里只能选择规则允许的熟练与专精，不能任意切换。': 'Your race, background, class choices and features determine proficiency. Choose from the proficiencies and expertise permitted by those rules.',
  '不加入熟练加值': 'No proficiency bonus', '加入熟练加值': 'Add proficiency bonus', '加入两倍熟练加值': 'Add twice your proficiency bonus', '由职业特性授予': 'Granted by class features',
  '全部技能一览': 'All skills', '熟练加值的一半（向上取整）': 'Half proficiency bonus, rounded up', '熟练加值的一半（向下取整）': 'Half proficiency bonus, rounded down',
  '自动': 'Automatic', '自动获得': 'Automatically granted', '选择后需替代': 'Replacement required', '技能熟练替代': 'Skill replacements', '工具熟练替代': 'Tool replacements',
  '：来自': ': from', '个来源， 需替代': 'sources; replace', '项': 'entries', '级专精': 'level expertise', '技能': 'Skill',
  '正在加载技能与熟练项…': 'Loading skills and proficiencies…', '技能与熟练项加载失败，请重新加载': 'Could not load proficiencies. Retry to continue.',
  '请为重复获得的熟练选择不重复的替代项': 'Choose distinct replacements for duplicate proficiencies',
  '请完成全部职业技能、工具与专精选项': 'Complete all class skill, tool and expertise choices',
  '无熟练': 'Untrained', '熟练加值的一半': 'Half proficiency',
  '力量': 'Strength', '敏捷': 'Dexterity', '体质': 'Constitution', '智力': 'Intelligence', '感知': 'Wisdom', '魅力': 'Charisma',
  '杂技': 'Acrobatics', '驯兽': 'Animal Handling', '奥秘': 'Arcana', '运动': 'Athletics', '欺瞒': 'Deception', '历史': 'History',
  '洞悉': 'Insight', '洞察': 'Insight', '威吓': 'Intimidation', '调查': 'Investigation', '医疗': 'Medicine', '自然': 'Nature',
  '察觉': 'Perception', '表演': 'Performance', '游说': 'Persuasion', '说服': 'Persuasion', '宗教': 'Religion', '巧手': 'Sleight of Hand', '隐匿': 'Stealth', '求生': 'Survival',
  '超小型': 'Tiny', '小型': 'Small', '中型': 'Medium', '大型': 'Large', '超大型': 'Huge', '巨型': 'Gargantuan',
} as const;

export const EARLY_STEP_RESOURCES = {
  zh: Object.fromEntries(Object.keys(EARLY_STEP_MESSAGES).map((key) => [key, key])),
  en: EARLY_STEP_MESSAGES,
};

export function earlyStepText(message: string | undefined | null, language: string): string {
  if (!message) return '';
  const range = message.match(/^(str|dex|con|int|wis|cha): (-?\d+) out of range \[(\d+)-(\d+)\]$/);
  if (range) {
    return language.startsWith('zh')
      ? `${range[1].toUpperCase()}：${range[2]} 超出范围 ${range[3]}–${range[4]}`
      : `${range[1].toUpperCase()}: ${range[2]} is outside the range ${range[3]}–${range[4]}`;
  }
  const budget = message.match(/^Total cost (\d+) exceeds (\d+) points$/);
  if (budget) {
    return language.startsWith('zh')
      ? `已用 ${budget[1]} 点，超过 ${budget[2]} 点预算`
      : `${budget[1]} points spent exceeds the ${budget[2]}-point budget`;
  }
  if (language.startsWith('zh')) return message;
  const translated = EARLY_STEP_MESSAGES[message as keyof typeof EARLY_STEP_MESSAGES];
  if (translated !== undefined) return translated;
  if (message.startsWith('请按原种族加值完整分配：')) {
    return `Assign all original racial bonuses: ${message.slice('请按原种族加值完整分配：'.length).replace('无加值', 'no bonuses')}`;
  }
  return message;
}

export function useEarlyStepLocale() {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const isZh = language.startsWith('zh');
  const tx = useCallback((message: string | undefined | null) => earlyStepText(message, language), [language]);
  const ruleName = useCallback((rule: {name_zh?: string | null; name_en?: string | null; id?: string; option_id?: string} | undefined | null) => {
    if (!rule) return '';
    return (isZh ? rule.name_zh || rule.name_en : rule.name_en || rule.name_zh) || rule.id || rule.option_id || '';
  }, [isZh]);
  const ruleDescription = useCallback((rule: {desc_zh?: string | null; desc_en?: string | null} | undefined | null) => {
    if (!rule) return '';
    return (isZh ? rule.desc_zh || rule.desc_en : rule.desc_en || rule.desc_zh) || '';
  }, [isZh]);
  return { tx, isZh, ruleName, ruleDescription };
}
