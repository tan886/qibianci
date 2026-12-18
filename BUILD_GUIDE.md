# 七遍词构建指南（基于本机实测工具链）

> 本文档结合源码配置文件与本机实测环境编写（最后核对日期：**2026-12-19** / `0.19.7 / vc27`），并纠正了旧交接文档中关于 Capacitor 同步资源是否入库的偏差。

## 一、本机实测环境与工具链矩阵

| 组件 | 实测路径 / 版本 | 说明 |
|---|---|---|
| Node.js | `v24.22.1`（`D:\New Folder\node.exe`） | 正常可用 |
| npm | `11.19.1` | **注意**：Windows PowerShell 组策略禁用 `npm.ps1`，请始终使用 `npm.cmd` 或 `cmd /c npm` |
| JDK | `21.0.12.101-hotspot`（Eclipse Adoptium） | `JAVA_HOME` 已配置 |
| Android SDK | `C:\Users\aikun\AppData\Local\Android\Sdk` | 含 `platforms/android-36`、`build-tools`（`35.0.0`, `36.0.0`）、`platform-tools`（注：环境变量 `ANDROID_HOME` 当前未设，依赖 `android/local.properties`） |
| Android NDK | `29.0.13113456` | 与 `android/app/build.gradle:25` 一致 |
| CMake | `3.31.6` | 与 `android/app/build.gradle:76` 一致 |
| Gradle Wrapper | `8.14.3`（`~/.gradle/wrapper/dists/gradle-8.14.3-all` 已缓存） | AGP 8.13.0 |
| Python + Zig | `D:\Python1\python.exe` + `ziglang` 包（`ziglang ok`） | Windows 交叉编译 `vulkan-shaders-gen` 必需 |
| 框架与核心库 | Capacitor `8.6.2`、Vite `7.1.5`、Vitest `3.2.7`、`llama.cpp` `1.1.0` (`ggml` `1.1.1`) | 目标 ABI：`arm64-v8a`，`minSdk=24` / `targetSdk=36` |

---

## 二、从 GitHub 全新克隆后的恢复步骤

> **重要纠偏**：`android/.gitignore:93-101` 排除了 `app/src/main/assets/public`、`app/src/main/assets/capacitor.config.json`、`app/src/main/assets/capacitor.plugins.json`、`app/src/main/res/xml/config.xml` 和 `capacitor-cordova-android-plugins`。因此全新克隆仓库后，**必须先执行 `npm.cmd ci` 与 `npm.cmd run sync:android` 生成 Capacitor 同步产物**，才能运行 Gradle 构建！

### 1. 安装前端依赖并同步 Android 资源

```powershell
cd C:\Users\aikun\Desktop\qibianci-android-github
npm.cmd ci
npm.cmd test          # 期望：36 files / 302 tests passed
npm.cmd run sync:android
```

### 2. 配置本机 SDK 路径与调试签名（均不入 Git）

1. 新建 `android/local.properties`（已被 `.gitignore` 排除）：
   ```properties
   sdk.dir=C\:\\Users\\aikun\\AppData\\Local\\Android\\Sdk
   ```
2. 恢复调试签名文件以保证与 R9–R11.2.7 覆盖安装兼容（切勿重新生成）：
   将外部备份 `C:\Users\aikun\Desktop\qibianci-android-github-artifacts\signing\qibianci-debug.keystore` 复制到：
   `android/app/qibianci-debug.keystore`

> 证书指纹核验（SHA-256）：`738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`（`CN=Android Debug`）。

---

## 三、常用测试与构建命令（Windows PowerShell）

```powershell
# 1. 前端单元测试（Vitest）
npm.cmd test

# 2. 前端生产构建（产出 dist/）
npm.cmd run build

# 3. 同步前端资源与原生插件配置
npm.cmd run sync:android

# 4. 构建标准 Debug APK（默认含 CPU + Vulkan）
cd android
.\gradlew.bat assembleDebug

# 5. 构建纯 CPU 排查包（关闭 Vulkan）
.\gradlew.bat assembleDebug -PqibianciCpuOnly

# 6. 启用实验性 Flash Attention 编译宏
.\gradlew.bat assembleDebug -PqibianciFlashAttn

# 7. 使用预编译 R11 兼容 .so（需先放入 android/app/src/main/jniLibs/arm64-v8a/libqibianci_llm.so）
.\gradlew.bat assembleDebug -PqibianciPrebuiltNative
```

### Android JVM 单元测试（绕过 Gradle Worker 异常的直跑方案）

当本机遇到 Gradle `testDebugUnitTest` 的 test worker `ClassNotFoundException` 时，可使用 JDK + Gradle 缓存中的 `junit-4.13.2.jar` 与 `hamcrest-core` 编译运行 `ModelOperationCoordinatorTest` 与 `ModelErrorCodesTest`（当前共 17 个 `@Test` 用例）。

---

## 四、APK 校验与版本同步规则

1. **三处版本号必须同步修改**：
   - `package.json` → `"version"`
   - `android/app/build.gradle` → `versionCode`（单调递增）与 `versionName`
   - `src/ui/diagnosticsPage.js:12` → `APP_VERSION`
2. **构建后必检命令**：
   ```powershell
   $bt = "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0"
   $apk = "android\app\build\outputs\apk\debug\app-debug.apk"
   Get-FileHash $apk -Algorithm SHA256
   & "$bt\aapt.exe" dump badging $apk | Select-String "^package:|sdkVersion|targetSdk|native-code"
   & "$bt\apksigner.bat" verify --print-certs $apk
   ```
3. **路径与优化保护**：
   - 保留 `android/gradle.properties:25` 的 `android.overridePathCheck=true`（中文路径必需）。
   - 保留 `android/app/src/main/cpp/CMakeLists.txt:15-18` 对 Debug 强制 `-O3`（防止首 token 极慢）。
   - Release 正式发布注意事项：当前 `android/app/build.gradle:67-70` 尚未配置独立 `release` 签名与混淆；若日后切换签名证书，老用户必须先使用 APP 内 ZIP 备份导出数据，卸载旧包后再安装新签名包。

---

## 五、验证记录与实测边界声明

- 前端基线：已实测通过 `npm.cmd ci`、`npm.cmd test`（**36 文件 / 302 用例**）及 `npm.cmd run build`（Vite 206 模块，产出 `dist/`）。
- 原生构建基线：本机配备 JDK 21、SDK 36、NDK 29.0.13113456、CMake 3.31.6、Gradle 8.14.3 缓存与 `ziglang`，并已完成 `0.19.2 (vc22)` 至 **`0.19.7 (vc27)`** 连续各版 `gradlew.bat assembleDebug` 构建与 `aapt` / `apksigner` / `SHA-256` 校验。
- 真机界限：单元测试与 APK 编译通过不代表手机端渲染与交互已全部实测通过；`0.19.7` 新增手势卡组、酷安风底栏、自测微光与音效尚待手机安装验证。
