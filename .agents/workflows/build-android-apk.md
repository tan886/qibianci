# 工作流：构建 Android APK

## 前置检查

- JDK 21、Android SDK 36、Build Tools 36.0.0、NDK 29.0.13113456、CMake 3.31.6。
- `android/local.properties` 存在并指向本机 SDK。
- Windows 构建 Vulkan 需要 Zig：`python -m pip install ziglang`。
- 签名文件存在：`android/app/qibianci-debug.keystore`。

## 步骤

```bash
cd PROJECT
npm ci
npm run build
npx cap sync android

cd android
./gradlew assembleDebug
```

产物：`android/app/build/outputs/apk/debug/app-debug.apk`。

## 变体

```bash
# 纯 CPU（排查 Vulkan）
./gradlew assembleDebug -PqibianciCpuOnly

# 预编译 .so（必须 R11 兼容）
./gradlew assembleDebug -PqibianciPrebuiltNative
```

## 校验

```bash
aapt2 dump badging app-debug.apk | Select-String "package:|native-code"
apksigner verify --print-certs app-debug.apk
```

期望：

- `com.qibianci.app`，versionCode 22，versionName 0.19.2。
- `native-code: 'arm64-v8a'`。
- 证书 SHA-256 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`。

## 失败处理

- 没有 SDK/NDK：停止，明确报告“未构建”，不得伪造。
- Vulkan shader 失败：检查 Zig/主机工具链。
- glslc 扩展告警：属预期，不阻断基础 Vulkan。
- Gradle wrapper 下载失败：使用本机 Gradle 8.14.3。

## 记录

构建完成后记录 APK 大小与 SHA-256，并写入发布资料。
