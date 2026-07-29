## Phase 3 修订版工作计划（2026-06-10 拷问后）

> 状态说明（2026-07-29）：本文保留为最初实施设计。Step 1、Step 2 和九步建卡向导主体已经完成，文中 Phase 2.5 数据缺口也已由 PHB 2014 完整导入解决。当前实际进度和执行顺序以 `docs/后续工作计划.md` 为准。

### 一、架构决策总表

| 决策项 | 结论 | 影响 |
|:---|:---|:---|
| 部署模式 | PC 本地 Node.js 服务器 + Android Capacitor APK | 不用 Next.js App Router，纯 SPA + Express 更合适 |
| 数据存储 | 双库分离：dnd5e.db（规则只读） + characters.db（角色读写） | 需要新建 characters schema |
| MVP 范围 | 1~20 级全流程 | 引擎层必须从一开始支持等级驱动 |
| UI 语言 | 中文为主 + 中英切换按钮 + 规则术语"中文（English）"格式 | 需要 i18n 系统 |
| 属性生成 | 购点法 + 掷骰法 + 自由输入（标准数组作为购点法快捷预设） | 三种 UI 模式 |
| 多职业 | 支持 | 需要重构 schema，加 character_classes 表 |
| 施法系统 | 完整系统（区分已知/准备法术，多职业混合施法者等级） | 引擎最复杂的子系统 |
| 装备系统 | 完整管理（装备包 + 自由选购 + 负重 + 金币） | 需要补全起始装备数据到 DB |
| ASI/专长 | 完整支持 | **前置任务**：补全 feats 数据（1→~40 条） |
| 导出格式 | JSON（MVP）→ PDF → 图片分享（后续迭代） | JSON 最先做 |
| 起始装备 | 装备包选择 + 自由选购两种模式 | 需要解析 SRD 的 starting_equipment_options |

### 二、技术栈（修订）

| 层级 | 技术 | 变更说明 |
|:---|:---|:---|
| 后端 | **Express.js** + TypeScript | ~~Next.js~~ 改用纯 Express，因为不需要 SSR/API Routes |
| 前端 | React + Tailwind CSS + shadcn/ui | 不变 |
| 数据库 | better-sqlite3 | 不变，双库模式 |
| 移动端 | Capacitor | Web 应用打包为 Android APK |
| 状态管理 | Zustand | 不变 |
| 国际化 | react-i18next | 新增，支持中英切换 |
| 打包 | Vite | 新增，替代 Next.js 内置打包 |
| 表单 | react-hook-form + zod | 不变 |

### 三、Schema 变更需求

#### 3.1 dnd5e_schema.sql 补全

**classes 表新增：**
```sql
starting_equipment_json TEXT,      -- 职业起始装备包选项（从 SRD JSON 导入）
```

**characters 表新增（在 characters.db 中）：**
```sql
background_id TEXT,                -- 关联 backgrounds(id)
gold         INTEGER DEFAULT 0,   -- 金币
silver       INTEGER DEFAULT 0,   -- 银币
copper       INTEGER DEFAULT 0,   -- 铜币
```

#### 3.2 characters.db 新 Schema

```sql
-- 角色主表
CREATE TABLE characters ( ... );  -- 从 dnd5e_schema.sql 复制，增加 background_id + gold

-- 多职业关联表（替代 characters 上的单个 class_id）
CREATE TABLE character_classes (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    class_id        TEXT NOT NULL,           -- 关联 dnd5e.db 的 classes.id
    subclass_id     TEXT,                    -- 关联 dnd5e.db 的 subclasses.id
    level           INTEGER NOT NULL DEFAULT 1,
    hit_die_rolls   TEXT,                    -- JSON: [12, 7, 5, ...] 每级实际掷骰结果
    spellcasting_ability TEXT,               -- 该职业的施法属性
    spell_slots_json TEXT,                   -- 该职业独立的法术位（pact magic 等）
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 角色特性（已有，保留）
CREATE TABLE character_features ( ... );

-- 角色法术（已有，保留）
CREATE TABLE character_spells ( ... );

-- 角色装备（已有，保留）
CREATE TABLE character_inventory ( ... );

-- ASI/专长选择记录
CREATE TABLE character_level_choices (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id    INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    class_id        TEXT NOT NULL,
    level           INTEGER NOT NULL,
    choice_type     TEXT NOT NULL,           -- 'asi' | 'feat'
    -- ASI: ability_scores_json = {"str": +2} 或 {"str": +1, "dex": +1}
    -- Feat: feat_id = "grappler"
    ability_scores_json TEXT,
    feat_id         TEXT,
    notes           TEXT
);
```

