# 共享规则引擎

本目录维护 Flutter 版共用的角色规则、战斗结算和存档逻辑。Windows 与 Android 的构建脚本将 [桌面规则入口](server/desktop.ts) 与规则库打入安装包。安装和发布流程见 [Flutter 版文档](../flutter-prototype/README.md)。

## 开发与验证

使用 Node.js `>=22.13 <25` 和 pnpm `11.19.0`。在本目录安装依赖后，可执行服务端类型检查和规则测试。

```powershell
pnpm install --frozen-lockfile
pnpm run typecheck:server
pnpm test
pnpm run test:flutter
```

`pnpm run verify` 执行数据库校验、规则和接口测试，以及 Flutter 验收。Flutter 验收生成界面测试用的规则数据、启动安装包使用的规则进程，并检查角色写入和进程重启后的读回。`pnpm run verify:release` 额外从固定来源重建临时规则库。运行完整验收需要 Python 3.11 和已初始化的 Flutter SDK。设置 `DND_FLUTTER_SDK` 可指定 SDK 目录。

Flutter 战斗回归通过角色卡界面触发结算，在临时角色库核对资源消耗和战报，并重启规则进程验证结果可读回。示例见 [Flutter 战斗回归](../flutter-prototype/test/native_combat_journey_test.dart)。

建卡验收覆盖规则目录中的 58 个种族条目和 52 个亚种，以及《玩家手册 2014》的 40 个子职业。矩阵验证建卡请求、起始装备和重启后的存档读回，另有窄屏 Flutter 界面恢复草稿并保存的测试。[Flutter 建卡回归](../flutter-prototype/test/native_creation_matrix_test.dart)

## 数据文件

- [正式规则库](../data/generated/dnd5e.db)随 Flutter 安装包分发。
- 本地开发角色库 `data/characters.db` 由 Git 忽略。
- [角色数据库结构](schema/characters_schema.sql)用于初始化角色存档。
