# GitHub 仓库与 `v0.19.9` 专项审计报告（GITHUB_AUDIT）

> [!IMPORTANT]
> **历史快照标注（2026-12-25 发布前快照 / Pre-Backfill Snapshot）**
> 本文件记录的是 **2026-12-25 补建历史 Releases 之前** 的原始实测证据（当时在线 `23` 个 Releases / `23` 个 Tags / `main` `29` 个提交），为保持可追溯性，**正文所有原始数据与表格均原样保留、未作删改**。
> **`2026-12-26` 补全上线后的实时状态（43 个 Releases / 43 个 Tags / `Latest = v0.19.23`）**，请查阅：
> - [`../../FINAL_RELEASE_AUDIT.md`](../../FINAL_RELEASE_AUDIT.md)
> - [`../../RELEASE_POST_BACKFILL_AUDIT.md`](../../RELEASE_POST_BACKFILL_AUDIT.md)

> **审计对象**：`https://github.com/tan886/qibianci`
> **审计时间**：2026-12-25（基于补建历史 Releases 前的实测快照，备份于 `docs/history/release_backups_before_backfill/`）

---

## 一、仓库基础现状

| 审计项 | 实测结果 |
|---|---|
| 仓库名称 / 地址 | `tan886/qibianci`（`https://github.com/tan886/qibianci`） |
| 可见性 | **Public**（注：历史文档 `KNOWN_ISSUES.md` / `VERSION_HISTORY.md` 曾记录早期设为 Private，当前 API 实测为 `private: false`） |
| 仓库权限 | 当前授权账号 `tan886` 具备 `admin: true`, `maintain: true`, `push: true`, `pull: true`, `triage: true` |
| 默认分支 | `main` |
| `main` 分支提交数（补建前） | `29` 个提交（最早 `ca9d967` `2026-12-10 10:46:54 +0800`，最新 `3bee08d` `2026-12-24 13:19:14 +0800`） |
| `main` 最新版本 | **`0.19.23`**（`R11.2.23` / `versionCode 43`） |
| 补建前 Git Tags | **23 个**：`archive-r9-to-r11.2.1` + `v0.19.2` 至 `v0.19.23`（22 个逐版 Tag） |
| 补建前 GitHub Releases | **23 个**：22 个独立正式版本（`v0.19.2`–`v0.19.23`，`v0.19.23` 为 `Latest`）+ 1 个历史归档合集（`archive-r9-to-r11.2.1`，内含 6 个 APK） |
| 仓库体积（`diskUsage`） | `7,973` KB（工作区解压约 `53 MB`，其中 `third_party/` 占 `40 MB`） |
| 自动化 CI | 无 `.github/workflows/` |

## 二、当前源码三处版本号一致性核查

| 文件 | 位置 | 实测值 | 一致性 |
|---|---|---|---|
| `package.json` | line 4 | `"version": "0.19.23"` | ✅ 一致 |
| `android/app/build.gradle` | lines 44–45 | `versionCode 43` / `versionName "0.19.23"` | ✅ 一致 |
| `src/ui/diagnosticsPage.js` | line 13 | `const APP_VERSION = '0.19.23';` | ✅ 一致 |
| `AGENTS.md`（规则文档） | line 9 | 仍写 `0.19.15` / `vc35` | ⚠️ **文档滞后（记录为冲突，本次未改动原规则文件）** |

## 三、`v0.19.9` 专项核查结论（7 项逐一回答）

针对任务书特别要求核查的 `https://github.com/tan886/qibianci/releases/tag/v0.19.9`：

