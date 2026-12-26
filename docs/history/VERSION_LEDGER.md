# 完整版本历史台账（VERSION_LEDGER）

> **覆盖范围**：`Stage 1` → `v0.19.23`（`R11.2.23 / vc43`），共 **45 条历史记录**（含 **42 个正式发布版本** + **3 条非正式记录**：`Stage 1` 原型、`R11-0` 初版被替代构建、`R11 WIP` 未完成工作区）。
> **真实性原则**：严格区分正式版与 WIP；`R11 WIP` 不冒充正式版；源码或 APK 缺失处如实标注；`v0.18.1` 已依据档案二 `qibianci-r11-source.zip` 内 `R11交付说明.md` §8 完整还原；`v0.19.16–0.19.19` 已依据 GitHub Releases 补全。
> **线上发布状态（2026-12-26 核验）**：全部 **42 个正式版本**已在 GitHub 独立发布（另含 1 个历史归档合集 `archive-r9-to-r11.2.1`，合计 **43 个 GitHub Releases**，`Latest = v0.19.23`）。20 个历史补录版本同时保留原始开发/构建日期（下表「发布/构建时间」列）与 `2026-12-26` 补录上线日期；4 个缺精确源码版本（`Stage 2 / Stage 4 / 0.18.0 / 0.19.0`）严禁用 GitHub 自动源码包冒充历史源码。

## 一、全量 45 条版本记录总表

| # | 版本名称 | versionName | versionCode | 发布/构建时间 | 类型 | APK | 源码 | GitHub 状态 |
|---:|---|---|---:|---|---|---|---|---|
| 1 | Stage 1 | 无 | 无 | 2026-11-22 前 | 原型阶段 | 缺失 | 缺失 | 不建 Release（仅台账） |
| 2 | Stage 2 | `1.0` | `1` | `2026-11-22` | 正式历史版本（仅 APK） | `qibianci-stage2.apk` | 精确源码缺失 | **已发布（2026-12-26 历史补录）** |
| 3 | Stage 3 | `0.3.0` | `3` | `2026-11-22` | 正式历史版本 | `qibianci-stage3.apk` | `qibianci-stage3-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 4 | Stage 4 | `0.4.0` | `4` | `2026-11-22` | 正式历史版本（仅 APK） | `qibianci-stage4.apk` | 精确源码缺失 | **已发布（2026-12-26 历史补录）** |
| 5 | Stage 5 | `0.5.0` | `5` | `2026-11-22` | 正式历史版本 | `qibianci-stage5.apk` | `qibianci-stage5-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 6 | Stage 6 | `0.6.0` | `6` | `2026-11-22` | 正式历史版本 | `qibianci-stage6.apk` | `qibianci-stage6-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 7 | Stage 7 | `0.7.0` | `7` | `2026-11-22` | 正式历史版本 | `qibianci-stage7.apk` | `qibianci-stage7-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 8 | R1 | `0.8.0` | `8` | `2026-11-23` | 正式历史版本 | `qibianci-r1.apk` | `qibianci-r1-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 9 | R2 | `0.9.0` | `9` | `2026-11-23` | 正式历史版本 | `qibianci-r2.apk` | `qibianci-r2-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 10 | R3 | `0.10.0` | `10` | `2026-11-23` | 正式历史版本 | `qibianci-r3.apk` | `qibianci-r3-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 11 | R4 | `0.11.0` | `11` | `2026-11-23` | 正式历史版本 | `qibianci-r4.apk` | `qibianci-r4-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 12 | R5 | `0.12.0` | `12` | `2026-11-23` | 正式历史版本 | `qibianci-r5.apk` | `qibianci-r5-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 13 | R6 | `0.13.0` | `13` | `2026-11-25` | 正式历史版本 | `qibianci-r6.apk` | `qibianci-r6-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 14 | R7 | `0.14.0` | `14` | `2026-11-26` | 正式历史版本 | `qibianci-r7.apk` | `qibianci-r7-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 15 | R8 | `0.15.0` | `15` | `2026-11-29` | 正式历史版本 | `qibianci-r8.apk` | `qibianci-r8-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 16 | R9 | `0.16.0` | `16` | `2026-11-29` | 正式历史版本 | `qibianci-r9.apk` | `qibianci-r9-source-sanitized.zip` | **已发布（2026-12-26 历史补录）** |
| 17 | R10 | `0.17.0` | `17` | `2026-11-29` | 正式历史版本 | `qibianci-r10.apk` | `R10_MINIMAL_SOURCE.zip` + `R10_FULL_SOURCE.zip` | **已发布（2026-12-26 历史补录）** |
| 18 | R11 WIP | `0.17.0`（未升） | `17`（未升） | `2026-11-29` | **WIP 未完成工作区** | 无 | `R11_WORKSPACE.zip`（216 文件，不可编译） | **严禁建正式 Release** |
| 19 | R11-0 初版 | `0.18.0` | `18` | `2026-11-29` | 被替代初版构建 | 缺失（原记录 `779cd1f7...`） | 缺失 | 并入 `v0.18.0` 说明，不单建 |
| 20 | R11 / R11-fix1 | `0.18.0` | `18` | `2026-11-30` | 正式历史版本（仅 APK） | `qibianci-r11-0.18.0-vc18.apk` | 精确源码缺失 | **已发布（2026-12-26 历史补录）** |
| 21 | R11.1 | `0.18.1` | `19` | `2026-11-30` | 正式历史版本 | `qibianci-r11.apk` | `qibianci-r11-source.zip` | **已发布（2026-12-26 历史补录）** |
| 22 | R11.2 | `0.19.0` | `20` | `2026-11-30` | 正式历史版本（仅 APK） | `qibianci-r11.2.apk` | 精确源码缺失 | **已发布（2026-12-26 历史补录）** |
| 23 | R11.2.1 | `0.19.1` | `21` | `2026-11-30` | 正式历史版本 | `qibianci-r11.2.1.apk` | `qibianci-r11.2.1-source.zip` | **已发布（2026-12-26 历史补录）** |
| 24 | R11.2.2 | `0.19.2` | `22` | `2026-12-10` | 正式发布版本 | `qibianci-r11.2.2.apk` | `qibianci-r11.2.2-source.zip` + Git | **已在线**（`2026-12-26` 补传源码/校验） |
| 25 | R11.2.3 | `0.19.3` | `23` | `2026-12-10` | 正式发布版本 | `qibianci-r11.2.3.apk` | Git `v0.19.3` (`1416d0e`) | **已在线** |
| 26 | R11.2.4 | `0.19.4` | `24` | `2026-12-11` | 正式发布版本 | `qibianci-r11.2.4.apk` | Git `v0.19.4` (`da99303`) | **已在线** |
| 27 | R11.2.5 | `0.19.5` | `25` | `2026-12-17` | 正式发布版本 | `qibianci-r11.2.5.apk` | Git `v0.19.5` (`48e352e`) | **已在线** |
| 28 | R11.2.6 | `0.19.6` | `26` | `2026-12-17` | 正式发布版本 | `qibianci-r11.2.6.apk` | Git `v0.19.6` (`bf66189`) | **已在线** |
| 29 | R11.2.7 | `0.19.7` | `27` | `2026-12-19` | 正式发布版本 | `qibianci-r11.2.7.apk` | Git `v0.19.7` (`deefd04`) | **已在线** |
| 30 | R11.2.8 | `0.19.8` | `28` | `2026-12-19` | 正式发布版本 | `qibianci-r11.2.8.apk` | Git `v0.19.8` (`4743f5f`) | **已在线** |
| 31 | R11.2.9 | `0.19.9` | `29` | `2026-12-19` | 正式发布版本 | `qibianci-r11.2.9.apk` | Git `v0.19.9` (`0a81e1d`) | **已在线** |
| 32 | R11.2.10 | `0.19.10` | `30` | `2026-12-19` | 正式发布版本 | `qibianci-r11.2.10.apk` | Git `v0.19.10` (`f4f8432`) | **已在线** |
| 33 | R11.2.11 | `0.19.11` | `31` | `2026-12-19` | 正式发布版本 | `qibianci-r11.2.11.apk` | Git `v0.19.11` (`83e8862`) | **已在线** |
| 34 | R11.2.12 | `0.19.12` | `32` | `2026-12-19` | 正式发布版本 | `qibianci-r11.2.12.apk` | Git `v0.19.12` (`79f3ce0`) | **已在线** |
| 35 | R11.2.13 | `0.19.13` | `33` | `2026-12-19` | 正式发布版本 | `qibianci-r11.2.13.apk` | Git `v0.19.13` (`7d2ef8e`) | **已在线** |
| 36 | R11.2.14 | `0.19.14` | `34` | `2026-12-19` | 正式发布版本 | `qibianci-r11.2.14.apk` | Git `v0.19.14` (`2f08ee1`) | **已在线** |
| 37 | R11.2.15 | `0.19.15` | `35` | `2026-12-19` | 正式发布版本 | `qibianci-r11.2.15.apk` | Git `v0.19.15` (`ff89551`) | **已在线** |
| 38 | R11.2.16 | `0.19.16` | `36` | `2026-12-20` | 正式发布版本 | `qibianci-r11.2.16.apk` | Git `v0.19.16` (`23faaea`) | **已在线** |
| 39 | R11.2.17 | `0.19.17` | `37` | `2026-12-20` | 正式发布版本 | `qibianci-r11.2.17.apk` | Git `v0.19.17` (`695558d`) | **已在线** |
| 40 | R11.2.18 | `0.19.18` | `38` | `2026-12-20` | 正式发布版本 | `qibianci-r11.2.18.apk` | Git `v0.19.18` (`a0d7e1f`) | **已在线** |
| 41 | R11.2.19 | `0.19.19` | `39` | `2026-12-20` | 正式发布版本 | `qibianci-r11.2.19.apk` | Git `v0.19.19` (`f30fdf8`) | **已在线** |
| 42 | R11.2.20 | `0.19.20` | `40` | `2026-12-22` | 正式发布版本 | `qibianci-r11.2.20.apk` | Git `v0.19.20` (`20c2c9f`) | **已在线** |
| 43 | R11.2.21 | `0.19.21` | `41` | `2026-12-22` | 正式发布版本 | `qibianci-r11.2.21.apk` | Git `v0.19.21` (`2334a63`) | **已在线** |
| 44 | R11.2.22 | `0.19.22` | `42` | `2026-12-24` | 正式发布版本 | `qibianci-r11.2.22.apk` | Git `v0.19.22` (`444fa15`) | **已在线** |
| 45 | R11.2.23 | `0.19.23` | `43` | `2026-12-24` | 最新稳定测试版 (Latest) | `qibianci-r11.2.23.apk` | Git `v0.19.23` (`3bee08d`) | **已在线** |

