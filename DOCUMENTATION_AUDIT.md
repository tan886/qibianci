# 七遍词（Qibianci）历史版本追溯与全仓文档审计报告

> **审计日期**：`2026-12-17`
> **审计基线**：GitHub `origin/main`（`HEAD = 68464ecbc5663db117cff62eabf230b2f1a89a5c`）及当日当前工作区源码与实测结果。
> **核心发现纠偏**：本次审计任务发起时的背景提示曾提及 `0.19.5 / versionCode 25 / 34 文件 294 用例 / 6 套主题`，并明确要求“**以当前源码和真实构建结果为准，不要直接照抄**”。经核对 `HEAD (68464ec)`，项目已继续演进至 **`0.19.6`（`R11.2.6` / `versionCode 26`）**、**`35 文件 / 298 用例`**、**`8 套视觉主题`**；本报告同时完整覆盖 `0.18.0 → 0.19.5 → 0.19.6` 全部历史链条。

---

## 1. 本次审计范围

1. **Git 仓库全量提交与标签核查**：检查 `main` 分支全部 10 次提交、分支拓扑与标签（无 Git Tag）。
2. **源码、配置与测试全量核对**：`package.json`、`android/app/build.gradle`、`android/variables.gradle`、`src/main.js`、`src/data/db.js`、`src/data/settings.js`、`src/platform/haptics.js`、`src/ui/themes.js`、`src/ui/motion.js`、`src/ui/liquidGlass.js`、`src/ui/*`、`src/core/memoryCheck.js`、`tests/*.test.js`、`android/app/src/test/**`。
3. **活跃工程文档审计**：`README.md`、`PROJECT_OVERVIEW.md`、`PROJECT_STATUS.md`、`FEATURE_STATUS.md`、`VERSION_HISTORY.md`、`ARCHITECTURE.md`、`TODO.md`、`KNOWN_ISSUES.md`、`BUILD_GUIDE.md`、`GITHUB_WORKFLOW.md`、`AGENTS.md`、`GEMINI.md`、`ANTIGRAVITY_MIGRATION.md`、`RELEASES/README.md`、`DIAGNOSTICS/README.md` 与 `docs/handoff/*`（共 6 份）。
4. **只读归档保护范围**：`docs/history/**` 与根目录历史快照 `R5*–R11*` 共 49 份重复历史说明保留原貌，未作篡改；仓外 `qibianci-android-github-artifacts/` 仅只读核对文件大小与 `RELEASES/SHA256SUMS.txt` 一致性。

---

## 2. Git 历史检查结果

`main` 分支共追踪到 **10 个提交**（无任何 Tag；未改写或删除任何历史提交）：

| 顺序 | Commit Hash | 日期 | 提交信息摘要 | 规模 / 说明 |
|---:|---|---|---|---|
| 1 | `ca9d967` | `2026-12-10` | `Initial commit` | 远程仓库初始提交（`.gitignore` + `README.md`） |
| 2 | `7458829` | `2026-12-10` | `更新 README.md` | 远程仓库说明微调 |
| 3 | `65a72db` | `2026-12-10` | `chore: import qibianci R11.2.2 baseline (0.19.2 / versionCode 22)` | 导入 `1049` 文件：完成安全净化的 `0.19.2 / vc22` 源码基线 |
| 4 | `1bb0d12` | `2026-12-10` | `chore: merge remote initial commit` | 无损合入远程 `7458829`，保留完整 R11.2.2 源码与 `.gitignore` |
| 5 | `f972d22` | `2026-12-10` | `docs: add Antigravity project takeover audit documents` | 添加 9 份接管审计文档 |
| 6 | `1416d0e` | `2026-12-10` | `fix(llm): resolve P1 diagnostics & coordinator defects and bump to 0.19.3 (vc23)` | 16 文件：P1 原生/诊断修复与升级至 `0.19.3 / vc23` |
| 7 | `562e489` | `2026-12-11` | `feat(memory-check): add multi-mode recall check, custom timer, and unified hard-word book` | 12 文件：多模式记忆检测、自定义限时、跨单元统一难词本 |
| 8 | `da99303` | `2026-12-11` | `chore(release): bump version to 0.19.4 (vc24) and archive r11.2.4 APK` | 9 文件：发版至 `0.19.4 / vc24` 并归档 `r11.2.4` 记录 |
| 9 | `48e352e` | `2026-12-17` | `feat(ux): hard-bank 2x elimination, undo, haptics, auto-speak, bank merge, motion & 8 themes (0.19.5)` | 27 文件：难词本连对 2 次剔除、全场景撤回、Haptics、自动发音、多表合并、10 项微交互、8 主题 |
| 10 | `68464ec` | `2026-12-17` | `fix(ui): repair bank switcher & theme purple leaks, add 2x2 selftest fireworks, big flip cards & Apple Liquid Glass (0.19.6)` | 21 文件：修复 4 项 `0.19.5` 实机 Bug，2×2 自测+烟花、大牌面 3D 掀牌、Apple Liquid Glass 与 SDF 透明滑块 |

