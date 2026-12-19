# 技术架构（已同步至 `0.19.10` / `R11.2.10` 真实结构）

> 完整架构图与最新细节同步维护于根目录 **[ARCHITECTURE.md](../../ARCHITECTURE.md)** 与 **[PROJECT_HANDOVER.md](../../PROJECT_HANDOVER.md)**。

## 一、总体分层

```
Vite 前端（src/，原生 ES Module，无框架）
  ├─ ui/        页面与组件（hash 路由）
  ├─ core/      纯算法：七遍排期、复习、统计、词典解析、NLP、AI 提示词
  ├─ data/      IndexedDB 数据层与设置
  ├─ platform/  Capacitor 能力封装：TTS、备份、通知、本地 LLM
  └─ nlp/       wink-nlp 封装：分词、词性、词形、句子解析
        │
        ├─ Capacitor 桥（@capacitor/core 8.6.2）
        ▼
Android 原生（android/app/src/main/java/com/qibianci/app/）
  ├─ MainActivity                  Capacitor 容器
  ├─ LocalLlmPlugin                本地 LLM JNI 桥 + diagnostics()
  ├─ ModelRegistry / Verifier      模型清单、SHA-256 校验
  ├─ ModelDownloadManager          下载队列、断点、暂停/取消
  ├─ ModelManagerPlugin            模型管理 JS 接口
  ├─ ModelOperationCoordinator     单模型操作状态机（load/unload/generate 串行）
  ├─ SystemTtsPlugin               Android 系统 TTS
  └─ ModelErrorCodes               原生错误码 → 字符串码 → 中文文案
        │ JNI
        ▼
C++（android/app/src/main/cpp/qibianci_llm.cpp）
  └─ llama.cpp 1.1.0 / ggml 1.1.1（third_party/llama.cpp，源码内构建）
       ├─ CPU 后端
       └─ Vulkan 后端（third_party/vulkan-headers + NDK glslc）
```

## 二、前端路由

`src/main.js` 基于 `location.hash`，管理 **15 条路由**：`home`、`import`、`review-list`、`review-session`、`settings`、`study`、`wordlist`、`quickbrush`、`hard-created`、`self-test`、`memory-check`、`models`、`ai-history`、`ai-performance`、`diagnostics`。

页面渲染是串行队列，切换路由先执行上一页 `cleanup`，再渲染新页；学习/复习/速刷/自测/记忆检测内置单会话撤回栈并统一接入 `src/platform/haptics.js` 触感反馈与 `src/platform/soundEffects.js` 4 套离线反馈音效；`src/ui/themes.js`、`src/ui/motion.js`、`src/ui/deckCard.js`、`src/ui/liquidGlass.js` 提供 8 套主题、完整大小卡片堆叠划卡、酷安风 GPU 透视常驻底栏与视频同款自测微光对勾。

## 三、数据层

- 数据库：IndexedDB `qibianci`，版本 **3**。
- Object stores：
  - `banks`（词库，keyPath `id`）
  - `tracks`（学习进度，keyPath `trackId`）
  - `kv`（设置/杂项，keyPath `key`）
  - `tts`（语音缓存，keyPath `key`，v2 新增）
  - `dict`（离线词典，keyPath `word`，v3 新增）
- 升级策略：只新增 store，绝不删除已有 store；`installFlushHooks` 在页面隐藏/卸载时落盘。
- 备份：`src/platform/backup.js`，JSON 与 ZIP 两种；ZIP 可包含 TTS 音频；恢复走 `importAll`。

## 四、七遍学习算法

- stage 0–7，`stage` 表示已完成遍数；7 = 已掌握，不再排期。
- 间隔（做完第 r 遍后到下一遍）：2→30 分钟，3→12 小时，4→36 小时，5→84 小时，6→168 小时；0/1 立即。
- 复习评分：
  - 不熟：stage 不动，failCount+1；
  - 模糊：stage+1，间隔系数 0.6；
  - 记住：stage+1，系数 1；
  - 已知：known=true，stage+1。
- 自主复习：不熟 stage 不动；模糊/记住 stage+1 且 12 小时后；最多 7。
- 异常数据修复：stage 2–6 且 `nextReviewAt=0` 时按首次学习时间重算。
- 核心文件：`core/constants.js`、`core/scheduler.js`、`core/review.js`、`core/stats.js`、`core/trend.js`。

