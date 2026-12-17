# 构建指南（真实环境）

## 一、版本矩阵（本机实测/源码声明）

| 组件 | 版本 |
|---|---|
| Node.js | 24.22.1 |
| npm | 11.19.1 |
| JDK | 21（Temurin 21.0.12.1） |
| Android compileSdk / targetSdk | 36 / 36 |
| minSdk | 24 |
| Build Tools | 36.0.0 |
| NDK | 29.0.13113456 |
| CMake | 3.31.6 |
| Gradle | 8.14.3（wrapper） |
| Android Gradle Plugin | 8.13.0 |
| Capacitor | 8.6.2（android/cli/core） |
| Vite | 7.1.5 |
| Vitest | 3.2.4 |
| llama.cpp / ggml | 1.1.0 / 1.1.1 |
| ABIs | arm64-v8a |

> llama.cpp 的 CMake 版本号来自源码；`third_party/llama.cpp` 没有 `.git`，具体上游 commit 无法确认，禁止编造。

## 二、首次准备

```bash
cd qibianci-android-github
npm.cmd ci      # Windows PowerShell 请用 npm.cmd；严格按 package-lock.json 安装
```

Android 工程需要 `android/local.properties` 指向本机 SDK（迁移包未包含，避免携带原机器路径）：

```properties
sdk.dir=/path/to/Android/Sdk
```

Android Studio / Antigravity 打开 `PROJECT/android` 时通常会自动生成。

### Windows 构建 Vulkan 的额外依赖

llama.cpp 的 `vulkan-shaders-gen` 需要主机 C++ 编译器：

```bash
python -m pip install ziglang
```

CMake 会自动探测 `ziglang` 并生成 `host-toolchain-zig.cmake`。若使用 Visual Studio 或 MinGW，也可直接提供 `GGML_VULKAN_SHADERS_GEN_TOOLCHAIN`。

## 三、常用命令

```bash
# 前端单元测试
npm test

# 前端生产构建（输出 dist/）
npm run build

# 构建前端 + 同步到 Android
npm run sync:android

# 构建 Debug APK（默认含 Vulkan）
cd android
./gradlew assembleDebug

# 纯 CPU 包（排查 Vulkan 问题）
./gradlew assembleDebug -PqibianciCpuOnly

# 使用预编译 .so（必须 R11 兼容）
./gradlew assembleDebug -PqibianciPrebuiltNative
```

Windows 下 wrapper 若因网络无法下载 Gradle 发行版，可使用本机已安装的 Gradle 8.14.3；不要把“wrapper 下载失败”误判为工程错误。

APK 输出：`android/app/build/outputs/apk/debug/app-debug.apk`。

## 四、签名

- `android/app/build.gradle` 的 debug 配置引用本机（不入库）的 `android/app/qibianci-debug.keystore`（别名 `androiddebugkey`，真实备份保存在仓外 `qibianci-android-github-artifacts/signing/`）。
- 证书 SHA-256：`738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`。
- 覆盖安装 R9–R11.2.6 系列 APK 必须使用同一证书；更换证书会导致必须卸载重装并丢数据。
- 签名私钥文件严禁提交进 Git 仓库或复制到公开说明中；正式对外发布应改用独立 release keystore 并安全保管。

## 五、常见问题

| 现象 | 原因与处理 |
|---|---|
| `SDK location not found` | 缺少 `android/local.properties`，补 `sdk.dir` |
| Vulkan shader 生成失败 | Windows 未装 Zig；`pip install ziglang` 或提供主机工具链 |
| glslc 提示扩展不支持 | NDK 29 限制，属预期告警；基础 Vulkan 仍可编译 |
| 首 token 很慢 | 确认不是 Debug `-O0`；本工程已强制 Debug `-O3` |
| Gradle 单测 ClassNotFoundException | 本机 Gradle test worker 环境问题，可改用 `java -cp` 直跑 JUnit |
| 中文/空格路径构建失败 | `gradle.properties` 已设 `android.overridePathCheck=true`，保持该配置 |
| 覆盖安装后数据丢失 | 检查签名是否变化、`applicationId` 是否被改 |

## 六、不能伪造的检查

- 没有 Android SDK/NDK 时，不得声称 APK 构建成功。
- 没有真机时，不得声称聊天、Vulkan、TTS、导出已验证。
- 单元测试/构建成功只能说明对应层面通过，不能替代真机结论。
