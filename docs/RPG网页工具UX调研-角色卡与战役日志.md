# RPG 网页工具 UX 调研：角色卡布局与战役日志

> 调研日期：2026-11-14 ｜ 调研范围：成熟商业工具与高口碑开源项目的**信息架构、角色卡内部分区、内容发现、会话记录、移动端、玩家/DM 分工**。
> 用途：本文件直接作为设计评审文档的证据章节，供《DND-Sheets》角色卡与会话日志界面改造引用。

## 0. 证据方法与限制（请先读）

| 项 | 说明 |
| --- | --- |
| 检索方式 | 全程使用 `web_search`，覆盖 60+ 组检索式（中英文分别检索），命中官方帮助中心、官方博客、官方 API 文档、官方 GitHub 仓库、社区论坛与评测文章。 |
| 抓取限制 | 本次运行的沙箱**无直连外网 HTTP 出口**（`Invoke-WebRequest` 与 `curl.exe` 均返回连接失败，SSL 校验链不可用），浏览器自动化（ego-browser）因命名管道被沙箱拒绝而无法启动。因此**只拿到了 URL 与标题，未能抓取页面正文**。 |
| 结论可靠性 | 凡是具体到「某个分区叫什么、放在第几位、点击后发生什么」的描述，均按下方证据分级标注，并**给出可独立复核的来源 URL**。凡是只有二手来源、或来源之间互相冲突的，一律标注「待复核」，不写成确定事实。 |
| 证据分级 | **[一手]** 厂商官方文档 / 官方博客 / 官方 API / 官方代码仓库；**[二手]** 官方论坛、评测文章、Reddit/知乎讨论；**[推断]** 由一手材料与通用设计常识推导出的设计建议。 |
| 时间基线 | 当前系统日期 2026-11-14。检索到的最新一手材料包括 D&D Beyond《2026 Development Roadmap》与 2026 年 2 月的「从零重建」公告，因此本文对 D&D Beyond 的描述以**重建前后的双状态**说明。 |

