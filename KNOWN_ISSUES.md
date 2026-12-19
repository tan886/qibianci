# 七遍词已知问题与技术债清单（基于 0.19.8 / R11.2.8 源码与实测审计）

> 本清单严格区分：**真机实测与待验证边界**、**源码定位的缺陷/技术债**、**环境/兼容与文档口径**。

---

## 一、真机验证进度与未验证项

1. **`0.19.3 (vc23)` 真机阶段性反馈（OnePlus Ace 5）**：
   - 用户已完成 `0.19.3` 安装实测，常规背词学习功能及本地 AI 的 CPU / GPU / 自动模式工作正常；
   - **已知限制**：**CPU+GPU 混合推理模式在当前设备已知存在兼容性报错**，用户已决定暂搁置混合模式折腾，后续开发重心回归背单词核心功能体验。
2. **`0.19.5` 实机反馈的 4 项 UI 问题（已于 `0.19.6 / 68464ec` 修复并附单测，待真机复测）**：
   - 首页点击「我的词库 ▾」无反应（已修复 `openBankSwitcher()` 缺失 `bankWord`）；
   - 首页总掌握度长期显示 `0%`（已修复 `renderHome()` 改读 `data.stats.totalPercent`）；
   - 液态玻璃主题底部 `.home-tabs` 居中偏移错位（已修复）；
   - 18 处写死默认紫色导致切换主题配色割裂（已全量替换，并通过 `tests/upgrade-0196.test.js` CSS 审计）。
3. **当前版本 `0.19.8 (vc28)` 待真机验证清单**：
   - `0.19.8` 词库管理与导入修复：未学习/无计划词库与清空后的空词库直接删库（首页设置弹窗、`openBankSwitcher` 列表右侧按钮、空词表引导页）、空词库重新手动加词、以及导入文件（如 `lesson1.txt`）自动取文件名作默认可编辑词库名；
   - `0.19.7` 酷安同款满帧 GPU 透视玻璃底栏（`liquidGlass.js` + `home.js` 常驻壳层）在 Android 系统 WebView 下的拖动顺滑度与放大清晰度；
   - 学习（`study.js`）、复习（`reviewPage.js`）、速刷（`quickbrush.js`）、记忆检测（`memoryCheck.js`）完整大小堆叠卡、未翻牌防误划、翻牌后左右滑卡与按钮划走动画；
   - 自测下半屏 2×2 大拇指方块、紧贴对勾 8 射线微光爆闪与答错继续辨析，以及 4 套离线反馈音效真机音质；
   - 每日 20:00 本地通知在 Android 13–15 权限与电池优化下的触发、同签名覆盖升级后的数据连续性、三端 TTS 真机播放。

> **结论边界**：未经真机安装 `qibianci-r11.2.8.apk` 实测前，新增 UI/交互/音效与词库导入修复仅标注为「已提交，待真机验证」。

---

## 二、本次源码审计定位的具体代码缺陷与技术债

### 2.1 中等风险（建议在 P1 阶段优先修复）

1. **`backend_info_json()` 固定栈缓冲区截断风险**（**已于 P1-1 代码修复，待真机验证**）
   - **位置**：`android/app/src/main/cpp/qibianci_llm.cpp`、`LocalLlmPlugin.java`
   - **原问题**：C++ 使用 `char head[1024]` 拼接整个后端状态 JSON，超长截断导致 JSON 损坏；已改用 `std::string` 动态拼接（含 `nativeLastErrorDetail`）。

2. **Native 环形日志时间戳基准错位**（**已于 P1-2 代码修复，待真机验证**）
   - **位置**：`android/app/src/main/cpp/qibianci_llm.cpp` 与 `src/ui/diagnosticsPage.js`
   - **原问题**：C++ 侧 `native_log` 曾使用 `steady_clock::now()`，已改为 `system_clock::now()`，并在前端新增 `normalizeNativeTimestamp()` 兜底兼容。

3. **诊断页「重新测试」未包裹 Qwen2.5 ChatML Prompt 模板**（**已于 P1-3 代码修复，待真机验证**）
   - **位置**：`src/ui/diagnosticsPage.js`
   - **原问题**：`runTest()` 曾直接发送裸文本，已改为 `buildDiagnosticTestPrompt()` 调用 `buildPrompt` 生成 ChatML 模板。

4. **已加载模型处于 `READY` 时阻塞其他模型的下载/导入/校验/删除**（**已于 P1-4 代码修复，JUnit 17/17 通过**）
   - **位置**：`ModelOperationCoordinator.java`、`ModelOperationState.java`、`LocalLlmPlugin.java`、`ModelStateReader.java`
   - **原问题**：文件管理曾硬性要求 `IDLE`；现允许在 `READY` 状态对**非当前已加载模型**执行下载/导入/校验/删除并自动恢复 `READY`。

### 2.2 低/中风险（建议在 P2 阶段改进）

