# 七遍词版本历史与历史成果档案

> 本文档汇总自项目 `docs/history/**` 原始文档、本机留存的历史源码 ZIP 以及 7 个已验证 APK 的实测元信息。历史数据均经工具链实测核对，未做推算或补齐。

## 一、迭代版本演进总表（R5 → R11.2.2）

> 早期重构阶段记录见 `docs/history/00-项目总览/进度日志.md`（包含阶段 2 `versionCode 1`、阶段 3 `0.3.0 / versionCode 3` 等）。以下为 R5 起完整可核实序列：

| 迭代代号 | `versionName` | `versionCode` | DB 版本 | 前端单测（文件 / 用例） | Java JUnit | 核心变更与已修复问题 |
|---|---|---|---|---|---|---|
| **R5** | `0.12.0` | `12` | v3 | 19 / 167（+ Playwright 34 步） | — | 单词/句子双轨基线、七遍排期与复习、百度 TTS 与语音缓存（v2）、离线词典（v3）、ZIP/JSON 备份 |
| **R6** | `0.13.0` | `13` | v3 | 21 / 185（+ Playwright 75 步） | — | 新增腾讯云 TTS（TC3 签名）与 Android 系统 TTS 三端引擎、多服务商 `tts2_` 缓存键、评价触感反馈（90ms 去重） |
| **R7** | `0.14.0` | `14` | v3 | 21 / 186（+ Playwright 85 步） | — | 单词自动发音默认开启、趋势统计兼容正序/乱序合并与历史未知键保留 |
| **R8** | `0.15.0` | `15` | v3 | 22 / 198（+ Playwright 97 步） | — | 句子分析、词形还原与语境解析规则增强 |
| **R9** | `0.16.0` | `16` | v3 | 24 / 218（ZIP 含 24 `.test.js`） | — | 引入 `wink-nlp@2.4.0` + `wink-eng-lite-web-model@1.8.1` 本地离线分词/词性/句法、词条释义在线编辑（解决原本拟定 R6 编号回退风险，直接定为 vc16） |
| **R10** | `0.17.0` | `17` | v3 | 25 / 221 | — | 引入本地 `llama.cpp` + Qwen2.5-7B-Instruct 单文件模型、AI 英语助手悬浮球与对话面板、模型下载/导入/SHA-256 校验（注：R10 文档曾误写可直接降级回 R9，R11 已纠正） |
| **R11 (R11-0)** | `0.18.0` | `18` | v3 | 28→29 / 241+ | — | 5 款 Qwen2.5 模型目录（0.5B–7B）、断点续传队列下载、Vulkan 后端支持与四模式推理框架、CMake Debug 强制 `-O3`、R11 新 JNI 签名（与 R10 旧 `.so` 不兼容） |
| **R11.1** | `0.18.1` | `19` | v3 | 29（ZIP 含 29 `.test.js`） | — | R11 增量修订构建（注：本机 R11 ZIP 中 `package.json` 仍写 `0.18.0`，`build.gradle` 为 `0.18.1 / vc19`） |
| **R11.2** | `0.19.0` | `20` | v3 | 30 / 260 | 10 | 新增 `ModelOperationCoordinator` 状态机解决切换模型卡死问题、按模型独立后端策略与性能测试页 `aiPerfPage` |
| **R11.2.1** | `0.19.1` | `21` | v3 | 31 / 268 | 10 | 修复聊天导入缺失、混合模式层数上限边界（`1..nLayers-1`）、防重复加载与崩溃防护 |
| **R11.2.2** | `0.19.2` | `22` | v3 | 32 / 277 | 13 | 修复 CPU 模式连带初始化 Vulkan 设备隐患（显式 `devices` 列表）、prefill 按真实 `n_batch` 分块、19 个原生细分错误码、三端诊断日志系统与导出 |
| **R11.2.3** | `0.19.3` | `23` | v3 | 32 / 278 | 17 | P1 缺陷修复：`qibianci_llm.cpp` 动态拼接 JSON 防截断、Native 日志改用 `system_clock`、诊断测试套用 ChatML 模板与规范文件分享清理、`ModelOperationCoordinator` 在 `READY` 时支持管理其他未加载模型 |
| **R11.2.4** | `0.19.4` | `24` | v3 | 33 / 288 | 17 | 新增 **记忆强度检测模式**：支持多单元勾选、看英想中 / 看中想英 / 双向混合 / 听音辨词四模式、1–30 秒自定义限时、超时与不熟自动汇总入跨单元统一「难词本」 |
| **R11.2.6**（当前） | **`0.19.6`** | **`26`** | **v3** | **35 / 298** | **17** | 修复词库切换点击无反应、`0%` 进度读数、液态玻璃底部 tabbar 居中错位与全主题紫色残留；自测升级下部 2×2 大拇指方块布局与答对双环烟花；速刷/检测记忆升级全屏感 3D 掀牌翻转与卡片堆叠；Apple Liquid Glass 多层折射卡片与透明 SDF 透镜滑块切换动画 |
| R11.2.5 | `0.19.5` | `25` | v3 | 34 / 294 | 17 | 难词本连对 2 次检测剔除与防误删放回、全背词场景「↩ 上一个」撤回与统一原生震动、单词/句子自动发音与速刷双方向、多词表合并、10 项微交互动效（含 3D 翻卡与卡片堆叠）及 8 套多主题（含双液态玻璃 + Claude 暖陶/暖炭） |

