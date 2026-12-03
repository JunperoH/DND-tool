# 法师能力矩阵

[返回汇总](README.md)。空白证据为尚未核实；代码中出现某个 ID 不等于能力已实现。

| 原始 ID / 能力 | 等级 | 子职业 | 总状态 | 行动分类 | 骰组／数值 | 资源 | 目标／效果 | 历史 | 缺口／判定依据 | 证据 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `feature:arcane-recovery`<br>奥术恢复 | 1 | 基础／共享 | 部分完成 | 已完成 | 已完成 | 已完成 | 已完成 | 已完成 | 2014 奥术回想规则与接口验证了法师等级预算、最高五环、普通与临时位分池恢复、游戏日一次、研读声明和短休事务。Flutter 验证了双语短休入口、选位与研读、提交和恢复回执，并验证了游戏日变化会清除选位和研读声明。临时位的界面提交和法师能力入口仍待 Flutter 回归。 | [flutter_short_rest_zh](../../flutter-prototype/test/native_rest_test.dart)、[flutter_short_rest_en](../../flutter-prototype/test/native_rest_test.dart)、[planner](../../app/shared/wizard-recovery.ts)、[resolver](../../app/shared/wizard-recovery.ts)、[store](../../app/server/character-store.ts)、[rules](../../app/tests/wizard-recovery.test.ts)、[api](../../app/tests/wizard-recovery-api.test.ts)、[registration](../../app/tests/combat-action-coverage.test.ts)、[review](../../docs/法师核心机制实施与验收.md)、[slot_capacity_api](../../app/tests/spell-slot-continuity-api.test.ts)、[slot_capacity_review](../../docs/资源容量变化实施与验收.md)、[历史 ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/ArcaneRecoveryControls.tsx)、[历史 rest_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/CharacterRestControls.tsx)、[历史 browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_wizard_recovery.py)、[历史 slot_capacity_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_spell_slot_continuity.py)、[历史 slot_capacity_notice](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/SpellSlotSpendingNotice.tsx) |
| `feature:spellcasting-wizard`<br>施法（法师） | 1 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 已核验法师准备、付位／免位来源、共享伤害／目标／历史和仪式通用生命周期；第五十二批接入当前库四个消耗材料仪式的物品堆绑定、原子扣除、中断实际消耗与旧记录续用。仪式专属效果、保留材料的专属资格校验、法术书抄录／替换、完整升级与全部子职业联动仍未完成。 第五十八批补充法师／邪术师法术位容量、资格及覆盖值变化的消耗保留验收；无快照运行时法术位接口采用当前推导，奥术回想不再提供无容量的环级。 第五十九批修复共享建卡保存入口对普通／契约位消耗的裁剪；不扩大整职业完成声明。 | [casting](../../app/shared/spell-casting.ts)、[preparation](../../app/shared/wizard-spells.ts)、[rules](../../app/tests/wizard-spells.test.ts)、[api](../../app/tests/wizard-spells-api.test.ts)、[casting_api](../../app/tests/spell-casting-api.test.ts)、[review](../../docs/法师核心机制实施与验收.md)、[rituals](../../app/shared/wizard-rituals.ts)、[ritual_rules](../../app/tests/wizard-rituals.test.ts)、[ritual_api](../../app/tests/wizard-rituals-api.test.ts)、[material_rules](../../app/tests/ritual-materials.test.ts)、[material_api](../../app/tests/ritual-materials-api.test.ts)、[materials](../../app/shared/ritual-materials.ts)、[material_review](../../docs/法师核心机制实施与验收.md)、[slot_capacity_api](../../app/tests/spell-slot-continuity-api.test.ts)、[slot_capacity_review](../../docs/资源容量变化实施与验收.md)、[build_spending_test](../../app/tests/character-document.test.ts)、[build_spending_impl](../../app/src/lib/character-document.ts)、[build_spending_review](../../docs/资源容量变化实施与验收.md)、[flutter_ritual](../../flutter-prototype/test/native_ritual_journey_test.dart)、[历史 browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_wizard_spells.py)、[历史 sources_browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_wizard_sources.py)、[历史 ritual_browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_wizard_rituals.py)、[历史 ritual_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/WizardRitualControls.tsx)、[历史 material_browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_ritual_materials.py)、[历史 material_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/RitualMaterialPicker.tsx)、[历史 slot_capacity_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_spell_slot_continuity.py)、[历史 slot_capacity_notice](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/SpellSlotSpendingNotice.tsx) |
| `feature:tcoe2020--wizard-additional-wizard-spells`<br>额外法师法术 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-tradition`<br>奥术传承 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--wizard-cantrip-formulas`<br>戏法公式 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:wizard-ability-score-improvement-1`<br>属性值提升 | 4 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-tradition-improvement-1`<br>奥术传统特性 | 6 | 基础／共享 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 本条是子职业授予等级的说明占位，不是独立战斗操作。具体子职业特性保留在矩阵中单独实施和验收；此判定不表示角色创建授予逻辑已验收。 | [scope](../../docs/职业战斗能力覆盖与验收.md) |
| `feature:wizard-ability-score-improvement-2`<br>属性值提升 | 8 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-tradition-improvement-2`<br>奥术传统特性 | 10 | 基础／共享 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 本条是子职业授予等级的说明占位，不是独立战斗操作。具体子职业特性保留在矩阵中单独实施和验收；此判定不表示角色创建授予逻辑已验收。 | [scope](../../docs/职业战斗能力覆盖与验收.md) |
| `feature:wizard-ability-score-improvement-3`<br>属性值提升 | 12 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-tradition-improvement-3`<br>奥术传统特性 | 14 | 基础／共享 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 本条是子职业授予等级的说明占位，不是独立战斗操作。具体子职业特性保留在矩阵中单独实施和验收；此判定不表示角色创建授予逻辑已验收。 | [scope](../../docs/职业战斗能力覆盖与验收.md) |
| `feature:wizard-ability-score-improvement-4`<br>属性值提升 | 16 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:spell-mastery`<br>法术精通 | 18 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 标准法师法术表的选择、准备、免位施法与付费升环已接入正式施法和伤害／专注记录；精通支持 8 小时换选，招牌法术各自短／长休一次且始终准备。规则、接口和双语窄屏主流程有证据。现有库内同名法术多来源交互、编辑后的准备状态、等级／智力下降警告和长休重新准备已有定向证据；完整编辑器与全部预设／子职业组合继续验收；不以未安装的种族背景扩展作为缺口。 第五十批免位灼热射线预设完成三束、暴击附伤、目标确认、编辑保护及重载专项。 | [implementation](../../app/shared/wizard-spells.ts)、[preparation](../../app/shared/wizard-spells.ts)、[casting](../../app/shared/spell-casting.ts)、[rules](../../app/tests/wizard-spells.test.ts)、[api](../../app/tests/wizard-spells-api.test.ts)、[review](../../docs/法师核心机制实施与验收.md)、[history_guard](../../app/shared/wizard-spells.ts)、[preparation_review](../../app/shared/wizard-spells.ts)、[历史 ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/WizardSpellControls.tsx)、[历史 browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_wizard_spells.py)、[历史 preparation_review_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/WizardPreparationControls.tsx)、[历史 sources_browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_wizard_sources.py) |
| `feature:wizard-ability-score-improvement-5`<br>属性值提升 | 19 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:signature-spell`<br>招牌法术 | 20 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 标准法师法术表的选择、准备、免位施法与付费升环已接入正式施法和伤害／专注记录；精通支持 8 小时换选，招牌法术各自短／长休一次且始终准备。规则、接口和双语窄屏主流程有证据。现有库内同名法术多来源交互、编辑后的准备状态、等级／智力下降警告和长休重新准备已有定向证据；完整编辑器与全部预设／子职业组合继续验收；不以未安装的种族背景扩展作为缺口。 | [implementation](../../app/shared/wizard-spells.ts)、[preparation](../../app/shared/wizard-spells.ts)、[casting](../../app/shared/spell-casting.ts)、[rules](../../app/tests/wizard-spells.test.ts)、[api](../../app/tests/wizard-spells-api.test.ts)、[review](../../docs/法师核心机制实施与验收.md)、[history_guard](../../app/shared/wizard-spells.ts)、[preparation_review](../../app/shared/wizard-spells.ts)、[历史 ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/WizardSpellControls.tsx)、[历史 browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_wizard_spells.py)、[历史 preparation_review_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/WizardPreparationControls.tsx)、[历史 sources_browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_wizard_sources.py) |
| `feature:abjuration--abjuration-savant--lvl2`<br>防护学者 | 2 | abjuration | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:abjuration--arcane-ward--lvl2`<br>奥术守御 | 2 | abjuration | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:abjuration--projected-ward--lvl6`<br>投射守御 | 6 | abjuration | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:abjuration--improved-abjuration--lvl10`<br>精通防护 | 10 | abjuration | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:abjuration--spell-resistance--lvl14`<br>法术抗性 | 14 | abjuration | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:bladesinging--bladesong--lvl2`<br>剑歌 | 2 | bladesinging | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:bladesinging--training-in-war-and-song--lvl2`<br>剑歌之术 | 2 | bladesinging | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:bladesinging--extra-attack--lvl6`<br>额外攻击 | 6 | bladesinging | 部分完成 | 已完成 | 已完成 | 不适用 | 部分完成 | 已完成 | 已接入逐击行动、命中／伤害记录及等级门槛；专项测试证明次数边界，尚未逐项完成本能力的全部职业验收维度。 | [implementation](../../app/shared/attack-actions.ts)、[level_test](../../app/tests/attack-actions.test.ts) |
| `feature:bladesinging--song-of-defense--lvl10`<br>守御之歌 | 10 | bladesinging | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:bladesinging--song-of-victory--lvl14`<br>胜利之歌 | 14 | bladesinging | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:chronurgy--chronal-shift--lvl2`<br>时序偏移 | 2 | chronurgy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:chronurgy--temporal-awareness--lvl2`<br>时间感知 | 2 | chronurgy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:chronurgy--momentary-stasis--lvl6`<br>瞬间停滞 | 6 | chronurgy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:chronurgy--arcane-abeyance--lvl10`<br>奥术悬置 | 10 | chronurgy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:chronurgy--convergent-future--lvl14`<br>收束未来 | 14 | chronurgy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:conjuration--conjuration-savant--lvl2`<br>咒 法学者 | 2 | conjuration | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:conjuration--minor-conjuration--lvl2`<br>次级咒术 | 2 | conjuration | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:conjuration--benign-transposition--lvl6`<br>王车易位 | 6 | conjuration | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:conjuration--focused-conjuration--lvl10`<br>咒法专注 | 10 | conjuration | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:conjuration--durable-summons--lvl14`<br>强韧召唤 | 14 | conjuration | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divination--divination-savant--lvl2`<br>预言学者 | 2 | divination | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divination--portent--lvl2`<br>预兆 | 2 | divination | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divination--expert-divination--lvl6`<br>预言专家 | 6 | divination | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divination--the-third-eye--lvl10`<br>天眼通 | 10 | divination | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divination--greater-portent--lvl14`<br>高等预兆 | 14 | divination | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:enchantment--enchantment-savant--lvl2`<br>惑控学者 | 2 | enchantment | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:enchantment--hypnotic-gaze--lvl2`<br>催眠凝视 | 2 | enchantment | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:enchantment--instinctive-charm--lvl6`<br>直觉魅惑 | 6 | enchantment | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:enchantment--split-enchantment--lvl10`<br>分裂惑控 | 10 | enchantment | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:enchantment--alter-memories--lvl14`<br>编演记忆 | 14 | enchantment | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:evocation-savant`<br>塑能学者 | 2 | evocation | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sculpt-spells`<br>法术塑形 | 2 | evocation | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:potent-cantrip`<br>强力戏法 | 6 | evocation | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:empowered-evocation`<br>强化塑能 | 10 | evocation | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:overchannel`<br>过载 | 14 | evocation | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:graviturgy--adjust-density--lvl2`<br>调整密度 | 2 | graviturgy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:graviturgy--gravity-well--lvl6`<br>重力井 | 6 | graviturgy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:graviturgy--violent-attraction--lvl10`<br>暴烈吸引 | 10 | graviturgy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:graviturgy--event-horizon--lvl14`<br>事件视界 | 14 | graviturgy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:illusion--illusion-savant--lvl2`<br>幻术学者 | 2 | illusion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:illusion--improved-minor-illusion--lvl2`<br>精通次级幻象 | 2 | illusion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:illusion--malleable-illusions--lvl6`<br>易变幻象 | 6 | illusion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:illusion--illusory-self--lvl10`<br>幻影化形 | 10 | illusion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:illusion--illusory-reality--lvl14`<br>亦真亦幻 | 14 | illusion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:necromancy--grim-harvest--lvl2`<br>惧 怖 收割 | 2 | necromancy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:necromancy--necromancy-savant--lvl2`<br>死灵学者 | 2 | necromancy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:necromancy--undead-thralls--lvl6`<br>不死奴仆 | 6 | necromancy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:necromancy--inured-to-undead--lvl10`<br>不死适应 | 10 | necromancy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:necromancy--command-undead--lvl14`<br>命令亡灵 | 14 | necromancy | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:order-of-scribes--awakened-spellbook--lvl2`<br>觉醒魔典 | 2 | order-of-scribes | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:order-of-scribes--wizardly-quill--lvl2`<br>法师之笔 | 2 | order-of-scribes | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:order-of-scribes--manifest-mind--lvl6`<br>神识显现 | 6 | order-of-scribes | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:order-of-scribes--master-scrivener--lvl10`<br>书士宗师 | 10 | order-of-scribes | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:order-of-scribes--one-with-the-word--lvl14`<br>书人合一 | 14 | order-of-scribes | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:transmutation--minor-alchemy--lvl2`<br>次级炼金 | 2 | transmutation | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:transmutation--transmutation-savant--lvl2`<br>变化学者 | 2 | transmutation | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:transmutation--transmuter-stone--lvl6`<br>变化师之石 | 6 | transmutation | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:transmutation--shapechanger--lvl10`<br>变形生物 | 10 | transmutation | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:transmutation--master-transmuter--lvl14`<br>变化宗师 | 14 | transmutation | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:war-magic--arcane-deflection--lvl2`<br>奥术偏斜 | 2 | war-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:war-magic--tactical-wit--lvl2`<br>战术思维 | 2 | war-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:war-magic--power-surge--lvl6`<br>力量涌动 | 6 | war-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:war-magic--durable-magic--lvl10`<br>耐久魔法 | 10 | war-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:war-magic--deflecting-shroud--lvl14`<br>偏斜罩幕 | 14 | war-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
