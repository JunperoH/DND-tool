# D&D 5e 角色管理器

本项目面向使用 2014 年版 D&D 第五版规则的玩家，用于角色建卡、升级记录与桌面战斗结算。角色存档保留建卡及升级阶段的各项选择，并记录战斗过程中的生命值、法术位、专注状态与其他职业资源。

Windows x64 便携版与 Android 版基于 Flutter 构建，共享同一离线规则引擎与本地正六边形 Dice Box Three.js 骰盘。V4 网页版与 Flutter 两端共用同一套规则数据、`.dnd5e.json` 角色存档格式与结算逻辑。

## 下载与版本分发

当前版本为 `v0.4.07`。自本版本起，每次正式发布均在同一个 GitHub Release 中同时提供 Windows x64 便携 EXE 与 Android APK，两份安装包由同一源码提交构建。

[最新发布](https://github.com/JunperoH/DND-tool/releases/latest) · [v0.4.07 发布说明](https://github.com/JunperoH/DND-tool/releases/tag/v0.4.07)

| 平台 | 下载文件 | 适用说明 |
| --- | --- | --- |
| Windows x64 便携版 | [DND5e-v0.4.07-Flutter-win-x64.exe](https://github.com/JunperoH/DND-tool/releases/download/v0.4.07/DND5e-v0.4.07-Flutter-win-x64.exe) | 单文件便携程序，内置运行时与规则库，离线可用 |
| Android 手机与平板 | [DND5e-v0.4.07-Flutter-Android.apk](https://github.com/JunperoH/DND-tool/releases/download/v0.4.07/DND5e-v0.4.07-Flutter-Android.apk) | 支持 Android 7.0 及以上 arm64 设备与 x86_64 模拟器 |

## 安装、升级与角色数据迁移

### Windows x64 便携版

1. 将 `DND5e-v0.4.07-Flutter-win-x64.exe` 置于具有写入权限的目录，双击运行。程序内置运行时和规则库，打开后可在本机离线使用。
2. 首次运行会在 EXE 同级目录创建 `Data-Flutter`，用于保存角色数据库、建卡草稿与界面偏好。
3. 从旧版升级时，先完全退出正在运行的程序，再将新版 EXE 放入原目录替换旧文件，原有的 `Data-Flutter` 数据会自动保留。
4. 迁移至另一台 Windows 电脑时，可直接复制整个 `Data-Flutter` 目录，或在应用内将角色导出为 `.dnd5e.json` 后在新环境中导入。

| Windows 快捷键 | 操作 |
| --- | --- |
| `Ctrl+N` | 创建角色 |
| `Ctrl+O` | 导入角色存档 |
| `Ctrl+S` | 导出当前角色 |
| `/` 或 `Ctrl+K` | 打开规则速查 |

### Android 版

1. 从上述 GitHub Release 下载 `DND5e-v0.4.07-Flutter-Android.apk`，在设备上按系统安装提示完成安装。
2. 角色数据库、界面偏好与建卡草稿保存于 Android 应用私有目录。
3. 当前发布的 APK 使用本项目维护的本地 Android 调试签名。直接覆盖安装要求设备上已有版本使用相同签名。签名不同时，请先将角色导出为 `.dnd5e.json`，卸载旧版后再安装新版并重新导入。

### 跨平台存档交换

Windows 便携版、Android 版与 V4 网页版均支持以 `.dnd5e.json` 格式导入与导出单个角色，可用于在桌面端、移动端与网页版之间迁移角色数据。

## 功能范围与规则结算

- **建卡与升级**共用同一套向导。桌面端将特性、专长和法术的列表与详情并排显示，并支持按已选项筛选。技能步骤列出重复熟练的来源及可替换的选项。法术步骤按职业显示可选环级与名额。
- **战斗与施法**记录行动、生命值、专注状态和职业资源。施法流程按具体法术分配目标，提供「掷命中骰」或豁免检定，并在对应阶段提供伤害或治疗掷骰。法术簿分别列出普通、契约和临时法术位。
- **角色档案与规则速查**提供属性值构成和中英文规则条目。法术按环位组织，职业特性按职业与子职组织，装备按类型与子类组织。

属性豁免、法术目标豁免和专注豁免采用本应用的桌规。保留骰面的天然 20 自动成功，天然 1 自动失败。攻击使用角色适用的重击区间，死亡豁免按其独立规则结算。骰盘的 WebView 运行条件和回退机制见 [Flutter 独立版说明](flutter-prototype/README.md)。

## 2014 规则库与数据来源

内置规则库收录 2014 年版 D&D 5e 基础规则及已核对的扩展内容。桌上裁定仍由玩家与主持人处理。斯翠海文启蒙的免费施法与吉祥物的战斗动作需手动结算。

下列文档记录规则收录范围、译文补全及数据归属。

- [2014 规则库补充与验收](docs/2014规则库补充与验收.md)
- [5e Database 2014 数据归属说明](data/external/5e-database-2014/ATTRIBUTION.md)

## 从源码运行与构建

在 Windows 上从源码运行 V4 网页版，需要 Node.js 22.12 或更高的 22–24 版本，以及 pnpm `11.19.0`。在仓库根目录执行以下命令后，通过浏览器访问 `http://127.0.0.1:5174`。网页版角色库默认保存于 `app/data/characters.db`。

```powershell
pnpm --dir app install --frozen-lockfile
.\scripts\start-platform.ps1
```

- [网页版 V4 的开发与构建](v4-app/README.md)
- [Flutter 独立版的构建、同步发布与验收说明](flutter-prototype/README.md)
