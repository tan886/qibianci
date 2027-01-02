# 七遍词版本历史与历史成果档案

> 本文档汇总自 `docs/history/**` 历史快照、Git `main` 提交记录（`ca9d967` → `0.19.23`）及 28 个本机留存 APK 的实测元信息。
> **事实原则**：Git 初始化前（R5 → R11.2.2）以归档文档与实际源码/APK 校验为依据；Git 初始化后（R11.2.2 → R11.2.23）逐 Commit 精确映射；无法证实代码细节的增量构建明确标为「历史版本待确认」。

---

## 一、迭代版本演进总表（R5 → R11.2.23）

> 早期重构阶段记录见 `docs/history/00-项目总览/进度日志.md`（包含阶段 2 `versionCode 1`、阶段 3 `0.3.0 / versionCode 3` 等）。以下为 R5 起完整可核实序列：

| 迭代代号 | `versionName` | `versionCode` | DB 版本 | 前端单测（文件 / 用例） | Java JUnit | Git Commit / 来源 | 核心变更与已修复问题 |
|---|---|---:|---|---:|---:|---|---|
| **R5** | `0.12.0` | `12` | v3 | 19 / 167（+ Playwright 34 步） | — | Git 前归档 | 单词/句子双轨基线、七遍排期与复习、百度 TTS 与语音缓存（v2）、离线词典（v3）、ZIP/JSON 备份 |
| **R6** | `0.13.0` | `13` | v3 | 21 / 185（+ Playwright 75 步） | — | Git 前归档 | 新增腾讯云 TTS（TC3 签名）与 Android 系统 TTS 三端引擎、多服务商 `tts2_` 缓存键、评价触感反馈（90ms 去重） |
| **R7** | `0.14.0` | `14` | v3 | 21 / 186（+ Playwright 85 步） | — | Git 前归档 | 单词自动发音默认开启、趋势统计兼容正序/乱序合并与历史未知键保留 |
| **R8** | `0.15.0` | `15` | v3 | 22 / 198（+ Playwright 97 步） | — | Git 前归档 | 句子分析、词形还原与语境解析规则增强 |
| **R9** | `0.16.0` | `16` | v3 | 24 / 218 | — | Git 前归档 | 引入 `wink-nlp@2.4.0` + `wink-eng-lite-web-model@1.8.1` 本地离线分词/词性/句法、词条释义在线编辑 |
| **R10** | `0.17.0` | `17` | v3 | 25 / 221 | — | Git 前归档 | 引入本地 `llama.cpp` + Qwen2.5-7B-Instruct 单文件模型、AI 英语助手悬浮球与对话面板、模型下载/导入/SHA-256 校验 |
| **R11 (R11-0)** | `0.18.0` | `18` | v3 | 28→29 / 241+ | — | Git 前归档 | 5 款 Qwen2.5 模型目录（0.5B–7B）、队列断点下载、实验性 Vulkan 入口、新 JNI 签名、`ModelOperationCoordinator`、`aiPrompt` 上下文预算、悬浮球几何记忆 |
| **R11.1** | `0.18.1` | `19` | v3 | 29 / — | — | Git 前归档 | 增量修订构建（源码 ZIP 中 `build.gradle` 为 `0.18.1 / vc19`，`package.json` 仍写 `0.18.0`；具体代码级增量 **历史版本待确认**） |
| **R11.2** | `0.19.0` | `20` | v3 | 30 / 260 | 10 | Git 前归档 | 默认启用 Vulkan 后端（`third_party/vulkan-headers` + Zig 交叉工具链）、`nativeBackendInfo()` 真探测、四模式策略 `backendPolicy.js`、性能页 `aiPerfPage` |
| **R11.2.1** | `0.19.1` | `21` | v3 | 31 / 268 | 10 | Git 前归档 | 修复 `getModelRuntimeSettings` 导入缺失、混合层数上限 `1..nLayers-1`、GPU 显存预检与 `ubatch<=128`、JNI `try/catch`、`backendInfo` 线程隔离 |
| **R11.2.2** | `0.19.2` | `22` | v3 | 32 / 277 | 13 | `65a72db` | 修复 CPU 模式连带初始化 Vulkan 设备隐患（显式 `{CPU, NULL}`）、按 `n_batch` 分块 prefill、19 细分错误码、三端诊断日志系统与导出 |
| **R11.2.3** | `0.19.3` | `23` | v3 | 32 / 278 | 17 | `1416d0e` | P1 修复：C++ 动态拼接 JSON 防截断、Native 日志改用 `system_clock`、ChatML 诊断模板、`READY` 时允许管理未加载模型（已获手机真机确认） |
| **R11.2.4** | `0.19.4` | `24` | v3 | 33 / 288 | 17 | `562e489` / `da99303` | 新增「记忆强度检测模式」（多单元勾选、看英想中/看中想英/双向混合/听音辨词、1–30 秒自定义限时、跨单元统一难词本） |
| **R11.2.5** | `0.19.5` | `25` | v3 | 34 / 294 | 17 | `48e352e` | 难词本连对 2 次剔除与防误删放回、全背词场景「↩ 上一个」撤回、统一 Capacitor Haptics、单词/句子自动发音、双方向速刷、多词表合并、8 主题 + 10 项微交互 |
| **R11.2.6** | `0.19.6` | `26` | v3 | 35 / 298 | 17 | `68464ec` | 修复词库弹窗/0% 进度/玻璃底栏错位/18 处紫色泄漏；重构 2×2 下半屏大方块自测+烟花、大牌面 3D 掀牌、Apple Liquid Glass 与透明滑动胶囊底栏 |
| **R11.2.7** | `0.19.7` | `27` | v3 | 36 / 302 | 17 | `deefd04` | 复刻酷安满帧 GPU 透视放大玻璃底栏（常驻不重建）、学习/复习/速刷/记忆检测完整大小卡片堆叠+翻牌后左右滑卡（未翻牌防误划）+按钮划走、1:1 复刻视频自测对勾微光爆闪与错项继续排查、4 套离线可试听答对/答错音效 |
| **R11.2.8** | `0.19.8` | `28` | v3 | 37 / 306 | 17 | `4743f5f` | 修复未学习/无计划词库无法直接删除的问题、修复清空词条后的空词库缺少加词与删除入口问题、`openBankSwitcher` 切换列表支持直删词库、导入文件默认自动读取文件名（去除扩展名）并保留实时改名 |
| **R11.2.9** | `0.19.9` | `29` | v3 | 38 / 315 | 17 | `0a81e1d` | 新增坚果云 / 通用 WebDAV 每日自动全盘云备份（含发音、排除全部语音/网盘密钥、默认流量可传、默认保留最近 30 次并支持 7/30/90/一年/永久/自定义、固定快照永不清理与一键回滚）；修复主页切词库后底栏「句子」失灵、「今天」趋势气泡与进度条底槽不随主题变色、7 天趋势 0 值显示（已实机 Via 下载覆盖安装并配好坚果云） |
| **R11.2.10** | `0.19.10` | `30` | v3 | 39 / 319 | 17 | `f4f8432` | 取消自测 30 秒倒计时强制交卷（改为真实答题进度条 + `5/10/20` 题量切换）；新增离线词典单独上传坚果云与换机一键恢复（`qibianci-dict.zip`，不随每日自动备份重复传）；显式开启 `v1/v2/v3` 签名配置（`apksigner` 验过 `v2+v3`） |
| **R11.2.11** | `0.19.11` | `31` | v3 | 40 / 326 | 17 | `83e8862` | 难词本单单元 ↔ 总难词本双向精准同步（绝不串库，含历史补齐）；主页分开记住单词/句子上次所选词库；速刷与记忆检测切卡瞬时复位去倒翻；高优通知渠道+自定义时间+5秒测试通知+精确闹钟引导；6 套预设主桌面图标切换+上传相册任意图片生成桌面快捷图标；单库设置页支持清空学习记录 |
| **R11.2.12** | `0.19.12` | `32` | v3 | 41 / 331 | 17 | `79f3ce0` | 新增原生 Android `AlarmManager.setAlarmClock` 每日提醒引擎（`ReminderScheduler` / `ReminderAlarmReceiver` / `ReminderBootReceiver` / `ReminderPlugin` / `ic_stat_reminder.xml`），修复 Android 12–16 / ColorOS 定时提醒不弹与 `DateMatch` 秒数未清零问题；新增提醒状态横幅、1 分钟锁屏测试与通知渠道设置直达；修复备份恢复漏传 `reminderTime` 与回前台自动重排；设置页 9 大区块重构为默认收起的单开手风琴抽屉 |
| **R11.2.13** | `0.19.13` | `33` | v3 | 42 / 336 | 17 | `7d2ef8e` | 新增全局 LIFO 返回栈 `backStack.js` 与系统侧边返回手势统一拦截（`App.addListener('backButton')`），全量接入 `openSheet` / `confirmDialog` / `aiAssistant`；路由切换自动清空孤立浮层并按父级精确返回，`memoryCheck` 检测中安全退出，`settings` 侧滑退出同步收起抽屉，首页双击返回桌面，Web 端支持 `Escape` 关闭浮层 |
| **R11.2.14** | `0.19.14` | `34` | v3 | 43 / 345 | 17 | `2f08ee1` | 修复未分份/未开始学习单元难词本直达与免计划复习（自动展开面板、`wordlist?tab=marked`、`markedMode`）；记忆检测默认仅勾当前词库并提供顶/底双「开始检测」按钮；新学第 2 遍记忆科学化升级（错词/模糊优先 + 组内乱序打破首尾回声 + 最小组大小防切碎 + `smartRepeat` 组内近距插入与去重 + 内存 `track.progress` 同步） |
| **R11.2.15** | `0.19.15` | `35` | v3 | 44 / 350 | 17 | `ff89551` | 方案 A 改造分份弹窗：新增清晰「打乱词顺序」开关，开启后 `shuffleParts` 执行真正 Fisher-Yates 洗牌并重排 `track.words`（哪怕 1 份也会打乱），关闭严格按原顺序切块分份 |
| **R11.2.16** | `0.19.16` | `36` | v3 | 45 / 360 | 17 | `23faaea` | 修复清空学习记录/续学/撤回后不自动发音（移除模块级 `autoSpoken*` 全局集合）、`selfTest`「中→英」选对后定时器互杀不读且「上一题」重新自动读、切卡统一 `stopPlaying()`、速刷难词包含未学标记词、`resetBankProgress` 归零计划完成时间戳；设置页首帧秒开骨架渲染+异步并行补齐、`ttsCache` 轻量统计缓存、去除重复 `getSystemTtsVoices` 并按需加载；优化 `syncUnitHardMarksToUnifiedBank` 与 `enrichWords`、词表 150ms 防抖与 120 条分批渲染、首页并行加载与趋势局部刷新；词库切换列表新增同类型「↑/↓」排序 |
| **R11.2.17** | `0.19.17` | `37` | v3 | 46 / 366 | 17 | `695558d` | 底部「单词/句子」切换栏按新拟态 Vol.2（05 分段栏）重构（单层文字彻底根治重影飘字，凹槽+凸滑块双光影、弹簧滑行与 8 套主题适配）；选词库列表移除 `↑/↓` 箭头，新增 `src/ui/dragReorder.js` 完整实现 01 抬起让位 + 03 等高虚线占位 + 05 边缘自动滚动 + 06 无效区回弹归位（手柄 0 延迟拖 + 长按 220ms 拖，单事务 `reorderBanks`）；主页待复习红标升级为全同类汇总可点击按钮，弹出「待复习词库」列表支持一键切换与直达「去复习 →」 |
| **R11.2.18** | `0.19.18` | `38` | v3 | 47 / 371 | 17 | `a0d7e1f` | 彻底修复词库拖拽下偏/滚到 Lesson 20+ 消失/边缘不自动滚（`.sheet` 固定头尾 + `.sheet-content` 独立滚动视口、浮层 Portal 挂载至 `document.body` + 纯 GPU `translate3d` 去除常驻 `rotate(1.2deg)`、安卓 `touchmove` 非 passive 锁定防断触、独立 `WeakMap` Token 防打断 FLIP 与帧率无关非线性边缘自动滚动 $v = 90 + 960 \cdot t^{2.4}$ px/s + 顶/底滚动提示光晕）；1:1 复刻酷安 WebGL 液态玻璃底栏（移植 `dock-gl.js` 片元着色器放大 `1.28×` / SDF 折射 `9px` / RGB 彩边 `1.6px` + 2 栏 `CoolApkDockSim` 弹簧凸出大透镜与果冻拉长过冲吸附、左右留 `16px` 几乎通宽悬浮胶囊、真实毛玻璃透出与双态矢量图标零飘字、`MutationObserver` 联动 8 主题、静止自动休眠 rAF 与无 WebGL CSS 降级） |
| **R11.2.19** | `0.19.19` | `39` | v3 | 48 / 375 | 17 | `f30fdf8` | 修复底栏点另一侧标签时玻璃瞬移（改为原地弹出透镜并带果冻拉长与微过冲从当前标签滑向目标标签，按住当前栏拖动仍 1:1 跟手）；首页「单词/句子」升级原生 ViewPager 式双页常驻横向滑轨（并行预加载、零等待零重载、独立趋势图作用域），通过 `onProgress` 与底栏酷安 WebGL 液态玻璃共用同一根弹簧进度 `progress ∈ [0, 1]` 1:1 同帧滑动；支持直接在主页内容区左右横滑切页（`touch-action: pan-y` 保留顺畅竖滑，屏幕左右边缘 `24px` 留给安卓系统侧滑返回手势，横滑同步弹出并拖动底栏液态玻璃透镜） |
| **R11.2.20** | `0.19.20` | `40` | v3 | 49 / 380 | 17 | `20c2c9f` | 难词本三阶过渡体系（`难词` → `观察中` 隔天 12h / 第 3 天 72h / 第 7 天 168h → `已毕业`，不改 DB v3，支持「拉回难词」）；难词/观察复测独立默认 **5s**（1–30s 可调）及超时 **>70%** 判定；跨词库易混词防串系统与队列自动穿插；分份弹窗新增专升本+四级+扩展离线考频与三种分份模式 |
| **R11.2.21** | `0.19.21` | `41` | v3 | 50 / 385 | 17 | `2334a63` | 根据 `evade` 实机截图精修：收紧 `findAutoConfusables` 精确度门槛（剔除 `ease/trade/evoke` 误报，默认上限改为 `2`）；修复 `.mc-diff-hl` 劈碎单词（去左右 `padding` 改为下划线高亮）；简化易混词卡片UI；删除「有点犹豫」手动按钮恢复清爽 3 按钮栏（保留 >70% 耗时自动判定犹豫）；修复超时态底注矛盾并去掉顶部栏重复标签保证 `lessonX` 完整显示 |
| **R11.2.22** | `0.19.22` | `42` | v3 | 51 / 390 | 17 | `444fa15` | 修复首页学习/复习页翻牌后易混词与固定搭配点不动、不发音（`BYPASS_SELECTOR` 放行 + 背面 `z-index: 3`）；新增方案 A 固定搭配系统（内置专升本+四级高频搭配库 + 有道轻量联网缓存于 `kv` `wordCollocations`；支持整库/难词本一键批量导入、CSV/JSON `搭配` 列导入、背词页与词表页单条点读及编辑/联网获取推荐） |
| **R11.2.23**（当前） | **`0.19.23`** | **`43`** | **v3** | **52 / 395** | **17** | 本次提交 | 词表页重构为上下双层全宽布局（彻底解决竖排挤面条问题、新增 `原序 / A–Z` 排序、隐藏重复标签、难词本改为 `×` 移出、删除移至编辑弹窗）并加固 `.mc-hard-row`/`.prow`；全链路支持带重音拉丁字母（`résumé`/`café`/`naïve`）与启动无损自愈 `repairBrokenAccentedWords`；固定搭配升级为有道 `individual`+`expand_ec.usages` 考试用法优先（降权工业术语、自然 TTS 清洗、刷新旧 v1 缓存），卡片改图 2 极简样式并全场景预取后 3 词（已完成单元测试与构建签名校验，待真机实测） |

