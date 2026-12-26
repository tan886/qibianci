# GitHub Releases 补全计划与执行完成记录（RELEASE_BACKFILL_PLAN）

> **任务状态**：**✅ 已完成（Completed on 2026-12-26）**
> **最终审计报告**：见 [`FINAL_RELEASE_AUDIT.md`](FINAL_RELEASE_AUDIT.md) 与 [`RELEASE_POST_BACKFILL_AUDIT.md`](RELEASE_POST_BACKFILL_AUDIT.md)。

## 1. 任务总览与执行结果

| 项目 | 计划目标 | 最终线上结果（2026-12-26 实时 API 核验） |
|---|---|---|
| 原有在线 Releases | 23 个（`v0.19.2`–`v0.19.23` + `archive-r9-to-r11.2.1`） | 23 个全部无损保留并完成正文规范化（`v0.19.23` 保持 `Latest`） |
| 补建正式历史 Releases | 20 个（`stage2-v1.0`、`v0.3.0`–`v0.19.1`） | **✅ 20/20 已发布上线**（含全部 APK、净化源码 ZIP 与 `SHA256SUMS.txt`） |
| 孤立历史分支与标签 | `history/pre-git-archive` + 20 个新历史 Tag | **✅ 已推送**（`b4904a4ff8`，远端 Tags 总计 **43** 个） |
| 已有 Release 缺失附件补传 | `v0.19.2` 源码 ZIP + `v0.19.2–v0.19.5` `SHA256SUMS.txt`（共 5 项） | **✅ 5/5 已补传上线** |
| 目标 Releases 总数 | **43 个**（42 正式版 + 1 历史合集） | **✅ 43 个全部在线，`Latest = v0.19.23`** |
| `main` 分支保护 | 零生产代码改动、`v0.19.23` Tag 不移动 | **✅ 文档提交 `8a81589`、`f565319` 已推送，生产代码 0 改动，`v0.19.23` 仍指向 `3bee08d`** |
| 不建正式 Release 的 3 项记录 | `Stage 1`、`R11 WIP`、`R11-0 初版`（`779cd1f7...`） | **✅ 严格未创建 Release**（仅在台账与审计报告记录） |

### 执行经过说明
- `2026-12-25` 首次在未挂载仓库资源的独立会话中准备补全包并记录了权限阻塞；随后在已挂载 `tan886/qibianci` 的项目会话中下载 Google Drive 补全包 `Qibianci_GitHub_Backfill_Ready.zip`（SHA-256 `d995429644669cf7d1b5494631e391902dfc9961f8ede7d92eb000585916b9ce`），成功导入并推送 `history/pre-git-archive` 与 20 个历史 Tags。
- 执行附件上传时内置插件代理对 `uploads.github.com` 返回 `HTTP 401`，切换使用作用域限定的 GitHub PAT 后，于 **`2026-12-26`**（UTC `02:14–02:17Z` / `+0800` `10:14–10:17`）完成全部 20 个历史 Releases 创建、5 个补充附件上传、23 个既有 Releases 正文无损规范化及 `main` 纯文档提交推送。

## 2. 已完成的 20 个历史 Release 映射表

> **双日期说明**：下表同时保留「原始开发/构建日期（+0800）」与「GitHub 补录发布日期（2026-12-26）」，请勿混淆。
> **缺源码警示**：`stage2-v1.0`、`v0.4.0`、`v0.18.0`、`v0.19.0` 四个版本的精确历史源码确证缺失，Tag 树内仅含 `SOURCE_MISSING_NOTICE.md`；**严禁将 GitHub 自动生成的 `Source code (zip/tar.gz)` 冒充历史原始源码。**

