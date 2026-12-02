# DND面团助手

[English](README.en.md)

DND面团助手是面向 **D&D 5e（2014 版规则）** 玩家开发的离线跑团工具。用同一个应用建卡、升级、记录角色、结算战斗、掷 3D 骰子，以及查阅中英文规则。Windows x64 便携版和 Android 版在同一 GitHub Release 提供。

## 下载与快速上手

[下载最新版本](https://github.com/JunperoH/DND-tool/releases/latest)

| 平台 | 安装与升级 |
| --- | --- |
| **Windows x64** | 将下载的 `.exe` 放在可写目录中，双击运行。升级时先退出应用，在原目录替换 EXE，并保留同目录下的 `Data-Flutter`。 |
| **Android 7.0+（ARM64）** | 下载并安装 `.apk`。新旧安装包签名一致时可覆盖安装。需要卸载旧版时，先导出角色存档。 |

1. 打开应用，点击「创建角色」进入分步向导。角色列表为空时，也可以点击「载入演示角色」。
2. 跑团时打开战斗工作台，跟踪生命值、法术位、专注与战报。武器攻击掷出命中骰后，确认命中即可继续掷伤害。
3. 在应用中导出 `.dnd5e.json`，即可备份角色，或在另一台 Windows 或 Android 设备上导入。

## 界面预览

点击缩略图查看原尺寸。部分截图来自 v0.4.08。

| Windows · 首页 | Windows · 创建角色 | Android 平板 · 3D 骰盘 |
| :---: | :---: | :---: |
| <a href="docs/screenshots/windows-home.jpg"><img src="docs/screenshots/windows-home.jpg" height="136" alt="Windows 首页的创建角色入口与最近使用的角色"></a> | <a href="docs/screenshots/windows-wizard.jpg"><img src="docs/screenshots/windows-wizard.jpg" height="136" alt="Windows 创建角色向导的步骤导航与种族选择"></a> | <a href="docs/screenshots/android-dice.jpg"><img src="docs/screenshots/android-dice.jpg" height="136" alt="Android 平板战斗工作台上的六边形 3D 骰盘与 d20 结果"></a> |
| 创建新角色，或继续使用已有角色 | 按步骤建卡，选择种族与子种族 | 在战斗工作台掷骰并查看结果 |

| Android · 建卡向导 | Windows · 战斗工作台 | Windows · 规则速查 |
| :---: | :---: | :---: |
| <a href="docs/screenshots/android-wizard.png"><img src="docs/screenshots/android-wizard.png" height="136" alt="Android 建卡向导中的种族与亚种选择"></a> | <a href="docs/screenshots/windows-combat.jpg"><img src="docs/screenshots/windows-combat.jpg" height="136" alt="Windows 战斗工作台中的行动、法术与资源池"></a> | <a href="docs/screenshots/windows-rules.jpg"><img src="docs/screenshots/windows-rules.jpg" height="136" alt="Windows 规则速查中展开的法术条目"></a> |
| 选择种族与亚种，查看来源与特性 | 查看可用行动、法术位与专注状态 | 搜索规则并展开条目详情 |

## 核心功能

### 建卡、升级与角色档案

- **分步建卡与升级**。按规则来源、种族、职业、背景、属性、技能、专长和法术等步骤配置角色，向导会检查选项的前置条件。
- **角色档案、法术簿和背包**。集中管理法术、装备与角色状态。相关改动会更新护甲等级、攻击加值和法术豁免 DC 等数值。
- **离线存档**。角色与草稿保存在本机，通过 `.dnd5e.json` 在两端备份和交换角色。

### 战斗结算与 3D 骰盘

- **战斗工作台**。跟踪生命值、临时生命值、法术位、专注、死亡豁免与战报。两端均可通过 3D 骰盘投掷检定、豁免、命中和伤害骰。
- **伤害与施法流程**。受击时按抗性、免疫和临时生命值结算伤害。施法时可依次处理目标、命中或豁免、伤害或治疗。普通豁免的天然 20 自动成功、天然 1 自动失败是应用采用的桌规。
- **预设与法术特例**。保存常用攻击和附加伤害组合，追踪猎人印记和脆弱诅咒等目标标记。镜影术、困惑术、任意门等法术有专用流程。变形术与荒野形态可切换至形态对应的属性面板。
- **休息与装备**。长休、短休生成资源恢复清单。负重随体型更新，重甲显示力量要求和隐匿劣势提示，适用魔法装备的施法加值计入角色数值。

### 职业与子职机制

| 职业 | 已接入的功能示例 |
| --- | --- |
| **奇械师** | 灌注学习与分配、心灵磨砺器、奥术护甲模式切换、舞动之物、法术准备与仪式施法 |
| **术士** | 术法点、魔法指引、狂野魔法浪涌、混沌之潮、扭转命运，以及秩序堡垒等子职特性 |
| **德鲁伊** | 荒野形态图鉴、变身与装备融合、自然恢复、转生术引导 |
| **法师** | 法术书、法术准备、招牌法术、仪式施法和奥术回想 |
| **牧师** | 领域特性、神圣打击和领域伤害联动 |
| **吟游诗人** | 诗人战斗选项、学院特性和社交检定辅助 |
| **游侠与野蛮人** | 游侠宿敌记录与相关法术联动，以及野蛮人战斗操作 |

### 中英文规则速查

支持切换中英文界面，并用任一语言检索已收录的法术、特性、专长、装备和怪物等条目。界面字体和规则数据均随客户端提供。

## 规则来源

应用收录两项基础规则来源，以及来自 11 本扩展书的玩家选项。建卡时可在「规则设定」中按本桌约定选择扩展书。

<details>
<summary>基础规则 · PHB 2014 与 SRD 5.1</summary>

| 来源 | 主要收录内容 |
| --- | --- |
| **《玩家手册 2014》（PHB）** | 核心职业与子职、种族与变体、背景与起始装备、法术和专长 |
| **SRD 5.1** | 基础规则、怪物属性块、魔法物品、荒野形态与通用装备 |

</details>

<details>
<summary>扩展规则 · 11 本</summary>

| 来源 | 主要收录内容 |
| --- | --- |
| **《珊娜萨的万事指南》（XGtE）** | 子职、专长与法术 |
| **《塔莎的万事坩埚》（TCoE）** | 奇械师、子职、自定义血统、专长、法术与可选规则 |
| **《魔邓肯的众敌卷册》（MToF）** | 种族、亚种、血脉与专长 |
| **《瓦罗的怪物指南》（VGM）** | 怪物种族与亚种 |
| **《多元宇宙的怪物》（MotM）** | 多元宇宙的可玩种族与亚种 |
| **《费资本的巨龙宝库》（FToD）** | 龙裔变体、子职、专长与法术 |
| **《毕格比巨献：巨人之荣耀》（GotG）** | 巨人主题背景、专长与子职 |
| **《剑湾冒险者指南》（SCAG）** | 子职、亚种与背景 |
| **《Wildemount 探索者指南》（EGW）** | 子职、种族与时空魔法 |
| **《斯翠海文：混沌课程》（SCC）** | 学院背景、启蒙与吉祥物专长、学院法术及猫头鹰人等玩家选项 |
| **《城主指南 2014》（DMG）** | 死亡领域与破誓者 |

</details>

非 SRD 新增条目的说明采用简明双语摘要。部分复杂机制仍需要玩家按本桌规则手动处理。详细范围与验证记录见 [2014 规则库补充与验收](docs/2014规则库补充与验收.md)、[PHB 导入记录](docs/phb2014-import-completion.md) 和 [扩展书交叉验证](docs/expansion-source-validation.md)。

## 开发与贡献

<details>
<summary>项目结构、规则接口与本地构建</summary>

| 目录 | 用途 |
| --- | --- |
| [`flutter-prototype/`](flutter-prototype/README.md) | Windows 和 Android 的 Flutter/Dart 客户端，包含原生界面、本地资源以及 WebView2 / Android WebView 的 3D 骰盘集成 |
| [`app/`](app/README.md) | TypeScript 共享规则引擎，包含 Express 与 sql.js 规则服务、角色派生、战斗结算和存档迁移 |
| [`schema/`](schema/) · [`data/`](data/) · [`scripts/`](scripts/) | SQLite 表结构、规则数据、导入脚本与覆盖校验 |
| [`docs/`](docs/) · [`app/tests/`](app/tests/) | 设计与验收记录、规则和接口回归测试 |

[规则 API](app/server/api-router.ts) 提供 `/api/races`、`/api/classes`、`/api/backgrounds`、`/api/feats`、`/api/skills`、`/api/spells` 和 `/api/equipment` 等目录。建卡规则选项通过 `/api/rule-choices` 和 `/api/rules` 查询。角色与健康检查分别位于 `/api/characters` 和 `/api/health`。

本地开发使用 Node.js `>=22.12 <25`、pnpm `11.19.0`、Flutter `3.41.9` 和 Python 3。进入 `app/` 后执行 `pnpm install --frozen-lockfile`，进入 `flutter-prototype/` 后执行 `flutter pub get`。平台工具、构建命令及验证方式见 [Flutter 构建指南](flutter-prototype/README.md) 和 [规则引擎开发指南](app/README.md)。

</details>

欢迎通过 [GitHub Issues](https://github.com/JunperoH/DND-tool/issues) 反馈问题或提出建议。报告问题时请附上平台、应用版本和复现步骤。提交 PR 时请说明改动和所依据的 2014 版规则，并运行相关测试。

## 规则数据归属

本项目为非官方玩家工具，与 Wizards of the Coast 无关。SRD 5.1 和第三方数据的来源与许可见 [规则数据归属说明](data/external/5e-database-2014/ATTRIBUTION.md)。