---

## 二、0.18.0 → 0.19.23 历史版本逐版变更详录

> 以下系统整理自 `0.18.0` 之后所有可由 Git 提交、源码、测试文件与归档报告核实的变更，涵盖功能、UI、数据、AI/TTS、原生 JNI、构建与测试。

### 2.1 `0.18.0`（R11-0 / `vc18`，Git 初始化前，依据 `R11交付说明.md` 等归档核实）
- **AI 模型管理与校验**：统一 `model-catalog.json`（5 款 Qwen2.5：`0.5B`、`1.5B` 默认、`3B`、`7B split`、`7B R10 兼容`），固定 `hf-mirror.com` revision；`ModelDownloadManager` 支持 `.part` 断点续传、磁盘空间预检、多文件原子提交；`ModelVerifier` 在每次加载前强制全量计算 SHA-256，严格区分官方下载与用户导入。
- **推理生命周期与原生 JNI**：引入 `ModelOperationCoordinator`、`ModelOperationState` 与 `operationId` 防过期覆盖；采样器每次生成重建，支持逐 token 流式输出、`GEN_TIMEOUT` 超时中断、上下文裁剪（`aiPrompt.js`）与性能统计；修改 JNI 签名移除不兼容的 R10 预编译 `.so`；`CMakeLists.txt` 对 Debug 强制 `-O3` 防止首 token 极慢，并提供 `-PqibianciVulkan` 实验构建开关。
- **UI 与设置**：AI 悬浮球支持拖动吸附边缘与位置/大小/透明度持久化（`fabGeometry.js`），新增模型中心、对话历史、性能统计页面，并在文档纠正“R9 不能直接降级覆盖 R10”的错误说明。
- **测试**：前端 `28 → 29` 文件 / `241+` 用例。

### 2.2 `0.18.1`（R11.1 / `vc19`，Git 初始化前）
- **状态标注**：**历史版本待确认**。归档源码 ZIP `qibianci-r11-source.zip` 与 APK `qibianci-r11.apk` 证实存在 `versionName = 0.18.1` / `versionCode = 19` 的构建（其中 `package.json` 仍写 `0.18.0`），测试目录下共 29 个 `.test.js` 文件；但仓库内无独立 R11.1 变更说明文件且无 Git 提交记录，无法确认相对 `0.18.0` 的具体代码级修改内容，故不编造。

### 2.3 `0.19.0`（R11.2 / `vc20`，Git 初始化前，依据 `R11.2交付说明.md` 等核实）
- **默认 Vulkan 与硬件真探测**：默认构建开启 `GGML_VULKAN=ON`，随源码内置 `third_party/vulkan-headers` 及 NDK 29 `glslc` + Windows Zig 交叉工具链配置（提供 `-PqibianciCpuOnly` 开关）。新增 `nativeBackendInfo()` 通过 `ggml_backend_dev_count()` 与 `dlopen("libvulkan.so")` 真实探测后端设备与 Vulkan API 版本。
- **四模式与性能页**：新增 `src/platform/llm/backendPolicy.js`（CPU / GPU / 自动 / CPU+GPU 混合决策）与按模型独立参数持久化；在 `aiPerfPage.js` 提供真机性能压测记录并作为自动模式选型依据；补充 `ModelOperationCoordinatorTest.java`（10 个 JVM JUnit 用例），前端单测升至 `30 / 260`。

### 2.4 `0.19.1`（R11.2.1 / `vc21`，Git 初始化前，依据 `R11.2.1修复报告.md` 核实）
- **紧急稳定性修复**：补齐 `src/ui/aiAssistant.js` 缺失的 `getModelRuntimeSettings` 导入（消除全模式发送 `ReferenceError`）；`backendPolicy.js` 混合模式强制 `gpuLayers <= nLayers - 1`；`modelCenter.js` 增加忙标记与防重复加载；`qibianci_llm.cpp` 全量 JNI 入口包裹 `try/catch`（捕获 `vk::SystemError`）、加载前显存预检与 GPU `ubatch <= 128` 限制；`LocalLlmPlugin.java` 将 `backendInfo` 隔离至 native 单线程缓存读取。前端新增 `r11-2-1-chat.test.js`（`31 / 268`）。

### 2.5 `0.19.2`（R11.2.2 / `vc22`，Git Commit `65a72db` · `2026-12-10`）
- **CPU 隔离与分块 prefill**：`qibianci_llm.cpp` 修复 `devices == nullptr` 导致的 CPU 模式连带初始化 Vulkan 崩溃问题（显式传 `{g_cpu_device, nullptr}`）；prefill 改为按真实 `g_n_batch` 分块执行。
- **三端诊断日志与错误码**：`ModelErrorCodes.java` 扩展 19 项细分原生错误码与失败阶段；新增 `src/data/diagnosticLog.js`（JS 1500 条 / 1.5MB）+ Java 300 条 + C++ 500 条环形日志；新增 `src/ui/diagnosticsPage.js`（设置与模型中心直达，支持复制/导出分享/清除/快速测试）。前端新增 `r11-2-2-diagnostics.test.js`（`32 / 277`），Java 新增 `ModelErrorCodesTest.java`（合计 `13` 用例）。
- **版本库接管审计（Commit `f972d22`）**：完成 Git 初始化并安全合入远程历史，仓库安全净化并输出 9 份接管审计文档；随后于 `1416d0e` 前后由用户将 GitHub 仓库设为 **Private**。

### 2.6 `0.19.3`（R11.2.3 / `vc23`，Git Commit `1416d0e` · `2026-12-10`）
- **P1 缺陷修复**：
  - `qibianci_llm.cpp`：`backend_info_json()` 与 `nativeLastErrorDetail` 改用 `std::string` 动态拼接修复缓冲区截断，Native 日志时间戳改用 `system_clock::now()`。
  - `diagnosticsPage.js`：修复诊断测试未套用 ChatML 模板问题（`buildDiagnosticTestPrompt()`），导出分享改用 `Share.share({ files })` 并在 `finally` 清理临时缓存。
  - `ModelOperationCoordinator.java` / `ModelOperationState.java` / `ModelStateReader.java` / `LocalLlmPlugin.java`：`READY` 状态下允许管理（下载/导入/校验/删除）非当前已加载模型并在结束后恢复 `READY`。
- **测试与真机反馈**：前端 `32 / 278`，JUnit 扩至 `17 / 17`；用户于 OnePlus Ace 5 实测常规功能与 CPU/GPU/自动 AI 正常，混合推理模式因设备兼容性报错暂搁置，后续开发重心回归背单词核心体验。