---

## 二、逐版本 15 项完整档案卡

### 1. Stage 1（原型阶段，不建 Release）
- **版本名称**：Stage 1｜**versionName**：无｜**versionCode**：无｜**发布时间**：2026-11-22 之前（无法精确确认）｜**类型**：原型阶段
- **对应源码 / APK**：均缺失｜**SHA-256**：无
- **新增功能**：核心数据模型——IndexedDB `qibianci` v1、顺序/固定乱序双轨、分份、导入清洗、七遍间隔调度原型。
- **功能优化 / Bug 修复**：无独立记录｜**技术变更**：确立 Vitest 单元测试基线。
- **测试情况**：仅 `进度日志.md` 概述（无独立报告）；真机未验证｜**已知问题**：无法重建，无原件。
- **资料来源**：档案一 `进度日志.md`、`我的取舍.md`｜**完整程度**：仅文字概述。

### Stage 2（`1.0` / `vc1` · Tag `stage2-v1.0`）
- **版本名称**：Stage 2｜**versionName**：`1.0`｜**versionCode**：`1`｜**发布时间**：`2026-11-22 17:06:12 +0800`｜**类型**：正式历史版本（仅 APK）
- **对应源码**：精确源码缺失（Tag 树仅含说明文件）
- **对应 APK**：`qibianci-stage2.apk`（`4,160,440` 字节）
- **主要新增功能**：落地首页、词库切换弹层、顺序/固定乱序双轨卡片、分份弹层与重新分份、词表导入页、待复习列表与 Capacitor Android 壳。
- **功能优化**：从 Stage 1 纯数据层原型推进至可安装运行的 Android 首版界面框架。
- **Bug 修复**：无独立变更报告记录（无源码与独立 Bug 文档）。
- **技术变更**：IndexedDB `qibianci` v1；确立包名 `com.qibianci.app` 与固定调试签名证书（SHA-256 `738c7b68...`）；APK 实测 `versionCode=1`、`versionName="1.0"`。
- **测试情况**：自动化=无独立自动化测试报告留存｜模拟器=无｜真机=未验证
- **已知问题**：精确源码缺失（Stage 3 之前未入 Git）；早期第一阶段 5 份旧文档误写 versionName 为空（已按 APK 实测 `1.0` 纠正）。
- **SHA-256**：APK `ecc71bd12003428aa630fd891cbda2d10a3471ddaf626b9d69db77f91de26bd2`｜源码 缺失
- **资料来源**：档案一 `04_RELEASE_APK/Stage2-Stage7/`｜**完整程度**：部分完整（原版 APK 完整；精确源码缺失）

### Stage 3（`0.3.0` / `vc3` · Tag `v0.3.0`）
- **版本名称**：Stage 3｜**versionName**：`0.3.0`｜**versionCode**：`3`｜**发布时间**：`2026-11-22 17:51:35 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-stage3-source-sanitized.zip（归档分支 `v0.3.0` / `459db1fd87`，89 文件）
- **对应 APK**：`qibianci-stage3.apk`（`4,154,813` 字节）
- **主要新增功能**：新增沉浸式背词卡（收起/展开释义、音标音节位、喇叭、例句位、难词本、改释义、回看/✓/进度）、学习页（约 5 组、每组 5 分钟、第 2 遍立刻巩固、30 分钟总上限、`commitStudiedWords` 写 `stage=2`）、草稿保存与断点恢复、设置页、开发选项时间偏移。
- **功能优化**：完善卡片状态切换与顺序/乱序轨迹查看体验。
- **Bug 修复**：无独立修复记录（为 Git 历史首条提交）。
- **技术变更**：IndexedDB `qibianci` v1；构建后续长期沿用的核心卡片与七遍学习状态流；`package.json` 仍为遗留 `0.1.0`（实际版本以 `build.gradle` `0.3.0 / vc3` 为准）。
- **测试情况**：自动化=Vitest 6 个文件 / 106 用例（历史记录）；Playwright `smoke.mjs` 7/7（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：第 3 遍复习入口此版仍为占位；无真机验证报告；`package.json` 版本号遗留 `0.1.0`。
- **SHA-256**：APK `cd6eca7296e441897529e97214ce37643495afcde848f79ea7c506a9776da62a`｜源码 `38494fc808bfbf97f9ea524d481b760705bf44a99be85b334af78be4859dbe80`（`qibianci-stage3-source-sanitized.zip`）
- **资料来源**：档案一 `Stage3/`（原 Git `90a5d9f`）+ APK｜**完整程度**：完整（净化源码 + 原版 APK；无原始独立 ZIP）

### Stage 4（`0.4.0` / `vc4` · Tag `v0.4.0`）
- **版本名称**：Stage 4｜**versionName**：`0.4.0`｜**versionCode**：`4`｜**发布时间**：`2026-11-22 17:56:32 +0800`｜**类型**：正式历史版本（仅 APK）
- **对应源码**：精确源码缺失（Tag 树仅含说明文件）
- **对应 APK**：`qibianci-stage4.apk`（`4,158,185` 字节）
- **主要新增功能**：新增真实复习会话页（按份+stage 取词、三键评价规则、✓已认识、犹豫计数、智能加练、难词本、改释义、回看最多 60 词且带 7 段刻痕）、等待态与提前复习。
- **功能优化**：将 Stage 3 学习页 30 分钟到点后的「第 3 遍占位」正式接入真实复习页。
- **Bug 修复**：无独立 Bug 报告留存。
- **技术变更**：IndexedDB `qibianci` v1；补充 `applyReviewRating` 核心复习规则单元测试；原始 Git 中 `stage4` 标签被自动流程合并指向 Stage 5 提交 `0435df3`，故无法无损分离 0.4.0 源码。
- **测试情况**：自动化=Vitest 7 个文件 / 112 用例（历史记录）；Playwright `smoke-review.mjs` 5/5（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：精确 `0.4.0` 源码缺失，本 Tag 仅含 `SOURCE_MISSING_NOTICE.md`，严禁以 Stage 5 源码冒充。
- **SHA-256**：APK `26dbac9457e562486d6fe2c14f4ad0f7487eadbdc8a133c5e60889cfc8f44641`｜源码 缺失
- **资料来源**：档案一 `qibianci-stage4.apk` + `进度日志.md`｜**完整程度**：部分完整（原版 APK 完整；精确源码缺失）

### Stage 5（`0.5.0` / `vc5` · Tag `v0.5.0`）
- **版本名称**：Stage 5｜**versionName**：`0.5.0`｜**versionCode**：`5`｜**发布时间**：`2026-11-22 18:05:52 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-stage5-source-sanitized.zip（归档分支 `v0.5.0` / `c6c0e75851`，99 文件）
- **对应 APK**：`qibianci-stage5.apk`（`4,165,289` 字节）
- **主要新增功能**：新增词表页（显示开关、搜索、全部/标记/已认识、份筛选、行内发音/难词本/移除已认识）、速刷页、难词本面板（排列、直接复习、生成词本）、自主复习（按份、stage≥7）、`markedReviewLog` 独立日志。
- **功能优化**：首页主卡补齐词表、速刷、难词本与自主复习入口，形成完整背词复习生态。
- **Bug 修复**：无独立修复记录。
- **技术变更**：IndexedDB `qibianci` v1；难词本与七遍主进度分离（标记不改变 stage）；`package.json` 仍为遗留 `0.1.0`。
- **测试情况**：自动化=Vitest 7 个文件 / 117 用例（历史记录）；Playwright `smoke-phase5.mjs` 6/6（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：词表无独立音节列、听词表与自测（按当时需求不做）；无真机测试报告。
- **SHA-256**：APK `e2734affaec6de23bf036d4693cf6e584be6b5a0993c8c0ac5814f575db57bdd`｜源码 `00271911f759a8365aca54f351218859c0d59ecf5a1cd662c7751b7f46d4a01b`（`qibianci-stage5-source-sanitized.zip`）
- **资料来源**：档案一 `Stage5/`（原 Git `0435df3`）+ APK｜**完整程度**：完整（净化源码 + 原版 APK）