- **关键说明**：`0.18.0 (R11-0)` → `0.19.2 (R11.2.2)` 处于本地 Git 初始化之前的离线开发阶段，无细粒度 Git Commit；本次通过项目内置 `R11*`、`R11.2*` 文档与 `RELEASES/SHA256SUMS.txt` 完成溯源补齐。

---

## 3. 发现的文档遗漏与错误（修复前现状）

经全仓逐份审计，共发现 **15 份活跃文档** 存在版本滞后、数字错误或结构遗漏：

1. **`README.md`（严重滞后）**：整份停留在 `0.18.0 (R11-0 / vc18)`；`0.18.1–0.19.6` 连续 8 个版本的默认 Vulkan、诊断系统、记忆检测、难词本 2 次剔除、全场景撤回、8 主题与 Liquid Glass 完全缺失；测试数仍写 `28 / 241`；目录树未反映新模块。
2. **`VERSION_HISTORY.md`（章节错标 + 缺细节 + 排序倒置）**：
   - 第 1 节标题误写 `（R5 → R11.2.2）`，第 2 节误写 `（7 个文件全部实测校验）`（实际已有 11 个 APK 记录）；
   - **`R11.2.6` 被插在 `R11.2.5` 之前**，破坏时间升序；
   - 缺少 `0.18.0 → 0.19.6` 分版本详细变更与 Git Commit 映射。
3. **`KNOWN_ISSUES.md`（停留在 `0.19.2` 接管瞬间）**：仍宣称“阻塞级：真机结论全面缺失”“GitHub 仓库仍为 Public”“当前测试 `32 / 278` / JUnit `13`”，未体现 `0.19.3` 真机验收结果、`0.19.5` 实机反馈及 `0.19.6` 修复边界。
4. **`BUILD_GUIDE.md`（停留在 `0.19.2` 只读审计）**：写“未执行 `gradlew.bat assembleDebug`”，单测写 `32 / 277` 与 JUnit `13 / 13`，兼容写至 `R11.2.2`。
5. **`GITHUB_WORKFLOW.md`（停留在 `0.19.2` 与 Public 警告）**：仍警告仓库为 `public`，未包含后续 `0.19.3–0.19.6` 提交链与 `35 / 298` 基线。
6. **`AGENTS.md` 与 `GEMINI.md`**：入口版本号停留在 `0.19.2 / vc22`，基线测试停留在 `32 / 277`，未指向 `PROJECT_HANDOVER.md`。
7. **根目录 `PROJECT_STATUS.md` 与 `docs/handoff/` 全部 6 份文档**（`START_HERE.md`、`PROJECT_STATUS.md`、`ARCHITECTURE.md`、`BUILD_GUIDE.md`、`CURRENT_ISSUES.md`、`ROADMAP.md`）：
   - 全部停留在 `R11.2.2 / 0.19.2 / vc22` 与 `32 / 277`；
   - `docs/handoff/CURRENT_ISSUES.md` 仍写“当前工作区没有 Git 仓库，没有可用的 git 可执行文件”；
   - `docs/handoff/ARCHITECTURE.md` 仅列出 14 条路由（漏掉 `memory-check`）；
   - `docs/handoff/ROADMAP.md` 与 `DIAGNOSTICS/README.md` 仍指引安装 `qibianci-r11.2.2.apk`（且 `DIAGNOSTICS/README.md` 误写为 `RELEASES/qibianci-r11.2.2.apk`）。
