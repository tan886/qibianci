# 七遍词 · R11 完整源码工程

- 基线：R10（`0.17.0 / versionCode 17`）
- 当前版本：`0.18.0 / versionCode 18`
- applicationId：`com.qibianci.app`（未变）
- 签名：继续使用工程内 `qibianci-debug.keystore`（与 R9/R10 相同，可覆盖安装）
- 本地数据库：IndexedDB `qibianci` v3（R11-0 不修改结构）
- 前端：Vite 7 + 原生 ES Modules；测试：Vitest

> 本工程是 R11 全阶段源码：R11-0 稳定性修复、R11-1 推理与流式优化、R11-2 多模型管理、R11-3 悬浮球升级。
> 没有删除任何 R10 原有功能，也没有把未验证项写成“已通过”。真机验收与 Vulkan 实测结果见专项文档。

---

## 1. R11 主要变化

### R11-0 稳定性与正确性

- 模型每次加载前重新完整计算 SHA-256（`ModelVerifier`），不再信任历史记录。
- 区分“官方下载”和“用户导入”：用户导入即使哈希匹配，也只显示“与官方清单哈希一致”，不标记为官方认证。
- 新增 `ModelOperationCoordinator` + `ModelOperationState`，所有加载/生成/停止/卸载/删除/下载/导入/校验走同一原子状态机，使用 `operationId` 防止旧任务覆盖新状态。
- 修复模型加载中/使用中删除或覆盖的风险；删除前必须卸载。
- 修复 AI 面板关闭、页面切后台、切换模型时的加载/生成生命周期；加载可取消，生成可停止，迟到 token 不会写入新会话。
- 原生层新增稳定错误码 `nativeLastError()`；`llama_decode` 失败会明确上报，不再被当成正常结束。
- JNI 资源按 sampler → context → model 逆序释放；重复 stop/unload/shutdown 安全；加载失败清理部分初始化。
- 下载改为事务式：`.part` + 大小/Content-Range/ETag/Last-Modified/Content-Length/实际字节/磁盘空间校验 + SHA-256，最后原子替换；失败不破坏已安装模型。
- 修复 R10 文档里的错误回退说明：**R9 的 versionCode 低于 R10，不能直接覆盖降级；卸载一定丢学习数据。**

### R11-1 推理性能与流式输出

- 模型级参数：上下文长度、线程数、Batch Size、最大输出、GPU 层数、temperature/top_p/top_k/重复惩罚。
- 采样器每次生成重建，参数即时生效；支持真正的逐 token 流式输出。
- UI 使用 `requestAnimationFrame` 合并 token 更新，避免高频重绘；首 token 立即显示，后续持续追加。
- 首 token 超时 / 长时间无输出会自动停止并返回 `GEN_TIMEOUT`。
- 上下文预算管理：优先保留系统提示词、当前问题和最近历史；超出时丢弃最旧历史并明确提示“上下文已压缩”。
- 新增 AI 性能统计：首字延迟、总时长、输出 token、tok/s、prefill token、后端、上下文、GPU 层数、线程、可用内存、设备温度状态（Android 10+）。
- 普通界面只显示简洁指标，性能页可切换高级信息。

### R11-2 多模型管理

- 统一模型清单 `android/app/src/main/assets/model-catalog.json`，Java 与前端读取同一份文件，不在多个页面硬编码。
- 首批：Qwen2.5-0.5B / 1.5B / 3B / 7B（官方 Q4_K_M），以及 R10 已下载的 7B 单文件兼容包。
- 每个模型独立下载、暂停、继续、取消、删除、校验、加载、卸载、设为当前、重命名。
- 单模型驻留：切换前停止生成并卸载旧模型；不会同时占用两份大内存。
- 下载中心集成在模型中心：进度、百分比、已下载/总大小、速度、剩余时间、排队、断点续传、失败重试、下载完成自动校验。
- 用户可通过系统文件选择器导入单文件 GGUF；分两段的官方 7B 会明确提示使用下载，不做假导入。
- 官方模型固定 revision，避免 main 分支漂移。

### R11-3 AI 悬浮球

