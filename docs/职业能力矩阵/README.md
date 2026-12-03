# 职业战斗能力覆盖矩阵

此目录由 `scripts/build_combat_coverage.py` 生成；修改审核记录 `data/coverage/combat-decisions.json` 后重新生成。

规则库：13 职业、115 子职业、1209 条职业特性，另列 2 个优先交付的目标标记法术。法术完整覆盖另见[法术伤害核查](../法术伤害接入核查.md)。

状态顺序：**已完成 / 部分完成 / 未实现 / 不适用 / 待核对**。待核对是审核过程状态，不能计入实现率或据此宣布目标完成。被动能力仍需审核其数值与效果；不能一律排除。

记录数不是独立能力数：同名升级、选择容器和子职业条目均保留原始 ID，尚未去重。不得以记录数量计算整体功能完成百分比。

验收维度：等级变化、兼职、资源耗尽、失败回滚、重复操作、重载、休息、中英文和移动端。历史链接指向退役前的 Web 验收记录。当前验收只采纳仍可运行的证据。完整记录、原文和逐维度证据在 matrix.json。

## 职业汇总

| 职业 | 本职业及子职业特性 | 核心关联法术 | 完整职业验收 |
| --- | --- | --- | --- |
| [奇械师](artificer.md) | 0 / 27 / 4 / 0 / 41 | 0 / 0 / 0 / 0 / 0 | 未验收 |
| [野蛮人](barbarian.md) | 0 / 4 / 0 / 0 / 73 | 0 / 0 / 0 / 0 / 0 | 未验收 |
| [吟游诗人](bard.md) | 0 / 29 / 0 / 0 / 30 | 0 / 0 / 0 / 0 / 0 | 未验收 |
| [牧师](cleric.md) | 0 / 23 / 0 / 0 / 100 | 0 / 0 / 0 / 0 / 0 | 未验收 |
| [德鲁伊](druid.md) | 0 / 5 / 0 / 0 / 73 | 0 / 0 / 0 / 0 / 0 | 未验收 |
| [战士](fighter.md) | 0 / 6 / 0 / 0 / 118 | 0 / 0 / 0 / 0 / 0 | 未验收 |
| [武僧](monk.md) | 0 / 13 / 0 / 0 / 117 | 0 / 0 / 0 / 0 / 0 | 未验收 |
| [圣武士](paladin.md) | 0 / 4 / 0 / 0 / 71 | 0 / 0 / 0 / 0 / 0 | 未验收 |
| [游侠](ranger.md) | 0 / 10 / 0 / 3 / 92 | 0 / 1 / 0 / 0 / 0 | 未验收 |
| [游荡者](rogue.md) | 0 / 4 / 0 / 0 / 66 | 0 / 0 / 0 / 0 / 0 | 未验收 |
| [术士](sorcerer.md) | 0 / 5 / 0 / 0 / 87 | 0 / 0 / 0 / 0 / 0 | 未验收 |
| [邪术师](warlock.md) | 0 / 3 / 7 / 3 / 112 | 0 / 1 / 0 / 0 / 0 | 未验收 |
| [法师](wizard.md) | 0 / 5 / 0 / 3 / 71 | 0 / 0 / 0 / 0 / 0 | 未验收 |

## 全部子职业

子职业表只统计专属特性，基础职业能力见对应职业表。零条目也保留，不能据此视为已完成。