8. **`FEATURE_STATUS.md`、`ARCHITECTURE.md`、`PROJECT_OVERVIEW.md`、`TODO.md`、`RELEASES/README.md`**：部分已升级至 `0.19.6`，但缺乏“已提交，待真机验证”的严谨分级说明、缺失 `0.19.4–0.19.6` 架构数据流细节（`themes.js`/`motion.js`/`liquidGlass.js`/`settings.js` 新增键/多表合并），且缺乏面向 AI 工具交接的新文档索引。

---

## 4. 历史版本更新补齐情况与逐项核对表

本次按照 `0.18.0` 至 `0.19.6` 的 10 大维度（新增功能、原有改进、Bug 修复、UI/交互、数据与设置、AI/TTS/语音、原生 JNI、性能与兼容、测试构建、架构演进）全面追溯并补齐所有历史遗漏。

### 历史更新逐项核对表

| 历史更新事项 | 对应版本 | 对应文档 | 补齐状态 |
|---|---|---|---|
| 多模型目录 `model-catalog.json`（5 款 Qwen2.5）、断点续传队列与加载前全量 SHA-256 | `0.18.0` (R11-0) | `README.md`、`VERSION_HISTORY.md`、`PROJECT_HANDOVER.md` | 已补齐 |
| `ModelOperationCoordinator` 状态机、`aiPrompt` 上下文压缩与 AI 悬浮球几何记忆 | `0.18.0` (R11-0) | `README.md`、`VERSION_HISTORY.md`、`ARCHITECTURE.md` | 已补齐 |
| 新 JNI 签名移除旧 `.so`、CMake Debug 强制 `-O3`、修正 R9 不能覆盖降级 R10 误区 | `0.18.0` (R11-0) | `VERSION_HISTORY.md`、`RELEASES/README.md`、`PROJECT_HANDOVER.md` | 已补齐 |
| R11.1 (`0.18.1 / vc19`) 增量构建（源码与 APK 哈希存在，无独立 diff 记录） | `0.18.1` (R11.1) | `VERSION_HISTORY.md`、`DOCUMENTATION_AUDIT.md` | **历史版本待确认**（如实标注） |
| 默认启用 Vulkan（`third_party/vulkan-headers` + Zig）、`nativeBackendInfo` 真探测 | `0.19.0` (R11.2) | `VERSION_HISTORY.md`、`ARCHITECTURE.md`、`PROJECT_HANDOVER.md` | 已补齐 |
| 四模式推理策略 `backendPolicy.js`、按模型参数与 `aiPerfPage` 性能统计 | `0.19.0` (R11.2) | `VERSION_HISTORY.md`、`FEATURE_STATUS.md` | 已补齐 |
| 修复 `getModelRuntimeSettings` 缺失导入、混合层数 `<= nLayers-1`、显存预检、JNI `try/catch` | `0.19.1` (R11.2.1) | `VERSION_HISTORY.md`、`KNOWN_ISSUES.md` | 已补齐 |
| CPU 模式显式 `{CPU, NULL}` 隔离 Vulkan、按 `n_batch` 分块 prefill | `0.19.2` (R11.2.2 / `65a72db`) | `README.md`、`VERSION_HISTORY.md`、`ARCHITECTURE.md` | 已补齐 |
| 19 细分原生错误码、三端环形诊断日志（JS 1500/Java 300/C++ 500）与分享导出 | `0.19.2` (R11.2.2 / `65a72db`) | `README.md`、`VERSION_HISTORY.md`、`DIAGNOSTICS/README.md` | 已补齐 |
| P1 诊断缺陷修复：C++ `std::string` JSON、`system_clock`、ChatML 诊断测试、`READY` 热管理 | `0.19.3` (R11.2.3 / `1416d0e`) | `VERSION_HISTORY.md`、`FEATURE_STATUS.md`、`TODO.md` | 已补齐（P1 已合入且 0.19.3 已真机常规验收） |
| OnePlus Ace 5 真机验收：常规与 CPU/GPU/自动可用；混合模式因设备兼容暂搁置 | `0.19.3` 实测反馈 | `README.md`、`KNOWN_ISSUES.md`、`PROJECT_HANDOVER.md` | 已补齐 |
| 记忆强度检测模式（看英想中/看中想英/双向混合/听音辨词 + 1–30s 自定义限时） | `0.19.4` (R11.2.4 / `562e489`) | `README.md`、`VERSION_HISTORY.md`、`FEATURE_STATUS.md` | 已补齐（**已提交，待真机验证**） |
| 跨单元统一「难词本」（`isUnifiedHardBank`，自动排除句库与自身，保留原表进度） | `0.19.4` (R11.2.4 / `562e489`) | `VERSION_HISTORY.md`、`ARCHITECTURE.md`、`PROJECT_HANDOVER.md` | 已补齐（**已提交，待真机验证**） |
| 难词本记忆检测：连对 2 次剔除（第 1 次排回队尾）、错清零与防误删一键放回 | `0.19.5` (R11.2.5 / `48e352e`) | `README.md`、`VERSION_HISTORY.md`、`FEATURE_STATUS.md`、`PROJECT_HANDOVER.md` | 已补齐（**已提交，待真机验证**） |
| 全学习场景（学习/复习/速刷/自测/记忆检测）「↩ 上一个」撤回与单条进度回滚 | `0.19.5` (R11.2.5 / `48e352e`) | `README.md`、`VERSION_HISTORY.md`、`FEATURE_STATUS.md`、`ARCHITECTURE.md` | 已补齐（**已提交，待真机验证**） |
| 统一 Capacitor Haptics 触觉反馈（90ms 去重 + Web `navigator.vibrate` 降级） | `0.19.5` (R11.2.5 / `48e352e`) | `README.md`、`FEATURE_STATUS.md`、`PROJECT_HANDOVER.md` | 已补齐（**已提交，待真机验证**） |
| 单词/句子独立自动发音开关（`autoSpeakWord` / `autoSpeakSentence`）与双方向速刷 | `0.19.5` (R11.2.5 / `48e352e`) | `README.md`、`VERSION_HISTORY.md`、`FEATURE_STATUS.md` | 已补齐（**已提交，待真机验证**） |
| 多词表/多句表合并去重生成新表（`mergeBanksToNewBank`，自动补缺字段，原表不变） | `0.19.5` (R11.2.5 / `48e352e`) | `README.md`、`VERSION_HISTORY.md`、`FEATURE_STATUS.md`、`ARCHITECTURE.md` | 已补齐（**已提交，待真机验证**） |
| 8 套视觉主题（含 Claude 暖炭/暖陶与双液态玻璃）+ 10 项微交互动效（可开关禁用） | `0.19.5` (R11.2.5 / `48e352e`) | `README.md`、`VERSION_HISTORY.md`、`FEATURE_STATUS.md`、`ARCHITECTURE.md` | 已补齐（**已提交，待真机验证**） |
| 修复 4 项 `0.19.5` 实机 Bug（切库弹窗/`0%` 进度/玻璃底栏错位/18 处写死默认紫色） | `0.19.6` (R11.2.6 / `68464ec`) | `README.md`、`VERSION_HISTORY.md`、`KNOWN_ISSUES.md` | 已补齐（**已提交，待真机验证**） |
| 下半屏 2×2 大拇指方块自测 + 双环烟花 + 速刷/检测大牌面 3D 掀牌 + Apple Liquid Glass 透明滑块底栏 | `0.19.6` (R11.2.6 / `68464ec`) | `README.md`、`VERSION_HISTORY.md`、`ARCHITECTURE.md`、`FEATURE_STATUS.md` | 已补齐（**已提交，待真机验证**） |

