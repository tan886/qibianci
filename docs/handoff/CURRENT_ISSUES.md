# 当前问题与未验证清单

以下内容按“源码/自动化已确认”和“必须在真机验证”分开记录。不要合并陈述。

## 一、阻塞级：真机结论缺失

R11.2.2 的代码修复已落地，但当前环境没有 OnePlus Ace 5、没有模拟器、没有 USB 设备，以下全部**未验证**：

- CPU 模式真实聊天与完整回答
- GPU（Vulkan）模式真实聊天
- 自动模式选择结果与实际后端一致
- CPU+GPU 混合模式真实聊天
- 切换模型/模式后继续聊天
- 停止生成、首 token 超时、日志导出系统分享
- 连续切换 20 次不崩溃、不泄漏
- 7B 加载与 30 分钟稳定性/内存/温度

结论边界：不能宣称“聊天已恢复”“Vulkan 已可用”。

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

- 当前工作区**没有 Git 仓库**，也没有可用的 `git` 可执行文件；无法生成真实 commit/branch/tag 或 bundle。迁移包中 `GIT_BACKUP/` 只记录事实与源码快照校验，不伪造历史。
- 本地仅有 R11 系列 APK（0.18.1、0.19.0、0.19.1、0.19.2）；**R9/R10 APK 不在当前工作区**，迁移包不提供，也不伪造。
- `third_party/llama.cpp` 未携带 `.git`，只能确认 CMake 版本号 1.1.0，无法确认具体上游 commit。
- 原 R10 完整源码快照存在于工作区 `audit/r10/qibianci-r10-source`，未复制进 PROJECT（避免与最新 llama.cpp 重复约 40MB）；需要时从原工作区取用。

## 六、文档冲突记录

- `docs/history/` 中旧版本报告可能写“测试全通过/已修复”，但当时未包含 R11.2.2 的四模式修复，不能当作当前结论。
- `R11.2已知问题与未验证清单.md` 记录前端 30 文件/260 用例；当前实测为 32 文件/277 用例（新增 R11.2.2 套件）。以当前实测为准。
- `R11.2.2修复报告.md` 记录 JUnit 13 用例通过；本轮迁移未重新跑 Gradle 单测，只跑了前端测试与构建。
