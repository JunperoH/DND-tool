# D&D 5e 角色卡应用

本目录包含 PHB 2014 建卡与角色管理应用：

- React + TypeScript + Vite 前端
- Express + TypeScript 本地 API
- `dnd5e.db` 只读规则库
- `characters.db` 本地角色库
- Zustand 建卡状态与纯 TypeScript 规则引擎

## 本地运行

```bash
npm install
npm run dev
```

前端默认由 Vite 启动，`/api` 请求代理到本地 Express 服务。

## 验证

```bash
npm run typecheck:server
npm test
npm run build
```

需要 API 服务运行时，可另行执行：

```bash
npx tsx tests/e2e_wizard.test.ts
```

## 数据位置

- 正式规则数据库：`../data/generated/dnd5e.db`
- 本地角色数据库：`data/characters.db`（已被 Git 忽略）
- 角色数据库结构：`schema/characters_schema.sql`

项目当前进度和后续顺序见 `../docs/后续工作计划.md`。