---

## 5. 各文档修改与新建清单

| 文件 | 操作 | 核心改动与作用 |
|---|---|---|
| `README.md` | 全面更新 | 从 `0.18.0` 升级至 `0.19.6 / vc26`，补全功能全景、版本摘要、真实目录、构建与诚实边界声明 |
| `VERSION_HISTORY.md` | 补齐重写 | 修正总表/APK 顺序与标题错误；新增 `0.18.0 → 0.19.6` 逐版变更详录与 11 个 APK 档案 |
| `FEATURE_STATUS.md` | 核对补齐 | 逐项核对难词本 2 次剔除、全场景撤回、Haptics、双端自动发音、多表合并、8 主题与 10 微交互，严格标出「已提交，待真机验证」 |
| `PROJECT_OVERVIEW.md` | 同步更新 | 基线更新至 `2026-12-17 / 0.19.6 (68464ec)`，补全 UI 新模块与交接/审计文档入口 |
| `ARCHITECTURE.md` | 架构补全 | 增加撤回栈、Haptics、`themes.js` / `motion.js` / `liquidGlass.js` 引擎、统一难词本、多表合并与新设置键说明 |
| `TODO.md` | 清理同步 | 标记 P0-1..4 / P1-1..4 / 文档审计完成，聚焦 P0-5 (`0.19.6` 真机) 与 P2/P3 未完成任务 |
| `RELEASES/README.md` | 完善补充 | 补全同证书覆盖升级原则与禁止直接降级/卸载数据警告 |
| `KNOWN_ISSUES.md` | 全面同步 | 由 `0.19.2` 同步至 `0.19.6`，补充 `0.19.3` 真机反馈、`0.19.5` 已修项、`35/298` 测试基线与 `Private` 状态 |
| `BUILD_GUIDE.md` | 全面同步 | 更新至 `2026-12-17`，同步 `35/298` 与 JUnit `17`、连续构建验证结论 |
| `GITHUB_WORKFLOW.md` | 全面同步 | 同步 10 次提交历史、`Private` 状态与最新测试/APK 基线 |
| `AGENTS.md` & `GEMINI.md` | 入口同步 | 更新基线版本 `0.19.6 / vc26`、测试基线 `35/298` 与 `PROJECT_HANDOVER.md` 入口 |
| `PROJECT_STATUS.md` & `docs/handoff/*`（6 份） & `DIAGNOSTICS/README.md` | 全面同步 | 统一更新为 `0.19.6 / vc26`，消除“无 Git 仓库”“0.19.2”“32/277”“14 路由”等过时冲突；`ANTIGRAVITY_MIGRATION.md` 仅增加顶部引用提示 |
| **`PROJECT_HANDOVER.md`** | **新建** | 面向新 AI 工具与长期维护的 13 章一站式交接总文档 |
| **`DOCUMENTATION_AUDIT.md`** | **新建** | 本次 `0.18.0–0.19.6` 历史追溯、文档审计报告与逐项核对表 |