### 2.7 `0.19.4`（R11.2.4 / `vc24`，Git Commits `562e489` & `da99303` · `2026-12-11`）
- **记忆强度检测模式（`src/core/memoryCheck.js`、`src/ui/memoryCheck.js`、`src/data/db.js`、`src/data/settings.js`、`src/main.js`）**：
  - 首页新增 `#/memory-check` 入口；支持多单元词库勾选合并并按词形去重，保留每词来源单元标签（`sourceBanks`）。
  - 支持 **看英想中（`en-cn`）/ 看中想英（`cn-en`）/ 双向混合（`mixed`）/ 听音辨词（`audio`）** 四模式，以及 **1–30 秒（步进 0.5s，默认 3s）** 限时设置与顺序/乱序选择。
  - 新增跨单元**统一「难词本」**（`banks.isUnifiedHardBank = true`、`kv` `unifiedHardBankId`）：限时超时或手动「不熟」自动汇入统一难词本并自动跳过句库与难词本自身，不污染 IndexedDB `qibianci` v3 结构，也不影响原单元进度。
  - **测试**：新增 `tests/memory-check.test.js`（前端升至 `33 / 288`）。

### 2.8 `0.19.5`（R11.2.5 / `vc25`，Git Commit `48e352e` · `2026-12-17`）
- **难词本连对 2 次检测剔除与防误删**：`nextHardEliminationState` / `summarizeHardElimination` 支持在难词本发起专项检测，第 1 次「熟悉」排到队尾，**连续第 2 次「熟悉」才正式从难词本移除**（不熟/超时清零连对但不删原单元词表）；结束汇总页支持一键「防误删放回难词本」。
- **全学习场景「↩ 上一个」撤回**：学习（`study.js`）、复习（`reviewPage.js`）、速刷（`quickbrush.js`）、自测（`selfTest.js`）、记忆检测（`memoryCheck.js`）统一提供撤回栈与 `restoreProgressEntry()` 单条进度快照精确回滚。
- **统一触觉反馈（`src/platform/haptics.js`）**：将 `triggerRatingHaptic` 全面接入上述全部 5 个学习/检测场景与交互反馈（90ms 去重，Web `navigator.vibrate` 降级）。
- **单词/句子独立自动发音与双方向速刷**：`settings.js` 新增 `autoSpeakSentence`、`quickBrushDir`、`animationsEnabled`；词/句学习、复习与速刷统一遵循「英→中出词即读，中→英点开答案后读，点击英文再读一遍」。
- **多词表/多句表合并（`mergeBanksToNewBank`）**：首页支持勾选多个词表或句表合并去重生成新表（自动补齐缺失音标/释义/例句），原词表保持不变（`已提交，待真机验证`）。
- **8 套主题与 10 项微交互动效（`src/ui/themes.js`、`src/ui/motion.js`、`src/styles.css`）**：在 `dark` / `light` 基础上新增 `claude-dark`、`claude-light`、`forest`、`paper`、`glass-dark`、`glass-light` 共 8 套主题；新增全局按压回弹、涟漪、粒子烟花、SVG 对勾、液态滑块气泡、数字滚动、3D 翻卡与卡片堆叠（可在设置关闭）。
- **测试**：新增 `tests/upgrade-0195.test.js`（前端升至 `34 / 294`）。

### 2.9 `0.19.6`（R11.2.6 / `vc26`，Git Commit `68464ec` · `2026-12-17`）
- **4 项 `0.19.5` 实机 Bug 修复（`src/ui/home.js`、`src/styles.css`）**：
  - 补全 `openBankSwitcher()` 中缺失的 `bankWord` 变量，修复首页点击切换词库弹窗无反应问题；
  - `renderHome()` 进度百分比改读 `data.stats.totalPercent`，修复首页总进度长期显示 `0%`；
  - 修复液态玻璃主题下 `.home-tabs` 同时继承居中偏移导致底部切换栏错位问题；
  - 审计并清理 `src/styles.css` 中 18 处写死默认紫色，全站按钮/进度条/趋势柱/激活卡片全部跟随 8 套主题配色变量。
- **自测、速刷、记忆检测视觉与动效升级**：
  - `src/ui/selfTest.js` / `src/core/selftest.js`：重构为贴合单手大拇指的下半屏 **2×2 方块选项布局**，答对时未选选项淡出、命中项显示绿色对勾并触发双环烟花（`burstFireworks`），答错展示选项对应英文/中文配对反馈；
  - `src/ui/quickbrush.js` & `src/ui/memoryCheck.js`：升级大牌面 **3D 掀牌翻转 + 透视扫光 + 底部双层卡组堆叠**；
  - `src/ui/motion.js` / `study.js` / `reviewPage.js`：整体放慢微交互节拍，观感更舒缓。
- **Apple Liquid Glass 光学质感与透明滑动胶囊底栏**：新增 `src/ui/liquidGlass.js`（Canvas 生成 `128×48` SDF 置换贴图 + SVG `feDisplacementMap` 折射滤镜 + `mountLiquidTabBar`），支持点击平滑滑动与手指拖曳形变切换「单词 ↔ 句子」；同步重做双液态玻璃背景极光与多层边框高光。
- **测试**：新增 `tests/upgrade-0196.test.js`（前端升至 `35 / 298`），全量项标注为**已提交，待真机实测**。

### 2.10 `0.19.7`（R11.2.7 / `vc27`，Git Commit `deefd04` · `2026-12-19`）
- **酷安同款满帧 GPU 透视放大玻璃底栏（`src/ui/liquidGlass.js`、`src/ui/home.js`、`src/styles.css`）**：
  - 将首页拆分为 `[data-home-shell]` 常驻壳层与 `[data-home-body]` 内容区，切换「单词 ↔ 句子」时只局部刷新内容区，底栏全程常驻不销毁重建；
  - 移除拖动时掉帧的实时 SVG `backdrop-filter: url(#qibianci-lg-lens)`，改用 `stepSpring()` 弹簧阻尼驱动纯 GPU `translate3d + scale` 膨胀水滴与内部凸透镜放大镜像层。
- **全学习场景完整大小卡片堆叠 + 划走补位 + 翻牌后左右滑卡（新增 `src/ui/deckCard.js`，改造 `card.js`、`study.js`、`reviewPage.js`、`quickbrush.js`、`memoryCheck.js`）**：
  - `.mc-deck-peek` 由 26px 细条升级为与顶卡 100% 同宽同高的完整尺寸卡片背板（文字隐藏防剧透），顶卡 3D 翻牌时背后完整可见；
  - **首页继续学习（`study.js`）与复习（`reviewPage.js`）** 全面升级大牌面原地 3D 掀牌翻转（不破坏句子查词 token 与例句折叠）+ 堆叠划走与撤回反向飞入；
  - **学习、复习与记忆检测**：未翻牌时锁死防误划走（阻尼回弹 + 轻提示先翻牌），翻牌后支持左滑/右滑与底部全部原有按钮双轨操作；速刷随时可左右滑与点按钮。
- **1:1 复刻参考视频自测微光对勾爆闪与答错继续辨析（`src/ui/motion.js`、`src/ui/selfTest.js`）**：
  - 新增 `burstCheckSparkle()`：答对时未选方块淡出、正确块变薄荷绿，紧贴右上角圆形对勾绽放 8 射线细微光（取代满屏大彩球）；答错项变柔粉红并亮出干扰词，支持继续点击排查直到选对（保持首次错题统计准确）。
- **离线多套反馈音效（新增 `src/platform/soundEffects.js`，接入 `settings.js` & 4 大学习模块）**：
  - Web Audio API 离线合成 4 套音效（`vocab-classic` 视频同款 / `crystal` 水晶清铃 / `marimba` 温润木琴 / `arcade-soft` 轻快气泡），设置页支持开关、切换与试听。
- **测试与验证**：新增 `tests/upgrade-0197.test.js`，Vitest **36 文件 / 302 用例全过**；Vite 206 模块构建与 `gradlew.bat assembleDebug` 通过（已发布 `v0.19.7` Release，待真机实测）。

### 2.11 `0.19.8`（R11.2.8 / `vc28`，Git Commit `4743f5f` · `2026-12-19`）
- **修复未学习（无计划）词库无法删除的 Bug（`src/ui/home.js`、`src/styles.css`）**：
  - 解除 `openPlanSheet()` 中 `if (!data.plan) { await handleMain(data); return; }` 的强制拦截：即使新导入词库尚未创建分份学习计划或已有 0 个词，点击首页右上角词库设置按钮（⚙）始终弹出管理面板，提供「创建学习计划（选择份数）」「管理词表/添加单词」「删除词库」等完整操作；
  - 重构 `openBankSwitcher()` 词库切换列表为 `.bank-item-row` 行布局，副标题明确展示词数（如 `空词库（0 词）`、`120 词 · 暂无待复习`），并在每条词库右侧直接提供独立的「删除」按钮（`.bank-del-btn`），任意已学、未学或空词库均可在列表内直接删除。
- **修复清空词条后的空词库无法加词也无法删除的 Bug（`src/ui/wordlist.js`、`src/ui/home.js`、`src/data/db.js`）**：
  - 替换 `wordlist.js` 中原先的死胡同 `simplePage()` 空提示页：当词库/句库词数为 0（含新建空清单及删光所有词条后），渲染保留顶栏与 `+ 加词/+ 加句` 按钮的完整空状态页，并在页内同步提供 **`+ 添加单词/句子`**、**`去导入文件`** 与 **`删除该词库/句库`** 三个直接入口；
  - `handleMain()` 在词数为 0 时自动导航至 `wordlist` 方便直接补词或删除；`addWordToBank()` 在已分份但曾被清空的词库重新加词时同步刷新 `seq.plan.totalWords` / `rnd.plan.totalWords`；删除当前正在浏览的词库时清理 `currentBankId` 并自动切回可用词库。
- **导入文件自动使用文件名作为默认词库名（`src/ui/importPage.js`）**：
  - 新增纯函数 `deriveBankNameFromFile(fileName)`（剥离目录前缀与末尾扩展名，如 `lesson1.txt` → `lesson1`、`CET-4.Unit1.CSV` → `CET-4.Unit1`）；
  - 选择文件导入时，若输入框仍为默认值（`我的词库`/`我的句库`）或上一次自动填充的文件名，自动填入推导出的文件名，不再死板默认叫「我的词库」；同时全程保留 `#bank-name` 输入框现场自由修改（手动改名或切换单词/句子 Tab 均不会覆盖用户自定义名称）。
- **测试与验证**：新增 `tests/upgrade-0198.test.js`（4 项回归用例），Vitest **37 文件 / 306 用例全过**；Vite 206 模块构建与 `gradlew.bat assembleDebug` 通过（已发布 `v0.19.8` Release，待真机实测）。

### 2.12 `0.19.9`（R11.2.9 / `vc29`，Git Commit `0a81e1d` · `2026-12-19`）
- **修复 3 项首页与主题 Bug（`src/ui/home.js`、`src/styles.css`）**：
  - **修复切词库/刷新首页后底栏「句子」点击与拖动失效**：拆分 `renderHome()` 中的壳层创建与 `tabController` 挂载逻辑，当 `app.refresh()` 触发 `cleanup()` 销毁旧监听器后，只要 `!tabController` 就自动重新挂载 `mountLiquidTabBar()`，彻底解决切换词库后底栏失灵；
  - **修复「今天」趋势数据与进度条底槽不随主题变色**：`.trend-bubble`（背景/边框/阴影/文字）、`.trend-xlabel.today`、`.trend-caret`、`.progress-track` 与 `.progress-text` 全部改为主题 CSS 变量，8 套深浅主题实时联动并叠加半透明毛玻璃质感；
  - **修复 7 天周进度无学习日期显示 `0`**：`total === 0` 时不再渲染数字 `0` 与零高度柱子，未学习日期保持干净留白。
