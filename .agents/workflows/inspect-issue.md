# 工作流：定位 Bug 与读取日志

## 目标

用真实证据定位问题，不靠猜测改代码。

## 前端问题

1. 复现路径写清楚：路由、操作、预期、实际。
2. 查看 `src/data/diagnosticLog.js` 记录：设置 → 诊断与错误日志。
3. 检查控制台错误与未定义导入：搜索调用文件是否缺少 `import`。
4. 相关测试：`tests/r11-2-1-chat.test.js`（导入完整性）、对应模块测试。

## AI / Native 问题

1. 打开「诊断与错误日志」，记录：
   - `state`、`backend`、`gpuFallbackReason`
   - `lastErrorDetail` 的 `code/stage/detail`
   - `nativeLogs`、`javaLogs` 中的失败阶段
2. 对照错误码：
   - `android/app/src/main/java/com/qibianci/app/ModelErrorCodes.java`
   - `android/app/src/main/cpp/qibianci_llm.cpp` 的 `NativeCode`
3. 判断失败阶段：LOAD / CONTEXT / WARMUP / TOKENIZE / PREFILL / SAMPLER / DECODE。
4. 如需设备日志：`adb logcat -s QibianciLlama LocalLlm`（有真机时）。
5. 若为进程级中止（`GGML_ABORT`/SIGSEGV），查 tombstone，不要试图用 Java try/catch 解释。

## 修复前

- 写出“证据 → 假设 → 最小验证”的一段说明。
- 不得在没有日志/复现的情况下大改架构。
- 修复后补测试或记录无法自动化的真机验证项。
