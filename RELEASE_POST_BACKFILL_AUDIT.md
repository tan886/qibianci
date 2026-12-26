# 七遍词（Qibianci）GitHub Releases 发布后最终审计报告（RELEASE_POST_BACKFILL_AUDIT）

> **审计时间**：`2026-12-26`（基于 GitHub 实时 REST API + 本地 Git 仓库与源码检查）
> **仓库地址**：https://github.com/tan886/qibianci（API 实测可见性：**Public**，`private: false`）
> **审计基线**：`main` 代码基线 `v0.19.23`（`R11.2.23 / versionCode 43`，Tag Commit `3bee08d8070367a3578000d08d8deb6279f9ef57`）
> **变更约束**：本次仅同步文档、索引与审计记录，未改动 `src/`、`android/`、`tests/`、`package.json`、`versionCode`，未重新发布 APK，未删除或覆盖任何现有 Release 或 Tag。

---

## 零、线上基线摘要

| 指标 | 实测值 | 说明 |
|---|---|---|
| 在线 Releases 总数 | **`43`** | **42** 条正式版本发布记录 + **1** 条历史档案汇总发布（`archive-r9-to-r11.2.1`）；草稿 `0`、预发布 `0` |
| `Latest` 标签 | **`v0.19.23`** | `R11.2.23 / versionCode 43`，发布时间 `2026-12-24T05:20:39Z`（`2026-12-24 13:20 +0800`） |
| 远端 Git Tags | **`43`** | 与 43 条 Releases 一一对应（`history/pre-git-archive` 上 20 个、`main` 上 22 个、`archive-r9-to-r11.2.1` 1 个） |
| 远端分支 | **`2`** | `main`（文档同步前 `f565319023`）与孤立历史分支 `history/pre-git-archive`（`b4904a4ff8`） |
| 生产代码改动 | **`0`** | `git diff 3bee08d -- src/ android/ tests/ scripts/ MODEL_CATALOG/ RELEASES/ DIAGNOSTICS/ .agents/ package.json package-lock.json vite.config.js capacitor.config.json` 为空 |

---

## 一、已确认项目（Confirmed）

### 1.1 Git Tag / Release / APK / 源码附件 / `SHA256SUMS.txt` 全量核验
- **42 / 42 正式版本 APK 校验通过（0 差异）**：逐条比对 GitHub API 返回的附件字节数、`digest`（SHA-256）与 [`docs/history/RELEASE_HISTORY.md`](docs/history/RELEASE_HISTORY.md)，全部一致。
- **42 / 42 正式版本 `SHA256SUMS.txt` 校验通过（0 差异）**：逐一下载全部 42 个线上 `SHA256SUMS.txt` 并解析其中 SHA-256 与同页对应附件 `digest` 交叉比对，全部一致。
- **18 / 18 源码 ZIP 附件校验通过（0 差异）**：16 份历史净化 ZIP + `v0.17.0` 完整净化包 `R10_FULL_SOURCE.zip`（`23,655,928` B，`dfc4df3f...`）+ `v0.19.2` 补传包 `qibianci-r11.2.2-source.zip`（`7,616,602` B，`b6cde339...`）全部与 [`docs/history/SOURCE_CODE_INDEX.md`](docs/history/SOURCE_CODE_INDEX.md) 核验一致。
- **6 / 6 历史合集 APK 一致性通过**：`archive-r9-to-r11.2.1` 内 6 个 APK（`R9`、`R10`、`R11/0.18.0`、`R11.1`、`R11.2`、`R11.2.1`）与对应独立 Release `v0.16.0`–`v0.19.1` 的 APK **逐字节（大小 + SHA-256）完全一致**。
- **23 个既有 Releases 无损规范化完成**：原文已备份至 `docs/history/release_backups_before_backfill/` 并以折叠块保留在正文末尾，未删除任何历史附件；`v0.19.2` 补传源码 ZIP 与 `SHA256SUMS.txt`，`v0.19.3–v0.19.5` 补传 `SHA256SUMS.txt`。

