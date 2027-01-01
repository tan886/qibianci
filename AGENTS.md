# AGENTS.md — 七遍词项目规则（Antigravity 必读）

本文件是长期项目规则的入口。任何 Agent 在本仓库工作前必须先读本文件，再按需读 `.agents/rules/` 与 `docs/handoff/`。

## 0. 项目身份

- 项目：七遍词（自用离线英语学习 Android APP）
- 包名：`com.qibianci.app`
- 当前版本：`0.19.27` / versionCode `47`（`R11.2.27`，三处同步：`package.json`、`android/app/build.gradle`、`src/ui/diagnosticsPage.js`）
- 技术栈：Capacitor 8 + 原生 ES Module 前端 + Android Java 插件 + JNI/llama.cpp（Vulkan 可选）
- 当前基线源码：本仓库根目录，**不是**示例工程，也不是 R9/R10 旧版；交接总入口见 `PROJECT_HANDOVER.md`

## 1. 最高优先级：保护现有工程

1. 不得重新生成整个 APP，不得用空白模板替换现有工程。
2. 必须基于当前源码增量开发。
3. 不得用 R9/R10/R11 的旧源码覆盖当前基线。
4. 不得删除已实现功能（学习、复习、词典、NLP、TTS、模型管理、AI 聊天、诊断）。
5. 未经用户明确确认，不得修改核心七遍复习算法（`src/core/constants.js`、`scheduler.js`、`review.js`）的语义。
6. 不得擅自修改 `applicationId`、ABI、签名配置。
7. 迁移/整理任务中不得改动业务源码。

## 2. 数据安全

1. 不得随意清空 IndexedDB；当前库为 `qibianci` v3。
2. 不得随意提升数据库版本；任何版本变更必须提供兼容迁移（只增不删）。
3. 不得丢失用户学习记录、词库、TTS 缓存、设置。
4. 不得破坏备份/恢复（JSON 与 ZIP）。
5. 涉及数据结构的修改必须补充回归测试（`tests/db*.test.js`）。

## 3. Android 与构建

1. 保留 `com.qibianci.app` 与现有签名：`qibianci-debug.keystore`，证书 SHA-256 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`。
2. versionCode 必须单调递增；versionName 与 `package.json`、`diagnosticsPage.js` 的 APP_VERSION 同步。
3. 使用项目实际环境：JDK 21、compileSdk 36、NDK 29.0.13113456、CMake 3.31.6、Gradle 8.14.3、AGP 8.13.0。
4. 不得伪造原生构建结果；无 SDK/NDK 时明确说明未验证。
5. 不要修改 `android/gradle.properties` 中的 `android.overridePathCheck=true`（中文路径构建依赖它）。
6. `android/local.properties` 属机器本地文件，不应提交或打包。

## 4. AI / 本地推理

1. 保留 llama.cpp 架构与 GGUF 模型管理，不引入第二套未验证推理框架。
2. 区分 CPU / GPU / 自动 / 混合四种模式；不得把自动或回退结果伪装成 GPU 生效。
3. CPU 模式必须显式传 CPU 设备列表，禁止让 `devices` 保持 NULL（否则会连带初始化 Vulkan）。
4. GPU 初始化失败必须安全回退 CPU，并在 UI 与日志中给出真实原因。
5. 模型切换必须支持安全停止、释放、重新加载；不得产生悬空指针或重复释放。
6. 不得虚构 Vulkan 加速、tok/s、首 token 时间。
7. 原生错误必须携带 stage/code/detail；不得把所有失败压成 INTERNAL。
8. 不得在默认日志中记录聊天全文、系统 Prompt 全文、API Key、密码。

## 5. 测试

1. 修改后至少运行相关单元测试；跨模块修改运行全量 `npm test`。
2. 区分三类结果：单元测试、构建测试、真机测试。
3. 未执行的测试必须标记“未验证”，禁止编造通过记录。
4. 新增功能/修复应补测试，测试文件放在 `tests/`，命名 `*.test.js`。
5. 前端测试基线（`0.19.27`）：56 文件 / 411 用例（另含 Android 项目 JVM JUnit 17 用例 + 模板 1 用例）。

## 6. 交付

1. 重要修改必须交付完整源码，不只给 diff 或片段。
2. APK 与源码必须来自同一次构建。
3. 必须计算 SHA-256，并保留修改说明与已知问题。
4. 不得把密钥、Token、密码写入源码、文档或迁移包。
5. **每次发布强制上传 GitHub Releases（长期规范）**：以后每次更改完最新版本并构建出新 APK 后，必须同步创建 `v<versionName>` Git Tag，并将最新 APK 与 `RELEASES/SHA256SUMS.txt` 上传至 GitHub Releases，Release 说明必须写出本次**全部细节改动**（功能、修复、UI/交互、数据/配置、测试与构建结果、APK 字节数与 SHA-256）；严禁上传签名私钥。

## 7. 事实与表述

1. 以源码为最终事实来源；旧文档只作参考。
2. 不得把计划当已实现，不得把单元测试通过当真人验证通过，不得把 APK 中存在模块当运行正常。
3. 发现文档与源码冲突时记录冲突，不擅自覆盖。

## 8. 详细规则

- `.agents/rules/project-architecture.md`
- `.agents/rules/android-development.md`
- `.agents/rules/javascript-and-capacitor.md`
- `.agents/rules/native-llm-vulkan.md`
- `.agents/rules/database-and-data-safety.md`
- `.agents/rules/tts-and-nlp.md`
- `.agents/rules/testing-and-release.md`
- `.agents/rules/security-and-credentials.md`

交接总入口：`PROJECT_HANDOVER.md`｜文档审计：`DOCUMENTATION_AUDIT.md`｜详细交接：`docs/handoff/START_HERE.md`。
