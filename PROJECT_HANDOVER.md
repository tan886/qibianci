# 七遍词（Qibianci）长期项目交接与新 AI 工具接手总指南

> **文档定位**：任何新接手的 AI 编码助手或人类维护者，**只需结合 GitHub 仓库与本文档**，即可完整掌握「七遍词」当前版本基线、架构边界、数据库规则、构建签名与开发提交流程，无需重新上传历史压缩包或冗长聊天记录。
> **当前核准基线**：`2026-12-28`（基于 `0.19.26 / R11.2.26 / vc46` 源码与构建实测）。

---

## 1. 当前稳定版本与构建标识

> **核对提示**：本仓库中 `0.19.25 (versionCode 45)` 为上一归档版本；**当前仓库最新源码与已构建验证包为 `0.19.26 (versionCode 46)`**。

| 属性 | 当前实测值 | 事实来源 |
|---|---|---|
| 应用名称 | 七遍词（Qibianci） | `package.json` |
| `applicationId` / `namespace` | `com.qibianci.app` | `android/app/build.gradle` |
| 当前版本（`versionName`） | **`0.19.26`**（`R11.2.26`） | `package.json` / `build.gradle` / `src/ui/diagnosticsPage.js` |
| 当前构建号（`versionCode`） | **`46`** | `android/app/build.gradle` |
| SDK 与目标 ABI | `minSdkVersion = 24` / `targetSdkVersion = 36` / `compileSdk = 36` / **`arm64-v8a`** | `android/variables.gradle` / `build.gradle` |
| 数据库版本 | IndexedDB `qibianci` **v3** | `src/data/db.js` |
| 自动化测试基线 | 前端 Vitest **55 文件 / 413 用例通过**；Android 项目 JVM JUnit **17 用例**（另含模板 1 用例） | `npm.cmd test` / `android/app/src/test/` |
| 最新可安装 Debug APK | `qibianci-r11.2.26.apk`（`19,122,100` B，SHA-256 `e2108db6...`） | 仓外 `qibianci-android-github-artifacts/apk/` |

- **版本同步铁律**：每次发版必须同步修改以下 **3 处**，不可遗漏：
  1. `package.json` → `"version"`
  2. `android/app/build.gradle` → `versionCode`（严格单调递增）与 `versionName`
  3. `src/ui/diagnosticsPage.js` → `APP_VERSION`

---

## 2. GitHub 仓库地址与主分支

- **远程仓库**：`https://github.com/tan886/qibianci`（`origin`：`https://github.com/tan886/qibianci.git`）
- **主分支**：`main`（启用单分支持续交付）
- **仓库可见性**：**Private**（已由仓库所有者确认开启）
- **版本管理原则**：
  - 保留全部已有 Git 提交记录，禁止 `git push --force`、禁止历史重写。
  - **严禁入库清单**：`*.keystore`、`*.jks`、`.env`、百度/腾讯 TTS 密钥、`android/local.properties`、`*.apk`、`*.aab`、`*.gguf`、`node_modules/`、`dist/`、Gradle/CMake 构建产物。

---

## 3. 项目技术栈与完整目录结构

### 3.1 技术栈
- **前端**：Vite `7.1.5` + 原生 ES Modules（零 React/Vue 等前端框架），基于 `location.hash` 管理 15 条路由与串行页面渲染队列。
- **跨端框架**：Capacitor `8.6.2`（`app`、`filesystem`、`haptics`、`local-notifications`、`share`）。
- **本地英语 NLP 与压缩**：`wink-nlp@2.4.0` + `wink-eng-lite-web-model@1.8.1` + `jszip@3.10.2`。
- **测试体系**：Vitest `3.2.7` + `fake-indexeddb@6.2.2` + Android JUnit `4.13.2`。
- **原生与本地 AI**：Android Java 插件 + C++17 JNI（`qibianci_llm.cpp`）+ `llama.cpp 1.1.0` / `ggml 1.1.1`（CPU NEON + 可选 Vulkan GPU 后端）。

### 3.2 目录结构

