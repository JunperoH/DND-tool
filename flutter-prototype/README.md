# DND面团助手 · Flutter 客户端

Windows x64 便携版与 Android 版使用同一套规则引擎，可离线运行。两端可通过 `.dnd5e.json` 交换角色存档。 [下载最新版本](https://github.com/JunperoH/DND-tool/releases/latest)

## 安装与升级

- **Windows**。从可写目录运行 EXE。升级时退出应用，在原目录替换 EXE，保留旁边的 `Data-Flutter`。
- **Android**。APK 支持 Android 7.0 及以上的 ARM64 设备和 x86_64 模拟器。覆盖安装要求新旧 APK 签名一致。需要卸载旧版时，请先导出角色存档。

Windows 和 Android 分别通过系统 WebView2 和 WebView 渲染 3D 骰盘。关闭动画或渲染不可用时，应用直接显示掷骰结果。

## 从源码构建

在 Windows 上准备 Flutter 3.41.9、Python 3 和项目支持的 Node.js（`>=22.13 <25`），使用 pnpm `11.19.0` 安装 `app` 的依赖。

| 目标 | 额外依赖 | 单平台脚本 |
| --- | --- | --- |
| Windows x64 | Zig 0.15.2、Go 1.23 或更新版本、x64 Visual C++ 可再发行库 | [build-windows.ps1](tools/build-windows.ps1) |
| Android | JDK 17、Android SDK 36、NDK 29.0.14206865 | [build-android.ps1](tools/build-android.ps1) |

## 同步发布 Windows 与 Android

更新 `pubspec.yaml` 的补丁号和构建号后提交变更。检出要发布的源码提交，在仓库根目录执行以下命令。

```powershell
& .\flutter-prototype\tools\build-release.ps1
```

[同步构建脚本](tools/build-release.ps1) 在构建两端后，将 APK 和 EXE 一并放入 `release/synced/vX.Y.ZZ/`。脚本参数中可指定工具路径和离线构建所用的归档。

Android 构建需要已有的发布签名文件。可以通过 `-AndroidKeystore` 或 `DND_ANDROID_KEYSTORE` 指定路径。构建脚本会核对密钥库和成品 APK 的证书指纹。

1. 从同一版本目录将 APK 和 EXE 上传到同一个 GitHub Release 草稿。发布标签指向构建时使用的源码提交。
2. 核对两份附件的版本和 SHA-256。Android 构建沿用发布用的应用标识和签名证书。
3. 确认两个安装包均通过检查后，再公开 Release。

## 验收

从 `app` 目录运行 `pnpm run test:flutter`。验收会生成规则测试数据，运行 Flutter 界面测试，并通过打包后的规则进程完成建卡矩阵与存档读回。`pnpm run verify:release` 包含这组验收以及数据库、规则和接口测试。

用两份成品检查角色导入导出、施法与掷骰，并验证 Windows EXE 退出后的临时文件清理。
