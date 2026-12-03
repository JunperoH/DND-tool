# 战士能力矩阵

[返回汇总](README.md)。空白证据为尚未核实；代码中出现某个 ID 不等于能力已实现。

| 原始 ID / 能力 | 等级 | 子职业 | 总状态 | 行动分类 | 骰组／数值 | 资源 | 目标／效果 | 历史 | 缺口／判定依据 | 证据 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `feature:fighter-fighting-style`<br>战斗风格 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-fighting-style-archery`<br>战斗风格：箭术 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-fighting-style-defense`<br>防御 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-fighting-style-dueling`<br>对决 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-fighting-style-great-weapon-fighting`<br>巨武器战斗 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-fighting-style-protection`<br>守护 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-fighting-style-two-weapon-fighting`<br>双武器战斗 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:second-wind`<br>回气 | 1 | 基础／共享 | 部分完成 | 已完成 | 已完成 | 已完成 | 已完成 | 已完成 | Flutter 中文桌面和英文窄屏已验证二级战士回气、治疗、扣次、战报和重启读回。规则测试覆盖短休恢复。仍需核对一级和兼职流程。 | [flutter_settlement](../../flutter-prototype/test/native_combat_journey_test.dart)、[implementation](../../app/shared/class-combat.ts)、[unit](../../app/tests/class-combat.test.ts)、[replay](../../app/tests/class-combat.test.ts)、[exhaustion](../../app/tests/class-combat.test.ts)、[rest](../../app/tests/class-combat.test.ts) |
| `feature:tcoe2020--fighting-style-blessed-warrior`<br>战斗风格 受祝福的勇士 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--fighting-style-blind-fighting`<br>战斗风格 盲斗 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--fighting-style-druidic-warrior`<br>战斗风格 德鲁伊教战士 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--fighting-style-interception`<br>战斗风格 拦截 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--fighting-style-superior-technique`<br>战斗风格 卓越技巧 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--fighting-style-superior-technique-maneuver-select`<br>战技选择 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--fighting-style-thrown-weapon-fighting`<br>战斗风格 投掷武器战斗 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--fighting-style-unarmed-fighting`<br>战斗风格 徒手战斗 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:action-surge-1-use`<br>动作如潮 | 2 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：action-surge，注册基础分类 other。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:martial-archetype`<br>武术范型 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-ability-score-improvement-1`<br>属性值提升 | 4 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--fighter-martial-versatility`<br>替换武术（战士） | 4 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:extra-attack-1`<br>额外攻击 | 5 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-ability-score-improvement-2`<br>属性值提升 | 6 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:martial-archetype-improvement-1`<br>武术范型特性 | 7 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-ability-score-improvement-3`<br>属性值提升 | 8 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:indomitable-1-use`<br>不屈 | 9 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 已接入受伤专注会话：真实失败结果、原骰选择、固定加值、资源消耗／恢复、当前成败、Hex 专注效果及原历史关联有专项证据。普通／死亡／其他专属豁免、等级变更中的资源保留、全部兼职及整职业验收仍未完成。 第五十七批：共享规则资源保留实际已用数量；容量下降／来源移除再恢复不返还，仍按原休息周期恢复。接口覆盖不屈 17→9→8→17、气容量／来源变化、灵感魅力／来源变化；不屈有中文桌面／英文 390px 界面证据。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json)、[reroll_impl](../../app/shared/concentration-checks.ts)、[reroll_rules](../../app/tests/concentration-rerolls.test.ts)、[reroll_api](../../app/tests/concentration-rerolls-api.test.ts)、[reroll_review](../../docs/奇械师核心机制实施与验收.md)、[capacity_impl](../../app/shared/character-resources.ts)、[capacity_rules](../../app/tests/resource-continuity.test.ts)、[capacity_api](../../app/tests/resource-continuity-api.test.ts)、[capacity_review](../../docs/资源容量变化实施与验收.md)、[历史 reroll_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/ConcentrationControls.tsx)、[历史 reroll_browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_concentration_rerolls.py)、[历史 capacity_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_resource_continuity.py) |
| `feature:martial-archetype-improvement-2`<br>武术范型特性 | 10 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:extra-attack-2`<br>额外攻击 | 11 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-ability-score-improvement-4`<br>属性值提升 | 12 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:indomitable-2-uses`<br>不屈 | 13 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 已接入受伤专注会话：真实失败结果、原骰选择、固定加值、资源消耗／恢复、当前成败、Hex 专注效果及原历史关联有专项证据。普通／死亡／其他专属豁免、等级变更中的资源保留、全部兼职及整职业验收仍未完成。 第五十七批：共享规则资源保留实际已用数量；容量下降／来源移除再恢复不返还，仍按原休息周期恢复。接口覆盖不屈 17→9→8→17、气容量／来源变化、灵感魅力／来源变化；不屈有中文桌面／英文 390px 界面证据。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json)、[reroll_impl](../../app/shared/concentration-checks.ts)、[reroll_rules](../../app/tests/concentration-rerolls.test.ts)、[reroll_api](../../app/tests/concentration-rerolls-api.test.ts)、[reroll_review](../../docs/奇械师核心机制实施与验收.md)、[capacity_impl](../../app/shared/character-resources.ts)、[capacity_rules](../../app/tests/resource-continuity.test.ts)、[capacity_api](../../app/tests/resource-continuity-api.test.ts)、[capacity_review](../../docs/资源容量变化实施与验收.md)、[历史 reroll_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/ConcentrationControls.tsx)、[历史 reroll_browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_concentration_rerolls.py)、[历史 capacity_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_resource_continuity.py) |
| `feature:fighter-ability-score-improvement-5`<br>属性值提升 | 14 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:martial-archetype-improvement-3`<br>武术范型特性 | 15 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-ability-score-improvement-6`<br>属性值提升 | 16 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:action-surge-2-uses`<br>动作如潮 | 17 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：action-surge，注册基础分类 other。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:indomitable-3-uses`<br>不屈 | 17 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 已接入受伤专注会话：真实失败结果、原骰选择、固定加值、资源消耗／恢复、当前成败、Hex 专注效果及原历史关联有专项证据。普通／死亡／其他专属豁免、等级变更中的资源保留、全部兼职及整职业验收仍未完成。 第五十七批：共享规则资源保留实际已用数量；容量下降／来源移除再恢复不返还，仍按原休息周期恢复。接口覆盖不屈 17→9→8→17、气容量／来源变化、灵感魅力／来源变化；不屈有中文桌面／英文 390px 界面证据。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json)、[reroll_impl](../../app/shared/concentration-checks.ts)、[reroll_rules](../../app/tests/concentration-rerolls.test.ts)、[reroll_api](../../app/tests/concentration-rerolls-api.test.ts)、[reroll_review](../../docs/奇械师核心机制实施与验收.md)、[capacity_impl](../../app/shared/character-resources.ts)、[capacity_rules](../../app/tests/resource-continuity.test.ts)、[capacity_api](../../app/tests/resource-continuity-api.test.ts)、[capacity_review](../../docs/资源容量变化实施与验收.md)、[历史 reroll_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/src/components/combat/ConcentrationControls.tsx)、[历史 reroll_browser](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_concentration_rerolls.py)、[历史 capacity_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_resource_continuity.py) |
| `feature:martial-archetype-improvement-4`<br>武术范型特性 | 18 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighter-ability-score-improvement-7`<br>属性值提升 | 19 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:extra-attack-3`<br>额外攻击 | 20 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--arcane-archer-lore--lvl3`<br>魔箭学识 | 3 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--arcane-shot--lvl3`<br>奥术射击 | 3 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--option--banishing-arrow`<br>放逐矢 | 3 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--option--beguiling-arrow`<br>欺诈矢 | 3 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--option--bursting-arrow`<br>爆裂矢 | 3 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--option--enfeebling-arrow`<br>虚弱矢 | 3 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--option--grasping-arrow`<br>缠绕矢 | 3 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--option--piercing-arrow`<br>穿梭矢 | 3 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--option--seeking-arrow`<br>追踪矢 | 3 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--option--shadow-arrow`<br>遮影矢 | 3 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--curving-shot--lvl7`<br>曲线射击 | 7 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--magic-arrow--lvl7`<br>注魔箭矢 | 7 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:arcane-archer--ever-ready-shot--lvl15`<br>有箭无患 | 15 | arcane-archer | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:banneret--rallying-cry--lvl3`<br>振奋呼号 | 3 | banneret | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:banneret--royal-envoy--lvl7`<br>王室使节 | 7 | banneret | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:banneret--inspiring-surge--lvl10`<br>鼓舞如潮 | 10 | banneret | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:banneret--bulwark--lvl15`<br>坚定屏障 | 15 | banneret | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:banneret--inspiring-surge-improvement--lvl18`<br>鼓舞如潮提升 | 18 | banneret | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--combat-superiority--lvl3`<br>卓越战技 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--commander-strike`<br>指挥官奇袭 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--disarming-attack`<br>缴械攻击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--distracting-strike`<br>扰乱打击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--evasive-footwork`<br>灵巧步法 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--feinting-attack`<br>诡诈攻击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--goading-attack`<br>挑衅攻击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--lunging-attack`<br>突刺攻击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--maneuvering-attack`<br>灵动攻击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--menacing-attack`<br>恐吓攻击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--parry`<br>格挡 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--precision-attack`<br>精准攻击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--pushing-attack`<br>推撞攻击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--rally`<br>重整旗鼓 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--riposte`<br>反击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--sweeping-attack`<br>横扫攻击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--option--trip-attack`<br>摔绊攻击 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--student-of-war--lvl3`<br>战争学徒 | 3 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--know-your-enemy--lvl7`<br>知己知彼 | 7 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--improved-combat-superiority--lvl10`<br>精通卓越战技 | 10 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battle-master--relentless--lvl15`<br>坚韧 | 15 | battle-master | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:cavalier--bonus-proficiency--lvl3`<br>附赠熟练项 | 3 | cavalier | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:cavalier--born-to-the-saddle--lvl3`<br>生而为骑 | 3 | cavalier | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:cavalier--unwavering-mark--lvl3`<br>坚定之印 | 3 | cavalier | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:cavalier--warding-maneuver--lvl7`<br>守护战技 | 7 | cavalier | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:cavalier--hold-the-line--lvl10`<br>坚守战线 | 10 | cavalier | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:cavalier--ferocious-charger--lvl15`<br>野蛮冲撞 | 15 | cavalier | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:cavalier--vigilant-defender--lvl18`<br>警戒守卫 | 18 | cavalier | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:improved-critical`<br>精通重击 | 3 | champion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:remarkable-athlete`<br>杰出运动员 | 7 | champion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:additional-fighting-style`<br>额外战斗风格 | 10 | champion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:superior-critical`<br>精通重击 | 15 | champion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:survivor`<br>求生者 | 18 | champion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:echo-knight--manifest-echo--lvl3`<br>显现回音 | 3 | echo-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:echo-knight--unleash-incarnation--lvl3`<br>释放化身 | 3 | echo-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:echo-knight--echo-avatar--lvl7`<br>回音化身 | 7 | echo-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:echo-knight--shadow-martyr--lvl10`<br>影之殉身 | 10 | echo-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:echo-knight--reclaim-potential--lvl15`<br>回收潜能 | 15 | echo-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:echo-knight--legion-of-one--lvl18`<br>一人成军 | 18 | echo-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:eldritch-knight--spellcasting--lvl3`<br>施法 | 3 | eldritch-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:eldritch-knight--weapon-bond--lvl3`<br>武器联结 | 3 | eldritch-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:eldritch-knight--war-magic--lvl7`<br>战争魔法 | 7 | eldritch-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:eldritch-knight--eldritch-strike--lvl10`<br>秘法打击 | 10 | eldritch-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:eldritch-knight--arcane-charge--lvl15`<br>秘法冲锋 | 15 | eldritch-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:eldritch-knight--improved-war-magic--lvl18`<br>精通战争魔法 | 18 | eldritch-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:psi-warrior--psionic-power--lvl3`<br>灵能力量 | 3 | psi-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:psi-warrior--telekinetic-adept--lvl7`<br>念力擅长 | 7 | psi-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:psi-warrior--guarded-mind--lvl10`<br>意念守护 | 10 | psi-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:psi-warrior--bulwark-of-force--lvl15`<br>壁垒之力 | 15 | psi-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:psi-warrior--telekinetic-master--lvl18`<br>念力宗师 | 18 | psi-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--bonus-proficiencies--lvl3`<br>附赠熟练项 | 3 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--giant-might--lvl3`<br>巨人之力 | 3 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--option--cloud-rune`<br>云雾符文 | 3 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--option--fire-rune`<br>火焰符文 | 3 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--option--frost-rune`<br>寒霜符文 | 3 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--option--hill-rune`<br>山丘符文 | 3 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--option--stone-rune`<br>岩石符文 | 3 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--option--storm-rune`<br>风暴符文 | 3 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--rune-carver--lvl3`<br>符文雕刻者 | 3 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--runic-shield--lvl7`<br>符文之盾 | 7 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--great-stature--lvl10`<br>奇伟身躯 | 10 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--master-of-runes--lvl15`<br>符文大师 | 15 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rune-knight--runic-juggernaut--lvl18`<br>符文主宰 | 18 | rune-knight | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:samurai--bonus-proficiency--lvl3`<br>附赠熟练项 | 3 | samurai | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:samurai--fighting-spirit--lvl3`<br>战意 | 3 | samurai | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:samurai--elegant-courtier--lvl7`<br>雅臣 | 7 | samurai | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:samurai--tireless-spirit--lvl10`<br>不懈 | 10 | samurai | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:samurai--rapid-strike--lvl15`<br>燕返 | 15 | samurai | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:samurai--strength-before-death--lvl18`<br>生死流转 | 18 | samurai | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