- 长按或移动进入拖动，松手自动吸附左/右边缘，纵向位置保留。
- 小/中/大三档尺寸，透明度 30%–100%，可关闭文字。
- 位置、大小、透明度、边缘吸附保存到本机，下次打开恢复。
- 关闭后可从设置重新开启；支持恢复默认位置。
- AI 面板新增：模型入口、聊天历史、新建对话、停止生成、复制、重新生成、模式切换、纠错快捷入口、上下文压缩提示。

---

## 2. 模型清单（R11-0 固定四种规格 + R10 兼容包）

| 模型 | 量化 | 大小 | 文件数 | 建议可用内存 |
|---|---|---:|---:|---:|
| Qwen2.5-0.5B-Instruct | Q4_K_M | 491,400,032 B | 1 | 1.2 GB |
| Qwen2.5-1.5B-Instruct（默认） | Q4_K_M | 1,117,320,736 B | 1 | 2.3 GB |
| Qwen2.5-3B-Instruct | Q4_K_M | 2,104,932,768 B | 1 | 3.8 GB |
| Qwen2.5-7B-Instruct | Q4_K_M | 4,683,073,632 B | 2（split） | 7.0 GB |
| Qwen2.5-7B-Instruct（R10 兼容包） | Q4_K_M | 4,683,074,240 B | 1 | 7.0 GB |

- 真实文件名、SHA-256、固定 revision、下载地址模板全部在 `model-catalog.json`。
- SHA-256 来自仓库 LFS 元数据（2026-11-29 实测查询），**本轮没有下载 4.4GB 文件做独立复核**；这一点在模型说明和测试报告中明确标注。
- 官方包走 `https://hf-mirror.com/{repo}/resolve/{revision}/{file}`；不是编造的下载地址。

详见 `R11模型清单与下载说明.md`。

---

## 3. 环境与构建

| 软件 | 版本 |
|---|---|
| JDK | 21 |
| compileSdk / targetSdk | 36 |
| minSdk | 24 |
| NDK | 29.0.13113456 |
| CMake | 3.31.6 |
| Gradle / AGP | 8.14.3 / 8.13.0 |
| Node | 20+（本轮 22/24 均可） |

```bash
npm ci
npm test
npm run build

npx cap sync android
cd android
./gradlew assembleDebug
```

APK 输出：`android/app/build/outputs/apk/debug/app-debug.apk`

> **预编译 `.so`：** R11 修改了 JNI 签名，R10 的 `libqibianci_llm.so` 不兼容，已从 `jniLibs` 移除。
> 本工程默认用 `third_party/llama.cpp` 源码经 CMake 编译；`-PqibianciPrebuiltNative` 只有在放入
> 由 R11 源码编译的新 `.so` 后才可用，否则 Gradle 会直接报错，避免生成运行时崩溃的 APK。

### Vulkan 实验构建（默认关闭）

```bash
cd android
./gradlew assembleDebug -PqibianciVulkan
```

- 必须显式加参数；默认包永远 CPU。
- 需要可用的 Vulkan SDK / glslc 与 Adreno 驱动支持。
- **编译成功不等于 GPU 加速成功**。必须在真机上确认 GPU 实际参与推理，并对比 CPU/Vulkan 的首 token、tok/s、内存、温度、稳定性，才能标记有效。
- 详见 `R11性能测试报告.md`。

---

## 4. 目录结构（关键部分）

```text
src/
├── core/
│   ├── aiPrompt.js            # 提示词、模式、上下文裁剪（纯函数）
│   ├── modelCatalog.js        # 统一模型清单读取与展示
│   └── ...
├── data/
│   ├── modelSettings.js       # 每个模型独立运行参数
│   ├── modelAliases.js        # 模型显示名称
│   ├── aiPerf.js              # 本机性能记录
│   └── ...
├── platform/
│   ├── aiHistory.js           # 多会话聊天历史（localStorage）
│   └── llm/
│       ├── localLlm.js        # 加载/流式生成/取消/超时
│       └── modelManager.js    # 多模型下载/导入/删除/校验
├── ui/
│   ├── aiAssistant.js         # AI 面板
│   ├── aiFab.js               # 悬浮球拖动/吸附/记忆
│   ├── fabGeometry.js         # 悬浮球纯几何逻辑
│   ├── modelCenter.js         # 模型中心/下载管理/参数
│   ├── aiHistoryPage.js       # 聊天历史
│   ├── aiPerfPage.js          # 性能统计
│   └── settings.js
android/app/src/main/java/com/qibianci/app/
├── LocalLlmPlugin.java
├── ModelManagerPlugin.java
├── ModelVerifier.java
├── ModelRegistry.java
├── ModelStateReader.java
├── ModelOperationCoordinator.java
├── ModelOperationState.java
├── ModelErrorCodes.java
├── ModelDownloadManager.java
├── ModelTaskExecutors.java
└── SystemTtsPlugin.java
android/app/src/main/cpp/qibianci_llm.cpp
android/app/src/main/assets/model-catalog.json
```