### Stage 6（`0.6.0` / `vc6` · Tag `v0.6.0`）
- **版本名称**：Stage 6｜**versionName**：`0.6.0`｜**versionCode**：`6`｜**发布时间**：`2026-11-22 18:15:50 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-stage6-source-sanitized.zip（归档分支 `v0.6.0` / `559a97e264`，111 文件）
- **对应 APK**：`qibianci-stage6.apk`（`4,354,293` 字节）
- **主要新增功能**：新增首页学习趋势卡（7/30 天、新学/复习双柱）、`src/data/activity.js`（今日新学、打卡 `kv.checkins`、连续天数）、每日 20:00 本地通知提醒（`@capacitor/local-notifications`）、JSON 整库备份导出/导入。
- **功能优化**：完善设置页基础开关与数据导入导出提示。
- **Bug 修复**：无独立修复记录。
- **技术变更**：IndexedDB `qibianci` v1；趋势按词去重统计（后续在 R1/R7 重构）；备份采用整库 JSON 覆盖导入模式。
- **测试情况**：自动化=Vitest 12 个文件 / 133 用例（历史记录）；Playwright `smoke-phase6.mjs` 6/6（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：本地通知未真机验证；趋势口径在 R1/R7 升级。
- **SHA-256**：APK `445c6573af899167b5dc80ff7dba7153671aab602c29cbc227b4c5b26e738b51`｜源码 `64b988e374f6ce21be7e50f17dffc0068aa371b6541580da65faeb0ab774947e`（`qibianci-stage6-source-sanitized.zip`）
- **资料来源**：档案一 `Stage6/`（原 Git `edf2e8c`）+ APK｜**完整程度**：完整（净化源码 + 原版 APK）

### Stage 7（`0.7.0` / `vc7` · Tag `v0.7.0`）
- **版本名称**：Stage 7｜**versionName**：`0.7.0`｜**versionCode**：`7`｜**发布时间**：`2026-11-22 18:32:02 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-stage7-source-sanitized.zip（归档分支 `v0.7.0` / `c7fceb2186`，114 文件）
- **对应 APK**：`qibianci-stage7.apk`（`4,355,825` 字节）
- **主要新增功能**：新增拼写模式（`src/core/spelling.js`，仅 `stage > 1` 普通复习开放，大小写/空格容错、`spellOk` 额度与 `spellSkipped` 跳遍）、WebView `speechSynthesis` 基础发音、音标/音节显示、通知权限与 `VIBRATE` 权限声明。
- **功能优化**：完成初始需求清单最终对照收尾。
- **Bug 修复**：无独立修复记录。
- **技术变更**：IndexedDB `qibianci` v1；仍为纯 WebView `speechSynthesis` 发音（尚未接入云端 TTS 或原生系统 TTS）。
- **测试情况**：自动化=Vitest 13 个文件 / 141 用例（历史记录）；Playwright `smoke-phase7.mjs` 5/5（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：当时“不做清单”中的极速自测、首页双 Tab 与本地 AI 在后续 R1/R4/R10 逐步演进加入；真机未验证。
- **SHA-256**：APK `0169f9f335424608c8459ff27bf19049b7e0abab717fd9e69422f76617949637`｜源码 `4e74775bbb3578b10eac3693d8ef2aa20ba2b8944b3518b66a4b7d5b85cfb5c0`（`qibianci-stage7-source-sanitized.zip`）
- **资料来源**：档案一 `Stage7/`（原 Git `c526b86`）+ APK｜**完整程度**：完整（净化源码 + 原版 APK）

### R1（`0.8.0` / `vc8` · Tag `v0.8.0`）
- **版本名称**：R1｜**versionName**：`0.8.0`｜**versionCode**：`8`｜**发布时间**：`2026-11-23 00:07:49 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r1-source-sanitized.zip（归档分支 `v0.8.0` / `02aac647c9`，120 文件）
- **对应 APK**：`qibianci-r1.apk`（`4,360,869` 字节）
- **主要新增功能**：新增极速自测（5 题 4 选 1、30 秒倒计时、即时反馈、结算与加入难词本，不改主进度）。
- **功能优化**：卡片统一默认收起、释义原位替换虚线框且不推动单词位置；趋势卡升级为 `dailyCounters` 按轨道+日期 `{new, review}` 计数柱状图与数值气泡。
- **Bug 修复**：消除展开释义时单词跳动影响视线的问题。
- **技术变更**：IndexedDB `qibianci` v1；趋势底层切换至 `dailyCounters` 计数结构，历史 R1 之前数据不回填。
- **测试情况**：自动化=Vitest 15 个文件 / 148 用例（历史记录）；Playwright `smoke-r1.mjs` 7/7（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：R1 之前的旧趋势数据不回填；真机未验证。
- **SHA-256**：APK `54cfccc5f79fbdb8d8cd30239e16050a815894b51ce1f50cb1d4a5e02e9393d7`｜源码 `50469f3639c36efba538c7be22fcb87fefd8c1db51e82d3a763e8666f6cb2803`（`qibianci-r1-source-sanitized.zip`）
- **资料来源**：档案一 `R1-R5/r1/`（原 Git `0c3c2dc`）+ APK｜**完整程度**：完整（净化源码 + 原版 APK）

### R2（`0.9.0` / `vc9` · Tag `v0.9.0`）
- **版本名称**：R2｜**versionName**：`0.9.0`｜**versionCode**：`9`｜**发布时间**：`2026-11-23 00:15:22 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r2-source-sanitized.zip（归档分支 `v0.9.0` / `e96345464b`，127 文件）
- **对应 APK**：`qibianci-r2.apk`（`4,407,277` 字节）
- **主要新增功能**：接入百度智能云 TTS（OAuth Token 缓存、`text2audio`、900 字节保守拆段、`CapacitorHttp` arraybuffer/base64 兼容）、离线 MP3 缓存、批量预下载（并发 2、重试 3、暂停取消、跳过已缓存）、设置「发音」分组、含语音缓存的 ZIP 备份（`backup.json` + `tts/index.json` + `tts/*.mp3`）。
- **功能优化**：保留纯 JSON 备份模式兼容旧版；默认导出自动剥离 `baiduKeys` 且永不导出 `access_token`。
- **Bug 修复**：无独立修复记录。
- **技术变更**：IndexedDB `qibianci` v2（新增 `tts` store）；IndexedDB 首次兼容升级至 **v2**（新增 `tts` store，缓存键使用 FNV-1a）；无破坏性迁移。
- **测试情况**：自动化=Vitest 17 个文件 / 154 用例（历史记录）；Playwright `smoke-r2.mjs` 8/8（历史记录，mock TTS）｜模拟器=无｜真机=未验证
- **已知问题**：真实百度 API 密钥与音色播放未真机验证。
- **SHA-256**：APK `8692b4c3f645cb0350215006a3c4cbbb7136de7c20718632c875a4631b140e78`｜源码 `72fe0eaf1e831e152fc8d59c541adac0951876a94b067e92a5f8a131ca84336e`（`qibianci-r2-source-sanitized.zip`）
- **资料来源**：档案一 `R1-R5/r2/`（原 Git `4535776`）+ APK｜**完整程度**：完整（净化源码 + 原版 APK）

