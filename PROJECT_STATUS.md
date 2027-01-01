# 项目状态（已同步至 2027-01-01 / `0.19.28` / `vc48`）

> 详尽状态请优先查看根目录 **[FEATURE_STATUS.md](FEATURE_STATUS.md)**、**[VERSION_HISTORY.md](VERSION_HISTORY.md)** 与 **[PROJECT_HANDOVER.md](PROJECT_HANDOVER.md)**。

## 一、版本标识

| 项 | 值 |
|---|---|
| 应用名 | 七遍词 |
| applicationId | `com.qibianci.app` |
| versionName | `0.19.28`（`R11.2.28`） |
| versionCode | `48` |
| ABI | `arm64-v8a` |
| minSdk / targetSdk / compileSdk | 24 / 36 / 36 |
| 包类型 | Capacitor 8 混合应用（Web 前端 + Android 原生插件 + JNI/llama.cpp） |

版本号同时出现在 `package.json`、`android/app/build.gradle`、`src/ui/diagnosticsPage.js`（APP_VERSION）。修改版本时必须三处同步。

## 二、已实现功能（源码确认存在）

### 学习与复习
- 七遍学习法：stage 0–7；第 2 遍立刻、第 3 遍 30 分钟、第 4 遍 12 小时、第 5 遍 36 小时、第 6 遍 84 小时、第 7 遍 168 小时。
- 复习评分（不熟/模糊/记住/已知）、自主复习模式、到期判定、滚动排期、零值修复。
- 学习会话、复习列表、词表（含多词表/句表合并去重）、快速刷词（双方向 + 3D 大牌面掀牌）、硬造词、自测（2×2 大拇指布局 + 烟花）、记忆强度检测（4 模式 + 1–30s 限时 + 跨单元统一难词本 + 连对 2 次剔除）、全场景「↩ 上一个」撤回、统一 Capacitor Haptics 触感、单词/句子独立自动发音、8 套视觉主题（含双液态玻璃 + 透明滑动透镜底栏）与 10 项微交互动效、导入。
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
- 两个提供方：免配置 4 源在线语音（默认 `free`，安装即用并自动离线缓存 MP3，断网未缓存自动回退系统 TTS）与 Android 手机本地语音（`system`）；`0.19.27` 已移除百度/腾讯付费语音（`src/platform/tts/engine.js`、`freeOnline.js`）。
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
| 前端单元测试 | 当前源码实测：**56 文件 / 411 用例全部通过** |
| 前端生产构建 | 当前源码实测：`vite build` 成功（见本次交付记录） |
| Android JVM 单测 | 17 个项目 `@Test` 用例（协调器 14 + 错误码 3，另含模板 1 个） |
| APK 构建 | 本机已完成至 `0.19.28 (vc48)` 的 `assembleDebug` 编译与签名校验（待真机实测） |
| 真机功能 | `0.19.3` 已实测常规学习及 CPU/GPU/自动 AI 正常（混合模式暂搁置）；`0.19.9` 已 Via 浏览器覆盖安装并配好坚果云；**`0.19.11` 新增功能尚待真机验证** |
| 四模式真实聊天 | `0.19.3` 真机反馈 CPU/GPU/自动正常，混合模式报错（设备兼容性限制） |
| Vulkan 真实加速与 tok/s | 实测可用（`0.19.3` 反馈正常），具体长期压测数值待补充 |
| 30 分钟稳定性 / 温度 / 20 次热切换 | **未验证** |

自动化通过 ≠ 真机通过。任何“已修复”的表述仅指代码与静态/单元测试层面。

## 四、当前不能宣称的结论

- 不能宣称“`0.19.11` 新增的难词本双向同步、通知修复、自定义桌面图标与单库清空学习记录已在真机实测”。
- 不能宣称“混合模式（CPU+GPU）在当前设备已稳定可用”（实测存在兼容性报错，已暂搁置）。
- 不能宣称“7B 在 12GB 设备可稳定运行 30 分钟”。
- 不能宣称“Android 系统 TTS 播完回调等待已修复”（目前仍入队即返回）。

## 五、交付物对应关系

- 最新 APK：仓外 `qibianci-android-github-artifacts/apk/qibianci-r11.2.28.apk`（`0.19.28 / versionCode 48`，`19,120,702` B，SHA-256 `6c10e79ddf7584d8be8be8192d40dc0fce028efba661136cae1f5f05cc2ac5ae`）。
- 最新源码：本仓库根目录（同步记录见 `RELEASES/README.md` 与 `RELEASES/SHA256SUMS.txt`）。
- 详细修复说明：`VERSION_HISTORY.md`、`FEATURE_STATUS.md`、`PROJECT_HANDOVER.md`、`DOCUMENTATION_AUDIT.md` 与 `DIAGNOSTICS/`。