```text
qibianci-android-github/
├── package.json                        # 前端依赖、脚本与 version
├── vite.config.js                      # Vite 配置
├── capacitor.config.json               # Capacitor 配置 (com.qibianci.app)
├── src/
│   ├── main.js                         # 15 条 Hash 路由入口、串行渲染与 cleanup 调度
│   ├── styles.css                      # 全局样式、8 套主题变量、3D 掀牌、烟花与 Liquid Glass
│   ├── core/                           # 纯逻辑层（无 UI/DOM 强依赖）
│   │   ├── constants.js / clock.js     # stage 0–7 七遍间隔常量与时间偏移
│   │   ├── scheduler.js / review.js    # 滚动排期、0.6 模糊系数、自主复习、零值自愈
│   │   ├── memoryCheck.js              # 记忆检测 4 模式、限时归一化、连对 2 次剔除算法
│   │   ├── selftest.js / spelling.js   # 自测出题（含 2x2 配对词元信息）与拼写校验
│   │   ├── split.js / shuffle.js       # 均分与确定性乱序洗牌
│   │   ├── importer.js / sentenceParser.js / dictParser.js
│   │   ├── stats.js / trend.js         # 掌握度、词/句趋势统计（兼容未知历史键）
│   │   ├── sentenceAnalysis.js         # 句子结构分析规则
│   │   ├── modelCatalog.js / aiPrompt.js
│   ├── data/                           # 数据层
│   │   ├── db.js                       # IndexedDB qibianci v3、防抖落盘、合并词表与难词本操作
│   │   ├── settings.js                 # 默认设置与 kv 持久化
│   │   ├── ttsCache.js                 # tts2_* 多服务商缓存键 + legacy tts_* 兼容
│   │   ├── dict.js                     # 离线词典查询与补全
│   │   ├── activity.js / counters.js   # 打卡与每日学习计数
│   │   ├── modelSettings.js / modelAliases.js / aiPerf.js / diagnosticLog.js
│   ├── nlp/                            # wink-nlp 封装：engine/tokenizer/pos/morphology/parser/resolve
│   ├── platform/                       # 平台适配
│   │   ├── backup.js                   # JSON / ZIP (含 TTS 音频) 导出恢复
│   │   ├── haptics.js                  # @capacitor/haptics (90ms 去重 + navigator.vibrate 降级)
│   │   ├── soundEffects.js             # Web Audio API 4 套离线答对/答错提示音效
│   │   ├── notifications.js            # 每日 20:00 本地通知
│   │   ├── speech.js / ttsBulk.js
│   │   ├── tts/                        # engine.js / freeOnline.js / baidu.js / tencent.js / system.js
│   │   └── llm/                        # backendPolicy.js / localLlm.js / modelManager.js
│   └── ui/                             # 15 个路由页面与组件
│       ├── home.js / study.js / reviewList.js / reviewPage.js
│       ├── quickbrush.js / selfTest.js / memoryCheck.js / deckCard.js / wordlist.js / hardCreated.js
│       ├── importPage.js / wordEditor.js / splitDialog.js / sentenceLookup.js / sentenceGrammar.js
│       ├── card.js / dom.js / themes.js / motion.js / liquidGlass.js
│       ├── settings.js / ttsSettings.js / dictSettings.js / dictHelp.js
│       ├── aiFab.js / fabGeometry.js / aiAssistant.js / modelCenter.js / aiHistoryPage.js / aiPerfPage.js / diagnosticsPage.js
├── android/
│   ├── variables.gradle                # SDK 24 / 36 与 AndroidX 版本常量
│   ├── gradle.properties               # 含 android.overridePathCheck=true（中文路径必需）
│   └── app/
│       ├── build.gradle                # vc27 / 0.19.7 / arm64-v8a / CMake 与 Vulkan 开关
│       └── src/
│           ├── main/assets/model-catalog.json
│           ├── main/cpp/               # qibianci_llm.cpp、CMakeLists.txt、host-toolchain-zig.cmake.in
│           ├── main/java/com/qibianci/app/   # 12 个原生 Java 文件
│           └── test/java/com/qibianci/app/   # ModelOperationCoordinatorTest & ModelErrorCodesTest
├── third_party/                        # llama.cpp (1.1.0 / ggml 1.1.1) 与 vulkan-headers
├── tests/                              # Vitest 测试套件（36 个文件 / 302 用例）
├── MODEL_CATALOG/ & DIAGNOSTICS/ & RELEASES/
├── docs/handoff/ & docs/history/       # 交接材料与 R5–R11.2.2 只读历史快照
├── README.md / VERSION_HISTORY.md / FEATURE_STATUS.md / ARCHITECTURE.md
├── PROJECT_OVERVIEW.md / PROJECT_STATUS.md / BUILD_GUIDE.md / GITHUB_WORKFLOW.md
├── KNOWN_ISSUES.md / TODO.md / AGENTS.md / GEMINI.md
└── PROJECT_HANDOVER.md / DOCUMENTATION_AUDIT.md
```