### R3（`0.10.0` / `vc10` · Tag `v0.10.0`）
- **版本名称**：R3｜**versionName**：`0.10.0`｜**versionCode**：`10`｜**发布时间**：`2026-11-23 00:22:08 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r3-source-sanitized.zip（归档分支 `v0.10.0` / `9e19162f5d`，132 文件）
- **对应 APK**：`qibianci-r3.apk`（`4,413,317` 字节）
- **主要新增功能**：新增离线词典系统（CSV/TSV/JSON/TXT 导入、表头自动识别、ECDICT 预设、列映射、仅保留现有词库过滤、分块读取、2000 条批量写入）、词典自动补缺（导入与计划设置批量补全）、手动加词（最少份、双轨同步、去重）。
- **功能优化**：长释义截断展示并保留原词典优先逻辑；完善引号/换行/`\n` CSV 解析兼容。
- **Bug 修复**：无独立修复记录。
- **技术变更**：IndexedDB `qibianci` v3（新增 `dict` store）；IndexedDB 兼容升级至 **v3**（新增 `dict` store，键为小写单词）并一直稳定沿用至今（至 `v0.19.23`）。
- **测试情况**：自动化=Vitest 18 个文件 / 160 用例（历史记录）；Playwright `smoke-r3.mjs` 7/7（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：词典暂不随日常备份导出；超大词典导入性能未真机压测。
- **SHA-256**：APK `e1b1b2ed2eddeafb4d49d9ed43c595ee765feeb5d6f14b7ffe5a63f48a28d6c1`｜源码 `bf9d7d60874f8bbfb956fdc2c3a96b5a249ddc98ccd2aeafe77a979c6911948d`（`qibianci-r3-source-sanitized.zip`）
- **资料来源**：档案一 `R1-R5/r3/`（原 Git `d957f6a`）+ APK｜**完整程度**：完整（净化源码 + 原版 APK）

### R4（`0.11.0` / `vc11` · Tag `v0.11.0`）
- **版本名称**：R4｜**versionName**：`0.11.0`｜**versionCode**：`11`｜**发布时间**：`2026-11-23 00:31:06 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r4-source-sanitized.zip（归档分支 `v0.11.0` / `c46a7ec1bc`，135 文件）
- **对应 APK**：`qibianci-r4.apk`（`4,417,225` 字节）
- **主要新增功能**：新增 `kind: "word" | "sentence"` 单词/句子双模式、首页底部「单词 / 句子」双 Tab、句子导入（5 种分隔格式 + 两行一组自动识别 + 去重）、句子卡片（字号自适应、译文原位展开）、句表、句子速刷、难句本与生成句本（每份约 15 句）。
- **功能优化**：全部模块按词/句自动切换量词（词↔句）；按需求明确句子不提供自测、拼写与词典补全。
- **Bug 修复**：无独立修复记录。
- **技术变更**：IndexedDB `qibianci` v3；数据库保持 `qibianci` v3（仅增 `kind` 属性，兼容旧数据默认 `word`）。
- **测试情况**：自动化=Vitest 19 个文件 / 167 用例（历史记录）；Playwright `smoke-r4.mjs` 8/8（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：首页底部 Tab 真机安全区未实测。
- **SHA-256**：APK `c4bb752ca182849ab39ba1bd847809613afaaa7dc441f922a41d7f342cfa895a`｜源码 `ae2557a3ebbffa79a41c0d2caff934fe3d072f3532188a89a6c86802b92c3c38`（`qibianci-r4-source-sanitized.zip`）
- **资料来源**：档案一 `R1-R5/r4/`（原 Git `10e4185`）+ APK｜**完整程度**：完整（净化源码 + 原版 APK）

### R5（`0.12.0` / `vc12` · Tag `v0.12.0`）
- **版本名称**：R5｜**versionName**：`0.12.0`｜**versionCode**：`12`｜**发布时间**：`2026-11-23 00:38:24 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r5-source-sanitized.zip（归档分支 `v0.12.0` / `9c03d53a14`，136 文件）
- **对应 APK**：`qibianci-r5.apk`（`4,418,724` 字节）
- **主要新增功能**：完成 Stage 7 旧 JSON 备份迁移验证（缺 `kind`、无 `backupVersion`、双轨、stage 保持）与 ZIP 音频备份往返校验。
- **功能优化**：统一优化词性格式展示与自测提示文案；执行 R1–R5 全量回归验收。
- **Bug 修复**：完成多处边界自查与提示一致性修复。
- **技术变更**：IndexedDB `qibianci` v3；为原始早期 Git 仓库 `r5` 标签最终收尾节点；源码 ZIP 打包时间晚于提交（`2026-11-24 17:45`），属后补归档且已去 keystore 净化。
- **测试情况**：自动化=历史及档案一第二轮独立复测：Vitest 19 个文件 / 167 用例全过、`npm run build` 成功；Playwright R1–R5（7/7、8/8、7/7、8/8、4/4）全过｜模拟器=无｜真机=未验证
- **已知问题**：`package.json` 仍遗留 `0.1.0`（实际以 `build.gradle` `0.12.0 / vc12` 为准）；真机未验证。
- **SHA-256**：APK `1ecc059bbdca645f44b9748a7987fc1ec78963ab66dc580a3b78d2bff9f123d2`｜源码 `411152a02da6b19f429aa021b050f52b96aab0da89e0aa78ec3b9bb3a5e813da`（`qibianci-r5-source-sanitized.zip`）
- **资料来源**：档案一 `R1-R5/r5/`（原 Git `bd6824f`）+ 原版净化 ZIP + APK｜**完整程度**：完整（Git 快照 + 独立净化源码 ZIP + 原版 APK）

### R6（`0.13.0` / `vc13` · Tag `v0.13.0`）
- **版本名称**：R6｜**versionName**：`0.13.0`｜**versionCode**：`13`｜**发布时间**：`2026-11-25 00:43:48 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r6-source-sanitized.zip（归档分支 `v0.13.0` / `f1375e9123`，195 文件）
- **对应 APK**：`qibianci-r6.apk`（`4,540,926` 字节）
- **主要新增功能**：新增统一 TTS 引擎（`src/platform/tts/engine.js`、`baidu.js`、`tencent.js`）、腾讯云 TTS（`TC3-HMAC-SHA256`、`TextToVoice 2019-08-23`、140 字符分段）、评价按钮触觉震动（`@capacitor/haptics`）、词典格式说明页与 `definition` 字段兜底。
- **功能优化**：句子学习/复习模式改为「看中文背英文」；双云 TTS 缓存按服务商隔离并兼容旧百度 legacy 缓存。
- **Bug 修复**：双云密钥独立保存并默认从备份中排除，消除串键与泄露风险。
- **技术变更**：IndexedDB `qibianci` v3；无原始 Git 历史（R5 之后脱离 Git）；实测 ZIP 内 `build.gradle` 为 `0.13.0 / vc13`（纠正档案一旧 TSV 笔误）。
- **测试情况**：自动化=Vitest 21 个文件 / 185 用例（历史记录）；Playwright 11 脚本 75 步通过（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：未接腾讯云实时 WebSocket 流式播放；真实密钥、音色与震动未真机验证。
- **SHA-256**：APK `f664641730de1eb2420adf7077fa6881c24d5680137cf263eb15a460f70bc982`｜源码 `a2889f75b2bd8cb5b9e5b2c23d2f60eae0beb760859921380b1f9e6813e0e97d`（`qibianci-r6-source-sanitized.zip`）
- **资料来源**：档案一 `qibianci-r6-source-sanitized.zip` + APK｜**完整程度**：完整（净化源码 ZIP + 原版 APK；无原始 Git 历史）

### R7（`0.14.0` / `vc14` · Tag `v0.14.0`）
- **版本名称**：R7｜**versionName**：`0.14.0`｜**versionCode**：`14`｜**发布时间**：`2026-11-26 17:47:38 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r7-source-sanitized.zip（归档分支 `v0.14.0` / `b9ae8f7afb`，198 文件）
- **对应 APK**：`qibianci-r7.apk`（`4,430,239` 字节）
- **主要新增功能**：新增学习页单词自动发音（`study.js`、`autoSpokenCards` 去重、失败静默、设置项 `autoSpeakWord` 默认开启）；趋势卡新增按内容类型合并正/逆序的 `getTrendPair()` 单词/句子双视图。
- **功能优化**：首页趋势图更清晰地区分单词与句子学习量，保留原始 `dailyCounters` 只读。
- **Bug 修复**：无独立 Bug 报告留存。
- **技术变更**：IndexedDB `qibianci` v3；实测 ZIP 内 `build.gradle` 为 `0.14.0 / vc14`（纠正档案一旧 TSV 笔误）。
- **测试情况**：自动化=Vitest 21 个文件 / 186 用例（历史记录）；Playwright 12 脚本 85 步通过（含自动播放与趋势专项）｜模拟器=无｜真机=未验证
- **已知问题**：历史趋势键不回填；真实 TTS 自动播放未真机验证。
- **SHA-256**：APK `434c37a37ea8a59b2379cc84da1ec5507509dff2c81ac281499b9dad5a56446e`｜源码 `7d798c5d1cf18674a57e231282e4fbea0ecadffb3c6692ab5df17853c05e062a`（`qibianci-r7-source-sanitized.zip`）
- **资料来源**：档案一 `qibianci-r7-source-sanitized.zip` + APK｜**完整程度**：完整（净化源码 ZIP + 原版 APK；无原始 Git 历史）

### R8（`0.15.0` / `vc15` · Tag `v0.15.0`）
- **版本名称**：R8｜**versionName**：`0.15.0`｜**versionCode**：`15`｜**发布时间**：`2026-11-29 10:12:06 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r8-source-sanitized.zip（归档分支 `v0.15.0` / `4c5f4da9a7`，173 文件）
- **对应 APK**：`qibianci-r8.apk`（`4,439,111` 字节）
- **主要新增功能**：新增规则启发式句子逐词解析（`src/core/sentenceAnalysis.js` 分词、不规则表、规则候选、词典验证、语境/语法作用/时态）与底部弹窗 `src/ui/sentenceLookup.js`（打开弹窗自动朗读点击单词）。
- **功能优化**：自动发音从学习页全面扩展至复习全入口（`reviewPage.js` 覆盖到期/提前/普通/难词本/自主复习）。
- **Bug 修复**：无独立修复记录。
- **技术变更**：IndexedDB `qibianci` v3；实测 ZIP 内 `build.gradle` 为 `0.15.0 / vc15`（纠正档案一旧 TSV 笔误）。
- **测试情况**：自动化=Vitest 22 个文件 / 198 用例（历史记录）；Playwright `smoke-r8.mjs` 12/12、全量 13 脚本 97 步通过｜模拟器=无｜真机=未验证
- **已知问题**：规则启发式在 `-er/-est` 等单词（如 `father`）存在误判（已在 R9 修复）；真机未验证。
- **SHA-256**：APK `5c57f64f4a36e87011243d686ab4d0afbe668d311c2fd248cfd5b30d342fd5af`｜源码 `9128f779238a7056651f9a94ec498b1feaea5a2e3dfdd1b0f2f969d18b0d71c9`（`qibianci-r8-source-sanitized.zip`）
- **资料来源**：档案一 `qibianci-r8-source-sanitized.zip` + APK｜**完整程度**：完整（净化源码 ZIP + 原版 APK；无原始 Git 历史）

