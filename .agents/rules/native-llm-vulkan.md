# Native LLM / Vulkan 规则

## 架构约束

- 推理实现：llama.cpp 1.1.0（ggml 1.1.1），源码位于 `third_party/llama.cpp`，禁止替换为预编译旧库。
- JNI 文件：`android/app/src/main/cpp/qibianci_llm.cpp`。
- 模型格式：GGUF；模型清单 `android/app/src/main/assets/model-catalog.json`。
- 禁止引入第二套推理框架或未经真机验证的 GPU 后端。

## 设备与后端

- CPU 模式：`llama_model_params.devices = {CPU, NULL}`，`n_gpu_layers = 0`。
- GPU 模式：`{GPU, CPU, NULL}`，层数 = 模型层数。
- 混合：`{GPU, CPU, NULL}`，层数 `1..nLayers-1`。
- **禁止让 `devices` 保持 NULL**：会使用所有设备并连带初始化 Vulkan，Vulkan 失败会拖垮 CPU。
- 模型层数必须从 GGUF `llama.block_count` 读取，GPU 层数截断到合法范围。

## 推理流程

- prefill 按真实 `n_batch` 分块，单块最大 512；GPU 模式 `n_ubatch ≤ 128`。
- 采样器：penalties → top_k → top_p → temp → dist；初始化失败返回 `SAMPLER_INIT_FAILED`。
- 生成前清空 memory/KV（`llama_memory_clear`），避免上下文污染。
- 首 token 超时与空闲超时必须可停止 native 生成，不得让 UI 永久等待。

## 错误与日志

- 每个失败点必须设置 `stage`、`code`、`detail`；禁止统一返回 `INTERNAL`。
- 错误码与 Java `ModelErrorCodes` 严格同步，禁止单方面改值。
- `std::bad_alloc` → `OUT_OF_MEMORY`；JNI 异常 → `JNI_EXCEPTION` 并 Clear。
- `GGML_ABORT`/SIGSEGV 是进程级中止，不得声称能转成 Java 异常；需 logcat/tombstone。
- 默认日志不记录聊天正文、系统 Prompt 全文、密钥。

## Vulkan

- 默认 `GGML_VULKAN=ON`；失败必须回退 CPU 并记录真实原因。
- Windows 构建需要 Zig 生成 shader；NDK glslc 扩展不支持时只告警，不伪造启用。
- 不得虚构 GPU 加速、tok/s、首 token 时间；未真机验证时明确标注。

## 资源生命周期

- load / unload / generate 必须由 `ModelOperationCoordinator` 串行化。
- 卸载顺序：停止生成 → 释放 sampler → 释放 context → 释放 model → 清空指针。
- 禁止重复释放、悬空指针、在生成线程外释放 context。
