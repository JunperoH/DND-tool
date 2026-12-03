# 野蛮人能力矩阵

[返回汇总](README.md)。空白证据为尚未核实；代码中出现某个 ID 不等于能力已实现。

| 原始 ID / 能力 | 等级 | 子职业 | 总状态 | 行动分类 | 骰组／数值 | 资源 | 目标／效果 | 历史 | 缺口／判定依据 | 证据 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `feature:barbarian-unarmored-defense`<br>无甲防御 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:rage`<br>狂暴 | 1 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：rage，注册基础分类 bonus。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:danger-sense`<br>险境感知 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:reckless-attack`<br>鲁莽攻击 | 2 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：reckless-attack，注册基础分类 other。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:primal-path`<br>原初道途 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--barbarian-primal-knowledge`<br>原初学识 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:barbarian-ability-score-improvement-1`<br>属性值提升 | 4 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:barbarian-extra-attack`<br>额外攻击 | 5 | 基础／共享 | 部分完成 | 已完成 | 已完成 | 不适用 | 部分完成 | 已完成 | 已接入逐击行动、命中／伤害记录及等级门槛；专项测试证明次数边界，尚未逐项完成本能力的全部职业验收维度。 | [implementation](../../app/shared/attack-actions.ts)、[level_test](../../app/tests/attack-actions.test.ts) |
| `feature:fast-movement`<br>快速移动 | 5 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:primal-path-improvement-1`<br>原初之道特性 | 6 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:feral-instinct`<br>野性直觉 | 7 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 7级先攻优势、突袭首回合先进入狂暴的例外已接入统一先攻状态与动作限制；真实规则和7级API样例通过。场景移动及先做其他事情的完整追踪、全等级／兼职、资源耗尽和专属双语移动端流程仍待验收。 | [initiative](../../app/shared/initiative.ts)、[initiative_rules](../../app/tests/initiative.test.ts)、[initiative_api](../../app/tests/initiative-api.test.ts)、[initiative_review](../../docs/奇械师核心机制实施与验收.md)、[历史 initiative_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_initiative.py) |
| `feature:tcoe2020--barbarian-instinctive-pounce`<br>直觉猛扑 | 7 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:barbarian-ability-score-improvement-2`<br>属性值提升 | 8 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:brutal-critical-1-die`<br>凶蛮重击 | 9 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:primal-path-improvement-2`<br>原初之道特性 | 10 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:relentless-rage`<br>坚韧狂暴 | 11 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:barbarian-ability-score-improvement-3`<br>属性值提升 | 12 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:brutal-critical-2-dice`<br>凶蛮重击 | 13 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:primal-path-improvement-3`<br>原初之道特性 | 14 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:persistent-rage`<br>持久狂暴 | 15 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:barbarian-ability-score-improvement-4`<br>属性值提升 | 16 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:brutal-critical-3-dice`<br>凶蛮重击 | 17 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:indomitable-might`<br>不屈勇武 | 18 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:barbarian-ability-score-improvement-5`<br>属性值提升 | 19 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:primal-champion`<br>原初斗士 | 20 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ancestral-guardian--ancestral-protectors--lvl3`<br>先祖护卫 | 3 | ancestral-guardian | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ancestral-guardian--spirit-shield--lvl6`<br>精魂之盾 | 6 | ancestral-guardian | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ancestral-guardian--consult-the-spirits--lvl10`<br>问道精魂 | 10 | ancestral-guardian | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ancestral-guardian--vengeful-ancestors--lvl14`<br>先祖复仇 | 14 | ancestral-guardian | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battlerager--battlerager-armor--lvl3`<br>战狂护甲 | 3 | battlerager | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battlerager--reckless-abandon--lvl6`<br>鲁莽放纵 | 6 | battlerager | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battlerager--battlerager-charge--lvl10`<br>战狂冲锋 | 10 | battlerager | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:battlerager--spiked-retribution--lvl14`<br>尖刺反伤 | 14 | battlerager | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:beast--form-of-the-beast--lvl3`<br>野兽之形 | 3 | beast | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:beast--bestial-soul--lvl6`<br>兽性之魂 | 6 | beast | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:beast--infectious-fury--lvl10`<br>怒火侵蚀 | 10 | beast | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:beast--call-the-hunt--lvl14`<br>狩猎呼唤 | 14 | beast | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:frenzy`<br>狂暴 | 3 | berserker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:mindless-rage`<br>无心狂暴 | 6 | berserker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:intimidating-presence`<br>威吓存在 | 10 | berserker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:retaliation`<br>反击 | 14 | berserker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:giant--giant-havoc--lvl3`<br>巨人之灾 | 3 | giant | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:giant--giant-power--lvl3`<br>巨人之力 | 3 | giant | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:giant--elemental-cleaver--lvl6`<br>元素战刃 | 6 | giant | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:giant--mighty-impel--lvl10`<br>伟力推动 | 10 | giant | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:giant--demiurgic-colossus--lvl14`<br>创世巨像 | 14 | giant | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-herald--option--desert`<br>沙漠 | 3 | storm-herald | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-herald--option--sea`<br>海洋 | 3 | storm-herald | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-herald--option--tundra`<br>冻原 | 3 | storm-herald | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-herald--storm-aura--lvl3`<br>风暴灵光 | 3 | storm-herald | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-herald--storm-soul--lvl6`<br>风暴之魂 | 6 | storm-herald | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-herald--shielding-storm--lvl10`<br>风暴之盾 | 10 | storm-herald | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-herald--raging-storm--lvl14`<br>狂怒风暴 | 14 | storm-herald | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020-wild-magic--magic-awareness--lvl3`<br>察觉魔法 | 3 | tcoe2020-wild-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020-wild-magic--wild-surge--lvl3`<br>狂野浪潮 | 3 | tcoe2020-wild-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020-wild-magic--bolstering-magic--lvl6`<br>振奋魔法 | 6 | tcoe2020-wild-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020-wild-magic--unstable-backlash--lvl10`<br>无常反冲 | 10 | tcoe2020-wild-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020-wild-magic--controlled-surge--lvl14`<br>掌控浪潮 | 14 | tcoe2020-wild-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--option--totem-spirit-bear`<br>图腾之魂（熊） | 3 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--option--totem-spirit-eagle`<br>图腾之魂（雕） | 3 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--option--totem-spirit-wolf`<br>图腾之魂（狼） | 3 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--spirit-seeker--lvl3`<br>精魄寻者 | 3 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--totem-spirit--lvl3`<br>图腾精魄 | 3 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--aspect-of-the-beast--lvl6`<br>兽之形 | 6 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--option--aspect-of-the-beast-bear`<br>兽之形（熊） | 6 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--option--aspect-of-the-beast-eagle`<br>兽之形（雕） | 6 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--option--aspect-of-the-beast-wolf`<br>兽之形（狼） | 6 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--spirit-walker--lvl10`<br>精魄行者 | 10 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--option--totemic-attunement-bear`<br>图腾同调（熊） | 14 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--option--totemic-attunement-eagle`<br>图腾同调（雕） | 14 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--option--totemic-attunement-wolf`<br>图腾同调（狼） | 14 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:totem-warrior--totemic-attunement--lvl14`<br>图腾同调 | 14 | totem-warrior | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:zealot--divine-fury--lvl3`<br>神性之怒 | 3 | zealot | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:zealot--warrior-of-the-gods--lvl3`<br>神之勇者 | 3 | zealot | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:zealot--fanatical-focus--lvl6`<br>狂热专注 | 6 | zealot | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:zealot--zealous-presence--lvl10`<br>狂热存在 | 10 | zealot | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:zealot--rage-beyond-death--lvl14`<br>怒不畏死 | 14 | zealot | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