### R9（`0.16.0` / `vc16` · Tag `v0.16.0`）
- **版本名称**：R9｜**versionName**：`0.16.0`｜**versionCode**：`16`｜**发布时间**：`2026-11-29 11:55:24 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r9-source-sanitized.zip（归档分支 `v0.16.0` / `46d08f3ac5`，189 文件）
- **对应 APK**：`qibianci-r9.apk`（`5,692,702` 字节）
- **主要新增功能**：引入纯离线统计/规则 NLP（`wink-nlp@2.4.0` + `wink-eng-lite-web-model@1.8.1`，MIT 许可随包内置），新建 `src/nlp/`（分词、词性、词形还原、浅层句法解析）；新增整句语法分析弹窗（`sentenceGrammar.js`：五种基本句型、从句、非谓语、介词短语、时态、语态）；新增单词/句子在线编辑、新增与删除（双轨同步、保留进度、NLP 缓存失效）。
- **功能优化**：重写句子逐词解析弹窗；词典查词收敛为精确匹配防误命中；NLP 句分析结果使用 160 句内存 LRU 缓存。
- **Bug 修复**：修复 `father` 被误解析为形容词、原型 `fath`、释义 Fathom 的典型 Bug（`BUG-001`）。
- **技术变更**：IndexedDB `qibianci` v3（`words[]` 新增可选 `pos` / `note`）；为防止与 R8（`vc15`）冲突引发降级失败，实际发布定为 `0.16.0 / vc16`（任务书原拟 `R6/vc13`）。
- **测试情况**：自动化=Vitest 24 个文件 / 218 用例（历史记录）；Playwright `smoke-r9.mjs` 7/7、`smoke-r9-edit.mjs` 8/8、全量 15 脚本 112 步与断网验证通过｜模拟器=无｜真机=未验证
- **已知问题**：winkNLP 不含统计依存句法，复杂长难句分析可能偏保守；真机未验证。
- **SHA-256**：APK `ffdb8e53447f8a2c82f93dfad0e45fbcc107a8366b545abf9d58dc2a837927b1`｜源码 `ba37a62a5f26926acb4e489721990fc4d899983a2384a0506a4fdd5716bc6a24`（`qibianci-r9-source-sanitized.zip`）
- **资料来源**：档案一 `qibianci-r9-source-sanitized.zip` + APK｜**完整程度**：完整（净化源码 ZIP + 原版 APK；无原始 Git 历史）

### R10（`0.17.0` / `vc17` · Tag `v0.17.0`）
- **版本名称**：R10｜**versionName**：`0.17.0`｜**versionCode**：`17`｜**发布时间**：`2026-11-29 17:35:02 +0800`｜**类型**：正式历史版本
- **对应源码**：R10_MINIMAL_SOURCE.zip（归档分支 `v0.17.0` / `30027e97fe`，915 文件）
- **对应 APK**：`qibianci-r10.apk`（`11,133,056` 字节）
- **主要新增功能**：新增 Android 原生系统 TTS（`SystemTtsPlugin.java` / `system` 服务商，免密钥离线发声）；首次集成 `llama.cpp` 原生 JNI 推理（CPU 后端，固定单模型 Qwen2.5-7B-Instruct Q4_K_M，2048 ctx、512 batch、4 线程、mmap）；新增 HTTP Range 断点下载/暂停取消/SAF 导入/流式 SHA-256 校验；新增学习/复习/速刷悬浮 AI 助手（附带词句与 NLP 上下文、30 条历史）。
- **功能优化**：在 `AndroidManifest.xml` 增加 `<queries>` 以支持 Android 11+ 枚举系统 TTS 服务；自动朗读支持整句。
- **Bug 修复**：适配新版 `llama.cpp` 移除 `use_mmap/use_mlock` API 变更；流式 token 返回原始 UTF-8 字节交 JS `TextDecoder` 解码，避开中文截断触发 `NewStringUTF` 崩溃。
- **技术变更**：IndexedDB `qibianci` v3；首次携带 `libqibianci_llm.so`（5,875,488 B，纯 CPU，`GGML_VULKAN=OFF`）。注：本版档案同时附带净化完整版（`dfc4df3f...`）与新版精简版（`baaa48c3...`）。
- **测试情况**：自动化=历史及档案一第二轮复测：Vitest 25 个文件 / 221 用例通过、`vite build` 成功；精简版主机端 CMake configure 通过；无 Playwright 冒烟｜模拟器=无｜真机=未验证（仅后续一加 Ace 5 口头反馈可加载回答但偏慢）
- **已知问题**：固定单模型且仅 CPU；原 R10 文档误写可直接覆盖降级 R9（R11 已纠正）；R10 原始源码打包误漏 `third_party/llama.cpp/src/models/`（R11 已补回）；下载无前台服务。
- **SHA-256**：APK `889d1b029cc227d7d7046f3f377a727ac0110c7bbd737b595d7e920273d026da`｜源码 `baaa48c3513ee4eec5ba9dd229d82aaeedf50b232ce1b9a626f2bf40b5392f3e`（`R10_MINIMAL_SOURCE.zip`）
- **资料来源**：档案一 `R10_FULL_SOURCE.zip` + `R10_MINIMAL_SOURCE.zip` + APK｜**完整程度**：完整（净化完整源码包 + 精简源码包 + 原版 APK；无原始 Git 历史）

### R11 WIP（未完成工作区，严禁冒充正式版）
- **版本名称**：R11 WIP｜**versionName**：`0.17.0`（未提升）｜**versionCode**：`17`（未提升）｜**文件时间**：`2026-11-29 18:43–18:46 +0800`
- **对应源码**：`06_R11_WIP/R11_WORKSPACE.zip`（`764,351` B，216 文件，SHA-256 `87b9d4b9170fd57ffd748627f275069a334b3d470b45487e119fed2ebfd8ec88`）｜**对应 APK**：无
- **主要内容**：含多模型目录、`aiRuntime.js`、`modelManagerPage.js`、`fabGeometry.js` 等部分草稿代码，未接路由/入口、缺 `third_party/llama.cpp` 与 `.so`。
- **测试情况**：无新测试（仍 R10 25 文件）｜不能独立编译｜真机未验证
- **资料来源**：档案一 `06_R11_WIP/`｜**完整程度**：WIP 残缺快照（不可发布）

### R11-0 初版构建（被 `R11-fix1` 替代，不单建 Release）
- **版本名称**：R11-0 初版｜**versionName**：`0.18.0`｜**versionCode**：`18`｜**日期**：`2026-11-29`
- **对应源码 / APK**：均未留存（历史文档记录 APK `10,524,581` B，SHA-256 `779cd1f7a84e1882576698dc12e09212efff149c224eecd0ac4f56ea096d90a8`）
- **状态**：同日被 `R11-fix1`（`5d79b2c9...`）替代，核心变更已并入 `v0.18.0` 说明。

### R11 / R11-fix1（`0.18.0` / `vc18` · Tag `v0.18.0`）
- **版本名称**：R11 / R11-fix1｜**versionName**：`0.18.0`｜**versionCode**：`18`｜**发布时间**：`2026-11-30 00:20:00 +0800`｜**类型**：正式历史版本（仅 APK）
- **对应源码**：精确源码缺失（Tag 树仅含说明文件）
- **对应 APK**：`qibianci-r11-0.18.0-vc18.apk`（`10,524,581` 字节）
- **主要新增功能**：统一 `model-catalog.json`（5 款 Qwen2.5：0.5B/1.5B 默认/3B/7B split/7B R10 兼容，固定 `hf-mirror.com` revision）；`ModelDownloadManager` 支持队列/断点续传/多文件原子提交；`ModelVerifier` 加载前全量 SHA-256 校验；`ModelOperationCoordinator` 并发状态机；AI 悬浮球自由拖动吸附记忆与模型中心/历史/性能页。
- **功能优化**：在 `R11-fix1`（即本附件 `5d79b2c9...`）中：CMake Debug/RelWithDebInfo 强制 `-O3`、改用显式 `decode_batch()` + `abort_callback` + 加载后真实 warmup、前端 `waitUntilReady()`；统一 TTS 语速持久化并修复句子自动朗读误触发。
- **Bug 修复**：补回 R10 误删的 `third_party/llama.cpp/src/models/`（`models.h` + 189 个 `.cpp`）；修复解码失败被静默当正常结束；修复 `ModelManagerPlugin` `JSONObject.keySet()` 等首次编译错误；纠正 R10 错误降级文档。
- **技术变更**：IndexedDB `qibianci` v3；JNI 签名变更（移除旧 R10 预编译 `.so`，改 CMake 源码构建）；引入 `android.overridePathCheck=true` 兼容中文路径。
- **测试情况**：自动化=Vitest `R11-0`: 28/241 → `R11-fix1`: 29/245 通过（含新增 `r11-tts-speed.test.js` 等）；历史 Gradle 编译与签名校验通过｜模拟器=无｜真机=未验证（用户反馈驱动了 R11-fix1，但无正式复测报告）
- **已知问题**：`R11-0` 初版 APK（`779cd1f7...`）未留存；`0.18.0` 独立精确源码包缺失（Tag 树仅含 `SOURCE_MISSING_NOTICE.md`）；句子朗读按钮在 `R11-fix1` 暂时移除（`R11.1` 已恢复手动按钮）。
- **SHA-256**：APK `5d79b2c9fdcf70217e6f1af3eaee3e9ead08b2840dff8ddc3895d2b54857c31d`｜源码 缺失
- **资料来源**：GitHub `archive-r9-to-r11.2.1` + 档案二 `R11交付说明.md` §1–§7｜**完整程度**：部分完整（R11-fix1 原版 APK 已由 GitHub 找回核实；`0.18.0` 精确源码包缺失）

### R11.1（`0.18.1` / `vc19` · Tag `v0.18.1`）
- **版本名称**：R11.1｜**versionName**：`0.18.1`｜**versionCode**：`19`｜**发布时间**：`2026-11-30 12:35:45 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r11-source.zip（归档分支 `v0.18.1` / `2496d6b5a7`，923 文件）
- **对应 APK**：`qibianci-r11.apk`（`8,727,521` 字节）
- **主要新增功能**：在句子卡片答案区恢复「朗读英文」手动按钮（`data-act="speak-sentence"`），仅点击触发、支持停止与切句停播。
- **功能优化**：重写 `src/core/aiPrompt.js` 系统提示词：不再无故拒绝通用知识问题、仅在有关联词句时注入学习上下文且系统段只注入一次；优化 `LocalLlmPlugin.java` 中 7B 内存不足提示文案（补充可用内存、体积、KV 缓冲与操作建议）。
- **Bug 修复**：消除空上下文污染普通聊天回答的问题；保留 `R11-fix1` 的禁用句子自动朗读保护，单词自动朗读不受影响。
- **技术变更**：IndexedDB `qibianci` v3；注：先前仓库 `VERSION_HISTORY.md` 误标此版“无文档待确认”，本次从档案二 `qibianci-r11-source.zip` 内 `R11交付说明.md` §8 与测试源码完整还原。ZIP 内 `package.json` 仍标 `0.18.0`，`build.gradle` 与 APK 为 `0.18.1 / vc19`。
- **测试情况**：自动化=Vitest 29 个文件 / 247 用例通过（新增 2 项 `r11-ai-prompt.test.js` 回归）；历史 Vite + Gradle 构建通过｜模拟器=无｜真机=未验证
- **已知问题**：`package.json` 版本字段滞后于 `build.gradle`（`0.18.0` vs `0.18.1`）；真机未验证。
- **SHA-256**：APK `dc21868b837babb39b7e775de777a81c0766944f663b3875f759391bdb77ea7a`｜源码 `caff800c8a2a8e3e08d0ed23fd00262077e2dd636bde362d4470470869a8d5d1`（`qibianci-r11-source.zip`）
- **资料来源**：档案二 `qibianci-r11-source.zip` + `qibianci-r11.apk`（含 `R11交付说明.md` §8）｜**完整程度**：完整（净化源码 ZIP + 原版 APK + 一手变更文档）

