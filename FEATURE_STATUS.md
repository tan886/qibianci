# 七遍词功能实现状态审计表（基于 0.19.28 / R11.2.28 源码实测）

> 严格区分**源码实现**、**自动化测试**与**真机实测**三类证据。凡未经真机实际运行检验的新增或修改项，真机栏均如实标注为 **已完成单元测试与构建签名校验，待真机实测** 或 **未验证**。
> 真机反馈基线：用户已在手机完成 **0.19.3 (`vc23`)** 常规学习与 CPU/GPU/自动 AI 验证，并已通过 Via 下载覆盖安装 **0.19.9 (`vc29`)** 与配置坚果云，且已实测确认 **0.19.18 (`vc38`)** 滑块表现满意；`0.19.28`（记忆检测排版重构 + 长按调序去六点手柄 + 首页切换防晃动与无瞬移来回过渡）已完成 Vitest（57 文件 / 417 用例）、`390×844` 手机截图核验与 `assembleDebug` 编译签名校验，**待真机安装 `qibianci-r11.2.28.apk` 实测**。

## 一、功能模块总表

| 模块 | 子功能 | 源码实现状态 | 自动化测试状态 | 真机验证状态 | 关键源码依据 |
|---|---|---|---|---|---|
| **核心学习与复习** | 七遍记忆排期（stage 0–7、滚动/固定排期、0.6 模糊系数、零值修复） | 已实现 | 已通过（`scheduler.test.js` 28、`review.test.js` 9） | **未验证** | `src/core/constants.js`、`scheduler.js`、`review.js` |
| | 顺序轨与分份内确定性乱序轨 | 已实现 | 已通过（`shuffle.test.js` 9、`split.test.js` 9、`db.test.js` 27） | **未验证** | `src/core/shuffle.js`、`split.js`、`src/data/db.js` |
| | 单词学习会话（5 分钟组计时、30 分钟提醒、草稿断点恢复、↩ 撤回上一个、大牌面 3D 掀牌 + 完整堆叠划走、未翻牌锁死防误划、独立自动发音、Haptics 触感与反馈音效） | 已实现 | 已通过纯逻辑与划卡撤回测试（`upgrade-0195.test.js`、`upgrade-0197.test.js`、`haptics.test.js`；无真机 E2E） | **已提交，待真机验证** | `src/ui/study.js`、`src/ui/card.js`、`src/ui/deckCard.js`、`src/platform/soundEffects.js` |
| | 复习会话（到期/提前/自主复习、拼写模式、下半屏 2×2 大方块自测+微光对勾爆闪+答错继续辨析、学习卡片 3D 掀牌堆叠划卡、全流程 ↩ 撤回、Haptics 与多音效） | 已实现 | 已通过纯逻辑、手势与选项结构测试（`spelling.test.js` 8、`selftest.test.js` 5、`upgrade-0195.test.js`、`upgrade-0196.test.js`、`upgrade-0197.test.js`） | **已提交，待真机验证** | `src/ui/reviewPage.js`、`card.js`、`deckCard.js`、`selfTest.js` |
| | 错词/难词攻坚、双方向速刷（大牌面 3D 掀牌翻转 + 完整堆叠左右滑卡与按钮划走、自动发音、音效）、硬造词、词表编辑、多词表/多句表合并去重生成新表 | 已实现 | 已通过纯逻辑、手势与合并测试（`word-editing.test.js` 6、`upgrade-0195.test.js`、`upgrade-0197.test.js`） | **已提交，待真机验证** | `src/ui/quickbrush.js`、`deckCard.js`、`hardCreated.js`、`wordlist.js`、`src/ui/home.js` |
| | 记忆强度检测（4 模式 + 1–30 秒限时）、跨单元统一难词本、难词本连对 2 次剔除与防误删放回（完整大小堆叠 + 未翻牌防误划 + 翻牌后左右滑卡 + ↩ 撤回） | 已实现 | 已通过（`memory-check.test.js` 10、`upgrade-0195.test.js` 6、`upgrade-0197.test.js`） | **已提交，待真机验证** | `src/core/memoryCheck.js`、`src/ui/memoryCheck.js`、`src/ui/deckCard.js`、`src/data/db.js` |
| | 8 套视觉主题、酷安同款满帧 GPU 透视放大常驻底栏（零 SVG 滤镜卡顿）、10 项微交互动效与 4 套离线可选反馈音效（支持设置试听） | 已实现 | 已通过主题/弹簧/音效/无 SVG 滤镜审计（`upgrade-0195.test.js`、`upgrade-0196.test.js`、`upgrade-0197.test.js`） | **已提交，待真机验证** | `src/ui/themes.js`、`liquidGlass.js`、`motion.js`、`soundEffects.js`、`settings.js`、`styles.css` |
| | 打卡、连续天数、每日计数与趋势统计（词/句独立，兼容历史未知键） | 已实现 | 已通过（`checkin.test.js` 6、`activity.test.js` 3、`stats.test.js` 4、`trend.test.js` 4、`counters.test.js` 2） | **未验证** | `src/data/activity.js`、`counters.js`、`src/core/stats.js`、`trend.js` |
| **词库与词典** | 多格式词库/句库导入（自动取无扩展名文件名作可编辑默认名称）、去重、未学习/空词库直接删库及空词表加词引导 | 已实现 | 已通过（`importer.test.js` 31、`upgrade-0198.test.js` 4） | **已提交，待真机验证** | `src/core/importer.js`、`src/ui/importPage.js`、`src/ui/home.js`、`src/ui/wordlist.js`、`src/data/db.js` |
| | 离线词典导入、查询与词条自动补全（音标/释义/词性） | 已实现 | 已通过（`dict.test.js` 11） | **未验证** | `src/data/dict.js`、`src/core/dictParser.js`、`src/ui/dictSettings.js` |
| **句子与本地 NLP** | `wink-nlp` 分词、词性、词形还原、浅层句法解析与点击查词弹窗 | 已实现 | 已通过（`nlp.test.js` 14、`sentence-analysis.test.js` 12、`sentence.test.js` 7） | **未验证** | `src/nlp/*`、`src/core/sentenceAnalysis.js`、`src/ui/sentenceLookup.js` |
| **数据安全与备份** | IndexedDB `qibianci` v3 兼容升级与防抖/切后台强制落盘 | 已实现 | 已通过（`db-migration.test.js` 1、`db.test.js` 27） | **未验证** | `src/data/db.js` |
| | JSON 与 ZIP（含 TTS 音频）导出备份与恢复、密钥保护 | 已实现 | 已通过（`backup.test.js` 3、`upgrade-0199.test.js` 9） | **未验证** | `src/platform/backup.js`、`src/ui/settings.js` |
| | 坚果云 / 通用 WebDAV 每日自动全盘云备份（含发音、零密钥上云、默认流量可传、保留 30 次/自定义/永久、固定快照与一键回滚）及**离线词典单独上传/恢复** | 已实现 | 已通过核心逻辑/隔离/XML/清理/ZIP 与词典包往返单测（`upgrade-0199.test.js` 9、`upgrade-01910.test.js` 4） | `0.19.9` 已安装并配好坚果云，词典同步待真机实测 | `WebDavPlugin.java`、`src/platform/webdav.js`、`cloudBackup.js`、`src/data/dict.js`、`src/ui/cloudBackupPage.js` |
| **通知与触感** | 原生 `AlarmManager.setAlarmClock` 每日定时提醒引擎（秒清零、WakeLock、开机/升级/改时间重排、1 分钟锁屏测试、通知渠道设置直达） | 已实现 | 已通过时间格式化与原生/manifest 源码检查（`upgrade-01912.test.js` 5） | **已提交，待真机验证** | `ReminderScheduler.java`、`ReminderAlarmReceiver.java`、`ReminderBootReceiver.java`、`ReminderPlugin.java`、`src/platform/notifications.js` |
| | 设置页 9 大区块单开手风琴抽屉重构（默认收起、实时摘要、兼容玻璃主题） | 已实现 | 已通过源码与主题零紫泄漏检查（`upgrade-01912.test.js`、`upgrade-0196.test.js`） | **已提交，待真机验证** | `src/ui/settings.js`、`src/ui/ttsSettings.js`、`src/styles.css` |
| | 全局 LIFO 返回栈与系统侧边返回手势统一拦截（所有弹窗/确认框/AI 面板逐层关闭、父级路由回退、首页双击回桌面） | 已实现 | 已通过 LIFO/路由解析/源码集成单测（`upgrade-01913.test.js` 5） | **已提交，待真机验证** | `src/ui/backStack.js`、`src/ui/dom.js`、`src/ui/aiAssistant.js`、`src/main.js`、`src/ui/memoryCheck.js` |
| | 未分份单元难词直达与免计划复习；记忆检测默认仅勾当前词库+顶/底双开始按钮；新学第 2 遍错词优先乱序巩固+组内 `smartRepeat` 近距插入去重+防小词表切碎+内存进度同步 | 已实现 | 已通过纯算法与源码流程单测（`upgrade-01914.test.js` 9） | **已提交，待真机验证** | `src/core/studyOrder.js`、`src/ui/study.js`、`src/ui/home.js`、`src/ui/reviewList.js`、`src/ui/reviewPage.js`、`src/ui/wordlist.js`、`src/ui/memoryCheck.js` |
| | 分份弹窗「打乱词顺序」真洗牌开关（开启后 Fisher-Yates 重排 `track.words`，1 份也会打乱；关闭按原顺序切块） | 已实现 | 已通过算法与 IndexedDB 单测（`upgrade-01915.test.js` 5） | **已提交，待真机验证** | `src/core/split.js`、`src/data/db.js`、`src/ui/splitDialog.js` |
| | 自动发音/重置修复（清空记录/续学/撤回后正常自动读、`selfTest` 中→英选对自动读+上一题重读、切卡统一 `stopPlaying()`、速刷难词含未学词）、设置页秒开骨架渲染+`ttsCache` 轻量统计+按需加载、词表搜索防抖与分批渲染、首页趋势局部刷新 | 已实现 | 已通过单测与源码校验（`upgrade-01916.test.js` 10） | **已提交，待真机验证** | `src/ui/study.js`、`reviewPage.js`、`selfTest.js`、`quickbrush.js`、`settings.js`、`ttsSettings.js`、`ttsCache.js`、`dict.js`、`wordlist.js`、`home.js`、`db.js` |
| | 新拟态 Vol.2 底栏与 4 模式拖拽排序初版（已由 `0.19.18` 升级修复） | 已实现 | 已通过单测与纯函数/源码校验（`upgrade-01917.test.js` 6） | 已由 `0.19.17` 实测发现偏移/滚屏与玻璃质感问题并在 `0.19.18` 修复 | `src/ui/liquidGlass.js`、`src/ui/dragReorder.js`、`src/ui/home.js`、`src/data/db.js`、`src/styles.css` |
| | 词库拖拽 Portal 零偏移 + GPU `translate3d` + 非线性边缘自动滚动（`.sheet` 固定头尾与 `.sheet-content` 独立滚动区、去歪斜、安卓 `touchmove` 锁、防打断 FLIP）及 1:1 复刻酷安 WebGL 液态玻璃底栏（左右 16px 几乎通宽、真实毛玻璃透出、按住凸出大透镜、放大 `1.28×`/SDF 折射 `9px`/RGB 彩边 `1.6px`、果冻拉长过冲吸附、双态矢量图标零飘字、自动休眠与 CSS 降级） | 已实现 | 已通过单测、物理仿真与源码校验（`upgrade-01918.test.js` 5） | `0.19.18` 滑块实机已确认满意，拖拽待进一步反馈 | `src/ui/dragReorder.js`、`src/ui/liquidGlass.js`、`src/ui/home.js`、`src/styles.css` |
| | 底栏点另一侧标签零瞬移平滑滑行 + 首页「单词 / 句子」原生 ViewPager 双页常驻横向滑轨（与底栏共用同一根弹簧进度 1:1 同帧联动、独立趋势图作用域、支持主页直接左右横滑切页并保留左右边缘 `24px` 系统返回手势保护） | 已实现 | 已通过单测、物理仿真与源码校验（`upgrade-01919.test.js` 4） | **已提交，待真机验证** | `src/ui/liquidGlass.js`、`src/ui/home.js`、`src/styles.css` |
| | 难词本三阶过渡体系（`难词` → `观察中` 12h/72h/168h → `已毕业` + 拉回难词）、独立 5s 复测限时与 >70% 自动犹豫判定（`0.19.21` 删除手动犹豫按钮恢复清爽 3 按钮栏并精简顶部与底注） | 已实现 | 已通过（`upgrade-01920.test.js` 5、`upgrade-01921.test.js` 5） | **已完成单元测试与构建签名校验，待真机实测** | `src/data/hardMeta.js`、`src/core/memoryCheck.js`、`src/ui/memoryCheck.js`、`src/ui/wordlist.js`、`src/data/settings.js` |
| | 易混词防串系统（`0.19.21` 收紧自动匹配精度并默认上限 `2`、下划线高亮不断词、简化卡片/无易混词单按钮、双向绑定穿插；`0.19.22` 修复学习/复习页翻牌后点击发音与操作被吞 Bug） | 已实现 | 已通过（`upgrade-01920.test.js` 5、`upgrade-01921.test.js` 5、`upgrade-01922.test.js` 5） | **已完成单元测试与构建签名校验，待真机实测** | `src/data/confusables.js`、`src/ui/confusableSheet.js`、`src/ui/deckCard.js`、`src/ui/card.js`、`src/ui/study.js`、`src/ui/reviewPage.js` |
| | 固定搭配系统（方案 A + `0.19.23` 考试用法优先 + `0.19.24` **全 5 场景翻牌前纯英文主考搭配提示与独立开关**，隐藏中文、点读不翻牌、速刷接入背面搭配条与预取） | 已实现 | 已通过（`upgrade-01922.test.js` 5、`upgrade-01923.test.js` 5、`upgrade-01924.test.js` 5） | **已完成单元测试与构建签名校验，待真机实测** | `src/core/collocations.js`、`src/data/collocationsStore.js`、`src/ui/collocationSheet.js`、`src/data/settings.js`、`src/ui/card.js`、`src/ui/quickbrush.js`、`src/ui/memoryCheck.js`、`src/ui/selfTest.js`、`src/ui/settings.js` |
| | 审计加固（`0.19.24` B1–B4）：总难词本手动删除清理 `watching` 状态、单元重标重置过期状态、删词/删库清理孤儿词与 `markedReviewLog:*`、改词/自愈迁移关联 KV 键、导出弹窗注明不含离线词典、`main.js` 报错 `esc()` 转义 | 已实现 | 已通过（`upgrade-01924.test.js` 5） | **已完成单元测试与构建签名校验，待真机实测** | `src/data/db.js`、`src/ui/memoryCheck.js`、`src/ui/settings.js`、`src/main.js` |
| | 一键导出任意词库为 `<词库名字>.txt`（`0.19.25`：3 处入口、复用 `enrichWords()`、改后释义优先、双空格无损回导）及记忆检测单元列表置顶 `📕 难词本`（单选按 5s 难词复测、混选按 3s 统一检测） | 已实现 | 已通过（`upgrade-01925.test.js` 5） | **已完成单元测试与构建签名校验，待真机实测** | `src/platform/bankExport.js`、`src/ui/home.js`、`src/ui/wordlist.js`、`src/ui/dragReorder.js`、`src/core/memoryCheck.js`、`src/ui/memoryCheck.js` |
| | 词表双层紧凑布局（`原序 / A–Z`、隐藏重复标签、难词本 `×` 移出、删除移入编辑弹窗）+ `.mc-hard-row`/`.prow` 防挤压 + 重音拉丁字母全链路支持与启动无损自愈 `repairBrokenAccentedWords` | 已实现 | 已通过（`upgrade-01923.test.js` 5） | **已完成单元测试与构建签名校验，待真机实测** | `src/ui/wordlist.js`、`src/styles.css`、`src/core/importer.js`、`src/platform/speech.js`、`src/data/dict.js`、`src/data/db.js`、`src/main.js` |
| | 分份弹窗离线考频分配（专升本+四级+扩展词频表 + CSV `frq/freq/考频` 覆盖 + `freq-front` 高频在前 / `freq-even` 蛇形均分 / `sequential` 原序） | 已实现 | 已通过（`upgrade-01920.test.js` 5） | **已完成单元测试与构建签名校验，待真机实测** | `src/core/wordFrequency.js`、`src/core/split.js`、`src/core/importer.js`、`src/core/dictParser.js`、`src/data/db.js`、`src/ui/splitDialog.js` |
| | 自定义桌面图标（6 套 `<activity-alias>` 预设主图标 + 上传相册任意图片固定桌面快捷图标） | 已实现 | 已通过图标常量与 manifest 别名验证（`aapt2`） | **已提交，待真机验证** | `AppIconPlugin.java`、`AndroidManifest.xml`、`src/platform/appIcon.js` |
| | 全学习界面统一原生触感反馈（学习/复习/速刷/自测/记忆检测/底栏滑动）与 90ms 去重 | 已实现 | 已通过（`haptics.test.js` 3） | **已提交，待真机验证** | `src/platform/haptics.js` |
| **TTS 语音系统** | 在线语音（默认 `free`：`有道 → 百度翻译 → DictionaryAPI → Google`，US/UK 隔离缓存、`0.75x–1.35x` 实时变速复用缓存、音频魔数校验、长句分段、全场景 3 词预取、离线未缓存自动回退系统 TTS；`0.19.27` 已移除百度/腾讯付费密钥语音） | 已实现 | 已通过（`upgrade-01926.test.js` 8、`upgrade-01927.test.js` 5、`tts-provider.test.js` 4） | **已完成单元测试与构建签名校验，待真机实测** | `src/platform/tts/freeOnline.js`、`engine.js`、`src/data/settings.js`、`src/ui/ttsSettings.js`、`src/main.js` |
| | Android 系统 TTS（音色枚举、语速持久化修复） | 已实现（缺播完回调） | 已通过 JS 语速映射测试（`r11-tts-speed.test.js` 4） | **未验证** | `src/platform/tts/system.js`、`SystemTtsPlugin.java` |
| | TTS 批量预下载（并发 2、重试 3 次、配额熔断） | 已实现 | 部分覆盖（无真实网络/Android 实测） | **未验证** | `src/platform/tts/engine.js`、`src/platform/ttsBulk.js` |
| **本地 AI 模型管理** | 5 款 Qwen2.5 GGUF 模型目录与按模型独立参数配置 | 已实现 | 已通过（`r11-model-catalog.test.js` 8、`r11-2-backend.test.js` 13） | **未验证** | `MODEL_CATALOG/model-catalog.json`、`src/core/modelCatalog.js`、`src/data/modelSettings.js` |
| | 队列下载、Range 断点续传、暂停/取消、多文件原子提交 | 已实现 | 未覆盖（Java `ModelDownloadManager` 无单测） | **未验证** | `ModelDownloadManager.java`、`ModelManagerPlugin.java` |
| | 本地 GGUF 导入与加载前全量 SHA-256 校验（可取消） | 已实现 | 未覆盖（Java `ModelVerifier` 无单测） | **未验证** | `ModelVerifier.java`、`ModelManagerPlugin.java` |
| | 跨插件串行操作状态机（支持热切换防旧任务覆写） | 已实现（`READY` 时支持管理其他未加载模型） | 已通过 JUnit（`ModelOperationCoordinatorTest` 14） | 已通过（0.19.3 真机反馈正常） | `ModelOperationCoordinator.java`、`ModelOperationState.java` |
| **本地 AI 推理与助手** | AI 悬浮球（位置几何保护）、聊天面板、4 模式 Prompt 与历史管理 | 已实现 | 已通过（`r11-ai-prompt.test.js` 8、`r11-fab-geometry.test.js` 6、`r11-2-1-chat.test.js` 8、`r10.test.js` 3） | 已通过（0.19.3 真机反馈正常） | `src/ui/aiAssistant.js`、`aiFab.js`、`aiHistoryPage.js`、`src/core/aiPrompt.js` |
| | 检测进度实时存档（`memoryCheckDraft`、重启续测、首页角标、侧滑暂停防误触）与难词分组防误判（最低 `20` 词/组、默认 `30`、`lastCheckedAt` 轮转、收尾 `6` 张干扰垫词） | 已实现 | 已通过（`upgrade-01927.test.js` 5） | **已完成单元测试与构建签名校验，待真机实测** | `src/core/memoryCheck.js`、`src/data/hardMeta.js`、`src/data/db.js`、`src/ui/memoryCheck.js`、`src/ui/home.js` |
| | CPU / GPU(Vulkan) / 自动 三模式决策与执行（`0.19.27` 已移除从未成功的 `CPU+GPU 混合` 模式） | 已实现 | 已通过（`r11-2-backend.test.js` 13、`r11-2-1-chat.test.js` 8） | CPU/GPU/自动正常（0.19.3 实测） | `backendPolicy.js`、`LocalLlmPlugin.java`、`qibianci_llm.cpp` |
| | C++ 显式 CPU 设备隔离、按 `n_batch` 分块 prefill、显存预检、warmup 与 CPU 回退 | 已实现 | 未真机运行（依赖 Android NDK + 真机 Vulkan 驱动） | **未验证** | `android/app/src/main/cpp/qibianci_llm.cpp` |
| **诊断与排障** | 三端环形日志（JS 1500 / Java 300 / C++ 500）、19 细分原生错误码、导出系统分享 | 已实现（0.19.3 修复 JSON 截断、`system_clock` 与导出分享临时文件清理） | 已通过（`r11-2-2-diagnostics.test.js` 10、`ModelErrorCodesTest` 3） | **未验证** | `src/data/diagnosticLog.js`、`src/ui/diagnosticsPage.js`、`ModelErrorCodes.java` |