- **仓库外配套目录**：`C:\Users\aikun\Desktop\qibianci-android-github-artifacts\`（不入 Git）集中保存历史 APK（`apk/`）、唯一调试签名 `signing/qibianci-debug.keystore` 与 `SHA256SUMS.txt`。

---

## 4. 核心功能及模块说明

1. **七遍记忆学习与复习**：
   - `stage 0–7`：`0` 未学、`1` 会话内第 1 遍、`2` 组内完成第 1+2 遍落盘，之后按 `30m → 12h → 36h → 84h → 168h` 排期；模糊按系数 `0.6` 缩短（最短 1 分钟）；自主复习固定 `+12h`；`getTrack()` 自动执行零值排期自愈。
   - **顺序轨与乱序轨**：基于分份内确定性种子洗牌，两轨进度互不覆盖；支持单词库与句子库切换，以及**多词表/多句表合并去重生成新表**（`mergeBanksToNewBank`，自动补齐缺失字段，不改动原词表）。
2. **记忆强度检测与统一难词本（`0.19.4`–`0.19.5`）**：
   - 支持跨单元勾选测试（自动排除句库与难词本自身），提供 `en-cn`、`cn-en`、`mixed`、`audio` 四模式与 `1–30s`（步进 `0.5s`，默认 `3s`）定时检查。
   - 超时或标记「不熟」自动加入跨单元统一「难词本」（`isUnifiedHardBank: true`）。在难词本发起检测时，第 1 次答对排到队尾，**连续答对 2 次才正式从难词本剔除**，不熟/超时清零连对；支持误删一键放回，绝不影响原单元词表与进度（`已提交，待真机验证`）。
3. **学习交互、撤回、触感与自动发音（`0.19.5`–`0.19.6`）**：
   - **全场景「↩ 上一个」撤回**：学习、复习、速刷、自测、记忆检测均内置撤回栈并回滚 IndexedDB 单条快照（`restoreProgressEntry`）。
   - **全场景 3D 掀牌、完整堆叠与左右划卡**：`deckCard.js` + `card.js` 覆盖学习、复习、速刷与记忆检测，底层堆叠卡片与顶卡 100% 同尺寸，未翻牌锁死防误划，翻牌后支持左右划卡与底部按钮双轨操作，支持按钮划走与撤回飞入。
   - **2×2 大拇指自测 + 1:1 视频微光对勾 + 错项持续辨析**：答对时未选淡出、正确块变薄荷绿并紧贴右上角 `✓` 绽放 8 射线细微光（`burstCheckSparkle`）；答错变柔粉红并亮出干扰词，支持继续点击排查。
   - **4 套离线反馈音效**：`soundEffects.js` 基于 Web Audio 本地合成（默认 `vocab-classic` 录屏同款），设置页支持开关与即时试听。
   - **酷安风满帧 GPU 透视底栏**：`home.js` 常驻底栏壳层 + `liquidGlass.js` 纯 GPU `translate3d` 弹簧驱动放大镜像水滴，摒弃 SVG `backdrop-filter` 掉帧。
4. **8 套视觉主题与 Apple Liquid Glass 引擎（`0.19.5`–`0.19.6`）**：
   - `themes.js` 管理 8 套主题（暗色 4 套 + 浅色 4 套，含 Claude 暖炭/暖陶与双液态玻璃），`0.19.6` 清理全站 18 处写死默认紫色。
   - `liquidGlass.js` 通过 Canvas SDF 置换贴图 + SVG `feDisplacementMap` 驱动底部「单词 ↔ 句子」透明可拖动玻璃透镜胶囊；`motion.js` 统管 10 项微交互并响应设置开关 `animationsEnabled`。
5. **词典、离线 NLP 与三端 TTS**：
   - 离线词典（IndexedDB `dict`）自动补全音标与释义；`src/nlp/` 使用 `wink-nlp` 离线解析句子与点击查词。
   - `src/platform/tts/` 统一百度智能云、腾讯云 TC3-HMAC-SHA256 与 Android `SystemTtsPlugin`，命中 `tts` 缓存优先本地播放。
6. **本地 GGUF AI 与诊断中心**：
   - 支持 Qwen2.5 0.5B–7B 官方下载与单文件导入、四模式推理（CPU/GPU/自动/混合）、悬浮球上下文问答与 JS/Java/C++ 三端诊断日志导出。

---

## 5. 数据库结构、数据存储位置与迁移规则

### 5.1 IndexedDB（`src/data/db.js`）
- 库名：`qibianci`，当前 **`DB_VERSION = 3`**，包含 5 个 Object Store：
  1. `banks`（`keyPath: 'id'`）：词库/句库元信息（`kind: 'word' | 'sentence'`、`trackMode: 'seq' | 'rnd'`、`isUnifiedHardBank` 等）。
  2. `tracks`（`keyPath: 'trackId'`）：轨道词条列表 `words`、分份 `plan`、逐词学习状态 `progress`。
  3. `kv`（`keyPath: 'key'`）：全局设置（`settings`）、`currentBankId`、`unifiedHardBankId`、学习草稿（`studyDraft:*`）、打卡/计数/趋势、云端 TTS 密钥、AI 历史/性能记录等。
  4. `tts`（`keyPath: 'key'`，v2 引入）：云端 TTS 合成音频 Blob 与元数据（`tts2_*` 键，兼容旧 `tts_*`）。
  5. `dict`（`keyPath: 'word'`，v3 引入）：离线词典词条。

### 5.2 其他本地存储位置
- `localStorage`：JS 诊断环形日志（最多 1500 条 / ~1.5 MB，`diagnosticLog.js`）、AI 会话与性能补充缓存。
- Android 应用私有目录：`context.getFilesDir()/models/`（存放 GGUF 模型与断点续传 `.part` / `download.json`，**卸载 APP 会被系统删除**）。

### 5.3 迁移与备份红线
1. **只增不删迁移**：`onupgradeneeded` 只允许通过 `objectStoreNames.contains()` 补充新 Store，严禁清空或删除既有用户数据。
2. **后台落盘**：学习进度经内存缓存 `trackCache` 防抖 300ms 写回，`installFlushHooks` 在切后台/隐藏页面前强制 `flushAll()`。
3. **备份剥离原则**：`exportAll()`（纯 JSON）与 `buildZip()`（含 TTS 音频）默认剥离 `studyDraft:*`、`baiduToken`、`baiduKeys` 与 `tencentTtsKeys`；恢复时 `importDataPreservingKeys()` 保留本机已有密钥。

---

## 6. Android 原生代码、JNI/C++、LLM 与 Vulkan 架构

### 6.1 Java 原生层（`android/app/src/main/java/com/qibianci/app/`，12 个文件）
- `MainActivity.java`：注册 `LocalLlmPlugin`、`ModelManagerPlugin`、`SystemTtsPlugin`。
- `ModelOperationCoordinator.java` & `ModelOperationState.java` & `ModelStateReader.java`：单例 `synchronized` 状态机，`operationId` 隔离旧任务，允许在 `READY` 状态管理未加载模型并恢复 `READY`。
- `LocalLlmPlugin.java`：`nativeExecutor` 单线程调用 JNI；聚合 `diagnostics()`（设备/后端/Java 300 条环形日志/C++ 日志）。
- `ModelManagerPlugin.java`、`ModelDownloadManager.java`、`ModelVerifier.java`、`ModelRegistry.java`、`ModelTaskExecutors.java`：读取 `assets/model-catalog.json`，支持断点续传、磁盘安全余量检查（192MB）、多文件原子提交与全量 SHA-256 校验。
- `ModelErrorCodes.java`：19 项细分原生错误码映射中文提示。
- `SystemTtsPlugin.java`：封装系统 `TextToSpeech` 与语速/音调持久化（注：尚未接入 `UtteranceProgressListener` 播完回调）。

### 6.2 C++ JNI 与 Vulkan（`android/app/src/main/cpp/`）
- `qibianci_llm.cpp`：封装 `llama.cpp 1.1.0` (`ggml 1.1.1`)，主要机制包括：
  - **CPU 设备隔离**：CPU 模式显式传递 `{g_cpu_device, nullptr}`，杜绝 `devices == nullptr` 误初始化 Vulkan。
  - **GPU/混合安全保护**：读取 GGUF `block_count`；混合模式强制 `gpuLayers <= nLayers - 1`；预检显存 `model_bytes * ratio * 1.25 + 128MB`；限制 `n_ubatch <= 128` 并做 `"Hello"` warmup，失败捕获异常并安全释放回退 CPU。
  - **分块与流式**：按真实 `g_n_batch` 分块 prefill，返回 UTF-8 原始字节，自带 500 条 `system_clock` 环形日志。
- `CMakeLists.txt`：强制 Debug 模式 `-O3 -g`，默认 `QIBIANCI_ENABLE_VULKAN=ON`（NDK `glslc` + `third_party/vulkan-headers` + Windows `ziglang` 交叉工具链），提供 `-PqibianciCpuOnly` 与 `-PqibianciPrebuiltNative`。

---

## 7. 本地开发环境要求

| 工具 | 实测可用版本 | 关键注意事项 |
|---|---|---|
| Node.js / npm | Node `24.22.1` / npm `11.19.1` | Windows PowerShell 策略禁止直接运行 `.ps1`，**必须用 `npm.cmd` / `npx.cmd`** |
| JDK | Eclipse Temurin `21` | `JAVA_HOME` 指向 JDK 21 |
| Android SDK | `compileSdk 36` / `targetSdk 36` / `minSdk 24` / `build-tools 36.0.0` | 在 `android/local.properties` 配置 `sdk.dir`（禁止提交入库） |
| Android NDK & CMake | NDK `29.0.13113456` / CMake `3.31.6` | 必须与 `android/app/build.gradle` 匹配 |
| Gradle / AGP | Gradle `8.14.3` wrapper / AGP `8.13.0` | `android/gradle.properties` 含 `android.overridePathCheck=true` 勿删 |
| Python + Zig | Python 3 + `pip install ziglang` | Windows 编译 Vulkan `vulkan-shaders-gen` 必需 |

---

## 8. 项目安装、运行、测试与构建方法

```powershell
# 1. 克隆并安装依赖
git clone https://github.com/tan886/qibianci.git
Set-Location qibianci
npm.cmd ci