### R11.2（`0.19.0` / `vc20` · Tag `v0.19.0`）
- **版本名称**：R11.2｜**versionName**：`0.19.0`｜**versionCode**：`20`｜**发布时间**：`2026-11-30 13:36:23 +0800`｜**类型**：正式历史版本（仅 APK）
- **对应源码**：精确源码缺失（Tag 树仅含说明文件）
- **对应 APK**：`qibianci-r11.2.apk`（`30,400,688` 字节）
- **主要新增功能**：默认开启 `GGML_VULKAN=ON` 后端（内置 `third_party/vulkan-headers` + NDK 29 `glslc` + Zig 主机编译，保留 `-PqibianciCpuOnly`）；新增 `nativeBackendInfo()` 探测 ggml 真实设备与 Vulkan API 版本；新增 `backendPolicy.js` 四模式策略（CPU/GPU/自动/混合）与 `aiPerfPage.js` 真机性能统计页。
- **功能优化**：重构 `ModelOperationCoordinator` 支持 `beginLoadOrSwitch()` 热切换与 `FAILED` 状态自恢复；补充 10 个 JUnit 状态机测试。
- **Bug 修复**：修复热切换卡死与 `FAILED` 死胡同；消除仅凭编译宏假报 GPU 可用的假阳性。
- **技术变更**：IndexedDB `qibianci` v3；因首次默认编译 Vulkan 着色器与库，APK 体积升至 `30,400,688` B（后续 `0.19.1` 回落至 18.3 MB）。
- **测试情况**：自动化=Vitest 30 个文件 / 260 用例 + Android JVM JUnit 10 用例（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：源码包 `qibianci-r11.2-source.zip`（7,577,723 B / `5131cd66...`）缺失；且本版存在 `getModelRuntimeSettings` 缺失导入 Bug（`0.19.1` 已修）。
- **SHA-256**：APK `8472a245de23886f0967b00b524c43e71dd0e47201626c80cacd7101b943cb7c`｜源码 缺失
- **资料来源**：档案二 `qibianci-r11.2.apk` + `R11.2交付说明.md`｜**完整程度**：部分完整（原版 APK 完整；源码 ZIP `5131cd66...` 缺失）

### R11.2.1（`0.19.1` / `vc21` · Tag `v0.19.1`）
- **版本名称**：R11.2.1｜**versionName**：`0.19.1`｜**versionCode**：`21`｜**发布时间**：`2026-11-30 17:09:04 +0800`｜**类型**：正式历史版本
- **对应源码**：qibianci-r11.2.1-source.zip（归档分支 `v0.19.1` / `b4904a4ff8`，970 文件）
- **对应 APK**：`qibianci-r11.2.1.apk`（`18,331,997` 字节）
- **主要新增功能**：新增静态扫描测试覆盖 `src/**/*.js` 未导入调用；增加模型操作互斥锁 `modelOpBusy`、`settleBeforeModelOp()` 与 `isSameRuntime()` 实例复用。
- **功能优化**：GPU 模式限制 `n_ubatch <= 128` 并增加加载前显存预检（体积×比例×1.25+128MB）；按 GGUF `block_count` 截断层数。
- **Bug 修复**：补齐 `aiAssistant.js` 缺失的 `getModelRuntimeSettings` 导入（修复全模式聊天 `ReferenceError`）；混合模式层数上限强制 `<= nLayers - 1`；`qibianci_llm.cpp` 全量 JNI 边界包裹 `try/catch`（捕获 `vk::SystemError`）；`LocalLlmPlugin.java` 将 `backendInfo` 探测隔离至 native 单线程。
- **技术变更**：IndexedDB `qibianci` v3；APK 体积由 30.4 MB 优化收敛至 `18,331,997` B。
- **测试情况**：自动化=Vitest 31 个文件 / 268 用例 + Android JVM JUnit 10 用例（历史记录）｜模拟器=无｜真机=未验证
- **已知问题**：CPU 模式下 `devices=nullptr` 仍可能连带初始化 Vulkan（已在 `0.19.2` 修复）；`GGML_ABORT` 底层中止无法由 `try/catch` 捕获。
- **SHA-256**：APK `2c9c7e801a321b15e5486baacd143684fb98340f8b0261184da56b25db42b414`｜源码 `a5aadcb47c362b6fe2a3fb445fa5faf4ce43205fdcab44b206792d063c8dfa4c`（`qibianci-r11.2.1-source.zip`）
- **资料来源**：档案二 `qibianci-r11.2.1-source.zip` + `qibianci-r11.2.1.apk`｜**完整程度**：完整（净化源码 ZIP + 原版 APK + 修复报告）

