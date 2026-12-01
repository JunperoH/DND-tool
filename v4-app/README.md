# D&D 5e 角色管理器 V4 正式版

> 基于 [UI/UX 评审报告与 v4 重构方案](../docs/UI-UX评审报告与v4重构方案-2026-11-24.md) 独立构建的新版本。

## 数据与服务

V4 复用 `app/` 的 Express API、规则引擎和原有角色库 `app/data/characters.db`。切换正式界面无需迁移角色数据。

## v4 核心 UI/UX 升级亮点

1. **单层上下文顶栏（释放 120px+ 首屏空间）**：角色卡页收拢站级顶栏，将返回、头像/身份、5 大页签、规则速查（`/` 或 `Ctrl+K`）、明暗主题、双语切换及「角色管理菜单」集成于单行粘性条。
2. **零重排滑出工作区抽屉**：查看规则、施放法术、结算豁免/攻击、管理状态与休息均在右侧滑出（移动端底部抽屉），主行动列表宽度永远稳定不跳动。
3. **三页签战术停靠栏（终结 7 卡 1600px 长右栏）**：顶部常驻专注与状态卡 + 休息快捷入口，下方收敛为「资源池 / 检定（含常用技能快选）/ 战报与特性速查」3 页签。
4. **生命值 HUD 和操作反馈**。生命栏可输入伤害或治疗数值，并单独调整临时生命。豁免支持 `1–6` 与 `R` 快捷键。施法、货币与装备操作提供操作反馈。
5. **非战斗页签全面升级**：
   - **法术书**：顶部交互式法术位点阵（直接点阵扣/还位）+ 折叠态专注/仪式/施法时间速扫胶囊；
   - **角色档案**：三大被动检定速览（被动察觉/调查/洞悉）+ 几何熟练度图标（`○ / ◐ / ● / ◆`）18 项技能矩阵 + 校验式自定义覆盖；
   - **背包与货币**：可视化负重仪 + 金属币种钱包（金/银/铜快捷加减）；
   - **特性页**：来源色彩边条 + 全部展开/收起；
   - **首页与角色列表**：最近活跃冒险者桌面卡片、排序与职业筛选、快捷编辑/复制/导出；
   - **双主题切换**：黑曜烛光（Dark）与羊皮典籍（Light）一键切换并持久化。

## 启动与构建方式

### 正式入口

在 Windows 上使用 Node.js 22.12 及以上的 22–24 版本和 pnpm `11.19.0`。在仓库根目录安装依赖并启动网页。

```powershell
pnpm --dir app install --frozen-lockfile
.\scripts\start-platform.ps1
```

正式网页地址为 **`http://127.0.0.1:5174`**，角色 API 使用 `http://127.0.0.1:3001`。
`start-platform-v4.ps1` 仍可直接使用。V3 入口为 `start-platform.ps1 -Legacy`，网页端口为 `5173`。

### 构建

在仓库根目录执行以下命令。V4 复用 `app/node_modules`。

```powershell
pnpm --dir v4-app build
```

### Flutter 版

Windows 便携版和 Android APK 随同一版本发布，均可导入网页版导出的 `.dnd5e.json`。 [下载 Flutter 版](https://github.com/JunperoH/DND-tool/releases/latest) · [安装、构建与发布说明](../flutter-prototype/README.md)

### 网页封装脚本

双击 `release/DND-RoleSheet-V4-Portable-win-x64.exe`。程序使用已安装的 Edge 或 Chrome 打开独立窗口。关闭窗口时停止本地服务。没有这两种浏览器时，程序使用系统默认浏览器，并提供退出确认框。

首次启动在 EXE 旁创建 `Data` 文件夹。`Data/characters.db` 保存角色，`Data/web-profile` 保存界面偏好。移动或备份已有角色时，请先退出软件，再把 `Data` 与 EXE 一起复制到可写入的文件夹。原网页角色可以在原版导出，再在便携版导入。

在 Windows x64 上构建时使用 Go、Windows 自带的 `tar.exe` 和项目现有 Node.js 依赖。构建默认复用 E 盘共享 Node.js 22.12，也可以通过 `DND_PACKAGING_NODE` 指定项目支持的另一份 Windows x64 `node.exe`。运行 EXE 时使用包内 Node.js 与规则库。

```powershell
node .\scripts\build-windows-portable.mjs
```

在已准备 Python Playwright 的开发机上，可用以下命令在独立临时目录验证打包结果和存档重启。

```powershell
python .\scripts\tests\windows_portable_smoke.py .\release\DND-RoleSheet-V4-Portable-win-x64.exe
```
