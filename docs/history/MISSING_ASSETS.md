# 缺失、已找回与安全排除资料清单（MISSING_ASSETS）

> **交叉核对范围**：档案一（`Qibianci_COMPLETE_HANDOVER.zip`）× 档案二（`Qibianci_Mid_Late_Archive.zip.zip`）× GitHub 仓库（`https://github.com/tan886/qibianci`）。
> **原则**：绝不编造、绝不拿其他版本冒充、明确区分“交叉补齐”与“确证永久缺失”。

---

## 一、跨来源交叉核对后【已成功找回】的资料

此前两份 DeepSeek 档案各自认为“缺失”的大量关键资料，经三方交叉核对后已成功闭环：

| 原以为缺失的项 | 原报告位置 | 实际找回来源与校验 |
|---|---|---|
| `Stage 2–7`、`R1–R10` 共 16 个历史 APK | 档案二 `MISSING_ASSETS.md` 标缺失 | **档案一** `04_RELEASE_APK/` 完整留存（全部 `zipfile` 测试通过，且均为同一证书 `738c7b68...`） |
| `R5–R9` 净化源码包、`R10` 完整/精简净化源码、`R1–R4` 快照 | 档案二标缺失 | **档案一** `02_EARLY_SOURCE_CODE/`、`03_RELEASE_SOURCE_CODE/`、`05_R10_COMPLETE_BASELINE/` 完整留存 |
| `0.18.0`（`R11-fix1 / vc18`）原版 APK | 档案一与档案二均缺失 | **GitHub** `archive-r9-to-r11.2.1` 附件 `qibianci-r11-0.18.0-vc18.apk`（`10,524,581` B，SHA-256 `5d79b2c9fdcf70217e6f1af3eaee3e9ead08b2840dff8ddc3895d2b54857c31d`） |
| `0.18.1`（`R11.1 / vc19`）详细变更文档 | 当前仓库 `VERSION_HISTORY.md` 误记为“待确认” | **档案二** `03_Source_ZIP/qibianci-r11-source.zip` 内 `R11交付说明.md` §7–§8 与 `tests/r11-tts-speed.test.js`、`tests/r11-ai-prompt.test.js` 一手资料完整还原 |
| `0.19.1`（`R11.2.1`）与 `0.19.2`（`R11.2.2`）独立源码 ZIP 与 APK | 档案一未覆盖 | **档案二** `02_APK_Releases/` 与 `03_Source_ZIP/` 完整留存且 SHA-256 全量通过 |
| `v0.19.3` – `v0.19.23`（含 `v0.19.9`）全部提交、源码、APK 与 Releases | 档案一与档案二均未覆盖 | **GitHub** `tan886/qibianci` 实时仓库完整留存（`v0.19.23` 为当前 `Latest`） |
| `0.19.16` – `0.19.19` 逐版详录 | 当前仓库 `VERSION_HISTORY.md` 第 2 节漏写 | **GitHub** 对应 Releases（`v0.19.16`–`v0.19.19`）及 Git 提交记录完整留存 |

---

## 二、确证【永久缺失】的历史资料（截至 2026-12-25）

