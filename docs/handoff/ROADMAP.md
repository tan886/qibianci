# 后续路线图

本路线图只列与当前真实状态一致的目标，不把计划当已实现。

## P0：真机验收（最高优先级）

1. 在 OnePlus Ace 5（Android 15，Adreno 750）安装 `RELEASES/qibianci-r11.2.2.apk`。
2. 打开「设置 → AI 英语助手 → 诊断与错误日志」，记录设备、后端、Vulkan 编译/API、GPU 层数、回退原因。
3. 分别用 CPU / GPU / 自动 / 混合发送固定问题，记录：
   - 是否返回完整回答；
   - 首 token 延迟、tok/s；
   - 实际后端与层数；
   - 失败时的 `stage/code/detail`。
4. 导出诊断日志，回填 `PROJECT/docs/handoff/PROJECT_STATUS.md` 与 `PROJECT/R11.2.2修复报告.md` 的真机章节。

验收标准：至少 CPU 模式能稳定聊天；其余模式能聊天或明确回退且不闪退。

## P1：Vulkan 根因定位

- 依据真机导出的 `VULKAN_INIT_FAILED / GPU_OFFLOAD_FAILED` 详情，定位是设备创建、内存分配、shader 还是驱动限制。
- 对比纯 CPU 包（`-PqibianciCpuOnly`）与 Vulkan 包，确认回退路径不受 Vulkan 影响。
- 若 Adreno 750 驱动存在确定性缺陷，明确记录支持边界，不虚构加速效果。

## P1：稳定性与热切换

- 连续切换模型/模式 20 次，每次立即发送问题。
- 生成中停止后切换、切换中取消加载、切换失败后再加载。
- 30 分钟连续运行，记录内存、温度、句柄。
- 确保 `ModelOperationCoordinator` 状态机不出现卡死或旧 operationId 污染。

## P2：性能与内存

- 各模型 × 各模式的加载耗时、首 token、prompt/decode tok/s。
- 7B 在 12GB 设备的真实可用内存与低上下文（512/1024）效果。
- 评估是否需要逐 tensor 的 GPU 缓冲统计（当前只有 offload 层数 + warmup 证明）。

## P2：模型与诊断体验

- 诊断页增加驱动属性（需确认 Vulkan 扩展可用后再加）。
- 日志导出体验：文件命名、分享目标、大小提示已实现，待真机确认。
- 模型下载断点/队列在弱网下的表现。

## P3：学习与内容功能

- 在保护七遍算法与数据结构的前提下，改进学习/复习交互。
- 词典导入格式兼容与查询体验。
- TTS 提供方容错与缓存命中率。

## 明确不做

- 不重新生成一个空白工程替换现有项目。
- 不删除或重写七遍复习算法。
- 不为了“看起来快”虚构 tok/s 或 Vulkan 加速结论。
- 不启用未验证的第二套 GPU 后端（如 OpenCL）来掩盖 Vulkan 问题。
