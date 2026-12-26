# 七遍词已知问题与技术状态清单（基于 `0.19.23` / `R11.2.23` / `vc43` 审计）

> **审计日期**：`2026-12-26`｜**代码基线**：`main` `3bee08d`（Tag `v0.19.23` / `versionCode 43`）｜**发布审计**：见 [`RELEASE_POST_BACKFILL_AUDIT.md`](RELEASE_POST_BACKFILL_AUDIT.md) 与 [`FINAL_RELEASE_AUDIT.md`](FINAL_RELEASE_AUDIT.md)。
> 本清单严格区分：**已确认（源码 / 自动化 / 线上 API）**、**真机实测与待验证边界**、**已知局限与技术债**、**文档冲突记录**。

---

## 一、当前技术状态总览（`v0.19.23 / vc43`）

| 维度 | 当前实测状态 | 依据与边界 |
|---|---|---|
| **版本号三处同步** | ✅ 一致：`0.19.23` / `versionCode 43` | `package.json:4`、`android/app/build.gradle:44-45`、`src/ui/diagnosticsPage.js:13` |
| **签名方案（Signing）** | ✅ `debug` 显式配置 **`v1 + v2 + v3`**；全系列同证书<br>⚠️ `release` 无独立 `signingConfig` | `android/app/build.gradle:29-38` 使用仓外 `qibianci-debug.keystore`（`enableV1Signing = true`、`enableV2Signing = true`、`enableV3Signing = true`），全系列证书 SHA-256 为 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`；`v0.19.10`–`v0.19.23` 发布说明记录 `apksigner` 实测 `v2+v3` 通过 |
| **R8 压缩与混淆** | ❌ **未启用** | `android/app/build.gradle:70-73` 中 `release` 构建类型配置 `minifyEnabled false`，且当前全部发布 APK 均通过 `assembleDebug` 构建 |
| **Mixed CPU+GPU（`hybrid` 模式）兼容性** | ⚠️ **存在已知设备兼容性报错，暂搁置** | 源码已在 `src/platform/llm/backendPolicy.js`（`id: 'hybrid'`）、`LocalLlmPlugin.java` 与 `qibianci_llm.cpp` 实现四模式策略、层数上限 `nLayers - 1`、显存预检与 CPU 显式 `{CPU, NULL}` 隔离；但 OnePlus Ace 5（Adreno 750）在 `0.19.3` 实测混合模式报错，具体 `vk::SystemError` 文本日志尚未捕获 |
| **真机验证状态** | ⏳ **`v0.19.23 (vc43)` 待真机实测** | 历史实测反馈：`0.19.3`（OnePlus Ace 5：常规学习与 CPU/GPU/自动 AI 正常，混合模式报错）、`0.19.5`（4 项 UI 问题已于 `0.19.6` 修复）、`0.19.9`（Via 覆盖安装 + 坚果云配置完成）、`0.19.20`（实机截图反馈已于 `0.19.21` 精修）。`v0.19.23` 已通过 Vitest **52 文件 / 395 用例**、Android 项目 JUnit **17 用例**（另含模板 `ExampleUnitTest` 1 用例）、Vite `220` 模块、Gradle `assembleDebug`（47s）、`apksigner v2+v3` 与 `aapt` 校验，**尚未记录真机安装 `qibianci-r11.2.23.apk` 后的实测报告** |
| **GitHub 仓库可见性** | **Public**（`private: false`） | `2026-12-25/26` 实时 GitHub API 实测确认；纠正旧版文档记载早期 Private 的过时表述 |

---

## 二、真机验证进度与 `v0.19.23` 待验证清单

1. **历史阶段性真机反馈（非正式完整测试报告，属 C 级线索）**：
   - `0.19.3 (vc23)`：OnePlus Ace 5 常规背词学习与本地 AI CPU / GPU / 自动模式工作正常；**CPU+GPU 混合推理模式存在兼容性报错，已暂搁置**。
   - `0.19.5 (vc25)`：4 项 UI 问题已在 `0.19.6 (bf66189)` 修复并附单测（词库弹窗点击无反应、总掌握度 `0%`、液态玻璃底栏错位、18 处紫色泄漏）。
   - `0.19.9 (vc29)`：已通过手机 Via 浏览器覆盖安装并完成坚果云账号配置。
   - `0.19.20 (vc40)`：实机截图反馈的易混词误报、`.mc-diff-hl` 断词、手动犹豫按钮冗余与超时底注冲突已于 `0.19.21 (2334a63)` 精修。
2. **当前版本 `0.19.23 (vc43)` 累计待真机重点实测项**：
   - `0.19.23`：词表上下双层紧凑布局与 `原序 / A–Z` 排序、`résumé` 等重音词无损自愈（`repairBrokenAccentedWords`）与发音、考试用法型固定搭配排序与自然点读、翻牌直出 `[搭配] ... [+ 更多]` 与后 3 词预取；
   - `0.19.22`：学习/复习页翻牌后易混词与固定搭配点击发音、一键批量导入搭配（内置 + 有道联网）；
   - `0.19.20–0.19.21`：难词三阶过渡（`难词 → 观察中 12h/72h/168h → 已毕业`）、5s 独立限时与 >70% 犹豫自动判定、易混词精度与下划线不断词；
   - `0.19.16–0.19.19`：WebGL 液态玻璃底栏与双页 ViewPager 1:1 弹簧联动、Portal 零偏移拖拽排序、自动发音/重置修复；
   - `0.19.12–0.19.15`：原生 `AlarmManager.setAlarmClock` 每日提醒（1 分钟锁屏测试与次日唤醒）、全局侧边返回手势栈、未分份难词直达、分份弹窗「打乱词顺序」真洗牌开关；
   - `0.19.10–0.19.11`：自测取消 30s 倒计时与离线词典独立云备份、难词本双向同步、自定义桌面图标、单库清空记录。

> **结论边界**：未经真机安装 `qibianci-r11.2.23.apk` 并回传实测结果前，上述改动均严格标记为「已发布 / 自动化通过，待真机实测」。

---

## 三、历史已知问题在 `v0.19.23` 源码中的逐项核实

### 3.1 已在源码修复（待真机复验）

1. **`backend_info_json()` 固定栈缓冲区截断风险（P1-1）**：`android/app/src/main/cpp/qibianci_llm.cpp` 已改用 `std::string` 动态拼接（含 `nativeLastErrorDetail`），待真机导出诊断日志复验。
2. **Native 环形日志时间戳基准错位（P1-2）**：C++ `native_log` 已改为 `system_clock::now()` 并在 `src/ui/diagnosticsPage.js` 增加 `normalizeNativeTimestamp()` 兜底，待真机日志复验。
3. **诊断页「重新测试」未包裹 Qwen2.5 ChatML 模板 & `Share.share` 清理（P1-3）**：`src/ui/diagnosticsPage.js` 已改用 `buildDiagnosticTestPrompt()` 及 `Share.share({ files: [res.uri] })` + `finally` 删除缓存，待真机复验。
4. **`READY` 状态阻塞其他模型文件管理（P1-4）**：`ModelOperationCoordinator.java` 等已允许在 `READY` 状态管理非当前已加载模型并自动恢复 `READY`（Android 项目 JUnit **17/17** 覆盖）。

### 3.2 在 `v0.19.23` 源码中【仍然存在】的问题与技术债

5. **Android 系统 TTS `speak()` 入队即返回，无播完事件同步**（**仍存在**）
   - **位置**：`android/app/src/main/java/com/qibianci/app/SystemTtsPlugin.java:225-234`
   - **核实结果**：`tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId)` 后立即调用 `call.resolve(result)`，未接入 `UtteranceProgressListener` 等待播完。使用系统本地语音朗读句子时，停止状态仍无法准确同步。

6. **已配云端密钥但离线遇到未缓存音频时，不回退系统本地 TTS**（**仍存在**）
   - **位置**：`src/platform/tts/engine.js:339-346`
   - **核实结果**：未配置云端密钥时会回退 `speakSystem()`；但已配置密钥后，联网下载失败（含离线）时直接返回 `{ ok: false, message, code, provider }`，未降级到系统本地语音。

7. **TTS 音频缓存无容量上限与 LRU 自动清理**（**仍存在**）
   - **位置**：`src/data/ttsCache.js`
   - **核实结果**：仍仅维护 `count` / `bytes` 统计与手动清理，无上限阈值与 LRU 自动淘汰逻辑。

8. **NLP 动态 chunk 体积偏大（约 3.8 MB）**（**待实机测量/按需优化**）
   - **位置**：`src/nlp/engine.js:13-15`
   - **核实结果**：已采用动态 `import('wink-nlp')` 与 `import('wink-eng-lite-web-model')`，避免首屏直接阻塞；但打包后 `wink-eng-lite-web-model` 约 3.8 MB，真机首次解析延迟仍待实测。

9. **Android `release` 构建类型未启用 R8 且无正式 `signingConfig`**（**仍存在**）
   - **位置**：`android/app/build.gradle:70-73`
   - **核实结果**：`minifyEnabled false`，无 `release` 专属 `signingConfig`；当前发布包均为 `assembleDebug`。

10. **根目录冗余历史 `.md` 副本**（**仍存在**）
    - **核实结果**：`2026-12-26` 实测根目录共有 `69` 个 `.md` 文件，其中 **`48` 个**与 `docs/history/**` 内归档文件字节级完全重复。清理前需用户明确确认。

11. **Android 7.x（API 24/25）Vulkan 符号兼容边界**（**仍存在**）
    - **位置**：`android/app/src/main/cpp/CMakeLists.txt:64-74`
    - **核实结果**：仍选用 NDK 最高 API 目录（API 36）的 `libvulkan.so` 存根以保证 Vulkan 1.1+ 符号在链接期可用；低版本设备若缺少对应符号，可能导致 `System.loadLibrary("qibianci_llm")` 失败（其余背词功能不受影响；目标机 Android 15 不受影响）。

---

## 四、构建环境限制与文档滞后记录

1. **NDK 29 `glslc` 扩展限制**：部分高级 shader 扩展告警跳过属预期行为。
2. **`third_party/llama.cpp` 无 `.git`**：只能确认 CMake 版本号 `1.1.0` / `ggml 1.1.1`，无法确认上游精确 commit。
3. **文档滞后与口径纠正（截至 `2026-12-26`）**：
   - **GitHub 可见性**：旧版 `KNOWN_ISSUES.md:77` 记载为 Private；实时 API 实测当前为 **Public**（`private: false`）。
   - **规则文件滞后**：`AGENTS.md:9` 仍写 `0.19.15 / versionCode 35`（遵守规则，本次未修改 `AGENTS.md`，仅在此登记冲突）。
   - **交接文件滞后**：`docs/handoff/CURRENT_ISSUES.md` 仍停留在 `0.19.15` / `0.19.7` 阶段表述，后续可按需同步。
   - **同步资源说明**：`android/.gitignore` 排除了 `assets/public`、`capacitor.config.json` 等同步产物，新克隆后须执行 `npm.cmd ci && npm.cmd run sync:android` 再构建 Android。
   - **测试数基线同步**：前端 Vitest 为 **`52` 文件 / `395` 用例**；Android `android/app/src/test/java/` 共有 **`18`** 个 `@Test`（项目业务测试 `ModelOperationCoordinatorTest` 14 + `ModelErrorCodesTest` 3 = **`17`** 个，另含 Capacitor 默认模板 `ExampleUnitTest` 1 个）。