# 2. 运行前端全部单元测试（当前基线：40 文件 / 326 用例）
npm.cmd test

# 3. 生产构建前端并同步至 Capacitor Android 工程（新克隆必须先运行！）
npm.cmd run build
npx.cmd cap sync android
# 或合并命令：npm.cmd run sync:android

# 4. 配置本机 SDK 与调试签名（文件不入库）
#    - 创建 android/local.properties: sdk.dir=C\:\\Users\\<user>\\AppData\\Local\\Android\\Sdk
#    - 将备份的 qibianci-debug.keystore 复制到 android/app/qibianci-debug.keystore

# 5. 构建 Debug APK（默认含 Vulkan；加 -PqibianciCpuOnly 仅编 CPU）
Set-Location android
.\gradlew.bat assembleDebug
```

- **Android JVM 单元测试**：源码位于 `android/app/src/test/java/com/qibianci/app/`（`ModelOperationCoordinatorTest` 14 + `ModelErrorCodesTest` 3，共 17 个 `@Test`）；若本机 Gradle test worker 遇到 `ClassNotFoundException`，可按 `BUILD_GUIDE.md` 用 JDK + JUnit 4 jar 直接运行 `org.junit.runner.JUnitCore`。

---

## 9. APK 打包、签名及发布流程

1. **输出位置**：`android/app/build/outputs/apk/debug/app-debug.apk`。
2. **构建后强制校验**：
   ```powershell
   $bt = "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0"
   $apk = "android\app\build\outputs\apk\debug\app-debug.apk"
   Get-FileHash $apk -Algorithm SHA256
   & "$bt\aapt.exe" dump badging $apk | Select-String "^package:|sdkVersion|targetSdk|native-code"
   & "$bt\apksigner.bat" verify --print-certs $apk
   ```
3. **唯一调试签名与覆盖安装**：
   - `qibianci-debug.keystore` 永久保管在仓外 `qibianci-android-github-artifacts/signing/`，证书 SHA-256 必须为 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`。
   - 保持 `applicationId = "com.qibianci.app"` 与 `versionCode` 递增即可覆盖安装保留学习数据；**若未来改用正式 Release 签名，老用户必须先在 APP 内导出 ZIP 备份，再卸载重装并导入**。
