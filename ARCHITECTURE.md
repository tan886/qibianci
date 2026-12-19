# 七遍词系统架构（基于 0.19.15 / R11.2.15 源码实测）

## 一、总体分层架构

```mermaid
flowchart TD
    UI["Vite 前端 UI 层 (src/ui/*, 15 条 Hash 路由, 原生 ES Module)"]
    Core["核心算法与领域层 (src/core/*: 七遍排期/复习/导入/Prompt/模型目录)"]
    NLP["本地英语 NLP 层 (src/nlp/*: wink-nlp 2.4.0 + wink-eng-lite-web-model 1.8.1)"]
    Data["本地持久化层 (src/data/*: IndexedDB qibianci v3 + localStorage 诊断缓冲)"]
    Platform["平台适配层 (src/platform/*: TTS 引擎 / 备份恢复 / 通知 / 触感 / LLM 桥)"]
    Cap["Capacitor 8.6.2 原生桥接 (@capacitor/core, app, filesystem, share, haptics, local-notifications)"]
    Java["Android 原生插件层 (com.qibianci.app.*)"]
    Native["C++ JNI 推理层 (qibianci_llm.cpp + llama.cpp 1.1.0 / ggml 1.1.1)"]
    Backend["计算后端: CPU (NEON/FMA) | Vulkan GPU (NDK glslc + vulkan-headers)"]

    UI --> Core
    UI --> NLP
    UI --> Data
    UI --> Platform
    Core --> Data
    Platform --> Data
    Platform --> Cap
    Cap --> Java
    Java -->|"JNI (nativeExecutor 单线程)"| Native
    Native --> Backend
```

---

## 二、前端路由、状态与生命周期

- **入口与路由**（`src/main.js:23-127`）：无前端框架，基于原生 DOM + `location.hash` 管理 15 个页面路由：
  - 核心学习：`home`、`import`、`study`、`review-list`、`review-session`、`wordlist`、`quickbrush`、`hard-created`、`self-test`、`memory-check`
  - 配置与 AI：`settings`、`models`、`ai-history`、`ai-performance`、`diagnostics`
- **串行渲染队列**：`scheduleRender()` 将页面切换串行入队，每次渲染前先等待上一页 `app.cleanup()` 完成（负责停止音频播放、清除计时器、卸载悬浮球及保存学习草稿），避免异步竞态与定时器泄漏。
- **后台落盘钩子**：`installFlushHooks(window)`（`src/data/db.js:226-253`）同时监听浏览器的 `visibilitychange`（hidden）、`pagehide` 以及 Capacitor `App.addListener('appStateChange')`，在切后台或退出前强制触发 `flushAll()`。
- **全场景撤回与触感反馈**：学习（`study.js`）、复习（`reviewPage.js`）、速刷（`quickbrush.js`）、自测（`selfTest.js`）与记忆检测（`memoryCheck.js`）页面内各自维护单会话 `undoStack`，回退时通过 `restoreProgressEntry()` 精确还原 IndexedDB 单条记录；统一调用 `src/platform/haptics.js` 的 `triggerRatingHaptic()`（90ms 去重，原生端走 `@capacitor/haptics`，Web 端降级 `navigator.vibrate`）。
- **视觉主题、微交互、酷安风透镜底栏与多音效引擎（`0.19.5`–`0.19.7`）**：
  - `src/ui/themes.js`：管理 8 套主题（`dark`、`claude-dark`、`forest`、`glass-dark`、`light`、`claude-light`、`paper`、`glass-light`），通过 `data-theme`、`data-theme-preset` 与 `data-glass` 驱动 `src/styles.css` 全站配色，消除写死默认值。
  - `src/ui/motion.js`：基于全局事件委托注入按压回弹与点击涟漪，并提供 `burstCheckSparkle()`（紧贴对勾的 8 射线精细微光爆闪）、`burstParticles()` / `burstFireworks()`、`animateNumber()` 数字滚动、`enhanceLiquidSliders()` 悬浮气泡，受 `animationsEnabled`（`data-motion="reduced"`）控制。
  - `src/ui/liquidGlass.js` & `src/ui/home.js`：首页采用常驻底栏壳层（`[data-home-shell]` + `[data-home-body]`），切换「单词 ↔ 句子」时只局部更新内容；`mountLiquidTabBar()` 由 `stepSpring()` 弹簧阻尼与纯 GPU `translate3d + scale` 驱动双层放大镜像水滴，摒弃实时 SVG `backdrop-filter` 卡顿。
  - `src/ui/deckCard.js` & `card.js`：为学习、复习、速刷与记忆检测提供统一完整尺寸 3 层堆叠卡与左右滑卡手势，未翻牌锁死防误划，翻牌后左右滑与底部按钮共享 `flyOut`/`flyInFrom` 动画。
  - `src/platform/soundEffects.js`：基于 Web Audio API 离线合成 4 套答对/答错提示音效，接入 `settings.js`（`soundEffectsEnabled`、`soundEffectPack`）与 4 大学习场景。
