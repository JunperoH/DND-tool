# 共享缓存

- 构建、发布和验证时复用本机已有的共享工具与依赖缓存，避免在仓库内另建副本。
- Android 构建沿用用户级 `GRADLE_USER_HOME`（本机为 `E:\Android\gradle`）。Gradle 下载、Wrapper 和依赖转换缓存统一放在这里。项目内保留 Gradle 自己管理的 `flutter-prototype/android/.gradle` 增量构建状态。
