# D&D 5e 角色管理器

D&D 5e 角色管理器面向按 D&D 5e 2014 版规则跑团的玩家，用于建卡、升级、角色记录、战斗结算和中英文规则速查。Windows x64 便携版与 Android 应用在同一 Release 中提供，两端均可离线使用。

## 下载与快速上手

前往 [最新 Release](https://github.com/JunperoH/DND-tool/releases/latest) 下载所需版本。

- Windows 端提供 x64 便携版，将下载的 EXE 放入可写目录即可直接运行。
- Android 端支持 Android 7.0 及以上的 ARM64 手机和平板，下载 APK 后按系统提示安装。

首次打开应用后，点击「创建角色」进入分步向导即可建立角色。当角色列表为空时，也可以点击「载入演示角色」直接体验界面和主要操作。

## 主要功能

### 建卡、升级与角色记录

建卡和升级向导按规则来源、种族、职业、背景、属性、技能、专长和法术等步骤引导完成配置。日常跑团可在档案、法术簿和背包页面查看或管理角色资料。角色数据保存在本机，通过 `.dnd5e.json` 文件导入导出即可完成备份，也可在 Windows 与 Android 之间交换角色。

![Android 创建角色向导界面](docs/screenshots/android-wizard.png)

### 战斗工作台与 3D 骰盘

战斗工作台用于记录生命值、法术位、专注和战报，并直接掷出检定、豁免、命中与伤害。使用武器攻击时，选定武器后点击「掷命中骰」，命中即可继续结算伤害。施法时可按法术流程依次处理目标、命中或豁免，以及后续的伤害和治疗。两端均配有正六边形 3D 骰盘，其中普通豁免掷出天然 20 或天然 1 自动成败属于本项目桌规。

![Windows 战斗工作台界面](docs/screenshots/windows-combat.jpg)

### 中英文规则速查

规则速查支持中英文检索，覆盖已收录的法术、职业特性和装备，方便玩家在跑团时快速核对条目内容。

![Windows 规则速查界面](docs/screenshots/windows-rules.jpg)

## 规则来源与反馈

规则数据的补充整理与验收记录见 [2014 规则库补充与验收](docs/2014规则库补充与验收.md)，第三方规则数据的来源与归属见 [5e-database-2014 归属说明](data/external/5e-database-2014/ATTRIBUTION.md)。

遇到程序错误或有改进建议，请在 [GitHub Issues](https://github.com/JunperoH/DND-tool/issues) 反馈，并附上所用平台与出现问题的操作步骤。
