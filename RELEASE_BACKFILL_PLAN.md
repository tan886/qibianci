# GitHub Releases 补全计划（RELEASE_BACKFILL_PLAN）

## 1. 计划总览
- **已有在线 Releases**：**23 个**（`v0.19.2`–`v0.19.23` 共 22 个独立版本 + `archive-r9-to-r11.2.1` 合集）。
- **需补建正式 Releases**：**20 个**（`stage2-v1.0`、`v0.3.0`–`v0.19.1`），已在本地孤立分支 `history/pre-git-archive` 建立对应 Tag 并备齐全部附件与 9 段式说明草稿。
- **需无损完善的已有 Releases**：**23 个**（原文 100% 备份并折叠保留，不删除旧附件，仅补充统一结构与缺失校验文件）。
- **明确不建正式 Release 的 3 项记录**：`Stage 1`（无源码无 APK）、`R11 WIP`（未完成工作区 `0.17.0/vc17`）、`R11-0 初版`（`779cd1f7...`，被同日 `R11-fix1` 替代且无留存文件）。
- **当前远端执行障碍**：当前云端对话未绑定 Project Resources，代理返回 `HTTP 403`，**待用户在手机端新建挂载 `tan886/qibianci` 的 Project 对话后一键执行 `docs/history/release_drafts/publish_all_releases.sh`**。

## 2. 需补建的 20 个历史 Release 映射表

| Tag | 版本 | vc | 归档 Commit | APK 附件（字节 / SHA-256 前 12 位） | 源码附件 | 说明草稿 |
|---|---|---:|---|---|---|---|
| `stage2-v1.0` | Stage 2 (`1.0`) | `1` | `39e04b96e3` | `qibianci-stage2.apk` (4,160,440 B / `ecc71bd12003...`) | 精确源码缺失（仅声明） | `docs/history/release_drafts/new_releases/stage2-v1.0.md` |
| `v0.3.0` | Stage 3 (`0.3.0`) | `3` | `459db1fd87` | `qibianci-stage3.apk` (4,154,813 B / `cd6eca7296e4...`) | `qibianci-stage3-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.3.0.md` |
| `v0.4.0` | Stage 4 (`0.4.0`) | `4` | `750859e60d` | `qibianci-stage4.apk` (4,158,185 B / `26dbac9457e5...`) | 精确源码缺失（仅声明） | `docs/history/release_drafts/new_releases/v0.4.0.md` |
| `v0.5.0` | Stage 5 (`0.5.0`) | `5` | `c6c0e75851` | `qibianci-stage5.apk` (4,165,289 B / `e2734affaec6...`) | `qibianci-stage5-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.5.0.md` |
| `v0.6.0` | Stage 6 (`0.6.0`) | `6` | `559a97e264` | `qibianci-stage6.apk` (4,354,293 B / `445c6573af89...`) | `qibianci-stage6-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.6.0.md` |
| `v0.7.0` | Stage 7 (`0.7.0`) | `7` | `c7fceb2186` | `qibianci-stage7.apk` (4,355,825 B / `0169f9f33542...`) | `qibianci-stage7-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.7.0.md` |
| `v0.8.0` | R1 (`0.8.0`) | `8` | `02aac647c9` | `qibianci-r1.apk` (4,360,869 B / `54cfccc5f79f...`) | `qibianci-r1-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.8.0.md` |
| `v0.9.0` | R2 (`0.9.0`) | `9` | `e96345464b` | `qibianci-r2.apk` (4,407,277 B / `8692b4c3f645...`) | `qibianci-r2-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.9.0.md` |
| `v0.10.0` | R3 (`0.10.0`) | `10` | `9e19162f5d` | `qibianci-r3.apk` (4,413,317 B / `e1b1b2ed2edd...`) | `qibianci-r3-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.10.0.md` |
| `v0.11.0` | R4 (`0.11.0`) | `11` | `c46a7ec1bc` | `qibianci-r4.apk` (4,417,225 B / `c4bb752ca182...`) | `qibianci-r4-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.11.0.md` |
| `v0.12.0` | R5 (`0.12.0`) | `12` | `9c03d53a14` | `qibianci-r5.apk` (4,418,724 B / `1ecc059bbdca...`) | `qibianci-r5-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.12.0.md` |
| `v0.13.0` | R6 (`0.13.0`) | `13` | `f1375e9123` | `qibianci-r6.apk` (4,540,926 B / `f664641730de...`) | `qibianci-r6-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.13.0.md` |
| `v0.14.0` | R7 (`0.14.0`) | `14` | `b9ae8f7afb` | `qibianci-r7.apk` (4,430,239 B / `434c37a37ea8...`) | `qibianci-r7-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.14.0.md` |
| `v0.15.0` | R8 (`0.15.0`) | `15` | `4c5f4da9a7` | `qibianci-r8.apk` (4,439,111 B / `5c57f64f4a36...`) | `qibianci-r8-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.15.0.md` |
| `v0.16.0` | R9 (`0.16.0`) | `16` | `46d08f3ac5` | `qibianci-r9.apk` (5,692,702 B / `ffdb8e53447f...`) | `qibianci-r9-source-sanitized.zip` | `docs/history/release_drafts/new_releases/v0.16.0.md` |
| `v0.17.0` | R10 (`0.17.0`) | `17` | `30027e97fe` | `qibianci-r10.apk` (11,133,056 B / `889d1b029cc2...`) | `R10_MINIMAL_SOURCE.zip` | `docs/history/release_drafts/new_releases/v0.17.0.md` |
| `v0.18.0` | R11 / R11-fix1 (`0.18.0`) | `18` | `3c87313263` | `qibianci-r11-0.18.0-vc18.apk` (10,524,581 B / `5d79b2c9fdcf...`) | 精确源码缺失（仅声明） | `docs/history/release_drafts/new_releases/v0.18.0.md` |
| `v0.18.1` | R11.1 (`0.18.1`) | `19` | `2496d6b5a7` | `qibianci-r11.apk` (8,727,521 B / `dc21868b837b...`) | `qibianci-r11-source.zip` | `docs/history/release_drafts/new_releases/v0.18.1.md` |
| `v0.19.0` | R11.2 (`0.19.0`) | `20` | `580436a67f` | `qibianci-r11.2.apk` (30,400,688 B / `8472a245de23...`) | 精确源码缺失（仅声明） | `docs/history/release_drafts/new_releases/v0.19.0.md` |
| `v0.19.1` | R11.2.1 (`0.19.1`) | `21` | `b4904a4ff8` | `qibianci-r11.2.1.apk` (18,331,997 B / `2c9c7e801a32...`) | `qibianci-r11.2.1-source.zip` | `docs/history/release_drafts/new_releases/v0.19.1.md` |

## 3. 需完善的已有 23 个 Release
- 详见 [`docs/history/release_drafts/EXISTING_RELEASES_DIFF_SUMMARY.md`](docs/history/release_drafts/EXISTING_RELEASES_DIFF_SUMMARY.md)。
- 特别补充：`v0.19.2` 增补档案二 `qibianci-r11.2.2-source.zip`（SHA-256 `b6cde339c3a8...`）；`v0.19.2–v0.19.5` 增补 `SHA256SUMS.txt`；`archive-r9-to-r11.2.1` 末尾追加 6 个独立版本导航表。
