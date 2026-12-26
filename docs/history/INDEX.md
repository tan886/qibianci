# 历史文档索引

本目录是历史资料的**原文快照**。为保持可追溯性，文件内容未做任何改写；版本判断以 `PROJECT_STATUS.md` 和当前源码为准。

| 目录 | 内容 | 说明 |
|---|---|---|
| `00-项目总览/` | README、环境配置说明、进度日志、我的取舍、已知问题、源码交付说明、接手审计报告、THIRD_PARTY_NOTICES | 跨版本的项目级资料 |
| `01-R5/` | R5 当前功能实现情况 | 早期功能基线 |
| `02-R6/` | R6 测试报告、功能实现、功能修改说明 | |
| `03-R7/` | R7 功能实现、修改说明、趋势统计、数据兼容、自动播放测试 | |
| `04-R8/` | R8 测试报告、词形还原与语境解析、功能实现、修改说明 | NLP 引入阶段 |
| `05-R9/` | R9 测试报告、功能实现、修改说明、数据库兼容、NLP 技术选型与资源说明 | |
| `06-R10/` | R10 测试、修改、环境与构建、模型下载导入、许可证、数据兼容、已知问题 | 本地大模型阶段 |
| `07-R11/` | R11 实施计划、技术风险、测试、功能、交付、模型清单、升级兼容、性能、已知问题 | Vulkan/四模式阶段 |
| `08-R11.2/` | R11.2 测试报告、交付说明、已知问题与未验证清单 | |
| `09-R11.2.1/` | R11.2.1 修复报告 | 聊天导入缺失、闪退修复 |
| `10-R11.2.2/` | R11.2.2 修复报告 | 诊断日志、设备隔离、错误码细分 |
| `prompts/` | 历史提示词保存情况 | 见该目录 README |

## 使用建议

- 需要理解“为什么当时这样设计”时读历史文档。
- 需要知道“现在是什么行为”时读源码与 `docs/handoff/`。
- 历史文档中提到的测试数量、通过结论、已知问题，可能已被后续版本改变；冲突时不要覆盖当前源码，按 `START_HERE.md` 的优先级处理。

## 全历史恢复与审计总台账（2026-12-25 双 DeepSeek 档案 + GitHub 整合）

| 文件 / 目录 | 说明 |
|---|---|
| [`PROJECT_HISTORY.md`](PROJECT_HISTORY.md) | Stage 1 → v0.19.23 四阶段发展史与三棒档案衔接 |
| [`VERSION_LEDGER.md`](VERSION_LEDGER.md) | 全部 45 条版本记录（42 正式版 + 3 非正式记录）完整 15 项档案卡 |
| [`FEATURE_MATRIX.md`](FEATURE_MATRIX.md) | 跨版本功能演进与验证状态矩阵 |
| [`RELEASE_HISTORY.md`](RELEASE_HISTORY.md) | 全部 42 个正式版本（+ 1 归档合集 = **43 在线 Releases**）双日期、APK / 源码 SHA-256 与覆盖升级规则 |
| [`GITHUB_AUDIT.md`](GITHUB_AUDIT.md) | **2026-12-25 发布前历史快照**（补建前 23 Releases 状态与 `v0.19.9` 七项专项核查原件） |
| [`../../FINAL_RELEASE_AUDIT.md`](../../FINAL_RELEASE_AUDIT.md) | **2026-12-26 发布后最终审计报告**（线上 43 个 Releases 全量状态） |
| [`../../RELEASE_POST_BACKFILL_AUDIT.md`](../../RELEASE_POST_BACKFILL_AUDIT.md) | **2026-12-26 发布后完整核验报告**（明确区分已确认 / 待核实 / 缺失项目） |
| [`RELEASES_NORMALIZATION_REPORT.md`](RELEASES_NORMALIZATION_REPORT.md) | **2026-12-26 全历史 43 条 Releases 标题与 5 段式正文规范化报告**（108/108 附件零变动验收） |
| [`VERSION_INDEX_BY_VC.md`](VERSION_INDEX_BY_VC.md) | **按 `versionCode 43 → 1` 降序排列的完整历史版本索引**（合集与非正式记录独立分节） |
| [`RELEASES_SORT_AUDIT.md`](RELEASES_SORT_AUDIT.md) | **GitHub Releases 排序审计报告**（平台只读限制、6 条逆序根因与 43 条全字段审计表） |
| [`MISSING_ASSETS.md`](MISSING_ASSETS.md) | 已找回资料、永久缺失资料与安全排除项清单 |
| [`SOURCE_CODE_INDEX.md`](SOURCE_CODE_INDEX.md) | 孤立归档分支 Tag、源码包 SHA-256 与 CP437→UTF-8 编码说明 |
| [`TEST_HISTORY.md`](TEST_HISTORY.md) | Vitest / Playwright / JUnit / 真机四级测试演进台账 |
| [`BUG_HISTORY.md`](BUG_HISTORY.md) | 全周期 Bug 修复记录与三方资料 C1–C15 冲突裁定表 |
| [`release_backups_before_backfill/`](release_backups_before_backfill/) | 修订前 23 个现有 GitHub Releases 原始 JSON 与原文备份 |
| [`release_drafts/`](release_drafts/) | 20 份新建历史 Release 9 段式草稿 + 23 份现有 Release 无损修订稿 + 一键发布脚本 |