| # | 核查问题 | 实测结论 |
|---|---|---|
| 1 | **`v0.19.9` 是否真实存在？** | **是，完全真实存在**（已发布非草稿，非预发布）。 |
| 2 | **对应哪个 Git 提交与时间？** | Tag `v0.19.9` → 附注标签 `ee4011cb98d9d8da2aa8739d09f2e51d79df9de7` → Commit **`0a81e1d90ddaa8321405646d2e9bb21eebef4b53`**（`feat: add Jianguoyun/WebDAV daily auto full backup and fix home tabbar/trend bugs (v0.19.9)`），提交时间 `2026-12-19 14:41:40 +0800`，Release 发布时间 `2026-12-19T06:42:22Z`。 |
| 3 | **APK 是否存在？大小与 SHA-256？** | **存在**。附件 `qibianci-r11.2.9.apk`（`18,954,045` 字节），SHA-256 `90c7e87073cc9b9bb05643014bf67519366881f6ec6d38d458f8ffad0244a365`；另附 `SHA256SUMS.txt`（`951` 字节）。 |
| 4 | **`versionCode` 是多少？** | **`versionCode 29`**（`versionName 0.19.9`，代号 `R11.2.9`）。 |
| 5 | **发布说明是否完整？** | **完整**（原文 `2,410` 字符，详述了 `WebDavPlugin.java` / `OkHttp 4.12.0` 坚果云每日自动全盘云备份、密钥隔离、30 次保留与固定快照回滚、3 项首页/主题 Bug 修复、Vitest `38 / 315` 测试及 APK 校验信息）。 |
| 6 | **是否存在比它更新的版本？** | **存在**。`v0.19.9` 之后已有 **`14` 个更新的正式版本**：`v0.19.10` (`vc30`) 至 **`v0.19.23` (`vc43`, Latest)**。 |
| 7 | **两个 DeepSeek 历史档案是否缺少这部分资料？** | **是，两份档案均缺少 `0.19.3–0.19.23` 全部内容**。原因明确：第一份档案止于 `R10` / `R11 WIP`（`2026-11-29`）；第二份档案止于 `0.19.2`（`R11.2.2`，`2026-11-30` 构建，`2026-12-10` 移交），且两个环境均无联网访问 GitHub 的能力，因此第二份档案在 `VERSION_LEDGER.md` 中诚实地将 `v0.19.9` 标注为“工作区无任何记录，待核实”。 |

## 四、补建前 GitHub Releases 缺口审计

1. **已覆盖区间**：`v0.19.2`（`R11.2.2 / vc22`）至 `v0.19.23`（`R11.2.23 / vc43`）共 22 个独立 Release；另 `archive-r9-to-r11.2.1` 合集内保存了 `R9`、`R10`、`0.18.0 (R11-fix1)`、`0.18.1`、`0.19.0`、`0.19.1` 共 6 个 APK（但缺乏各自独立的 Release 页面与源码）。
2. **完全缺失独立 Release 页面的正式版本（共 20 个）**：
   - `Stage 2`（`1.0 / vc1`）至 `Stage 7`（`0.7.0 / vc7`）共 6 个早期版本；
   - `R1`（`0.8.0 / vc8`）至 `R8`（`0.15.0 / vc15`）共 8 个迭代版本；
   - `R9`（`0.16.0 / vc16`）至 `R11.2.1`（`0.19.1 / vc21`）共 6 个版本（原仅在合集内）。
3. **已有 Release 格式差异**：
   - `v0.19.2`–`v0.19.5` 缺少 `SHA256SUMS.txt` 附件（`v0.19.6` 起才有）；
   - `v0.19.2` 缺少独立归档源码包 `qibianci-r11.2.2-source.zip`；
   - 现有 22 个 Release 正文排版不统一（例如 `v0.19.18`/`v0.19.19` 缺少“已知问题”与统一安装说明节），需在不删原正文、不替换附件的前提下无损规范化。

## 五、安全与合规检查（补建前）

- 全仓库 `git ls-files` 未发现 `*.keystore`、`*.jks`、`*.pem`、`*.key`、`local.properties` 或真实 API Key。
- 历史 `main` 中 `android/app/build.gradle` 仅引用未提交的调试签名文件名及 Android SDK 公开默认调试口令说明（无私钥实体）。
- `third_party/vulkan-headers/include/vulkan/vulkan_structs.hpp` 为仓库最大单文件（约 8.59 MB），远低于 GitHub 50 MB 警告线。
