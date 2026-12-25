# 全系列源码索引与归档说明（SOURCE_CODE_INDEX）

## 一、本地孤立历史归档分支 `history/pre-git-archive`（20 个 Tag）

> 为绝不污染 `main` 且不冒充历史源码，所有 `0.19.2` 之前的历史版本统一挂载在孤立分支 `history/pre-git-archive`。
> 4 个精确源码缺失的版本（`stage2-v1.0`、`v0.4.0`、`v0.18.0`、`v0.19.0`）树内**仅含 `SOURCE_MISSING_NOTICE.md`**。

| Tag | 归档 Commit | 树内文件数 | 源码来源 | 源码 ZIP SHA-256 |
|---|---|---:|---|---|
| `stage2-v1.0` | `39e04b96e3` | `1` | 精确源码缺失（仅占位声明） | — |
| `v0.3.0` | `459db1fd87` | `89` | `qibianci-stage3-source-sanitized.zip` / 原 Git `90a5d9f` | `38494fc808bfbf97f9ea524d481b760705bf44a99be85b334af78be4859dbe80` |
| `v0.4.0` | `750859e60d` | `1` | 精确源码缺失（仅占位声明） | — |
| `v0.5.0` | `c6c0e75851` | `99` | `qibianci-stage5-source-sanitized.zip` / 原 Git `0435df3` | `00271911f759a8365aca54f351218859c0d59ecf5a1cd662c7751b7f46d4a01b` |
| `v0.6.0` | `559a97e264` | `111` | `qibianci-stage6-source-sanitized.zip` / 原 Git `edf2e8c` | `64b988e374f6ce21be7e50f17dffc0068aa371b6541580da65faeb0ab774947e` |
| `v0.7.0` | `c7fceb2186` | `114` | `qibianci-stage7-source-sanitized.zip` / 原 Git `c526b86` | `4e74775bbb3578b10eac3693d8ef2aa20ba2b8944b3518b66a4b7d5b85cfb5c0` |
| `v0.8.0` | `02aac647c9` | `120` | `qibianci-r1-source-sanitized.zip` / 原 Git `0c3c2dc` | `50469f3639c36efba538c7be22fcb87fefd8c1db51e82d3a763e8666f6cb2803` |
| `v0.9.0` | `e96345464b` | `127` | `qibianci-r2-source-sanitized.zip` / 原 Git `4535776` | `72fe0eaf1e831e152fc8d59c541adac0951876a94b067e92a5f8a131ca84336e` |
| `v0.10.0` | `9e19162f5d` | `132` | `qibianci-r3-source-sanitized.zip` / 原 Git `d957f6a` | `bf9d7d60874f8bbfb956fdc2c3a96b5a249ddc98ccd2aeafe77a979c6911948d` |
| `v0.11.0` | `c46a7ec1bc` | `135` | `qibianci-r4-source-sanitized.zip` / 原 Git `10e4185` | `ae2557a3ebbffa79a41c0d2caff934fe3d072f3532188a89a6c86802b92c3c38` |
| `v0.12.0` | `9c03d53a14` | `136` | `qibianci-r5-source-sanitized.zip` / 原 Git `bd6824f` | `411152a02da6b19f429aa021b050f52b96aab0da89e0aa78ec3b9bb3a5e813da` |
| `v0.13.0` | `f1375e9123` | `195` | `qibianci-r6-source-sanitized.zip` | `a2889f75b2bd8cb5b9e5b2c23d2f60eae0beb760859921380b1f9e6813e0e97d` |
| `v0.14.0` | `b9ae8f7afb` | `198` | `qibianci-r7-source-sanitized.zip` | `7d798c5d1cf18674a57e231282e4fbea0ecadffb3c6692ab5df17853c05e062a` |
| `v0.15.0` | `4c5f4da9a7` | `173` | `qibianci-r8-source-sanitized.zip` | `9128f779238a7056651f9a94ec498b1feaea5a2e3dfdd1b0f2f969d18b0d71c9` |
| `v0.16.0` | `46d08f3ac5` | `189` | `qibianci-r9-source-sanitized.zip` | `ba37a62a5f26926acb4e489721990fc4d899983a2384a0506a4fdd5716bc6a24` |
| `v0.17.0` | `30027e97fe` | `915` | `R10_MINIMAL_SOURCE.zip` | `baaa48c3513ee4eec5ba9dd229d82aaeedf50b232ce1b9a626f2bf40b5392f3e` |
| ↳ 附：`v0.17.0` | — | — | `R10_FULL_SOURCE.zip`（完整净化版） | `dfc4df3f55fa5ad529fd9e2f9b8913d60b8bf58aa496809af094af97e2051533` |
| `v0.18.0` | `3c87313263` | `1` | 精确源码缺失（仅占位声明） | — |
| `v0.18.1` | `2496d6b5a7` | `923` | `qibianci-r11-source.zip` | `caff800c8a2a8e3e08d0ed23fd00262077e2dd636bde362d4470470869a8d5d1` |
| `v0.19.0` | `580436a67f` | `1` | 精确源码缺失（仅占位声明） | — |
| `v0.19.1` | `b4904a4ff8` | `970` | `qibianci-r11.2.1-source.zip` | `a5aadcb47c362b6fe2a3fb445fa5faf4ce43205fdcab44b206792d063c8dfa4c` |