4. **归档与在线发布（长期强制规范）**：
   - 将新 APK 归档至仓外 `artifacts/apk/qibianci-r11.2.x.apk`，同步更新仓内 `RELEASES/README.md` 与 `RELEASES/SHA256SUMS.txt`（APK 本身与签名私钥绝不提交进 Git 仓库）。
   - **每次更改完最新版本并构建出新 APK 后，必须同步创建并推送 `v<versionName>` Tag，并将最新 APK 与 `SHA256SUMS.txt` 发布到 GitHub Releases（`https://github.com/tan886/qibianci/releases`），Release 正文必须写出本次全部细节改动与包体 SHA-256**。
   - **在线历史全量归档**：`R9 (0.16.0)` 至 `R11.2.1 (0.19.1)` 归档于 Tag `archive-r9-to-r11.2.1`，`0.19.2` 至 `0.19.23` 各自拥有独立 Tag 与 Release（当前 `Latest` 为 `v0.19.23`）。

---

## 10. 已知问题与未完成任务

| 类别 | 详情 | 状态 |
|---|---|---|
| `0.19.23` 真机验收 | 词表双层紧凑布局与 `原序 / A–Z` + `résumé` 启动无损自愈 + 固定搭配考试用法优先与全场景预取（图 2 极简样式） | **已完成单元测试与构建签名校验，待真机实测** |
| 混合推理模式 | `0.19.3` 真机测试确认 CPU+GPU 混合模式在当前设备报错，CPU/GPU/自动正常 | 已暂搁置，重心回归背单词 |
| 系统 TTS 播完回调 | `SystemTtsPlugin.java` 未接 `UtteranceProgressListener`，朗读按钮状态瞬时跳回 | 未实现（P2-1） |
| 离线云端 TTS 降级 | 已配云密钥但在离线且无缓存时直接报错，未自动回退系统 TTS | 未实现（P2-2） |
| TTS 缓存容量管理 | `tts` 表无上限或按天数清理机制 | 未实现（P2-3） |
| NLP Chunk 体积 | `wink-eng-lite-web-model` 约 `3.81 MB`，Vite 构建提示大 chunk 警告 | 待优化（P3-2） |
| 正式 Release 配置 | `release` 构建类型缺独立签名与 R8 混淆规范 | 未实现（P3-3） |
| 根级历史文档去重 | 根目录大量旧 `R5*–R11*` 文件与 `docs/history/**` 内容重复 | 保留不动，待用户确认后决定是否清理（P3-1） |