- **新增坚果云 / 通用 WebDAV 每日自动全盘云备份与固定回滚**：
  - **原生层（`android/app/src/main/java/com/qibianci/app/WebDavPlugin.java`、`MainActivity.java`、`AndroidManifest.xml`、`android/app/build.gradle`）**：新增 `com.squareup.okhttp3:okhttp:4.12.0` 与 `ACCESS_NETWORK_STATE` 普通网络状态权限，封装原生 WebDAV 插件（完整支持 `PROPFIND`/`MKCOL`/`COPY`/`PUT`/`GET`/`DELETE`、Cache 流式读写、友好中文错误提示，严禁输出密码与 Authorization Header 到日志）。
  - **全盘备份与绝对密钥隔离（`src/data/db.js`、`src/platform/backup.js`）**：拆分 `buildBackupZipBlob()` 与 `restoreBackupFromBuffer()` 复用同一 ZIP 格式（词库/句库/难词本/进度/复习/打卡/通用设置 + 全部发音音频）；`exportAll()` 无条件剔除 `webdavConfig` 与 `cloudBackupState`，默认剔除 `tencentTtsKeys`/`baiduKeys`；云端回滚时自动保留本机全部语音密钥与网盘配置。
  - **每日调度、保留策略与固定快照（新增 `src/platform/webdav.js`、`src/platform/cloudBackup.js`、`src/ui/cloudBackupPage.js`，接入 `settings.js` & `main.js`）**：
    - 默认允许**手机流量 + Wi-Fi 自动上传**（可随时开启「仅 Wi-Fi 自动备份」）；
    - 默认保留最近 **30 次**每日快照（支持快捷切换 `7 / 30 / 90 / 365（一年） / 永久保存` 及自定义输入）；
    - 每日首次启动 3 秒后、回首页或切回前台时静默检查当日是否已备份（失败 15 分钟冷却，上传成功后再清理超期旧 `daily` 包）；
    - 支持手动创建/转存「固定快照」（永不自动清理）、`manifest.json` + `PROPFIND` 双兜底列历史（换机重装同样可见）与一键回滚。
- **测试与验证**：新增 `tests/upgrade-0199.test.js`（9 项回归用例），Vitest **38 文件 / 315 用例全过**；已通过 Via 浏览器下载覆盖安装至手机并完成坚果云账号配置（注：Chrome 直下直装曾报“安装包异常”，换 Via 正常）。

### 2.13 `0.19.10`（R11.2.10 / `vc30`，Git Commit `f4f8432` · `2026-12-19`）
- **彻底取消自测 30 秒倒计时强制交卷并增加题量切换（`src/core/selftest.js`、`src/data/settings.js`、`src/ui/selfTest.js`）**：
  - 移除 `setInterval(tick, 100)` 与 `elapsed() >= SELFTEST_MS` 自动交卷逻辑，必须全部做完才会结算（结算页保留真实用时统计）；
  - 顶部横条改为**真实答题进度条**（答对一题走一格，撤回同步回退）；
  - 顶部新增题量切换按钮（`5题 / 10题 / 20题` 循环切换并持久化至 `settings.selfTestCount`）。
- **新增离线词典单独上传坚果云与换机一键恢复（`src/data/dict.js`、`src/platform/cloudBackup.js`、`src/ui/cloudBackupPage.js`）**：
  - 新增 `exportAllDictEntries()` 与分批写入 `importDictEntriesBatch()`（每批 800 条让出事件循环防 WebView 卡死）；
  - 云端独立存储为 `qibianci-dict.zip` + `qibianci-dict-meta.json`，在 `classifyBackupFileName()` 显式排除（**永不混入每日快照、不随每日自动备份重复上传、也不参与自动清理**）；
  - 云备份页新增「离线词典单独备份（换机专用）」卡片，支持查看本机/云端词典状态、「上传词典到坚果云」「从坚果云恢复词典」「删除云端词典」，恢复时不影响现有词库、进度与密钥。
- **APK 签名配置显式启用全方案（`android/app/build.gradle`）**：在 `signingConfigs.debug` 显式开启 `enableV1Signing`、`enableV2Signing`、`enableV3Signing`（`apksigner` 实测 `v2: true`、`v3: true`、`zipalign -c -P 16 4` 通过，证书指纹保持 `738c7b68...` 不变）。
- **测试与验证**：新增 `tests/upgrade-01910.test.js`（4 项回归用例），Vitest **39 文件 / 319 用例全过**；已发布 `v0.19.10` Release（待真机实测）。

### 2.14 `0.19.11`（R11.2.11 / `vc31` · `2026-12-19`）
- **难词本「单单元 ↔ 记忆检测总难词本」双向精准同步（`src/data/db.js`、`src/core/memoryCheck.js`、`src/ui/memoryCheck.js`）**：
  - 单单元（学习/复习/词表/自测结算）`toggleMark()` 加难词同步写入总难词本并联动同库正序/乱序轨；取消标记时仅当其他普通词库均未标难词才同步移出总难词本；
  - 记忆检测中超时/点不熟写入总难词本时同步标记真实 `sourceBankIds` 来源单元（绝不串到其他单元），撤回时按 `prevUnitMarks` 精确还原；总难词本连对 2 次剔除或删词时同步清除各单元 `marked`（保留原词与七遍进度）；首次进入自动幂等补齐历史单元难词。
- **主页分开记住单词库 / 句库（`src/main.js`、`src/ui/home.js`）**：按 `currentBankId:word` / `currentBankId:sentence` 独立持久化，切换「单词 ↔ 句子」不再跳回列表第 1 个。
- **速刷 & 记忆检测切卡顺畅化（`src/ui/quickbrush.js`、`src/ui/memoryCheck.js`）**：新增 `snapFlipToFront()` 瞬时复位至 0° 正面，划走当前牌后下一张天生正面呈现，不再倒翻一遍。
- **每个词库设置页新增「清空学习记录」（`src/data/db.js`、`src/ui/home.js`）**：新增 `resetBankProgress(bankId)`，确认后清空本库顺序/乱序轨进度、学习草稿、难词复习日志并重置为 0% 未开始，完整保留词条且不影响其他词库与总难词本。
- **修复复习提醒 + 自定义时间 + 5 秒测试通知（`src/platform/notifications.js`、`src/ui/settings.js`、`src/main.js`）**：显式创建 Android 8+ 高重要性渠道 `qibianci_reminder`（`importance: 4`）、检查/引导 Android 12+ 精确闹钟权限、新增 `<input type="time">` 自定义提醒时间与「5 秒后测试通知」按钮。
- **自定义桌面图标（`AppIconPlugin.java`、`AndroidManifest.xml`、5 套矢量图标 XML、`src/platform/appIcon.js`、`src/ui/settings.js`）**：
  - 通过 6 个 `<activity-alias>` 支持切换 **6 套预设主桌面图标**（经典默认 / 曜石夜紫 / Claude 暖陶 / 森林墨绿 / 液态冰透 / 极简黑金）；
  - 通过 Android 8+ `ShortcutManager.requestPinShortcut` 支持**从相册上传任意图片居中裁切 + 自定义名称**生成桌面快捷图标。
- **测试与验证**：新增 `tests/upgrade-01911.test.js`（7 项回归用例），Vitest **40 文件 / 326 用例全过**；Vite 210 模块构建、`gradlew.bat assembleDebug`、`zipalign -c -P 16 4` 与 `apksigner v2+v3` 通过（**已提交，待真机实测**）。

### 2.15 `0.19.12`（R11.2.12 / `vc32`，本次提交 · `2026-12-19`）
- **根因定位（为什么 5 秒测试能弹出，定时提醒却不弹）**：
  1. `@capacitor/local-notifications` 的 `DateMatch.kt` 在传入 `on: { hour, minute }` 时未清零 `Calendar.SECOND`（继承当前秒数或顺延次日）；
  2. 该插件把完整 `Notification` Parcelable 塞进 `PendingIntent` 并用 `AlarmManager.setExact(RTC)` 排程次日，Android 12–16 / ColorOS Doze 与进程冻结会直接吞掉；而 5 秒测试触发时 App 进程尚存活；
  3. 原 `src/platform/notifications.js` 把 `isExactNotification` 放在 `schedule` 内部（插件读取的是顶层字段），且备份恢复遗漏传递 `next.reminderTime`。
- **原生 `AlarmManager.setAlarmClock` 提醒引擎**：
  - 新增 `ReminderScheduler.java`、`ReminderAlarmReceiver.java`、`ReminderBootReceiver.java`、`ReminderPlugin.java` 及 `ic_stat_reminder.xml` 通知小图标；在 `MainActivity.java` 注册 `Reminder` 插件并在 `AndroidManifest.xml` 声明 `POST_NOTIFICATIONS`、`SCHEDULE_EXACT_ALARM`、`RECEIVE_BOOT_COMPLETED`、`WAKE_LOCK` 与两个接收器（`directBootAware="false"`）。
  - 使用闹钟级 `setAlarmClock()`（精确闹钟权限缺失时回退 `setAndAllowWhileIdle(RTC_WAKEUP)`）+ 轻量 `Intent` + 秒/毫秒清零 + `PARTIAL_WAKE_LOCK`（10 秒兜底释放）+ 触发后立即重排次日 + 重启/升级/改时间/改权限后自动重排。
  - `src/platform/notifications.js` 桥接原生 `Reminder` 插件并清理旧 `LocalNotifications` 遗留排程；保留 fallback 且修复 `second: 0`、`foreground: true` 与顶层 `isExactNotification`；`src/main.js` 回前台时自动同步重排提醒。
- **提醒诊断增强与备份修复**：设置页提醒区块新增实时状态横幅（显示排程模式与下次触发时间 / 渠道被静音告警）、**1 分钟锁屏测试**按钮、`通知渠道设置` 直达按钮；修复导入备份恢复提醒时漏传 `next.reminderTime`。
- **设置页重构为单开手风琴抽屉（`src/ui/settings.js`、`src/ui/ttsSettings.js`、`src/styles.css`）**：将 9 大区块（外观与主题 / 自定义桌面图标 / 学习 / 提醒 / 发音 / AI 英语助手 / AI 悬浮球 / 我的数据 / 开发选项）全部改为默认收起的抽屉卡片，展开时显示实时摘要并平滑动画展开，彻底告别一打开铺满全屏的臃肿体验；全面使用主题变量，兼容玻璃主题与关闭动效模式。
- **测试与验证**：新增 `tests/upgrade-01912.test.js`（5 项用例），Vitest **41 文件 / 331 用例全过**；Vite 210 模块构建、`gradlew.bat assembleDebug`（22s）、`aapt`/`aapt2`、`zipalign -c -P 16 4` 与 `apksigner v2+v3` 全部通过（**已提交，待真机实测**）。

### 2.16 `0.19.13`（R11.2.13 / `vc33`，本次提交 · `2026-12-19`）
- **根因定位（为什么侧边手势返回关不掉词库弹窗，只能点 `✕`）**：
  - `@capacitor/app` 在无 JS `backButton` 监听时只执行 `webView.goBack()`；而 `openSheet` / `confirmDialog` / `openAiAssistant` 都是不改变 Hash 路由的 DOM 浮层，导致首页侧滑完全无反应，子页面侧滑则会退走底层页面并遗留浮层。
- **全局 LIFO 返回栈与系统侧滑手势统一治理（`src/ui/backStack.js`、`src/ui/dom.js`、`src/ui/aiAssistant.js`、`src/main.js`、`src/ui/memoryCheck.js`、`src/ui/settings.js`）**：
  - 新增 `src/ui/backStack.js` 管理全部弹窗/抽屉/确认框/AI 助手面板的 LIFO 关闭栈与父级路由映射（`resolveParentRoute`）。
  - `openSheet`（覆盖全部 25+ 业务弹窗及全部 `confirmDialog`）与 `openAiAssistant` 自动入栈/出栈，侧滑逐层关闭最顶层浮层。
  - `src/main.js` 注册 `CapApp.addListener('backButton')` 与 Web `Escape` 快捷键，路由切换自动清空孤立浮层，首页无浮层时 2 秒内双击返回桌面（`minimizeApp`）。
  - `memoryCheck.js` 在检测进行中接入 `app.setBackHandler` 复用安全退出逻辑；`settings.js` 离开页面时自动重置抽屉展开态。
