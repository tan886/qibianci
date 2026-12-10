# 七遍词已知问题与技术债清单（基于 0.19.2 / R11.2.2 源码审计）

> 本清单严格区分：**阻塞级真机未验证项**、**本次源码逐行审计新发现的缺陷/隐患**、**环境/兼容与文档冲突**。

---

## 一、阻塞级：真机测试结论全面缺失

R11.2.2 针对四模式聊天的修复目前仅通过了**源码核对 + 前端 Vitest（32/277）+ JVM JUnit（13/13）**，本机无连接的 Android 真机（目标设备 OnePlus Ace 5 / Android 15 / Adreno 750）或运行中的模拟器，以下场景全部**未验证**：

1. **CPU 模式真实对话**：显式 `{CPU, NULL}` 设备列表后，在真机能否正常首 token 输出并完成多轮对话。
2. **GPU（Vulkan）模式真实对话**：Adreno 750 真实加载及 warmup 时驱动层的实际表现；若失败，Java/JS 侧记录到的真实 `vk::SystemError` 错误文本仍未知。
3. **自动模式与混合模式**：自动模式真实选型结果与推理一致性；`1..nLayers-1` 混合卸载在真机是否仍触发 `GGML_ABORT` 或内存不足闪退。
4. **高频切换与长时稳定性**：连续切换模型/模式 20 次是否发生内存泄漏；7B 模型在 7.0 GiB 安全线以上真机运行 30 分钟的稳定性、发热与降频情况。
5. **交互与系统能力**：停止生成中断响应、诊断日志系统分享导出、每日 20:00 本地通知在 Android 13–15 权限与电池优化下的触发、同签名覆盖安装后的 IndexedDB 数据连续性、三端 TTS 真机播放。

> **结论边界**：拿到真机导出日志前，禁止宣称“聊天已恢复”或“Vulkan 已可用”。

---

## 二、本次源码审计定位的具体代码缺陷与技术债

### 2.1 中等风险（建议在 P1 阶段优先修复）

1. **`backend_info_json()` 固定栈缓冲区截断风险**
   - **位置**：`android/app/src/main/cpp/qibianci_llm.cpp:350-367` 与 `LocalLlmPlugin.java:227,245`
   - **问题**：C++ 使用 `char head[1024]` 拼接整个后端状态 JSON，其中包含完整 `devices` 数组与可能含有 `e.what()` 异常文本的中文 `gpuFallbackReason`。若总长超过 1023 字节，`snprintf` 截断尾部导致 JSON 语法损坏，Java 侧 `new JSONObject(raw)` 抛 `JSONException` 后静默退回 `{}`，诊断信息丢失。
   - **建议**：改用 `std::string` 动态拼接，不再使用固定 `1024` 字节缓冲区。

2. **Native 环形日志时间戳基准错位**
   - **位置**：`android/app/src/main/cpp/qibianci_llm.cpp:59-61` 与 `src/ui/diagnosticsPage.js:33-41`
   - **问题**：C++ 侧 `native_log` 使用 `std::chrono::steady_clock::now()`（系统开机单调毫秒数），前端 `ingestNativeLogs()` 直接将 `line.ms` 当作 `timestamp`（Unix 毫秒时间戳）传入 `logEvent()`。导出的诊断日志中 Native 日志会显示为 1970 年时间戳，与 JS/Java 日志时序错乱。
   - **建议**：C++ 侧改用 `std::chrono::system_clock::now()` 获取毫秒时间戳，并在前端补充合理性校验。

3. **诊断页「重新测试」未包裹 Qwen2.5 ChatML Prompt 模板**
   - **位置**：`src/ui/diagnosticsPage.js:221-232`（对比 `src/core/aiPrompt.js:115-141`）
   - **问题**：`runTest()` 直接向 `generateWithLocalModel` 发送裸字符串 `'请用一句中文解释 apple 的意思。'`，未用 `<|im_start|>user\n...<|im_end|>\n<|im_start|>assistant\n` 包裹，会导致 Qwen2.5-Instruct 触发无约束基座续写而非指令问答。
   - **建议**：复用 `buildPrompt` 或封装最小的 ChatML 测试模板。

4. **已加载模型处于 `READY` 时阻塞其他模型的下载/导入/校验/删除**
   - **位置**：`android/app/src/main/java/com/qibianci/app/ModelOperationCoordinator.java:129-136, 189-217`
   - **问题**：`beginVerify`、`beginDelete`、`beginDownload`、`beginImport` 均强行要求 `state == ModelOperationState.IDLE`。当用户已经加载完一个模型（处于 `READY`）并打开模型中心准备下载/导入/删除另一个未加载模型时，操作会被 `BUSY` 拒绝；且第 194 行 `modelId.equals(loadedModelId)` 的检查因第 191 行拦截而在逻辑上不可达。
   - **建议**：评估在 `READY`（非 `GENERATING`/`LOADING`/`UNLOADING`）状态允许针对**非当前已加载模型**执行下载/导入/校验/删除操作（仅禁止删除 `loadedModelId` 自身）。

### 2.2 低/中风险（建议在 P1–P2 阶段改进）

5. **诊断日志导出 `Share.share` 参数不统一且未删除 Cache 临时文件**
   - **位置**：`src/ui/diagnosticsPage.js:198-205`（对比 `src/platform/backup.js:69-82`）
   - **问题**：日志导出调用 `Share.share({ title, url: res.uri, dialogTitle })` 而非 `@capacitor/share` v8 本地文件分享规范使用的 `files: [res.uri]`，且分享完成后未像 `backup.js` 那样在 `finally` 中删除 `Directory.Cache` 下的临时文件。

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
3. **PowerShell 执行策略与 Gradle 测试**：本机 PowerShell 禁止直接执行 `npm.ps1`（须改用 `npm.cmd` 或 `cmd /c npm`）；`gradle testDebugUnitTest` 历史上在部分环境曾出现 test worker `ClassNotFoundException`，可改用直接 `javac` + `java org.junit.runner.JUnitCore` 运行 JVM 单测（本次已验证 13/13 通过）。
4. **文档冲突与纠正记录**：
   - **同步资源入库表述冲突**：`GITHUB_SETUP.md:57` 称保留了 `android/app/src/main/assets/public/` 以保证克隆后直接构建；但实测 `android/.gitignore:93-101` 排除了 `assets/public`、`capacitor.config.json`、`capacitor.plugins.json`、`res/xml/config.xml` 和 `capacitor-cordova-android-plugins`。**事实行为**：新克隆后必须运行 `npm.cmd ci` 和 `npm.cmd run sync:android` 重新生成上述文件，才能运行 Gradle 构建。
   - **GitHub 仓库名称与可见性差异**：`ANTIGRAVITY_IMPORT.md` 与 `GITHUB_SETUP.md` 均假设仓库名为 `qibianci-android` 且为 **Private**；实际当前托管仓库为 `https://github.com/tan886/qibianci`，且截至审计时刻线上可见性仍为 **Public**。
   - **旧文档测试数过时**：`R11.2已知问题与未验证清单.md` 写前端 30 文件 / 260 用例，当前实际已增至 **32 文件 / 277 用例**（全部通过）。