---

## 11. 历史版本重要变化速览

- **R5 (`0.12.0 / vc12`)**：双轨词/句、七遍算法、百度 TTS、离线词典（DB v3）、ZIP/JSON 备份。
- **R6–R9 (`0.13.0–0.16.0 / vc13–16`)**：腾讯/系统 TTS（R6）、趋势统计（R7）、句子分析（R8）、`wink-nlp` 本地离线 NLP 与词义编辑（R9）。
- **R10 (`0.17.0 / vc17`)**：引入 `llama.cpp` 与 Qwen2.5-7B、AI 悬浮球与对话面板。
- **R11–R11.2.3 (`0.18.0–0.19.3 / vc18–23`)**：多模型目录与断点校验（R11-0）、R11.1（增量细节 **历史版本待确认**）、默认 Vulkan + `ModelOperationCoordinator`（R11.2）、JNI 异常捕获与显存预检（R11.2.1）、CPU 设备隔离与三端诊断中心（R11.2.2）、P1 诊断修复与真机常规验收（R11.2.3）。
- **R11.2.4–R11.2.11 (`0.19.4–0.19.11 / vc24–31`)**：记忆强度检测与统一难词本（`0.19.4`）、连对 2 次剔除 + 全场景撤回 + Haptics + 自动发音 + 多表合并 + 8 主题 + 10 项微交互（`0.19.5`）、UI Bug 修复 + 2×2 自测 + Liquid Glass（`0.19.6`）、酷安风底栏 + 4 场景堆叠划卡 + 视频同款自测微光 + 4 套音效（`0.19.7`）、未学习/空词库直删与加词 + 导入文件命名（`0.19.8`）、坚果云/WebDAV 每日自动全盘备份与固定回滚 + 首页底栏/趋势修复（`0.19.9`）、取消自测 30 秒倒计时+题量切换 + 离线词典单独云备份 + `v1/v2/v3` 签名配置（`0.19.10`）、难词本双向同步 + 词库/句库记忆 + 翻牌去倒翻 + 通知修复/自定义时间 + 自定义桌面图标 + 单库清空学习记录（`0.19.11`）。