#### 全量 43 条线上 Releases 对应明细（含双日期）

| # | Tag | 版本 | vc | Tag Commit | 原始日期 | GitHub 发布/补录 | APK（字节 / SHA-256 前 12 位） | 源码附件 / 来源 | `SHA256SUMS.txt` | 状态 |
|---:|---|---|---:|---|---|---|---|---|---|---|
| 1 | [`stage2-v1.0`](https://github.com/tan886/qibianci/releases/tag/stage2-v1.0) | Stage 2 | `1` | `39e04b96e3` | `2026-11-22` | `2026-12-26` | `qibianci-stage2.apk` (4,160,440 B / `ecc71bd12003...`) | **精确源码缺失**（Tag 树仅 `SOURCE_MISSING_NOTICE.md`） | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 2 | [`v0.3.0`](https://github.com/tan886/qibianci/releases/tag/v0.3.0) | Stage 3 | `3` | `459db1fd87` | `2026-11-22` | `2026-12-26` | `qibianci-stage3.apk` (4,154,813 B / `cd6eca7296e4...`) | `qibianci-stage3-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 3 | [`v0.4.0`](https://github.com/tan886/qibianci/releases/tag/v0.4.0) | Stage 4 | `4` | `750859e60d` | `2026-11-22` | `2026-12-26` | `qibianci-stage4.apk` (4,158,185 B / `26dbac9457e5...`) | **精确源码缺失**（Tag 树仅 `SOURCE_MISSING_NOTICE.md`） | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 4 | [`v0.5.0`](https://github.com/tan886/qibianci/releases/tag/v0.5.0) | Stage 5 | `5` | `c6c0e75851` | `2026-11-22` | `2026-12-26` | `qibianci-stage5.apk` (4,165,289 B / `e2734affaec6...`) | `qibianci-stage5-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 5 | [`v0.6.0`](https://github.com/tan886/qibianci/releases/tag/v0.6.0) | Stage 6 | `6` | `559a97e264` | `2026-11-22` | `2026-12-26` | `qibianci-stage6.apk` (4,354,293 B / `445c6573af89...`) | `qibianci-stage6-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 6 | [`v0.7.0`](https://github.com/tan886/qibianci/releases/tag/v0.7.0) | Stage 7 | `7` | `c7fceb2186` | `2026-11-22` | `2026-12-26` | `qibianci-stage7.apk` (4,355,825 B / `0169f9f33542...`) | `qibianci-stage7-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 7 | [`v0.8.0`](https://github.com/tan886/qibianci/releases/tag/v0.8.0) | R1 | `8` | `02aac647c9` | `2026-11-23` | `2026-12-26` | `qibianci-r1.apk` (4,360,869 B / `54cfccc5f79f...`) | `qibianci-r1-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 8 | [`v0.9.0`](https://github.com/tan886/qibianci/releases/tag/v0.9.0) | R2 | `9` | `e96345464b` | `2026-11-23` | `2026-12-26` | `qibianci-r2.apk` (4,407,277 B / `8692b4c3f645...`) | `qibianci-r2-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 9 | [`v0.10.0`](https://github.com/tan886/qibianci/releases/tag/v0.10.0) | R3 | `10` | `9e19162f5d` | `2026-11-23` | `2026-12-26` | `qibianci-r3.apk` (4,413,317 B / `e1b1b2ed2edd...`) | `qibianci-r3-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 10 | [`v0.11.0`](https://github.com/tan886/qibianci/releases/tag/v0.11.0) | R4 | `11` | `c46a7ec1bc` | `2026-11-23` | `2026-12-26` | `qibianci-r4.apk` (4,417,225 B / `c4bb752ca182...`) | `qibianci-r4-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 11 | [`v0.12.0`](https://github.com/tan886/qibianci/releases/tag/v0.12.0) | R5 | `12` | `9c03d53a14` | `2026-11-23` | `2026-12-26` | `qibianci-r5.apk` (4,418,724 B / `1ecc059bbdca...`) | `qibianci-r5-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 12 | [`v0.13.0`](https://github.com/tan886/qibianci/releases/tag/v0.13.0) | R6 | `13` | `f1375e9123` | `2026-11-25` | `2026-12-26` | `qibianci-r6.apk` (4,540,926 B / `f664641730de...`) | `qibianci-r6-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 13 | [`v0.14.0`](https://github.com/tan886/qibianci/releases/tag/v0.14.0) | R7 | `14` | `b9ae8f7afb` | `2026-11-26` | `2026-12-26` | `qibianci-r7.apk` (4,430,239 B / `434c37a37ea8...`) | `qibianci-r7-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 14 | [`v0.15.0`](https://github.com/tan886/qibianci/releases/tag/v0.15.0) | R8 | `15` | `4c5f4da9a7` | `2026-11-29` | `2026-12-26` | `qibianci-r8.apk` (4,439,111 B / `5c57f64f4a36...`) | `qibianci-r8-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 15 | [`v0.16.0`](https://github.com/tan886/qibianci/releases/tag/v0.16.0) | R9 | `16` | `46d08f3ac5` | `2026-11-29` | `2026-12-26` | `qibianci-r9.apk` (5,692,702 B / `ffdb8e53447f...`) | `qibianci-r9-source-sanitized.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 16 | [`v0.17.0`](https://github.com/tan886/qibianci/releases/tag/v0.17.0) | R10 | `17` | `30027e97fe` | `2026-11-29` | `2026-12-26` | `qibianci-r10.apk` (11,133,056 B / `889d1b029cc2...`) | `R10_FULL_SOURCE.zip` + `R10_MINIMAL_SOURCE.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 17 | [`v0.18.0`](https://github.com/tan886/qibianci/releases/tag/v0.18.0) | R11 / R11-fix1 | `18` | `3c87313263` | `2026-11-30` | `2026-12-26` | `qibianci-r11-0.18.0-vc18.apk` (10,524,581 B / `5d79b2c9fdcf...`) | **精确源码缺失**（Tag 树仅 `SOURCE_MISSING_NOTICE.md`） | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 18 | [`v0.18.1`](https://github.com/tan886/qibianci/releases/tag/v0.18.1) | R11.1 | `19` | `2496d6b5a7` | `2026-11-30` | `2026-12-26` | `qibianci-r11.apk` (8,727,521 B / `dc21868b837b...`) | `qibianci-r11-source.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 19 | [`v0.19.0`](https://github.com/tan886/qibianci/releases/tag/v0.19.0) | R11.2 | `20` | `580436a67f` | `2026-11-30` | `2026-12-26` | `qibianci-r11.2.apk` (30,400,688 B / `8472a245de23...`) | **精确源码缺失**（Tag 树仅 `SOURCE_MISSING_NOTICE.md`） | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 20 | [`v0.19.1`](https://github.com/tan886/qibianci/releases/tag/v0.19.1) | R11.2.1 | `21` | `b4904a4ff8` | `2026-11-30` | `2026-12-26` | `qibianci-r11.2.1.apk` (18,331,997 B / `2c9c7e801a32...`) | `qibianci-r11.2.1-source.zip` | ✅ 一致 | 已发布（`2026-12-26` 补录） |
| 21 | [`archive-r9-to-r11.2.1`](https://github.com/tan886/qibianci/releases/tag/archive-r9-to-r11.2.1) | 历史档案合集 (R9–R11.2.1) | `16–21` | `65a72db643` | `2026-12-10` | `2026-12-17` | 6 个 APK（与 `v0.16.0–v0.19.1` 逐字节一致） | 合集页无源码附件（见各独立版） | 无独立文件（各独立版已附） | 已发布（合集；`2026-12-26` 补导航表） |
| 22 | [`v0.19.2`](https://github.com/tan886/qibianci/releases/tag/v0.19.2) | R11.2.2 | `22` | `65a72db643` | `2026-12-10` | `2026-12-17` | `qibianci-r11.2.2.apk` (18,349,733 B / `d8e58b9ba6c4...`) | Git `65a72db` + `qibianci-r11.2.2-source.zip` | ✅ 一致 | 已发布（`2026-12-26` 补传附件） |
| 23 | [`v0.19.3`](https://github.com/tan886/qibianci/releases/tag/v0.19.3) | R11.2.3 | `23` | `1416d0e187` | `2026-12-10` | `2026-12-17` | `qibianci-r11.2.3.apk` (18,350,745 B / `1c78c1d62dac...`) | Git `1416d0e` | ✅ 一致 | 已发布（`2026-12-26` 补传附件） |
| 24 | [`v0.19.4`](https://github.com/tan886/qibianci/releases/tag/v0.19.4) | R11.2.4 | `24` | `da993039e1` | `2026-12-11` | `2026-12-17` | `qibianci-r11.2.4.apk` (18,360,897 B / `dcde4b60cd5c...`) | Git `da99303` | ✅ 一致 | 已发布（`2026-12-26` 补传附件） |
| 25 | [`v0.19.5`](https://github.com/tan886/qibianci/releases/tag/v0.19.5) | R11.2.5 | `25` | `48e352e89d` | `2026-12-17` | `2026-12-17` | `qibianci-r11.2.5.apk` (18,375,253 B / `bd707edf9f1f...`) | Git `48e352e` | ✅ 一致 | 已发布（`2026-12-26` 补传附件） |
| 26 | [`v0.19.6`](https://github.com/tan886/qibianci/releases/tag/v0.19.6) | R11.2.6 | `26` | `bf661899cb` | `2026-12-17` | `2026-12-17` | `qibianci-r11.2.6.apk` (18,379,149 B / `07b4388bb0fc...`) | Git `bf66189` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 27 | [`v0.19.7`](https://github.com/tan886/qibianci/releases/tag/v0.19.7) | R11.2.7 | `27` | `deefd04a06` | `2026-12-19` | `2026-12-19` | `qibianci-r11.2.7.apk` (18,387,005 B / `733c6e9a961c...`) | Git `deefd04` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 28 | [`v0.19.8`](https://github.com/tan886/qibianci/releases/tag/v0.19.8) | R11.2.8 | `28` | `4743f5f323` | `2026-12-19` | `2026-12-19` | `qibianci-r11.2.8.apk` (18,388,053 B / `5fb6f86d1934...`) | Git `4743f5f` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 29 | [`v0.19.9`](https://github.com/tan886/qibianci/releases/tag/v0.19.9) | R11.2.9 | `29` | `0a81e1d90d` | `2026-12-19` | `2026-12-19` | `qibianci-r11.2.9.apk` (18,954,045 B / `90c7e87073cc...`) | Git `0a81e1d` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 30 | [`v0.19.10`](https://github.com/tan886/qibianci/releases/tag/v0.19.10) | R11.2.10 | `30` | `f4f843213a` | `2026-12-19` | `2026-12-19` | `qibianci-r11.2.10.apk` (19,000,261 B / `88ae41da9539...`) | Git `f4f8432` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 31 | [`v0.19.11`](https://github.com/tan886/qibianci/releases/tag/v0.19.11) | R11.2.11 | `31` | `83e8862ac1` | `2026-12-19` | `2026-12-19` | `qibianci-r11.2.11.apk` (19,013,490 B / `1a87d6c6170c...`) | Git `83e8862` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 32 | [`v0.19.12`](https://github.com/tan886/qibianci/releases/tag/v0.19.12) | R11.2.12 | `32` | `79f3ce0dad` | `2026-12-19` | `2026-12-19` | `qibianci-r11.2.12.apk` (19,025,211 B / `a43bc77a7371...`) | Git `79f3ce0` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 33 | [`v0.19.13`](https://github.com/tan886/qibianci/releases/tag/v0.19.13) | R11.2.13 | `33` | `7d2ef8e424` | `2026-12-19` | `2026-12-19` | `qibianci-r11.2.13.apk` (19,025,925 B / `debcdb176b40...`) | Git `7d2ef8e` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 34 | [`v0.19.14`](https://github.com/tan886/qibianci/releases/tag/v0.19.14) | R11.2.14 | `34` | `2f08ee1ece` | `2026-12-19` | `2026-12-19` | `qibianci-r11.2.14.apk` (20,287,825 B / `7cc28da25d83...`) | Git `2f08ee1` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 35 | [`v0.19.15`](https://github.com/tan886/qibianci/releases/tag/v0.19.15) | R11.2.15 | `35` | `ff89551429` | `2026-12-19` | `2026-12-19` | `qibianci-r11.2.15.apk` (19,027,498 B / `5fb68e5d29ae...`) | Git `ff89551` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 36 | [`v0.19.16`](https://github.com/tan886/qibianci/releases/tag/v0.19.16) | R11.2.16 | `36` | `23faaea07d` | `2026-12-20` | `2026-12-20` | `qibianci-r11.2.16.apk` (19,031,418 B / `f9de910b478c...`) | Git `23faaea` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 37 | [`v0.19.17`](https://github.com/tan886/qibianci/releases/tag/v0.19.17) | R11.2.17 | `37` | `695558dddc` | `2026-12-20` | `2026-12-20` | `qibianci-r11.2.17.apk` (19,035,635 B / `591b97c8af7e...`) | Git `695558d` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 38 | [`v0.19.18`](https://github.com/tan886/qibianci/releases/tag/v0.19.18) | R11.2.18 | `38` | `a0d7e1f57b` | `2026-12-20` | `2026-12-20` | `qibianci-r11.2.18.apk` (19,043,667 B / `e2fed8ffda8f...`) | Git `a0d7e1f` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 39 | [`v0.19.19`](https://github.com/tan886/qibianci/releases/tag/v0.19.19) | R11.2.19 | `39` | `f30fdf8b42` | `2026-12-20` | `2026-12-20` | `qibianci-r11.2.19.apk` (19,045,794 B / `5d26c1d092f5...`) | Git `f30fdf8` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 40 | [`v0.19.20`](https://github.com/tan886/qibianci/releases/tag/v0.19.20) | R11.2.20 | `40` | `20c2c9f3b5` | `2026-12-22` | `2026-12-22` | `qibianci-r11.2.20.apk` (19,084,749 B / `1c87540149a3...`) | Git `20c2c9f` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 41 | [`v0.19.21`](https://github.com/tan886/qibianci/releases/tag/v0.19.21) | R11.2.21 | `41` | `2334a63ba8` | `2026-12-22` | `2026-12-22` | `qibianci-r11.2.21.apk` (19,084,874 B / `716fe0e87a3e...`) | Git `2334a63` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 42 | [`v0.19.22`](https://github.com/tan886/qibianci/releases/tag/v0.19.22) | R11.2.22 | `42` | `444fa15e27` | `2026-12-24` | `2026-12-24` | `qibianci-r11.2.22.apk` (19,110,238 B / `5d902044881c...`) | Git `444fa15` | ✅ 一致 | 已发布（`2026-12-26` 规范正文） |
| 43 | [`v0.19.23`](https://github.com/tan886/qibianci/releases/tag/v0.19.23) | R11.2.23 | `43` | `3bee08d807` | `2026-12-24` | `2026-12-24` | `qibianci-r11.2.23.apk` (19,113,061 B / `2a8071379224...`) | Git `3bee08d` | ✅ 一致 | **已发布（Latest）** |

### 1.2 `v0.19.23` 当前技术状态已确认项
- **三处版本号同步**：`package.json:4`（`0.19.23`）、`android/app/build.gradle:44-45`（`versionCode 43` / `versionName "0.19.23"`）、`src/ui/diagnosticsPage.js:13`（`APP_VERSION = '0.19.23'`）完全一致。
- **签名方案**：`android/app/build.gradle:29-38` `signingConfigs.debug` 显式配置 `enableV1Signing = true`、`enableV2Signing = true`、`enableV3Signing = true`，使用仓外 `qibianci-debug.keystore`（全系列统一证书 SHA-256 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`）；`v0.19.10–v0.19.23` 发布说明记录 `apksigner` 校验 `v2+v3` 通过。`buildTypes.release` **无独立 `signingConfig`**。
- **R8 压缩与混淆**：`android/app/build.gradle:70-73` 中 `release` 为 `minifyEnabled false`，且当前全部发布包均为 `assembleDebug`，**R8 未启用**。
- **Mixed CPU+GPU（`hybrid` 模式）代码现状**：`src/platform/llm/backendPolicy.js`（`id: 'hybrid'`）、`LocalLlmPlugin.java` 与 `qibianci_llm.cpp` 均保留四模式策略、层数上限 `nLayers - 1`、显存预检与 CPU 显式 `{CPU, NULL}` 设备隔离。
- **旧问题源码核实（详细见 [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md)）**：
  - 已修复：`P1-1` 动态 JSON 拼接、`P1-2` `system_clock` 时间戳、`P1-3` ChatML 诊断模板与 `Share.share` 清理、`P1-4` `READY` 状态热管理非当前模型（JUnit `17/17`）。
  - **仍存在**：`SystemTtsPlugin.java:225-234`（无 `UtteranceProgressListener`）、`src/platform/tts/engine.js:339-346`（已配密钥离线不回退系统语音）、`src/data/ttsCache.js`（无容量上限/LRU）、`android/app/build.gradle:70-73`（无 R8/release 签名）、`CMakeLists.txt:64-74`（高 API `libvulkan.so` 存根）、根目录 `69` 份 `.md` 中 `48` 份与 `docs/history/**` 字节级重复。
- **自动化测试基线**：仓库现含 `52` 个 Vitest 测试文件（`v0.19.23` 发布说明记录 `52 / 395` 通过）、`android/app/src/test/java/` 含 `18` 个 `@Test`（业务 `17` + 模板 `1`）。注：本次审计容器无 `node_modules`，未重新执行 `npm test` 或 Gradle 构建。

---

## 二、待核实项目（Pending Verification）

| # | 项目 | 当前已知状态 | 下一步核实方式 |
|---:|---|---|---|
| 1 | **`v0.19.23 (vc43)` 全量真机实测** | 仅通过自动化单测与构建/签名校验，无真机安装验收报告 | 手机覆盖安装 `qibianci-r11.2.23.apk` 实测词表双层紧凑布局、`résumé` 自愈、考试用法搭配与预取 |
| 2 | **`v0.19.10–v0.19.22` 增量真机正式报告** | 仅 `0.19.3`、`0.19.5`、`0.19.9`、`0.19.20` 留有非正式反馈/截图线索 | 随 `v0.19.23` 一并回归验证闹钟提醒、返回栈、WebGL 底栏、难词三阶与易混词 |
| 3 | **Mixed CPU+GPU（`hybrid`）具体报错原因** | OnePlus Ace 5（Adreno 750）在 `0.19.3` 实测兼容性报错，已暂搁置 | 若未来重启排查，需真机导出三端诊断日志获取具体 `vk::SystemError` |
| 4 | **`P1-1 / P1-2 / P1-3` 真机复验** | 源码已修复，无最新真机诊断日志确认 | 在真机「三端诊断中心」运行一次诊断测试并导出 JSON 检查时间戳与字段完整性 |
| 5 | **`wink-eng-lite-web-model` 按需加载耗时** | 已通过 `src/nlp/engine.js:13-15` 动态 `import()` 懒加载，chunk 约 `3.8 MB` | 在目标 Android WebView 上实测首次点击句子解析耗时与内存峰值 |
| 6 | **Android 7.x（API 24/25）Vulkan 加载行为** | 链接高 API `libvulkan.so` 存根，目标机 Android 15 不受影响 | 若需兼容旧机，需在 API 24/25 环境实测 `System.loadLibrary` 降级表现 |
| 7 | **`third_party/llama.cpp` 上游精确 Commit** | 无 `.git` 目录，仅知 CMake 版本 `1.1.0` / `ggml 1.1.1` | 维持当前基线，暂无法追溯上游 exact commit |
| 8 | **根目录 48 份重复 `.md` 清理** | 与 `docs/history/**` 字节级完全重复，影响目录整洁度 | 需用户明确确认后再执行整理（本次未删除） |
| 9 | **`AGENTS.md:9` 与 `docs/handoff/CURRENT_ISSUES.md` 版本号滞后** | `AGENTS.md:9` 仍写 `0.19.15/vc35` | 遵守规则本次未改动 `AGENTS.md`，仅登记文档滞后 |

---

## 三、明确缺失项目（Confirmed Missing）

### 3.1 4 个正式版本确证缺失精确历史源码

> [!WARNING]
> 以下 4 个版本在 GitHub Releases 页面**仅提供原版 APK 与 `SHA256SUMS.txt`**，其对应孤立 Tag 树内**仅包含 `SOURCE_MISSING_NOTICE.md`**（1 个文件）。**GitHub Release 页面底部自动生成的 `Source code (zip)` 与 `Source code (tar.gz)` 仅包含该占位声明文件，绝不得将其冒充为对应版本的历史原始源码。**

| 版本 / Tag | vc | 线上留存附件 | Tag 树实测内容 | 缺失原因 |
|---|---:|---|---|---|
| `Stage 2` / [`stage2-v1.0`](https://github.com/tan886/qibianci/releases/tag/stage2-v1.0) | `1` | `qibianci-stage2.apk` + `SHA256SUMS.txt` | `['SOURCE_MISSING_NOTICE.md']` | 早于原始 Git 初始化，双历史档案均无源码 ZIP |
| `Stage 4` / [`v0.4.0`](https://github.com/tan886/qibianci/releases/tag/v0.4.0) | `4` | `qibianci-stage4.apk` + `SHA256SUMS.txt` | `['SOURCE_MISSING_NOTICE.md']` | 原始 Git 中 `stage4` 与 `stage5` 合并指向 `0435df3`（`0.5.0/vc5`），无法无损分离；绝不以 Stage 5 源码冒充 |
| `R11 / R11-fix1` / [`v0.18.0`](https://github.com/tan886/qibianci/releases/tag/v0.18.0) | `18` | `qibianci-r11-0.18.0-vc18.apk` + `SHA256SUMS.txt` | `['SOURCE_MISSING_NOTICE.md']` | 双档案仅留存 `0.18.1`（`qibianci-r11-source.zip`）与未完成的 `R11 WIP`，无 `0.18.0` 独立源码包 |
| `R11.2` / [`v0.19.0`](https://github.com/tan886/qibianci/releases/tag/v0.19.0) | `20` | `qibianci-r11.2.apk` + `SHA256SUMS.txt` | `['SOURCE_MISSING_NOTICE.md']` | 清单曾记录 `qibianci-r11.2-source.zip`（`7,577,723` B / `5131cd66...`），但实体文件缺失 |

### 3.2 3 项非正式记录（按规范不建 Release）
- **`Stage 1`**：原型阶段，源码与 APK 均缺失，仅文字概述。
- **`R11 WIP`**：未完成工作区（216 文件，`0.17.0/vc17` 未升版，不可编译），严禁建正式 Release。
- **`R11-0 初版`**：`0.18.0/vc18` 同日初版构建（`779cd1f7...`），无留存实体，已被 `R11-fix1`（`5d79b2c9...`）替代。

### 3.3 其他缺失项与安全主动排除项
- **缺失**：`R6–R11.2.1` 原始连续 Git 提交链（已以孤立分支 `history/pre-git-archive` 单点快照重建）；`R10` 首版精简 ZIP（`ac9080a4...`，已附新版精简包与完整净化包替代）；`R6–R11.2.2` 正式真机测试报告与 logcat；`archive-r9-to-r11.2.1` 合集页本身无独立 `SHA256SUMS.txt`（6 个 APK 校验文件已在各自独立 Release 提供）。
- **安全主动排除（有意不上传）**：`qibianci-debug.keystore` 私钥、未净化含私钥的旧源码 ZIP、约 `4.4 GB` GGUF 模型权重、`local.properties`、构建缓存及任何用户 API Key/网盘凭据。

---

## 四、历史补录双日期规范说明

为防止把补录上线时间误读为软件实际开发时间，所有涉及历史版本的文档与表格均执行**双日期并行标注**：

- **`2026-11-22` – `2026-11-30`（`+0800`）**：`Stage 2` – `R11.2.1`（`stage2-v1.0`、`v0.3.0`–`v0.19.1`）共 20 个版本的**原始开发/构建日期**（与归档分支 Tag Commit 时间一致）。
- **`2026-12-26`（UTC `02:14–02:17Z` / `+0800` `10:14–10:17`）**：上述 20 个历史 Releases 的**历史归档补录发布日期**，以及 `v0.19.2–v0.19.5` 补充附件上传与全部 23 个既有 Releases 正文无损规范化日期。
- **`2026-12-10` – `2026-12-24`**：`v0.19.2` – `v0.19.23` 的原始开发提交日期（其中 `v0.19.2`–`v0.19.6` 与 `archive-r9-to-r11.2.1` 于 `2026-12-17` 首次在 GitHub 上线，`v0.19.7`–`v0.19.23` 随提交当日上线）。

---

## 五、本次同步更新的文档清单

- [`README.md`](README.md)：更新为 43 个在线 Releases、`v0.19.23 / vc43` 测试/构建基线与当前技术状态摘要。
- [`docs/history/RELEASE_HISTORY.md`](docs/history/RELEASE_HISTORY.md)：全部 20 个历史版本标记为已发布（含双日期与 Release 链接），新增第 43 条合集核验节与 4 个缺源码警示。
- [`docs/history/VERSION_LEDGER.md`](docs/history/VERSION_LEDGER.md)：总表 20 个补录版同步为已发布状态，保留原始开发日期与全部档案卡。
- [`RELEASE_BACKFILL_PLAN.md`](RELEASE_BACKFILL_PLAN.md)：由旧的 `HTTP 403 / 待推送` 更新为 **`2026-12-26` 已完成**记录与 Release ID 映射。
- [`FINAL_RELEASE_AUDIT.md`](FINAL_RELEASE_AUDIT.md)：重写为基于线上 API 实测的 43 条 Releases 发布后审计报告。
- [`docs/history/GITHUB_AUDIT.md`](docs/history/GITHUB_AUDIT.md)：添加 **「2026-12-25 发布前历史快照」** 标注，原样保留全部发布前审计证据。
- [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md)：审计基线更新至 **`0.19.23 / vc43`**，增补签名方案、R8、Mixed CPU+GPU 与真机验证状态，逐项复核旧问题。
- [`docs/history/INDEX.md`](docs/history/INDEX.md)：同步发布后审计报告链接并将 `GITHUB_AUDIT.md` 标为发布前快照。
- [`RELEASE_POST_BACKFILL_AUDIT.md`](RELEASE_POST_BACKFILL_AUDIT.md)：本文件（最终汇总审计报告）。
