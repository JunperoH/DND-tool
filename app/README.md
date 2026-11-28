# D&D 5e 角色卡应用

本目录包含 PHB 2014 建卡与角色管理应用：

- React + TypeScript + Vite 前端
- Express + TypeScript 本地 API
- `dnd5e.db` 只读规则库
- `characters.db` 本地角色库
- Zustand 建卡状态与纯 TypeScript 规则引擎

## 本地运行

运行时基线：Node.js 22.12.0（见 `.nvmrc`）、pnpm 11.19.0 和 Python 3.11+。

```bash
pnpm install --frozen-lockfile
python -m venv .venv
# Windows
.venv\Scripts\python -m pip install -r requirements-dev.txt
npm run dev
```

开发时前端由 Vite 启动，`/api` 请求代理到本地 Express 服务。

桌面「DND角色卡」快捷方式和 `../scripts/start-platform.ps1` 默认启动 [V4 正式版](../v4-app/README.md)，
网页地址为 `http://127.0.0.1:5174`。V4 复用本目录的 API、规则库和角色库。
需要打开 V3 时，可先构建本目录的界面，再运行 `..\scripts\start-platform.ps1 -Legacy`，访问 `http://127.0.0.1:5173`。

## 角色控制台 v3

从角色列表打开任一角色，即进入 v3。战斗、法术、背包、特性支持可分享的页签链接，例如
`/characters/253#tab=spells`。切页会保留已打开的表单和搜索条件。属性数值和角色管理位于页首。

- **战斗** · 点击豁免加值或按 `1`–`6` 掷骰，`R` 重掷上一次快速豁免。省略号在按钮旁展开加值明细和可选 DC。情境与职业选项位于顶栏「豁免」。
- **速查** · 点「速查」、按 `/` 或 `Ctrl+K` 搜角色行动、法术、特性和物品。名称可原地展开。规则来自应用的本地规则库。
- **施法** · 可快速施放的卡片显示可用法术池。攻击法术施放后掷命中骰，目标 AC 用于给出裁定建议，由玩家确认。豁免型法术从本次施法记录继续结算。多施法源、需选择目标或法器的情况请用「施法」工作区。
- **法术与背包** · 法术支持搜索、环级和准备状态筛选。法师与奇械师可从卡片修改准备草稿，并在职业表单确认。添加物品时可先填名称和数量。移除有五秒撤销窗口，也可立即确认。

## 验证

```bash
npm run verify
```

该命令依次执行数据库/来源报告/外键校验、lint、服务端类型检查、函数测试、
真实 HTTP/临时 SQLite API 回归、生产构建、13 条真实浏览器建卡矩阵，以及
运行状态、旧角色编辑、规则选择、问题回归、扩展组合及中英文同构筑/混合法术池的浏览器验证。
API、Vite 和临时角色库由测试 runner 自动管理，不依赖已有开发服务。
战斗接口及浏览器验收各默认分成 3 组，每组使用独立端口和临时角色库；可分别设置
`COMBAT_API_WORKERS=1`、`COMBAT_UI_WORKERS=1` 串行执行。接口组全部退出后才启动浏览器组。
任一场景或服务启动失败都会使验证失败，完整清单位于 `tests/combat-api-suites.mjs`
和 `tests/combat-ui-suites.mjs`（153 个接口入口、178 个浏览器入口）。

发布前的穷举门禁为：

```bash
npm run verify:release
```

它会额外从固定提交重建临时规则库，并运行 40 个子职业和 10 个亚种/变体矩阵。
重建源默认读取已忽略的 `../data/cache/verification-sources/aurora-fixed` 和
`fightclub-fixed`；也可通过 `AURORA_PATH`、`FIGHTCLUB_PATH` 指向同版本检出。

- AuroraLegacy/elements：`4fc7b24e762599f45d2836f3fc7814658d407315`
- ogre-project/FightClub5eXML：`4b52afa535370f14759e420687c8cb46dc7fc6a0`

## 数据位置

- 正式规则数据库：`../data/generated/dnd5e.db`
- 本地角色数据库：`data/characters.db`（已被 Git 忽略）
- 角色数据库结构：`schema/characters_schema.sql`

项目当前进度和后续顺序见 `../docs/后续工作计划.md`。

M5 详细功能规划与逐项验收见 [实施方案](../docs/M5功能规划与实施方案.md)；
M4 评审与修复依据见 [评审报告](../docs/M4评审报告.md)。M5 已实现生命状态、分职业生命骰、自动资源与休息预览、物品/重量/货币管理、实时装备规则、五项覆盖和完整中英文流程。编辑使用修订保护，过期保存会提示重新载入；复制/导出/导入保留跑团状态。发布验收结果见 [M5 验收报告](../docs/M5验收报告.md)。