- **测试与验证**：新增 `tests/upgrade-01913.test.js`（5 项用例），并将 `tests/upgrade-01912.test.js` 版本校验改为三处一致性校验，Vitest **42 文件 / 336 用例全过**；Vite 211 模块构建、`gradlew.bat assembleDebug`（17s）、`aapt`/`aapt2`、`zipalign -c -P 16 4` 与 `apksigner v2+v3` 通过（**已提交，待真机实测**）。

### 2.17 `0.19.14`（R11.2.14 / `vc34`，本次提交 · `2026-12-19`）
- **修复未分份 / 未开始学习单元的难词复习入口（`src/ui/home.js`、`src/ui/reviewList.js`、`src/ui/reviewPage.js`、`src/ui/wordlist.js`）**：
  - 首页 `loadHome()` 统计 `markedCount` / `freeCount`；底部 `dueBarText` 在无到期计划但有难词时提示「本单元难词本有 N 词 · 可直接查看或复习」（`难词本 →`），并放行跳转至 `review-list`。
  - 复习列表页在无到期分组但有难词/可自主复习词时自动展开「更多复习方式」面板，并在难词弹窗新增「查看本单元难词列表（N 词）」直达 `wordlist?tab=marked`。
  - 词表页支持通过 `?tab=marked` / `?tab=known` 初始定位对应筛选标签并高亮。
  - 复习页 `renderReviewPage()` 将 `markedMode` 分支前移至 `if (!track.plan)` 校验之前，并把未分份词条标签从 `第?份` 改为 `未分份`。
- **记忆强度检测默认勾选与双入口优化（`src/ui/memoryCheck.js`、`src/styles.css`）**：
  - 进入记忆检测时默认仅勾选当前首页所选词库（不再默认全选全部单元），避免每次都要先点「清空」；保留「全选 / 清空」供按需多选。
  - 在「按单元顺序 / 随机打乱」下方和单元列表底端同时放置「开始检测」按钮，并统一通过 `querySelectorAll('[data-action="start"]')` 同步文案、点击与防连点禁用状态。
- **新学第 2 遍记忆科学化升级与 Bug 修复（`src/core/studyOrder.js`、`src/ui/study.js`）**：
  - 核心七遍间隔与滚动公式（`30min / 12h / 36h / 84h / 168h`、`stage 0→2`、模糊 `×0.6`）完全不变；
  - `calcStudyGroupSize`：大份（50–60 词）仍为 5 组，小份单词最低 10 词/组（句子最低 5 句/组），防止被切碎成 3–4 词微组；
  - `buildPass2ReviewIds`：第 2 遍自动去重、第 1 遍「不熟/模糊」排前面、各层内 Fisher-Yates 随机打乱，并在刚学完最后一张词正好排在队首时交换打破短期回声效应；
  - 修复 `smartRepeat` 原本将加练词塞至整份最末尾且第 2 遍重复出现的 Bug（改为在当前组内往后 2–3 张近距插入并同步 `groupEnd` 与撤销快照）；
  - 修复 `commitNewWords()` 写入 `stage=2` 后未刷新闭包 `track.progress` 导致第 2 遍内标记/撤销/详情不同步的问题；草稿持久化 `groupEnd` 与 `pass1Ratings`。
- **测试与验证**：新增 `tests/upgrade-01914.test.js`（9 项用例），将 `upgrade-01913.test.js` 版本断言改为三处一致性校验，Vitest **43 文件 / 345 用例全过**；Vite 212 模块构建、`gradlew.bat assembleDebug`（16s）、`aapt`、`zipalign -c -P 16 4` 与 `apksigner v2+v3` 通过（**已提交，待真机实测**）。

### 2.18 `0.19.15`（R11.2.15 / `vc35`，本次提交 · `2026-12-19`）
- **方案 A：分份弹窗「打乱词顺序」真洗牌改造（`src/core/split.js`、`src/data/db.js`、`src/ui/splitDialog.js`）**：
  - 修复原「均匀分配 / 不打乱顺序」在小词表（1 份）及多份（仅轮询未洗牌）下开和关开头顺序相同的误导问题。
  - `split.js` 新增 `shuffleParts()`（Fisher-Yates 真洗牌 + 切块；`Math.random` 下小表若恰好撞原序则自动交换首尾），`splitIntoParts` 支持 `mode = 'shuffle'`（保留 `'even'` 兼容旧测试）。
  - `db.js` 的 `createPlan` 与 `resplitPlan` 在 `mode === 'shuffle'` 时同步写回重排后的 `track.words = buckets.flat()`，确保 1 份也会真正打乱出词顺序。
  - `splitDialog.js` 简化为单一清晰的「打乱词/句顺序」开关（默认关 = 原顺序切块；开启 = 真洗牌后再分份），并动态显示提示文案。
- **测试与验证**：新增 `tests/upgrade-01915.test.js`（5 项用例，含 IndexedDB 真洗牌验证），Vitest **44 文件 / 350 用例全过**；Vite 212 模块构建、`gradlew.bat assembleDebug`（18s）、`aapt`、`zipalign -c -P 16 4` 与 `apksigner v2+v3` 通过（**已提交，待真机实测**）。

### 2.19 `0.19.20`（R11.2.20 / `vc40`，本次提交 · `2026-12-22`）
- **难词本三阶过渡与独立 5 秒 / 犹豫判定（`src/data/hardMeta.js`、`src/core/memoryCheck.js`、`src/data/settings.js`、`src/ui/memoryCheck.js`、`src/ui/wordlist.js`）**：
  - 新增 `hardWordMeta` `kv` 存储（零数据库升级，`DB_VERSION` 维持 `3`），实现 `难词本`（`hard`）→ `观察中`（`watching`，3 节点：**隔天 12h + 第 3 天 72h + 第 7 天 168h**）→ `已毕业`（`graduated`，保留历史且支持一键「拉回难词」）。
  - 普通单元检测仍默认 **3s**（`memoryCheckSec`），难词/观察复测独立默认 **5s**（`hardMemoryCheckSec`，1–30s 可调）。
  - 答题耗时 **> 70%**（`HESITATE_TIME_RATIO = 0.7`）或手动点击「有点犹豫」判定为 `hesitate`：不推进连对/阶段（难词重新排回队尾，观察中延后 12h）；检测撤回完整恢复 `hardWordMeta` 快照。
  - 统一难词词表页新增 `全部 / 难词 / 观察中 / 已毕业` 分栏、阶段/到期倒计时徽章与一键「拉回难词」。
- **易混词防串系统（`src/data/confusables.js`、`src/ui/confusableSheet.js`、`src/ui/card.js`、`src/ui/study.js`、`src/ui/reviewPage.js`、`src/ui/memoryCheck.js`）**：
  - 自动跨词库识别相近拼写（Damerau-Levenshtein + 辅音骨架 + 差异字母高亮）。
  - 支持手动 **`⚡ 串了`** 双向配对绑定（持久化于 `kv` `confusablePairs`），在记忆检测与难词复测队列中自动邻近穿插伴随卡片（`pullPartners`）；学习/复习卡片背面懒加载易混词提示盒（不阻塞首帧）。
- **分份弹窗离线考频与专升本词频表（`src/core/wordFrequency.js`、`src/core/split.js`、`src/core/importer.js`、`src/core/dictParser.js`、`src/data/dict.js`、`src/data/db.js`、`src/ui/splitDialog.js`、`src/ui/home.js`、`src/ui/reviewList.js`）**：
  - 内置离线 **专升本核心词（ZSB）+ 四级高频 + 扩展词频表**，支持屈折还原与导入词表/词典 `frq/freq/freqRank/bnc/rank/考频/词频` 显式覆盖。
  - `split.js` 新增 `frequencyFrontParts`（`freq-front` 高频在前、中频在中、低频在后）与 `frequencyEvenParts`（`freq-even` 蛇形轮询，每份高中低频数量相近，默认选中），与「不打乱单词顺序」（`sequential` 覆盖开关）联动；句子库隐藏两张考频卡仅保留打乱/顺序开关。
- **测试与验证**：新增 `tests/upgrade-01920.test.js`（5 项用例），同步更新 `upgrade-01915.test.js` 与 `upgrade-01919.test.js`，修复 `src/styles.css` `.mc-cf-icon-btn`（`28px`）与 `src/ui/wordlist.js` `state.tab` 兼容；Vitest **49 文件 / 380 用例通过**；Vite 217 模块构建、`cap sync android`、`gradlew.bat assembleDebug`（52s）、`apksigner v2+v3` 与 `aapt dump badging` 通过（**已完成单元测试与构建签名校验，待真机实测**）。

### 2.20 `0.19.21`（R11.2.21 / `vc41`，本次提交 · `2026-12-22`）
- **收紧易混词自动匹配规则（`src/data/confusables.js`）**：默认 `limit` 从 `3` 改为 `2`，按 `prefixLen` / `suffixLen` / `minL` / `maxL` / 辅音骨架收紧准入，彻底过滤 `evade → ease/trade/evoke` 等误报，保留 `invade`/`pervade`、`adapt/adopt/adept`、`respect/suspect/inspect` 等真实易混词。
- **修复高亮劈碎与简化卡片UI（`src/ui/confusableSheet.js`、`src/styles.css`）**：`.mc-diff-hl` 去掉左右 `padding` 改用琥珀色下划线连贯显示；无易混词时折叠为安静的 `⚡ 易混词绑定` 按钮；移除冗余 `拼写相近` 标签与厚重嵌套边框，点击单词即可朗读，紧凑 `+`/`×` 操作。
- **删除「有点犹豫」手动按钮 & 修复难词检测排版（`src/ui/memoryCheck.js`、`src/styles.css`）**：恢复清爽 3 按钮栏（`↩` / `不熟悉` / `对上了`），保留超时 >70% 自动判定犹豫；动态控制 `.big-card-foot`（超时态隐藏避免矛盾）；去掉顶部重复 `mc-dir-pill`、精简右侧状态文案与 `timerLabel`（`已超时`），保证 `lessonX` 完整显示；首次验证（`streak === 0`）超时不再显示「连对归零」。
- **测试与验证**：新增 `tests/upgrade-01921.test.js`（5 项用例），更新 `upgrade-01920.test.js` 版本校验为一致性断言；Vitest **50 文件 / 385 用例通过**；Vite 217 模块构建、`cap sync android`、`gradlew.bat assembleDebug`（51s）、`apksigner v2+v3` 与 `aapt dump badging` 通过（**已完成单元测试与构建签名校验，待真机实测**）。

