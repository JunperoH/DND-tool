# D&D 5e V4 · Flutter 独立版

Flutter 独立版适用于 Windows x64 和 Android。两端在同一个 GitHub Release 发布，由同一源码提交构建，并共享规则引擎与角色存档格式。

[最新发布](https://github.com/JunperoH/DND-tool/releases/latest) · [v0.4.07 发布说明](https://github.com/JunperoH/DND-tool/releases/tag/v0.4.07)

| 平台 | v0.4.07 安装包 |
| --- | --- |
| Windows x64 | DND5e-v0.4.07-Flutter-win-x64.exe |
| Android | DND5e-v0.4.07-Flutter-Android.apk |

## 客户端功能与跨端使用

从首页打开角色列表，可以创建角色、导入 V4 的角色存档或载入内置演示。

- **建卡与升级**使用同一套 11 步向导。特性、专长和法术可按已选项筛选。技能步骤列出重复熟练的来源，并在规则允许时提供替换选项。
- **规则速查**按环位检索法术，按职业和子职检索特性，按类型和子类检索装备。
- **施法与战斗**可在法术簿发起施法，再到战斗页结算。战斗页提供「掷命中骰」、魔法飞弹目标分配和分阶段法术的结算入口。施法选项覆盖孪生目标、元素转化、标记、临时生命和仪式进度。法术簿分别管理普通、契约和临时法术位，可从单个法术进入所属职业的准备清单。
- **背包与装备**支持负重、货币收支、自定义物品、同调、充能及装备 AC 预览。

Windows 端支持快捷键 `Ctrl+N` 创建角色、`Ctrl+O` 导入存档、`Ctrl+S` 导出角色，以及 `/` 或 `Ctrl+K` 打开规则速查。角色数据库、界面偏好和建卡草稿保存在 EXE 同目录的 `Data-Flutter` 中。升级时退出程序，在原目录替换 EXE。

Android APK 支持 Android 7.0 及以上的 `arm64-v8a` 设备和 `x86_64` 模拟器。手机采用底部导航，平板采用侧栏。角色页按档案、战斗、法术、背包和特性排序。点击生命摘要可调整 HP，资源与专注可在行动区上方展开或折叠。检定与战报在宽屏通过右侧栏查看，在窄屏通过战斗页顶栏打开。角色数据库、界面偏好和建卡草稿保存在应用私有目录。存档导入、导出与头像选择使用系统文件选择器。

Windows、Android 和 V4 网页版可通过 `.dnd5e.json` 交换角色存档。

## 运行架构与本地骰盘

Flutter 负责窗口、控件与响应式布局。随包分发的规则进程通过标准输入输出与 Flutter 交换请求，复用 V4 网页版的存档格式、规则数据和战斗结算逻辑。运行时无需启动本地服务器。

正六边形骰盘使用 Dice Box Three.js。Windows 通过系统的 WebView2 运行时离线渲染，Android 使用系统 WebView。骰子之间和六条盘边均参与物理碰撞。规则引擎先完成结算，动画再显示实际骰面。关闭投骰动画或 WebView 无法渲染时，界面直接显示掷骰结果。

D20 的天然 20 和天然 1 会触发高亮。属性豁免、法术目标豁免和专注豁免采用本应用的桌规，以保留骰面的天然 20 判定大成功，天然 1 判定大失败。攻击和死亡豁免按各自的规则结算。

## 同步发布 Windows 与 Android

每次正式发布使用同一源码提交构建 Windows x64 便携 EXE 和 Android APK，并将两份安装包附到同一个 GitHub Release。发布标签指向构建这两份安装包时使用的提交。

### 版本递增与同步构建

更新 `flutter-prototype/pubspec.yaml` 中的补丁号与构建号，提交源码变更，再从该提交的检出目录执行以下命令。

```powershell
& .\flutter-prototype\tools\build-release.ps1
```

脚本完成 Android 和 Windows 的构建后，将同一版本的 APK 和 EXE 一并移入 `release/synced/vX.Y.ZZ/`。用 `-OutputDirectory` 指定其他输出根目录。Flutter 依赖及构建归档已经缓存时，可以使用 `-Offline`。

### 核验并发布 GitHub Release

1. 为目标版本创建 GitHub Release 草稿，选定实际用于构建的源码提交。
2. 从同一版本输出目录上传 APK 和 EXE。
3. 确认两个附件均已上传，文件名版本与发布标签一致，并将 GitHub 附件的 SHA-256 与本地产物逐一比对。核对 EXE 文件属性中的数字版本，以及 APK 的版本名称、构建号和签名。例如，`v0.4.07` 的数字版本是 `0.4.7`，APK 构建号为 `8`。
4. 通过核验后，公开该 Release，使两个安装包同时可下载。

### 维护 Android 签名

Android 构建使用 `flutter-prototype/.android-signing` 中的本地调试密钥。维护者应妥善保存发布使用的密钥，在后续构建中沿用同一应用标识和签名证书。私钥材料应留在受控的构建环境中。

覆盖安装要求设备上的旧版 APK 和新版使用相同的签名。无法覆盖安装时，用户应先从旧版导出角色存档，再卸载旧版、安装新版并导入角色。

## 单独构建（仅用于调试）

单平台构建脚本用于本机开发调试、问题复现或候选包验证。正式发布使用 `tools/build-release.ps1`。

### 单独构建 Windows

构建需要 Flutter 3.41.9、Zig 0.15.2、Go 1.23 或更新版本、Python 3，以及本机已安装的 x64 Visual C++ 可再发行库。

在仓库根目录执行以下命令。

```powershell
& .\flutter-prototype\tools\build-windows.ps1
```

- `-FlutterSdk`、`-Zig`、`-VcRedistDirectory` 用于指定本机对应工具与运行库路径。
- 依赖已缓存时可用 `-Offline`。
- `-OutputFile`、`-BuildDirectory` 分别指定候选包路径和中间产物目录。
- `-WebView2Package` 指定已下载的 WebView2 SDK 归档。脚本会校验归档的 SHA-256。

构建管线由 Flutter 编译 Dart 与资源、Zig 编译 Win32 窗口入口、Go 将 Flutter 运行时、V4 规则模块与规则数据库打包为单文件便携 EXE。运行时优先解包至系统临时目录。该目录不可写时，程序改为解包至 EXE 同级 `Data-Flutter` 下的独立临时目录，程序关闭后自动清理。

在 `pubspec.yaml` 中递增补丁号与构建号后，Windows 文件属性记录点分数字版本（例如 `0.4.7`），窗口标题、应用内版本显示与默认安装包文件名将补丁号补零为两位（例如 `v0.4.07`）。便携启动器与窗口进程均使用 `windows/app.ico` 的多尺寸图标。

### 单独构建 Android

在 Windows 上构建需准备 Flutter 3.41.9、JDK 17、Android SDK 36、NDK 29.0.14206865、Node.js 与 Python 3，且 `app` 目录已安装对应的 pnpm 依赖。

在仓库根目录执行以下命令。

```powershell
& .\flutter-prototype\tools\build-android.ps1
```

脚本会校验运行时与许可文件的 SHA-256，并使用 `.android-signing` 中的本地调试密钥签署 release 构建，产物输出至 `release` 目录。如本机已有 Node.js Mobile `24.22.1-0` 的 Android lite 归档，可通过 `-NodeArchive` 指定其文件路径。

## 验收方法

- 运行 [施法与伤害覆盖测试](../app/tests/spell-damage-coverage.test.ts)，核对已安装规则库中的基础施放、目标分配、命中、豁免、伤害与治疗。若需验证 Flutter 界面的逐法术流程，先将 `DND_FLUTTER_SPELL_FIXTURE` 设为可写的绝对文件路径再运行覆盖测试。保持同一环境变量，在 Flutter 项目目录执行 `flutter test test/native_spell_catalog_test.dart`。
- 分别在系统临时目录可写和拒绝写入的条件下，验证 Windows EXE 的启动、角色导出和退出后的临时文件清理。
- 用同一版本的两个安装包检查旧档导入、施法结算、掷命中骰、骰盘动画和 WebView 回退、显示设置及手机、平板和 Windows 的角色页导航。
