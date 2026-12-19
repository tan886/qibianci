# START HERE（Antigravity / AI 工具首次进入必读）

> **快速接手提示**：仓库根目录已新增一站式长期交接文档 **[PROJECT_HANDOVER.md](../../PROJECT_HANDOVER.md)** 与全量审计报告 **[DOCUMENTATION_AUDIT.md](../../DOCUMENTATION_AUDIT.md)**，建议新接手的 AI 工具优先阅读 `PROJECT_HANDOVER.md`。

本目录是「七遍词」Android APP 的分步工程交接资料。当前基线已演进至 **`0.19.11` / `R11.2.11` / `versionCode 31`**，源码就在本仓库根目录，不是示例工程。

## 一、先读什么（按顺序）

1. `AGENTS.md` —— 项目不可违反的长期规则（保护现有工程、数据安全、真机验证边界）。
2. `docs/handoff/PROJECT_STATUS.md` —— 当前版本实现了什么、哪些经过真机验证、哪些没有。
3. `docs/handoff/ARCHITECTURE.md` —— 前端、Capacitor、Android 插件、JNI/llama.cpp、数据层的真实结构。
4. `docs/handoff/BUILD_GUIDE.md` —— 本机真实可用的构建环境与命令。
5. `docs/handoff/CURRENT_ISSUES.md` —— 当前仍未解决的问题。
6. `docs/handoff/ROADMAP.md` —— 后续开发目标与优先级。

## 二、事实来源优先级

发生冲突时，按以下顺序判断，**不要用旧聊天记录或旧文档覆盖源码**：

1. 当前源码（`src/`、`android/`、`third_party/`、`package.json`、`android/app/build.gradle`）。
2. `docs/handoff/` 下的交接文档（由本轮迁移根据源码与实测生成）。
3. `docs/history/` 下的历史文档（只作背景与决策参考，可能描述旧版本行为）。

## 三、历史资料的定位

- `docs/history/01-R5` ~ `10-R11.2.2`：各版本文档原文快照，**未改写**。
- `docs/history/00-项目总览`：README、取舍、进度日志、接手审计、环境说明等。
- `docs/history/prompts/`：历史修改提示词的保存情况说明（缺失的不会伪造）。

历史文档里出现的“已实现/已修复”只代表当时版本；是否仍然成立，必须以当前源码和自动化测试为准。

## 四、10 分钟快速自检

```bash
cd qibianci-android-github
npm.cmd ci
npm.cmd test      # 期望 40 个测试文件、326 个用例通过
npm.cmd run build # 期望生成 dist/
```

Android 构建与真机事项见 `docs/handoff/BUILD_GUIDE.md`。没有 Android SDK/NDK 时不要求也不允许伪造 APK 构建成功。

## 五、最容易犯的错

- 把 R9/R10 的旧 `.so` 或旧 JNI 签名当成可用：R11 起 `nativeLoad/nativeStart` 参数已变化，旧库不兼容。
- 在 CPU 模式让 `llama_model_params.devices` 保持 NULL：会连带初始化 Vulkan，Vulkan 失败时 CPU 也失败（R11.2.2 已修复，勿回退）。
- 修改数据库版本却不写迁移：IndexedDB 当前 `qibianci` v3，用户学习记录不可丢。
- 把自动化测试通过说成真机验证通过：两者必须分开陈述。
