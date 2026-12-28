# 七遍词（Qibianci）项目总览

> 本文档为 Antigravity 接管与持续开发总览，事实基线以 **2026-12-28** 实测源码（`0.19.26`）与本地构建产物为准。

## 一、项目身份与基线

| 属性 | 当前值（源码实测） |
|---|---|
| 应用名称 | 七遍词（自用离线优先 Android 英语背词与句子学习应用） |
| `applicationId` / `namespace` | `com.qibianci.app` |
| `versionName` | `0.19.26`（**R11.2.26**，免配置 4 源在线发音 + 自动离线 MP3 缓存） |
| `versionCode` | `46` |
| 技术栈 | Capacitor 8.6.2 + Vite 7.1.5 + 原生 ES Module 前端（无框架）+ Android Java 插件 + JNI / `llama.cpp` 1.1.0 (`ggml` 1.1.1) |
| 目标 ABI | `arm64-v8a` |
| SDK 范围 | `minSdkVersion = 24` / `targetSdkVersion = 36` / `compileSdkVersion = 36` |
| 本地数据库 | IndexedDB `qibianci`（版本 **3**，stores：`banks`、`tracks`、`kv`、`tts`、`dict`） |
| 调试签名证书 SHA-256 | `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`（`CN=Android Debug, O=Android, C=US`） |
| GitHub 远程仓库 | `https://github.com/tan886/qibianci.git`（分支 `main`，**Private** 已确认） |

> 版本号三处同步位置：`package.json`（`version`）、`android/app/build.gradle`（`versionCode` / `versionName`）、`src/ui/diagnosticsPage.js`（`APP_VERSION`）。

---

## 二、核心能力版图

1. **七遍记忆学习与复习系统**
   - `stage 0–7` 七遍科学间隔：第 1/2 遍当组内完成，之后按 30 分钟 → 12 小时 → 36 小时 → 84 小时 → 168 小时滚动排期。
   - 支持**顺序轨**与**乱序轨**（按分份内确定性随机种子洗牌）、**单词库**与**句子库**双模式、**多词表/句表合并去重生成新表**、自主复习、提前复习、拼写测试、极速自测、**记忆强度检测（四模式回忆 + 1–30 秒自定义限时 + 跨单元统一难词本 + 连对 2 次剔除）**、**全场景撤回上一个**、双方向速刷、单词/句子独立自动发音与统一原生震动反馈、每日打卡与趋势统计，并提供 8 套视觉主题（含双液态玻璃与 Claude 风格）与 10 项微交互动效。
2. **离线词典与本地英语 NLP**
   - 支持导入离线词典至 IndexedDB `dict` 表，学习卡片与导入阶段自动补全音标和释义。
   - 集成 `wink-nlp@2.4.0` + `wink-eng-lite-web-model@1.8.1`，完全离线完成句子分词、词性标注、词形还原、浅层句法成分识别与点击查词。
3. **四提供方 TTS 语音与本地离线 MP3 缓存**
   - 默认提供**免配置在线语音**（`freeOnline.js`：`有道词典 → 百度翻译 → DictionaryAPI → Google 语音` 4 源接力，支持美音/英音与 `0.75x–1.35x` 实时变速，安装即用无需密钥），播过或一键预下载后存入 IndexedDB `tts` 表供飞行模式离线播放，断网未缓存自动回退系统 TTS；同时保留百度智能云 TTS、腾讯云 TTS（TC3-HMAC-SHA256 签名）与 Android 系统 `TextToSpeech`（`SystemTtsPlugin`）。
4. **本地 GGUF 大模型 AI 英语助手**
   - 通过 JNI 集成 `llama.cpp 1.1.0`（支持 CPU NEON 与可选 Vulkan GPU 后端），面向 Qwen2.5 Instruct 系列（0.5B / 1.5B / 3B / 7B 分片版 / 7B R10 单文件兼容版）。
   - 支持断点续传下载（固定 `hf-mirror.com` revision）、本地 GGUF 文件导入、加载前全量 SHA-256 校验、`ModelOperationCoordinator` 单模型串行状态机、CPU / GPU / 自动 / 混合四模式策略、悬浮球上下文问答与流式输出。
5. **R11.2.2 三端诊断与日志中心**
   - 串联 JS（`localStorage` 1500 条/1.5MB 环形缓冲）、Java（300 条环形缓冲）与 C++（500 条环形缓冲），细分 19 个原生错误码与失败阶段，提供 APP 内日志查看、复制、系统分享导出与 32-token 快速诊断推理。
6. **数据安全与备份恢复**
   - 支持纯 JSON 备份与包含 TTS 音频的 ZIP 备份（`jszip` + Capacitor Filesystem/Share），恢复时保留本机已配置云端密钥并维持 IndexedDB 只增不删兼容策略。

---

## 三、仓库与外部资产目录结构