## 二、GitHub `main` 分支（`v0.19.2` – `v0.19.23`，22 个 Tag）

| Tag | Commit | 日期 (+0800) | 提交摘要 |
|---|---|---|---|
| `v0.19.2` | `65a72db643` | `2026-12-10 14:30:53` | chore: import qibianci R11.2.2 baseline (0.19.2 / versionCode 22) |
| `v0.19.3` | `1416d0e187` | `2026-12-10 16:01:57` | fix(llm): resolve P1 diagnostics & coordinator defects and bump to 0.19.3 (vc23) |
| `v0.19.4` | `da993039e1` | `2026-12-11 09:56:05` | chore(release): bump version to 0.19.4 (vc24) and archive r11.2.4 APK |
| `v0.19.5` | `48e352e89d` | `2026-12-17 17:56:28` | feat(ux): hard-bank 2x elimination, undo, haptics, auto-speak, bank merge, motion & 8 themes (0.19.5) |
| `v0.19.6` | `bf661899cb` | `2026-12-17 20:01:11` | docs: audit 0.18.0-0.19.6 history, sync all project docs, and add PROJECT_HANDOVER & DOCUMENTATION_AUDIT |
| `v0.19.7` | `deefd04a06` | `2026-12-19 00:20:47` | feat(ui): CoolApk GPU lens tabbar, full-size swipe card deck across study/review/quickbrush/memory-check, video-grade selftest sparkle & 4 sound packs (0.19.7) |
| `v0.19.8` | `4743f5f323` | `2026-12-19 13:56:50` | fix: allow deleting unstudied/empty banks, add words to empty banks, auto-name from file (v0.19.8) |
| `v0.19.9` | `0a81e1d90d` | `2026-12-19 14:41:40` | feat: add Jianguoyun/WebDAV daily auto full backup and fix home tabbar/trend bugs (v0.19.9) |
| `v0.19.10` | `f4f843213a` | `2026-12-19 15:21:02` | feat: remove 30s selftest timeout, add standalone dict cloud backup, enable v2+v3 signing (v0.19.10) |
| `v0.19.11` | `83e8862ac1` | `2026-12-19 15:57:05` | feat: sync hard banks, remember per-kind banks, fix flip snap & reminders, add custom app icons & reset progress (v0.19.11) |
| `v0.19.12` | `79f3ce0dad` | `2026-12-19 16:32:42` | feat(0.19.12): 原生 AlarmClock 定时复习提醒引擎与设置页单开手风琴抽屉重构 |
| `v0.19.13` | `7d2ef8e424` | `2026-12-19 16:39:08` | fix(0.19.13): 全局 LIFO 返回栈与 Android 侧边返回手势统一拦截修复 |
| `v0.19.14` | `2f08ee1ece` | `2026-12-19 18:21:49` | feat(0.19.14): 未分份难词复习直达、记忆检测默认单选双按钮与新学第2遍科学排序 |
| `v0.19.15` | `ff89551429` | `2026-12-19 18:49:07` | feat(0.19.15): 分份弹窗改造为「打乱词顺序」真洗牌开关（1 份也会重排词序） |
| `v0.19.16` | `23faaea07d` | `2026-12-20 11:54:14` | fix(0.19.16): 修复自动发音/重置缺陷、设置页秒开与全应用提速优化、词库列表上下排序 |
| `v0.19.17` | `695558dddc` | `2026-12-20 13:12:37` | feat(0.19.17): 新拟态 Vol.2 分段底栏、词库 4 模式拖拽排序与主页待复习红标弹窗 |
| `v0.19.18` | `a0d7e1f57b` | `2026-12-20 14:36:50` | fix(ui): 0.19.18 portal zero-offset drag reorder, nonlinear auto-scroll & CoolApk WebGL Liquid Glass dock |
| `v0.19.19` | `f30fdf8b42` | `2026-12-20 15:12:55` | feat(home): 0.19.19 dual-pane ViewPager synced 1:1 with CoolApk Liquid Glass dock & zero-teleport tap slide |
| `v0.19.20` | `20c2c9f3b5` | `2026-12-22 16:03:30` | feat: v0.19.20 难词三阶过渡 + 独立5s/犹豫判定 + 易混词防串 + 专升本/四级离线考频分份 |
| `v0.19.21` | `2334a63ba8` | `2026-12-22 17:05:14` | fix: v0.19.21 收紧易混词精度、下划线高亮、删手动犹豫按钮并精简检测界面 |
| `v0.19.22` | `444fa15e27` | `2026-12-24 12:27:05` | feat: v0.19.22 修复翻牌易混词点击发音并新增方案A固定搭配系统 |
| `v0.19.23` | `3bee08d807` | `2026-12-24 13:19:14` | feat: v0.19.23 词表双层紧凑重构、重音词全链路与自愈、用法型固定搭配优先与预取 |

