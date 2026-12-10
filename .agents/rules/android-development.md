# Android 开发规则

## 不可变项

- `applicationId`：`com.qibianci.app`。
- ABI：`arm64-v8a`。
- minSdk 24 / targetSdk 36 / compileSdk 36。
- 签名：`android/app/qibianci-debug.keystore`，证书 SHA-256 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`。
- 覆盖安装必须使用同一签名，否则用户数据丢失。

## 版本管理

- versionCode 必须递增；当前 22。
- versionName 与 `package.json`、`src/ui/diagnosticsPage.js` 的 `APP_VERSION` 三处同步。

## 构建环境

- JDK 21，Gradle 8.14.3，AGP 8.13.0，NDK 29.0.13113456，CMake 3.31.6，Build Tools 36.0.0。
- 默认从 CMake 源码构建 `libqibianci_llm.so`。
- `-PqibianciCpuOnly` 生成纯 CPU 包；`-PqibianciPrebuiltNative` 仅在存在 R11 兼容 `.so` 时使用。

## 原生插件

- 新插件继承 `Plugin` 并用 `@CapacitorPlugin` 注册，在 `MainActivity` 或 Capacitor 配置中生效。
- 耗时操作不得在主线程执行；模型 load/unload/generate 必须走 `nativeExecutor` 单线程。
- `ModelOperationCoordinator` 是模型操作唯一状态机；不得绕开它直接并发调用 native。
- JNI 入口必须 `ExceptionCheck`，异常时 `Describe/Clear` 并返回明确错误码。
- 不得吞掉异常后返回“成功”。

## 禁止

- 不得伪造 `BUILD SUCCESSFUL` 或 APK 产物。
- 不得删除 `android.overridePathCheck=true`。
- 不得把 `local.properties`、`.cxx`、`build` 目录打进交付包。