### 2.21 `0.19.22`（R11.2.22 / `vc42`，本次提交 · `2026-12-24`）
- **修复学习/复习页翻牌后易混词点击与发音 Bug（`src/ui/deckCard.js`、`src/styles.css`）**：将 `[data-confusable-box]`、`[data-cf-speak]`、`[data-cf-quick-bind]`、`[data-cf-unbind]`、`[data-cf-open-bind]` 及搭配条按钮加入 `BYPASS_SELECTOR`，并在 `finishPointer` 二次守卫防止 `pointerup` 误触 `onTapFlip` 把背面翻回；同时给翻转态 `.mc-flip-front` 设 `z-index: 1`、`.mc-flip-back` 设 `z-index: 3` 稳定 WebView 命中测试。
- **方案 A 固定搭配系统（`src/core/collocations.js`、`src/data/collocationsStore.js`、`src/ui/collocationSheet.js`、`src/core/importer.js`、`src/data/db.js`）**：
  - 内置专升本+四级高频核心词与易混词固定搭配表（支持常见屈折词形还原），并支持解析导入 CSV/JSON 中的 `phrases/collocations/搭配/固定搭配` 列及双轨 `updateWordInBank` 同步。
  - 冷门词接入有道词典公开轻量接口（`phrs` + `web_trans`，约 2 KB/次，免密钥），拉取结果永久缓存于 `kv` `wordCollocations`（不改 `DB_VERSION = 3`，自动随备份恢复），提供会话内去重与空结果负缓存。
  - `batchImportCollocationsForWords` 实现「内置库秒填 + 4 并发联网补齐」且绝不覆盖用户手动编辑。
- **全场景接入与极简 UI（`src/ui/card.js`、`src/ui/study.js`、`src/ui/reviewPage.js`、`src/ui/wordEditor.js`、`src/ui/memoryCheck.js`、`src/ui/wordlist.js`、`src/styles.css`）**：
  - 学习、复习、难词复测翻牌后在释义下展示 1 行轻量短语条（点短语直接朗读，`✎` 打开编辑与联网推荐抽屉；标难词及难词复测自动后台补齐冷门词搭配）。
  - 词表页新增 `⚡ 一键导入搭配` 批量按钮、释义下方可点读搭配条、行级 `搭` 按钮以及编辑/新增词弹窗搭配输入与联网获取；难词复测准备页同步新增 `⚡ 导入搭配`；学习/复习右上 `✎` 改释义弹窗支持同步改搭配。
- **测试与验证**：新增 `tests/upgrade-01922.test.js`（5 项用例），更新 `upgrade-01921.test.js` 版本校验为一致性断言；Vitest **51 文件 / 390 用例通过**；Vite 220 模块构建、`cap sync android`、`gradlew.bat assembleDebug`（52s）、`apksigner v2+v3` 与 `aapt dump badging` 通过（**已完成单元测试与构建签名校验，待真机实测**）。

### 2.22 `0.19.23`（R11.2.23 / `vc43`，本次提交 · `2026-12-24`）
- **词表页上下双层紧凑重构 & 同类列表防挤压（`src/ui/wordlist.js`、`src/ui/memoryCheck.js`、`src/styles.css`）**：
  - `.wl-row` 改为上下双层全宽布局（第 1 行：词头+同行音标+极简双图标 `★/×` 与 `✎`；第 2 行：100% 全宽中文释义；第 3 行：轻量 `搭配` 短语条），彻底根治竖排一字一行挤面条问题。
  - 新增 `原序 / A–Z` 排序切换；普通词库隐藏重复 `未分份`，难词本隐藏重复 `📕 难词本` 及无意义分份栏并将行内误导性的「加入难词本」修复为 `×` 移出难词本；普通词库「删除」移入编辑抽屉底部防误触。
  - 记忆检测结算页 `.mc-hard-row` 同步改为上下双层全宽；导入预览 `.prow-word` / `.prow-meaning` 增加自动换行保护。
- **重音拉丁字母全链路支持 & 启动无损自愈（`src/core/importer.js`、`src/platform/speech.js`、`src/data/dict.js`、`src/core/wordFrequency.js`、`src/data/confusables.js`、`src/data/db.js`、`src/main.js`）**：
  - 全面兼容 `\u00C0-\u024F` 重音字符（`résumé`/`café`/`naïve`/`fiancé` 等），`dict.js` 查询自动去重音回退；新增 `cleanCollocationSpeech` 自然朗读清洗（`be/become aware of` → `be aware of`，`sb./sth.` → `somebody/something`）。
  - 启动时执行幂等无损扫描 `repairBrokenAccentedWords`，自动把旧版截断的 `r` + `ésumé n. 摘要；个人简历` 原地拼回并刷新正确音标（保留 ID 与全部学习进度）。
- **固定搭配升级为专升本考试用法优先 + 全场景预取（`src/core/collocations.js`、`src/data/collocationsStore.js`、`src/ui/collocationSheet.js`、`src/ui/card.js`、`src/ui/study.js`、`src/ui/reviewPage.js`、`src/ui/memoryCheck.js`）**：
  - 有道接口升级请求 `individual,expand_ec,phrs,web_trans`，按 `highExpression` > `idiomatic` > `expand_ec.usages` > `phrs/web_trans` 分级排序并大幅降权工业机械复合词（如 `injection molding machine`）；缓存升级 `COLLOC_CACHE_SCHEMA = 2` 支持一键刷新旧 v1 缓存而不覆盖手动编辑。
  - 扩充内置库（补齐 `conference`、`injection`、`consumption`、`resume`、`invaluable`、`inference`、`attendance`、`fright`、`positive`、`precious`、`traditional` 等用法搭配）。
  - 卡片背面改为图 2 极简样式（`[搭配] be aware of 意识到 [+ 更多]`，默认直接显示最核心 1 条，手动多条显示前 2 条），学习/复习/难词复测全部开启翻牌自动补齐与后 3 词后台预取（`prefetchCollocations`）。
- **测试与验证**：新增 `tests/upgrade-01923.test.js`（5 项用例），更新 `upgrade-01922.test.js` 版本校验为一致性断言；Vitest **52 文件 / 395 用例通过**；Vite 220 模块构建、`cap sync android`、`gradlew.bat assembleDebug`（47s）、`apksigner v2+v3` 与 `aapt dump badging` 通过（**已完成单元测试与构建签名校验，待真机实测**）。

### 2.23 `0.19.24`（R11.2.24 / `vc44`，本次提交 · `2026-12-27`）
- **审计加固（B1–B4，`src/data/db.js`、`src/ui/memoryCheck.js`、`src/ui/settings.js`、`src/main.js`）**：
  - **B1（难词三阶状态闭环）**：在 `db.js` 直接维护 `kv['hardWordMeta']`（无循环依赖），从总难词本手动删除词条时清理非毕业 `watching` 记录（保留 `graduated`），单元重新标记难词时重置过期 `watching`/`graduated` 回 `hard`；`memoryCheck.js` 毕业与撤回路径显式传 `clearHardMeta: false` 保留自身状态机控制。
  - **B2（孤儿词清理与改词键迁移）**：`deleteWordFromBank()` 与 `deleteBank()` 自动清理 `markedReviewLog:*` 并移除不再被任何普通单元标记的总难词本孤儿词（保留仍被其他单元标记的共有词）；`updateWordInBank()` 改词拼写与 `repairBrokenAccentedWords()` 重音词自愈同步迁移 `hardWordMeta`、`wordCollocations`、`confusablePairs` 旧词形键。
  - **B3（本地备份提示）**：导出备份弹窗明确说明离线词典库不含在本地 ZIP/JSON 中，换机可走坚果云「离线词典单独备份」或重新导入。
  - **B4（全局异常转义）**：`src/main.js` `scheduleRender()` 顶层报错兜底改用 `esc(...)` 转义。
- **全场景翻牌前纯英文主考搭配提示 + 独立开关（`src/data/settings.js`、`src/ui/collocationSheet.js`、`src/ui/card.js`、`src/ui/study.js`、`src/ui/reviewPage.js`、`src/ui/quickbrush.js`、`src/ui/memoryCheck.js`、`src/ui/selfTest.js`、`src/ui/settings.js`、`src/styles.css`）**：
  - 新增 `buildFrontCollocationHintHtml` / `wireFrontCollocationHint`：仅在 **英→中单词模式** 正面显示 1 条权重最高的主考纯英文短语（**绝不显示中文释义**），点击直接自然朗读不误触翻牌/划卡，无命中时零占位。
  - 全覆盖 **5 大场景**（`新词学习` / `复习卡片` / `速刷` / `记忆检测` / `极速自测`），在「设置 → 学习」新增总开关 + 5 个独立场景胶囊按钮（默认全开）；**中→英 / 听音 / 拼写 / 句子模式自动隐藏**防泄题。
  - 同步为速刷补齐背面固定搭配条与后 3 词预取（`prefetchCollocations`），极速自测 `en-cn` 题同步接入后台预取。
- **测试与验证**：新增 `tests/upgrade-01924.test.js`（5 项用例），放宽 `upgrade-01923.test.js` 版本校验为一致性断言；Vitest **53 文件 / 400 用例通过**；Vite 220 模块构建、`cap sync android`、`gradlew.bat assembleDebug`（47s）、`apksigner v2+v3` 与 `aapt dump badging` 通过（`19,116,460` B，SHA-256 `6e44fb2a43f381473559194f438193a10e006dcd409d43c00580c7b6843f11df`，**待真机实测**）。

### 2.24 `0.19.25`（R11.2.25 / `vc45`，`ca9ccd1` · `2026-12-27`）
- **一键导出任意词库为 `<词库名字>.txt`（`src/platform/bankExport.js`、`src/ui/home.js`、`src/ui/wordlist.js`、`src/ui/dragReorder.js`、`src/styles.css`）**：
  - 导出格式固定为 **`单词  释义`**（严格双空格分隔，一行一词，如 `apple  n.苹果；v.苹果`），复用 `enrichWords()` 所见即所得导出：修改过的词库释义最优先（完整全文不截断），裸词自动带出离线词典补全的 `词性 + 释义`，多行释义折叠为 `；`，可无损回导本软件（兼容多词短语与重音拉丁字母）；自动净化非法文件名并避免 `.txt.txt`。
  - 提供 **3 处一键导出入口**：① 首页「切换词库」列表行右侧 `导出` 按钮（无需切换当前词库即可直接导任意库，已纳入 `dragReorder.js` `excludeSelector` 防误拖）；② 词表页工具栏 `导出 TXT` 按钮（支持词库/句库/难词本）；③ 首页「本词库管理 / 学习计划」抽屉 `导出本词库（TXT）`。
  - 原生 Android 端显式使用 `Filesystem.writeFile(..., { encoding: Encoding.UTF8 })` + `Share.share` 调起保存/分享面板并在 `finally` 清理临时缓存；Web 端直接触发 UTF-8 `.txt` 下载。
- **记忆检测单元列表置顶「📕 难词本」（`src/core/memoryCheck.js`、`src/ui/memoryCheck.js`、`src/styles.css`）**：
  - 新增 `buildSelectableCheckEntries()`（保留原有 `filterSelectableUnitBanks()` 不变），在 `.mc-unit-list` 最顶部第 1 行（首个 `Lesson` 前）固定放入 **`📕 难词本`**（带 `难词汇总` 徽章与实时词数，空时置灰）。
  - 仅勾选 `难词本` 1 项时，自动切换为 `开始难词复测（共 X 词 · 5秒限时）` 并按难词复测规则（默认 5s 独立限时、到期观察词优先、可选随机打乱、易混搭档对比）启动；只勾普通单元或「难词本 + Lesson」混选时，合并去重按首轮筛查规则（默认 3s）启动；进入页面仍默认只勾主页当前选中的词库（支持默认勾选难词本）。
- **测试与验证**：新增 `tests/upgrade-01925.test.js`（5 项用例，含导出格式、改后释义优先、词典补全、回导无损与置顶列表验证），放宽 `upgrade-01924.test.js` 版本校验为一致性断言；Vitest **54 文件 / 405 用例通过**；Vite 221 模块构建、`cap sync android`、`gradlew.bat assembleDebug`（50s）、`apksigner v2+v3` 与 `aapt dump badging` 通过（`19,117,865` B，SHA-256 `e4381f7e9f1cd4f2377723ce5f5115d801318136a38708ee3c8af62ebacb7b9b`，**待真机实测**）。

