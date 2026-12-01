# D&D 5e V4 · Flutter 独立版

从 [v0.4 Release](https://github.com/JunperoH/DND-tool/releases/tag/v0.4) 下载 `DND5e-v0.4-Flutter-win-x64.exe`。双击打开角色列表，可创建角色、导入 V4 的 `.dnd5e.json` 或从列表载入内置演示。

- 在角色页使用「编辑角色」或「升级」。向导包含 V4 的 11 个步骤，特性、专长、法术可按已选筛查。
- 在「规则速查」按环位查找法术，按职业和子职查找特性，按类型和子类查找装备。
- 角色向导在技能步骤列出重复熟练的来源。按规则可替换时，可以从尚未获得的技能或工具中选择。
- 可在法术簿施法，在战斗页继续结算。魔法飞弹有目标分配面板，分阶段法术按触发事件结算。原生施法选项包括孪生目标、元素转化、标记、临时生命和仪式进度。
- 法术簿分别管理普通、契约与临时法术位，并可从单个法术进入所属职业的准备清单。背包包含负重、货币收支、自定义物品、同调、充能和装备 AC 预览。
- 可用 `Ctrl+N` 创建角色、`Ctrl+O` 导入和 `Ctrl+S` 导出。角色数据库及向导草稿保存在 EXE 旁的 `Data-Flutter`。

Flutter 负责窗口和控件。随包附带的规则进程通过标准输入输出与 Flutter 交换请求，调用网页版共用的存档、规则数据和战斗命令。运行时没有浏览器窗口或本地监听端口。

正六边形骰盘使用随包提供的 Dice Box Three.js，由 Windows WebView2 或 Android 系统 WebView 离线渲染。骰子之间和六条盘边均参与物理碰撞。应用先完成结算，再让骰子滚到实际骰面。关闭动画或渲染不可用时，直接显示结果。属性豁免、法术目标豁免和专注豁免采用同一桌规，保留骰面为天然 20 时自动成功，天然 1 时自动失败。攻击重击和死亡豁免按各自的规则结算。

## 施法验收

`app/tests/spell-damage-coverage.test.ts` 逐条验证已安装规则库的施法和伤害结算。运行时设置 `DND_FLUTTER_SPELL_FIXTURE` 为可写的绝对文件路径，即可生成原生控件用例。用同一个环境变量运行 `flutter test test/native_spell_catalog_test.dart`，按单个法术显示每条用例的结果。

本次使用正式 2014 年版规则库逐条验证 504 个法术，其中 124 个分阶段法术覆盖 355 次阶段掷骰。验证范围包括基础施放、目标分配、命中、豁免、伤害及治疗。职业特性联动和持续效果由桌面接口和 Flutter 测试覆盖。

767 项 Flutter 测试全部通过。Windows 便携包在正常临时目录和临时目录拒绝写入两种条件下通过后台启动、角色存档导出和运行文件清理测试。文件版本和产品版本均为 `0.4.0`，窗口标题为「D&D 5e 角色管理器 v0.4」。

## 同步发布 Windows 和 Android

在 `pubspec.yaml` 递增补丁号和构建号。从同一份检出运行下方命令。

```powershell
& .\flutter-prototype\tools\build-release.ps1
```

脚本构建两端后，将 APK 和 EXE 一起放到 `release/synced/vX.Y.ZZ/`。`-OutputDirectory` 可指定另一个输出根目录。依赖已缓存时，`-Offline` 让脚本使用本地 Flutter 依赖和 Node.js Mobile 文件。单平台命令可用于调试。每次发布时一起验证旧档、施法结算、投骰动画及显示设置，并检查手机底栏、平板侧栏和 Windows 窗口上的角色页导航。把同一版本目录下的两个包一同交付。

## 单独构建 Windows

使用 Flutter 3.41.9、Zig 0.15.2、Go 1.23 或更新版本，以及 Python 3。在仓库根目录运行以下命令。脚本可用 `-FlutterSdk`、`-Zig`、`-VcRedistDirectory` 指定本机工具位置。在依赖已缓存的环境中可使用 `-Offline`。用 `-OutputFile` 和 `-BuildDirectory` 可把候选包及中间文件放入验收目录。

Windows 骰盘使用系统已安装的 WebView2 运行时。构建脚本校验固定版本的 WebView2 SDK，已有归档时可通过 `-WebView2Package` 指定路径。

```powershell
& .\flutter-prototype\tools\build-windows.ps1
```

Flutter 编译 Dart 和资源，Zig 编译 Win32 窗口入口，Go 将 Flutter、现有 V4 规则模块和规则数据库打进单文件便携包。构建使用机器上已有的 x64 Visual C++ 可再发行库。便携包优先解包到系统临时目录。系统临时目录不可用时，解包到 EXE 旁 `Data-Flutter` 中独立的临时目录，程序关闭后清理。

发布时在 `pubspec.yaml` 递增补丁号和构建号。Windows 文件属性记录数字版本，例如 `0.4.1`。窗口标题、应用内版本和默认安装包文件名将补丁号显示为两位，例如 `v0.4.01`。便携启动器和窗口进程都使用 `windows/app.ico` 的多尺寸图标。

## Android 手机和平板

APK 支持 Android 7.0 及以上的 arm64 设备和 x86_64 模拟器。手机使用底部导航，平板使用侧栏。角色页导航顺序为档案、战斗、法术、背包和特性。点击生命摘要可调整 HP，资源与专注位于行动区上方，可展开或折叠。检定与战报在宽屏使用右侧栏，在窄屏通过战斗页顶栏打开。存档导入、导出及头像选择通过 Android 系统文件选择器完成。

Android 使用与 Windows 版共用的规则服务，通过标准输入输出离线运行。角色库、偏好和向导草稿保存在 Android 应用私有目录，存档可以通过 `.dnd5e.json` 跨平台交换。

在 Windows 上重新构建需 Flutter 3.41.9、JDK 17、Android SDK 36、NDK 29.0.14206865、Node.js 和 Python 3。`app` 需要已有的 pnpm 依赖。构建脚本校验运行时和许可文件的 SHA-256，并输出本地签名的安装包到 `release`。

```powershell
& .\flutter-prototype\tools\build-android.ps1
```

如已有 Node.js Mobile 24.22.1-0 的 Android lite 归档，可用 `-NodeArchive` 指定文件路径。脚本使用 `.android-signing` 中的本地调试密钥签署 release 构建，可以直接安装试用。