### 四、前置数据补全任务（Phase 2.5）

在开始 Phase 3 编码之前，需要先补全以下数据：

| 序号 | 任务 | 说明 | 预估工作量 |
|:---:|:---|:---|:---|
| P1 | 补全 feats 数据 | 从 PHB 中文 HTML 提取约 40 个专长（当前仅 1 个），含名称、先决条件、描述 | 1 天 |
| P2 | 导入职业起始装备 | 解析 SRD 的 `starting_equipment_options`（当前代码是 pass 占位符），写入 classes 表 | 0.5 天 |
| P3 | 更新 schema | 添加 character_classes / character_level_choices 表，characters 表加 background_id + gold 字段 | 0.5 天 |

### 五、分阶段实施（修订版）

---

#### Step 1：项目初始化 + 数据库层（2 天）

| 序号 | 任务 |
|:---:|:---|
| 1.1 | 初始化 Vite + React + TypeScript 项目 |
| 1.2 | 搭建 Express 后端（TypeScript），配置双库连接 |
| 1.3 | 安装依赖：Tailwind, shadcn/ui, Zustand, react-hook-form, zod, react-i18next, better-sqlite3 |
| 1.4 | 实现 `db/` 层：规则库只读连接 + 角色库读写连接 |
| 1.5 | 创建 characters.db schema（含 character_classes 等新增表） |
| 1.6 | 实现基础 API Routes：/api/races, /api/classes, /api/spells, /api/equipment, /api/backgrounds, /api/feats |
| 1.7 | 实现角色 CRUD API：/api/characters (GET/POST/PUT/DELETE) |
| 1.8 | 搭建前端骨架：首页 + 路由 + i18n 框架 + Tailwind 主题 |

---

#### Step 2：建卡引擎核心（3~4 天）

**纯 TypeScript 函数模块，无 UI 依赖，可独立测试。**

| 序号 | 任务 | 说明 |
|:---:|:---|:---|
| 2.1 | `types.ts` | Character, Race, Class, Spell, Equipment, Feat, CharacterClass 等接口 |
| 2.2 | `ability-scores.ts` | 购点法（27点，8~15 范围）+ 掷骰法（4d6去最低×6）+ 自由输入 + 种族加值叠加 |
| 2.3 | `hit-points.ts` | 1 级 HP + 升级 HP（取平均值或掷骰）+ con 调整值，支持多职业混合 hit_die |
| 2.4 | `proficiency.ts` | 熟练加值 = FLOOR((totalLevel+7)/4)+1 |
| 2.5 | `spell-slots.ts` | **核心难点**：多职业有效施法者等级计算 + pact magic 特殊处理 + 已知/准备法术数量 |
| 2.6 | `features.ts` | 特性展开：按 character_classes 遍历每个职业的 class_features（level <= 该职业等级）+ 种族特性 + 背景特性 |
| 2.7 | `skills.ts` | 技能熟练项合并（种族 + 所有职业 + 背景）+ 去重 + expertise 加倍 |
| 2.8 | `multiclass.ts` | 多职业先决条件检查 + 熟练项部分获取规则 |
| 2.9 | `equipment.ts` | 负重计算（str×15）+ 装备状态（着装/携带）+ 金币换算 |
| 2.10 | `character-builder.ts` | 组装完整 Character 对象的总入口 |
| 2.11 | 引擎单元测试 | 覆盖：单职业 Lv1/Lv20、多职业混合施法者、购点/掷骰/自由属性 |

---

#### Step 3：建卡向导 UI（4~5 天）

**多步表单，使用 react-hook-form + Zustand 管理向导状态。**