- **AI 悬浮球与面板**：`mountAiFab`（`src/ui/aiFab.js`）维护当前学习词/句上下文（`setWordAiContext`），`openAiAssistant`（`src/ui/aiAssistant.js`）以全屏浮层挂载，关闭时主动调用 `stopLocalGeneration()` / `cancelLocalModelLoad()` 并清理事件监听器。

---

## 三、数据持久化与兼容架构

### 3.1 IndexedDB 结构（`src/data/db.js:9-57`）

数据库名称 `qibianci`，当前版本 **`DB_VERSION = 3`**，共 5 个 Object Store：

| Store | `keyPath` | 引入版本 | 用途 |
|---|---|---|---|
| `banks` | `id` | v1 | 词库/句库元信息（`kind: 'word' | 'sentence'`、`trackMode: 'seq' | 'rnd'`、统一难词本 `isUnifiedHardBank`） |
| `tracks` | `trackId` | v1 | 轨道完整词条表（`words`）、分份计划（`plan`）、学习进度映射（`progress`） |
| `kv` | `key` | v1 | 用户设置（含记忆检测偏好）、当前词库、统一难词本指针（`unifiedHardBankId`）、学习草稿（`studyDraft:*`）、打卡与统计计数、云端 TTS 密钥、AI 历史/性能记录 |
| `tts` | `key` | v2 | 云端 TTS 合成音频 Blob 与元数据缓存 |
| `dict` | `word` | v3 | 离线词典词条（音标、词性、释义，键为小写单词） |

- **升级原则**：`onupgradeneeded` 仅通过 `objectStoreNames.contains()` 按需新增 Store，**绝不清空或删除已有 Store**。
- **轨道内存缓存与防抖写回**：`trackCache` 保存已读轨道，学习过程中先更新内存，通过 `markTrackDirty()` 延迟 `PROGRESS_FLUSH_DELAY_MS`（300ms）防抖写盘；切轨、备份或切后台时执行 `flushAll()` 立即落盘。
- **跨单元难词本与多表合并（`0.19.4`–`0.19.5`，未改 DB_VERSION）**：通过 `banks` 中的 `isUnifiedHardBank` 标记及 `kv['unifiedHardBankId']` 维护跨单元统一难词本（`ensureUnifiedHardBank` / `addWordToUnifiedHardBank`）；`mergeBanksToNewBank()` 支持勾选多个词库或句库合并去重并补齐空缺释义字段，生成独立新表而不破坏原表。
- **设置项扩展（`src/data/settings.js`）**：`kv['settings']` 除主题、每日目标与三端 TTS 参数外，已包含 `autoSpeakWord`、`autoSpeakSentence`、`animationsEnabled`、`quickBrushDir`、`haptics`、`soundEffectsEnabled`、`soundEffectPack`、`memoryCheckMode`、`memoryCheckSec`、`memoryCheckOrder` 与 `aiFab` 几何状态。

### 3.2 备份与恢复（`src/platform/backup.js`、`src/data/db.js:839-915`）

