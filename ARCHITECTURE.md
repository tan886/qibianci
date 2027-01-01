# 七遍词系统架构（基于 0.19.27 / R11.2.27 源码实测）

## 一、总体分层架构

```mermaid
flowchart TD
    UI["Vite 前端 UI 层 (src/ui/*, 16 条 Hash 路由, 原生 ES Module)"]
    Core["核心算法与领域层 (src/core/*: 七遍排期/考频/搭配/导入/Prompt/模型目录)"]
    NLP["本地英语 NLP 层 (src/nlp/*: wink-nlp 2.4.0 + wink-eng-lite-web-model 1.8.1)"]
    Data["本地持久化层 (src/data/*: IndexedDB qibianci v3 + hardMeta/confusables/collocationsStore)"]
    Platform["平台适配层 (src/platform/*: TTS / 备份 / WebDAV / 提醒 / 图标 / 触感 / 音效 / LLM 桥)"]
    Cap["Capacitor 8.6.2 原生桥接 (@capacitor/core, app, filesystem, share, haptics, local-notifications)"]
    Java["Android 原生插件层 (com.qibianci.app.*, 18 个 Java 类含 WebDav/AppIcon/ReminderScheduler)"]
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

- **入口与路由**（`src/main.js`）：无前端框架，基于原生 DOM + `location.hash` 管理 **16 个页面路由**（含异常兜底 `esc()` 安全转义）：
  - 核心学习：`home`、`import`、`study`、`review-list`、`review-session`、`wordlist`、`quickbrush`、`hard-created`、`self-test`、`memory-check`
  - 配置、云备份与 AI：`settings`、`cloud-backup`、`models`、`ai-history`、`ai-performance`、`diagnostics`
- **串行渲染队列**：`scheduleRender()` 将页面切换串行入队，每次渲染前先等待上一页 `app.cleanup()` 完成（负责停止音频播放、清除计时器、卸载悬浮球及保存学习草稿），避免异步竞态与定时器泄漏。
- **后台落盘钩子**：`installFlushHooks(window)`（`src/data/db.js:226-253`）同时监听浏览器的 `visibilitychange`（hidden）、`pagehide` 以及 Capacitor `App.addListener('appStateChange')`，在切后台或退出前强制触发 `flushAll()`。
- **全场景撤回与触感反馈**：学习（`study.js`）、复习（`reviewPage.js`）、速刷（`quickbrush.js`）、自测（`selfTest.js`）与记忆检测（`memoryCheck.js`）页面内各自维护单会话 `undoStack`，回退时通过 `restoreProgressEntry()` 精确还原 IndexedDB 单条记录；统一调用 `src/platform/haptics.js` 的 `triggerRatingHaptic()`（90ms 去重，原生端走 `@capacitor/haptics`，Web 端降级 `navigator.vibrate`）。
- **视觉主题、酷安 WebGL 透镜底栏、双页 ViewPager 与词库拖拽（`0.19.5`–`0.19.19`）**：
  - `src/ui/themes.js`：管理 8 套主题（`dark`、`claude-dark`、`forest`、`glass-dark`、`light`、`claude-light`、`paper`、`glass-light`），通过 `data-theme`、`data-theme-preset` 与 `data-glass` 驱动 `src/styles.css` 全站配色，消除写死默认值。
  - `src/ui/motion.js`：基于全局事件委托注入按压回弹与点击涟漪，并提供 `burstCheckSparkle()`（紧贴对勾的 8 射线精细微光爆闪）、`burstParticles()` / `burstFireworks()`、`animateNumber()` 数字滚动、`enhanceLiquidSliders()` 悬浮气泡，受 `animationsEnabled`（`data-motion="reduced"`）控制。
  - `src/ui/liquidGlass.js` & `src/ui/home.js`：首页采用**双页常驻横向滑轨 ViewPager**（「单词 / 句子」并行加载零重载），与底部 **WebGL 液态玻璃胶囊底栏**（左右留 `16px`、按住凸出放大 `1.28×`、SDF 折射 `9px`、RGB 彩边 `1.6px`、果冻拉长过冲吸附、静止自动休眠及 CSS 降级）共用同一根弹簧 `progress ∈ [0, 1]` 1:1 同步滑动。
  - `src/ui/dragReorder.js`：选词库列表 Portal 挂载至 `document.body` + 纯 GPU `translate3d` 拖拽排序（FLIP 让位 + 虚线占位 + 非线性边缘自动滚动 $v = 90 + 960 \cdot t^{2.4}$ px/s）。
  - `src/ui/deckCard.js` & `card.js`：为学习、复习、速刷与记忆检测提供统一完整尺寸 3 层堆叠卡与左右滑卡手势，未翻牌锁死防误划，翻牌后左右滑与底部按钮共享 `flyOut`/`flyInFrom` 动画，`BYPASS_SELECTOR` 放行易混词与固定搭配点读/编辑控件。
  - `src/platform/soundEffects.js`：基于 Web Audio API 离线合成 4 套答对/答错提示音效，接入 `settings.js`（`soundEffectsEnabled`、`soundEffectPack`）与 4 大学习场景。
- **难词三阶过渡、易混词、考试用法固定搭配与翻牌前纯英文提示（`0.19.20`–`0.19.24`）**：
  - `src/data/hardMeta.js`：`kv['hardWordMeta']` 实现 `难词` → `观察中`（12h / 72h / 168h）→ `已毕业` 状态机，独立 5s 难词复测限时与 >70% 耗时自动判定犹豫；`0.19.24` 加固：从总难词本手动删除时清理非毕业 `watching` 状态、单元重标重置过期状态、`deleteBank`/单库删词自动清理孤儿词与 `markedReviewLog:*`。
  - `src/data/confusables.js` & `src/ui/confusableSheet.js`：Damerau-Levenshtein + 辅音骨架自动匹配（下划线差异高亮、上限 `2`）与手动 `⚡ 串了` 双向绑定。
  - `src/core/collocations.js`、`src/data/collocationsStore.js` & `src/ui/collocationSheet.js`：内置专升本/四级用法搭配 + 有道 `individual`/`expand_ec.usages` 考试用法优先缓存（`COLLOC_CACHE_SCHEMA = 2`），**`0.19.24` 新增翻牌前纯英文主考搭配提示（隐藏中文，仅英→中单词模式）**，并通过 `frontCollocationScenes` 支持 **5 大场景**（`study`/`review`/`quickbrush`/`memoryCheck`/`selfTest`）独立开关。
  - `src/core/wordFrequency.js`：离线专升本/四级词频表，支持分份弹窗 `freq-front` / `freq-even` / `sequential`。
  - `src/ui/backStack.js`：全局 LIFO 返回栈统一拦截 Android 侧边返回手势（`backButton`）与 Web `Escape`。
  - `updateWordInBank()` 与 `repairBrokenAccentedWords()`（`0.19.23`–`0.19.24`）：全链路支持 `\u00C0-\u024F` 重音拉丁字母，改词或自愈修复时自动将 `hardWordMeta`/`wordCollocations`/`confusablePairs` 旧词形键迁移至新键。
  - `src/platform/bankExport.js`（`0.19.25`）：一键导出任意词库/句库/难词本为 `<词库名字>.txt`（双空格分隔、复用 `enrichWords()` 所见即所得导出、改后释义优先、无损回导；原生端 `Filesystem.writeFile(Encoding.UTF8)` + `Share.share` 并在 `finally` 清理缓存），并在首页切换列表、词表页工具栏与本词库管理抽屉提供 3 处入口。
  - `buildSelectableCheckEntries()`（`0.19.25`）：记忆检测单元列表将 `📕 难词本` 置顶排在第 1 位（首个 Lesson 之前），单选难词本自动按难词复测规则（默认 5s + 到期优先/可选随机打乱）启动，混选/普通单元按首轮筛查（默认 3s）启动。
  - `src/platform/tts/freeOnline.js`（`0.19.26`–`0.19.27`）：默认免配置 4 源在线发音引擎（`有道词典 → 百度翻译 → DictionaryAPI → Google 语音`），下载音频经魔数校验后缓存至 IndexedDB `tts`（`us`/`uk` 隔离，`playbackRate` 实时调速复用缓存），断网未缓存静默回退系统 TTS；全学习场景统一接入后 3 词 `prefetchTts()`。`0.19.27` 已彻底移除百度/腾讯付费语音（仅留 `free` 与 `system`）并移除大模型 `CPU+GPU 混合 (hybrid)` 模式（仅留 `cpu / gpu / auto`）。
  - `memoryCheckDraft` + 难词分组与防连撞垫词（`0.19.27`）：`kv['memoryCheckDraft']` 实时持久化检测队列、进度与 `1/2` 连对状态，侧滑返回触发暂停确认面板；`splitHardWordsIntoBatches` 按最低 `20` 词/组（默认 `30`）切分并合并尾组，配合 `lastCheckedAt` 轮转未测难词；`appendRequeuedItemWithSpacer` 在收尾剩余 `<6` 张卡时自动插入 `6` 张易混/本组干扰垫词防止瞬时记忆误判。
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
- **设置项扩展（`src/data/settings.js`）**：`kv['settings']` 除主题、每日目标与三端 TTS 参数外，已包含 `autoSpeakWord`、`autoSpeakSentence`、`frontCollocationScenes`（5 场景独立开关）、`animationsEnabled`、`quickBrushDir`、`haptics`、`soundEffectsEnabled`、`soundEffectPack`、`selfTestCount`、`memoryCheckMode`、`memoryCheckSec`、`hardMemoryCheckSec`、`memoryCheckOrder`、`reminderTime` 与 `aiFab` 几何状态。
- **Android 原生扩展插件（18 个 Java 类）**：除 `SystemTtsPlugin`、`LocalLlmPlugin`、`ModelManagerPlugin` 及模型协调/校验/下载组件外，新增 `WebDavPlugin.java`（基于 `OkHttp 4.12.0` 的坚果云/WebDAV 每日自动全盘备份与独立词典备份）、`AppIconPlugin.java`（6 套 `<activity-alias>` 主图标 + 快捷方式自定义图）、`ReminderPlugin.java` / `ReminderScheduler.java` / `ReminderAlarmReceiver.java` / `ReminderBootReceiver.java`（`AlarmManager.setAlarmClock` 闹钟级定时提醒）。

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