| 序号 | 页面 | 关键交互 |
|:---:|:---|:---|
| 3.1 | 向导框架 | 步骤导航条（种族→职业→背景→属性→技能→法术→装备→确认）+ 进度保存 |
| 3.2 | 种族选择 | 卡片列表 + 属性加值预览 + 特性展开 + 亚种选择（矮人/精灵/侏儒/半身人）|
| 3.3 | 职业选择 | 卡片列表 + 命中骰/施法类型 + 多职业：可添加多个职业并分配等级 |
| 3.4 | 背景选择 | 13 个背景卡片 + 技能/工具熟练项预览 + 特性说明 |
| 3.5 | 属性分配 | 三种模式 Tab 切换 + 拖拽分配 + 实时显示调整值 + 种族加值叠加 |
| 3.6 | 技能选择 | 根据职业可选列表 + 数量限制 + 已选标记 + 多职业技能合并 |
| 3.7 | 法术选择 | **仅施法职业显示** + 已知/准备法术分区 + 法术卡展开 + 环位过滤 + 多职业法术位统一显示 |
| 3.8 | 装备选择 | 装备包选择（单选）或自由选购（金币余额 + 装备列表勾选）+ 负重条 |
| 3.9 | ASI/专长 | 4/8/12/16/19 级时弹出选择：+2 属性 / 两个+1 / 选专长 |
| 3.10 | 确认 & 保存 | 完整角色卡预览 + 名称输入 + 保存到 characters.db |

---

#### Step 4：角色卡展示 + 管理（2 天）

| 序号 | 任务 |
|:---:|:---|
| 4.1 | 角色卡详情页：分区展示（基础信息、属性、HP、特性、法术、装备、熟练项）|
| 4.2 | 角色列表页：已保存角色管理（查看/编辑/复制/删除）|
| 4.3 | JSON 导出/导入 |
| 4.4 | 升级界面：修改等级 → 自动重算所有数值 → 显示新增/移除的特性和法术位 |

---

#### Step 5：自定义覆盖 + 高级功能（2 天）

| 序号 | 任务 |
|:---:|:---|
| 5.1 | 自定义覆盖：每个自动计算值旁有编辑按钮，修改后标记"自定义"样式 |
| 5.2 | 法术位使用跟踪：休息恢复 + 已用/总数显示 |
| 5.3 | HP 跟踪：当前HP/临时HP/最大HP + 伤害/治疗快捷按钮 |
| 5.4 | 中英切换：一键切换 UI 语言 + 规则术语双语格式 |

---

#### Step 6：集成验证 + Capacitor 打包（1~2 天）

| 序号 | 任务 |
|:---:|:---|
| 6.1 | 验证用例 1：人类战士 Lv1 → Lv20 升级全流程 |
| 6.2 | 验证用例 2：精灵游侠 Lv5 + 施法 + 多职业（游侠5/战士3）|
| 6.3 | 验证用例 3：提夫林邪术师 + 吟游诗人 多职业施法者法术位混合计算 |
| 6.4 | 验证用例 4：半身人游荡者 Lv1 + 购点法 + 起始装备包 |
| 6.5 | Capacitor 初始化 + Android 打包测试 |
| 6.6 | 边界测试：20 级满级角色、6 职业满 multiclass、全法术准备 |

---

### 六、总计预估：14~19 天

（比初版增加了 5~6 天，主要来自多职业支持和完整施法系统的额外复杂度）

### 七、执行顺序

```
Phase 2.5（前置数据补全）     ← 2 天
  ↓
Step 1（项目初始化）           ← 2 天
  ↓
Step 2（引擎核心）             ← 3~4 天
  ↓
Step 3（建卡向导 UI）          ← 4~5 天  ← 最大工作量
  ↓
Step 4（角色卡展示）           ← 2 天
  ↓
Step 5（高级功能）             ← 2 天
  ↓
Step 6（验证 + 打包）          ← 1~2 天
```

### 八、风险与缓解

| 风险 | 概率 | 影响 | 缓解 |
|:---|:---:|:---:|:---|
| 多职业施法位计算错误 | 高 | 高 | 用 SRD 官方示例角色验证（PHB p.164 多职业施法规则）|
| 起始装备包解析不完整 | 中 | 中 | 先做自由选购模式兜底，装备包可后续补全 |
| 专长数据不全 | 高 | 中 | Phase 2.5 优先补全，ASI 可先做属性提升不做专长 |
| Capacitor 兼容性问题 | 中 | 低 | 最后一步做，Web 版先跑通 |
| 数据库 schema 变更影响现有数据 | 低 | 高 | characters.db 是独立新库，不影响 dnd5e.db |
