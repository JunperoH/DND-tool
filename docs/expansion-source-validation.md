# 七本扩展规则外部数据源与交叉验证报告

验证日期：2026-09-03

## 结论

可以用独立于 Aurora 的数据源做有效校验。最适合自动化比对的是固定提交的
[5etools 数据仓库](https://github.com/5etools-mirror-3/5etools-src)，冲突项再由
D&D Beyond 的官方书籍目录裁决。

本次已对本地 `dnd5e.db` 做集合级和关键元数据级实测，不只是查找候选数据源：

- 外部基线共识别 303 个目标玩家实体，本地现有 303 个，303 个全部匹配。
- 本轮发现并已补齐 6 个缺项：XGtE 3 个子职，以及 MToF 2 个亚种和 1 个专长。
- 已匹配条目的职业归属、子职解锁等级、法术环阶和学派没有发现不一致。
- 2 个名称差异也已规范化；当前没有遗留名称变体或元数据差异。
- 七本扩展在本次可一一映射的主实体范围内均已完整匹配。

自动化结果保存在 [`expansion_validation_report.json`](../data/generated/expansion_validation_report.json)，
验证器是 [`validate_expansions_against_5etools.py`](../scripts/validate_expansions_against_5etools.py)。

## 实测结果

这里的“书籍收录”包括重印内容，而不只按条目的首次出版来源统计。这个口径很重要：
XGtE 的官方目录确实列出 Mastermind、Swashbuckler 和 Storm Sorcery，虽然它们更早见于
SCAG。[D&D Beyond XGtE 目录](https://www.dndbeyond.com/sources/dnd/xgte)逐项列出了该书的角色选项；
[官方商品页](https://marketplace.dndbeyond.com/rulebooks/xanathars-guide-to-everything)也明确说明该书包含
此前在 SCAG 发布的子职。

| 书籍 | 外部基线 | 本地 | 结果 |
|---|---:|---:|---|
| 珊娜萨的万事指南 XGtE | 31 子职、15 专长、95 法术 | 31、15、95 | 全匹配 |
| 塔莎的万事坩埚 TCoE | 1 职业、30 子职、1 种族、15 专长、21 法术 | 全部同数 | 全匹配 |
| 魔邓肯的众敌卷册 MToF | 1 种族、16 亚种、1 专长 | 1、16、1 | 全匹配 |
| 瓦罗的怪物指南 VGM | 13 种族、3 亚种 | 13、3 | 全匹配 |
| 多元宇宙的怪物 MotM | 30 种族、4 亚种 | 30、4 | 全匹配 |
| 费资本的巨龙宝库 FToD | 2 子职、3 种族、3 专长、7 法术 | 全部同数 | 全匹配 |
| 毕格比巨献：巨人之荣耀 GotG | 1 子职、2 背景、8 专长 | 全部同数 | 全匹配 |

本轮发现并已补齐的 6 个缺项：

1. XGtE：`Mastermind`（游荡者）
2. XGtE：`Swashbuckler`（游荡者）
3. XGtE：`Storm Sorcery`（术士）
4. MToF：`Duergar`（矮人亚种）
5. MToF：`Deep Gnome`（侏儒亚种）
6. MToF：`Svirfneblin Magic`（专长）

其中前三项由 [XGtE 官方目录](https://www.dndbeyond.com/sources/dnd/xgte)直接确认；
MToF 官方目录明确包含 `Duergar Characters` 和 `Deep Gnome Characters`，所以这两个旧版亚种不能因为
MotM 中已有新版完整种族就从 MToF 数据集中省略。
[D&D Beyond MToF 目录](https://www.dndbeyond.com/sources/dnd/mtof)

`Svirfneblin Magic` 在固定 5etools 数据中标为 MToF 玩家专长；D&D Beyond 当前的独立专长页把其
Legacy 来源显示为 Elemental Evil Player's Companion，因此它存在“首次来源”和“书籍重印来源”的归类差异。
按本项目“整合指定书籍全部可玩内容”的目标，应作为 MToF 收录项导入，但 provenance 最好同时记录首次来源。

已修正的名称差异：

- 外部与官方：`Circle of Dreams`；本地：`Circle of the Dreams`。
- 外部：`Tiefling (Baalzebul)`；本地：`Tiefling (Baalzebub)`。后者应更正为 `Baalzebul`。

## 使用的数据源

### 自动化基线

- 仓库：[5etools-mirror-3/5etools-src](https://github.com/5etools-mirror-3/5etools-src)
- 固定提交：[`302acbe2a868b830f9f2d827048bc16ec40d437d`](https://github.com/5etools-mirror-3/5etools-src/commit/302acbe2a868b830f9f2d827048bc16ec40d437d)
- 版本：`v2.35.0`
- 本次只读取 `backgrounds`、`feats`、`races`、三个法术文件和 13 个职业文件中的短元数据字段。
- 2024 版兼容副本已过滤，只比较 2014 规则实体。

固定提交和每个输入文件的 SHA-256 已写入 JSON 报告，避免 `main` 更新后结果漂移。

另可用 2014 专用仓库的固定 release
[`v1.218.3`](https://github.com/5etools-mirror-3/5etools-2014-src/releases/tag/v1.218.3)
（commit [`de883c80f97068cefb5f8ca93634399c692829df`](https://github.com/5etools-mirror-3/5etools-2014-src/commit/de883c80f97068cefb5f8ca93634399c692829df)）
做第二次版本化复核。使用该旧模型时，必须同时读取 `otherSources`/重印关系；只按顶层 `source` 统计会把
Mastermind、Swashbuckler、Storm Sorcery 等书内重印项漏掉。

### 官方裁决源

七本书的官方 D&D Beyond 目录：

- [Xanathar's Guide to Everything](https://www.dndbeyond.com/sources/dnd/xgte)
- [Tasha's Cauldron of Everything](https://www.dndbeyond.com/sources/dnd/tcoe)
- [Mordenkainen's Tome of Foes](https://www.dndbeyond.com/sources/dnd/mtof)
- [Volo's Guide to Monsters](https://www.dndbeyond.com/sources/dnd/vgtm)
- [Mordenkainen Presents: Monsters of the Multiverse](https://www.dndbeyond.com/sources/dnd/motm)
- [Fizban's Treasury of Dragons](https://www.dndbeyond.com/sources/dnd/ftod)
- [Bigby Presents: Glory of the Giants](https://www.dndbeyond.com/sources/dnd/gotg)

D&D Beyond 没有公开、文档化、适合整库下载的官方内容 API，因此这里只用它确认目录、名称和书籍归属，
不抓取规则正文。

### 不适合作为七本书完整基线的来源

- [5e-bits/5e-database](https://github.com/5e-bits/5e-database)是 5e SRD API 数据库。
- [Open5e](https://open5e.com/)只收录 SRD 和开放许可来源，并明确说明非 SRD 内容可能因授权原因缺失。

这两类来源适合验证基础规则，却无法证明 Hexblade、Aberrant Mind、MotM 种族或 GotG 背景是否完整。
“API 中没有”只能说明超出该数据源授权范围，不能据此判定本地错误。

## 验证范围与下一步

本轮比较的是：名称、书籍归属、父职业、子职解锁等级、法术环阶和学派。没有自动比较描述正文，
也没有把不同数据模型下的 `classFeature`、种族 trait 数量机械判为相等。

下一轮建议按以下顺序继续：

1. 校验 XGtE Hexblade 与 TCoE Aberrant Mind 的扩展法术、特性等级和多职业保存结果。
2. 校验 TCoE optional class features 的等级、替换关系、选择数量和 prerequisites。
3. 展开比较七本书的 grants、choices 和可计算 effects；描述文本仍不作为自动相等条件。

## 许可边界

这是工程质量验证，不是版权或许可法律意见。5etools 仓库的软件许可证不能自动证明 Wizards 原书正文被
同样再许可。本项目应只保存用于验证的名称、来源、等级、父级、哈希和差异摘要，不应从第三方仓库复制长篇规则正文。
