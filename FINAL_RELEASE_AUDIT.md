# 最终 GitHub Releases 补全审计报告（FINAL_RELEASE_AUDIT）

> **审计日期**：2026-12-25｜**仓库**：https://github.com/tan886/qibianci

## 一、执行状态总结（诚实报告）

| 项目 | 数量 / 状态 | 说明 |
|---|---:|---|
| 补建前 GitHub 在线 Releases | **23 个** | `v0.19.2`–`v0.19.23`（22 个）+ `archive-r9-to-r11.2.1`（1 个） |
| **本次远端实际新增 Releases** | **0 个（受权限阻塞）** | 当前独立远程对话未在 Project Resources 挂载 `tan886/qibianci`，执行 `git push origin history/pre-git-archive` 返回 **`HTTP 403: Permission to tan886/qibianci.git denied to tan886`** |
| 本地已就绪待推送孤立历史分支 | **1 条** | `history/pre-git-archive`（20 个提交、零违禁文件、与 `main` 完全隔离） |
| 本地已就绪待推送历史 Tags | **20 个** | `stage2-v1.0`、`v0.3.0`–`v0.19.1`（未修改任何已有 23 个 Tag） |
| 本地已生成新建 Release 说明草稿 | **20 份** | `docs/history/release_drafts/new_releases/`（统一 9 段式中文） |
| 本地已备份并生成修订稿的已有 Releases | **23 份** | 备份位于 `release_backups_before_backfill/`，修订稿位于 `release_drafts/existing_revisions/`（原文 100% 折叠保留） |
| 补全完成后目标总 Releases | **43 个** | 42 个独立正式版本 + 1 个原归档合集（`v0.19.23` 保持 `Latest`） |
| 暂存就绪的发布附件 | **20 套目录** | `/home/antigravity/archive_audit/release_staging/<tag>/`（含对应原版 APK、净化源码 ZIP 或缺失声明、`SHA256SUMS.txt`） |

## 二、42 个正式版本 APK 与源码齐备总览

- **同时具备原版 APK + 确证净化源码（38 个版本）**：`Stage 3` (`0.3.0`)、`Stage 5–7` (`0.5.0–0.7.0`)、`R1–R10` (`0.8.0–0.17.0`)、`R11.1` (`0.18.1`)、`R11.2.1` (`0.19.1`)、以及 GitHub 已在线的 `v0.19.2`–`v0.19.23`。
- **具备原版 APK、精确源码确证缺失（4 个版本）**：`Stage 2` (`1.0 / vc1`)、`Stage 4` (`0.4.0 / vc4`)、`R11 / R11-fix1` (`0.18.0 / vc18`)、`R11.2` (`0.19.0 / vc20`)。对应归档 Tag 树内仅含 `SOURCE_MISSING_NOTICE.md`，绝不以其他版本源码冒充。
- **非正式记录（3 项，不建 Release）**：`Stage 1`、`R11 WIP`、`R11-0` 初版（`779cd1f7...`）。

## 三、手机端零电脑完成最后推送的步骤

由于本次独立远程会话不具备仓库写权限（`HTTP 403`），所有本地成果已打包为 Git bundle 与暂存发布包。如需由我在云端直接自动推送上线：
1. 在当前对话回复确认**「帮我把待推送发布包上传到 Google Drive」**（我将把 Git bundle + 20 套附件打包存入你的云端硬盘）；
2. 在手机端 Antigravity 左侧 **Projects → + 新建项目（Remote）→ + Add Resource → 勾选 GitHub `tan886/qibianci` + 挂载刚才的 Drive 文件**；
3. 在该项目内开新对话发一句**「运行 `docs/history/release_drafts/publish_all_releases.sh` 完成推送和 Releases 补全」**，即可一键零人工完成全部 43 个 Releases 发布！

## 四、已有 Releases 修订差异记录
详见 [`docs/history/release_drafts/EXISTING_RELEASES_DIFF_SUMMARY.md`](docs/history/release_drafts/EXISTING_RELEASES_DIFF_SUMMARY.md)。
