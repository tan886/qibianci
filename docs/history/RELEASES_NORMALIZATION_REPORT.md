# GitHub Releases 全历史版本规范化报告（RELEASES_NORMALIZATION_REPORT）

> **执行日期**：`2026-12-26`｜**仓库**：https://github.com/tan886/qibianci
> **范围**：全部 `43` 条线上 GitHub Releases（`42` 个正式版本 + `1` 条历史归档合集 `archive-r9-to-r11.2.1`）
> **保护原则**：未删除任何 Release 或附件、未创建重复 Release、未修改任何 Git Tag、未修改主分支生产代码（`src/`、`android/`、`tests/`、`package.json`、`versionCode 43`）。

---

## 一、核心统计与验收总览

| 验收指标 | 整理前 | 整理后 | 核验结果 |
|---|---:|---:|---|
| **GitHub Releases 总数** | `43` | **`43`** | ✅ 无新增、无删除、无重复 |
| **`Latest` 标签指向** | `v0.19.23` | **`v0.19.23`** | ✅ 未改变（`R11.2.23 / versionCode 43`） |
| **已规范化 Release 数量** | — | **`43 / 43`** | ✅ 标题更新 **`27`** 条、原标题已合规保留 **`16`** 条；全部 **`43`** 条正文统一为 5 段式标准结构 |
| **未能规范化的版本** | — | **`0`** | ✅ 无 HTTP 401/403/422 失败记录 |
| **线上附件总数（Assets）** | `108` | **`108`** | ✅ 整理前后集合 100% 精确一致（0 新增、0 删除、0 修改），整理前 Range GET 实测 **`108 / 108`** HTTP 206 可下载 |
| **远端 Git Tags 总数** | `43` | **`43`** | ✅ 与整理前一致，`v0.19.23` 仍精确指向 `3bee08d8070367a3578000d08d8deb6279f9ef57` |
| **主分支生产代码改动** | `0` | **`0`** | ✅ `git diff 3bee08d -- src/ android/ tests/ scripts/ MODEL_CATALOG/ RELEASES/ DIAGNOSTICS/ .agents/ package.json package-lock.json vite.config.js capacitor.config.json` 为空 |

---

## 二、统一格式规范与早期版本重点整理

### 2.1 统一标题格式
- **全部 42 个正式版本**：严格统一为 **`版本号 (阶段标识 / versionCode 数字)`**（例如 `v0.4.0 (Stage 4 / versionCode 4)`、`stage2-v1.0 (Stage 2 / versionCode 1)`、`v0.19.23 (R11.2.23 / versionCode 43)`），移除了所有标题中的长功能描述、`vcXX` 缩写及 `[精确源码缺失]` 等状态标记。
- **1 条历史归档合集**：`archive-r9-to-r11.2.1 (R9–R11.2.1 历史归档合集 / versionCode 16–21)`。

### 2.2 统一正文 5 段式结构
全部 `43` 条 Release 正文严格包含且按序排列以下 5 个一级章节：
1. `## 版本信息`（版本号、阶段/迭代、`versionCode` 及核实依据、对应 Tag 与 Commit、原始开发/构建日期、GitHub 发布/补录日期）
2. `## 本版本主要功能`（原标题及历史记录中的全部真实功能描述均已移入本节，无虚构）
3. `## APK 文件`（文件名、是否存在、64 位 SHA-256、完整性核验与统一证书指纹、如实的安装验证状态）
4. `## 源码情况`（统一采用标准状态口径，并显式附注 GitHub 自动生成的 `Source code (zip/tar.gz)` 仅是 Tag 快照、不得冒充历史原始源码）
5. `## 历史说明`（测试记录、已知问题、升级/禁降级提示；原有 23 个 Release 的修订前原文均通过 `<details>` 100% 完整保留）

---

## 三、缺失项、无法核实项与非正式记录清单

### 3.1 缺失 APK 的版本
- **42 个正式版本**：**`0` 个缺失**（42/42 均有原版 APK 附件，且与 `RELEASE_HISTORY.md` 及线上 `SHA256SUMS.txt` **0 差异**）。
- **非正式记录（未建 Release）**：`Stage 1`（原型）、`R11 WIP`（未完成工作区）、`R11-0 初版`（`779cd1f7...`，被同日 `R11-fix1` 替代）无留存 APK。