### 3.1 主 Git 仓库根目录（`C:\Users\aikun\Desktop\qibianci-android-github`）

| 路径 | 职责 |
|---|---|
| `src/core/` | 纯算法与领域逻辑：七遍排期、复习评分、拼写、分份、词典解析、导入、AI Prompt、模型目录、统计趋势 |
| `src/data/` | 数据持久化层：IndexedDB `qibianci` v3、`ttsCache`、离线词典、`activity`/`counters`、设置、模型配置与诊断日志 |
| `src/nlp/` | 本地英语 NLP：`wink-nlp` 封装、分词、词性、词形还原、规则句法分析 |
| `src/platform/` | 平台桥接：JSON/ZIP 备份恢复、通知提醒、触感反馈、`soundEffects.js` 多套离线音效、三端 TTS 引擎、本地 LLM 与模型管理接口 |
| `src/ui/` | 前端 15 个 Hash 路由页面、卡片与手势堆叠引擎（`card.js`、`deckCard.js`）、弹窗、主题系统（`themes.js`）、微交互动效（`motion.js`）、酷安风 GPU 透视底栏（`liquidGlass.js`）、AI 悬浮球与聊天面板 |
| `android/app/src/main/java/com/qibianci/app/` | Android 原生插件：`MainActivity`、`LocalLlmPlugin`、`ModelManagerPlugin`、`ModelDownloadManager`、`ModelOperationCoordinator`、`ModelRegistry`、`ModelVerifier`、`ModelErrorCodes`、`SystemTtsPlugin` 等 |
| `android/app/src/main/cpp/` | C++ JNI 推理桥接（`qibianci_llm.cpp`）、`CMakeLists.txt`、`host-toolchain-zig.cmake.in` |
| `android/app/src/test/java/com/qibianci/app/` | Android JVM 单元测试（`ModelOperationCoordinatorTest`、`ModelErrorCodesTest`） |
| `third_party/` | `llama.cpp`（1.1.0 / `ggml` 1.1.1）与 `vulkan-headers` 源码 |
| `tests/` | Vitest 前端单元测试（55 个文件，413 个用例） |
| `scripts/` | 历史阶段 Playwright 冒烟脚本（15 个 `.mjs` 文件） |
| `MODEL_CATALOG/` | `model-catalog.json`（与 `android/app/src/main/assets/model-catalog.json` 一致）及下载校验说明 |
| `DIAGNOSTICS/`、`RELEASES/` | 诊断说明、APK 版本与 SHA-256 记录 |
| `docs/handoff/`、`docs/history/` | 交接指南与 R5–R11.2.2 历史文档快照 |
| `PROJECT_HANDOVER.md`、`DOCUMENTATION_AUDIT.md` | 新 AI 工具一站式接手交接总文档、0.18.0–0.19.6 文档全面审计报告 |
| `AGENTS.md`、`GEMINI.md`、`.agents/` | Antigravity 规则与工作流定义 |

### 3.2 仓库外交付物目录（`C:\Users\aikun\Desktop\qibianci-android-github-artifacts`，不入 Git）

- `apk/`：存放 `qibianci-r11.apk`（0.18.1 / vc19）、`qibianci-r11.2.apk`（0.19.0 / vc20）、`qibianci-r11.2.1.apk`（0.19.1 / vc21）、`qibianci-r11.2.2.apk`（0.19.2 / vc22）、`qibianci-r11.2.3.apk`（0.19.3 / vc23）、`qibianci-r11.2.4.apk`（0.19.4 / vc24）、`qibianci-r11.2.5.apk`（0.19.5 / vc25）、`qibianci-r11.2.6.apk`（0.19.6 / vc26）、`qibianci-r11.2.7.apk`（0.19.7 / vc27）、`qibianci-r11.2.8.apk`（0.19.8 / vc28）、`qibianci-r11.2.9.apk`（0.19.9 / vc29）、`qibianci-r11.2.10.apk`（0.19.10 / vc30）、`qibianci-r11.2.11.apk`（0.19.11 / vc31）。
- `signing/`：存放固定调试签名私钥 `qibianci-debug.keystore`（证书 SHA-256 `738c7b68...`）。
- `SHA256SUMS.txt` 与 `README.md`：外部二进制的哈希校验与安全保管说明。

---

## 四、事实优先级与开发护栏

1. **事实来源优先级**：当前源码（`src/`、`android/`、`third_party/`、`package.json`、`android/app/build.gradle`） > `docs/handoff/` 与本次审计文档 > `docs/history/` 历史文档。
2. **保护红线**：禁止重写项目、禁止擅自更换包名（`com.qibianci.app`）与调试签名、禁止删除旧历史成果、禁止跳过迁移直接改坏 IndexedDB v3 结构、禁止在仓库提交 `.keystore`/`.env`/TTS 密钥/`.apk`/`.gguf`、禁止将单元测试通过等同于真机验证通过。