- **R11.2.12–R11.2.23 (`0.19.12–0.19.23 / vc32–43`)**：原生 AlarmClock 提醒与设置抽屉（`0.19.12`）、全局 LIFO 返回栈（`0.19.13`）、免计划难词与第 2 遍错词优先（`0.19.14`）、真洗牌分份（`0.19.15`）、自动发音修复与设置秒开（`0.19.16`）、新拟态底栏与拖拽初版（`0.19.17`）、Portal 零偏移拖拽与酷安 WebGL 液态玻璃底栏（`0.19.18`）、双页 ViewPager 与底栏同源弹簧滑行（`0.19.19`）、难词三阶过渡 + 5s/犹豫判定 + 易混词防串 + 专升本/四级离线考频分份（`0.19.20`）、易混词精度收紧 + 简化 3 按钮栏（`0.19.21`）、修复翻牌易混词点击发音 + 方案 A 固定搭配系统（`0.19.22`）、词表双层紧凑布局 + 重音拉丁字母全链路与自愈 + 固定搭配考试用法优先与预取（`0.19.23`）。

---

## 12. 下一阶段开发计划（引自 `TODO.md`）

1. **P0（最高优先）**：手机安装 `qibianci-r11.2.23.apk` 实测词表双层全宽紧凑布局、`résumé` 自动无损修复与发音、以及固定搭配考试用法优先（`be aware of` / `prohibit sb. from doing sth.` / `hold a conference`）与翻牌直出 + 预取体验。
2. **P2（TTS 与体验）**：接入 `SystemTtsPlugin` 播完回调、离线未缓存自动降级系统 TTS、TTS 缓存清理、Android 13–15 通知与前台保活核验。
3. **P3（工程与发布）**：按用户确认整理根级重复历史 `.md`、优化 NLP 模型加载分包、规范 Release 正式签名流程。

---

## 13. 更换 AI 开发工具后的接手步骤（标准启动清单）

新接手的 AI 在修改任何一行代码前，请按顺序执行以下 6 步：

1. **建立上下文与红线意识**：先通读本文件 **`PROJECT_HANDOVER.md`**，再读 **`AGENTS.md`**（保护红线）、**`VERSION_HISTORY.md`** 与 **`KNOWN_ISSUES.md`**。
2. **核查本地与远程 Git 状态**：运行 `git status -sb` 与 `git log -5 --oneline`，确认工作区干净且位于最新 `main`。
3. **跑通零改动基线校验**：运行 `npm.cmd ci` → `npm.cmd test`（确认 `52 / 395` 通过）→ `npm.cmd run build`，切勿未验证先改代码。
4. **明确绝对禁忌**：
   - 不得重写工程、不得更改 `com.qibianci.app` 与调试签名、不得破坏性修改 IndexedDB `qibianci` v3。
   - 不得将单元测试通过说成真机验证通过；不得伪造 Vulkan/模型性能数据。
   - 不得把 `.keystore`、`local.properties`、`.apk`、`.gguf` 或 API 密钥写入代码/文档并提交 Git。
5. **实施最小必要修改与验证**：修改前先看 `src/` / `android/` 实际代码；改完后补齐单元测试并跑全量 `npm.cmd test`；涉及原生或发版时同步更新 3 处版本号并构建校验 APK。
6. **同步文档、推送源码并发布 GitHub Releases**：按 `GITHUB_WORKFLOW.md` 完成敏感信息扫描后提交，同步更新 `README.md`、`VERSION_HISTORY.md`、`FEATURE_STATUS.md`、`PROJECT_HANDOVER.md`、`RELEASES/README.md` 并推送 `origin main`；**只要构建了新版本 APK，必须同步创建 `v<versionName>` Tag 并将最新 APK、校验文本与全部细节改动上传至 GitHub Releases**。
