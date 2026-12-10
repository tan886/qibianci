# 七遍词后续开发任务清单（TODO）

> 本清单按优先级排期，当前接管审计阶段尚未修改任何业务代码，等待用户确认后按 P0 → P1 → P2 → P3 依次推进。

## P0：安全加固与真机基线验收（最高优先级，阻塞后续功能迭代）

- [ ] **P0-1 将 GitHub 仓库设为 Private**：在 `https://github.com/tan886/qibianci/settings` 将可见性由 Public 改为 Private。
- [ ] **P0-2 提交并推送接管审计文档**：经用户确认后，将本次新建的 9 份审计文档提交推送至 `origin/main`。
- [ ] **P0-3 真机实测 R11.2.2（`0.19.2 / vc22`）**：
  - 将 `qibianci-android-github-artifacts/apk/qibianci-r11.2.2.apk` 覆盖安装到 OnePlus Ace 5（Android 15），验证 IndexedDB 学习记录完整保留。
  - 在「设置 → AI 英语助手 → 诊断与错误日志」及聊天面板分别测试 **CPU / GPU(Vulkan) / 自动 / CPU+GPU 混合** 四种模式。
  - 导出真实诊断日志文本，核实 Adreno 750 上 Vulkan 是否可用或记录具体 `vk::SystemError` 错误文本，回填 `FEATURE_STATUS.md` 与 `KNOWN_ISSUES.md`。
- [ ] **P0-4 本机零改动复现构建校验**：按 `BUILD_GUIDE.md` 补齐本地忽略的 `android/local.properties` 与 `android/app/qibianci-debug.keystore`，运行 `npm.cmd run sync:android` 与 `gradlew.bat assembleDebug`，确认本机可稳定产出与 R11.2.2 同签名可运行的 APK。

---

## P1：原生诊断与模型管理稳定性修复（源码审计新发现）

- [ ] **P1-1 修复 `qibianci_llm.cpp:350-367` JSON 缓冲截断**：将 `backend_info_json()` 改用 `std::string` 动态拼接，消除多设备或长 `gpuFallbackReason` 导致 `char head[1024]` 截断成非法 JSON 的隐患。
- [ ] **P1-2 修复 Native 日志时间戳错位**：将 `qibianci_llm.cpp:59-61` 的 `steady_clock` 改为 `system_clock`，使 C++ 日志与 JS/Java 日志在 `diagnosticLog.js` 中能按真实时间对齐排序。
- [ ] **P1-3 修复诊断页快速测试与导出问题**：
  - `src/ui/diagnosticsPage.js:221` 改用 ChatML 格式包装诊断 Prompt；
  - `src/ui/diagnosticsPage.js:198-205` 改用 `Share.share({ files: [res.uri] })` 并在 `finally` 中删除缓存临时文件（对齐 `backup.js`）。
- [ ] **P1-4 优化 `ModelOperationCoordinator` 并发边界**：在 `READY`（已加载但未生成）状态下，允许针对**非当前已加载模型**执行下载、导入、校验或删除，解决加载一个模型后无法在模型中心管理其他模型的问题，并补充 JUnit 回归用例。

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
