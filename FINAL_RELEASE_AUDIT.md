# 最终 GitHub Releases 发布后审计报告（FINAL_RELEASE_AUDIT）

> **审计日期**：`2026-12-26`（实时 GitHub API 实测）｜**仓库**：https://github.com/tan886/qibianci（Public）
> **补充详表**：见 [`RELEASE_POST_BACKFILL_AUDIT.md`](RELEASE_POST_BACKFILL_AUDIT.md)（区分已确认 / 待核实 / 缺失项目）。
> **发布前快照**：[`docs/history/GITHUB_AUDIT.md`](docs/history/GITHUB_AUDIT.md)（保留 `2026-12-25` 补建前 23 Releases 原件证据）。

## 一、执行结果总览（基于线上实时 API）

| 审计项目 | 线上实测结果 | 核验结论 |
|---|---:|---|
| GitHub 在线 Releases 总数 | **43 个** | **42 个独立正式版本** + **1 个历史档案汇总**（`archive-r9-to-r11.2.1`），全部 `draft: false`、`prerelease: false` |
| `Latest` 标签指向 | **`v0.19.23`** | 对应 `R11.2.23 / versionCode 43`，Tag 未移动（`3bee08d8070367a3578000d08d8deb6279f9ef57`） |
| 远端 Git Tags 总数 | **43 个** | 与 43 个 Releases **1:1 精确对应**（`history/pre-git-archive` 20 个 + `main` 22 个 + `archive-r9-to-r11.2.1` 1 个） |
| 远端分支 | **2 条** | `main`（`f565319023`）与孤立历史分支 `history/pre-git-archive`（`b4904a4ff8`） |
| 正式版 APK 与 `RELEASE_HISTORY.md` 核对 | **42 / 42 通过** | 字节数与 GitHub 附件 `digest`（SHA-256）**0 差异** |
| 正式版 `SHA256SUMS.txt` 内容核对 | **42 / 42 通过** | 逐一下载线上 `SHA256SUMS.txt` 与对应附件 `digest` 比对 **0 差异** |
| 源码 ZIP 附件核对 | **18 / 18 通过** | 含 16 份历史净化 ZIP + `R10_FULL_SOURCE.zip` + `v0.19.2` 补传 `qibianci-r11.2.2-source.zip`，与 `SOURCE_CODE_INDEX.md` **0 差异** |
| `archive-r9-to-r11.2.1` 合集内 6 APK 核对 | **6 / 6 通过** | 与 `v0.16.0`–`v0.19.1` 独立 Release APK 逐字节 SHA-256 完全一致 |
| `main` 生产代码改动 | **0 处** | `src/`、`android/`、`tests/`、`scripts/`、`package.json`、`versionCode 43` 完全未动 |

> 注：`2026-12-25` 首次在未挂载仓库资源的独立对话中曾受 `HTTP 403` 阻塞；`2026-12-26` 已在挂载 `tan886/qibianci` 的项目对话中完成全部推送、附件上传与正文无损规范化（详情见 [`RELEASE_BACKFILL_PLAN.md`](RELEASE_BACKFILL_PLAN.md)）。

## 二、42 个正式版本 + 1 个历史合集分类结论

- **同时具备原版 APK + 确证源码（38 个正式版本）**：`Stage 3`（`v0.3.0`）、`Stage 5–7`（`v0.5.0–v0.7.0`）、`R1–R10`（`v0.8.0–v0.17.0`，其中 `v0.17.0` 附 `R10_MINIMAL_SOURCE.zip` 与 `R10_FULL_SOURCE.zip`）、`R11.1`（`v0.18.1`）、`R11.2.1`（`v0.19.1`），以及 `main` 分支 `v0.19.2`（另附 `qibianci-r11.2.2-source.zip`）至 `v0.19.23`（`Latest`）。
- **具备原版 APK、确证缺失精确历史源码（4 个正式版本）**：`Stage 2`（[`stage2-v1.0`](https://github.com/tan886/qibianci/releases/tag/stage2-v1.0) / `vc1`）、`Stage 4`（[`v0.4.0`](https://github.com/tan886/qibianci/releases/tag/v0.4.0) / `vc4`）、`R11 / R11-fix1`（[`v0.18.0`](https://github.com/tan886/qibianci/releases/tag/v0.18.0) / `vc18`）、`R11.2`（[`v0.19.0`](https://github.com/tan886/qibianci/releases/tag/v0.19.0) / `vc20`）。对应线上 Release 仅附加原版 APK 与 `SHA256SUMS.txt`，归档 Tag 树内仅含 `SOURCE_MISSING_NOTICE.md`。**严禁将 GitHub 自动生成的 `Source code (zip)` / `Source code (tar.gz)` 冒充历史原始源码。**
- **历史档案汇总发布（1 个）**：[`archive-r9-to-r11.2.1`](https://github.com/tan886/qibianci/releases/tag/archive-r9-to-r11.2.1)（`2026-12-17` 发布，`2026-12-26` 追加 6 个独立版本导航表；内含 6 个 APK 与独立版 6/6 一致）。
- **非正式记录（3 项，严格不建 Release）**：`Stage 1`（原型，无源码无 APK）、`R11 WIP`（未完成工作区 `0.17.0/vc17`）、`R11-0 初版`（`779cd1f7...`，被同日 `R11-fix1` 替代且无留存实体）。

## 三、全部 43 条线上 GitHub Releases 逐条核验表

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

## 四、已有 23 个 Releases 正文规范化记录
详见 [`docs/history/release_drafts/EXISTING_RELEASES_DIFF_SUMMARY.md`](docs/history/release_drafts/EXISTING_RELEASES_DIFF_SUMMARY.md)（全部原正文均已备份于 `docs/history/release_backups_before_backfill/` 并折叠保留在各自 Release 末尾，未删除任何旧附件）。