---

## 二、未实现或有意不做的功能清单

1. **Adreno OpenCL 推理后端**：未集成（`llama.cpp` 1.1.0 无可用 Adreno OpenCL 方案，仅交付 CPU 与 Vulkan）。
2. **`VkPhysicalDeviceDriverProperties` 驱动名/版本号解析**：未实现，界面如实不显示虚构驱动版本（参见 `docs/handoff/CURRENT_ISSUES.md:41`）。
3. **云端账号体系与多端自动同步**：本项目定位为单机离线 APP，数据同步依赖手动 JSON/ZIP 备份恢复。
4. **32 位 ABI（`armeabi-v7a`）支持**：仅构建 `arm64-v8a`（`android/app/build.gradle:44`）。
5. **TTS 缓存自动容量淘汰（LRU/上限清理）**：`src/data/ttsCache.js` 仅支持人工在设置页清理，无自动上限管理。
6. **Android 系统 TTS 播完回调等待**：`SystemTtsPlugin.java:224-235` 未绑定 `UtteranceProgressListener`，入队即返回。
7. **正式 Release Keystore 签名与混淆压缩配置**：`android/app/build.gradle:67-70` 中 `release` 构建类型目前未配置独立正式签名及 R8 混淆压缩。
8. **真机自动化 UI 回归**：`scripts/smoke*.mjs` 为浏览器端 Playwright 冒烟脚本，无 Android 真机 Espresso/UIAutomator 实测覆盖。
