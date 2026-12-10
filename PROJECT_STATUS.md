# 项目状态（以 2026-11-30 源码为事实源）

## 一、版本标识

| 项 | 值 |
|---|---|
| 应用名 | 七遍词 |
| applicationId | `com.qibianci.app` |
| versionName | `0.19.2` |
| versionCode | `22` |
| ABI | `arm64-v8a` |
| minSdk / targetSdk / compileSdk | 24 / 36 / 36 |
| 包类型 | Capacitor 8 混合应用（Web 前端 + Android 原生插件 + JNI/llama.cpp） |

版本号同时出现在 `package.json`、`android/app/build.gradle`、`src/ui/diagnosticsPage.js`（APP_VERSION）。修改版本时必须三处同步。

## 二、已实现功能（源码确认存在）

### 学习与复习
- 七遍学习法：stage 0–7；第 2 遍立刻、第 3 遍 30 分钟、第 4 遍 12 小时、第 5 遍 36 小时、第 6 遍 84 小时、第 7 遍 168 小时。
- 复习评分（不熟/模糊/记住/已知）、自主复习模式、到期判定、滚动排期、零值修复。
- 学习会话、复习列表、词表、快速刷词、硬造词、自测、导入。
- 打卡、连续天数、统计、趋势、每日目标。

### 数据
- IndexedDB `qibianci` **v3**，stores：`banks`、`tracks`、`kv`、`tts`、`dict`。
- 迁移只新增 store，不删除用户数据。
- 备份/恢复：JSON 与 ZIP（含 TTS 音频缓存），使用 `jszip` + Capacitor Filesystem/Share。

### 词典与 NLP
- 离线词典导入/查询（`src/data/dict.js`、`src/core/dictParser.js`）。
- NLP：`wink-nlp` + `wink-eng-lite-web-model`，词形还原、词性、句子解析、语境解析（`src/nlp/`）。
- 句子查询/语法说明/拆分弹窗。

### TTS
- 三个提供方：百度智能云、腾讯云、Android 系统 TTS（`src/platform/tts/engine.js`）。
- 密钥由用户在设置页填写，保存在本机，不写入源码。
- TTS 音频缓存（IndexedDB `tts` store）、批量朗读、语速/音色设置。

### AI 助手
- 悬浮球、聊天面板、历史记录、场景/模式提示词（`src/core/aiPrompt.js`）。
- 本地 GGUF 模型：0.5B / 1.5B / 3B / 7B（官方两段式）/ 7B R10 兼容单文件。
- 四种推理模式：CPU、GPU（Vulkan）、自动、CPU+GPU 混合。
- 模型下载（断点/暂停/队列/SHA-256 校验）、导入、删除、按模型独立配置、进程内热切换。
- R11.2.2 诊断：日志中心（查看/复制/导出/清除）、细分错误码、错误阶段与原生详情、模型诊断。

### 原生
- `libqibianci_llm.so` 由 `android/app/src/main/cpp/CMakeLists.txt` 从 `third_party/llama.cpp` 源码构建。
- llama.cpp 版本声明：1.1.0（ggml 1.1.1）；Vulkan 后端可选（默认 ON）。
- CPU 模式显式设备列表 `{CPU, NULL}`；GPU/混合 `{GPU, CPU, NULL}`。
- prefill 按真实 `n_batch` 分块；采样器链 penalties/top_k/top_p/temp/dist。
- JNI 异常捕获、`std::bad_alloc → OUT_OF_MEMORY`、原生环形日志 500 条。

## 三、验证状态（必须分级表述）

| 类别 | 状态 |
|---|---|
| 前端单元测试 | 本轮在迁移目录实测：**32 文件 / 277 用例全部通过** |
| 前端生产构建 | 本轮实测：`vite build` 成功 |
| Android JVM 单测 | R11.2.2 历史记录：13 用例通过（协调器 10 + 错误码 3）；本轮迁移未重复执行 Gradle 单测 |
| APK 构建 | R11.2.2 已在原环境构建成功（versionCode 22 / 0.19.2 / arm64-v8a）；本轮迁移未重新构建 APK |
| 真机功能 | **未验证**（无 OnePlus Ace 5 / 模拟器） |
| 四模式真实聊天 | **未验证** |
| Vulkan 真实加速与 tok/s | **未验证** |
| 30 分钟稳定性 / 温度 / 20 次热切换 | **未验证** |

自动化通过 ≠ 真机通过。任何“已修复”的表述仅指代码与静态/单元测试层面。

## 四、当前不能宣称的结论

- 不能宣称“CPU 聊天已在真机恢复”。
- 不能宣称“Vulkan 在 Adreno 750 可用”或给出虚构 tok/s。
- 不能宣称“7B 在 12GB 设备可稳定运行”。
- 不能宣称“日志导出在真机系统分享已验证”。

## 五、交付物对应关系

- 最新 APK：`RELEASES/qibianci-r11.2.2.apk`（versionCode 22）。
- 最新源码：本仓库根目录（与 `RELEASES/SHA256SUMS.txt` 同一轮构建）。
- 详细修复说明：`PROJECT/R11.2.2修复报告.md` 与 `DIAGNOSTICS/`。