- **纯 JSON 导出**：`exportAll({ includeKeys: false })` 导出 `banks`、`tracks`、`kv`，自动过滤 `studyDraft:*`、`baiduToken`，并在未显式要求时剔除 `baiduKeys` 和 `tencentTtsKeys`。
- **ZIP 备份**：`buildZip()` 打包 `backup.json`、`tts/index.json` 以及 `tts/<key>.mp3` 二进制音频，原生端通过 `Filesystem.writeFile(Directory.Cache)` + `Share.share({ files })` 分享并在 `finally` 中清理缓存文件。
- **恢复保护**：`importDataPreservingKeys()` 在整库替换时保留本地已有但备份中缺失的百度/腾讯密钥；`importTtsEntries()` 对语音缓存按主键合并去重，不覆盖已有条目。

---

## 四、核心学习与本地 NLP 引擎

### 4.1 七遍记忆排期算法（`src/core/constants.js`、`scheduler.js`、`review.js`）

- `stage 0–7`：`0` 待学习，`1` 仅存在于学习会话内（第 1 遍），完成当组第 1+2 遍后落盘进入 `stage 2`，`7` 表示已完成全部 7 遍（不再排期）。
- 间隔定义 `PASS_INTERVALS`：`2 → 30 分钟`、`3 → 12 小时`、`4 → 36 小时`、`5 → 84 小时`、`6 → 168 小时`。
- 滚动排期 `calcNextReviewRolling`：正常（记住/已知）取 `max(firstStudyAt + 累计间隔, now + 增量)`；模糊按系数 `0.6` 缩短，最短 1 分钟；自主复习固定 `+12 小时`。
- 异常自愈：`getTrack()` 读取时自动执行 `repairZeroNextReviews()`，对 `stage 2–6` 但 `nextReviewAt === 0` 的异常词条按 `firstStudyAt` 重算并回写。
- 难词移出规则：已标记词（`marked=true`）累计不熟 `failCount >= 2` 且连续通过 `consecutivePass >= 2` 时自动移出难词本并清零 `failCount`。

### 4.2 本地 NLP（`src/nlp/`）

- `src/nlp/engine.js` 按需异步动态加载 `wink-nlp` 与 `wink-eng-lite-web-model`，使用容量 160 条的 LRU `analysisCache` 缓存整句解析结果。
- 结合 `tokenizer.js`、`pos.js`、`morphology.js`、`parser.js` 与 `resolve.js` 实现英文句子分词、词形还原与浅层规则句法成分分析，完全离线运行。

---

## 五、三端 TTS 语音子系统

- 统一入口 `src/platform/tts/engine.js`，支持三个提供方：
  1. **百度语音（`baidu.js` / `baiduTts.js`）**：OAuth `client_credentials` 取 Token 并缓存于 `kv`，调用 `text2audio` 合成 MP3（按 900 字符分段）。
  2. **腾讯云语音（`tencent.js`）**：基于 WebCrypto 实现 `TC3-HMAC-SHA256` 签名直连 `tts.tencentcloudapi.com`（`TextToVoice` `2019-08-23`，按 140 字符分段，支持 `CapacitorHttp`）。
  3. **Android 系统 TTS（`system.js` → `SystemTtsPlugin.java`）**：封装原生 `TextToSpeech`，支持列举真实英语音色并区分是否需要联网；在 `speak()` 内持久化写回语速/音调避免服务重启回退默认值。
- **缓存键设计（`src/data/ttsCache.js`）**：`providerCacheKey` 将服务商、音色、语速、音量、音调、语言、格式与归一化文本一并哈希生成 `tts2_*` 主键，同时保留 `legacyBaiduKey`（`tts_*`）向下兼容 R5 历史缓存。
- **回退逻辑**：当配置云端提供方但未填写密钥时，自动按用户保存的 `systemRate`/`systemPitch` 回退调用系统 TTS。

---

## 六、本地 AI 模型管理与原生推理链路

### 6.1 模型下载、导入与校验（Java 层）