### R11.2.2（`0.19.2` / `vc22` · GitHub Tag `v0.19.2`）
- **版本名称**：R11.2.2｜**versionName**：`0.19.2`｜**versionCode**：`22`｜**发布时间**：`2026-12-10 14:30:53 +0800`（Release `2026-12-17T13:23:45Z`）｜**类型**：正式发布版本
- **对应源码**：`qibianci-r11.2.2-source.zip`（SHA-256 `b6cde339c3a83a4bfc5d9d94799742bc11d2006f95705c2efe3389053ff91406`）+ Git Commit `65a72db643`
- **对应 APK**：`qibianci-r11.2.2.apk`（`18,349,733` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：修复 CPU 模式连带初始化 Vulkan（显式 `{CPU, NULL}` 设备列表）、按真实 `n_batch` 分块 prefill、上线 19 个细分原生错误码与三端环形诊断日志中心；Git `main` 导入基线（`65a72db`）。
- **测试情况**：自动化=Vitest 32/277 + JUnit 13/13 通过｜模拟器=无｜真机=未验证
- **SHA-256**：APK `d8e58b9ba6c4908c5457b193e4acb95b972ed6385c8383ea55e4ae7809de452b`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.2.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.3（`0.19.3` / `vc23` · GitHub Tag `v0.19.3`）
- **版本名称**：R11.2.3｜**versionName**：`0.19.3`｜**versionCode**：`23`｜**发布时间**：`2026-12-10 16:01:57 +0800`（Release `2026-12-17T13:22:25Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.3`（Commit `1416d0e187`）
- **对应 APK**：`qibianci-r11.2.3.apk`（`18,350,745` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：修复 C++ 日志 JSON 截断与 `system_clock` 时间戳、修复诊断测试未套 ChatML 模板、`READY` 状态允许管理非当前模型；导出分享改用 `Share.share({ files })` 并在 `finally` 清理缓存。
- **测试情况**：自动化=Vitest 32/278 + JUnit 17/17 通过｜模拟器=无｜真机=已通过（一加 Ace 5 常规与 CPU/GPU/自动 AI 正常；混合模式报错暂搁置）
- **SHA-256**：APK `1c78c1d62dacaee278f5c56c674ed07a3d493fd303be3ac3d27d288ce9de895f`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.3.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.4（`0.19.4` / `vc24` · GitHub Tag `v0.19.4`）
- **版本名称**：R11.2.4｜**versionName**：`0.19.4`｜**versionCode**：`24`｜**发布时间**：`2026-12-11 09:56:05 +0800`（Release `2026-12-17T13:20:10Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.4`（Commit `da993039e1`）
- **对应 APK**：`qibianci-r11.2.4.apk`（`18,360,897` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：新增记忆强度检测模式（多单元勾选合并去重、四模式、1–30s 自定义限时）与跨单元统一「难词本」（`isUnifiedHardBank`，不改 DB v3）。
- **测试情况**：自动化=Vitest 33/288 通过 + 构建通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `dcde4b60cd5cb14b5baee9995875ee45705b957f123e97d5edde0597115acc3d`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.4.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.5（`0.19.5` / `vc25` · GitHub Tag `v0.19.5`）
- **版本名称**：R11.2.5｜**versionName**：`0.19.5`｜**versionCode**：`25`｜**发布时间**：`2026-12-17 17:56:28 +0800`（Release `2026-12-17T13:18:47Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.5`（Commit `48e352e89d`）
- **对应 APK**：`qibianci-r11.2.5.apk`（`18,375,253` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：难词本连对 2 次剔除与防误删放回、全 5 场景「↩ 上一个」撤回、统一 Capacitor Haptics 触觉反馈、词/句独立自动发音开关、多词表合并（`mergeBanksToNewBank`）、8 套预设主题与 10 项微交互动效。
- **测试情况**：自动化=Vitest 34/294 通过 + 构建通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `bd707edf9f1f1a65b622e4e9cc6131b8cf7ae96899cef6b269e731adb5fe2d1f`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.5.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.6（`0.19.6` / `vc26` · GitHub Tag `v0.19.6`）
- **版本名称**：R11.2.6｜**versionName**：`0.19.6`｜**versionCode**：`26`｜**发布时间**：`2026-12-17 20:01:11 +0800`（Release `2026-12-17T12:50:11Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.6`（Commit `bf661899cb`）
- **对应 APK**：`qibianci-r11.2.6.apk`（`18,379,149` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：修复切词库弹窗失效、总进度 0%、玻璃底栏错位与 18 处写死默认紫色；重构 2×2 大拇指方块自测与双环烟花、速刷/检测大牌面 3D 掀牌及 Apple Liquid Glass 底栏。
- **测试情况**：自动化=Vitest 35/298 通过 + 构建通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `07b4388bb0fc2ff7b7143496a72d071fe0d13410e2c88af94ad2adf6ac1a327a`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.6.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.7（`0.19.7` / `vc27` · GitHub Tag `v0.19.7`）
- **版本名称**：R11.2.7｜**versionName**：`0.19.7`｜**versionCode**：`27`｜**发布时间**：`2026-12-19 00:20:47 +0800`（Release `2026-12-18T16:22:10Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.7`（Commit `deefd04a06`）
- **对应 APK**：`qibianci-r11.2.7.apk`（`18,387,005` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：首页底栏常驻壳层 + 纯 GPU 透视放大水滴、全背词场景完整大小 3 层卡片堆叠与翻牌后划卡、1:1 视频级自测 8 射线微光爆闪与答错继续辨析、4 套 Web Audio 离线反馈音效。
- **测试情况**：自动化=Vitest 36/305（以原说明为准）+ 构建通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `733c6e9a961c839d4a281fe92d432689601579ff932b8d6fe0125bdeebbf101c`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.7.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.8（`0.19.8` / `vc28` · GitHub Tag `v0.19.8`）
- **版本名称**：R11.2.8｜**versionName**：`0.19.8`｜**versionCode**：`28`｜**发布时间**：`2026-12-19 13:56:50 +0800`（Release `2026-12-19T05:58:35Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.8`（Commit `4743f5f323`）
- **对应 APK**：`qibianci-r11.2.8.apk`（`18,388,053` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：支持删除未学习/空词库、空词库直接加词与空词表三向引导、导入文件自动取无扩展名文件名作为默认可编辑词库名。
- **测试情况**：自动化=Vitest 通过（见原说明）+ 构建通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `5fb6f86d1934d88323cc2143b499a5d60e38540136b10e2c5214f2310457b6d6`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.8.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.9（`0.19.9` / `vc29` · GitHub Tag `v0.19.9`）
- **版本名称**：R11.2.9｜**versionName**：`0.19.9`｜**versionCode**：`29`｜**发布时间**：`2026-12-19 14:41:40 +0800`（Release `2026-12-19T06:42:22Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.9`（Commit `0a81e1d90d`）
- **对应 APK**：`qibianci-r11.2.9.apk`（`18,954,045` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：新增坚果云 / 通用 WebDAV 每日自动全盘云备份与固定快照回滚（原生 `WebDavPlugin.java` / `OkHttp 4.12.0`，严禁上传密钥，默认流量+30次保留）；修复切库后底栏失灵、趋势气泡不随主题变色及 0 值显示。
- **测试情况**：自动化=Vitest 38/315 + Vite 209 模块 + Gradle 通过｜模拟器=无｜真机=已配坚果云，部分待真机复测
- **SHA-256**：APK `90c7e87073cc9b9bb05643014bf67519366881f6ec6d38d458f8ffad0244a365`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.9.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.10（`0.19.10` / `vc30` · GitHub Tag `v0.19.10`）
- **版本名称**：R11.2.10｜**versionName**：`0.19.10`｜**versionCode**：`30`｜**发布时间**：`2026-12-19 15:21:02 +0800`（Release `2026-12-19T07:21:50Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.10`（Commit `f4f843213a`）
- **对应 APK**：`qibianci-r11.2.10.apk`（`19,000,261` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：取消自测 30 秒强制交卷改为真实进度条与 `5/10/20` 题量切换；新增离线词典单独上传坚果云与换机一键恢复（`qibianci-dict.zip`）；显式启用 `v1+v2+v3` APK 签名。
- **测试情况**：自动化=Vitest 39/319 + 签名验证通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `88ae41da95398a3859ea89c662614481f90d9123d0f473e5a9fe711773b3705d`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.10.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.11（`0.19.11` / `vc31` · GitHub Tag `v0.19.11`）
- **版本名称**：R11.2.11｜**versionName**：`0.19.11`｜**versionCode**：`31`｜**发布时间**：`2026-12-19 15:57:05 +0800`（Release `2026-12-19T07:58:40Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.11`（Commit `83e8862ac1`）
- **对应 APK**：`qibianci-r11.2.11.apk`（`19,013,490` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：单单元难词 ↔ 记忆检测总难词本双向精准同步、主页分记词/句库、切卡瞬时正面复位、单库「清空学习记录」、自定义提醒时间+5s 测试通知、6 套预设主图标与相册自定义快捷图标。
- **测试情况**：自动化=Vitest 40/326 + Gradle + v2/v3 通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `1a87d6c6170cfae2147933b0a787c47ffddd171b0b9759d9e9b977cf9e9e571e`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.11.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.12（`0.19.12` / `vc32` · GitHub Tag `v0.19.12`）
- **版本名称**：R11.2.12｜**versionName**：`0.19.12`｜**versionCode**：`32`｜**发布时间**：`2026-12-19 16:32:42 +0800`（Release `2026-12-19T08:34:11Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.12`（Commit `79f3ce0dad`）
- **对应 APK**：`qibianci-r11.2.12.apk`（`19,025,211` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：重写原生 `AlarmManager.setAlarmClock()` 定时复习提醒引擎（解决 Doze 吞提醒与秒未清零问题），并重构设置页为 9 大区块单开手风琴抽屉。
- **测试情况**：自动化=Vitest 41/331 + Gradle 通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `a43bc77a7371910829636fde13383895191b34807cfe162541e6641b497de559`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.12.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.13（`0.19.13` / `vc33` · GitHub Tag `v0.19.13`）
- **版本名称**：R11.2.13｜**versionName**：`0.19.13`｜**versionCode**：`33`｜**发布时间**：`2026-12-19 16:39:08 +0800`（Release `2026-12-19T08:42:33Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.13`（Commit `7d2ef8e424`）
- **对应 APK**：`qibianci-r11.2.13.apk`（`19,025,925` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：建立全局 LIFO 返回栈并统一拦截 Android 系统侧边返回手势，修复弹层/子页误退回桌面。
- **测试情况**：自动化=Vitest 42/336 + Gradle 17s + v2/v3 通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `debcdb176b40b35cb2e9f939877991b708c8fce8bc0f66bc9fc2856e8b27ff25`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.13.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.14（`0.19.14` / `vc34` · GitHub Tag `v0.19.14`）
- **版本名称**：R11.2.14｜**versionName**：`0.19.14`｜**versionCode**：`34`｜**发布时间**：`2026-12-19 18:21:49 +0800`（Release `2026-12-19T10:23:05Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.14`（Commit `2f08ee1ece`）
- **对应 APK**：`qibianci-r11.2.14.apk`（`20,287,825` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：未分份单元难词直达复习、记忆检测默认单选当前词库与顶底双按钮、新学第 2 遍错词优先乱序巩固及近距智能加练修复。
- **测试情况**：自动化=Vitest 43/345 + Gradle 16s + v2/v3 通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `7cc28da25d838c66c1ec4712f85848ccce4a0ca35a98f88037169aec9cbc8269`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.14.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.15（`0.19.15` / `vc35` · GitHub Tag `v0.19.15`）
- **版本名称**：R11.2.15｜**versionName**：`0.19.15`｜**versionCode**：`35`｜**发布时间**：`2026-12-19 18:49:07 +0800`（Release `2026-12-19T10:59:00Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.15`（Commit `ff89551429`）
- **对应 APK**：`qibianci-r11.2.15.apk`（`19,027,498` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：分份弹窗改造为「打乱词顺序」真洗牌开关（Fisher-Yates 洗牌写回，1 份也会重排词序）。
- **测试情况**：自动化=Vitest 44/350 + Gradle 18s + v2/v3 通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `5fb68e5d29ae0aa47ad9d1a0fccd648d3d452e9dc8dbc602f6cf1846ea2afab3`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.15.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.16（`0.19.16` / `vc36` · GitHub Tag `v0.19.16`）
- **版本名称**：R11.2.16｜**versionName**：`0.19.16`｜**versionCode**：`36`｜**发布时间**：`2026-12-20 11:54:14 +0800`（Release `2026-12-20T03:56:25Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.16`（Commit `23faaea07d`）
- **对应 APK**：`qibianci-r11.2.16.apk`（`19,031,418` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：修复清空/撤回/自测选对后不再自动发音缺陷、设置页秒开与全应用提速优化、词库列表上下排序。
- **测试情况**：自动化=Vitest 45/360（以原说明为准）+ 构建通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `f9de910b478cb36ab41bece1d6e2de61dd1511cd4c182a2485cb5f092eb74f88`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.16.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.17（`0.19.17` / `vc37` · GitHub Tag `v0.19.17`）
- **版本名称**：R11.2.17｜**versionName**：`0.19.17`｜**versionCode**：`37`｜**发布时间**：`2026-12-20 13:12:37 +0800`（Release `2026-12-20T05:14:37Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.17`（Commit `695558dddc`）
- **对应 APK**：`qibianci-r11.2.17.apk`（`19,035,635` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：新拟态 Vol.2 分段底栏（根治飘字重影）、词库 4 模式拖拽排序（`dragReorder.js`）与主页待复习红标汇总弹窗。
- **测试情况**：自动化=Vitest 46/366 + v2/v3 通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `591b97c8af7ea4b39d0a161f7d6b6235692de275acac3ea31bcc91589909aafd`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.17.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.18（`0.19.18` / `vc38` · GitHub Tag `v0.19.18`）
- **版本名称**：R11.2.18｜**versionName**：`0.19.18`｜**versionCode**：`38`｜**发布时间**：`2026-12-20 14:36:50 +0800`（Release `2026-12-20T06:41:58Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.18`（Commit `a0d7e1f57b`）
- **对应 APK**：`qibianci-r11.2.18.apk`（`19,043,667` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：Portal 零偏移词库拖拽排序与非线性边缘自动滚动、1:1 酷安 WebGL 液态玻璃底栏（`dock-gl.js` 放大 1.28× / 折射 / RGB 彩边）。
- **测试情况**：自动化=Vitest 47/371 + JUnit 17 + 构建通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `e2fed8ffda8fcaa3be3af2410bde1fe680fc46e4743a7996a4f1ddc85dc5df96`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.18.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.19（`0.19.19` / `vc39` · GitHub Tag `v0.19.19`）
- **版本名称**：R11.2.19｜**versionName**：`0.19.19`｜**versionCode**：`39`｜**发布时间**：`2026-12-20 15:12:55 +0800`（Release `2026-12-20T07:14:47Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.19`（Commit `f30fdf8b42`）
- **对应 APK**：`qibianci-r11.2.19.apk`（`19,045,794` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：修复底栏点选瞬移、首页「单词/句子」双页 ViewPager 常驻轨道与酷安液态玻璃底栏同源弹簧 1:1 联动及屏幕横滑切页。
- **测试情况**：自动化=Vitest 48/375 + JUnit 17 + 构建通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `5d26c1d092f513167f44a8d8612eb234a8ffe4d211a3580b39fe047d967c3b0e`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.19.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.20（`0.19.20` / `vc40` · GitHub Tag `v0.19.20`）
- **版本名称**：R11.2.20｜**versionName**：`0.19.20`｜**versionCode**：`40`｜**发布时间**：`2026-12-22 16:03:30 +0800`（Release `2026-12-22T08:07:47Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.20`（Commit `20c2c9f3b5`）
- **对应 APK**：`qibianci-r11.2.20.apk`（`19,084,749` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：难词本三阶过渡（难词→观察中 12h/72h/168h→已毕业）、独立默认 5s 复测与 >70% 超时自动犹豫判定、跨词库易混词防串、专升本/四级离线考频分份。
- **测试情况**：自动化=Vitest 49/380 + Gradle 52s + v2/v3 通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `1c87540149a3747e391b75725350fe142fdee77b2b090c9a07f86268561d99f2`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.20.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.21（`0.19.21` / `vc41` · GitHub Tag `v0.19.21`）
- **版本名称**：R11.2.21｜**versionName**：`0.19.21`｜**versionCode**：`41`｜**发布时间**：`2026-12-22 17:05:14 +0800`（Release `2026-12-22T09:07:46Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.21`（Commit `2334a63ba8`）
- **对应 APK**：`qibianci-r11.2.21.apk`（`19,084,874` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：收紧易混词自动匹配精度（`limit=2`）、改用下划线连贯高亮、删除手动犹豫按钮恢复清爽 3 按钮栏并精简检测界面。
- **测试情况**：自动化=Vitest 50/385 + Gradle 51s + v2/v3 通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `716fe0e87a3ef6627eb3921f5660e436db89e27cc772d93842e4e1355d9e7e06`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.21.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.22（`0.19.22` / `vc42` · GitHub Tag `v0.19.22`）
- **版本名称**：R11.2.22｜**versionName**：`0.19.22`｜**versionCode**：`42`｜**发布时间**：`2026-12-24 12:27:05 +0800`（Release `2026-12-24T04:28:24Z`）｜**类型**：正式发布版本
- **对应源码**：Git Tag `v0.19.22`（Commit `444fa15e27`）
- **对应 APK**：`qibianci-r11.2.22.apk`（`19,110,238` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：修复翻牌背面易混词点击发音穿透问题（`BYPASS_SELECTOR` + `z-index: 3`），新增方案 A 固定搭配系统（内置专升本库 + 有道轻量联网缓存）。
- **测试情况**：自动化=Vitest 51/390 + Gradle 52s + v2/v3 通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `5d902044881c248526bccf696996b603a2c702f59826e641a1079a2cad42a026`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.22.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

