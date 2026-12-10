# 工作流：完整审查工程

## 目标

在不修改代码的前提下，确认工程结构、版本、构建能力与真实验证状态。

## 步骤

1. 读 `AGENTS.md`、`docs/handoff/PROJECT_STATUS.md`。
2. 核对版本一致性：
   - `package.json` → version
   - `android/app/build.gradle` → versionCode / versionName
   - `src/ui/diagnosticsPage.js` → APP_VERSION
3. 检查源码完整：
   - `src/`、`tests/`、`android/app/src/main/cpp/`、`android/app/src/main/java/com/qibianci/app/`
   - `third_party/llama.cpp`、`third_party/vulkan-headers`
   - `package-lock.json`、`android/gradle/wrapper/`
4. 确认排除项未被误带入：`node_modules`、`dist`、`android/app/build`、`.cxx`、`.gradle`、`local.properties`。
5. 执行：
   ```bash
   npm ci
   npm test
   npm run build
   ```
6. 检查是否有 Android SDK/NDK：
   - 有：可继续 `./gradlew assembleDebug`。
   - 无：在报告中标注“APK 未构建”。
7. 输出审查结论：通过项、缺失项、冲突项、未验证项。

## 输出要求

- 不得修改业务代码。
- 不得把“文件存在”当作“功能正常”。
- 发现文档与源码冲突时记录，不覆盖。
