# 七遍词（Qibianci）· 离线优先 Android 英语背词与句子学习工程

> **当前源码基线**：**`0.19.29`**（`R11.2.29` / `versionCode 49`）｜`applicationId`：`com.qibianci.app`
> **远程仓库**：`https://github.com/tan886/qibianci`（主分支 `main`，当前 API 实测可见性：**Public**；历史文档曾记载早期为 Private）
> **基线说明**：原 `0.18.0`（R11-0）说明已归档至 `R11交付说明.md` 与 `VERSION_HISTORY.md`。本说明已同步至 **2027-01-01** 当前源码、线上 GitHub Releases 审计结果（含双 DeepSeek 历史档案整合），并严格区分「源码实现 / 自动化测试 / 真机实测」三类状态。

| 核心指标 | 当前实测基线 |
|---|---|
| 应用版本 | `versionName = 0.19.29` / `versionCode = 49`（`package.json`、`android/app/build.gradle`、`src/ui/diagnosticsPage.js` 三处同步） |
| 平台与架构 | Capacitor `8.6.2` + Vite `7.1.5` + 原生 ES Module 前端 + Android Java（18 个原生类，含 OkHttp WebDAV、AppIcon & 原生 AlarmClock 提醒插件）+ JNI / `llama.cpp 1.1.0` (`ggml 1.1.1`) |
| Android 约束 | `minSdk 24` / `targetSdk 36` / `compileSdk 36` / 仅 `arm64-v8a` |
| 本地数据库 | IndexedDB `qibianci` **v3**（`banks`、`tracks`、`kv`、`tts`、`dict`，自 R5/R9 以来未破坏性变更） |
| 调试签名 | `qibianci-debug.keystore`（仓外保管，证书 SHA-256 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`，`v2+v3` 签名，Stage 2–R11.2.29 全系列同证书） |
| 自动化测试 | 前端 Vitest **58 文件 / 420 用例通过**；Android 项目 JVM JUnit **17 用例**（另含模板 1 用例；注：非 ASCII 中文路径 `映像文件` 下直接运行 `gradlew testDebugUnitTest` 会触发 `ClassNotFoundException`） |
| 最新测试包 | `qibianci-r11.2.29.apk`（`19,124,872` B，APK 不入 Git 仓库，见 [RELEASES/README.md](RELEASES/README.md)） |

---

## 0. 版本发布与历史档案总入口

| 导航入口 | 直达链接 / 文档 | 说明 |
|---|---|---|
| **最新稳定版本** | [`v0.19.29` (`R11.2.29 / vc49`)](https://github.com/tan886/qibianci/releases/tag/v0.19.29) | `qibianci-r11.2.29.apk`（`19,124,872` B，SHA-256 `b51ed68d...`，同证书直接覆盖升级） |
| **完整历史版本** | [docs/history/VERSION_LEDGER.md](docs/history/VERSION_LEDGER.md) · [VERSION_HISTORY.md](VERSION_HISTORY.md) | 覆盖 `Stage 1` → `Stage 2–7` → `R1–R10` → `0.18.x` → `0.19.0–0.19.23` 共 **45 条记录**（42 正式版 + 3 非正式记录） |
| **历史 APK 下载** | [GitHub Releases 总页](https://github.com/tan886/qibianci/releases) · [按 `versionCode` 排序索引](docs/history/VERSION_INDEX_BY_VC.md) · [排序审计](docs/history/RELEASES_SORT_AUDIT.md) · [docs/history/RELEASE_HISTORY.md](docs/history/RELEASE_HISTORY.md) | **当前在线 43 个 Release**（42 个独立正式版本 + 1 个历史归档合集 `archive-r9-to-r11.2.1`，`Latest` 为 `v0.19.23 / vc43`；20 个早期历史版本已于 `2026-12-26` 完成补录，其中 `Stage 2 / Stage 4 / 0.18.0 / 0.19.0` 仅含 APK 缺精确源码，详见 [RELEASE_POST_BACKFILL_AUDIT.md](RELEASE_POST_BACKFILL_AUDIT.md) 与 [RELEASE_BACKFILL_PLAN.md](RELEASE_BACKFILL_PLAN.md)）。**严禁直接安装低 `versionCode` 旧包覆盖降级** |
| **项目开发历程** | [docs/history/PROJECT_HISTORY.md](docs/history/PROJECT_HISTORY.md) · [FEATURE_MATRIX.md](docs/history/FEATURE_MATRIX.md) | 四阶段演进路线图与三棒档案（第一 DeepSeek → 第二 DeepSeek → GitHub）衔接说明 |
| **技术文档入口** | [ARCHITECTURE.md](ARCHITECTURE.md) · [BUILD_GUIDE.md](BUILD_GUIDE.md) · [FEATURE_STATUS.md](FEATURE_STATUS.md) · [PROJECT_HANDOVER.md](PROJECT_HANDOVER.md) · [docs/history/INDEX.md](docs/history/INDEX.md) | 架构、构建、测试台账（[TEST_HISTORY.md](docs/history/TEST_HISTORY.md)）、源码索引（[SOURCE_CODE_INDEX.md](docs/history/SOURCE_CODE_INDEX.md)）、缺失清单（[MISSING_ASSETS.md](docs/history/MISSING_ASSETS.md)）与审计报告（[RELEASE_POST_BACKFILL_AUDIT.md](RELEASE_POST_BACKFILL_AUDIT.md) / [FINAL_RELEASE_AUDIT.md](FINAL_RELEASE_AUDIT.md) / [FINAL_HISTORY_AUDIT.md](FINAL_HISTORY_AUDIT.md)） |
| **问题反馈入口** | [GitHub Issues](https://github.com/tan886/qibianci/issues) · [KNOWN_ISSUES.md](KNOWN_ISSUES.md) · [docs/history/BUG_HISTORY.md](docs/history/BUG_HISTORY.md) | 反馈问题建议同时在 APP 内「设置 → 三端诊断中心」导出日志（自动脱敏，不含 API 密钥与网盘密码） |

### 0.1 完整历史版本索引（按 `versionCode` 从大到小：`43 → 1`）

> **关于 GitHub Releases 页面排序的说明**：GitHub 原生 `/releases` 页面固定按 Tag 的 `created_at` 倒序排列、不支持修改历史发布时间或按 `versionCode` 排序（详见 [docs/history/RELEASES_SORT_AUDIT.md](docs/history/RELEASES_SORT_AUDIT.md)），导致 `2026-12-17` 同批创建的 6 条记录（`archive-r9-to-r11.2.1` + `v0.19.2–v0.19.6`）在原生页面呈逆序显示。为避免删改历史 Tag/Release，请直接通过下表或 [docs/history/VERSION_INDEX_BY_VC.md](docs/history/VERSION_INDEX_BY_VC.md) 按真实 `versionCode` 降序浏览：

| `vc` | 版本号 | 阶段标识 | Release 链接 | 原始日期 | 源码状态 |
|---:|---|---|---|---|---|
| `49` | `0.19.29` | R11.2.29 | [`v0.19.29`](https://github.com/tan886/qibianci/releases/tag/v0.19.29) **`Latest`** | `2027-01-02` | Git 完整源码 |
| `48` | `0.19.28` | R11.2.28 | [`v0.19.28`](https://github.com/tan886/qibianci/releases/tag/v0.19.28) | `2027-01-01` | Git 完整源码 |
| `47` | `0.19.27` | R11.2.27 | [`v0.19.27`](https://github.com/tan886/qibianci/releases/tag/v0.19.27) | `2027-01-01` | Git 完整源码 |
| `46` | `0.19.26` | R11.2.26 | [`v0.19.26`](https://github.com/tan886/qibianci/releases/tag/v0.19.26) | `2026-12-28` | Git 完整源码 |
| `45` | `0.19.25` | R11.2.25 | [`v0.19.25`](https://github.com/tan886/qibianci/releases/tag/v0.19.25) | `2026-12-27` | Git 完整源码 |
| `44` | `0.19.24` | R11.2.24 | [`v0.19.24`](https://github.com/tan886/qibianci/releases/tag/v0.19.24) | `2026-12-27` | Git 完整源码 |
| `43` | `0.19.23` | R11.2.23 | [`v0.19.23`](https://github.com/tan886/qibianci/releases/tag/v0.19.23) | `2026-12-24` | Git 完整源码 |
| `42` | `0.19.22` | R11.2.22 | [`v0.19.22`](https://github.com/tan886/qibianci/releases/tag/v0.19.22) | `2026-12-24` | Git 完整源码 |
| `41` | `0.19.21` | R11.2.21 | [`v0.19.21`](https://github.com/tan886/qibianci/releases/tag/v0.19.21) | `2026-12-22` | Git 完整源码 |
| `40` | `0.19.20` | R11.2.20 | [`v0.19.20`](https://github.com/tan886/qibianci/releases/tag/v0.19.20) | `2026-12-22` | Git 完整源码 |
| `39` | `0.19.19` | R11.2.19 | [`v0.19.19`](https://github.com/tan886/qibianci/releases/tag/v0.19.19) | `2026-12-20` | Git 完整源码 |
| `38` | `0.19.18` | R11.2.18 | [`v0.19.18`](https://github.com/tan886/qibianci/releases/tag/v0.19.18) | `2026-12-20` | Git 完整源码 |
| `37` | `0.19.17` | R11.2.17 | [`v0.19.17`](https://github.com/tan886/qibianci/releases/tag/v0.19.17) | `2026-12-20` | Git 完整源码 |
| `36` | `0.19.16` | R11.2.16 | [`v0.19.16`](https://github.com/tan886/qibianci/releases/tag/v0.19.16) | `2026-12-20` | Git 完整源码 |
| `35` | `0.19.15` | R11.2.15 | [`v0.19.15`](https://github.com/tan886/qibianci/releases/tag/v0.19.15) | `2026-12-19` | Git 完整源码 |
| `34` | `0.19.14` | R11.2.14 | [`v0.19.14`](https://github.com/tan886/qibianci/releases/tag/v0.19.14) | `2026-12-19` | Git 完整源码 |
| `33` | `0.19.13` | R11.2.13 | [`v0.19.13`](https://github.com/tan886/qibianci/releases/tag/v0.19.13) | `2026-12-19` | Git 完整源码 |
| `32` | `0.19.12` | R11.2.12 | [`v0.19.12`](https://github.com/tan886/qibianci/releases/tag/v0.19.12) | `2026-12-19` | Git 完整源码 |
| `31` | `0.19.11` | R11.2.11 | [`v0.19.11`](https://github.com/tan886/qibianci/releases/tag/v0.19.11) | `2026-12-19` | Git 完整源码 |
| `30` | `0.19.10` | R11.2.10 | [`v0.19.10`](https://github.com/tan886/qibianci/releases/tag/v0.19.10) | `2026-12-19` | Git 完整源码 |
| `29` | `0.19.9` | R11.2.9 | [`v0.19.9`](https://github.com/tan886/qibianci/releases/tag/v0.19.9) | `2026-12-19` | Git 完整源码 |
| `28` | `0.19.8` | R11.2.8 | [`v0.19.8`](https://github.com/tan886/qibianci/releases/tag/v0.19.8) | `2026-12-19` | Git 完整源码 |
| `27` | `0.19.7` | R11.2.7 | [`v0.19.7`](https://github.com/tan886/qibianci/releases/tag/v0.19.7) | `2026-12-19` | Git 完整源码 |
| `26` | `0.19.6` | R11.2.6 | [`v0.19.6`](https://github.com/tan886/qibianci/releases/tag/v0.19.6) | `2026-12-17` | Git 完整源码 |
| `25` | `0.19.5` | R11.2.5 | [`v0.19.5`](https://github.com/tan886/qibianci/releases/tag/v0.19.5) | `2026-12-17` | Git 完整源码 |
| `24` | `0.19.4` | R11.2.4 | [`v0.19.4`](https://github.com/tan886/qibianci/releases/tag/v0.19.4) | `2026-12-11` | Git 完整源码 |
| `23` | `0.19.3` | R11.2.3 | [`v0.19.3`](https://github.com/tan886/qibianci/releases/tag/v0.19.3) | `2026-12-10` | Git 完整源码 |
| `22` | `0.19.2` | R11.2.2 | [`v0.19.2`](https://github.com/tan886/qibianci/releases/tag/v0.19.2) | `2026-12-10` | Git + 补传 ZIP |
| `21` | `0.19.1` | R11.2.1 | [`v0.19.1`](https://github.com/tan886/qibianci/releases/tag/v0.19.1) | `2026-11-30` | 净化源码 ZIP |
| `20` | `0.19.0` | R11.2 | [`v0.19.0`](https://github.com/tan886/qibianci/releases/tag/v0.19.0) | `2026-11-30` | **原始源码未找到** |
| `19` | `0.18.1` | R11.1 | [`v0.18.1`](https://github.com/tan886/qibianci/releases/tag/v0.18.1) | `2026-11-30` | 净化源码 ZIP |
| `18` | `0.18.0` | R11-fix1 | [`v0.18.0`](https://github.com/tan886/qibianci/releases/tag/v0.18.0) | `2026-11-30` | **原始源码未找到** |
| `17` | `0.17.0` | R10 | [`v0.17.0`](https://github.com/tan886/qibianci/releases/tag/v0.17.0) | `2026-11-29` | 净化源码 ZIP（双包） |
| `16` | `0.16.0` | R9 | [`v0.16.0`](https://github.com/tan886/qibianci/releases/tag/v0.16.0) | `2026-11-29` | 净化源码 ZIP |
| `15` | `0.15.0` | R8 | [`v0.15.0`](https://github.com/tan886/qibianci/releases/tag/v0.15.0) | `2026-11-29` | 净化源码 ZIP |
| `14` | `0.14.0` | R7 | [`v0.14.0`](https://github.com/tan886/qibianci/releases/tag/v0.14.0) | `2026-11-26` | 净化源码 ZIP |
| `13` | `0.13.0` | R6 | [`v0.13.0`](https://github.com/tan886/qibianci/releases/tag/v0.13.0) | `2026-11-25` | 净化源码 ZIP |
| `12` | `0.12.0` | R5 | [`v0.12.0`](https://github.com/tan886/qibianci/releases/tag/v0.12.0) | `2026-11-23` | 净化源码 ZIP |
| `11` | `0.11.0` | R4 | [`v0.11.0`](https://github.com/tan886/qibianci/releases/tag/v0.11.0) | `2026-11-23` | 净化源码 ZIP |
| `10` | `0.10.0` | R3 | [`v0.10.0`](https://github.com/tan886/qibianci/releases/tag/v0.10.0) | `2026-11-23` | 净化源码 ZIP |
| `9` | `0.9.0` | R2 | [`v0.9.0`](https://github.com/tan886/qibianci/releases/tag/v0.9.0) | `2026-11-23` | 净化源码 ZIP |
| `8` | `0.8.0` | R1 | [`v0.8.0`](https://github.com/tan886/qibianci/releases/tag/v0.8.0) | `2026-11-23` | 净化源码 ZIP |
| `7` | `0.7.0` | Stage 7 | [`v0.7.0`](https://github.com/tan886/qibianci/releases/tag/v0.7.0) | `2026-11-22` | 净化源码 ZIP |
| `6` | `0.6.0` | Stage 6 | [`v0.6.0`](https://github.com/tan886/qibianci/releases/tag/v0.6.0) | `2026-11-22` | 净化源码 ZIP |
| `5` | `0.5.0` | Stage 5 | [`v0.5.0`](https://github.com/tan886/qibianci/releases/tag/v0.5.0) | `2026-11-22` | 净化源码 ZIP |
| `4` | `0.4.0` | Stage 4 | [`v0.4.0`](https://github.com/tan886/qibianci/releases/tag/v0.4.0) | `2026-11-22` | **原始源码未找到** |
| `3` | `0.3.0` | Stage 3 | [`v0.3.0`](https://github.com/tan886/qibianci/releases/tag/v0.3.0) *(`vc2` 跳号)* | `2026-11-22` | 净化源码 ZIP |
| `1` | `1.0` | Stage 2 | [`stage2-v1.0`](https://github.com/tan886/qibianci/releases/tag/stage2-v1.0) | `2026-11-22` | **原始源码未找到** |

- **历史归档合集（单独列出，不混入正式版本顺序）**：[`archive-r9-to-r11.2.1`](https://github.com/tan886/qibianci/releases/tag/archive-r9-to-r11.2.1)（`vc 16–21`，内含 `R9–R11.2.1` 共 6 个原版 APK，与对应独立正式版逐字节一致）
- **同 `versionCode` / 跳号 / 无 `versionCode` 非正式记录（未建 Release）**：`vc2` 历史跳号（不存在）；`R11-0 初版`（同 `vc18`，被 `R11-fix1` 替代）；`R11 WIP`（同 `vc17` 未升版，不可编译）；`Stage 1`（无 `vc`、无源码/APK 原型）

---

## 1. 核心功能全景

### 1.1 七遍记忆学习与复习系统（核心业务）
- **七遍记忆算法**（`src/core/constants.js`、`scheduler.js`、`review.js`）：`stage 0–7`，第 1/2 遍当组内完成，第 3–7 遍按 30 分钟 → 12 小时 → 36 小时 → 84 小时 → 168 小时滚动排期，支持模糊 0.6 系数、自主复习 +12 小时、`stage 2–6` 零值排期自愈。
- **双模式与双轨学习**：支持**单词库**与**句子库**切换、**顺序轨**与分份内确定性**乱序轨**、断点草稿自动保存（切后台/退出强制落盘）、**多词表/多句表合并去重生成新表**（`mergeBanksToNewBank`，保留原词表与原进度）。
- **记忆强度检测与统一难词本（`0.19.4`–`0.19.6`）**：
  - 支持多单元勾选合并检测，提供 **看英想中 / 看中想英 / 双向混合 / 听音辨词** 四模式与 **1–30 秒自定义限时**；超时或手动点「不熟」自动加入跨单元统一「难词本」。
  - 在难词本内发起记忆检测支持**连续答对 2 次自动剔除**（第 1 次排回队尾，不熟/超时清零连对），并支持**防误删一键放回**，原单元词表及学习进度完全不受影响；**`0.19.11` 起单单元难词 ↔ 记忆检测总难词本双向精准同步（不串库，自动补齐历史难词）**（待真机实测）。
- **学习、复习与测试场景增强（`0.19.5`–`0.19.7`）**：
  - **全背词场景大牌面 3D 掀牌 + 完整堆叠划卡**：首页继续学习、复习、速刷与记忆检测统一采用完整尺寸 3 层卡片堆叠（不再被截成细条）+ 弧线划走/撤回飞入 + 轻点 3D 掀牌；学习/复习/记忆检测未翻牌前锁死防误划，翻牌后支持左滑/右滑与底部原有全部按钮双轨操作（待真机实测）。
  - **自测重构（`0.19.6`–`0.19.10`）**：下半屏 **2×2 大拇指方块布局**；答对时其余 3 块淡出、命中项变薄荷绿并紧贴右上角绿色 `✓` 绽放 8 射线细微光爆闪（`burstCheckSparkle`）；答错变柔粉红并亮出干扰词，支持继续点击辨析直到选对（计分按首次记录）；**`0.19.10` 彻底取消 30 秒倒计时强制交卷，顶部改为真实答题进度条并支持 `5/10/20` 题量切换**（待真机实测）。
  - **离线多套反馈音效（`0.19.7`）**：新增 `src/platform/soundEffects.js`（Web Audio 本地合成，4 套风格含录屏同款叮咚/木叩、水晶清铃、温润木琴、轻快气泡），设置页支持开关、切换与即时试听（待真机实测）。
  - **自动发音独立控制**：设置页拆分 `autoSpeakWord`（单词）与 `autoSpeakSentence`（句子）开关，统一遵循「英→中出词即读，中→英点开答案后读，点击英文再读一遍」。
  - **统一触觉反馈**：`@capacitor/haptics`（90ms 去重 + Web `navigator.vibrate` 降级）接入学习/复习/速刷/自测/记忆检测与底栏拖动。
- **8 套视觉主题与酷安级满帧透视玻璃底栏（`0.19.5`–`0.19.7`）**：
  - 8 套预设：`曜石夜紫`、`Claude 暖炭`、`森林墨绿`、`液态玻璃 · 暗夜`、`晴空白昼`、`Claude 暖陶`、`暖纸护眼`、`液态玻璃 · 冰透`。
  - `0.19.7` 将首页底栏升级为常驻壳层（切换「单词 ↔ 句子」不销毁底栏）+ 纯 GPU `translate3d` 双层光学放大水滴（按压/拖动/滑行时水滴上下膨胀突出底栏并实时放大内部图标文字），告别掉帧（待真机实测）。
  - 10 项微交互动效（按压回弹、跟手波纹、双环烟花、SVG 对勾、液态滑块气泡、数字滚动、3D 掀牌、卡片堆叠等），可在设置中关闭减少动效。
- **词典、导入与词库管理、离线 NLP 与统计**：支持 TXT/CSV/JSON 导入（`0.19.8` 起自动取无扩展名文件名作为默认可编辑词库名）、新建空词库、**未学习/无计划或已清空词库的随时加词与直接删除（首页设置弹窗、词库切换列表右侧直删、空词表三向引导）**、离线词典导入；集成 `wink-nlp@2.4.0` + `wink-eng-lite-web-model@1.8.1` 实现纯离线句子分词、词性、词形还原、浅层句法分析与点击查词；打卡、连续天数与每日学习趋势统计。

### 1.2 三端 TTS 与数据备份
- **三端 TTS 引擎（`src/platform/tts/`）**：百度智能云 TTS（OAuth + MP3 缓存）、腾讯云 TTS（TC3-HMAC-SHA256 + 140 字分段）、Android 系统 TTS（`SystemTtsPlugin`，列举真实音色并持久化语速）。密钥仅由用户在 APP 内填写并保存在本机，默认导出自动剥离。
- **坚果云 / WebDAV 每日自动全盘云备份与固定回滚（`0.19.9`–`0.19.10`）**：原生 `WebDavPlugin.java`（基于 `OkHttp 4.12.0`）流式直连坚果云等标准 WebDAV；每日静默全盘打包词库/进度/打卡/设置 + 全部发音音频（ZIP），**绝不上传腾讯/百度语音密钥与网盘凭据**；默认允许手机流量+Wi-Fi 自动上传（可切仅 Wi-Fi），默认保留最近 30 次每日快照（支持 7/30/90/一年/永久/自定义），支持创建/转存永久「固定快照」与一键回滚（恢复时自动保留本机密钥）；**`0.19.10` 新增离线词典单独上传坚果云与换机一键恢复（`qibianci-dict.zip`，不随每日备份重复上传，待真机实测）**。

### 1.3 本地 GGUF AI 助手与三端诊断（R10–R11.2.3）
- **多模型目录（`MODEL_CATALOG/model-catalog.json`）**：Qwen2.5-0.5B / 1.5B / 3B / 7B（官方 split 2 文件）及 R10 7B 兼容单文件；固定 `hf-mirror.com` revision，支持队列/断点续传下载、本地 GGUF 导入、加载前全量 SHA-256 校验与独立参数配置。
- **并发状态机与四模式推理**：`ModelOperationCoordinator` 串行控制加载/生成/停止/卸载/管理，支持 CPU / GPU（Vulkan）/ 自动 / 混合四模式（CPU 显式传入 `{CPU, NULL}` 设备列表防止连带初始化 Vulkan）。
- **AI 悬浮球与三端诊断中心**：可拖动吸附边缘悬浮球、多会话对话历史、按模型实测性能页（`aiPerfPage`）、JS 1500 / Java 300 / C++ 500 三端环形诊断日志、19 细分原生错误码与导出分享。
- **已知实机验证结论（`0.19.3` 用户手机实测）**：常规学习与 CPU/GPU/自动 AI 模式工作正常；**CPU+GPU 混合模式在当前设备已知存在兼容性报错**，已暂搁置（详见 `KNOWN_ISSUES.md`），后续开发重心回归背单词核心体验。

---

## 2. 最近版本演进摘要（0.18.0 → 0.19.23）

> 完整逐版变更（含功能/修复/UI/数据库/AI/TTS/JNI/测试与 Commit 映射）见 **[VERSION_HISTORY.md](VERSION_HISTORY.md)**；`0.18.0 → 0.19.2` 属于 Git 初始化前迭代，`0.19.2 → 0.19.23` 由 Git `main` 逐提交追踪。

| 版本 | `vc` | 核心里程碑 |
|---|---:|---|
| `0.18.0`（R11-0） | 18 | 5 款 Qwen2.5 模型目录、队列断点下载、可取消 SHA-256 校验、流式生成/超时/上下文裁剪、AI 悬浮球、新 JNI 签名与 CMake `-O3` |
| `0.18.1`（R11.1） | 19 | 增量构建版本（具体代码级 diff **历史版本待确认**，见 `VERSION_HISTORY.md`） |
| `0.19.0`（R11.2） | 20 | 启用默认 Vulkan 后端（`third_party/vulkan-headers` + Zig 主机编译）、`ModelOperationCoordinator` 状态机、四模式策略、性能统计页 |
| `0.19.1`（R11.2.1） | 21 | 修复 `getModelRuntimeSettings` 缺失导入、混合层数封顶 `nLayers-1`、显存预检、JNI 全量 `try/catch`、`backendInfo` 线程隔离 |
| `0.19.2`（R11.2.2） | 22 | `65a72db` Git 基线：CPU 显式 `{CPU, NULL}` 隔离 Vulkan、按 `n_batch` 分块 prefill、19 细分错误码、三端诊断日志中心 |
| `0.19.3`（R11.2.3） | 23 | `1416d0e` P1 修复：C++ 动态 JSON 防截断、`system_clock` 时间戳、ChatML 诊断测试模板、`READY` 状态热管理未加载模型（已真机实测） |
| `0.19.4`（R11.2.4） | 24 | `562e489` / `da99303` 新增「记忆强度检测模式」（四模式 + 1–30s 限时 + 跨单元统一难词本） |
| `0.19.5`（R11.2.5） | 25 | `48e352e` 难词本连对 2 次剔除与防误删放回、全场景「↩ 上一个」撤回、统一 Haptics 震动、单词/句子自动发音、多词表合并、8 主题 + 10 项微交互 |
| `0.19.6`（R11.2.6） | 26 | `68464ec` 修复词库弹窗/0% 进度/玻璃底栏错位/18 处紫色泄漏；重构 2×2 大方块自测+烟花、大牌面 3D 掀牌与 Apple Liquid Glass 透明滑块底栏 |
| `0.19.7`（R11.2.7） | 27 | `deefd04` 复刻酷安满帧 GPU 透视放大玻璃底栏（常驻不重建）、学习/复习/速刷/记忆检测完整大小卡片堆叠+翻牌后划卡、视频同款自测对勾微光爆闪与错项继续排查、4 套离线可试听音效 |
| `0.19.8`（R11.2.8） | 28 | `4743f5f` 修复未学习/无计划词库无法直接删除、清空词条后的空词库缺加词与删除入口；词库切换列表支持直删；导入文件默认使用文件名（去扩展名）并支持现场修改 |
| `0.19.9`（R11.2.9） | 29 | `0a81e1d` 新增坚果云 / 通用 WebDAV 每日全盘自动云备份（含发音、默认流量+保留30次/固定快照回滚、零密钥上云）；修复切词库后底栏「句子」失灵、「今天」趋势气泡与进度条底槽主题适配、7 天趋势 0 值隐藏（已实机 Via 下载覆盖安装并配好坚果云） |
| `0.19.10`（R11.2.10） | 30 | `f4f8432` 取消自测 30 秒倒计时强制交卷（改为真实答题进度条+`5/10/20`题量切换）；新增离线词典单独上传坚果云与换机一键恢复（`qibianci-dict.zip`，不随每日备份重传）；显式开启 `v1/v2/v3` 签名配置（验过 `v2+v3`） |
| `0.19.11`（R11.2.11） | 31 | `83e8862` 难词本单单元 ↔ 总难词本双向同步（不串库）；词库/句库分开记忆；速刷/检测翻牌去倒翻；高优通知渠道+自定义时间+5秒测试通知；6 套预设主图标+上传相册图片生成桌面图标；单库设置页支持清空学习记录 |
| `0.19.12`（R11.2.12） | 32 | `79f3ce0` 原生 `AlarmManager.setAlarmClock` 每日提醒引擎彻底修复 Android 12–16 / ColorOS 定时提醒不弹问题（秒清零、WakeLock、开机/升级/权限变更重排）、1 分钟锁屏测试与通知渠道直达；设置页 9 大区块重构为默认收起的单开手风琴抽屉 |
| `0.19.13`（R11.2.13） | 33 | `7d2ef8e` 全局 LIFO 返回栈 `backStack.js` 与系统侧边返回手势统一拦截（`backButton`）：词库弹窗/管理/合并/确认框/查词/语法/AI 面板逐层关闭，路由按父级返回，检测中安全退出，首页双击回桌面，Web 端支持 `Escape` |
| `0.19.14`（R11.2.14） | 34 | `2f08ee1` 未分份单元难词直达与免计划复习；记忆检测默认仅勾当前词库+顶/底双开始按钮；新学第 2 遍错词优先乱序巩固+组内 `smartRepeat` 近距插入去重+防小词表切碎+内存进度同步 |
| `0.19.15`（R11.2.15） | 35 | `ff89551` 分份弹窗改造为清晰「打乱词顺序」开关，开启后 `shuffleParts` 执行真正洗牌重排词表（1 份也会打乱），关闭严格按原顺序切块分份 |
| `0.19.16`（R11.2.16） | 36 | `23faaea` 修复清空学习记录/中途续学/撤回后不自动读单词、`selfTest`「中→英」选对后定时器互杀不读、速刷难词漏未学词与切卡串音；设置页秒开骨架渲染+`ttsCache` 轻量统计+按需加载音色与开发预览；词表搜索防抖与分批渲染；记忆检测难词同步与首页趋势局部刷新提速；切换词库列表新增同类型「↑/↓」上移下移排序 |
| `0.19.17`（R11.2.17） | 37 | `695558d` 底部「单词/句子」切换栏按新拟态 Vol.2（05 分段栏）重构（单层文字零重影零飘字、凹槽+凸滑块双光影、弹簧滑行与 8 套主题适配）；选词库列表移除箭头改为卡片拖拽排序（01 抬起让位 + 03 等高虚线占位 + 05 边缘自动滚动 + 06 无效区回弹归位）；主页待复习红标改为汇总可点击按钮，弹出待复习词库列表支持一键切换与直达复习 |
| `0.19.18`（R11.2.18） | 38 | `a0d7e1f` 彻底修复词库拖拽下偏/滚到 Lesson 20+ 消失/边缘不滚（`.sheet` 固定头尾 + `.sheet-content` 独立滚动区、浮层 Portal 挂载至 `document.body` + 纯 GPU `translate3d` 去除常驻歪斜、安卓 `touchmove` 防断触锁、独立 Token 防打断 FLIP 与帧率无关非线性边缘自动滚动 $v = 90 + 960 \cdot t^{2.4}$ px/s）；1:1 复刻酷安 WebGL 液态玻璃底栏（左右留 `16px` 几乎通宽悬浮胶囊 + 底层真实毛玻璃透出 + 按住弹簧凸出大透镜 + 放大 `1.28×` / 边缘折射 `9px` / RGB 彩边 `1.6px` + 果冻拉长与过冲吸附 + 双态矢量图标零飘字 + 静止自动休眠/CSS 降级） |
| `0.19.19`（R11.2.19） | 39 | `f30fdf8` 修复底栏点击另一侧标签时玻璃瞬移（改为原地弹出透镜并带果冻拉长与微过冲从当前标签滑向目标标签）；首页「单词/句子」升级原生 ViewPager 式双页常驻横向滑轨（两页并行加载、零等待零重载、独立趋势图作用域），与底栏酷安 WebGL 液态玻璃共用同一根弹簧 `progress ∈ [0, 1]` 1:1 实时同步滑动，并支持直接在主页屏幕左右横滑切页（屏幕左右边缘 `24px` 留给安卓系统侧滑返回手势） |
| `0.19.20`（R11.2.20） | 40 | `20c2c9f` 难词本三阶过渡体系（`难词` → `观察中` 隔天 12h / 第 3 天 72h / 第 7 天 168h → `已毕业`，支持保留记录与「拉回难词」）；难词/观察复测独立默认 **5s**（1–30s 可调）及超时 **>70%** 犹豫判定；跨词库**易混词防串系统**（离线 Damerau-Levenshtein + 辅音骨架自动识别差异高亮 + 手动绑定，检测队列自动穿插）；分份弹窗新增**专升本+四级+扩展离线考频**与「高频词集中前几份」/「均匀分配到每份（默认）」/「不打乱单词顺序」 |
| `0.19.21`（R11.2.21） | 41 | `2334a63` 实机截图反馈精修：收紧易混词自动匹配门槛（剔除 `evade→ease/trade/evoke` 误报，默认上限改为 `2`）；修复 `.mc-diff-hl` 劈碎单词（去左右 `padding` 改下划线）；简化易混词卡片UI（去 `拼写相近` 吵闹标签、无易混词折叠为单按钮）；删除「有点犹豫」手动按钮恢复清爽 3 按钮栏（保留 >70% 耗时自动判定犹豫）；修复超时态卡片底注自相矛盾并精简顶部栏重复标签保证 `lessonX` 完整显示 |
| `0.19.22`（R11.2.22） | 42 | `444fa15` 修复首页学习/复习页翻牌后易混词与固定搭配点不动、不发音（`deckCard.js` `BYPASS_SELECTOR` 放行并加翻转态 `z-index: 3`）；新增**方案 A 固定搭配系统**（内置专升本+四级高频搭配表 + 有道 `phrs`/`web_trans` 轻量联网补齐并永久缓存于 `kv` `wordCollocations`；支持词表页与难词复测页一键批量导入搭配、CSV/JSON `搭配` 列导入、背词页与词表页单条点读及编辑/联网获取推荐） |
| `0.19.23`（R11.2.23） | 43 | `3bee08d` 词表页重构为清爽上下双层全宽布局（彻底解决竖排挤面条问题、新增 `原序 / A–Z` 排序、隐藏重复标签、难词本改为 `×` 移出、删除移至编辑弹窗）并加固 `.mc-hard-row`/`.prow`；全链路支持重音拉丁字母（`résumé`/`café`/`naïve`）及启动无损自愈 `repairBrokenAccentedWords`（自动把旧的 `r`+`ésumé` 拼回不丢进度）；固定搭配升级有道 `individual`+`expand_ec.usages` 考试用法优先（降权工业术语、自然 TTS 清洗、刷新旧 v1 缓存），卡片改图 2 极简 `[搭配] be aware of 意识到 [+ 更多]` 并全场景预取后 3 词 |
| `0.19.24`（R11.2.24） | 44 | `3c9add9` 代码细节加固（B1–B4）：总难词本手动删除同步清理 `watching` 状态、单元重标重置过期状态、`deleteWordFromBank`/`deleteBank` 清理孤儿词与 `markedReviewLog:*`、改词拼写与重音自愈自动迁移 `hardWordMeta`/`wordCollocations`/`confusablePairs` 键、明确本地备份不含离线词典、`main.js` 异常兜底补齐 `esc()` 转义；新增**翻牌前纯英文主考搭配提示**（隐藏中文、仅英→中单词模式、支持点读不翻牌）并在设置页提供**5 大场景独立开关**（新词学习/复习卡片/速刷/记忆检测/极速自测，默认全开），同时为速刷补齐背面搭配条与预取 |
| `0.19.25`（R11.2.25） | 45 | `ca9ccd1` 新增**一键导出任意词库为 `<词库名字>.txt`**（`src/platform/bankExport.js`，格式 `apple  n.苹果；v.苹果` 双空格分隔一行一词、复用 `enrichWords()` 所见即所得导出、改后释义优先、支持无损回导；首页切换词库列表、词表页工具栏与本词库管理抽屉 3 处入口，原生 UTF-8 写入分享并自动清理缓存）；**记忆检测单元列表置顶 `📕 难词本` 排在第 1 位**（首个 Lesson 之前，单选难词本按 5s 难词复测规则启动并支持随机打乱，混选/普通单元按 3s 筛查规则启动） |
| `0.19.26`（R11.2.26） | 46 | `648ff8c` 新增**免配置 4 源在线发音引擎 + 自动离线 MP3 缓存**（`src/platform/tts/freeOnline.js`，默认 `ttsProvider = 'free'`、`freeAccent = 'us'`、`freeRate = 1`）：按 `有道词典 → 百度翻译 → DictionaryAPI → Google 语音` 自动接力、音频魔数校验防脏缓存、IndexedDB 离线 MP3 持久化、`us`/`uk` 隔离与 `0.75x–1.35x` 实时变速复用缓存、断网未缓存静默回退系统 TTS、全 5 场景 `prefetchTts` 预取 |
| `0.19.27`（R11.2.27） | 47 | `98fe27b` **检测进度实时存档防误滑**（`kv['memoryCheckDraft']`，含队列/`1/2` 连对/撤回栈，切后台与杀后台重进均自动续测，侧滑返回弹暂停确认，首页「记忆检测」显示 `续 X/Y` 角标）；**难词本分组攻克 + 双重防瞬时记忆误判**（`25 / 30(推荐) / 50 / 自定义最低 20 词 / 全部`，尾组 `<20` 自动合并/均分，基于 `lastCheckedAt` 自动轮转未测难词，收尾剩余 `<6` 张卡自动插入 `6` 张易混/本组干扰垫词，结算页一键继续下一组）；**彻底删除百度与腾讯付费语音**（仅保留 `在线语音` + `手机本地语音`，旧存档自动归并 `free` 并清 `baiduToken`）；**彻底移除大模型 `CPU+GPU 混合 (hybrid)` 模式**（仅保留 `CPU / GPU / 自动`，旧配置自动归一化 `auto`） |
| `0.19.28`（R11.2.28） | 48 | `04e0f82` **记忆强度检测设置页排版彻底重构**：修复 `.mc-hard-banner` 单行横向 Flex 挤压与横向溢出 bug（`overflow-x: hidden` + 纵向三层卡片：`难词/观察中/毕业` 单行统计+右上 `⚡搭配`/`查看`、全宽说明行、自动换行分组档位与选组胶囊、`复测第 X/Y 组` + `含未到期`）；顶部说明精简为一行，双限时框合并为单张联动选项卡（`单元 3s | 难词 5s`），顶/底开始按钮精简为单行不折行；**切换词库移除 `⠿` 六点手柄**（仅保留长按卡片 `260ms` 拖动排序，杜绝滑列表/点导出误触）；**首页「单词 ↔ 句子」切换防晃动与无瞬移来回过渡**（动效解耦：果冻弹性仅留底栏玻璃胶囊，上方主页改用临界阻尼 `stepCriticalPager` 零过冲严锁 `[0, 1]`；底栏 `down && !externalScrub` 改为平滑追随弹簧 `kf=1444` 消灭单帧瞬移，当前栏相对位移跟手 + 异侧 `150ms` 长按平滑滑入） |
| `0.19.29`（R11.2.29） | 49 | **记忆强度检测打开概率闪退四重加固**：① `liquidGlass.js` 安全解绑 WebGL 资源并调用 `WEBGL_lose_context.loseContext()`、`canvas` 缩 `1×1` 及 `webglcontextlost` 兜底（零 GPU 句柄泄漏）；② `MainActivity.java` 注册 `WebViewListener.onRenderProcessGone` 返回 `true` 并原地 `recreate()` 自愈防系统强杀；③ `memoryCheck.js` 修复 `state`/`activeDeckCtrl` TDZ 清理竞态、同步渲染 `0ms` 骨架卸掉首页 WebGL 图层、单次读库预检替代双倍全库扫描，易混词索引与搭配表推迟到开测懒加载；④ 首页自动云备份延后 `5s` 并在活跃背词/检测页自动避让。**难词本四档进度严格分池独立检测与查看**：`hardMeta.js` 新增 `HARD_PROGRESS_BUCKETS` / `watchStages` / `pickDefaultHardBucket` / `resolveHardBucketWords`，面板改为 2×2 分池卡（`📕 未过难词` 默认优先 / `⏳ 第1关·隔天` / `⏳ 第2关·第3天` / `🎓 第3关·毕业关`），分组/顶栏/存档/结算页「继续下一组」全程锁死同进度档零混测（本档清零后再提供一键切去下一档）；`wordlist.js`「观察中」新增 `第1关 / 第2关 / 第3关` 筛选胶囊（已完成 58 文件/420 用例单测、`390×844` 手机尺寸截图核验与构建签名校验，待真机实测） |

---

## 3. 工程目录结构

```text
qibianci-android-github/
├── src/
│   ├── main.js                       # 16 条 Hash 路由与串行页面渲染调度
│   ├── styles.css                    # 8 套主题变量、Liquid Glass、3D 掀牌与动效样式
│   ├── core/                         # 纯算法：scheduler/review/selftest/memoryCheck/stats/trend/aiPrompt/modelCatalog 等
│   ├── data/                         # IndexedDB qibianci v3 (db.js)、settings.js、ttsCache.js、dict.js、diagnosticLog.js 等
│   ├── nlp/                          # wink-nlp 本地英语分词、词性、词形还原、浅层句法
│   ├── platform/                     # 备份、通知、haptics.js、soundEffects.js、tts/(baidu/tencent/system/engine)、llm/(backendPolicy/localLlm/modelManager)
│   └── ui/                           # 页面与组件：home、study、reviewPage、quickbrush、selfTest、memoryCheck、deckCard、themes、motion、liquidGlass、settings、modelCenter、aiAssistant、aiFab、diagnosticsPage 等
├── android/app/src/main/
│   ├── java/com/qibianci/app/        # 18 个原生类（MainActivity/LocalLlmPlugin/ModelOperationCoordinator/ModelDownloadManager/SystemTtsPlugin/WebDavPlugin/AppIconPlugin/ReminderScheduler 等）
│   ├── cpp/                          # qibianci_llm.cpp、CMakeLists.txt、host-toolchain-zig.cmake.in
│   └── assets/model-catalog.json     # 内置模型清单（与 MODEL_CATALOG/model-catalog.json 一致）
├── android/app/src/test/java/...     # ModelOperationCoordinatorTest.java + ModelErrorCodesTest.java（17 个 @Test）
├── third_party/                      # llama.cpp (1.1.0 / ggml 1.1.1) 与 vulkan-headers
├── tests/                            # Vitest 单元测试（54 个文件 / 405 个用例）
├── MODEL_CATALOG/                    # 模型清单、校验哈希与下载说明
├── DIAGNOSTICS/ & RELEASES/          # 诊断文档、APK SHA256SUMS.txt 与发布记录
├── docs/handoff/ & docs/history/     # 交接指南与 R5–R11.2.2 历史快照
├── PROJECT_HANDOVER.md               # 新 AI 工具一站式接手交接总文档
├── DOCUMENTATION_AUDIT.md            # 历史版本追溯与文档全量审计报告
├── VERSION_HISTORY.md                # 完整版本历史与 APK 档案
└── AGENTS.md / GEMINI.md / .agents/  # 项目工程保护与开发规则
```

- 仓外交付目录：`C:\Users\aikun\Desktop\映像文件\qibianci-android-github-artifacts\`（不入 Git），存放各版测试 APK、调试签名 `signing/qibianci-debug.keystore` 与 `SHA256SUMS.txt`。

---

## 4. 环境与构建方法（Windows PowerShell）

| 组件 | 实测基线 | 说明 |
|---|---|---|
| Node.js / npm | Node `24.22.1` / npm `11.19.1` | PowerShell 下须用 `npm.cmd` / `npx.cmd` |
| JDK / Android SDK | Temurin JDK 21 / `compileSdk 36` / `targetSdk 36` / `minSdk 24` | 需在本机创建 `android/local.properties` 指定 `sdk.dir` |
| NDK / CMake / Gradle | NDK `29.0.13113456` / CMake `3.31.6` / Gradle `8.14.3` / AGP `8.13.0` | 默认启用 `GGML_VULKAN=ON`，Windows 需 `python` + `ziglang` |

> **全新克隆必读**：`android/.gitignore` 排除了 Capacitor 同步产物，克隆后须先运行 `npm.cmd ci` 与 `npm.cmd run sync:android` 才会生成 `android/app/src/main/assets/public` 等文件，且需将外部调试签名 `qibianci-debug.keystore` 放回 `android/app/`（不可入库）才能沿用同签名覆盖升级。

```powershell
# 1. 安装依赖与运行全部前端单测（期望 52 文件 / 395 用例通过）
npm.cmd ci
npm.cmd test