### 2.25 `0.19.26`（R11.2.26 / `vc46`，`648ff8c` · `2026-12-28`）
- **免配置 4 源在线发音引擎 + 自动离线 MP3 缓存（`src/platform/tts/freeOnline.js`、`src/platform/tts/engine.js`、`src/data/settings.js`、`src/main.js`）**：
  - 移植并升级 `vocab_digest_413-v3.html` 的免密钥 4 源接力链（`有道词典语音 → 百度翻译网页语音 → DictionaryAPI 真人录音 → Google TTS`），默认设 `ttsProvider = 'free'`、`freeAccent = 'us'`、`freeRate = 1`，安装即用无需任何 API Key。
  - 支持重音词 `stripDiacritics` 双变体尝试（如 `résumé` → `resume`）、短语跳过 `dictapi`、英文长句按标点安全分段（`<= 180` 字符/段）、最多 3 跳 `301/302/303/307/308` 重定向与 Android Base64 换行清洗，以及严格音频魔数校验（`ID3` / MPEG 帧同步 / `RIFF` / `OggS` / `fLaC` 与 `>= 256` B），拦截 HTML/JSON 脏响应污染离线缓存。
  - 下载音频直接落盘至 IndexedDB `tts` 表（`provider='free'`、`voiceId='us'|'uk'` 独立隔离、`speed='1'` 恒定以便 `0.75x–1.35x` 播放语速通过 `playbackRate` 实时变速复用缓存），天然同步本地 ZIP 与坚果云每日备份。
  - 纯离线遇到未缓存词条时静默回退手机原生系统 TTS（跟随 `freeAccent` 与 `freeRate`），零密钥报错弹窗；启动时执行一次性幂等迁移 `migrateUnconfiguredCloudTtsToFree()`（仅迁移未配置密钥的旧默认 `baidu`/`tencent`，保留已有密钥与 `system` 选择）。
  - 为 `src/ui/quickbrush.js`、`src/ui/memoryCheck.js`、`src/ui/selfTest.js` 补齐后 3 词后台 `prefetchTts()` 预取（与学习/复习页保持一致）。
- **设置「发音」抽屉极简化与兼容性保留（`src/ui/ttsSettings.js`、`src/styles.css`）**：
  - 切换栏改为 2×2 网格并置顶 **`免配置在线`**，新增 **`美音 (US)` / `英音 (UK)`** 切换、**`0.75x–1.35x` 播放语速**滑块、`试听 apple` 与 `检测在线音源`，直接复用整库/全库离线预下载与清理缓存；清理逻辑统一按 `provider.cacheParams(config).voiceId` 精准区分口音/音色；完整保留 `手机本地`、`百度密钥`、`腾讯密钥` 高级选项。
- **测试与验证**：新增 `tests/upgrade-01926.test.js`（8 项用例），更新 `tests/r10.test.js`、`tests/tts-provider.test.js` 与放宽 `tests/upgrade-01925.test.js` 版本校验；Vitest **55 文件 / 413 用例通过**；Vite 222 模块构建、`cap sync android`、`gradlew.bat assembleDebug`（51s）、`apksigner v2+v3` 与 `aapt dump badging` 通过（`19,122,100` B，SHA-256 `e2108db681dc979c52fdb7cefeb61c1ca6b2d024ede94ad76bd8d736965512ba`，**待真机实测**）。

### 2.26 `0.19.27`（R11.2.27 / `vc47` · `98fe27b` · `2027-01-01`）
- **检测进度实时存档与防误滑保护（`src/data/db.js`、`src/ui/memoryCheck.js`、`src/ui/home.js`、`src/styles.css`）**：
  - 新增 `kv['memoryCheckDraft']` 持久化存档（`saveMemoryCheckDraft`/`getMemoryCheckDraft`/`clearMemoryCheckDraft`，导出备份时自动排除），每答一词、每次撤回、切后台及离开页面均自动落盘保存队列、当前题号、`1/2` 连对状态（`streakEntries`）、已测记录、最近 20 步撤回栈与当前分组信息；重新打开 App 即可一键「▶ 继续上次检测」（首页「记忆检测」按钮同步显示 `续 X/Y` 角标），并在恢复时与最新难词本自动对齐跳过已删词。
  - 检测过程中侧滑返回或点击 `‹` 时先暂停倒计时，弹出底部确认面板（`保存进度并退出` / `提前结算已测词` / `继续检测`），彻底防止手滑丢进度。
- **难词本分组攻克 + 双重「防短时记忆误判」（`src/core/memoryCheck.js`、`src/data/hardMeta.js`、`src/ui/memoryCheck.js`）**：
  - 新增 `normalizeHardBatchSize` 与 `splitHardWordsIntoBatches`（默认 `30 词/组`，预设 `25 / 30·推荐 / 50 / 全部`，自定义强制下限 `MIN_HARD_BATCH_SIZE = 20`）；尾组不足 `20` 词自动与前一组融合或均分，杜绝碎片小组造成瞬时记忆误判。
  - `hardMeta.js` 新增 `lastCheckedAt`，`summarizeHardTiers` 自动将到期观察词、未测难词与最久未测难词排在前面，配合结算页「▶ 继续下一组难词复测」实现丝滑轮转。
  - 新增 `appendRequeuedItemWithSpacer` 收尾防连撞垫词机制（`MIN_REQUEUE_GAP = 6`）：当某词拿到 `1/2` 连对排到队尾时若剩余不足 `6` 张卡，自动从易混词/本组已测词中插入 `6` 张 `干扰巩固` 垫词隔开（标注 `⚡ 防误判垫词`，不修改难词状态机，支持随撤回栈一键截断回滚）。
- **删除百度与腾讯付费语音（`src/platform/tts/engine.js`、`freeOnline.js`、`src/data/settings.js`、`src/ui/ttsSettings.js`）**：
  - 删除 `src/platform/baiduTts.js`、`src/platform/tts/baidu.js`、`src/platform/tts/tencent.js` 及冗余密钥/参数设置；发音抽屉精简为 **`在线语音`** | **`手机本地语音`** 二选一，彻底告别 API Key 与计费提示。历史存档中的 `baidu`/`tencent` 自动无感归并到 `free` 并清理过期 `baiduToken`（保留旧备份导入过滤器兼容性）。
- **删除大模型 `CPU+GPU 混合 (hybrid)` 模式（`src/platform/llm/backendPolicy.js`、`src/data/modelSettings.js`、`src/ui/modelCenter.js`）**：
  - 推理后端精简为 `CPU` / `GPU/Vulkan` / `自动` 三模式；`自动` 模式内存受限时安全回退 `CPU`；旧本地配置中的 `hybrid` 自动归一化为 `auto`。
- **测试与验证**：新增 `tests/upgrade-01927.test.js`（5 项用例），更新 `tts.test.js`、`tts-provider.test.js`、`r10.test.js`、`r11-tts-speed.test.js`、`r11-2-backend.test.js`、`r11-2-1-chat.test.js`、`upgrade-01926.test.js`；Vitest **56 文件 / 411 用例通过**；Vite 219 模块构建（JS 主包 `853.9 → 842.6 kB`）、`cap sync android`、`gradlew.bat assembleDebug`（50s）、`apksigner v2+v3` 与 `aapt dump badging` 通过（`19,118,957` B，SHA-256 `45b12669ec12dee024f69201624b2426344fdb4eac1840d71b7cdc138ec20445`，**待真机实测**）。

### 2.27 `0.19.28`（R11.2.28 / `vc48` · `04e0f82` · `2027-01-01`）
- **记忆强度检测设置页排版彻底重构（`src/ui/memoryCheck.js`、`src/styles.css`）**：
  - 修复 `.mc-hard-banner` 原单行横向 Flex 未换行导致统计文字挤压成 1 字竖条及 `.mc-batch-bar` 溢出屏幕右边界的严重 UI 崩塌；`.mc-check-page` 锁死 `overflow-x: hidden`，难词面板改为纵向三层卡片（第 1 行横排统计 `难词/观察中/毕业` + 右上 `⚡搭配`/`查看` + 独立全宽说明行、第 2 行自动换行分组档位与选组胶囊、第 3 行主按钮 `复测第 X/Y 组` + `含未到期`）。
  - 顶部 5 行冗长说明浓缩为紧凑单行提示；上下重复的两块限时框合并为单张联动选项卡（`单元 3s | 难词 5s`，随选库自动切换并支持点标签手调）；顶/底开始按钮精简为单行清爽文案不折行。
- **切换词库移除 `⠿` 六点手柄，仅留长按拖动排序（`src/ui/home.js`、`src/ui/dragReorder.js`）**：
  - 删除词库行右侧零延迟起拖的 `⠿` 按钮及点击拦截逻辑，避免上下滑列表或点 `导出`/`删除` 时误触拖动；`attachDragReorder` 增加 `Boolean(handleSelector && ...)` 安全保护，传入 `handleSelector: null`、`longPressMs: 260`，副标题更新为「长按任意词库卡片即可上下拖动排序」。
- **首页「单词 ↔ 句子」切换防晃动与无瞬移来回过渡（`src/ui/liquidGlass.js`、`src/ui/home.js`）**：
  - **动效解耦**：保留底栏酷安液态玻璃胶囊本身的欠阻尼果冻回弹（`stiff=260, damp=0.55`），新增 `stepCriticalPager` 临界阻尼页面滑动控制器（`ζ=1.0`，严格锁在 `[0, 1]`，零过冲、零切边晃动）。
  - **消除长按/微动单帧瞬移**：将 `CoolApkDockSim.step` 按下态（`S.down && !S.externalScrub`）的 `S.x = nx` 硬赋值改为临界阻尼追随弹簧（`kf=1444`），`view()` 透出 `down` / `externalScrub`；按住当前栏改为手指相对位移跟手（微动不再跳去另一侧），按住异侧超过 `150ms` 长按平滑滑入过渡，来回拖拽全程连续跟手无闪现。
- **验证与构建**：新增 `tests/upgrade-01928.test.js`（6 用例），同步 `tests/upgrade-01917.test.js` 与 `tests/upgrade-01927.test.js`；Vitest **57 文件 / 417 用例通过**，Vite 构建通过，Playwright 在 `390×844` 手机尺寸实拍确认 `scrollWidth === 390`、排版清爽且无 `⠿` 手柄；`qibianci-r11.2.28.apk`（`19,120,702` B，SHA-256 `6c10e79ddf7584d8be8be8192d40dc0fce028efba661136cae1f5f05cc2ac5ae`）已通过 `aapt` 与 `apksigner v2+v3` 同证书校验（`738c7b68...`）。

### 2.28 `0.19.29`（R11.2.29 / `vc49`，本次提交 · `2027-01-02`）
- **记忆强度检测打开概率闪退四重加固**：
  - `src/ui/liquidGlass.js`：监听 `webglcontextlost`、`destroy()` 安全解绑纹理/缓冲/着色器后显式调用 `WEBGL_lose_context.loseContext()` 并将 `<canvas>` 隐藏缩至 `1×1`，杜绝多次进出首页积累泄漏 GPU 上下文。
  - `android/app/src/main/java/com/qibianci/app/MainActivity.java`：注册 `WebViewListener.onRenderProcessGone` 返回 `true` 并原地 `recreate()` 恢复，防止 WebView 渲染/GPU 进程重启时系统强杀整个 App。
  - `src/ui/memoryCheck.js`：前置声明 `state` / `activeDeckCtrl` 修复 TDZ 清理竞态；进入页面第 `0ms` 同步渲染骨架屏卸掉首页 WebGL 图层；合并为单次读库并内存预检是否需同步难词（不再重复扫描 31+ 个词库 2 遍）；易混词索引与搭配缓存推迟到真正开测时懒加载；草稿历史栈裁剪至 12 步。
  - `src/ui/home.js` & `src/platform/cloudBackup.js`：首页自动云备份延后 `5000ms` 并在离开首页时取消，同时在 `memory-check/study/review-session/self-test/quickbrush` 活跃页面自动避让，避免 ZIP 压缩与前台抢内存。