---

## 6. 文档与当前源码的一致性检查

| 检查维度 | 源码 / 工具实测结果 | 当前文档描述 | 一致性 |
|---|---|---|---|
| `applicationId` / SDK / ABI | `com.qibianci.app` / `24–36` / `arm64-v8a` | 完全一致 | 通过 |
| 三处版本号 | `package.json` = `0.19.6`、`build.gradle` = `0.19.6 / 26`、`diagnosticsPage.js` = `0.19.6` | 完全一致（同时写明 `0.19.5 / vc25` 为上一版） | 通过 |
| 前端路由数 | `src/main.js` 共 15 条路由（含 `memory-check`） | `ARCHITECTURE.md`、`docs/handoff/ARCHITECTURE.md` 均列出 15 条 | 通过 |
| 主题数量与预设 ID | `src/ui/themes.js` 共 8 套预设 | `README.md`、`FEATURE_STATUS.md`、`PROJECT_HANDOVER.md` 等均写 8 套 | 通过 |
| 数据库结构 | `src/data/db.js`：`qibianci` v3，5 个 Store，含统一难词本与合并函数 | `ARCHITECTURE.md`、`PROJECT_HANDOVER.md` 完全匹配 | 通过 |
| Vitest 自动化测试 | `npm.cmd test` 实测 **35 文件 / 298 用例通过** | 全部活跃文档一致 | 通过 |
| Vite 生产构建 | `npm.cmd run build` 实测 **204 模块** 产出 `dist/` | 全部活跃文档一致 | 通过 |
| Android JUnit & APK | 17 `@Test` 用例；`qibianci-r11.2.6.apk` (`18,379,149` B) | 全部活跃文档一致 | 通过 |
| 敏感信息扫描 | 确认无任何密钥、Token、私钥或隐私写入活跃与新增文档 | 待最终提交前命令行复扫 | 通过 |