## 五、TTS

- 统一入口 `src/platform/tts/engine.js`，提供方：
  - 百度（`baidu.js`，OAuth token + 合成，支持音色/语速/音调/音量）
  - 腾讯云（`tencent.js`，SecretId/SecretKey 签名）
  - Android 系统 TTS（`system.js` → `SystemTtsPlugin.java`）
- 选择顺序：用户配置的提供方优先，失败后按设计回退；音频写入 `tts` store，命中缓存直接播放。
- 密钥只存在本机存储，源码中无硬编码密钥。

## 六、AI / 本地 LLM 链路

```
aiAssistant / aiFab
  → platform/llm/localLlm.js（generateWithLocalModel）
  → Capacitor LocalLlm 插件
  → LocalLlmPlugin.generate()（nativeExecutor 单线程）
  → nativeStart / nativeNext
  → llama.cpp prefill + decode
  ↑ llmToken / llmDone / llmError 事件
  → 前端错误气泡 / diagnosticLog
```

关键设计：

- `ModelOperationCoordinator` 保证 load/unload/generate 串行，`operationId` 隔离旧任务。
- 生成前完整 SHA-256 校验模型（可取消）。
- 四种模式：
  - CPU：`devices={CPU,NULL}`，`n_gpu_layers=0`；
  - GPU：`devices={GPU,CPU,NULL}`，层数=模型层数；
  - 自动：依据设备、内存与历史实测 tok/s 决策；
  - 混合：`1..nLayers-1`，失败回退 CPU。
- 模型层数通过 GGUF 元数据 `llama.block_count` 读取，GPU 层数会被截断到合法范围。
- prefill 按 `n_batch` 分块（最大 512），GPU 模式 `n_ubatch ≤ 128`。
- 显存预检：`模型体积 × offload 比例 × 1.25 + 128MB`，不足直接回退 CPU。
- 错误传播链：C++ `stage/code/detail` → JNI int → Java `ModelErrorCodes.fromNative` → `llmError` 事件 → JS 透传 → UI + 日志中心。
- `GGML_ABORT`/SIGSEGV 属进程级中止，不能伪装成 Java 异常，只能靠 logcat/tombstone。

## 七、模型下载与校验

- 清单：`android/app/src/main/assets/model-catalog.json`（前端通过 `core/modelCatalog.js` 引用）。
- 下载：`ModelDownloadManager.java` 单线程队列，支持暂停/取消/丢弃/进度/速度/ETA。
- 校验：加载前完整 SHA-256（`ModelVerifier`），与清单 `files[].sha256` 比对。
- 7B 官方为两段 split GGUF，llama.cpp 自动加载同目录下一段。
- 下载地址由 `repo + revision + fileName` 拼 `https://hf-mirror.com/...`（固定 revision，避免漂移）。

## 八、Android 构建

- Gradle 8.14.3 + AGP 8.13.0，JDK 21，compileSdk 36，NDK 29.0.13113456，CMake 3.31.6。
- `android/app/build.gradle`：
  - debug 使用仓库内 `qibianci-debug.keystore`，保证覆盖安装不丢数据；
  - 默认从 CMake 源码构建 `libqibianci_llm.so`；
  - `-PqibianciCpuOnly` 构建纯 CPU 包；`-PqibianciPrebuiltNative` 使用预编译 `.so`（必须 R11 兼容库）。
- CMake 强制 Debug 也 `-O3`，避免调试构建首 token 极慢。
- Vulkan：默认 `GGML_VULKAN=ON`；Windows 需要 Zig 作为主机编译器生成 shader；NDK glslc 部分扩展不支持时会如实告警。

## 九、诊断系统

- 前端持久化：`src/data/diagnosticLog.js`，1500 条 / 约 1.5MB 环形缓冲。
- Java 环形日志：`LocalLlmPlugin` 300 条。
- C++ 环形日志：`qibianci_llm.cpp` 500 条，`nativeDrainLogs()` 取走。
- 聚合接口：`LocalLlmPlugin.diagnostics()` → `localLlm.getLlmDiagnostics()` → `ui/diagnosticsPage.js`。
- 隐私：默认不记录聊天正文、Prompt 全文、密钥；只记录长度/token/阶段/后端/错误详情。