- **难词本四档进度严格分池独立检测与查看**：
  - `src/data/hardMeta.js`：新增 `HARD_PROGRESS_BUCKETS`、`normalizeHardBucketId`、`getHardBucketMeta`、`pickDefaultHardBucket`、`resolveHardBucketWords`，并在 `summarizeHardTiers` 中新增按关划分的 `watchStages[0..2]`（兼容既有返回字段）。
  - `src/ui/memoryCheck.js` & `src/styles.css`：难词面板改用 2×2 四档进度分池卡（`📕 未过难词` 默认优先 / `⏳ 第1关·隔天` / `⏳ 第2关·第3天` / `🎓 第3关·毕业关`），分组栏/顶栏/断点存档/结算页「继续下一组」全程锁死同进度档零混测；某档清零后提供一键切去下一档按钮；无到期词的观察关提供本关独立提前抽查入口。
  - `src/ui/wordlist.js`：`观察中` 标签页新增 `全部 / 第1关 / 第2关 / 第3关` 筛选胶囊，并支持 `?tab=watching&stage=0|1|2` 直达。
- **验证与构建**：新增 `tests/upgrade-01929.test.js`（3 用例），放宽 `tests/upgrade-01928.test.js` 版本断言；Vitest **58 文件 / 420 用例通过**，Vite 219 模块构建通过，Playwright 在 `390×844` 实拍核验三页 `scrollWidth === 390`（`0` 控制台错误）；`qibianci-r11.2.29.apk`（`19,124,872` B，SHA-256 `b51ed68d8122c14b37cd5fae0d42e4f3004e113257989c464dad40fd25e5aa58`）已通过 `aapt` 与 `apksigner v2+v3` 同证书校验（`738c7b68...`）。注：Android Java 编译通过，但非 ASCII 路径 `映像文件` 下直接运行 `gradlew testDebugUnitTest` 仍触发 JVM `ClassNotFoundException`。

---

## 三、本机留存 APK 实测档案（R11.2.29 为最新包，其余历史行见 `RELEASES/README.md`）

| 版本 | `versionName` / `vc` | 大小（字节） | APK SHA-256 | 本机位置 |
|---|---|---:|---|---|
| **R9** | `0.16.0` / `16`（文档确认） | `5,692,702` | `ffdb8e53447f8a2c82f93dfad0e45fbcc107a8366b545abf9d58dc2a837927b1` | `D:\Downloads\七遍词\R9\qibianci.apk` |
| **R10** | `0.17.0` / `17`（文档确认） | `11,133,056` | `889d1b029cc227d7d7046f3f377a727ac0110c7bbd737b595d7e920273d026da` | `D:\Downloads\七遍词\R10\qibianci-r10.apk` |
| **R11-0** | `0.18.0` / `18` | `10,524,581` | `5d79b2c9fdcf70217e6f1af3eaee3e9ead08b2840dff8ddc3895d2b54857c31d` | `D:\Downloads\qibianci-r11.apk`（注：`R11交付说明.md` 内记录为 `779cd1f7...`，存在同大小不同构建哈希，原因待确认） |
| **R11.1** | `0.18.1` / `19` | `8,727,521` | `dc21868b837babb39b7e775de777a81c0766944f663b3875f759391bdb77ea7a` | `qibianci-android-github-artifacts/apk/qibianci-r11.apk` |
| **R11.2** | `0.19.0` / `20` | `30,400,688` | `8472a245de23886f0967b00b524c43e71dd0e47201626c80cacd7101b943cb7c` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.apk` |
| **R11.2.1** | `0.19.1` / `21` | `18,331,997` | `2c9c7e801a321b15e5486baacd143684fb98340f8b0261184da56b25db42b414` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.1.apk` |
| **R11.2.2** | `0.19.2` / `22` | `18,349,733` | `d8e58b9ba6c4908c5457b193e4acb95b972ed6385c8383ea55e4ae7809de452b` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.2.apk` |
| **R11.2.3** | `0.19.3` / `23` | `18,350,745` | `1c78c1d62dacaee278f5c56c674ed07a3d493fd303be3ac3d27d288ce9de895f` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.3.apk` |
| **R11.2.4** | `0.19.4` / `24` | `18,360,897` | `dcde4b60cd5cb14b5baee9995875ee45705b957f123e97d5edde0597115acc3d` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.4.apk` |
| **R11.2.5** | `0.19.5` / `25` | `18,375,253` | `bd707edf9f1f1a65b622e4e9cc6131b8cf7ae96899cef6b269e731adb5fe2d1f` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.5.apk` |
| **R11.2.6** | `0.19.6` / `26` | `18,379,149` | `07b4388bb0fc2ff7b7143496a72d071fe0d13410e2c88af94ad2adf6ac1a327a` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.6.apk` |
| **R11.2.7** | `0.19.7` / `27` | `18,387,005` | `733c6e9a961c839d4a281fe92d432689601579ff932b8d6fe0125bdeebbf101c` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.7.apk` |
| **R11.2.8** | `0.19.8` / `28` | `18,388,053` | `5fb6f86d1934d88323cc2143b499a5d60e38540136b10e2c5214f2310457b6d6` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.8.apk` |
| **R11.2.9** | `0.19.9` / `29` | `18,954,045` | `90c7e87073cc9b9bb05643014bf67519366881f6ec6d38d458f8ffad0244a365` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.9.apk` |
| **R11.2.10** | `0.19.10` / `30` | `19,000,261` | `88ae41da95398a3859ea89c662614481f90d9123d0f473e5a9fe711773b3705d` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.10.apk` |
| **R11.2.11** | `0.19.11` / `31` | `19,013,490` | `1a87d6c6170cfae2147933b0a787c47ffddd171b0b9759d9e9b977cf9e9e571e` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.11.apk` |
| **R11.2.12** | `0.19.12` / `32` | `19,025,211` | `a43bc77a7371910829636fde13383895191b34807cfe162541e6641b497de559` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.12.apk` |
| **R11.2.13** | `0.19.13` / `33` | `19,025,925` | `debcdb176b40b35cb2e9f939877991b708c8fce8bc0f66bc9fc2856e8b27ff25` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.13.apk` |
| **R11.2.14** | `0.19.14` / `34` | `20,287,825` | `7cc28da25d838c66c1ec4712f85848ccce4a0ca35a98f88037169aec9cbc8269` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.14.apk` |
| **R11.2.15** | `0.19.15` / `35` | `19,027,498` | `5fb68e5d29ae0aa47ad9d1a0fccd648d3d452e9dc8dbc602f6cf1846ea2afab3` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.15.apk` |
| **R11.2.16–R11.2.19** | `0.19.16–0.19.19` / `36–39` | 见 [RELEASES/README.md](RELEASES/README.md) | 见 [RELEASES/README.md](RELEASES/README.md) | `qibianci-android-github-artifacts/apk/qibianci-r11.2.16~19.apk` |
| **R11.2.20** | `0.19.20` / `40` | `19,084,749` | `1c87540149a3747e391b75725350fe142fdee77b2b090c9a07f86268561d99f2` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.20.apk` |
| **R11.2.21** | `0.19.21` / `41` | `19,084,874` | `716fe0e87a3ef6627eb3921f5660e436db89e27cc772d93842e4e1355d9e7e06` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.21.apk` |
| **R11.2.22** | `0.19.22` / `42` | `19,110,238` | `5d902044881c248526bccf696996b603a2c702f59826e641a1079a2cad42a026` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.22.apk` |
| **R11.2.23** | `0.19.23` / `43` | `19,113,061` | `2a8071379224903ccf9b493d14f02fddcc4767d5e34b9de454740daa89914f2e` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.23.apk` |
| **R11.2.24** | `0.19.24` / `44` | `19,116,460` | `6e44fb2a43f381473559194f438193a10e006dcd409d43c00580c7b6843f11df` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.24.apk` |
| **R11.2.25** | `0.19.25` / `45` | `19,117,865` | `e4381f7e9f1cd4f2377723ce5f5115d801318136a38708ee3c8af62ebacb7b9b` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.25.apk` |
| **R11.2.26** | `0.19.26` / `46` | `19,122,100` | `e2108db681dc979c52fdb7cefeb61c1ca6b2d024ede94ad76bd8d736965512ba` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.26.apk` |
| **R11.2.27** | `0.19.27` / `47` | `19,118,957` | `45b12669ec12dee024f69201624b2426344fdb4eac1840d71b7cdc138ec20445` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.27.apk` |
| **R11.2.28** | `0.19.28` / `48` | `19,120,702` | `6c10e79ddf7584d8be8be8192d40dc0fce028efba661136cae1f5f05cc2ac5ae` | `qibianci-android-github-artifacts/apk/qibianci-r11.2.28.apk` |
| **R11.2.29**（当前） | **`0.19.29` / `49`** | **`19,124,872`** | **`b51ed68d8122c14b37cd5fae0d42e4f3004e113257989c464dad40fd25e5aa58`** | `qibianci-android-github-artifacts/apk/qibianci-r11.2.29.apk` |

- **共同签名信息（20 个包全部一致）**：`Signer #1 certificate DN: C=US, O=Android, CN=Android Debug`，证书 SHA-256 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`；对应 keystore 位于仓外 `C:\Users\aikun\Desktop\qibianci-android-github-artifacts\signing\qibianci-debug.keystore`（文件 SHA-256：`a1ed6b1178bfd67a0ec7c8c6daff6d0c156c0eaca6145f508d409cc0bd33bd46`）。
- 注：R9 与 R10 APK 在 `aapt dump badging` 探测中未输出 `package:` 摘要（原因未深究），其 `versionCode` 与 `versionName` 来自对应版本的 `build.gradle` 与审计报告；R11 至 R11.2.15 十八个 APK 均由 `aapt` 直接输出验证 `com.qibianci.app`、`minSdk=24`、`targetSdk=36`、`arm64-v8a`。

---

## 四、历史成果保护与升级兼容性铁律

1. **同证书覆盖安装原则**：必须保留 `qibianci-debug.keystore` 且保证 `versionCode > 49`、`applicationId = "com.qibianci.app"`，才能在不丢失手机本地 IndexedDB 学习记录与 TTS 缓存的前提下覆盖升级。
2. **禁止直接覆盖降级**：Android 会拒绝低 `versionCode` 的包（`INSTALL_FAILED_VERSION_DOWNGRADE`）；若强行卸载重装会导致 IndexedDB 永久清空（除非先用 APP 内 ZIP 备份导出）。
3. **禁止复用 R10 原生 `.so`**：R11 起 `nativeLoad`/`nativeStart` JNI 签名已变更，并新增 `nativeStats`/`nativeLastErrorDetail`/`nativeDrainLogs`，旧版 `.so` 会导致运行时崩溃。
4. **历史文档只读归档**：`docs/history/` 下已保存 R5–R11.2.2 的原文快照，后续不得修改或删除历史版本纪录与旧 APK 档案。