---

## 5. 数据、备份与升级

- 数据库仍为 `qibianci` v3，R11-0 没有升级 schema。
- R11 的 `versionCode 18`，可覆盖安装 R10（同签名），IndexedDB 与 localStorage 保留。
- **不能直接覆盖安装 R9**（versionCode 16 更低，Android 拒绝降级）；正确回退流程见 `R10数据兼容说明.md` 第 7 节与 `R11升级与数据兼容说明.md`。
- 备份包含：词库、句库、学习/复习进度、打卡、设置、词典以外的学习数据，可选发音缓存。
- 备份不包含：AI 聊天记录、词典库、模型文件、模型校验记录；语音密钥默认不包含。
- 模型文件位于应用私有目录 `files/models/`，卸载 APP 会删除，需要重新下载。

---

## 6. 测试与验证状态

已在本机执行：

- `npm ci` 成功。
- `npm test`：**28 个测试文件 / 241 个用例全部通过**（含 R11 模型清单、提示词/上下文、悬浮球几何）。
- `npm run build` 成功。
- `npx cap sync android` 成功；Gradle `assembleDebug` **BUILD SUCCESSFUL**，产出 arm64-v8a APK。
- APK 已用 `aapt2` / `apksigner` 校验：`com.qibianci.app`、`18` / `0.18.0`、minSdk 24、targetSdk 36、
  签名证书与工程 keystore 一致；SHA-256 见外部 `SHA256SUMS-R11.txt`。
- 模型清单的 SHA-256/大小来自仓库 LFS 元数据实测查询，未下载大文件独立复核。

未在本机执行（缺少真机）：

- 真机安装、覆盖升级、TTS、模型下载/导入、7B 加载与生成、内存/温度/长时间稳定性。
- Vulkan 构建与 GPU 实际推理对比。

所有未执行项在 `R11测试报告.md`、`R11已知问题与未验证清单.md` 中标注“未验证”，不写成通过。

---

## 7. 文档索引

- `R11功能说明.md`
- `R11模型清单与下载说明.md`
- `R11升级与数据兼容说明.md`
- `R11测试报告.md`
- `R11性能测试报告.md`
- `R11已知问题与未验证清单.md`
- `R11交付说明.md`
- `R11-0实施计划.md`、`R11-0技术风险补充.md`
- `七遍词项目接手审计报告.md`

R5–R9 的文档属于历史归档，仅用于追溯，不代表 R11 现状。

---

## 8. 已知限制（诚实声明）

1. APK 已构建（arm64-v8a，debug 签名，与 R10 同一 keystore），但**没有真机安装验证**；覆盖升级、模型下载/生成、TTS、悬浮球等运行时行为尚未验证。
2. Vulkan 仅提供可选构建入口；本轮未构建 Vulkan 包，也未在真机确认 GPU 参与推理，因此不声称 GPU 加速有效。
3. 7B 官方仓库是两段 split GGUF：下载器支持多文件顺序下载与逐文件校验；文件导入只支持单文件模型。
4. 下载没有前台服务，APP 进程被系统杀死后会停止；`.part` 与 `download.json` 保留，下次进入模型中心可继续。
5. 下载完成提示目前是应用内提示与页面状态，不含系统通知栏通知。
6. Flash Attention 未在真机验证，默认不启用。
7. R10 源码包缺少 `third_party/llama.cpp/src/models/`，R11 已按上游匹配版本补回；没有它原生编译必失败。