| 缺失项 | 影响范围 | 原因说明 | 在 GitHub Releases 中的处理方式 |
|---|---|---|---|
| **Stage 1 源码与 APK** | 最早原型阶段 | 仅在 `进度日志.md`、`我的取舍.md` 有文字描述；Git 历史首条提交为 Stage 3 | **不创建正式 Release**，仅在 `VERSION_LEDGER.md` 与 `PROJECT_HISTORY.md` 如实记述 |
| **Stage 2（`1.0 / vc1`）精确源码** | `stage2-v1.0` | 未纳入 Git，亦无独立源码 ZIP（仅留存原版 APK `qibianci-stage2.apk`） | 创建 `stage2-v1.0` Release，附加原版 APK；孤立 Tag 树仅含 `SOURCE_MISSING_NOTICE.md` |
| **Stage 4（`0.4.0 / vc4`）精确源码** | `v0.4.0` | 原始 Git 中 `stage4` 标签与 `stage5` 合并指向 `0435df3`（`build.gradle` 为 `0.5.0 / vc5`），无法无损分离 | 创建 `v0.4.0` Release，附加原版 APK；孤立 Tag 树仅含 `SOURCE_MISSING_NOTICE.md`，绝不以 Stage 5 冒充 |
| **R6–R11.2.1 原始 Git 提交历史** | `v0.13.0`–`v0.19.1` | 双档案均无完整 `.git` 历史（原 Git 只到 `r5`，且未随工作区迁移） | 通过孤立分支 `history/pre-git-archive` 按经核实的源码包重建单点快照提交，显式标注 `[Historical Archive Reconstruction]` |
| **R11-0 初版构建 APK（`779cd1f7...`）** | `0.18.0 / vc18` 初版 | `10,524,581` B，与 `R11-fix1`（`5d79b2c9...`）同体积不同哈希，已被后者替代且无留存 | 不单独建 Release，在 `v0.18.0`（`R11-fix1`）说明中记录其存在与哈希 |
| **R11 / R11-fix1（`0.18.0 / vc18`）精确源码包** | `v0.18.0` | 双档案仅留存 `0.18.1`（`qibianci-r11-source.zip`）与未完成的 `R11 WIP`，无 `0.18.0` 独立源码包 | 创建 `v0.18.0` Release，附加 GitHub 核实的 `R11-fix1` APK；Tag 树仅含 `SOURCE_MISSING_NOTICE.md` |
| **R11.2（`0.19.0 / vc20`）源码 ZIP** | `v0.19.0` | 档案二清单记录 `qibianci-r11.2-source.zip`（`7,577,723` B / `970` 文件 / SHA-256 `5131cd66...`），但实体文件缺失 | 创建 `v0.19.0` Release，附加原版 APK；Tag 树仅含 `SOURCE_MISSING_NOTICE.md` |
| **R10 首版精简 ZIP（`ac9080a4...`）** | `R10` 历史部署件 | `9,859,942` B / `937` 条目，历史部署临时生成后清理未保留（已留存新版 `10,450,168` B / `baaa48c3...` 与完整净化版 `dfc4df3f...`） | 在 `v0.17.0` 中附加完整净化版 `R10_FULL_SOURCE.zip` 与新版精简包 `R10_MINIMAL_SOURCE.zip` 并注明差异 |
| **R10–R11.2.2 正式真机测试报告与 logcat** | `R6–R11.2.2` | 早期开发者环境无真机，仅有一加 Ace 5 的用户文字反馈（`0.19.3` 等，属 C 级线索） | 所有未真机验证版本严格标记为「未验证」 |
| **原始完整对话记录逐字稿** | `Stage 1–R11` | 仅留存 5 份原始规格上传、各版本报告与摘要 | 在 `MISSING_ASSETS.md` 如实注明 |
| **R11 WIP 未完成产物** | 非正式版本 | 仅 216 文件部分工作区（缺 `third_party/llama.cpp`、`.so`、`assets`、测试与 APK） | **严禁作为正式 Release 发布**，仅在台账中记录为 WIP |

---

## 三、按安全与体积规范【主动排除 / 不公开分发】的文件

| 项目 | 排除原因 | 替代措施 |
|---|---|---|
| **原始调试签名 `qibianci-debug.keystore`** | 私钥/证书文件严禁公开提交 GitHub（注：档案一第二轮审计曾发现旧临时部署站 `qibianci-r10-source-full.zip.gz` 含该文件，提醒尽快清理旧站点链接） | 仅公开证书 SHA-256 指纹 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`；私钥需项目所有者离线妥善保管 |
| **原始未净化 `R5–R10` 源码 ZIP** | 内含 `qibianci-debug.keystore`（R10 另含 llama.cpp 上游 `.env.example`） | 全部使用去 keystore 净化版（原始哈希已记录于 `SOURCE_CODE_INDEX.md`） |
| **约 4.4 GB GGUF 模型权重实体** | 体积远超 GitHub 限制且可由固定 HuggingFace/镜像 commit 获取 | 仅保留 `MODEL_CATALOG/model-catalog.json`（固定 revision + 精确大小 + SHA-256） |
| **`android/local.properties`、构建缓存与日志** | 本机路径与临时产物 | 由 `.gitignore` 忽略，净化归档时自动剔除 |
| **用户百度/腾讯 TTS 密钥与坚果云密码** | 隐私凭据，仅由用户在 APP 内填写保存在本机 | 仓库与全部归档包扫描确认 **0 处真实凭据** |