| 职业 | 子职业 ID | 子职业 | 状态计数 | 完整验收 |
| --- | --- | --- | --- | --- |
| artificer | `alchemist` | 炼金师 | 0 / 1 / 0 / 0 / 5 | 未验收 |
| artificer | `armorer` | 装甲师 | 0 / 9 / 0 / 0 / 0 | 未验收 |
| artificer | `artillerist` | 魔炮师 | 0 / 1 / 1 / 0 / 4 | 未验收 |
| artificer | `battle-smith` | 战地匠师 | 0 / 2 / 2 / 0 / 3 | 未验收 |
| barbarian | `ancestral-guardian` | 先祖守卫 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| barbarian | `battlerager` | 战狂道途 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| barbarian | `beast` | 野兽道途 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| barbarian | `berserker` | 蛮族之路 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| barbarian | `giant` | 巨人道途 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| barbarian | `storm-herald` | 风暴先驱道途 | 0 / 0 / 0 / 0 / 7 | 未验收 |
| barbarian | `tcoe2020-wild-magic` | 狂野魔法道途 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| barbarian | `totem-warrior` | 图腾武者道途 | 0 / 0 / 0 / 0 / 14 | 未验收 |
| barbarian | `zealot` | 狂热者道途 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| bard | `creation` | 创造学院 | 0 / 2 / 0 / 0 / 2 | 未验收 |
| bard | `eloquence` | 雄辩学院 | 0 / 4 / 0 / 0 / 1 | 未验收 |
| bard | `glamour` | 迷惑学院 | 0 / 4 / 0 / 0 / 0 | 未验收 |
| bard | `lore` | 逸闻学院 | 0 / 2 / 0 / 0 / 2 | 未验收 |
| bard | `swords` | 剑舞学院 | 0 / 2 / 0 / 0 / 3 | 未验收 |
| bard | `valor` | 勇气学院 | 0 / 1 / 0 / 0 / 3 | 未验收 |
| bard | `whispers` | 低语学院 | 0 / 4 / 0 / 0 / 0 | 未验收 |
| cleric | `arcana` | 奥秘领域 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| cleric | `death` | 死亡领域 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| cleric | `forge` | 锻造领域 | 0 / 1 / 0 / 0 / 6 | 未验收 |
| cleric | `grave` | 坟墓领域 | 0 / 3 / 0 / 0 / 4 | 未验收 |
| cleric | `knowledge` | 知识领域 | 0 / 0 / 0 / 0 / 9 | 未验收 |
| cleric | `life` | 生命领域 | 0 / 2 / 0 / 0 / 4 | 未验收 |
| cleric | `light` | 光明领域 | 0 / 1 / 0 / 0 / 5 | 未验收 |
| cleric | `nature` | 自然领域 | 0 / 2 / 0 / 0 / 4 | 未验收 |
| cleric | `order` | 秩序领域 | 0 / 2 / 0 / 0 / 5 | 未验收 |
| cleric | `peace` | 和平领域 | 0 / 1 / 0 / 0 / 6 | 未验收 |
| cleric | `tempest` | 风暴领域 | 0 / 3 / 0 / 0 / 3 | 未验收 |
| cleric | `trickery` | 诡术领域 | 0 / 1 / 0 / 0 / 4 | 未验收 |
| cleric | `twilight` | 暮光领域 | 0 / 1 / 0 / 0 / 7 | 未验收 |
| cleric | `war` | 战争领域 | 0 / 4 / 0 / 0 / 2 | 未验收 |
| druid | `dreams` | 梦境结社 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| druid | `land` | 大地结社 | 0 / 0 / 0 / 0 / 28 | 未验收 |
| druid | `moon` | 月亮结社 | 0 / 2 / 0 / 0 / 3 | 未验收 |
| druid | `shepherd` | 牧人之环 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| druid | `spores` | 孢子结社 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| druid | `stars` | 星辰结社 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| druid | `wildfire` | 野火结社 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| fighter | `arcane-archer` | 魔射手 | 0 / 0 / 0 / 0 / 13 | 未验收 |
| fighter | `banneret` | 紫龙骑士 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| fighter | `battle-master` | 战斗大师 | 0 / 0 / 0 / 0 / 21 | 未验收 |
| fighter | `cavalier` | 骑兵 | 0 / 0 / 0 / 0 / 7 | 未验收 |
| fighter | `champion` | 冠军勇士 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| fighter | `echo-knight` | 回音骑士 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| fighter | `eldritch-knight` | 奥法骑士 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| fighter | `psi-warrior` | 灵能武士 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| fighter | `rune-knight` | 符文骑士 | 0 / 0 / 0 / 0 / 13 | 未验收 |
| fighter | `samurai` | 武士 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| monk | `ascendant-dragon` | 神龙宗 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| monk | `astral-self` | 星我宗 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| monk | `drunken-master` | 醉拳宗 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| monk | `four-elements` | 四象宗 | 0 / 0 / 0 / 0 / 18 | 未验收 |
| monk | `kensei` | 剑圣宗 | 0 / 0 / 0 / 0 / 42 | 未验收 |
| monk | `long-death` | 长死宗 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| monk | `mercy` | 命流宗 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| monk | `open-hand` | 散打宗 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| monk | `shadow` | 暗影宗 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| monk | `sun-soul` | 日魂宗 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| paladin | `ancients` | 古贤之誓 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| paladin | `conquest` | 征服之誓 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| paladin | `crown` | 王冠之誓 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| paladin | `devotion` | 奉献誓言 | 0 / 0 / 0 / 0 / 7 | 未验收 |
| paladin | `glory` | 荣耀之誓 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| paladin | `oathbreaker` | 破誓者 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| paladin | `redemption` | 救赎之誓 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| paladin | `vengeance` | 复仇之誓 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| paladin | `watchers` | 守望之誓 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| ranger | `beast-master` | 驯兽师 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| ranger | `drakewarden` | 龙兽守卫 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| ranger | `fey-wanderer` | 妖精漫游者 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| ranger | `gloom-stalker` | 幽域追踪者 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| ranger | `horizon-walker` | 边界行者 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| ranger | `hunter` | 猎人 | 0 / 2 / 0 / 0 / 26 | 未验收 |
| ranger | `monster-slayer` | 怪物杀手 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| ranger | `swarmkeeper` | 集群守卫 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| rogue | `arcane-trickster` | 诡术师 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| rogue | `assassin` | 刺客 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| rogue | `inquisitive` | 调查员 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| rogue | `mastermind` | 策士 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| rogue | `phantom` | 鬼魅 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| rogue | `scout` | 斥候 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| rogue | `soulknife` | 魂刃 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| rogue | `swashbuckler` | 游荡剑客 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| rogue | `thief` | 盗贼 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| sorcerer | `aberrant-mind` | 畸变心智 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| sorcerer | `clockwork-soul` | 时械之魂 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| sorcerer | `divine-soul` | 神圣之魂 | 0 / 0 / 0 / 0 / 10 | 未验收 |
| sorcerer | `draconic` | 龙族血统 | 0 / 0 / 0 / 0 / 25 | 未验收 |
| sorcerer | `shadow-magic` | 幽影魔法 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| sorcerer | `storm-sorcery` | 狂怒风暴 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| sorcerer | `wild-magic` | 狂野魔法 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| warlock | `archfey` | 至高妖精 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| warlock | `celestial` | 天界宗主 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| warlock | `fathomless` | 深海意志 | 0 / 0 / 0 / 0 / 7 | 未验收 |
| warlock | `fiend` | 邪魔 | 0 / 2 / 2 / 0 / 3 | 未验收 |
| warlock | `genie` | 巨灵宗主 | 0 / 0 / 0 / 0 / 9 | 未验收 |
| warlock | `great-old-one` | 旧日支配者 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| warlock | `hexblade` | 咒剑士 | 0 / 0 / 0 / 0 / 6 | 未验收 |
| warlock | `undying` | 不朽宗主 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| wizard | `abjuration` | 防护学派 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| wizard | `bladesinging` | 剑咏者 | 0 / 1 / 0 / 0 / 4 | 未验收 |
| wizard | `chronurgy` | 时序魔法 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| wizard | `conjuration` | 咒法学派 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| wizard | `divination` | 预言学派 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| wizard | `enchantment` | 惑控学派 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| wizard | `evocation` | 塑能学派 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| wizard | `graviturgy` | 重力魔法 | 0 / 0 / 0 / 0 / 4 | 未验收 |
| wizard | `illusion` | 幻术学派 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| wizard | `necromancy` | 死灵学派 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| wizard | `order-of-scribes` | 书士会 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| wizard | `transmutation` | 变化学派 | 0 / 0 / 0 / 0 / 5 | 未验收 |
| wizard | `war-magic` | 战争法师 | 0 / 0 / 0 / 0 / 5 | 未验收 |