### R11.2.23（`0.19.23` / `vc43` · GitHub Tag `v0.19.23`）
- **版本名称**：R11.2.23｜**versionName**：`0.19.23`｜**versionCode**：`43`｜**发布时间**：`2026-12-24 13:19:14 +0800`（Release `2026-12-24T05:20:39Z`）｜**类型**：当前最新稳定测试版 (Latest)
- **对应源码**：Git Tag `v0.19.23`（Commit `3bee08d807`）
- **对应 APK**：`qibianci-r11.2.23.apk`（`19,113,061` 字节）
- **核心变更（新增 / 优化 / 修复 / 技术）**：词表页上下双层紧凑重构（`原序 / A–Z`、难词本 `×` 移出、删除收进编辑弹窗）、重音拉丁字母全链路支持与启动无损自愈 `repairBrokenAccentedWords`、固定搭配升级为考试用法优先排序与全场景预取。
- **测试情况**：自动化=Vitest 52/395 + Vite 220 模块 + Gradle 47s + v2/v3 通过｜模拟器=无｜真机=待真机实测
- **SHA-256**：APK `2a8071379224903ccf9b493d14f02fddcc4767d5e34b9de454740daa89914f2e`
- **资料来源**：GitHub `tan886/qibianci` + `docs/history/release_backups_before_backfill/v0.19.23.original.md`｜**完整程度**：完整（源码 + APK + GitHub Release）