- **清单管理**：`ModelRegistry` 读取 `android/app/src/main/assets/model-catalog.json`（与根目录 `MODEL_CATALOG/model-catalog.json` 字节完全一致），定义 5 个 Qwen2.5-Instruct GGUF 模型；下载地址由 `repo + revision + fileName` 拼接 `https://hf-mirror.com/...`。
- **单线程队列下载**：`ModelDownloadManager` 使用 `.part` 临时文件与 `download.json` 元数据实现 Range 断点续传（校验 `Content-Range`、ETag/Last-Modified 与磁盘剩余空间 `MIN_FREE_MARGIN = 192MB`）；多文件分片模型（7B 官方版）全部下载校验通过后才通过 `commitAll()` 原子替换正式文件。
- **安全校验**：`ModelVerifier` 在下载完成与每次 `loadModel()` 前均执行全量流式 SHA-256 校验（支持取消），区分 `official_download`、`user_import` 与未认证来源。

### 6.2 串行状态机与推理链路

```
JS (aiAssistant / aiFab → localLlm.js)
  │ loadModel / generate / stop / unload / diagnostics
  ▼
Java (LocalLlmPlugin: nativeExecutor 单线程 + ModelTaskExecutors.io() 单线程)
  │ 受 ModelOperationCoordinator (单例 synchronized 状态机 + operationId) 约束
  ▼
C++ (qibianci_llm.cpp)
  ├─ nativeInit / nativeBackendInfo (枚举 ggml 设备 + dlopen libvulkan.so 探测版本)
  ├─ nativeLoad (GGUF block_count 读取 → 显存预检 → try_build_model + warmup → 失败回退 CPU)
  └─ nativeStart (重建 sampler_chain → 按 g_n_batch 分块 prefill) / nativeNext (返回 UTF-8 原始字节)
```

- **四模式与 Vulkan 隔离设计**：
  - 策略决策在 JS `src/platform/llm/backendPolicy.js` 与 C++ `nativeLoad` 双重把关。
  - **CPU 模式**：强制传显式设备列表 `{g_cpu_device, nullptr}`，避免 `llama_model_params.devices == nullptr` 时连带初始化 Vulkan 设备。
  - **GPU / 混合模式**：传 `{g_gpu_device, g_cpu_device, nullptr}`；预检 `model_bytes * ratio * 1.25 + 128MB` 对比 `memory_free`，限制 `n_ubatch <= 128` 并做 `"Hello"` warmup decode；`try_build_model` 捕获 `std::bad_alloc` / `std::exception`（含 `vk::SystemError`）后安全释放并自动回退 CPU 重试。
- **三端诊断系统**：C++ 500 条（`nativeDrainLogs`）+ Java 300 条（`drainJavaLogs`）+ JS `localStorage` 1500 条/1.5MB（`diagnosticLog.js`），通过 `LocalLlmPlugin.diagnostics()` 聚合；19 个 `NativeCode` 经 `ModelErrorCodes.fromNative()` 一一映射并携带 `stage/detail`。

---

## 七、Android 原生构建配置

- **CMake 编译参数**（`android/app/src/main/cpp/CMakeLists.txt`）：
  - Debug/RelWithDebInfo 均强制 `-O3 -g`，防止 `-O0` 导致推理首 token 极慢；
  - 默认 `QIBIANCI_ENABLE_VULKAN=ON`，使用 `third_party/vulkan-headers` + NDK 29 `glslc` + `ziglang` 主机交叉工具链编译 Vulkan shader；
  - 支持 `-PqibianciCpuOnly`（关闭 Vulkan）、`-PqibianciPrebuiltNative`（使用预编译 R11 `.so`）、`-PqibianciFlashAttn`（实验宏）。
- **APK 打包约束**：`android/app/build.gradle` 仅打包 `arm64-v8a`，启用 `useLegacyPackaging = true` 与 `android:largeHeap="true"`，`android/gradle.properties` 设 `android.overridePathCheck=true` 以兼容中文路径。