### 3.2 缺失原始源码的版本（共 4 个正式版 + 2 个非正式记录）
- **4 个正式版本（均保留原版 APK 与 Release，标题已去除 `[精确源码缺失]`，正文「源码情况」明确标注「原始源码未找到」）**：
  1. `Stage 2` — [`stage2-v1.0`](https://github.com/tan886/qibianci/releases/tag/stage2-v1.0)（`versionCode 1`，Tag 树仅 `SOURCE_MISSING_NOTICE.md`）
  2. `Stage 4` — [`v0.4.0`](https://github.com/tan886/qibianci/releases/tag/v0.4.0)（`versionCode 4`，原始 Git 与 Stage 5 合并无法无损分离，Tag 树仅 `SOURCE_MISSING_NOTICE.md`）
  3. `R11 / R11-fix1` — [`v0.18.0`](https://github.com/tan886/qibianci/releases/tag/v0.18.0)（`versionCode 18`，仅存 `0.18.1` 与不可编译 WIP，Tag 树仅 `SOURCE_MISSING_NOTICE.md`）
  4. `R11.2` — [`v0.19.0`](https://github.com/tan886/qibianci/releases/tag/v0.19.0)（`versionCode 20`，清单记录 `qibianci-r11.2-source.zip` 但实体缺失，Tag 树仅 `SOURCE_MISSING_NOTICE.md`）
- **非正式记录**：`Stage 1`（无源码）、`R11-0 初版`（无留存实体）。
- **防误认警示**：上述 4 个正式版本页面底部由 GitHub 自动生成的 `Source code (zip/tar.gz)` 仅包含占位文件 `SOURCE_MISSING_NOTICE.md`，**不是**原始历史源码。

### 3.3 无法核实 `versionCode` 的版本
- **42 个正式版本**：**`0` 个无法核实**（全部 `versionCode` 均经原版 APK 元数据 / `build.gradle` / 历史台账核实）。
- **非正式记录**：`Stage 1` 为最早纯原型阶段，无 `versionCode` 与 `versionName`。

### 3.4 资产完整性检查结果
- **前后对比**：`108` 个附件整理前与整理后 `(tag, name, size, sha256_digest)` 集合 **100% 相同**（`0` 删除、`0` 替换、`0` 新增）。
- **线上下载可用性**：整理前对全部 `108` 个附件执行 Range GET（`-r 0-0`）实测，**`108 / 108` 返回 HTTP 206（0 失败）**。
- **校验一致性**：42/42 正式版 APK、`SHA256SUMS.txt` 与 18/18 源码 ZIP 经 SHA-256 交叉校验 **0 差异**；`archive-r9-to-r11.2.1` 合集内 6 个 APK 与 `v0.16.0`–`v0.19.1` 逐字节一致。

---

## 四、全部 43 条 Release 整理前后对照表

| # | Tag | 整理前标题 | 整理后统一标题 | 附件概况 | 源码情况 | 安装验证状态 | 操作 |
|---:|---|---|---|---|---|---|---|
| 1 | [`stage2-v1.0`](https://github.com/tan886/qibianci/releases/tag/stage2-v1.0) | stage2-v1.0 (Stage 2 / vc1) 首页、词库双轨、分份导入与 Capacitor 壳 [精确源码缺失] | `stage2-v1.0 (Stage 2 / versionCode 1)` | 1 APK / 0 ZIP | **原始源码未找到** | 未验证 | ✏️ 标题+正文 |
| 2 | [`v0.3.0`](https://github.com/tan886/qibianci/releases/tag/v0.3.0) | v0.3.0 (Stage 3 / vc3) 沉浸式背词卡、学习页、草稿恢复与设置页 | `v0.3.0 (Stage 3 / versionCode 3)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 3 | [`v0.4.0`](https://github.com/tan886/qibianci/releases/tag/v0.4.0) | v0.4.0 (Stage 4 / vc4) 复习会话、三键规则、智能加练与 60 词回看 [精确源码缺失] | `v0.4.0 (Stage 4 / versionCode 4)` | 1 APK / 0 ZIP | **原始源码未找到** | 未验证 | ✏️ 标题+正文 |
| 4 | [`v0.5.0`](https://github.com/tan886/qibianci/releases/tag/v0.5.0) | v0.5.0 (Stage 5 / vc5) 词表页、速刷模式、难词本与自主复习 | `v0.5.0 (Stage 5 / versionCode 5)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 5 | [`v0.6.0`](https://github.com/tan886/qibianci/releases/tag/v0.6.0) | v0.6.0 (Stage 6 / vc6) 学习趋势卡、打卡连续天数、JSON 备份与本地提醒 | `v0.6.0 (Stage 6 / versionCode 6)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 6 | [`v0.7.0`](https://github.com/tan886/qibianci/releases/tag/v0.7.0) | v0.7.0 (Stage 7 / vc7) 拼写模式、WebView 发音与音标/音节显示 | `v0.7.0 (Stage 7 / versionCode 7)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 7 | [`v0.8.0`](https://github.com/tan886/qibianci/releases/tag/v0.8.0) | v0.8.0 (R1 / vc8) 卡片默认收起原位展开、计数式趋势与极速自测 | `v0.8.0 (R1 / versionCode 8)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 8 | [`v0.9.0`](https://github.com/tan886/qibianci/releases/tag/v0.9.0) | v0.9.0 (R2 / vc9) 百度智能云 TTS、IndexedDB v2 音频缓存与 ZIP 备份 | `v0.9.0 (R2 / versionCode 9)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 9 | [`v0.10.0`](https://github.com/tan886/qibianci/releases/tag/v0.10.0) | v0.10.0 (R3 / vc10) 离线词典（IndexedDB v3）、ECDICT 预设与手动加词 | `v0.10.0 (R3 / versionCode 10)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 10 | [`v0.11.0`](https://github.com/tan886/qibianci/releases/tag/v0.11.0) | v0.11.0 (R4 / vc11) 单词/句子双模式、首页双 Tab 与句子导入背诵 | `v0.11.0 (R4 / versionCode 11)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 11 | [`v0.12.0`](https://github.com/tan886/qibianci/releases/tag/v0.12.0) | v0.12.0 (R5 / vc12) R1–R5 全量回归与 Stage 7 旧备份迁移收尾 | `v0.12.0 (R5 / versionCode 12)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 12 | [`v0.13.0`](https://github.com/tan886/qibianci/releases/tag/v0.13.0) | v0.13.0 (R6 / vc13) 百度/腾讯双云 TTS 统一引擎、句子看中背英与震动反馈 | `v0.13.0 (R6 / versionCode 13)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 13 | [`v0.14.0`](https://github.com/tan886/qibianci/releases/tag/v0.14.0) | v0.14.0 (R7 / vc14) 学习页单词自动发音与趋势按内容类型双视图 | `v0.14.0 (R7 / versionCode 14)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 14 | [`v0.15.0`](https://github.com/tan886/qibianci/releases/tag/v0.15.0) | v0.15.0 (R8 / vc15) 复习全入口自动发音与规则版句子逐词解析 | `v0.15.0 (R8 / versionCode 15)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 15 | [`v0.16.0`](https://github.com/tan886/qibianci/releases/tag/v0.16.0) | v0.16.0 (R9 / vc16) winkNLP 离线句法分析、词形还原修复与词句在线编辑 | `v0.16.0 (R9 / versionCode 16)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 16 | [`v0.17.0`](https://github.com/tan886/qibianci/releases/tag/v0.17.0) | v0.17.0 (R10 / vc17) Android 原生系统 TTS + llama.cpp 本地 AI 助手 | `v0.17.0 (R10 / versionCode 17)` | 1 APK / 2 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 17 | [`v0.18.0`](https://github.com/tan886/qibianci/releases/tag/v0.18.0) | v0.18.0 (R11 / R11-fix1 / vc18) 5 款 Qwen2.5 多模型目录、断点下载与 -O3 修复 [精确源码缺失] | `v0.18.0 (R11-fix1 / versionCode 18)` | 1 APK / 0 ZIP | **原始源码未找到** | 未验证 | ✏️ 标题+正文 |
| 18 | [`v0.18.1`](https://github.com/tan886/qibianci/releases/tag/v0.18.1) | v0.18.1 (R11.1 / vc19) 恢复句子手动朗读英文、通用 AI 提示词优化与 7B 内存提示 | `v0.18.1 (R11.1 / versionCode 19)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 19 | [`v0.19.0`](https://github.com/tan886/qibianci/releases/tag/v0.19.0) | v0.19.0 (R11.2 / vc20) 默认启用 Vulkan 后端、四模式策略与模型性能页 [精确源码缺失] | `v0.19.0 (R11.2 / versionCode 20)` | 1 APK / 0 ZIP | **原始源码未找到** | 未验证 | ✏️ 标题+正文 |
| 20 | [`v0.19.1`](https://github.com/tan886/qibianci/releases/tag/v0.19.1) | v0.19.1 (R11.2.1 / vc21) 修复聊天 ReferenceError、JNI 全量异常捕获与显存预检 | `v0.19.1 (R11.2.1 / versionCode 21)` | 1 APK / 1 ZIP | 原始完整源码已保存（净化 ZIP） | 未验证 | ✏️ 标题+正文 |
| 21 | [`archive-r9-to-r11.2.1`](https://github.com/tan886/qibianci/releases/tag/archive-r9-to-r11.2.1) | 历史归档包：R9 (0.16.0) – R11.2.1 (0.19.1) [Git 初始化前] | `archive-r9-to-r11.2.1 (R9–R11.2.1 历史归档合集 / versionCode 16–21)` | 6 APK / 0 ZIP | 合集（4 版已存净化源码，2 版缺失） | 未验证（归档合集） | ✏️ 标题+正文 |
| 22 | [`v0.19.2`](https://github.com/tan886/qibianci/releases/tag/v0.19.2) | v0.19.2 (R11.2.2 / versionCode 22) | `v0.19.2 (R11.2.2 / versionCode 22)` | 1 APK / 1 ZIP | 原始完整源码已保存（Git+ZIP） | 待真机实测 | 📝 正文统一 |
| 23 | [`v0.19.3`](https://github.com/tan886/qibianci/releases/tag/v0.19.3) | v0.19.3 (R11.2.3 / versionCode 23) | `v0.19.3 (R11.2.3 / versionCode 23)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 部分真机反馈（OnePlus Ace 5） | 📝 正文统一 |
| 24 | [`v0.19.4`](https://github.com/tan886/qibianci/releases/tag/v0.19.4) | v0.19.4 (R11.2.4 / versionCode 24) | `v0.19.4 (R11.2.4 / versionCode 24)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 25 | [`v0.19.5`](https://github.com/tan886/qibianci/releases/tag/v0.19.5) | v0.19.5 (R11.2.5 / versionCode 25) | `v0.19.5 (R11.2.5 / versionCode 25)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 实机反馈 4 UI 问题（0.19.6 已修） | 📝 正文统一 |
| 26 | [`v0.19.6`](https://github.com/tan886/qibianci/releases/tag/v0.19.6) | v0.19.6 (R11.2.6 / versionCode 26) | `v0.19.6 (R11.2.6 / versionCode 26)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 27 | [`v0.19.7`](https://github.com/tan886/qibianci/releases/tag/v0.19.7) | v0.19.7 (R11.2.7 / versionCode 27) | `v0.19.7 (R11.2.7 / versionCode 27)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 28 | [`v0.19.8`](https://github.com/tan886/qibianci/releases/tag/v0.19.8) | v0.19.8 (R11.2.8 / versionCode 28) | `v0.19.8 (R11.2.8 / versionCode 28)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 29 | [`v0.19.9`](https://github.com/tan886/qibianci/releases/tag/v0.19.9) | v0.19.9 (R11.2.9 / versionCode 29) | `v0.19.9 (R11.2.9 / versionCode 29)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 实机 Via 安装+坚果云配置 | 📝 正文统一 |
| 30 | [`v0.19.10`](https://github.com/tan886/qibianci/releases/tag/v0.19.10) | v0.19.10 (R11.2.10 / versionCode 30) | `v0.19.10 (R11.2.10 / versionCode 30)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 31 | [`v0.19.11`](https://github.com/tan886/qibianci/releases/tag/v0.19.11) | v0.19.11 (R11.2.11 / versionCode 31) | `v0.19.11 (R11.2.11 / versionCode 31)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 32 | [`v0.19.12`](https://github.com/tan886/qibianci/releases/tag/v0.19.12) | v0.19.12 (R11.2.12 / versionCode 32) | `v0.19.12 (R11.2.12 / versionCode 32)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 33 | [`v0.19.13`](https://github.com/tan886/qibianci/releases/tag/v0.19.13) | v0.19.13 (R11.2.13 / versionCode 33) | `v0.19.13 (R11.2.13 / versionCode 33)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 34 | [`v0.19.14`](https://github.com/tan886/qibianci/releases/tag/v0.19.14) | v0.19.14 (R11.2.14 / versionCode 34) | `v0.19.14 (R11.2.14 / versionCode 34)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 35 | [`v0.19.15`](https://github.com/tan886/qibianci/releases/tag/v0.19.15) | v0.19.15 (R11.2.15 / versionCode 35) | `v0.19.15 (R11.2.15 / versionCode 35)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 36 | [`v0.19.16`](https://github.com/tan886/qibianci/releases/tag/v0.19.16) | v0.19.16 (R11.2.16 / versionCode 36) | `v0.19.16 (R11.2.16 / versionCode 36)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 37 | [`v0.19.17`](https://github.com/tan886/qibianci/releases/tag/v0.19.17) | v0.19.17 (R11.2.17 / versionCode 37) | `v0.19.17 (R11.2.17 / versionCode 37)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | 📝 正文统一 |
| 38 | [`v0.19.18`](https://github.com/tan886/qibianci/releases/tag/v0.19.18) | 七遍词 v0.19.18 (R11.2.18 / vc38) — Portal 零偏移词库拖拽与非线性自动滚动 + 1:1 酷安 WebGL 液态玻璃底栏 | `v0.19.18 (R11.2.18 / versionCode 38)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | ✏️ 标题+正文 |
| 39 | [`v0.19.19`](https://github.com/tan886/qibianci/releases/tag/v0.19.19) | 七遍词 v0.19.19 (R11.2.19 / vc39) — 首页双页 ViewPager 与底栏酷安液态玻璃同源弹簧联动 + 点选零瞬移 | `v0.19.19 (R11.2.19 / versionCode 39)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | ✏️ 标题+正文 |
| 40 | [`v0.19.20`](https://github.com/tan886/qibianci/releases/tag/v0.19.20) | v0.19.20 (R11.2.20 / vc40) 难词三阶过渡 + 独立5s/犹豫判定 + 易混词防串 + 专升本/四级离线考频分份 | `v0.19.20 (R11.2.20 / versionCode 40)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 实机截图反馈（0.19.21 已修） | ✏️ 标题+正文 |
| 41 | [`v0.19.21`](https://github.com/tan886/qibianci/releases/tag/v0.19.21) | v0.19.21 (R11.2.21 / vc41) 易混词精准度收紧 + 下划线不断词 + 删除手动犹豫按钮恢复清爽 3 按钮栏 | `v0.19.21 (R11.2.21 / versionCode 41)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | ✏️ 标题+正文 |
| 42 | [`v0.19.22`](https://github.com/tan886/qibianci/releases/tag/v0.19.22) | v0.19.22 (R11.2.22 / vc42) 修复翻牌易混词点击发音 + 方案A固定搭配系统（内置专升本库+有道联网缓存） | `v0.19.22 (R11.2.22 / versionCode 42)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | ✏️ 标题+正文 |
| 43 | [`v0.19.23`](https://github.com/tan886/qibianci/releases/tag/v0.19.23) | v0.19.23 (R11.2.23 / vc43) 词表双层紧凑重构 + résumé 重音词全链路与自愈 + 考试用法型固定搭配优先 | `v0.19.23 (R11.2.23 / versionCode 43)` | 1 APK / 0 ZIP | 原始完整源码已保存（Git） | 待真机实测 | ✏️ 标题+正文 |

---

## 五、未完成事项（诚实说明）

1. **真机安装测试缺口**：当前最新正式版 `v0.19.23 (versionCode 43)` 尚无正式真机安装测试报告；除 `v0.19.3`、`v0.19.5`、`v0.19.9`、`v0.19.20` 存有历史用户反馈线索外，其余版本均按真实情况标记为「未验证」或「待真机实测」。
2. **4 个版本原始源码永久缺失**：`stage2-v1.0`、`v0.4.0`、`v0.18.0`、`v0.19.0` 若无原始备份机重新找回实体源码，将维持「原始源码未找到」状态，绝不用反编译或 GitHub 自动快照冒充。
3. **非正式记录保留在台账中**：`Stage 1`、`R11 WIP`、`R11-0 初版` 按既定规则不创建正式 GitHub Release（仅在 [`VERSION_LEDGER.md`](VERSION_LEDGER.md) 与 [`MISSING_ASSETS.md`](MISSING_ASSETS.md) 留档）。
4. **`archive-r9-to-r11.2.1` 合集页无独立 `SHA256SUMS.txt`**：因其 6 个 APK 的校验文件已随各自独立 Release 完整提供，为严守“不随意改动既有资产”原则，本次未向合集页增删附件。
5. **技术债与文档滞后**：Mixed CPU+GPU 兼容性日志、`release` 签名与 R8 未启用、`AGENTS.md:9` 版本滞后等项目持续登记于 [`../../KNOWN_ISSUES.md`](../../KNOWN_ISSUES.md)。
