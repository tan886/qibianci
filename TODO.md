# 七遍词后续开发任务清单（TODO）

> 本清单按优先级排期：已完成 **`0.19.18 (vc38)`** Portal 零偏移词库拖拽+非线性边缘自动滚动与 1:1 酷安 WebGL 液态玻璃底栏（左右 16px 通宽，完整包含 `0.19.12–0.19.17` 全部更新），等待真机安装实测。

## P0：安全加固与真机基线验收（最高优先级，阻塞后续功能迭代）

- [x] **P0-1 将 GitHub 仓库设为 Private**：用户已在 GitHub 将 `tan886/qibianci` 设为 Private（公开 API 返回 HTTP 404 已核实）。
- [x] **P0-2 提交并推送接管审计文档**：已将 9 份接管文档提交并推送至 `origin/main`（`f972d22`）。
- [x] **P0-3 0.19.3 真机常规验收（OnePlus Ace 5）**：用户已在手机完成 `0.19.3 (vc23)` 安装与日常功能测试（仅混合推理模式因设备兼容暂搁置，后续开发重心回归背单词核心功能）。
- [x] **P0-4 本机零改动复现构建校验**：已补齐本地忽略的 `android/local.properties` 与调试签名并完成 `npm.cmd run build`、`npx.cmd cap sync android` 与 `gradlew.bat assembleDebug`（`0.19.2` `18,349,733` B；随后 `0.19.3`–`0.19.6` 均已完成本机构建与校验，证书指纹 `738c7b68...` 一致）。
- [x] **P0-4.5 历史文档审计与长期交接体系建设**：已完成 `0.18.0–0.19.6` 全量历史追溯，更新 `README.md`、`VERSION_HISTORY.md` 及全套文档，并新建 `PROJECT_HANDOVER.md` 与 `DOCUMENTATION_AUDIT.md`。
- [ ] **P0-5 `0.19.18 (vc38)` 真机实测**：安装 `qibianci-r11.2.18.apk` 后，重点实测：① 选词库列表长按/手柄拖拽（按住卡片是否 0 偏移且无歪斜、滚到 Lesson 20+ 是否依然牢牢粘在指尖、拖近上下边缘是否触发非线性加速自动滚动并有光晕提示、松手是否平滑落位、拖出区外是否回弹归位）；② 底部「单词 / 句子」酷安 WebGL 液态玻璃底栏（左右留 16px 视觉比例、滚动内容从玻璃背后透出、按住弹簧凸出上下边缘的大透镜与放大/折射/彩边、快滑果冻拉长与松手过冲吸附、双态矢量图标无飘字、浅/深色主题切换联动）；③ 主页待复习红标点击切换与 `0.19.16` 自动发音修复、设置页秒开。

---

## P1：原生诊断与模型管理稳定性修复（源码审计新发现）

- [x] **P1-1 修复 `qibianci_llm.cpp` JSON 缓冲截断**：`backend_info_json()` 与 `nativeLastErrorDetail` 已改用 `std::string` 动态拼接（已完成单测与 APK 编译，待真机验证）。
- [x] **P1-2 修复 Native 日志时间戳错位**：`qibianci_llm.cpp` 改用 `system_clock::now()`，并在 `diagnosticsPage.js` 新增 `normalizeNativeTimestamp()` 兼容（已完成单测与 APK 编译，待真机验证）。
- [x] **P1-3 修复诊断页快速测试与导出问题**：
  - `src/ui/diagnosticsPage.js` 已改用 `buildDiagnosticTestPrompt()` 包裹 ChatML 模板；
  - `exportLogs()` 已改用 `Share.share({ files: [res.uri] })` 并在 `finally` 删除 Cache 临时文件（已完成单测与 APK 编译，待真机验证）。
- [x] **P1-4 优化 `ModelOperationCoordinator` 并发边界**：`ModelOperationState` 新增 `keepsLoadedModel()`，`ModelOperationCoordinator` 在 `READY` 状态下允许对非已加载模型下载/导入/校验/删除并恢复 `READY`（已完成 JUnit 17/17 与 APK 编译，待真机验证）。

---

## P2：TTS 与学习体验改进

- [ ] **P2-1 Android 系统 TTS 播完回调**：在 `SystemTtsPlugin.java` 接入 `UtteranceProgressListener`，解决句子学习/复习页使用系统 TTS 时朗读状态瞬间跳回的问题。
- [ ] **P2-2 离线智能回退策略**：在设置页增加开关（或默认允许）：已配置云端 TTS 密钥但离线且未命中缓存时，临时回退系统本地 TTS 朗读，避免断网时单词卡片完全失声。
- [ ] **P2-3 TTS 音频缓存容量管理**：在设置页展示 `tts` 表占用并支持按保留最近天数或容量上限清理。
- [ ] **P2-4 Android 13–15 通知与前台下载真机核验**：确认 `POST_NOTIFICATIONS` 授权引导及大模型长时间下载在锁屏/切后台下的保活表现。

---

## P3：工程整洁、性能优化与发布准备

- [ ] **P3-1 清理根级重复历史文档（需用户确认）**：根目录 49 份历史 `.md` 与 `docs/history/**` 完全重复，确认后可移出根目录以保持仓库整洁。
- [ ] **P3-2 优化 `wink-eng-lite-web-model`（3.81 MB）打包体积与按需加载**：消除 Vite 构建大 chunk 警告，进一步加速纯单词学习首屏启动。
- [ ] **P3-3 正式 Release 构建签名与 R8 规范**：若后续有正式对外发布需求，配置独立的 `release` keystore 与环境变量注入方案（严禁口令入库），并提前在文档内提供从 Debug 签名包通过 ZIP 备份迁移至正式签名包的指引。
