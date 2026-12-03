# 游侠能力矩阵

[返回汇总](README.md)。空白证据为尚未核实；代码中出现某个 ID 不等于能力已实现。

| 原始 ID / 能力 | 等级 | 子职业 | 总状态 | 行动分类 | 骰组／数值 | 资源 | 目标／效果 | 历史 | 缺口／判定依据 | 证据 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `feature:favored-enemy-1-type`<br>宿敌（1类） | 1 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 不适用 | 部分完成 | 部分完成 | 真实职业等级选择、类型／人形种族目标匹配、来源语言和追踪／回忆优势及历史已接入并有专项证据。创建向导、旧自由文本迁移、屠灭众敌联动和整职业验收未完成。 | [implementation](../../app/shared/ranger-enemies.ts)、[matching](../../app/shared/ranger-enemies.ts)、[rules](../../app/tests/ranger-enemies.test.ts)、[api](../../app/tests/ranger-enemies-api.test.ts)、[review](../../docs/目标标记与附伤实施方案.md)、[历史 ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/FavoredEnemyControls.tsx)、[历史 ui_test](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_ranger_enemies.py) |
| `feature:natural-explorer-1-terrain-type`<br>自然探索者 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-deft-explorer`<br>熟练探险家 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-deft-explorer-canny`<br>精明 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-deft-explorer-roving`<br>越野 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-deft-explorer-tireless`<br>不知疲倦 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-favored-foe`<br>夙敌 | 1 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 实际替换、等级骰阶、熟练次数、目标专注、共享首次命中附伤与历史已接入；规则、API、中文桌面及英文 390px 有专项证据。屠灭众敌联动、所有专属攻击与完整职业验收仍未完成。 第五十七批：共享规则资源保留实际已用数量；容量下降／来源移除再恢复不返还，仍按原休息周期恢复。该源只有列明的规则级容量样例，未据此认定本职业 API／界面完整覆盖。 | [dispatch](../../app/shared/class-combat.ts)、[resources](../../app/shared/character-resources.ts)、[review](../../docs/职业战斗能力覆盖与验收.md)、[foe_rules](../../app/shared/favored-foe.ts)、[foe_choice](../../app/shared/ranger-feature-choice.ts)、[foe_test](../../app/tests/favored-foe.test.ts)、[foe_api](../../app/tests/favored-foe-api.test.ts)、[foe_review](../../docs/目标标记与附伤实施方案.md)、[capacity_impl](../../app/shared/character-resources.ts)、[capacity_rules](../../app/tests/resource-continuity.test.ts)、[capacity_api](../../app/tests/resource-continuity-api.test.ts)、[capacity_review](../../docs/资源容量变化实施与验收.md)、[历史 foe_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/FavoredFoeControls.tsx)、[历史 foe_ui_test](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_favored_foe.py)、[历史 capacity_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_resource_continuity.py) |
| `feature:ranger-fighting-style`<br>战斗风格 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ranger-fighting-style-archery`<br>战斗风格：箭术 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ranger-fighting-style-defense`<br>防御 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ranger-fighting-style-dueling`<br>对决 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ranger-fighting-style-two-weapon-fighting`<br>双武器战斗 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:spellcasting-ranger`<br>施法 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-additional-ranger-spells`<br>额外游侠法术 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-spellcasting-focus`<br>法器 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:primeval-awareness`<br>原初意识 | 3 | 基础／共享 | 部分完成 | 已完成 | 未实现 | 未实现 | 未实现 | 未实现 | 仅行动分类和法术位能力提示；缺少法术位消耗、持续时间和感知结果。 | [category](../../app/shared/feature-action-category.ts)、[dispatch](../../app/shared/class-combat.ts)、[resources](../../app/shared/character-resources.ts) |
| `feature:ranger-archetype`<br>游侠范型 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-primal-awareness`<br>原始意识 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-primal-companion`<br>原初伴侣 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ranger-ability-score-improvement-1`<br>属性值提升 | 4 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-martial-versatility`<br>替换武术（游侠） | 4 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ranger-extra-attack`<br>额外攻击 | 5 | 基础／共享 | 部分完成 | 已完成 | 已完成 | 不适用 | 部分完成 | 已完成 | 已接入逐击行动、命中／伤害记录及等级门槛；专项测试证明次数边界，尚未逐项完成本能力的全部职业验收维度。 | [implementation](../../app/shared/attack-actions.ts)、[level_test](../../app/tests/attack-actions.test.ts) |
| `feature:favored-enemy-2-types`<br>宿敌（2类） | 6 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 不适用 | 部分完成 | 部分完成 | 真实职业等级选择、类型／人形种族目标匹配、来源语言和追踪／回忆优势及历史已接入并有专项证据。创建向导、旧自由文本迁移、屠灭众敌联动和整职业验收未完成。 | [implementation](../../app/shared/ranger-enemies.ts)、[matching](../../app/shared/ranger-enemies.ts)、[rules](../../app/tests/ranger-enemies.test.ts)、[api](../../app/tests/ranger-enemies-api.test.ts)、[review](../../docs/目标标记与附伤实施方案.md)、[历史 ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/FavoredEnemyControls.tsx)、[历史 ui_test](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_ranger_enemies.py) |
| `feature:natural-explorer-2-terrain-types`<br>自然探索者 | 6 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ranger-archetype-improvement-1`<br> Ranger典范特性 | 7 | 基础／共享 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 本条是子职业授予等级的说明占位，不是独立战斗操作。具体子职业特性保留在矩阵中单独实施和验收；此判定不表示角色创建授予逻辑已验收。 | [scope](../../docs/职业战斗能力覆盖与验收.md) |
| `feature:ranger-ability-score-improvement-2`<br>属性值提升 | 8 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ranger-lands-stride`<br>穿越自然地形 | 8 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hide-in-plain-sight`<br>隐匿于众 | 10 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:natural-explorer-3-terrain-types`<br>自然探索者 | 10 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--ranger-natures-veil`<br>自然面纱 | 10 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ranger-archetype-improvement-2`<br> Ranger典范特性 | 11 | 基础／共享 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 本条是子职业授予等级的说明占位，不是独立战斗操作。具体子职业特性保留在矩阵中单独实施和验收；此判定不表示角色创建授予逻辑已验收。 | [scope](../../docs/职业战斗能力覆盖与验收.md) |
| `feature:ranger-ability-score-improvement-3`<br>属性值提升 | 12 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:favored-enemy-3-enemies`<br>宿敌（3类） | 14 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 不适用 | 部分完成 | 部分完成 | 真实职业等级选择、类型／人形种族目标匹配、来源语言和追踪／回忆优势及历史已接入并有专项证据。创建向导、旧自由文本迁移、屠灭众敌联动和整职业验收未完成。 | [implementation](../../app/shared/ranger-enemies.ts)、[matching](../../app/shared/ranger-enemies.ts)、[rules](../../app/tests/ranger-enemies.test.ts)、[api](../../app/tests/ranger-enemies-api.test.ts)、[review](../../docs/目标标记与附伤实施方案.md)、[历史 ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/FavoredEnemyControls.tsx)、[历史 ui_test](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_ranger_enemies.py) |
| `feature:vanish`<br>无踪步 | 14 | 基础／共享 | 部分完成 | 已完成 | 未实现 | 未实现 | 未实现 | 未实现 | 仅附赠动作分类；隐匿操作与追踪规则尚未联动。 | [category](../../app/shared/feature-action-category.ts)、[dispatch](../../app/shared/class-combat.ts)、[resources](../../app/shared/character-resources.ts) |
| `feature:ranger-archetype-improvement-3`<br> Ranger典范特性 | 15 | 基础／共享 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 本条是子职业授予等级的说明占位，不是独立战斗操作。具体子职业特性保留在矩阵中单独实施和验收；此判定不表示角色创建授予逻辑已验收。 | [scope](../../docs/职业战斗能力覆盖与验收.md) |
| `feature:ranger-ability-score-improvement-4`<br>属性值提升 | 16 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:feral-senses`<br>野性感官 | 18 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ranger-ability-score-improvement-5`<br>属性值提升 | 19 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:foe-slayer`<br>屠灭众敌 | 20 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 库存武器、徒手、攻击动作及已有自动法术攻击接通真实宿敌／宿怨资格、掷骰前后命中或伤害加值、共享回合次数和关联历史；法术同步当前命中身份、伤害版本与合计。有规则、API、双语窄屏专项。天然／手工法术攻击、全部专属入口、组合修正和整职业验收仍未完成。 | [planner](../../app/shared/foe-slayer.ts)、[after](../../app/shared/foe-slayer.ts)、[weapon](../../app/shared/weapon-combat.ts)、[rules](../../app/tests/foe-slayer.test.ts)、[api](../../app/tests/foe-slayer-api.test.ts)、[review](../../docs/目标标记与附伤实施方案.md)、[spell_rules](../../app/tests/foe-slayer-spells.test.ts)、[spell_api](../../app/tests/foe-slayer-spells-api.test.ts)、[spell_impl](../../app/shared/spell-rolls.ts)、[spell_review](../../docs/目标标记与附伤实施方案.md)、[历史 ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/FoeSlayerControls.tsx)、[历史 browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_foe_slayer.py)、[历史 spell_browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_foe_slayer_spells.py) |
| `feature:beast-master--ranger-companion--lvl3`<br>游侠伴侣 | 3 | beast-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:beast-master--exceptional-training--lvl7`<br>特殊训练 | 7 | beast-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:beast-master--bestial-fury--lvl11`<br>兽性狂怒 | 11 | beast-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:beast-master--share-spells--lvl15`<br>法术共享 | 15 | beast-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:drakewarden--draconic-gift--lvl3`<br>龙族赠礼 | 3 | drakewarden | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:drakewarden--drake-companion--lvl3`<br>龙兽伙伴 | 3 | drakewarden | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:drakewarden--bond-of-fang-and-scale--lvl7`<br>牙鳞之联 | 7 | drakewarden | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:drakewarden--drake-breath--lvl11`<br>龙兽吐息 | 11 | drakewarden | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:drakewarden--perfected-bond--lvl15`<br>完美联结 | 15 | drakewarden | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fey-wanderer--dreadful-strikes--lvl3`<br>哀惧灵袭 | 3 | fey-wanderer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fey-wanderer--fey-wanderer-magic--lvl3`<br>妖精漫游者法术 | 3 | fey-wanderer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fey-wanderer--otherworldly-glamour--lvl3`<br>妖冶嫺都 | 3 | fey-wanderer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fey-wanderer--beguiling-twist--lvl7`<br>妖思魅缕 | 7 | fey-wanderer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fey-wanderer--fey-reinforcements--lvl11`<br>精宸所与 | 11 | fey-wanderer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fey-wanderer--misty-wanderer--lvl15`<br>雾行漫游 | 15 | fey-wanderer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:gloom-stalker--dread-ambusher--lvl3`<br>恐惧奇兵 | 3 | gloom-stalker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:gloom-stalker--gloom-stalker-magic--lvl3`<br>幽域追踪者魔法 | 3 | gloom-stalker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:gloom-stalker--umbral-sight--lvl3`<br>阴影视野 | 3 | gloom-stalker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:gloom-stalker--iron-mind--lvl7`<br>钢铁意志 | 7 | gloom-stalker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:gloom-stalker--stalker-flurry--lvl11`<br>追猎如风 | 11 | gloom-stalker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:gloom-stalker--shadowy-dodge--lvl15`<br>暗影闪避 | 15 | gloom-stalker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:horizon-walker--detect-portal--lvl3`<br>侦测传送门 | 3 | horizon-walker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:horizon-walker--horizon-walker-magic--lvl3`<br>边界行者魔法 | 3 | horizon-walker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:horizon-walker--planar-warrior--lvl3`<br>位面战士 | 3 | horizon-walker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:horizon-walker--ethereal-step--lvl7`<br>灵界漫步 | 7 | horizon-walker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:horizon-walker--distant-strike--lvl11`<br>闪现打击 | 11 | horizon-walker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:horizon-walker--spectral-defense--lvl15`<br>虚体防御 | 15 | horizon-walker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--hunter-prey--lvl3`<br>猎物 | 3 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--option--colossus-slayer`<br>巨像屠夫 | 3 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--option--giant-killer`<br>巨人杀手 | 3 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--option--horde-breaker`<br>灭族者 | 3 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunters-prey`<br>猎人猎物 | 3 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunters-prey-colossus-slayer`<br>猎手猎物：巨人杀手 | 3 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunters-prey-giant-killer`<br>猎手猎物：巨人杀手 | 3 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunters-prey-horde-breaker`<br>猎手猎物：群敌克星 | 3 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:defensive-tactics`<br>防御战术 | 7 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:defensive-tactics-escape-the-horde`<br>防御战术：逃离群敌 | 7 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:defensive-tactics-multiattack-defense`<br>防御战术：多重攻击防御 | 7 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:defensive-tactics-steel-will`<br>防御战术：钢铁意志 | 7 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--option--escape-the-horde`<br>冲出重围 | 7 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--option--multiattack-defense`<br>多重防御 | 7 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--option--steel-will`<br>钢铁意志 | 7 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--option--volley`<br>箭雨 | 11 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--option--whirlwind-attack`<br>剑刃风暴 | 11 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:multiattack`<br>多重攻击 | 11 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:multiattack-volley`<br>多重攻击：Volley | 11 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:multiattack-whirlwind-attack`<br>多重攻击：旋风斩 | 11 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--option--evasion`<br>反射闪避 | 15 | hunter | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：superior-hunters-defense-evasion，注册基础分类 other。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:hunter--option--stand-against-the-tide`<br>逆流而上 | 15 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--option--uncanny-dodge`<br>直觉闪避 | 15 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:hunter--superior-hunter-defense--lvl15`<br>高效猎人防术 | 15 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:superior-hunters-defense`<br> superior猎人防御 | 15 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:superior-hunters-defense-evasion`<br>卓越猎人防御：反射闪避 | 15 | hunter | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：superior-hunters-defense-evasion，注册基础分类 other。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:superior-hunters-defense-stand-against-the-tide`<br>卓越猎人防御：逆流而立 | 15 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:superior-hunters-defense-uncanny-dodge`<br>直觉闪避 | 15 | hunter | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:monster-slayer--hunter-sense--lvl3`<br>猎人感知 | 3 | monster-slayer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:monster-slayer--monster-slayer-magic--lvl3`<br>怪物杀手魔法 | 3 | monster-slayer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:monster-slayer--slayer-prey--lvl3`<br>狩猎开始 | 3 | monster-slayer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:monster-slayer--supernatural-defense--lvl7`<br>卓越防守 | 7 | monster-slayer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:monster-slayer--magic-user-nemesis--lvl11`<br>魔法克星 | 11 | monster-slayer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:monster-slayer--slayer-counter--lvl15`<br>杀手反制 | 15 | monster-slayer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:swarmkeeper--gathered-swarm--lvl3`<br>蜂聚集群 | 3 | swarmkeeper | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:swarmkeeper--swarmkeeper-magic--lvl3`<br>集群守卫魔法 | 3 | swarmkeeper | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:swarmkeeper--writhing-tide--lvl7`<br>翻腾浪涌 | 7 | swarmkeeper | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:swarmkeeper--mighty-swarm--lvl11`<br>壮大集群 | 11 | swarmkeeper | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:swarmkeeper--swarming-dispersal--lvl15`<br>群逸逃散 | 15 | swarmkeeper | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `spell:hunters-mark`<br>猎人印记 | 1 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 付费目标、转移、攻击附伤及标记检定已接入。Hex 使用独立目标属性检定；猎人印记仅为寻找指定目标的感知察觉／求生提供优势。规则、两法术 API 与双语 390px 专项通过；来源预设、共享动作限制、专属攻击与完整验收矩阵尚未补齐，保持部分完成。 | [casting](../../app/shared/spell-casting.ts)、[plan](../../docs/目标标记与附伤实施方案.md)、[lifecycle](../../app/shared/target-marks.ts)、[lifecycle_test](../../app/tests/target-marks.test.ts)、[api_test](../../app/tests/target-marks-api.test.ts)、[mark_attacks](../../app/shared/mark-attack.ts)、[mark_attack_test](../../app/tests/mark-attacks.test.ts)、[mark_checks](../../app/shared/mark-checks.ts)、[mark_check_test](../../app/tests/mark-checks.test.ts)、[mark_check_api](../../app/tests/mark-checks-api.test.ts)、[check_review](../../docs/目标标记与附伤实施方案.md)、[历史 lifecycle_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_target_marks.py)、[历史 inline](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/TargetMarkControls.tsx)、[历史 mark_attack_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_mark_attacks.py)、[历史 mark_check_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_mark_checks.py) |