---

## 二、本机留存 APK 实测档案（7 个文件全部实测校验）

以下数据均在 **2026-12-10** 通过 `Get-FileHash -Algorithm SHA256`、`aapt dump badging` 与 `apksigner verify --print-certs` 实测获得：

| 版本 | `versionName` / `vc` | 大小（字节） | APK SHA-256 | 本机位置 |
|---|---|---|---|---|
| **R9** | `0.16.0` / `16`（文档确认） | `5,692,702` | `ffdb8e53447f8a2c82f93dfad0e45fbcc107a8366b545abf9d58dc2a837927b1` | `D:\Downloads\七遍词\R9\qibianci.apk` |
| **R10** | `0.17.0` / `17`（文档确认） | `11,133,056` | `889d1b029cc227d7d7046f3f377a727ac0110c7bbd737b595d7e920273d026da` | `D:\Downloads\七遍词\R10\qibianci-r10.apk` |
| **R11-0** | `0.18.0` / `18` | `10,524,581` | `5d79b2c9fdcf70217e6f1af3eaee3e9ead08b2840dff8ddc3895d2b54857c31d` | `D:\Downloads\qibianci-r11.apk` |
| **R11.1** | `0.18.1` / `19` | `8,727,521` | `dc21868b837babb39b7e775de777a81c0766944f663b3875f759391bdb77ea7a` | `qibianci-android-github-artifacts/apk/qibianci-r11.apk` |
| **R11.2** | `0.19.0` / `20` | `30,400,688` | `8472a245de23886f0967b00b524c43e71dd0e47201626c80cacd7101b943cb7c` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.apk` |
| **R11.2.1** | `0.19.1` / `21` | `18,331,997` | `2c9c7e801a321b15e5486baacd143684fb98340f8b0261184da56b25db42b414` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.1.apk` |
| **R11.2.2** | `0.19.2` / `22` | `18,349,733` | `d8e58b9ba6c4908c5457b193e4acb95b972ed6385c8383ea55e4ae7809de452b` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.2.apk` |
| **R11.2.3** | `0.19.3` / `23` | `18,350,745` | `1c78c1d62dacaee278f5c56c674ed07a3d493fd303be3ac3d27d288ce9de895f` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.3.apk` |
| **R11.2.4** | `0.19.4` / `24` | `18,360,897` | `dcde4b60cd5cb14b5baee9995875ee45705b957f123e97d5edde0597115acc3d` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.4.apk` |
| **R11.2.6**（当前） | **`0.19.6` / `26`** | **`18,379,149`** | **`07b4388bb0fc2ff7b7143496a72d071fe0d13410e2c88af94ad2adf6ac1a327a`** | `qibianci-android-github-artifacts/apk/qibianci-r11.2.6.apk` |
| R11.2.5 | `0.19.5` / `25` | `18,375,253` | `bd707edf9f1f1a65b622e4e9cc6131b8cf7ae96899cef6b269e731adb5fe2d1f` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.5.apk` |

- **共同签名信息（11 个包全部一致）**：`Signer #1 certificate DN: C=US, O=Android, CN=Android Debug`，证书 SHA-256 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`；对应 keystore 位于 `C:\Users\aikun\Desktop\qibianci-android-github-artifacts\signing\qibianci-debug.keystore`（文件 SHA-256：`a1ed6b1178bfd67a0ec7c8c6daff6d0c156c0eaca6145f508d409cc0bd33bd46`）。
- 注：R9 与 R10 APK 在本次 `aapt dump badging` 探测中未输出 `package:` 摘要（原因未深究），其 `versionCode` 与 `versionName` 来自对应版本的 `build.gradle` 与审计报告；R11 至 R11.2.6 九个 APK 均由 `aapt` 直接输出验证 `com.qibianci.app`、`minSdk=24`、`targetSdk=36`、`arm64-v8a`。

---

## 三、历史成果保护与升级兼容性铁律

1. **同证书覆盖安装原则**：必须保留 `qibianci-debug.keystore` 且保证 `versionCode > 26`、`applicationId = "com.qibianci.app"`，才能在不丢失手机本地 IndexedDB 学习记录与 TTS 缓存的前提下覆盖升级。
2. **禁止直接覆盖降级**：Android 会拒绝低 `versionCode` 的包（`INSTALL_FAILED_VERSION_DOWNGRADE`）；若强行卸载重装会导致 IndexedDB 永久清空（除非先用 APP 内 ZIP 备份导出）。
3. **禁止复用 R10 原生 `.so`**：R11 起 `nativeLoad`/`nativeStart` JNI 签名已变更，并新增 `nativeStats`/`nativeLastErrorDetail`/`nativeDrainLogs`，旧版 `.so` 会导致运行时崩溃。
4. **历史文档只读归档**：`docs/history/` 下已保存 R5–R11.2.2 的原文快照，后续不得修改或删除历史版本纪录与旧 APK 档案。
