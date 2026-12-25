## 归档说明与警告
- **重要声明**：由于本项目于 **`0.19.2`（`R11.2.2`）** 才正式初始化 Git 仓库，本归档 Release 自动附带的 GitHub `Source code (zip/tar.gz)` 为 `0.19.2` 基线源码；下方所附 6 个 APK 均为各对应历史时期的真实原版编译产物。
- **同签名与升级警告**：全系列包（R9 至 R11.2.6）均使用同一调试签名（证书 SHA-256：`738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`）。**严禁从高版本（如 0.19.6）直接覆盖降级安装这些旧包**（Android 会拒绝降级，强制卸载会清空 IndexedDB 本地学习记录与 `files/models/`）；仅建议用于留档追溯或空白设备历史复现。

---

## 各版本全部细节改动与包体校验

### 1. R9 (`0.16.0` / `versionCode 16`)
- **文件名**：`qibianci-r9-0.16.0-vc16.apk`｜**大小**：`5,692,702` 字节
- **SHA-256**：`ffdb8e53447f8a2c82f93dfad0e45fbcc107a8366b545abf9d58dc2a837927b1`
- **细节改动**：引入 `wink-nlp@2.4.0` 与 `wink-eng-lite-web-model@1.8.1` 实现纯离线英语分词、词性标注、词形还原与浅层句法分析；新增词条释义在线编辑；解决拟定回退编号冲突并定为 `vc16`（前端单测基线 `24` 文件 / `218` 用例）。

### 2. R10 (`0.17.0` / `versionCode 17`)
- **文件名**：`qibianci-r10-0.17.0-vc17.apk`｜**大小**：`11,133,056` 字节
- **SHA-256**：`889d1b029cc227d7d7046f3f377a727ac0110c7bbd737b595d7e920273d026da`
- **细节改动**：首次集成原生 `llama.cpp` 与 Qwen2.5-7B-Instruct 单文件模型，新增 AI 英语助手悬浮球、对话面板与模型下载/导入/SHA-256 校验（前端单测基线 `25` 文件 / `221` 用例；注：R10 文档曾误写可直接降级 R9，R11 已纠正）。

### 3. R11-0 (`0.18.0` / `versionCode 18`)
- **文件名**：`qibianci-r11-0.18.0-vc18.apk`｜**大小**：`10,524,581` 字节
- **SHA-256**：`5d79b2c9fdcf70217e6f1af3eaee3e9ead08b2840dff8ddc3895d2b54857c31d`（注：与 `R11交付说明.md` 所记 `779cd1f7...` 属同体积不同构建哈希副本）
- **细节改动**：统一 `model-catalog.json`（5 款 Qwen2.5：0.5B/1.5B/3B/7B split/7B R10 兼容）、固定 `hf-mirror.com` revision；`ModelDownloadManager` 支持 `.part` 断点续传与多文件原子提交；`ModelVerifier` 每次加载前全量校验 SHA-256；引入 `ModelOperationCoordinator`、采样器每轮重建、逐 token 流式输出、`aiPrompt` 上下文裁剪、悬浮球边缘吸附记忆；更新 JNI 签名移除旧 `.so`；CMake Debug 强制 `-O3` 并提供 `-PqibianciVulkan` 实验开关（前端单测 `28→29` 文件 / `241+` 用例）。

### 4. R11.1 (`0.18.1` / `versionCode 19`)
- **文件名**：`qibianci-r11.1-0.18.1-vc19.apk`｜**大小**：`8,727,521` 字节
- **SHA-256**：`dc21868b837babb39b7e775de777a81c0766944f663b3875f759391bdb77ea7a`
- **细节改动**：归档源码 ZIP 显示 `build.gradle` 为 `0.18.1 / vc19`、`package.json` 仍标 `0.18.0`，测试目录含 `29` 个 `.test.js` 文件；**具体代码级增量差异无专门文档或 Git 记录，如实标注为「历史版本待确认」**。

### 5. R11.2 (`0.19.0` / `versionCode 20`)
- **文件名**：`qibianci-r11.2-0.19.0-vc20.apk`｜**大小**：`30,400,688` 字节
- **SHA-256**：`8472a245de23886f0967b00b524c43e71dd0e47201626c80cacd7101b943cb7c`
- **细节改动**：默认开启 `GGML_VULKAN=ON`，内置 `third_party/vulkan-headers` 并配置 NDK `glslc` + Windows Zig 主机交叉编译（保留 `-PqibianciCpuOnly`）；新增 `nativeBackendInfo()` 探测 ggml 设备与 Vulkan API 版本；新增 `src/platform/llm/backendPolicy.js` 四模式策略（CPU/GPU/自动/混合）与 `aiPerfPage` 性能统计页；补充 `ModelOperationCoordinatorTest` 10 个 JUnit 用例（前端单测 `30` 文件 / `260` 用例）。

### 6. R11.2.1 (`0.19.1` / `versionCode 21`)
- **文件名**：`qibianci-r11.2.1-0.19.1-vc21.apk`｜**大小**：`18,331,997` 字节
- **SHA-256**：`2c9c7e801a321b15e5486baacd143684fb98340f8b0261184da56b25db42b414`
- **细节改动**：补齐 `aiAssistant.js` 缺失的 `getModelRuntimeSettings` 导入修复全模式聊天 `ReferenceError`；`backendPolicy.js` 混合层数上限强制 `<= nLayers - 1`；`modelCenter.js` 防重复加载；`qibianci_llm.cpp` 全量 JNI `try/catch`（捕获 `vk::SystemError`）、GPU 显存预检与 `n_ubatch <= 128` 限制；`LocalLlmPlugin.java` `backendInfo` 线程隔离（前端单测 `31` 文件 / `268` 用例，JUnit `10` 用例）。

---

## 独立版本 Release 导航（补全历史索引）

本合集保留原始 6 个 APK 附件不变。以下各版本均已准备独立历史 Release 页面（含统一 9 段式说明、源码包或缺失声明）：

| 版本 | Tag | 原版 APK |
|---|---|---|
| R9 (`0.16.0 / vc16`) | `v0.16.0` | `qibianci-r9.apk`（`5,692,702` B） |
| R10 (`0.17.0 / vc17`) | `v0.17.0` | `qibianci-r10.apk`（`11,133,056` B） |
| R11 / R11-fix1 (`0.18.0 / vc18`) | `v0.18.0` | `qibianci-r11-0.18.0-vc18.apk`（`10,524,581` B） |
| R11.1 (`0.18.1 / vc19`) | `v0.18.1` | `qibianci-r11.apk`（`8,727,521` B） |
| R11.2 (`0.19.0 / vc20`) | `v0.19.0` | `qibianci-r11.2.apk`（`30,400,688` B） |
| R11.2.1 (`0.19.1 / vc21`) | `v0.19.1` | `qibianci-r11.2.1.apk`（`18,331,997` B） |