5. **诊断日志导出 `Share.share` 参数不统一且未删除 Cache 临时文件**（**已于 P1-3 代码修复，待真机验证**）
   - **位置**：`src/ui/diagnosticsPage.js`
   - **原问题**：已改为 `Share.share({ files: [res.uri] })` 并在 `finally` 中调用 `Filesystem.deleteFile` 清理缓存。

6. **Android 系统 TTS `speak()` 入队即返回，无播完事件同步**
   - **位置**：`android/app/src/main/java/com/qibianci/app/SystemTtsPlugin.java:224-235` 与 `src/ui/study.js:197-218`、`src/ui/reviewPage.js:248-270`
   - **问题**：`tts.speak(..., QUEUE_FLUSH, null, utteranceId)` 立即 `call.resolve()`，未通过 `UtteranceProgressListener` 等待播完。导致句子学习/复习页在使用系统本地语音时，「停止朗读」状态刚切换就立刻恢复为「朗读英文」，用户无法正常点击停止。

7. **已配云端密钥但离线遇到未缓存音频时，不回退系统本地 TTS**
   - **位置**：`src/platform/tts/engine.js:334-346`
   - **问题**：未填写百度/腾讯密钥时会自动按用户语速/音调回退 `speakSystem()`；但一旦填写了密钥，若在离线环境下点读未缓存的词句，直接返回 `offline` 错误，没有降级到系统本地语音。

### 2.3 低风险技术债

8. **TTS 音频缓存无容量上限与 LRU 自动清理**：`src/data/ttsCache.js` 中 `tts` 表无限增长，仅能手动触发清理。
9. **前端首包/NLP chunk 体积偏大**：`vite build` 输出 `wink-eng-lite-web-model` chunk 约 `3,807.42 kB`（gzip `1,023.39 kB`）；尽管 `engine.js` 已用动态 `import()`，但 `study.js` / `reviewPage.js` 相关静态引用链需进一步检查打包分离效果。
10. **Android `release` 构建类型未配正式签名与压缩**：`android/app/build.gradle:67-70` 中 `minifyEnabled false` 且无 `release` 专属 `signingConfig`。
11. **根级 49 份历史 `.md` 与 `docs/history/**` 字节级完全重复**：已通过 SHA-256 证实根目录 55 个 `.md` 中有 49 个与 `docs/history/**` 完全重复，后续经用户确认可清理根级副本。

---

## 三、系统兼容、构建环境与文档冲突记录

1. **Android 7.x（API 24/25）Vulkan 符号兼容边界**：`CMakeLists.txt:66-74` 选用了 NDK 最高 API 目录（API 36）的 `libvulkan.so` 存根以保证 Vulkan 1.1+ 符号在链接期可用；低版本设备若缺少对应符号，`System.loadLibrary("qibianci_llm")` 可能失败（APP 其余学习功能正常，仅本地 AI 不可用；目标机 Android 15 不受影响）。
2. **NDK 29 `glslc` 扩展限制**：部分高级 shader 扩展（cooperative_matrix、integer_dot_product 等）会告警跳过，属预期行为。
3. **PowerShell 执行策略与 Gradle 测试**：本机 PowerShell 禁止直接执行 `npm.ps1`（须改用 `npm.cmd` 或 `cmd /c npm`）；`gradle testDebugUnitTest` 历史上在部分环境曾出现 test worker `ClassNotFoundException`，可改用直接 `javac` + `java org.junit.runner.JUnitCore` 运行 JVM 单测（当前共 17 个 `@Test` 用例）。
4. **文档冲突与纠正记录（已于 2026-12-17 全面同步至 `0.19.6 / vc26`）**：
   - **同步资源入库表述冲突**：`GITHUB_SETUP.md:57` 称保留了 `android/app/src/main/assets/public/` 以保证克隆后直接构建；但实测 `android/.gitignore:93-101` 排除了 `assets/public`、`capacitor.config.json`、`capacitor.plugins.json`、`res/xml/config.xml` 和 `capacitor-cordova-android-plugins`。**事实行为**：新克隆后必须运行 `npm.cmd ci` 和 `npm.cmd run sync:android` 重新生成上述文件，才能运行 Gradle 构建。
   - **GitHub 仓库名称与可见性差异**：早期 `ANTIGRAVITY_IMPORT.md` 与 `GITHUB_SETUP.md` 均假设仓库名为 `qibianci-android` 且记录过 `public` 风险；实际当前托管仓库为 `https://github.com/tan886/qibianci`，**已由用户确认设为 Private**。
   - **测试数与版本号同步**：当前前端 Vitest 基线已由 R11.2.2 的 `32 文件 / 277 用例` 增长至 **`36 文件 / 302 用例`**，Java JVM 单测为 **`17 用例`**，当前版本为 **`0.19.7 / versionCode 27`**（详见 `DOCUMENTATION_AUDIT.md`）。
