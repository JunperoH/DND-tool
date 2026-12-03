# 术士能力矩阵

[返回汇总](README.md)。空白证据为尚未核实；代码中出现某个 ID 不等于能力已实现。

| 原始 ID / 能力 | 等级 | 子职业 | 总状态 | 行动分类 | 骰组／数值 | 资源 | 目标／效果 | 历史 | 缺口／判定依据 | 证据 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `feature:sorcerous-origin`<br>术法起源 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:spellcasting-sorcerer`<br>施法（术士） | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--sorcerer-additional-sorcerer-spells`<br>额外术士法术 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--sorcerer-metamagic-seeking-spell`<br>超魔法 追踪法术 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--sorcerer-metamagic-transmuted-spell`<br>超魔法 转化法术 | 1 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:flexible-casting-converting-spell-slot`<br>灵活施法：转换法术位 | 2 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：convert-spell-slot，注册基础分类 bonus。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:flexible-casting-creating-spell-slots`<br>灵活施法：创造法术位 | 2 | 基础／共享 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 部分完成 | 已核对职业、最低等级与冒名校验。Flutter 英文窄屏验证七级术士用 7 术法点创造第 5 环临时位，施放护盾术后重启读回战报，长休清除临时位并恢复术法点。 | [flutter](../../flutter-prototype/test/native_combat_journey_test.dart)、[dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:font-of-magic`<br>魔法之源 | 2 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 部分完成 | 待核对 | 待核对 | 实际入口绑定已核对：font-of-magic，注册基础分类 other。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 第五十七批：共享规则资源保留实际已用数量；容量下降／来源移除再恢复不返还，仍按原休息周期恢复。该源只有列明的规则级容量样例，未据此认定本职业 API／界面完整覆盖。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json)、[capacity_impl](../../app/shared/character-resources.ts)、[capacity_rules](../../app/tests/resource-continuity.test.ts)、[capacity_api](../../app/tests/resource-continuity-api.test.ts)、[capacity_review](../../docs/资源容量变化实施与验收.md)、[历史 capacity_ui](https://github.com/JunperoH/DND-tool/blob/b16a1c794ee2ea64c684672dc685cf4aef422c8a/app/tests/ui_resource_continuity.py) |
| `feature:metamagic-1`<br>超魔法 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:metamagic-careful-spell`<br>谨慎法术 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:metamagic-distant-spell`<br>远程法术 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:metamagic-empowered-spell`<br>强效法术 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:metamagic-extended-spell`<br>延效法术 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:metamagic-heightened-spell`<br>升阶法术 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:metamagic-quickened-spell`<br>瞬发法术 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:metamagic-subtle-spell`<br>精妙法术 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:metamagic-twinned-spell`<br>孪生法术 | 3 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sorcerer-ability-score-improvement-1`<br>属性值提升 | 4 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--sorcerer-sorcerous-versatility`<br>法力变换 | 4 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:tcoe2020--sorcerer-magical-guidance`<br>魔法指引 | 5 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：magical-guidance，注册基础分类 other。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:sorcerous-origin-improvement-1`<br>术法起源特性 | 6 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sorcerer-ability-score-improvement-2`<br>属性值提升 | 8 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:metamagic-2`<br>超魔法 | 10 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sorcerer-ability-score-improvement-3`<br>属性值提升 | 12 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sorcerous-origin-improvement-2`<br>术法起源特性 | 14 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sorcerer-ability-score-improvement-4`<br>属性值提升 | 16 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:metamagic-3`<br>超魔法 | 17 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sorcerous-origin-improvement-3`<br>术法起源特性 | 18 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sorcerer-ability-score-improvement-5`<br>属性值提升 | 19 | 基础／共享 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:sorcerous-restoration`<br>术法恢复 | 20 | 基础／共享 | 部分完成 | 部分完成 | 待核对 | 待核对 | 待核对 | 待核对 | 实际入口绑定已核对：sorcerous-restoration，注册基础分类 other。已验证注册职业、最低等级门槛和拒绝自定义冒名。该检查不模拟合法子职业选择，也不验证完整规则、资源、效果或界面；动态分类和其余环节继续核对。 | [dispatch](../../app/shared/class-combat.ts)、[binding_test](../../app/tests/combat-action-coverage.test.ts)、[observation](../../data/coverage/action-bindings.json) |
| `feature:aberrant-mind--psionic-spells--lvl1`<br>灵能法术 | 1 | aberrant-mind | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:aberrant-mind--telepathic-speech--lvl1`<br>传心谈话 | 1 | aberrant-mind | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:aberrant-mind--psionic-sorcery--lvl6`<br>灵能术法 | 6 | aberrant-mind | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:aberrant-mind--psychic-defenses--lvl6`<br>心灵防御 | 6 | aberrant-mind | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:aberrant-mind--revelation-in-flesh--lvl14`<br>血肉启示 | 14 | aberrant-mind | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:aberrant-mind--warping-implosion--lvl18`<br>扭曲爆裂 | 18 | aberrant-mind | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:clockwork-soul--clockwork-magic--lvl1`<br>时械法术 | 1 | clockwork-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:clockwork-soul--restore-balance--lvl1`<br>归复平衡 | 1 | clockwork-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:clockwork-soul--bastion-of-law--lvl6`<br>律令之壁 | 6 | clockwork-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:clockwork-soul--trance-of-order--lvl14`<br>序列意识 | 14 | clockwork-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:clockwork-soul--clockwork-cavalcade--lvl18`<br>时械矩阵 | 18 | clockwork-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-soul--divine-magic--lvl1`<br>神圣魔法 | 1 | divine-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-soul--favored-by-the-gods--lvl1`<br>众神眷恩 | 1 | divine-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-soul--option--chaos`<br>混沌 | 1 | divine-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-soul--option--evil`<br>邪恶 | 1 | divine-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-soul--option--good`<br>善良 | 1 | divine-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-soul--option--law`<br>守序 | 1 | divine-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-soul--option--neutrality`<br>中立 | 1 | divine-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-soul--empowered-healing--lvl6`<br>强效治疗 | 6 | divine-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-soul--otherworldly-wings--lvl14`<br>神圣之翼 | 14 | divine-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:divine-soul--unearthly-recovery--lvl18`<br>神秘复原 | 18 | divine-soul | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic--option--black-dragon`<br>黑龙 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic--option--blue-dragon`<br>蓝龙 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic--option--brass-dragon`<br>黄铜龙 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic--option--bronze-dragon`<br>青铜龙 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic--option--copper-dragon`<br>赤铜龙 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic--option--gold-dragon`<br>金龙 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic--option--green-dragon`<br>绿龙 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic--option--red-dragon`<br>红龙 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic--option--silver-dragon`<br>银龙 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic--option--white-dragon`<br>白龙 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic-resilience`<br>龙族韧性 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor`<br>龙族先祖 | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor-black---acid-damage`<br>龙族先祖：黑龙（强酸伤害） | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor-blue---lightning-damage`<br>龙族先祖：蓝龙（闪电伤害） | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor-brass---fire-damage`<br>龙族先祖：黄铜龙（火焰伤害） | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor-bronze---lightning-damage`<br>龙族先祖：青铜龙（闪电伤害） | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor-copper---acid-damage`<br>龙族先祖：赤铜龙（强酸伤害） | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor-gold---fire-damage`<br>龙族先祖：金龙（火焰伤害） | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor-green---poison-damage`<br>龙族先祖：绿龙（毒素伤害） | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor-red---fire-damage`<br>龙族先祖：红龙（火焰伤害） | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor-silver---cold-damage`<br>龙族先祖：银龙（冷冻伤害） | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-ancestor-white---cold-damage`<br>龙族先祖：白龙（冷冻伤害） | 1 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:elemental-affinity`<br>元素亲和 | 6 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:dragon-wings`<br>龙翼 | 14 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:draconic-presence`<br>龙族存在 | 18 | draconic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:shadow-magic--eyes-of-the-dark--lvl1`<br>幽暗之瞳 | 1 | shadow-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:shadow-magic--strength-of-the-grave--lvl1`<br>终焉之力 | 1 | shadow-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:shadow-magic--hound-of-ill-omen--lvl6`<br>凶兆猎犬 | 6 | shadow-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:shadow-magic--shadow-walk--lvl14`<br>幽影漫步 | 14 | shadow-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:shadow-magic--umbral-form--lvl18`<br>幽暗形态 | 18 | shadow-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-sorcery--tempestuous-magic--lvl1`<br>暴风魔法 | 1 | storm-sorcery | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-sorcery--wind-speaker--lvl1`<br>风语者 | 1 | storm-sorcery | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-sorcery--heart-of-the-storm--lvl6`<br>风暴之心 | 6 | storm-sorcery | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-sorcery--storm-guide--lvl6`<br>风暴导向 | 6 | storm-sorcery | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-sorcery--storm-fury--lvl14`<br>暴风狂怒 | 14 | storm-sorcery | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:storm-sorcery--wind-soul--lvl18`<br>清风之灵 | 18 | storm-sorcery | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:wild-magic--tides-of-chaos--lvl1`<br>混乱之潮 | 1 | wild-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:wild-magic--wild-magic-surge--lvl1`<br>狂野魔法浪涌 | 1 | wild-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:wild-magic--bend-luck--lvl6`<br>扭曲幸运 | 6 | wild-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:wild-magic--controlled-chaos--lvl14`<br>操控混沌 | 14 | wild-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
| `feature:wild-magic--spell-bombardment--lvl18`<br>法术轰击 | 18 | wild-magic | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 待核对 | 尚未逐条审核，不推定实现状态 | — |
