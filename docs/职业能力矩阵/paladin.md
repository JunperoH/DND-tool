# 圣武士能力矩阵

[返回汇总](README.md)。空白证据为尚未核实；代码中出现某个 ID 不等于能力已实现。

| 原始 ID / 能力 | 等级 | 子职业 | 总状态 | 行动分类 | 骰组／数值 | 资源 | 目标／效果 | 历史 | 缺口／判定依据 | 证据 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `feature:divine-sense`<br>神圣感知 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:lay-on-hands`<br>圣疗 | 1 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 部分完成 | 待核对 | 待核对 | 实际入口绑定已核对：lay-on-hands，注册基础分类 action。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 第五十七批：共享规则资源保留实际已用数量；容量下降／来源移除再恢复不返还，仍按原休息周期恢复。该源只有列明的规则级容量样例，未据此认定本职业 API／界面完整覆盖。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json)、[capacity_impl](../../app/shared/character-resources.ts)、[capacity_rules](../../app/tests/resource-continuity.test.ts)、[capacity_api](../../app/tests/resource-continuity-api.test.ts)、[capacity_review](../../docs/资源容量变化实施与验收.md)、[历史 capacity_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_resource_continuity.py) |
| `feature:divine-smite`<br>至圣斩 | 2 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：divine-smite，注册基础分类 other。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:fighting-style-defense`<br>防御 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighting-style-dueling`<br>对决 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighting-style-great-weapon-fighting`<br>巨武器战斗 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:fighting-style-protection`<br>守护 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:paladin-fighting-style`<br>战斗风格 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:spellcasting-paladin`<br>施法 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--paladin-additional-paladin-spells`<br>额外圣武士法术 | 2 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:channel-divinity`<br>引导神力 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-health`<br>神佑 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:oath-spells`<br>圣誓法术 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sacred-oath`<br>神圣誓言 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--paladin-harness-divine-power`<br>驾驭神力 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:paladin-ability-score-improvement-1`<br>属性值提升 | 4 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--paladin-martial-versatility`<br>战斗变通 | 4 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:paladin-extra-attack`<br>额外攻击 | 5 | 基础／共享 | 部分完成 | 已完成 | 已完成 | 不适用 | 部分完成 | 已完成 | 已接入逐击行动、命中／伤害记录及等级门槛；专项测试证明次数边界，尚未逐项完成本能力的全部职业验收维度。 | [implementation](../../app/shared/attack-actions.ts)、[level_test](../../app/tests/attack-actions.test.ts) |
| `feature:aura-of-protection`<br>守护灵光 | 6 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sacred-oath-improvement-1`<br>神圣誓言特性 | 7 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:paladin-ability-score-improvement-2`<br>属性值提升 | 8 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:aura-of-courage`<br>勇气灵光 | 10 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:improved-divine-smite`<br>精通至圣斩 | 11 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:paladin-ability-score-improvement-3`<br>属性值提升 | 12 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:cleansing-touch`<br>净化之触 | 14 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：cleansing-touch，注册基础分类 action。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:sacred-oath-improvement-2`<br>神圣誓言特性 | 15 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:paladin-ability-score-improvement-4`<br>属性值提升 | 16 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:aura-improvements`<br> Aura改进 | 18 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:paladin-ability-score-improvement-5`<br>属性值提升 | 19 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sacred-oath-improvement-3`<br>神圣誓言特性 | 20 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ancients--channel-divinity--lvl3`<br>引导神力 | 3 | ancients | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ancients--oath-spells--lvl3`<br>圣誓法术 | 3 | ancients | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ancients--aura-of-warding--lvl7`<br>守御灵光 | 7 | ancients | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ancients--undying-sentinel--lvl15`<br>不灭哨卫 | 15 | ancients | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:ancients--elder-champion--lvl20`<br>上古斗士 | 20 | ancients | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:conquest--channel-divinity--lvl3`<br>引导神力 | 3 | conquest | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:conquest--oath-spells--lvl3`<br>掐灭希望 仅仅在战斗中击败敌人是不够的 你的胜利必须显著到彻底击碎敌人的战斗意志 刀剑只能结束生命 恐惧却能终结国家 铁腕统治 一旦你完成了征服 不要容忍任何异议 你说出的话就是法律 遵循的人会被偏爱 不服从的人则会受到惩罚 以儆效尤 力量至高 你会一直统治下去 直到更强的势力兴起 到那时 你必须变得更强并面对挑战 否则就迎来自己的毁灭 圣誓法术 | 3 | conquest | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:conquest--aura-of-conquest--lvl7`<br>征服光环 | 7 | conquest | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:conquest--scornful-rebuke--lvl15`<br>轻蔑呵斥 | 15 | conquest | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:conquest--invincible-conqueror--lvl20`<br>不移胜者 | 20 | conquest | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:crown--channel-divinity--lvl3`<br>引导神力 | 3 | crown | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:crown--divine-allegiance--lvl7`<br>神圣忠诚 | 7 | crown | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:crown--unyielding-spirit--lvl15`<br>不屈精神 | 15 | crown | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:crown--exalted-champion--lvl20`<br>崇高冠军 | 20 | crown | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:channel-divinity-sacred-weapon`<br>引导神力：神圣武器 | 3 | devotion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:channel-divinity-turn-the-unholy`<br>引导神力：斥退不洁 | 3 | devotion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:devotion--channel-divinity--lvl3`<br>引导神力 | 3 | devotion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:devotion--oath-spells--lvl3`<br>圣誓法术 | 3 | devotion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:aura-of-devotion`<br>奉献灵光 | 7 | devotion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:purity-of-spirit`<br>灵魂纯洁 | 15 | devotion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:holy-nimbus`<br>神圣灵光 | 20 | devotion | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:glory--channel-divinity--lvl3`<br>引导神力 | 3 | glory | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:glory--oath-spells--lvl3`<br>誓言法术 | 3 | glory | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:glory--aura-of-alacrity--lvl7`<br>迅捷灵光 | 7 | glory | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:glory--glorious-defense--lvl15`<br>神圣防御 | 15 | glory | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:glory--living-legend--lvl20`<br>活着的神话 | 20 | glory | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:oathbreaker--channel-divinity--lvl3`<br>引导神力 | 3 | oathbreaker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:oathbreaker--aura-of-hate--lvl7`<br>憎恨灵光 | 7 | oathbreaker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:oathbreaker--supernatural-resistance--lvl15`<br>超自然抗性 | 15 | oathbreaker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:oathbreaker--dread-lord--lvl20`<br>恐惧领主 | 20 | oathbreaker | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:redemption--channel-divinity--lvl3`<br>引导神力 | 3 | redemption | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:redemption--oath-spells--lvl3`<br>和平 暴力是最后的手段 交流和理解才是持久和平的正解 无辜 所有人生来都是无辜的 他们走向邪恶往往是环境或某些黑暗力量的影响 通过树立正确的榜样 治愈这个残缺世界的创伤 你可以令任何人走上正确的道路 耐心 改变需要时间 犯下罪行的人必须被诚实与正义时刻提醒 一旦你播下正义的种子 你就必须日复一日地为其努力 直到最终开花结果 睿智 你的心灵必须时刻保持清醒 而你最终也许会被迫承认失败 既然所有人都可以得到救赎 那么自然也会有人选择步入邪恶之巅 你别无选择 为了大义只能将其剿灭 任何这样的行动都应当经过仔细权衡并考虑清楚其后果 但你一旦做出决定 那么就做到最后 圣誓法术 | 3 | redemption | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:redemption--aura-of-the-guardian--lvl7`<br>护卫光环 | 7 | redemption | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:redemption--protective-spirit--lvl15`<br>守护之魂 | 15 | redemption | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:redemption--emissary-of-redemption--lvl20`<br>救赎使节 | 20 | redemption | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:vengeance--channel-divinity--lvl3`<br>引导神力 | 3 | vengeance | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:vengeance--oath-spells--lvl3`<br>圣誓法术 | 3 | vengeance | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:vengeance--relentless-avenger--lvl7`<br>坚韧复仇 | 7 | vengeance | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:vengeance--soul-of-vengeance--lvl15`<br>复仇之魂 | 15 | vengeance | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:vengeance--avenging-angel--lvl20`<br>复仇天使 | 20 | vengeance | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:watchers--channel-divinity--lvl3`<br>引导神力 | 3 | watchers | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:watchers--oath-spells--lvl3`<br>誓言法术 | 3 | watchers | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:watchers--aura-of-the-sentinel--lvl7`<br>哨卫灵光 | 7 | watchers | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:watchers--vigilant-rebuke--lvl15`<br>警戒呵斥 | 15 | watchers | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:watchers--mortal-bulwark--lvl20`<br>尘世壁垒 | 20 | watchers | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