| Tag | 版本 | vc | 归档 Commit | 原始开发日期 | GitHub 补录日期 | Release ID | APK 附件（字节 / SHA-256 前 12 位） | 源码附件 | 状态 |
|---|---|---:|---|---|---|---:|---|---|---|
| [`stage2-v1.0`](https://github.com/tan886/qibianci/releases/tag/stage2-v1.0) | Stage 2 (`1.0`) | `1` | `39e04b96e3` | `2026-11-22` | `2026-12-26` | `497948507` | `qibianci-stage2.apk` (4,160,440 B / `ecc71bd12003...`) | **精确源码缺失**（仅 `SHA256SUMS.txt`） | **已发布** |
| [`v0.3.0`](https://github.com/tan886/qibianci/releases/tag/v0.3.0) | Stage 3 (`0.3.0`) | `3` | `459db1fd87` | `2026-11-22` | `2026-12-26` | `497948560` | `qibianci-stage3.apk` (4,154,813 B / `cd6eca7296e4...`) | `qibianci-stage3-source-sanitized.zip` | **已发布** |
| [`v0.4.0`](https://github.com/tan886/qibianci/releases/tag/v0.4.0) | Stage 4 (`0.4.0`) | `4` | `750859e60d` | `2026-11-22` | `2026-12-26` | `497948608` | `qibianci-stage4.apk` (4,158,185 B / `26dbac9457e5...`) | **精确源码缺失**（仅 `SHA256SUMS.txt`） | **已发布** |
| [`v0.5.0`](https://github.com/tan886/qibianci/releases/tag/v0.5.0) | Stage 5 (`0.5.0`) | `5` | `c6c0e75851` | `2026-11-22` | `2026-12-26` | `497948784` | `qibianci-stage5.apk` (4,165,289 B / `e2734affaec6...`) | `qibianci-stage5-source-sanitized.zip` | **已发布** |
| [`v0.6.0`](https://github.com/tan886/qibianci/releases/tag/v0.6.0) | Stage 6 (`0.6.0`) | `6` | `559a97e264` | `2026-11-22` | `2026-12-26` | `497948853` | `qibianci-stage6.apk` (4,354,293 B / `445c6573af89...`) | `qibianci-stage6-source-sanitized.zip` | **已发布** |
| [`v0.7.0`](https://github.com/tan886/qibianci/releases/tag/v0.7.0) | Stage 7 (`0.7.0`) | `7` | `c7fceb2186` | `2026-11-22` | `2026-12-26` | `497948898` | `qibianci-stage7.apk` (4,355,825 B / `0169f9f33542...`) | `qibianci-stage7-source-sanitized.zip` | **已发布** |
| [`v0.8.0`](https://github.com/tan886/qibianci/releases/tag/v0.8.0) | R1 (`0.8.0`) | `8` | `02aac647c9` | `2026-11-23` | `2026-12-26` | `497948956` | `qibianci-r1.apk` (4,360,869 B / `54cfccc5f79f...`) | `qibianci-r1-source-sanitized.zip` | **已发布** |
| [`v0.9.0`](https://github.com/tan886/qibianci/releases/tag/v0.9.0) | R2 (`0.9.0`) | `9` | `e96345464b` | `2026-11-23` | `2026-12-26` | `497949019` | `qibianci-r2.apk` (4,407,277 B / `8692b4c3f645...`) | `qibianci-r2-source-sanitized.zip` | **已发布** |
| [`v0.10.0`](https://github.com/tan886/qibianci/releases/tag/v0.10.0) | R3 (`0.10.0`) | `10` | `9e19162f5d` | `2026-11-23` | `2026-12-26` | `497949080` | `qibianci-r3.apk` (4,413,317 B / `e1b1b2ed2edd...`) | `qibianci-r3-source-sanitized.zip` | **已发布** |
| [`v0.11.0`](https://github.com/tan886/qibianci/releases/tag/v0.11.0) | R4 (`0.11.0`) | `11` | `c46a7ec1bc` | `2026-11-23` | `2026-12-26` | `497949137` | `qibianci-r4.apk` (4,417,225 B / `c4bb752ca182...`) | `qibianci-r4-source-sanitized.zip` | **已发布** |
| [`v0.12.0`](https://github.com/tan886/qibianci/releases/tag/v0.12.0) | R5 (`0.12.0`) | `12` | `9c03d53a14` | `2026-11-23` | `2026-12-26` | `497949211` | `qibianci-r5.apk` (4,418,724 B / `1ecc059bbdca...`) | `qibianci-r5-source-sanitized.zip` | **已发布** |
| [`v0.13.0`](https://github.com/tan886/qibianci/releases/tag/v0.13.0) | R6 (`0.13.0`) | `13` | `f1375e9123` | `2026-11-25` | `2026-12-26` | `497949359` | `qibianci-r6.apk` (4,540,926 B / `f664641730de...`) | `qibianci-r6-source-sanitized.zip` | **已发布** |
| [`v0.14.0`](https://github.com/tan886/qibianci/releases/tag/v0.14.0) | R7 (`0.14.0`) | `14` | `b9ae8f7afb` | `2026-11-26` | `2026-12-26` | `497949410` | `qibianci-r7.apk` (4,430,239 B / `434c37a37ea8...`) | `qibianci-r7-source-sanitized.zip` | **已发布** |
| [`v0.15.0`](https://github.com/tan886/qibianci/releases/tag/v0.15.0) | R8 (`0.15.0`) | `15` | `4c5f4da9a7` | `2026-11-29` | `2026-12-26` | `497949591` | `qibianci-r8.apk` (4,439,111 B / `5c57f64f4a36...`) | `qibianci-r8-source-sanitized.zip` | **已发布** |
| [`v0.16.0`](https://github.com/tan886/qibianci/releases/tag/v0.16.0) | R9 (`0.16.0`) | `16` | `46d08f3ac5` | `2026-11-29` | `2026-12-26` | `497949930` | `qibianci-r9.apk` (5,692,702 B / `ffdb8e53447f...`) | `qibianci-r9-source-sanitized.zip` | **已发布** |
| [`v0.17.0`](https://github.com/tan886/qibianci/releases/tag/v0.17.0) | R10 (`0.17.0`) | `17` | `30027e97fe` | `2026-11-29` | `2026-12-26` | `497950092` | `qibianci-r10.apk` (11,133,056 B / `889d1b029cc2...`) | `R10_MINIMAL_SOURCE.zip` + `R10_FULL_SOURCE.zip` | **已发布** |
| [`v0.18.0`](https://github.com/tan886/qibianci/releases/tag/v0.18.0) | R11 / R11-fix1 (`0.18.0`) | `18` | `3c87313263` | `2026-11-30` | `2026-12-26` | `497950335` | `qibianci-r11-0.18.0-vc18.apk` (10,524,581 B / `5d79b2c9fdcf...`) | **精确源码缺失**（仅 `SHA256SUMS.txt`） | **已发布** |
| [`v0.18.1`](https://github.com/tan886/qibianci/releases/tag/v0.18.1) | R11.1 (`0.18.1`) | `19` | `2496d6b5a7` | `2026-11-30` | `2026-12-26` | `497950384` | `qibianci-r11.apk` (8,727,521 B / `dc21868b837b...`) | `qibianci-r11-source.zip` | **已发布** |
| [`v0.19.0`](https://github.com/tan886/qibianci/releases/tag/v0.19.0) | R11.2 (`0.19.0`) | `20` | `580436a67f` | `2026-11-30` | `2026-12-26` | `497950443` | `qibianci-r11.2.apk` (30,400,688 B / `8472a245de23...`) | **精确源码缺失**（仅 `SHA256SUMS.txt`） | **已发布** |
| [`v0.19.1`](https://github.com/tan886/qibianci/releases/tag/v0.19.1) | R11.2.1 (`0.19.1`) | `21` | `b4904a4ff8` | `2026-11-30` | `2026-12-26` | `497950494` | `qibianci-r11.2.1.apk` (18,331,997 B / `2c9c7e801a32...`) | `qibianci-r11.2.1-source.zip` | **已发布** |

## 3. 已完成的 23 个既有 Release 完善与补传
- 详见 [`docs/history/release_drafts/EXISTING_RELEASES_DIFF_SUMMARY.md`](docs/history/release_drafts/EXISTING_RELEASES_DIFF_SUMMARY.md)。
- **已于 `2026-12-26` 全部完成**：
  - `v0.19.2`：已补传 `qibianci-r11.2.2-source.zip`（`7,616,602` B / SHA-256 `b6cde339c3a83a4bfc5d9d94799742bc11d2006f95705c2efe3389053ff91406`）及 `SHA256SUMS.txt`；
  - `v0.19.3`、`v0.19.4`、`v0.19.5`：已补传 `SHA256SUMS.txt`（均与各自 APK 哈希核验一致）；
  - 全部 23 个既有 Releases（含 `archive-r9-to-r11.2.1` 追加 6 个独立版本导航表）已完成正文无损规范化（原文折叠保留，未删除任何旧附件），最后更新 `v0.19.23` 并保持 `Latest`。
