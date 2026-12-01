# 共享规则引擎

本目录维护 Flutter 版共用的角色规则、战斗结算和存档逻辑。Windows 与 Android 的构建脚本将 [桌面规则入口](server/desktop.ts) 与规则库打入安装包。安装和发布流程见 [Flutter 版文档](../flutter-prototype/README.md)。

## 开发与验证

使用 Node.js 22.12 及以上的 22–24 版本和 pnpm `11.19.0`。在本目录安装依赖后，可执行服务端类型检查和规则测试。

```powershell
pnpm install --frozen-lockfile
pnpm run typecheck:server
pnpm test
```

`pnpm run verify` 执行数据库校验以及规则、接口和内部界面回归。`pnpm run verify:release` 还会使用固定来源重建临时规则库，并检查额外的角色构筑。两者均需 Python 3.11 及项目测试依赖。

## 数据文件

- [正式规则库](../data/generated/dnd5e.db)随 Flutter 安装包分发。
- 本地开发角色库 `data/characters.db` 由 Git 忽略。
- [角色数据库结构](schema/characters_schema.sql)用于初始化角色存档。