# 2. 构建前端并同步到 Android 工程
npm.cmd run sync:android

# 3. 编译 Debug APK（默认含 Vulkan；加 -PqibianciCpuOnly 可构建纯 CPU 排查包）
Set-Location android
.\gradlew.bat assembleDebug
```

---

## 5. 测试、发布与诚实验证边界

- **前端单测**：`0.19.23` 当前源码实测 `52` 个测试文件 / `395` 个用例全部通过；Vite 生产构建 `220` 模块通过。
- **Android JUnit & Debug APK**：项目 JVM 单测 `17` 个（另含模板 1 个）与 `assembleDebug`（47s）均已实测通过；`0.19.23 (vc43)` APK 大小为 `19,113,061` B（`aapt`/`apksigner v2+v3` 已验，SHA-256 `2a807137...`）。
- **当前技术状态摘要（详见 [KNOWN_ISSUES.md](KNOWN_ISSUES.md)）**：
  - **签名方案**：`debug` 显式配置 `v1 + v2 + v3`（全系列统一证书 `738c7b68...`），`apksigner` 实测 `v2+v3` 通过；`release` 无独立 `signingConfig`。
  - **R8 压缩与混淆**：**未启用**（`release` `minifyEnabled false`，当前发布包均为 `assembleDebug`）。
  - **Mixed CPU+GPU 兼容性**：`hybrid` 模式在 OnePlus Ace 5（Adreno 750）`0.19.3` 实测报错，已暂搁置，具体 `vk::SystemError` 日志待捕获。
- **真机实测边界（严禁虚报）**：
  - `0.19.3` 已完成手机常规验收与 CPU/GPU/自动模式确认，混合推理模式因设备兼容性报错暂搁置。
  - `0.19.5` 反馈的 4 项 UI 问题已于 `0.19.6` 修复；`0.19.9` 已通过手机 Via 浏览器下载覆盖安装并完成坚果云账号配置；`0.19.20` 实机截图反馈已于 `0.19.21` 精修。
  - **`0.19.23 (vc43)`**（含 `0.19.10–0.19.23` 累计改动：词表上下双层紧凑布局、`résumé` 重音词自愈、考试用法型固定搭配与预取、WebGL 液态玻璃底栏、双页 ViewPager、原生 AlarmClock 提醒、全局返回栈等）已完成自动化单测与 APK 打包，**尚待手机安装 `qibianci-r11.2.23.apk` 真机实测**。
  - 遗留未解决项与技术债见 [KNOWN_ISSUES.md](KNOWN_ISSUES.md) 与 [FEATURE_STATUS.md](FEATURE_STATUS.md)。

---

## 6. 核心文档索引

- **长期接手总入口**：[PROJECT_HANDOVER.md](PROJECT_HANDOVER.md)
- **项目规则红线**：[AGENTS.md](AGENTS.md)
- **项目总览与当前状态**：[PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md)、[PROJECT_STATUS.md](PROJECT_STATUS.md)
- **完整版本演进（Stage 1–R11.2.23）**：[VERSION_HISTORY.md](VERSION_HISTORY.md)、[docs/history/VERSION_LEDGER.md](docs/history/VERSION_LEDGER.md)
- **功能实现与真机边界**：[FEATURE_STATUS.md](FEATURE_STATUS.md)
- **系统架构与数据/原生设计**：[ARCHITECTURE.md](ARCHITECTURE.md)
- **构建、GitHub 工作流与发布**：[BUILD_GUIDE.md](BUILD_GUIDE.md)、[GITHUB_WORKFLOW.md](GITHUB_WORKFLOW.md)、[RELEASES/README.md](RELEASES/README.md)
- **已知问题、待办与审计报告**：[KNOWN_ISSUES.md](KNOWN_ISSUES.md)、[TODO.md](TODO.md)、[DOCUMENTATION_AUDIT.md](DOCUMENTATION_AUDIT.md)
- **历史归档（只读追溯）**：[历史文档说明.md](历史文档说明.md)、`docs/history/`