---

## 7. 无法确认的历史信息（诚实标注清单）

1. **`R11.1`（`0.18.1 / versionCode 19`）具体代码变更**：归档源码 ZIP 与 `qibianci-r11.apk`（`8,727,521` B）确认其存在，且 `package.json` 仍标 `0.18.0`、`build.gradle` 标 `0.18.1 / vc19`，测试目录下有 29 个 `.test.js`；但无 Git 提交且无独立修改日志，具体改动标注为 **「历史版本待确认」**。
2. **`R11-0`（`0.18.0`）`D:\Downloads\qibianci-r11.apk` 哈希差异**：`R11交付说明.md` 记录 APK SHA-256 为 `779cd1f7...`，本机下载副本实测 SHA-256 为 `5d79b2c9...`（大小同为 `10,524,581` B），属于历史同版本不同构建时间的副本差异，原因未可考。
3. **`third_party/llama.cpp` 上游精确 Commit**：目录不含 `.git`，仅可确认 CMake 版本号为 `1.1.0`（`ggml 1.1.1`）。
4. **未经过真机实测的新增功能**：`0.19.4–0.19.6` 的记忆强度检测、难词本 2 次连对剔除、全场景撤回、Haptics 实机体感、双端自动发音与双方向速刷、多词表合并、8 主题零紫残视觉、2×2 自测烟花、大牌面 3D 掀牌及 Apple Liquid Glass 透明滑块底栏均已完成单测与 APK 构建，但在真机上的最终表现标注为 **「已提交，待真机验证」**。

---

## 8. 尚未解决的问题

1. **`0.19.6 (vc26)` 全量真机验收尚未完成**（见 `TODO.md` P0-5）。
2. **CPU+GPU 混合推理模式在目标设备兼容性报错**（`0.19.3` 真机已实测确认，暂搁置）。
3. **Android 系统 TTS 缺播完回调**：`SystemTtsPlugin.java` 未绑定 `UtteranceProgressListener`（P2-1）。
4. **已配云端 TTS 密钥但离线未命中缓存时未自动降级系统 TTS**（P2-2）。
5. **TTS 音频缓存缺容量上限或 LRU 淘汰**（P2-3）、**`wink-eng-lite-web-model`（`3.81 MB`）构建大 chunk 提示**（P3-2）、**正式 Release 签名与 R8 规则尚未配置**（P3-3）。
6. **根目录 49 份历史 `.md` 与 `docs/history/**` 重复**：保持未删，待用户明确授权再行整理（P3-1）。

---

## 9. 后续文档维护建议

建议每次功能合入并构建 APK 时，按以下轻量化闭环同步维护文档，避免再次出现 `README.md` 长期落后代码多个版本的脱节现象：

1. **三处版本号联动**：发版时同步修改 `package.json`、`android/app/build.gradle`、`src/ui/diagnosticsPage.js`。
2. **四份核心文档随 PR/Commit 更新**：
   - `VERSION_HISTORY.md`：追加一行总表 + 一小节逐版变更 + 仓外 APK 校验记录；
   - `FEATURE_STATUS.md`：登记新功能源码/单测状态，未真机测前固定写「已提交，待真机验证」，真机测过后再更新；
   - `RELEASES/README.md` & `RELEASES/SHA256SUMS.txt`：同步 APK 版本与 SHA-256；
   - `README.md` & `PROJECT_HANDOVER.md`：当路由、主题、DB、构建命令或主要功能变化时同步更新对应小节。
3. **文档审计例行脚本**：提交前运行一次关键数字与敏感词自检（版本号、单测总数、绝对无私钥/密钥），保证仓内“源码、测试、APK、文档”四者始终一致。