## 三、档案二编码陷阱说明（CP437 → UTF-8）

档案二外层包装 `Qibianci_Mid_Late_Archive.zip.zip` 内的 `Qibianci_Mid_Late_Archive.zip` 及 `03_Source_ZIP/` 下 3 个源码包在 Windows 打包时未置 ZIP UTF-8 flag（`0x800`）。直接运行 Linux `unzip` 会产生中文文件名乱码（如 `R11ф║дф╗Ш...`）。本次所有解压与重建均通过 Python `zipfile` 自动执行 `cp437 → utf-8` 解码，已彻底消除乱码。

## 四、原始未公开带 Keystore 源码包哈希（仅留档，严禁分发）
- `qibianci-r5-source.zip`：`619,259` B｜`e3dacd72c7b38e6044ecdbe7896c809251a0921f873b3cf2bdc888ace7c1acf1`
- `qibianci-r6-source.zip`：`728,122` B｜`e95d4de4a1ffd87fe4a157cba125c6fa046176fb81bae64ad8b26df0aeec1030`
- `qibianci-r7-source.zip`：`741,625` B｜`7bc283c75b1e17c5ff4c9c9dd4429c3fede140be935f2a99ac520f96ad17df1f`
- `qibianci-r8-source.zip`：`690,160` B｜`c83fd0dc48f3dc293c02e56a95a1cf1e9951f00f9368e1ff9d4b07227c64c801`
- `qibianci-r9-source.zip`：`1,785,083` B｜`a8be83c1559e9d0c2504eb94a4504865b7d748d2e781491bbfd8962b961b244f`
- `qibianci-r10-source.zip`：`23,763,168` B｜`6f315d195104527cbe57a4d50ffc80af3294637d1ccc3dd2578f05e6f4320582`
