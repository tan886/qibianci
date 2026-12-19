# 当前问题与未验证清单

以下内容按“源码/自动化已确认”和“必须在真机验证”分开记录。不要合并陈述。

## 一、真机验证边界与 `0.19.3` 实测反馈

- **`0.19.3 (vc23)` 真机结果**：用户已在 OnePlus Ace 5 上完成常规背词与 CPU / GPU / 自动模式测试；**CPU+GPU 混合推理模式在当前设备已知存在兼容性报错**，已暂搁置。
- **`0.19.14 (vc34)` 新增改动待验证**：修复未分份/未开始学习单元难词本直达与免计划复习、记忆检测默认仅勾当前词库与顶/底双「开始检测」按钮、新学第 2 遍记忆科学化升级（错词/模糊优先+组内乱序打破首尾回声+防小词表切碎+`smartRepeat` 组内近距插入去重+内存进度同步）；`0.19.13` 全局侧边返回手势、`0.19.12` 原生 `AlarmClock` 提醒引擎与设置页抽屉、`0.19.11` 难词本双向同步等均已完成单测与 APK 打包，**尚待真机安装实测**（注：`0.19.9` 已通过手机 Via 浏览器覆盖安装并完成坚果云配置）。
  - Liquid Glass 双主题、动态环境光与透明拖动底栏（`src/ui/liquidGlass.js`）真机 WebView 渲染与触摸滑动手感；
  - 首页切换词库弹窗、总进度显示、8 套主题配色与合并词库实机表现；
  - 每日 20:00 通知、三端 TTS（含系统 TTS 缺乏播完回调的已知限制）、同签名覆盖升级数据连续性。

> 详细与实时清单请以根目录 **[KNOWN_ISSUES.md](../../KNOWN_ISSUES.md)** 为准。

## 二、Vulkan 具体失败原因未知

- 已知：设备枚举成功只证明 instance 与物理设备可见；真正失败发生在模型/上下文创建、缓冲区分配或 warmup。
- R11.2.2 已保存 `e.what()`、阶段、设备列表、显存预检、warmup 结果，可在 APP「诊断与错误日志」查看。
- 仍缺：Adreno 750 驱动返回的具体 `vk::SystemError` 文本；需要真机导出日志后定位。

## 三、构建环境限制

- Windows 构建 Vulkan 时需要主机 C++ 编译器；当前方案是 `pip install ziglang`，CMake 自动生成 host toolchain。
- NDK 29 自带 glslc 不支持 cooperative_matrix、integer_dot_product、bfloat16、fp8 等扩展；配置阶段会告警并跳过对应着色器，基础 Vulkan 路径仍可编译。
- Gradle `testDebugUnitTest` 在本机曾出现 Gradle test worker `ClassNotFoundException`（连模板测试也失败），历史做法是用 `java -cp ... org.junit.runner.JUnitCore` 直跑；这是环境问题，不是测试代码问题。

## 四、运行限制

- API 24/25：`.so` 链接的是较高 API 的 Vulkan 存根，旧设备可能 `System.loadLibrary` 失败；APP 其余功能可用，本地 LLM 不可用。目标设备 Android 15 不受影响。
- 7B 保留约 7.0 GiB 可用内存安全线；不足时明确拒绝，不强行加载。
- 自动模式首次没有该模型实测记录时只能按规则猜测，界面标记“未验证”；完成一次真机性能测试后才依据实测 tok/s。
- 性能测试固定 48 token，CPU 下可能数十秒到数分钟，属真实推理耗时。
- 每次加载完整 SHA-256，3B/7B 校验耗时较长（可取消）。
- OpenCL 未集成：llama.cpp 1.1.0 无可用 Adreno OpenCL 后端，当前只交付 Vulkan。
- GPU 实际层数是 llama.cpp 接受的 offload 层数，并经 warmup 证明可执行；不是逐 tensor 统计。
- 未解析 `VkPhysicalDeviceDriverProperties` 的驱动名称/版本，界面不伪造该字段。

## 五、工程与交付

- **Git 与 GitHub 状态（已于 2026-12-10 起初始化并持续同步）**：当前工作区已建立独立 Git 仓库，托管于 `https://github.com/tan886/qibianci.git`（分支 `main`，仓库 **Private**），`0.19.2 → 0.19.6` 历次变更均已可逐提交追溯。
- **外部 APK 与历史备份**：仓外 `qibianci-android-github-artifacts/apk/` 存放 `0.18.1` 至 `0.19.6` 全部 8 个 R11 系列 APK；R9/R10 APK（`D:\Downloads\七遍词\`）留在外部归档，不进 Git 仓库。
- `third_party/llama.cpp` 未携带 `.git`，只能确认 CMake 版本号 `1.1.0` / `ggml 1.1.1`，无法确认具体上游 commit。

## 六、文档冲突记录

- **历史版本与最新基线对照**：`docs/history/` 下快照保留各自历史版本原文；活跃根目录文档与本 `docs/handoff/` 已同步至 **`0.19.7 / vc27`**（Vitest `36 / 302`、JUnit `17`、8 套主题），全部文档口径核查见 `DOCUMENTATION_AUDIT.md`。