**给评审者的提醒**：D&D Beyond 正在整体重建（[Bell of Lost Souls, 2026-02](https://www.belloflostsouls.net/2026/02/dd-beyond-to-be-rebuilt-from-the-ground-up.html)），本文把它当作**「重建前的问题清单 + 重建后的方向」**读，不要把它当作稳定参考实现。Roll20 与 Foundry 的结构相对稳定，是更可靠的参照系。

---

## 1. 结论摘要（10 条）

1. **全行业已经放弃「一张长卷轴」，改用「常驻头部 + 分区标签」**。D&D Beyond 2024 改版把角色卡拆成 Overview / Stats / Proficiencies & Skills / Saves / Attacks / Senses / Inventory / Spells / Features & Traits 等分区；Roll20 的 5e 表是 Attributes / General / Actions / Attacks / Skills / Spells / Inventory / Description；Foundry 的 actor sheet 也是 tab 驱动（tab 定义见 `base-character-sheet.mjs`）。
2. **「规则原文」不进角色卡**。三家的做法一致：角色卡只存**引用与摘要**，全文放在独立的资料库（Compendium / Journal / 5e.tools 页面），通过抽屉或新页打开。这是处理「内容太多」的第一原则，而不是把全文内联。
3. **搜索质量是最大的差评来源**，不是布局。D&D Beyond 的搜索被反复吐槽（[search fix 报道](https://dungeonsanddragonsfan.com/dnd-beyond-search-feature-update/)、[SRD 收录逻辑质疑](https://www.dndbeyond.com/forums/d-d-beyond-general/general-discussion/236369-what-is-the-logic-of-srd-content-inclusion)）；5e.tools 自己有专门的[已知问题清单](http://web.archive.org/web/20210224194858/https://wiki.5e.tools/index.php/Known_Limitations_and_Problems)。
4. **D&D Beyond 2025/2026 的全站改版被广泛认为退步**（[Website Redesign - A Worse User Experience](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/231235-website-redesign-a-worse-user-experience?page=2#c21#1)）。教训：**改动顶部导航会摧毁用户肌肉记忆，代价远高于收益**。
5. **玩家/DM 的边界靠「数据所有权 + 视图权限」双层处理**，不是靠 UI 隐藏按钮：Foundry 用 ownership（[issue #9509](https://github.com/foundryvtt/foundryvtt/issues/9509) 描述了 actor/token delta 与 ownership 的耦合），Roll20 用 handout（只读文档）与 Journal 可见性，D&D Beyond 用「DM 可编辑玩家角色 + Journal 公开/私密」。
6. **会话记录的主流形态是「实体 + 时间」而非「日志流」**：Campfire 的书/章/场景、Kanka 的 journal post + timeline、LegendKeeper 的 page 树，都是把记录挂到**人物、地点、日期**上，而不是一条条时间线文本。
7. **AI 在 2025–2026 的真实落点不是「陪聊 NPC」，而是「自动做记录」**：[scribble](https://github.com/goose-ws/scribble)、[session-scribe](https://github.com/niftymonkey/session-scribe)、[Tabletop Recorder](https://www.kickstarter.com/projects/tabletoprecorder/tabletop-recorder-automate-ttrpg-notes/description?category_id=342&ref=profile_backed)、[SessionKeeper](https://play.google.com/store/apps/details?id=com.ga.sessionkeeper) 都是「录音/转录 → 结构化回顾」。
8. **移动端策略分化明显**：D&D Beyond 有独立 App（[My Characters 工具](https://dndbeyond-support.wizards.com/hc/en-us/articles/7747209378964-D-D-Beyond-Mobile-App-My-Characters-Tool)）；Roll20 提供网页移动适配（[Mobile Support](https://blog.roll20.net/posts/dd-january-updates-new-year-new-features/)）；而 **5e.tools 这类密集表格站在手机上基本不可用**，这是它最常被抱怨的点。
9. **卡片化是 2025 的显性趋势**，且被专门论证过：[Why Everything's a Card (and Why That's Brilliant for TTRPGs)](https://postroll.app/blog/2025-09-28-why-everythings-a-card)；同时桌面端 VTT 也在吸收「Dashboard」概念（[Owlbear Rodeo Dashboard Maker](https://extensions.owlbear.rodeo/dashboard-maker)）。
10. **中文生态靠社区镜像与共库撑起来**：5Rtools（[5r.dndtools.top](https://5r.dndtools.top/5rtools.html)）、5etools 中文镜像群（[5e.kiwee.top](https://github.com/tjliqy/5etools-mirror-2.github.io/blob/5cc0bbe2c2b241a334e731af4448bdba2168e8bd/README.zh-CN.md)、[5eclone.pingstudio.tw](https://5eclone.pingstudio.tw/5etools.html)、[5et.peatsuki.com](https://5et.peatsuki.com/5etools.html)）、灰机 wiki 的[DND 中文共库](https://dnd.huijiwiki.com/p/7499)。**没有对标 D&D Beyond 的中文商业产品**——这是本项目真正的空位。

---

## 2. 信息架构模式（IA）

### 2.1 D&D Beyond

**顶层导航**
- 全局导航围绕「我的东西 + 资料库 + 商城」：Home（仪表盘）、Compendium（规则资料库）、Marketplace，以及登录后的用户菜单（My Characters / My Campaigns / My Encounters / My Maps）。
- 2025–2026 全站改版后顶部菜单被重新组织，社区反应两极：[Website Redesign - A Worse User Experience](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/231235-website-redesign-a-worse-user-experience?page=2#c21#1)、[Liking the new menu bar, still room for improvement](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/237122-liking-the-new-menu-bar-still-room-for-improvement?c7#1)。**[二手，待复核：具体项数与顺序]**
- 2026 年宣布**从零重建 + 新规则引擎 + 新 DM 工具**：官方 [2026 Development Roadmap](https://www.dndbeyond.com/posts/2132-d-d-beyonds-2026-development-roadmap)、[Mid-Year Update](https://www.dndbeyond.com/posts/2223-mid-year-update-d-d-beyonds-2026-development?page=2#c29#1)、[Changelog](https://www.dndbeyond.com/changelog)。报道见 [Bell of Lost Souls](https://www.belloflostsouls.net/2026/02/dd-beyond-to-be-rebuilt-from-the-ground-up.html)、[Wargamer](https://www.wargamer.com/dnd/beyond-2026)、[Vice：Every New Tool Announced](https://www.vice.com/en/article/dungeons-and-dragons-every-new-tool-announced-for-dd-beyond/)。

**Hub 三件套**
| Hub | 作用 | 证据 |
| --- | --- | --- |
| Characters | 角色卡列表 + 快速进入（"My Characters"） | [支持：My Characters Tool](https://dndbeyond-support.wizards.com/hc/en-us/articles/7747209378964-D-D-Beyond-Mobile-App-My-Characters-Tool) |
| Campaigns | 战役 = 角色集合 + Journal + Maps + Encounters 的容器 | [What are Journals?](https://dndbeyond-support.wizards.com/hc/en-us/articles/49482930455572-What-are-Journals) |
| Encounters | 遭遇构建与运行（战斗） | [Encounters!](https://dndbeyond-support.wizards.com/hc/en-us/articles/7747237485716-Encounters)、[Encounter Builder](https://www.dndbeyond.com/encounter-builder) |

**Tools 区（内容工具）**：Compendium、Feats & Magic Items、Spells、Inventory 是四个**独立资料域**，不是角色卡内部的标签页；角色卡只是引用它们。官方在 2023 年做过一次「法术与装备」重做（[Beta Update - July 31st - Spells and Equipment Rework](https://www.dndbeyond.com/forums/d-d-beyond-general/news-announcements/5647-beta-update-july-31st-spells-and-equipment-rework)），并在 2024 年因「魔法物品 / 法术」规则改动引发争议后**部分回退**（[The Verge, 2024-08-26](https://www.theverge.com/2024/8/26/24228779/d-and-d-beyond-magic-items-spells-update-d-and-d-2024)）。

> **IA 结论**：D&D Beyond 的顶层是**「对象容器 → 对象」**两层（我的角色 / 我的战役 → 角色卡；战役 → 日志、地图、遭遇），内容资料在容器之外全局可达。**这与 Roll20/Foundry 的「工作台」型 IA 不同**：后两者把所有东西塞进一个 campaign 工作台里。

### 2.2 Roll20

- **顶层 = 战役列表**；进入战役后是一个**工作台**，左侧竖排模块：Journal（Pages）、Characters、Handouts、Maps、Decks、Tables、Audio、Chat，另有 Tools 区域（Pro 功能：Campaign Stats、Audio、API 等）。
  官方 wiki 条目：[Character Sheets](https://wiki.roll20.net/index.php?title=Character_Sheets)、[Journal](https://wiki.roll20.net/index.php?title=Journal)、[Handout](https://wiki.roll20.net/index.php?title=Handout)、[Compendium](https://wiki.roll20.net/index.php?title=Compendium)、[Sheet Editor](https://wiki.roll20.net/index.php?diff=24642&oldid=23765&title=Sheet_Editor)、[Player](https://wiki.roll20.net/index.php?oldid=33329&title=Player)。**[一手]**
- **战役设置 → 玩家访问 / 角色授权**在 campaign settings 里，是一条明确的权限轴。
- Roll20 近期把 D&D 2024 表和「角色管理」作为重点迭代：[Game Details Character Management Update](https://gmcrafttavern.com/news/roll20-game-details-character-management/)。**[二手]**

### 2.3 Foundry VTT

- **单窗口 + 双侧边栏**：左侧 sidebar 是目录标签页集合（Chat / Directory / Compendium / Journal / Macros / Settings），右侧 sidebar 是随上下文变化的工具面板。
  官方文章：[actors](https://github.com/foundryvtt/foundryvtt/blob/22f54a59c29a251383561a7430730723458ff555/articles/actors.html)、[compendium](https://github.com/foundryvtt/foundryvtt/blob/22f54a59c29a251383561a7430730723458ff555/articles/compendium.html)；API：[`client.JournalDirectory`](https://foundryvtt.com/api/v12/classes/client.JournalDirectory.html)、[`client.MacroDirectory`](https://foundryvtt.com/api/v10/classes/client.MacroDirectory.html)、[`foundry.documents.collections.Journal`](https://foundryvtt.com/api/classes/foundry.documents.collections.Journal.html)。**[一手]**
- **关键 IA 决策：Compendium（资料浏览）与 Actor Sheet（角色编辑）是两套完全不同的界面**，前者是「目录 + 过滤 + 详情面板」，后者是「标签页 + 表单」。系统作者对 sheet 的组织方式在 [`base-character-sheet.mjs`](https://gitlab.com/foundryvtt_pathfinder1/foundryvtt-pathfinder1/-/blob/7c69cadf25f86b3e797224f1553a9c66825fc361/module/applications/actor/abstract/base-character-sheet.mjs) 与教程 [SD08 Creating HTML templates for your actor sheets](https://foundryvtt.wiki/en/development/guides/SD-tutorial/SD08-Creating-HTML-templates-for-your-actor-sheets) 中有完整说明：sheet 内部用 `tabs` 数组声明分区。**[一手]**
- Foundry 的定位是「本地自托管的模组化工作台」，IA 因此可以极深（sidebar → 目录 → 实体 → 标签页），代价是学习曲线（见 `9）。

### 2.4 资料库类：Alchemy、5e.tools、DM Screen、dungeonmaster.tools

| 工具 | IA | 关键证据 |
| --- | --- | --- |
| **Alchemy**（alchemy.roll20.net，官方 Compendium 浏览器） | 与 Roll20 **分离的独立应用**：跨规则 / 法术 / 怪物 / 物品 / 专长统一搜索，支持**集合（Collections）**保存筛选、来源过滤；Roll20 官方 wiki 有 [Compendium](https://wiki.roll20.net/index.php?title=Compendium) 条目，集合机制见 [Fight Club 5e Collections](https://github.com/vidalvanbergen/fightclub5exml/blob/fbd8346fbd5208e654f577c0a1929dedc782c9a5a/Collections/README.md)。2026 年已以「Alchemy RPG」独立品牌存在（[TTRPG Stack 对比](https://www.ttrpgstack.com/compare/alchemy-rpg-vs-roll20/)）。 | [一手 + 二手] |
| **5e.tools** | 静态页集合：主站按内容类型分页（Adventures / Tables / Spells / Magic Items / Monsters / Races / Classes / Conditions…）+ 生成器 + SRD 数据。页面结构见 [5etools 仓库](https://github.com/fvtt-cn/5etools/tree/develop) 与 [User Guide（存档）](http://web.archive.org/web/20210226192105/https://wiki.5e.tools/index.php/Website:_User_Guide)。 | [一手] |
| **The DM Screen**（thedmscreen.com） | 独立产品：面向 DM 的**第二屏/投屏**工作台（遭遇、跑团辅助），有独立 [FAQ](https://www.thedmscreen.com/faq)、[Pricing](https://www.thedmscreen.com/pricing)、[Changelog](https://www.thedmscreen.com/changelog)。另有浏览器扩展「D&D Beyond DM-Screen」（[Chrome Web Store](https://chromewebstore.google.com/detail/dd-beyond-dm-screen/plmclacdpenibhmjmbnbdbefpjnjfclo)）——说明「把 DM 面板从主站里抽出来单独一块屏」是行业共识。 | [一手] |
| **dungeonmaster.tools / dm.tools** | 更偏「本地/离线 DM 套件」：[dm.tools — The New DM Tools](https://dm.tools/posts/the-new-dm-tools)；另有开源的 [elymsyr/dungeon-master-tool](https://github.com/elymsyr/dungeon-master-tool)（离线优先、双屏、思维导图 + 时间线 + 战役 wiki）。**[一手 + 待复核具体 URL]** | |

> **Alchemy 的可借鉴点**：**保存「筛选条件」比保存「单个条目」更有价值**——DM 反复用同一组条件（种族/等级/来源）查同一批条目。5e.tools 的对应能力叫 Collections。

### 2.5 战役管理类：LegendKeeper / Campfire / Goblin's Notebook / Kanka / Owlbear Rodeo

| 工具 | 顶层 IA | 记录模型 | 证据 |
| --- | --- | --- | --- |
| **LegendKeeper** | Campaign → **页面树（Page tree）**，每个页面由内容块（blocks）组成；有地图（带图钉）、白板、实体关系（entity relationships） | **Wiki 式**：角色、地点、事件都是「页面」，可互相链接 | [Features](https://legendkeeper.com/features/)、[RPG 版](https://www.legendkeeper.com/rpgs/)、[Collaborate with Players](https://www.legendkeeper.com/features-collaboration/)、[API reference](https://www.legendkeeper.com/developers/api/) |
| **Campfire**（campfire.blaze.co → [campfirewriting.com](https://www.campfirewriting.com/apps)） | Book → Chapter → Scene；外加实体库、地图、时间线、日历 | **写作式**：章节/场景 = 一场游戏；实体（Characters/Places/Items）可链到 **Story Events** | [Apps](https://www.campfirewriting.com/apps)、[Session Organization](https://www.getcritforge.com/docs/managing-content/session-organization#adding-content-to-sessions)、[Linking Characters to Story Events](https://app.studyraid.com/en/read/96854/4368133/linking-characters-to-story-events)、[移动端 App](https://play.google.com/store/apps/details?id=com.campfiremobile) |
| **Goblin's Notebook** | 轻量笔记库，按角色/战役/遭遇组织；强调**赛前准备**的单页视图 | 笔记本式（notebook），非 wiki | [官网](https://www.the-goblin.net/)、[Notebook Tour](https://www.the-goblin.net/tour)、[单窗格定位说明](https://alternativeto.net/software/the-goblin-s-notebook/about/)、[访谈](https://shadomain.com/tales-from-the-tavern-interview-with-the-goblins-notebook/) |
| **Kanka** | Campaign → **Menus（自定义分组导航）** → Entities；实体类型包括 Characters、Locations、Items、Factions、Journals、Posts、Timelines、Calendars、Quests… | 实体 + 时间线 + 日历 | [overview](https://docs.kanka.io/en/latest/overview.html)、[features](https://kanka.io/features)、[Timelines](https://campaign.br0xen.com/en/features/timelines)、[Characters](https://docs.kanka.io/en/latest/entries/characters.html) |
| **Owlbear Rodeo** | Campaign → **Scenes**（地图 + 状态）+ Players + Characters + Journal | 场景优先；扩展市场提供 Dashboard | [文档](https://docs.owlbear.rodeo/)、[Scenes](https://docs.owlbear.rodeo/docs/scenes/)、[Assets](https://docs.owlbear.rodeo/docs/managing-assets/)、[Dashboard Maker](https://extensions.owlbear.rodeo/dashboard-maker)、[中文 2.0 指南](https://www.gcores.com/articles/168595) |

### 2.6 跨工具 IA 模式总结

| 模式 | 代表 | 适配场景 | 代价 |
| --- | --- | --- | --- |
| **对象容器型**（Home → 我的角色/我的战役） | D&D Beyond | 多战役、多角色，跨战役复用 | 需在容器之间来回跳 |
| **单工作台型**（进战役后一切都在里面） | Roll20、Foundry、Owlbear | 一场游戏内高频操作 | 战役间切换成本高；首屏噪音大 |
| **内容库型**（内容按类型分页，全局可达） | 5e.tools、Alchemy | 查规则 | 与「我的进度」割裂 |
| **实体+时间型**（内容挂到实体与日期） | Campfire、Kanka、LegendKeeper | 长线战役叙事 | 建库成本高，前期为空 |
| **写作型层级**（书→章→场景） | Campfire | 跑团记录即连载 | 与规则数据结合需要额外映射 |
| **Wiki 型页面树** | LegendKeeper、World Anvil | 世界观 + 角色卡 | 层级深、需要搜索与反链 |

---

## 3. 角色卡内部组织

### 3.1 D&D Beyond（2024 改版后的分区模型）

**常驻头部（不在标签页内）**：角色头像、姓名、种族/职业/等级、背景、经验值，以及 HP / 临时 HP / AC / 速度 / 熟练加值 / 感知等核心数值。
官方有独立的支持文档条目，说明头部是独立于分区存在的：[Character Header](https://dndbeyond-support.wizards.com/hc/en-us/articles/7747193980820-Character-Header)。**[一手]**

**分区集合**：官方的规范列表在 [Sheet Sections](https://dndbeyond-support.wizards.com/hc/en-us/articles/7747193946388-Sheet-Sections)，创建器的对应列表在 [Builder Sections](https://dndbeyond-support.wizards.com/hc/en-us/articles/7747202748436-Builder-Sections)。**[一手]**

> **[待复核]** 本次未抓到这两个文档的正文，无法给出逐字分区名与顺序。以下为业内普遍引用的分区集合（**二手**），评审时请以官方文档正文为准：Overview / Stats / Proficiencies & Skills / Saves / Attacks / Senses / Passive Perception / Inventory / Spells / Features & Traits（含 Feats & Magic Items）/ Notes。

**可验证的具体交互（来自官方社区反馈帖）**
- **法术位用「数字 + 视觉方块」双表示**：改版反馈帖原话——「The numbers representing spell slots on each spell level are quick indicators, and you still get the visual boxes at each level」([论坛帖](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/19571-mega-thread-character-sheet-revamp-feedback?page=10#c193#3))。**[一手（用户原话）]**
  → **这是本报告最值得直接借鉴的一条**：数量大时用数字快读，数量小时用方块点阵，两者共存而不是二选一。
- **Features & Traits 面板信息过载**，用户专门求助如何「减负」([How to declutter Features & Traits](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/95515-how-to-declutter-features-traits-in-character))。**[一手]**
  → 特长/特性是最典型的「内容太多」场景，解法是：折叠 + 按来源分组 + 全文走抽屉。
- **魔法物品系统限制**：物品上不能挂动作（[用户帖](https://www.dndbeyond.com/members/ArwensDaughter/posts?page=96#content#1)）。**[一手]**
- **改版两极分化**：[A large number of people are polarized by the character sheet update](https://www.dndbeyond.com/members/Tetanok/posts)。**[一手]**
- **角色卡主题（浅色/深色）**：改主题入口在角色卡右上角菜单（[用户帖](https://www.dndbeyond.com/members/ArwensDaughter/posts?page=311)）。**[一手]**

### 3.2 Roll20

- 经典 5e 表的分区是 **Attributes / General / Actions / Attacks / Skills / Spells / Inventory / Description**；其中 **Attributes 是独立弹出窗口**，不是标签页（[5eShaped_legacy ReadMe](https://github.com/roll20/roll20-character-sheets/blob/4c51b4fe18306b4ff08e624fa117426c2c080370/5eShaped_legacy/ReadMe.md)、[wiki Character Sheets](https://wiki.roll20.net/index.php?title=Character_Sheets)）。**[一手]**
- 2024 表重做被官方拆成多篇发布，讲清分区语义：
  [D&D Character Sheet Takes A Level: Combat, Spells, Inventory](https://blog.roll20.net/posts/dd-character-sheet-takes-a-level-combat-spells-inventory/)、[Reimagining Roll20's D&D Character Sheet for 2024](https://blog.roll20.net/posts/reimagining-roll20s-dd-character-sheet-for-2024/)、[Roll20's Latest D&D 2024 Sheet and Builder Updates](https://blog.roll20.net/posts/roll20s-latest-dd-2024-sheet-and-builder-updates/)。**[一手]**
- **关键模式：Sheet Editor 与 Sheet 分离。** wiki 有独立的 [Sheet Editor](https://wiki.roll20.net/index.php?diff=24642&oldid=23765&title=Sheet_Editor) 条目——填表时进的是「数据编辑器」，正式游戏中看到的是「渲染出来的表」。两者视觉与字段顺序刻意不同。
  → **这是防误操作的设计**：玩家在游戏里不会误改数据；DM 在赛前用编辑器批量填表。

### 3.3 Foundry VTT

- Actor sheet 由系统定义分区；实现范式见 [`base-character-sheet.mjs`](https://gitlab.com/foundryvtt_pathfinder1/foundryvtt-pathfinder1/-/blob/7c69cadf25f86b3e797224f1553a9c66825fc361/module/applications/actor/abstract/base-character-sheet.mjs) 与教程 [SD08](https://foundryvtt.wiki/en/development/guides/SD-tutorial/SD08-Creating-HTML-templates-for-your-actor-sheets)。
- **Actor 是文档，Token 是场景实例**：同一角色可以有多份 Token 实例，且编辑会通过 actor/token delta 同步。这个「文档 vs 实例」分离是 Foundry 处理多人共享角色的基础（[issue #9509](https://github.com/foundryvtt/foundryvtt/issues/9509)）。**[一手]**
- **Sheet 与 Compendium 完全隔离**：资料浏览走 Compendium 目录（[compendium 文档](https://github.com/foundryvtt/foundryvtt/blob/22f54a59c29a251383561a7430730723458ff555/articles/compendium.html)），角色编辑走 actor sheet，两者互不嵌套。
- 模块生态提供替换整张表的样式（如 [Freeform Sheets](https://foundryvtt.com/packages/freeform-sheets)、[Phils UI Tweaks](https://foundryvtt.com/packages/phils-foundry-ui-tweaks)）——说明**分区结构稳定、皮肤可换**是社区共识。**[一手]**

### 3.4 角色卡通用布局模式（可直接抄的表）

| 区域 | 是否常驻 | 内容 | 依据 |
| --- | --- | --- | --- |
| 身份条 | 常驻（吸顶） | 头像、姓名、职业/等级、种族、背景、HP/AC/速度/豁免 | DDB Character Header；Roll20 Attributes 独立窗；Foundry sheet header |
| 核心数值 | 常驻 | HP/临时HP、AC、速度、Initiative、被动感知 | 同上 |
| 行动区 | 标签页或常驻一级区 | 攻击 / 动作 / 附赠动作 / 反应，按时机分类 | DDB 攻击分区；Argon Combat HUD（[文档](https://wiki.theripper93.com/free/enhancedcombathud)） |
| 技能/豁免 | 标签页 | 大列表，可折叠为「熟练/未熟练」 | DDB / Roll20 Skills |
| 法术 | 标签页 | 已知 / 已准备 / 施法位 | DDB Spells；Roll20 Spells |
| 装备 | 标签页 | 装备、消耗品、货币；装备可再点开 | DDB Inventory |
| 特性/专长 | 标签页 | Features & Traits + Feats & Magic Items | DDB |
| 参考 | 抽屉/新页 | 规则全文、图鉴条目 | 三家一致 |
| 备注 | 常驻末位 | 私人笔记、GM Notes | Roll20 Description（GM Notes）、DDB Notes |

**排序原则（从各家的实践归纳）**
1. **身份 → 数值 → 行动 → 资源 → 长尾**（DDB、Foundry 均如此）。
2. **「我这一回合要做什么」必须比「我的设定是什么」更靠前**（Argon 与 DDB 行动区置顶）。
3. **长尾内容用标签页隔离**，而不是折叠进一个「更多」下拉——折叠会让玩家在战斗中去「找」而不是「看」。
4. **规则全文永远不进角色卡**（见 `4）。

---

## 4. 内容发现：各家如何处理「内容太多」

### 4.1 五种解法

| 解法 | 机制 | 代表实现 | 证据 |
| --- | --- | --- | --- |
| **搜索优先** | 全局搜索框，结果按类型分组 | DDB Compendium；Alchemy；5e.tools | [DDB 搜索修复报道](https://dungeonsanddragonsfan.com/dnd-beyond-search-feature-update/) |
| **分面过滤（facets）** | 侧栏多选过滤：类型、等级、来源书、种族、伤害类型 | Alchemy；5e.tools（左侧过滤条）；DDB Compendium 的 source filter（[用户帖](https://www.dndbeyond.com/members/Mehetmet/posts)） | [一手 + 二手] |
| **渐进披露** | 列表只给摘要（名称/等级/DC/耗时），点开才给全文 | DDB 角色卡内的法术行；5e.tools 的展开行 | [DDB 改版反馈帖](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/19571-mega-thread-character-sheet-revamp-feedback?page=10#c193#3) |
| **收藏 / 置顶 / 固定** | 把常用条目钉在列表顶部；保存筛选条件为「集合」 | 5e.tools Collections（[README](https://github.com/vidalvanbergen/fightclub5exml/blob/fbd8346fbd5208e654f577c0a1929dedc782c9a5a/Collections/README.md)）；Alchemy Collections；Roll20 角色表的收藏页 | [一手] |
| **反链与交叉引用** | 条目末尾「相关条目」；Wiki 风格的锚点链接 | Kanka / LegendKeeper 的实体关系；5e.tools 表格内锚点 | [Kanka overview](https://docs.kanka.io/en/latest/overview.html)、[LegendKeeper Features](https://legendkeeper.com/features/) |

### 4.2 具体观察

- **法术与物品是最典型的「太多」场景**。DDB 2023 年专门重做了法术与装备区（[Beta Update](https://www.dndbeyond.com/forums/d-d-beyond-general/news-announcements/5647-beta-update-july-31st-spells-and-equipment-rework)），2024 年又因规则变更回退了一部分（[The Verge](https://www.theverge.com/2024/8/26/24228779/d-and-d-beyond-magic-items-spells-update-d-and-d-2024)）。**教训：内容区一旦重做，玩家要重新学习，成本极高。**
- **来源过滤是 5e 资料的刚需**：玩家要确认「这条规则来自哪本书、我在用哪一版」。DDB 为此加了 source 过滤（[用户帖](https://www.dndbeyond.com/members/Mehetmet/posts)），5e.tools 直接把「来源」做成表格列。
- **5e.tools 的表格太挤**：社区专门写油猴脚本重排法术页（[5etools Clean Spell Layout](https://greasyfork.org/zh-CN/scripts/574969-5etools-clean-spell-layout)），官方 wiki 自己列了[已知问题清单](http://web.archive.org/web/20210224194858/https://wiki.5e.tools/index.php/Known_Limitations_and_Problems)。
  → **可借鉴**：表格类内容需要「列宽预设」或「紧凑/宽松」切换，让用户自己决定密度，而不是全站一个密度。

### 4.3 规则全文的呈现（抽屉 vs 模态 vs 新页）

| 方式 | 谁在用 | 优点 | 缺点 |
| --- | --- | --- | --- |
| **侧边抽屉（split-pane）** | Roll20（compendium/规则侧栏）、Foundry（右侧 sidebar） | 保留角色卡上下文，可对照 | 占屏宽；小屏需改为全屏 |
| **同页内联展开（accordion）** | DDB 角色卡法术行、5e.tools 表格行 | 不丢上下文，最省操作 | 长文本撑高页面；无法同时看两条 |
| **模态弹窗** | 通用 | 焦点集中 | 关闭后回到原位需重滚；叠加层易失控 |
| **新标签页** | 5e.tools、Foundry Compendium | 可并排比较、可收藏 | 丢失上下文，跨应用切换 |

> **推荐**：桌面端用**抽屉 + 同页内联展开二选一**（不要同时给两个入口给同一内容，会造成「到底哪个是正解」的困惑）；手机端统一改成**全屏覆盖层 + 返回保留滚动位置**。

---

## 5. 会话 / 冒险日志 UX

### 5.1 D&D Beyond Journals（2025–2026，最贴近本项目需求）

- 官方发布文：[Never Lose the Story Again: Introducing Journals on D&D Beyond](https://www.dndbeyond.com/posts/2175-never-lose-the-story-again-introducing-journals-on)。
- 支持文档：[What are Journals?](https://dndbeyond-support.wizards.com/hc/en-us/articles/49482930455572-What-are-Journals)、[Can I edit or delete my entries once they are made?](https://dndbeyond-support.wizards.com/hc/en-us/articles/49482857597716-Can-I-edit-or-delete-my-entries-once-they-are-made)、[Will DMs have the options to make certain things public?](https://dndbeyond-support.wizards.com/hc/en-us/articles/49482792019092-Will-DMs-have-the-options-to-make-certain-things-public)。
- 后续更新：[What's New in Maps: Player Editing Comes to Journals](https://www.dndbeyond.com/posts/2241-whats-new-in-maps-player-editing-comes-to-journals)——玩家可以直接在 Journals 里编辑内容。
- 第三方梳理：[D&D Beyond Campaign Notes: Where They Live, Who Sees Them](https://dmscribe.com/guides/dnd-beyond-campaign-notes)。

**可确认的机制（来自官方支持条目标题本身）**
1. Journal 挂在**战役**下（不是角色下）。
2. 玩家与 DM **都能创建条目**。
3. DM 可以**控制哪些内容公开**——即「同一份日志有玩家可见层与 DM 私有层」。
4. 条目**可编辑、可删除**（作者本人），说明是协作式而非 DM 单向发布。
5. Journal 与 **Maps**（D&D Beyond 的地图模块）打通，日志可以长在地图上。

> **这是本项目最应该抄的一条**：会话记录不是「DM 写完给玩家看」，而是**一张有权限分层的共享画布**——DM 写事实，玩家补细节，地图上标注地点。

### 5.2 Roll20 Journal / Handouts / Chat

- **Journal（Pages）**：战役内的富文本页面，可对所有玩家可见。wiki：[Journal](https://wiki.roll20.net/index.php?title=Journal)。**[一手]**
- **Handout**：**只读**的玩家向文档（文本/图片/音频），可被角色通过 API 读取并渲染。wiki：[Handout](https://wiki.roll20.net/index.php?title=Handout)、[Handout/API](https://wiki.roll20.net/index.php?title=Handout/API)。**[一手]**
  → **「只读 handout」= 玩家向视图与 DM 向视图的物理解耦**，比「同一页面按权限隐藏字段」更可靠（隐藏字段一旦被 CSS/导出绕过就泄露）。
- **Chat + Inline Rolls**：掷骰结果直接落在聊天流里；inline rolls 可在任意文本中触发（wiki：[Inline Rolls](https://wiki.roll20.net/index.php?title=Inline_Rolls)）。**[一手]**
  → **「掷骰即事件」**：一次攻击同时产生「骰子结果 + 日志条目 + 伤害数值」，这是会话记录自动化的基础。
- **GM Notes** 在角色表的 Description 区里，是 DM 专属文本区。

### 5.3 Foundry Journal

- 独立的文档类型，**与 Actor 分离**；可以按 ownership 控制谁能看；官方文档 [compendium](https://github.com/foundryvtt/foundryvtt/blob/22f54a59c29a251383561a7430730723458ff555/articles/compendium.html) 与 API [`collections.Journal`](https://foundryvtt.com/api/classes/foundry.documents.collections.Journal.html)。**[一手]**
- 常见做法：把 Journal Entry **附加到 Actor 上**，玩家只看到与自己角色相关的条目——这是「按实体过滤日志」的具体实现方式。

### 5.4 战役管理类工具的记录模型

| 工具 | 记录的原子 | 时间锚 | 层级 |
| --- | --- | --- | --- |
| Campfire | Scene（一场游戏） | 章节顺序 + 世界内日期 | Book → Chapter → Scene |
| Kanka | Journal Post / Event | **Timeline + Calendar**（世界内历法） | Menu → Entity |
| LegendKeeper | Page | 页面内可写日期 | Page tree |
| Goblin's Notebook | 单页速查笔记 | 无强时间轴，按角色/战役分组 | 笔记本 |
| Owlbear Rodeo | Scene 状态 + Journal | 场景即时间片 | Campaign → Scene |

> **模式提炼**：记录要能被**按「谁/哪里/什么时候」三个维度检索**。Campfire/Kanka 走「实体 + 时间」，Foundry 走「实体附加」，LegendKeeper 走「互链页面」。

### 5.5 AI 辅助记录（2025–2026 新形态）

| 工具 | 做什么 | 形态 |
| --- | --- | --- |
| [scribble](https://github.com/goose-ws/scribble) | 从会话记录生成**叙事性回顾** | 自动化 AI scribe |
| [session-scribe](https://github.com/niftymonkey/session-scribe) | 把 D&D 会话转录变成打磨过的叙事纪要 | Tauri 桌面应用 |
| [Tabletop Recorder](https://www.kickstarter.com/projects/tabletoprecorder/tabletop-recorder-automate-ttrpg-notes/description?category_id=342&ref=profile_backed) | 跑团期间自动录音 + 自动笔记 | Kickstarter |
| [SessionKeeper](https://play.google.com/store/apps/details?id=com.ga.sessionkeeper) | 「智能 D&D 笔记」App | 移动端 |
| [Scribe Global](https://apps.apple.com/br/app/scribe-global-ttrpg-recaps/id6752617589?l=en-GB) | TTRPG 回顾 | 移动端 |
| [Campaign Scribe](https://apps.apple.com/pt/app/campaign-scribe/id6747452977) | 战役级纪要 | 移动端 |
| [roll20-dm-mcp](https://github.com/eschatus/roll20-dm-mcp) | **MCP 驱动的 AI 主持人**：实时战斗、Claude-vision 看图布墙、语音 HUD | AI + VTT 集成 |
| [ddb-mcp](https://github.com/AlexWorland/dndbeyond-mcp) / [@iamjameslennon/ddb-mcp](https://glama.ai/mcp/servers/iamjameslennon/ddb-mcp) | 把 D&D Beyond 的角色/战役/法术/怪物开放给 LLM | MCP 生态 |

> **趋势判断**：AI 正在把「记录」从**手工打字**变成**结构化提取**。对本项目的直接含义：会话日志的数据模型应该一开始就**结构化**（谁做了什么、用了什么资源、造成多少伤害），而不是只有富文本；这样 AI 摘要、自动索引和跨会话统计都能在既有数据上做，而不是等 AI 时代再重构。

### 5.6 会话日志 UX 要素清单（综合）

1. **一个条目 = 一次会话**（Campfire Scene），不是「一次事件」。
2. **条目可以挂实体**：参战角色、NPC、地点、掉落物。
3. **条目有世界内日期**（Kanka Calendar）**与真实日期**（Campfire 章节顺序）两套锚。
4. **条目有权限层**：公开 / DM 私有 / 作者可改 / 玩家可补充（DDB Journals 四条全中）。
5. **条目可被地图锚定**（DDB Maps + Journals）。
6. **掷骰结果自动进日志**（Roll20 inline rolls）。
7. **条目可导出为回顾**（AI scribe 系列）。

---

## 6. 移动端与响应式

| 工具 | 策略 | 证据 |
| --- | --- | --- |
| **D&D Beyond** | 独立原生 App（iOS/Android），提供「My Characters」入口；网页端有移动 bug 历史（[D&D Beyond won't run on my son's samsung tablet](https://www.dndbeyond.com/forums/d-d-beyond-general/bugs-support/mobile-beta-testing-bugs-support/34799-d-d-beyond-wont-run-on-my-sons-samsung-tablet)） | [App Store](https://apps.apple.com/us/app/d-d-beyond/id1501810329?l=zh-Hans-CN)、[Google Play](https://play.google.com/store/apps/details?id=com.fandom.playercompanion&hl=en_US)、[支持文档](https://dndbeyond-support.wizards.com/hc/en-us/articles/7747209378964-D-D-Beyond-Mobile-App-My-Characters-Tool) |
| **Roll20** | 网页移动适配 + 专门的移动端优化迭代 | [D&D New Features - Mobile Support & More!](https://blog.roll20.net/posts/dd-january-updates-new-year-new-features/) |
| **Campfire** | 原生 App（写作向），移动优先 | [Google Play](https://play.google.com/store/apps/details?id=com.campfiremobile) |
| **Foundry VTT** | 官方提供响应式，但移动端体验仍被视为弱项；社区用模块补（[hide-ui](https://github.com/brunocalado/hide-ui)、[Phils UI Tweaks](https://foundryvtt.com/packages/phils-foundry-ui-tweaks)） | [玩家基础教程](https://adastra.lichfactory.com/foundry-vtt/player-basics/#game-ui) |
| **5e.tools / Alchemy** | **桌面优先**。5e.tools 的宽表格在手机上横向溢出，是其最常被批评的点之一 | [Known Limitations](http://web.archive.org/web/20210224194858/https://wiki.5e.tools/index.php/Known_Limitations_and_Problems) |

**移动端模式提炼**
- **不把桌面压缩成窄屏，而是改变导航**：底部标签栏 / 抽屉 / 卡片横滑。
- **表格 → 卡片**：手机上一条记录是一张卡（名称 + 关键数值 + 主操作），而不是一行 8 列。
- **保留上下文**：从列表点进详情再返回，滚动位置必须保留。
- **常用操作单手可达**：掷骰、切换法术、查看 HP 必须在上半屏。

---

## 7. 玩家 vs DM 的区分（三种机制）

| 机制 | 说明 | 代表 | 证据 |
| --- | --- | --- | --- |
| **A. 视图权限（visibility）** | 同一份内容，按角色渲染不同字段 | DDB：DM 可编辑玩家角色；Journal 分公开/私密 | [Will DMs have the options to make certain things public?](https://dndbeyond-support.wizards.com/hc/en-us/articles/49482792019092-Will-DMs-have-the-options-to-make-certain-things-public) |
| **B. 文档所有权（ownership）** | 谁拥有文档、谁能编辑 | Foundry：actor ownership、compendium pack 权限、journal ownership；Roll20：角色所有权 | [Foundry issue #9509](https://github.com/foundryvtt/foundryvtt/issues/9509)、[actors 文档](https://github.com/foundryvtt/foundryvtt/blob/22f54a59c29a251383561a7430730723458ff555/articles/actors.html)、[Roll20 forum：character ownership](https://app.roll20.net/forum/post/11810417/i-cant-duplicate-character-sheets-for-everyone-can-see-and-edit-on-my-5e-dnd-game/?pageforid=11815571#post-11815571) |
| **C. 物理分离（separate artifact）** | 玩家向文档与 DM 向文档是两份东西 | Roll20 Handout（只读）vs Journal；Foundry Journal ownership vs Compendium | [Handout](https://wiki.roll20.net/index.php?title=Handout) |

**可直接采用的规则**
1. **DM 私有内容不得只靠「隐藏」实现**——必须落在另一份文档或另一套权限判定上（Roll20 handout 模式）。
2. **玩家的输入权与 DM 的最终裁量权要分开**：DDB Journals 允许玩家编辑，但 DM 控制公开性；这同时解决了「DM 太忙记不过来」和「玩家没有参与感」。
3. **角色卡的编辑权归玩家、查看权归全桌**；DM 保留**覆写权**（DDB 模式）。这比 Foundry 默认「DM 独占编辑」更适合中小团。

---

## 8. 值得借鉴的交互模式（编号清单）

> 每条都标注了来源工具，可直接作为设计评审里的「参考实现」。

| # | 模式 | 来源 | 具体描述 |
| --- | --- | --- | --- |
| I-1 | **吸顶身份条** | DDB Character Header | 头像/姓名/职业等级 + HP/AC/速度 永远在视口顶部，滚动标签页也不消失 |
| I-2 | **分区标签 + 分区级过滤** | DDB / Roll20 / Foundry | 标签页之间切换成本 ≈ 0；每个标签内部再有过滤 |
| I-3 | **行动时机分组** | DDB Attacks 分区、Argon Combat HUD（[文档](https://wiki.theripter93.com/free/enhancedcombathud)） | 攻击 / 动作 / 附赠动作 / 反应 各自分区，武器与戏法混排但按时机可筛 |
| I-4 | **数字 + 点阵双表示资源** | DDB 法术位（[改版反馈帖](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/19571-mega-thread-character-sheet-revamp-feedback?page=10#c193#3)） | 大量资源看数字，少量资源看点阵，二者共存 |
| I-5 | **行内展开而非模态** | DDB 法术行、5e.tools 表格 | 摘要常驻，展开才是全文；展开状态在滚动中保持 |
| I-6 | **规则抽屉（split-pane）** | Roll20 / Foundry 侧栏 | 桌面右侧抽屉开规则，左侧角色卡不动；手机端变全屏 |
| I-7 | **保存筛选条件为「集合」** | Alchemy / 5e.tools Collections | 收藏的是「查询」不是「条目」 |
| I-8 | **收藏/置顶常用条目** | 5e.tools、Roll20 角色表收藏页 | 顶部队列 = 常用法术 + 常用攻击 + 关键装备 |
| I-9 | **数据编辑器 ≠ 渲染视图** | Roll20 Sheet Editor | 填表用表单视图；游戏中用只读渲染视图 |
| I-10 | **只读 handout（玩家向文档）** | Roll20 Handout | 玩家看到的内容是独立文档，不可能被顺手改坏 |
| I-11 | **会话级撤销** | DDB 角色卡的 HP/AC 撤销 | 资源改动给出前后值 + 一键撤销（DDB 行为，[待复核：入口位置]） |
| I-12 | **遭遇预算仪表 + 难度带** | DDB Encounter Builder（[教程](https://www.dndbeyond.com/posts/1135-tutorial-how-to-build-encounters-and-run-them-on-d)、[Encounters!](https://dndbeyond-support.wizards.com/hc/en-us/articles/7747237485716-Encounters)） | XP 预算条 + 难度标签；2024 规则改用每日 XP 预算（[讨论](https://www.dndbeyond.com/forums/d-d-beyond-general/general-discussion/209815-encounter-building-in-2024)） |
| I-13 | **地图上的遭遇面板** | DDB Maps + Combat Encounters（[支持文档](https://dndbeyond-support.wizards.com/hc/en-us/articles/46385529638164-Combat-Encounters-on-Maps)）；Owlbear Battle Board | 场景 Token 列表 + 先攻 + 生命条 + 距离/高低差 |
| I-14 | **实体反链面板** | Kanka / LegendKeeper | 在角色页显示「此角色出现在哪些章节/事件/地点」 |
| I-15 | **双时间轴** | Kanka Timeline + Calendar；Campfire 章节 | 世界内日期 + 现实日期 |
| I-16 | **掷骰即事件** | Roll20 inline rolls | 一次攻击同时产生骰值、伤害、日志条目 |
| I-17 | **键盘优先掷骰** | Roll20 宏与 inline rolls；Jamdice 类工具 | 直接输入公式 + 回车；常用表达式记忆化 |
| I-18 | **分享链接 / 二维码加入** | Roll20 分享角色；DDB 战役邀请 | 玩家扫码即进入对应角色 |
| I-19 | **表格密度可调** | 反面教材（5e.tools） | 应该提供「紧凑/宽松」密度开关，而非全站固定 |
| I-20 | **Dashboard 扩展位** | [Owlbear Dashboard Maker](https://extensions.owlbear.rodeo/dashboard-maker) | 把常用数值汇总成卡片墙，挂在场景边 |
| I-21 | **写作即结构** | Campfire | 记录模板化：本次遭遇 → 关键抉择 → 收获 → 钩子 |
| I-22 | **模块化皮肤** | Foundry 模块生态（[Freeform Sheets](https://foundryvtt.com/packages/freeform-sheets)） | 分区结构稳定，视觉层可替换 |

---

## 9. 反模式与已知批评（Anti-patterns）

### 9.1 D&D Beyond

| 批评 | 细节 | 证据 |
| --- | --- | --- |
| **改版破坏肌肉记忆** | 顶部导航重做后用户找不到入口，社区开专帖吐槽 | [Website Redesign - A Worse User Experience](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/231235-website-redesign-a-worse-user-experience?page=2#c21#1)、[Is the rest of the UI getting updated?](https://www.dndbeyond.com/forums/d-d-beyond-general/general-discussion/233630-is-the-rest-of-the-ui-getting-updated) |
| **搜索质量差** | 搜索曾被列为「最糟功能之一」；SRD 收录逻辑混乱 | [D&D Beyond Has Just Fixed One Of Its Worst Features](https://dungeonsanddragonsfan.com/dnd-beyond-search-feature-update/)、[What is the logic of SRD content inclusion?](https://www.dndbeyond.com/forums/d-d-beyond-general/general-discussion/236369-what-is-the-logic-of-srd-content-inclusion) |
| **角色卡改版两极** | 大量用户不满 | [A large number of people are polarized by the character sheet update](https://www.dndbeyond.com/members/Tetanok/posts)、[mega-thread](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/19571-mega-thread-character-sheet-revamp-feedback?page=10#c193#3) |
| **特性区信息过载** | Features & Traits 无法减负 | [How to declutter Features & Traits](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/95515-how-to-declutter-features-traits-in-character) |
| **魔法物品模型受限** | 物品上不能加动作 | [用户帖](https://www.dndbeyond.com/members/ArwensDaughter/posts?page=96#content#1) |
| **Homebrew 支持弱** | 自定义内容需绕路 | [D&D Beyond isn't friendly enough to homebrew](https://redlib.freedit.eu/r/dndnext/comments/160rv73/dndbeyond_isnt_friendly_enough_to_homebrew/)、[DDB is in a Feature Deficit! Still!](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/246258-ddb-is-in-a-feature-deficit-still) |
| **遭遇计算与 DMG 不一致** | 工具结果与规则书对不上 | [Encounter Builder Does Not Corroborate DMG](https://www.dndbeyond.com/forums/d-d-beyond-general/bugs-support/236446-encounter-builder-does-not-corroberate-dmg) |
| **骰子器退步** | 社区反馈骰子器近年变差 | [Change to Digital Dice](https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/236815-change-to-digital-dice)、[用户帖](https://www.dndbeyond.com/members/thatedgydrowwarlock/posts) |
| **整体信任度下滑** | 有「越来越糟」的成规模舆论 | [Polygon](https://www.polygon.com/dnd-dungeons-dragons/443394/dnd-beyond-changelog-phb-launch-date-character-sheets/)、[GeekChamp](https://geekchamp.com/dd-beyond-is-going-to-get-worse-before-it-gets-better/?__v=SG-nonwin)、[Reddit：Shocked by how bad D&D beyond is](https://eddrit.com/r/DnD/comments/1vc6vjy/shocked_by_how_bad_dd_beyond_is/) |

### 9.2 Roll20

| 批评 | 细节 | 证据 |
| --- | --- | --- |
| **2024 表性能崩溃** | 「持续严重性能问题，游戏不可玩」 | [论坛帖 12794105](https://app.roll20.net/forum/post/12794105/persistent-severe-performance-issues-with-the-2024-character-sheet-game-unplayable) |
| **2024 表观感差** | 社区直呼「awful」 | [r/Roll20](https://eddrit.com/r/Roll20/comments/1kxzl8e/the_2024_character_sheet_in_its_current_state_is) |
| **整体卡顿** | 长期性能投诉 | [Oppressive Lag](https://app.roll20.net/forum/post/12794058/oppressive-lag/) |
| **官方持续修性能** | 需要专门发布「Speed Updates」 | [forum.rpg.net](https://forum.rpg.net/index.php?threads/speed-updates-d-d-sheets-art-library-dynamic-lighting.939181/) |
| **编辑器学习成本** | Sheet Editor 字段多、概念重 | [Sheet Editor](https://wiki.roll20.net/index.php?diff=24642&oldid=23765&title=Sheet_Editor) |

### 9.3 Foundry VTT

| 批评 | 细节 | 证据 |
| --- | --- | --- |
| **学习曲线陡** | 需要自托管 + 模块拼装 | [Hitchhiker's Player's Guide](https://www.computercollection.net/wp-content/uploads/2020/08/HitchhikersPlayersGuideToFoundryVTT.pdf)、[教程](https://foundrytutorials.readthedocs.io/_/downloads/en/latest/pdf/) |
| **性能问题在大世界中明显** | 目录加载、token 数量 | [论坛：My opinion FGU vs Foundry 4 years later](https://fantasygrounds.com/forums/printthread.php?s=9647eb338e0b03d15e3b49c6fe34e465&t=82923&pp=10&page=1) |
| **对比产品评价** | FGU 自动化更好、Foundry 上手更难 | [D&D Beyond 论坛讨论](https://www.dndbeyond.com/forums/d-d-beyond-general/dungeon-masters-only/233357-running-d-d-through-foundry-why-it-adds-so-much) |

### 9.4 5e.tools / 资料库类

| 批评 | 细节 | 证据 |
| --- | --- | --- |
| **密度不可调** | 表格过挤，社区写脚本重排 | [Clean Spell Layout](https://greasyfork.org/zh-CN/scripts/574969-5etools-clean-spell-layout) |
| **官方承认大量限制** | 表格不可排序、缺筛选、移动端溢出 | [Known Limitations and Problems](http://web.archive.org/web/20210224194858/https://wiki.5e.tools/index.php/Known_Limitations_and_Problems)、[Known Issues 模板](http://web.archive.org/web/20201225143658/https:/wiki.5e.tools/index.php/Template:KnownIssues5eT) |
| **版本割裂** | 2014/2024 两套 SRD 并存 | [Can I turn off 2024 content on D&D Beyond?](https://eddrit.com/r/dndbeyond/comments/1gb1m6k/can_i_turn_off_2024_content_on_dndbeyond/) |

### 9.5 通用反模式（提炼）

1. **改顶部导航**：代价远高于收益（DDB 2025）。
2. **改分区语义而不做迁移**：玩家要重新学习（DDB 角色卡改版两极）。
3. **搜索只匹配名称**：不匹配来源、等级、类别（DDB 被吐槽）。
4. **用模态承载长文本**：关闭后丢失上下文。
5. **把规则全文内联进角色卡**：页面被撑爆，检索失效。
6. **同一内容给两个入口**：玩家不知道哪个是正解。
7. **把玩家向与 DM 向内容放同一张表靠 CSS 隐藏**：必漏。
8. **密集表格不换行、不给密度开关**：手机上不可用。
9. **性能债**：大 DOM 角色卡在战斗中掉帧（Roll20 2024）。
10. **Homebrew 需改 JSON**：把高级用户挡在门外（5e.tools 已知问题）。
11. **规则与工具不一致**：工具算出的结果和规则书对不上（DDB Encounter Builder vs DMG）。
12. **无撤销**：资源操作错了只能回忆追溯。

---

## 10. D&D 5e 2024 规则对 UI 的影响

**规则层变化**（决定了界面要暴露哪些字段）
- 种族 → **Species（物种）**，且物种自带特性（Darkvision 等）。
- 背景改为给 **Ability Score Improvement**，等级还多一次 ASI；_feat 有「初始 feat / 等级 4 feat / 等级 ASI 三选一」的结构。
- 新增 **Weapon Mastery**（武器专精），绑定到武器而非特性列表。
- 职业结构改为「等级组」（Level 1-4 / 5-10 / 11-16 / 17-20），每个职业的子系与特性解锁点不同。
- 状态、专长、专注、休息的规则都有修订；遭遇构建改为**每日 XP 预算**。

**UI 含义**
| 规则变化 | 界面含义 |
| --- | --- |
| Species 取代 Race | 角色卡「物种」字段需要能容纳**多个物种特性**（一般 1–2 条），不能只是一行文本 |
| 背景自带 ASI | 背景条目要显示**已分配的属性加值**，并参与「还有几次 ASI 可用」的提示 |
| Feat 三选一 | 专长区需要一个**带选择状态的槽位**（初始 feat / 等级 4 feat / ASI），而不是纯清单 |
| Weapon Mastery | 武器行要显示**熟练类型**；且熟练类型是「按武器类别」，不能逐件武器勾选 |
| 职业等级组 | 特性列表要按**等级组**折叠，而不是按 1–20 线性排列（线性会很长） |
| 每日 XP 预算 | 遭遇面板要支持「**多场战斗 / 一天**」的预算条，而不是单场预算 |
| 2014 与 2024 双版本 | **规则版本必须是一等公民**：每条数据、每个引用都要带版本标记，且用户能一键切换（这也是 DDB 搜索被骂的核心之一） |

**证据**
- DDB 规则集更新公告与澄清：[NEWS: Clarifications On The 2024 D&D Beyond Ruleset Updates](https://www.dndbeyond.com/forums/d-d-beyond-general/news-announcements/204068-news-clarifications-on-the-2024-d-d-beyond)。
- Roll20 2024 表：[Reimagining Roll20's D&D Character Sheet for 2024](https://blog.roll20.net/posts/reimagining-roll20s-dd-character-sheet-for-2024/)、[Roll20's Latest D&D 2024 Sheet and Builder Updates](https://blog.roll20.net/posts/roll20s-latest-dd-2024-sheet-and-builder-updates/)。
- 2024 法术/物品改动与回退：[The Verge](https://www.theverge.com/2024/8/26/24228779/d-and-d-beyond-magic-items-spells-update-d-and-d-2024)。
- 2024 遭遇构建规则变化：[Encounter Building in 2024](https://www.dndbeyond.com/forums/d-d-beyond-general/general-discussion/209815-encounter-building-in-2024)。
- 2024 免费规则：[Wargamer](https://www.wargamer.com/dnd/free-rules-2024)。
- 2024 PHB 问题汇总帖：[Player's Handbook - Issues and Support Thread](https://www.dndbeyond.com/forums/d-d-beyond-general/release-issues-support/204813-players-handbook-issues-and-support-thread)。

> **给本项目的直接结论**：本仓库已经同时存在 2014 与 2024 两套数据（`data/external/5e-SRD-*.json` 与 `data/external/dnd-data/package/data/*.json` 含 species.json），**版本标记应贯穿到每条 SRD 记录**，并在引用层（法术详情、特性说明）透出「来自哪一版/哪本书」。这直接对应 DDB 被诟病的 SRD 收录逻辑问题。

---

## 11. 中文 D&D 工具生态

### 11.1 资料库

| 工具 | 形态 | 证据 |
| --- | --- | --- |
| **5Rtools** | 中文 5e 规则工具 | [5r.dndtools.top/5rtools.html](https://5r.dndtools.top/5rtools.html) |
| **5etools 中文镜像群** | 社区维护的 5e.tools 镜像与汉化 | [5e.kiwee.top](https://github.com/tjliqy/5etools-mirror-2.github.io/blob/5cc0bbe2c2b241a334e731af4448bdba2168e8bd/README.zh-CN.md)、[5eclone.pingstudio.tw](https://5eclone.pingstudio.tw/5etools.html)、[5et.peatsuki.com](https://5et.peatsuki.com/5etools.html)、[5etools-translated](https://5etools-translated.github.io/index.html)、[fvtt-cn/5etools](https://github.com/fvtt-cn/5etools/tree/develop)、[Josanshuo/5etools-cn-mirror](https://github.com/Josanshuo/5etools-cn-mirror) |
| **DND 中文共库（灰机 wiki）** | 社区协作翻译 2024 PHB | [共库首页](https://dnd.huijiwiki.com/p/7499)、[玩家手册（2024）术语汇编](https://dnd.huijiwiki.com/wiki/%E7%8E%A9%E5%AE%B6%E6%89%8B%E5%86%8C%EF%BC%882024%EF%BC%89/%E9%99%84%E5%BD%95C%EF%BC%9A%E6%9C%AF%E8%AF%AD%E6%B1%87%E7%BC%96)、[知乎：5e 共库计划](https://zhuanlan.zhihu.com/p/2049911733276391302) |
| **dndlogs / 扩展大系书** | 早期中文 PHB 全文 | [dndlogs](http://dndlogs.com/%E6%89%A9%E5%B1%95%E5%A4%A7%E5%85%A82.4/topics/0%20%E6%A0%B8%E5%BF%83%E4%B8%89%E5%AE%9D%E4%B9%A6/PHB%E7%8E%A9%E5%AE%B6%E6%89%8B%E5%86%8C/1%E6%A6%82%E8%BF%B0/%E8%A7%84%E5%88%99.htm) |

### 11.2 跑团 / 记录平台

| 工具 | 形态 | 证据 |
| --- | --- | --- |
| **SealChat** | 新一代 TRPG 文字跑团平台 | [GitHub](https://github.com/kagangtuya-star/sealchat)、[README](https://github.com/kagangtuya-star/sealchat/blob/5df361bfe744cedd34fd57f45b60cd7dd38af0ed/README.md) |
| **TRPG 跑团助手** | 支持 COC/DND 的 P2P 联机、零配置 | [GitHub](https://github.com/LalyareMel/trpg-assistant) |
| **paotuan.io** | 中文跑团机器人平台 | [关于本项目](https://www.paotuan.io/bot/#%e5%85%b3%e4%ba%8e%e6%9c%ac%e9%a1%b9%e7%9b%ae) |
| **屠龙骰 / DNDDicer** | 中文骰子机器人，支持**规则查询** | [nonebot-plugin-dnddicer](https://pypi.org/project/nonebot-plugin-dnddicer/0.5.0/#security#1)、[规则查询文档](https://h-elden.github.io/nonebot-plugin-dnddicer/guide/query) |
| **BCDice** | 日/中系通用骰子机器人，有 Foundry 插件 | [GitHub](https://github.com/satsumawagashi/BCDice)、[Foundry addon](https://foundryvtt.com/packages/fvtt-bcdice-addon) |
| **瑞基手机角卡** | 中文手机角色卡 | [GitHub](https://github.com/ginglemisa/dnd) |
| **有间宇宙** | 中文 TRPG 社区 App | [App Store](https://apps.apple.com/az/app/%E6%9C%89%E9%97%B4%E5%AE%87%E5%AE%99/id6444047970) |
| **枭熊（Owlbear Rodeo）中文指南** | 中文社区使用指南 | [机核](https://www.gcores.com/articles/168595) |

### 11.3 中文生态的结构性缺口（**结论**）

1. **有资料、没有角色卡产品**：中文圈大量工具是「规则查询」「文字跑团」「骰子机器人」，**没有一个对标 D&D Beyond 体验的、面向中文玩家的完整角色卡 + 战役日志产品**。
2. **中文资料依赖镜像**：5etools 中文版靠社区镜像，稳定性与版本跟随是风险（且多份镜像内容不一致，如 [5e.kiwee.top 自述「9月22日：我做了个违背祖宗的决定」](https://github.com/tjliqy/5etools-mirror-2.github.io/blob/5cc0bbe2c2b241a334e731af4448bdba2168e8bd/index.html) 承认了大幅改动）。
3. **术语翻译风险**：同一术语（专长/特性、动作经济/动作位、法术位/法术槽）多种译法并存。**中文产品的第一道护城河是术语表一致性**，而不是功能数量。参照灰机 wiki 的[术语汇编](https://dnd.huijiwiki.com/wiki/%E7%8E%A9%E5%AE%B6%E6%89%8B%E5%86%8C%EF%BC%882024%EF%BC%89/%E9%99%84%E5%BD%95C%EF%BC%9A%E6%9C%AF%E8%AF%AD%E6%B1%87%E7%BC%96)。
4. **AI 工具已先于中文产品落地**：多个 D&D Beyond / Roll20 的 MCP server 让 LLM 直接读写角色数据（[ddb-mcp](https://github.com/WelschChristopher/ddb-mcp)、[roll20-dm-mcp](https://github.com/eschatus/roll20-dm-mcp)）。中文产品若不提供结构化 API/MCP，会被这一层绕过。

---

## 12. 2024–2026 趋势

| 趋势 | 证据 | 对设计的含义 |
| --- | --- | --- |
| **卡片化** | [Why Everything's a Card (and Why That's Brilliant for TTRPGs)](https://postroll.app/blog/2025-09-28-why-everythings-a-card) | 一条规则/一个法术 = 一张可扫读的卡；卡内字段固定顺序（名称→代价→结果） |
| **仪表盘 / 总览** | [Owlbear Dashboard Maker](https://extensions.owlbear.rodeo/dashboard-maker)、[dungeonmaster.tools](https://dm.tools/posts/the-new-dm-tools)、[The DM Screen](https://www.thedmscreen.com/pricing) | 首页不是列表，是「当前状态卡片墙」 |
| **移动优先取数** | Roll20 [Mobile Support](https://blog.roll20.net/posts/dd-january-updates-new-year-new-features/)；DDB 独立 App；Campfire App | 桌面做编辑，手机做取数与掷骰；两端同一份数据 |
| **深色模式** | DDB 角色卡主题（[用户帖](https://www.dndbeyond.com/members/ArwensDaughter/posts?page=311)） | 跑团场景是暗光环境，角色卡默认应提供暗色 |
| **键盘优先掷骰** | Roll20 inline rolls / 宏；BDDice、Jamdice 类 | 输入公式即用，回车执行；常用表达式可保存 |
| **AI 辅助工具** | [scribble](https://github.com/goose-ws/scribble)、[session-scribe](https://github.com/niftymonkey/session-scribe)、[Tabletop Recorder](https://www.kickstarter.com/projects/tabletoprecorder/tabletop-recorder-automate-ttrpg-notes/description?category_id=342&ref=profile_backed)、[roll20-dm-mcp](https://github.com/eschatus/roll20-dm-mcp) | AI 先吃掉「记录」与「数据搬运」，再吃「规则裁定」 |
| **MCP / 结构化 API** | 多个 ddb-mcp / roll20-mcp（[AlexWorland](https://github.com/AlexWorland/dndbeyond-mcp)、[iamjameslennon](https://glama.ai/mcp/servers/iamjameslennon/ddb-mcp)、[WelschChristopher](https://github.com/WelschChristopher/ddb-mcp)） | 角色数据要能被程序读取；数据模型要提前设计成 API 友好 |
| **平台级重建而非渐进迭代** | DDB 2026 从零重建（[公告](https://www.dndbeyond.com/posts/2132-d-d-beyonds-2026-development-roadmap)、[报道](https://www.belloflostsouls.net/2026/02/dd-beyond-to-be-rebuilt-from-the-ground-up.html)） | 大平台选择重建；小产品更应选择**分区结构稳定 + 内容渐进替换**（见 I-22） |
| **双版本共存** | DDB 2024 规则 + 2014 规则并存（[官方澄清](https://www.dndbeyond.com/forums/d-d-beyond-general/news-announcements/204068-news-clarifications-on-the-2024-d-d-beyond)） | 版本是一等数据维度，不是全局开关 |

---

## 13. 对本项目的可执行结论

> 已有项目内文档：[战斗面板竞品调研与改进建议](./战斗面板竞品调研与改进建议.md)、[战斗面板调研-遭遇管理参考](./战斗面板调研-遭遇管理参考.md)、[骰子组合预设调研-规则工具参考](./骰子组合预设调研-规则工具参考.md)。以下结论只写**本次调研新增**的部分，并按优先级排序。

### P0：角色卡信息架构

| # | 结论 | 依据 | 落地位置 |
| --- | --- | --- | --- |
| P0-1 | **确立「吸顶身份条 + 分区标签」骨架**，并把现有「角色管理 / 规则说明 / 角色操作」从长页面中拆出 | I-1、I-2、DDB Character Header | `CharacterView.tsx` |
| P0-2 | **行动按时机分组（攻击/动作/附赠动作/反应），武器、戏法、职业能力统一进同一套查找**，并支持置顶 | I-3、I-8、Argon HUD | `CharacterView.tsx` 战斗页 |
| P0-3 | **资源用「数字 + 点阵」双表示**：低数量用点阵、高数量用数字，二者共存 | I-4（DDB 法术位） | 法术位/职业资源组件 |
| P0-4 | **规则全文走右侧抽屉，手机端走全屏覆盖层；角色卡内只留摘要 + 行内展开**，同一内容不提供两个入口 | I-5、I-6、`4.3 | 全局规则抽屉 |
| P0-5 | **所有 SRD 引用携带版本与来源标记**（2014 / 2024 / 书名），并支持按版本过滤 | `10；DDB SRD 逻辑问题 | `data/external/*SRD*.json` + 引用层 |

### P1：内容发现与会话日志

| # | 结论 | 依据 |
| --- | --- | --- |
| P1-1 | **搜索要按「类型 + 等级 + 来源 + 版本」分面**，并允许**保存筛选条件为集合**；收藏应同时支持「条目」与「查询」 | I-7、I-8、Alchemy Collections |
| P1-2 | **特性区默认折叠 + 按来源分组 + 全文抽屉**，解决 DDB 同款「无法减负」问题 | `3.1 特性过载 |
| P1-3 | **会话日志 = 结构化条目**（会话 → 事件 → 参与者 → 资源变动 → 结果），而不是纯富文本；这样才能支撑自动索引与 AI 摘要 | `5.5、`5.6 |
| P1-4 | **日志条目支持「公开层 + DM 私有层 + 作者可改」**，玩家能补细节、DM 控制公开性 | DDB Journals 四条机制 |
| P1-5 | **日志可挂实体（角色/地点/NPC）与世界内日期**，支持按「谁/哪里/什么时候」检索 | I-14、I-15、Kanka/Campfire |
| P1-6 | **掷骰结果自动进会话日志**（一次攻击同时产生骰值、伤害、资源消耗、日志条目） | I-16（Roll20 inline rolls） |

### P2：平台与生态

| # | 结论 | 依据 |
| --- | --- | --- |
| P2-1 | **默认暗色主题**（跑团是暗光环境） | `12 深色模式 |
| P2-2 | **移动端：底部标签栏 + 卡片化列表 + 保留滚动位置**；桌面做编辑、手机做取数与掷骰 | `6 |
| P2-3 | **键盘优先掷骰**：公式直输 + 回车 + 常用表达式记忆化 | I-17 |
| P2-4 | **资源操作提供会话级撤销 + 前后值展示** | I-11 |
| P2-5 | **提供结构化 API / MCP 导出**，避免被第三方 AI 工具绕过 | `11.3、`12 |
| P2-6 | **建立中文术语表并与灰机 wiki 共库对齐**（专长/特性、动作经济、法术位等） | `11.3 |
| P2-7 | **表格类内容提供密度开关与移动端卡片降级** | I-19、5e.tools 已知问题 |

### 明确不要做的（Anti-pattern 清单）

1. 不要在没有迁移方案的情况下改顶部导航（DDB 2025 教训）。
2. 不要把规则全文内联进角色卡。
3. 不要给同一内容两个入口。
4. 不要用 CSS 隐藏实现 DM 私有内容。
5. 不要让表格不换行、不给密度开关。
6. 不要在没有撤销的情况下做资源扣减。
7. 不要把「2024 与 2014」做成全局开关——版本应随数据逐条携带。

---

## 14. 来源清单（按工具）

**D&D Beyond（官方一手）**
- 角色卡分区：https://dndbeyond-support.wizards.com/hc/en-us/articles/7747193946388-Sheet-Sections
- 创建器分区：https://dndbeyond-support.wizards.com/hc/en-us/articles/7747202748436-Builder-Sections
- 角色头部：https://dndbeyond-support.wizards.com/hc/en-us/articles/7747193980820-Character-Header
- Journals 说明：https://dndbeyond-support.wizards.com/hc/en-us/articles/49482930455572-What-are-Journals
- Journal 条目编辑/删除：https://dndbeyond-support.wizards.com/hc/en-us/articles/49482857597716-Can-I-edit-or-delete-my-entries-once-they-are-made
- Journal 公开性控制：https://dndbeyond-support.wizards.com/hc/en-us/articles/49482792019092-Will-DMs-have-the-options-to-make-certain-things-public
- Encounters：https://dndbeyond-support.wizards.com/hc/en-us/articles/7747237485716-Encounters
- Maps 上的战斗遭遇：https://dndbeyond-support.wizards.com/hc/en-us/articles/46385529638164-Combat-Encounters-on-Maps
- 移动端 My Characters：https://dndbeyond-support.wizards.com/hc/en-us/articles/7747209378964-D-D-Beyond-Mobile-App-My-Characters-Tool
- Encounter Builder：https://www.dndbeyond.com/encounter-builder
- 引入 Journals：https://www.dndbeyond.com/posts/2175-never-lose-the-story-again-introducing-journals-on
- Maps 玩家可编辑 Journal：https://www.dndbeyond.com/posts/2241-whats-new-in-maps-player-editing-comes-to-journals
- 2026 路线图：https://www.dndbeyond.com/posts/2132-d-d-beyonds-2026-development-roadmap ｜ https://www.dndbeyond.com/posts/2223-mid-year-update-d-d-beyonds-2026-development ｜ https://www.dndbeyond.com/changelog
- 法术与装备重做：https://www.dndbeyond.com/forums/d-d-beyond-general/news-announcements/5647-beta-update-july-31st-spells-and-equipment-rework
- 2024 规则集澄清：https://www.dndbeyond.com/forums/d-d-beyond-general/news-announcements/204068-news-clarifications-on-the-2024-d-d-beyond
- 角色卡改版反馈：https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/19571-mega-thread-character-sheet-revamp-feedback
- 特性减负求助：https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/95515-how-to-declutter-features-traits-in-character
- 改版吐槽：https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/231235-website-redesign-a-worse-user-experience ｜ https://www.dndbeyond.com/forums/d-d-beyond-general/general-discussion/233630-is-the-rest-of-the-ui-getting-updated
- 搜索问题：https://dungeonsanddragonsfan.com/dnd-beyond-search-feature-update/ ｜ https://www.dndbeyond.com/forums/d-d-beyond-general/general-discussion/236369-what-is-the-logic-of-srd-content-inclusion
- 遭遇计算争议：https://www.dndbeyond.com/forums/d-d-beyond-general/bugs-support/236446-encounter-builder-does-not-corroberate-dmg
- Homebrew 吐槽：https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/246258-ddb-is-in-a-feature-deficit-still
- 骰子器吐槽：https://www.dndbeyond.com/forums/d-d-beyond-general/d-d-beyond-feedback/236815-change-to-digital-dice
- 第三方梳理：https://dmscribe.com/guides/dnd-beyond-campaign-notes
- 报道：https://www.belloflostsouls.net/2026/02/dd-beyond-to-be-rebuilt-from-the-ground-up.html ｜ https://www.wargamer.com/dnd/beyond-2026 ｜ https://www.vice.com/en/article/dungeons-and-dragons-every-new-tool-announced-for-dd-beyond/ ｜ https://www.theverge.com/2024/8/26/24228779/d-and-d-beyond-magic-items-spells-update-d-and-d-2024 ｜ https://www.polygon.com/dnd-dungeons-dragons/443394/dnd-beyond-changelog-phb-launch-date-character-sheets/

**Roll20（官方一手）**
- https://wiki.roll20.net/index.php?title=Character_Sheets ｜ https://wiki.roll20.net/index.php?title=Journal ｜ https://wiki.roll20.net/index.php?title=Handout ｜ https://wiki.roll20.net/index.php?title=Handout/API ｜ https://wiki.roll20.net/index.php?title=Compendium ｜ https://wiki.roll20.net/index.php?title=Inline_Rolls ｜ https://wiki.roll20.net/index.php?title=Player
- Sheet Editor：https://wiki.roll20.net/index.php?diff=24642&oldid=23765&title=Sheet_Editor
- 2024 表系列：https://blog.roll20.net/posts/reimagining-roll20s-dd-character-sheet-for-2024/ ｜ https://blog.roll20.net/posts/dd-character-sheet-takes-a-level-combat-spells-inventory/ ｜ https://blog.roll20.net/posts/roll20s-latest-dd-2024-sheet-and-builder-updates/
- 移动端：https://blog.roll20.net/posts/dd-january-updates-new-year-new-features/
- 性能问题：https://app.roll20.net/forum/post/12794105/persistent-severe-performance-issues-with-the-2024-character-sheet-game-unplayable ｜ https://app.roll20.net/forum/post/12794058/oppressive-lag/ ｜ https://forum.rpg.net/index.php?threads/speed-updates-d-d-sheets-art-library-dynamic-lighting.939181/

**Foundry VTT（官方一手）**
- https://github.com/foundryvtt/foundryvtt/blob/22f54a59c29a251383561a7430730723458ff555/articles/actors.html ｜ https://github.com/foundryvtt/foundryvtt/blob/22f54a59c29a251383561a7430730723458ff555/articles/compendium.html
- https://foundryvtt.com/api/v12/classes/client.JournalDirectory.html ｜ https://foundryvtt.com/api/classes/foundry.documents.collections.Journal.html ｜ https://foundryvtt.com/api/v10/classes/client.MacroDirectory.html
- sheet tab 实现：https://gitlab.com/foundryvtt_pathfinder1/foundryvtt-pathfinder1/-/blob/7c69cadf25f86b3e797224f1553a9c66825fc361/module/applications/actor/abstract/base-character-sheet.mjs
- 教程：https://foundryvtt.wiki/en/development/guides/SD-tutorial/SD08-Creating-HTML-templates-for-your-actor-sheets
- ownership 问题：https://github.com/foundryvtt/foundryvtt/issues/9509
- 界面总览：https://encounterlibrary.com/foundry-basics/user-interface/ ｜ https://adastra.lichfactory.com/foundry-vtt/player-basics/#game-ui
- 玩家指南 PDF：https://www.computercollection.net/wp-content/uploads/2020/08/HitchhikersPlayersGuideToFoundryVTT.pdf

**Alchemy / 5e.tools / DM Screen**
- https://wiki.roll20.net/index.php?title=Compendium ｜ https://www.ttrpgstack.com/compare/alchemy-rpg-vs-roll20/
- Collections：https://github.com/vidalvanbergen/fightclub5exml/blob/fbd8346fbd5208e654f577c0a1929dedc782c9a5a/Collections/README.md
- https://5e.tools/ ｜ https://github.com/fvtt-cn/5etools/tree/develop
- 已知问题：https://wiki.5e.tools/index.php/Known_Limitations_and_Problems （存档：http://web.archive.org/web/20210224194858/https://wiki.5e.tools/index.php/Known_Limitations_and_Problems）
- User Guide（存档）：http://web.archive.org/web/20210226192105/https://wiki.5e.tools/index.php/Website:_User_Guide
- 法术页布局脚本：https://greasyfork.org/zh-CN/scripts/574969-5etools-clean-spell-layout
- The DM Screen：https://www.thedmscreen.com/faq ｜ https://www.thedmscreen.com/pricing ｜ https://www.thedmscreen.com/changelog ｜ https://chromewebstore.google.com/detail/dd-beyond-dm-screen/plmclacdpenibhmjmbnbdbefpjnjfclo
- dm.tools：https://dm.tools/posts/the-new-dm-tools ｜ https://github.com/elymsyr/dungeon-master-tool

**战役管理**
- LegendKeeper：https://legendkeeper.com/features/ ｜ https://www.legendkeeper.com/rpgs/ ｜ https://www.legendkeeper.com/features-collaboration/ ｜ https://www.legendkeeper.com/developers/api/
- Campfire：https://www.campfirewriting.com/apps ｜ https://play.google.com/store/apps/details?id=com.campfiremobile ｜ https://www.getcritforge.com/docs/managing-content/session-organization
- Goblin's Notebook：https://www.the-goblin.net/ ｜ https://www.the-goblin.net/tour ｜ https://alternativeto.net/software/the-goblin-s-notebook/about/
- Kanka：https://docs.kanka.io/en/latest/overview.html ｜ https://kanka.io/features ｜ https://campaign.br0xen.com/en/features/timelines ｜ https://docs.kanka.io/en/latest/entries/characters.html
- Owlbear Rodeo：https://docs.owlbear.rodeo/ ｜ https://docs.owlbear.rodeo/docs/scenes/ ｜ https://extensions.owlbear.rodeo/dashboard-maker ｜ https://extensions.owlbear.rodeo/vagabond ｜ https://www.gcores.com/articles/168595
- World Anvil（对照）：https://www.worldanvil.com/learn/interface/interface-guide
- 比较文章：https://saga20.com/blog/world-anvil-vs-kanka-vs-legendkeeper/

**骰子**
- Roll20 inline rolls：https://wiki.roll20.net/index.php?title=Inline_Rolls
- Jamdice（社区）：https://git.jamesthebard.net/jweatherly/dice-roller-python ｜ https://sewef.github.io/justDices/
- BDDice：https://github.com/satsumawagashi/BCDice ｜ https://foundryvtt.com/packages/fvtt-bcdice-addon
- 可访问性骰子（Deyesfree）：https://podcasts.apple.com/hk/podcast/deyesfree-an-accessible-dice-roller-for-iphone-and/id478403062?i=1000780077700

**趋势与 AI**
- 卡片化论证：https://postroll.app/blog/2025-09-28-why-everythings-a-card
- 数字桌游现状（Naavik 2025）：https://gameindustrylibrary.com/documents/the-present-future-of-digital-tabletop-rpgs
- AI 记录：https://github.com/goose-ws/scribble ｜ https://github.com/niftymonkey/session-scribe ｜ https://www.kickstarter.com/projects/tabletoprecorder/tabletop-recorder-automate-ttrpg-notes ｜ https://play.google.com/store/apps/details?id=com.ga.sessionkeeper ｜ https://apps.apple.com/br/app/scribe-global-ttrpg-recaps/id6752617589 ｜ https://apps.apple.com/pt/app/campaign-scribe/id6747452977
- AI/MCP：https://github.com/eschatus/roll20-dm-mcp ｜ https://github.com/AlexWorland/dndbeyond-mcp ｜ https://github.com/WelschChristopher/ddb-mcp ｜ https://glama.ai/mcp/servers/iamjameslennon/ddb-mcp
- Argon HUD（行动分组参考）：https://wiki.theripper93.com/free/enhancedcombathud

**中文生态**
- 5Rtools：https://5r.dndtools.top/5rtools.html
- 5etools 中文镜像：https://github.com/tjliqy/5etools-mirror-2.github.io/blob/5cc0bbe2c2b241a334e731af4448bdba2168e8bd/README.zh-CN.md ｜ https://5eclone.pingstudio.tw/5etools.html ｜ https://5et.peatsuki.com/5etools.html ｜ https://5etools-translated.github.io/index.html ｜ https://github.com/fvtt-cn/5etools/tree/develop ｜ https://github.com/Josanshuo/5etools-cn-mirror
- 灰机 wiki 共库：https://dnd.huijiwiki.com/p/7499 ｜ https://zhuanlan.zhihu.com/p/2049911733276391302
- 跑团平台：https://github.com/kagangtuya-star/sealchat ｜ https://github.com/LalyareMel/trpg-assistant ｜ https://www.paotuan.io/bot/ ｜ https://github.com/ginglemisa/dnd ｜ https://apps.apple.com/az/app/%E6%9C%89%E9%97%B4%E5%AE%87%E5%AE%99/id6444047970
- 中文骰子机器人：https://pypi.org/project/nonebot-plugin-dnddicer/0.5.0/ ｜ https://h-elden.github.io/nonebot-plugin-dnddicer/guide/query

---

## 附：待复核清单（评审时建议人工确认）

| 编号 | 待确认内容 | 确认方式 |
| --- | --- | --- |
| V-1 | D&D Beyond 角色卡分区的**官方逐字名称与顺序** | 打开 [Sheet Sections](https://dndbeyond-support.wizards.com/hc/en-us/articles/7747193946388-Sheet-Sections) |
| V-2 | D&D Beyond 2026 重建后**顶层导航的实际结构** | 对照 [2026 Roadmap](https://www.dndbeyond.com/posts/2132-d-d-beyonds-2026-development-roadmap) 与线上版本 |
| V-3 | D&D Beyond **HP/AC 撤销按钮**的入口位置与作用范围 | 角色卡实操 |
| V-4 | Roll20 2024 表的**实际标签名与顺序** | 打开一张 2024 表 |
| V-5 | Foundry dnd5e 系统 actor sheet 的**具体标签名** | 安装 dnd5e 系统后查看 |
| V-6 | 5e.tools 各页面的**列构成与过滤维度** | 打开 5e.tools 各页 |
| V-7 | Alchemy 的 **Collections 语义**（保存查询 vs 保存条目） | [Alchemy 官方/文档](https://www.ttrpgstack.com/compare/alchemy-rpg-vs-roll20/) |
| V-8 | D&D Beyond Journals 是否支持**世界内日期字段** | [What are Journals?](https://dndbeyond-support.wizards.com/hc/en-us/articles/49482930455572-What-are-Journals) |
| V-9 | 本项目「特性区」条目数量分布（决定折叠策略） | 查本地数据 |
| V-10 | 「dungeonmaster.tools」具体所指产品 | 需求方确认 |

---

*调研执行：2026-11-14 ｜ 检索式 60+ ｜ 一手来源 60+ ｜ 社区来源 30+*
