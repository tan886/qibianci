# 诊断资料说明

本目录存放与聊天故障、Native/Vulkan、模型加载相关的诊断资料，供 Antigravity 接手后排查。

## 文件

| 文件 | 内容 |
|---|---|
| `R11.2.2修复报告.md` | 四模式聊天故障根因、设备隔离、prefill 分块、错误码细分、日志系统、错误传播链 |
| `R11.2已知问题与未验证清单.md` | Vulkan/GPU、四模式、热切换、性能温度的未验证项 |
| `已知问题.md` | 早期版本遗留问题记录 |

## APP 内日志系统（首要排查入口）

- 入口：设置 → AI 英语助手 → 诊断与错误日志；模型中心 → 诊断当前模型。
- 可查看：设备/Android/SDK/ABI、内存、模型与状态、请求模式、实际后端、Vulkan 编译/API、GPU 设备、offload 层数、Context/线程/Batch、GPU 回退原因、最近错误 code/stage/detail。
- 可操作：查看完整日志、复制、导出 TXT（系统分享）、清除（二次确认，只删日志）、重新测试（固定 Prompt 32 token）。
- 持久化：JS 1500 条 / 约 1.5MB；Java 300 条；C++ 500 条；重启后仍可查看。

## 日志字段

`timestamp / level / tag / operationId / requestId / modelId / backendMode / actualBackend / stage / code / message / details`

级别：DEBUG / INFO / WARN / ERROR / FATAL。

## 错误码（Java 与 C++ 必须一致）

| 字符串码 | Native 值 | 含义 |
|---|---:|---|
| MODEL_NOT_LOADED | -11 | 未加载模型 |
| MODEL_LOAD_FAILED | -3 | 模型加载失败 |
| OUT_OF_MEMORY | -13 | 内存不足 |
| CONTEXT_INIT_FAILED | -4 | Context 初始化失败 |
| VULKAN_INIT_FAILED | -14 | Vulkan 初始化失败 |
| GPU_OFFLOAD_FAILED | -15 | GPU offload 失败 |
| SAMPLER_INIT_FAILED | -16 | 采样器初始化失败 |
| PROMPT_TOKENIZE_FAILED | -6 | Prompt 分词失败 |
| PROMPT_TOO_LONG | -7 | Prompt 超出上下文 |
| PREFILL_DECODE_FAILED | -8 | prefill decode 失败 |
| GENERATION_DECODE_FAILED | -9 | 生成 decode 失败 |
| JNI_EXCEPTION | -17 | JNI 异常 |
| INVALID_ARGUMENT | -18 | 参数非法 |
| GEN_CANCELLED | -10 | 生成被取消 |
| GEN_TIMEOUT | 前端 | 首 token/空闲超时 |
| INTERNAL_UNKNOWN | -19 | 未知内部错误 |

## 隐私检查

本轮迁移对 `DIAGNOSTICS/` 内容做了人工检查：

- 未发现 API Key、Secret Key、账号密码、个人访问 Token。
- 未发现完整聊天正文或系统 Prompt 全文。
- 报告中的 `e.what()` 位置为待真机填充，未伪造具体驱动报错。

如需把真机导出的日志放入本目录，请先确认不含密钥与个人聊天内容，再删除或脱敏。

## 复现与定位建议

1. 安装最新版本 APK（当前为仓外 `qibianci-android-github-artifacts/apk/qibianci-r11.2.6.apk`，历史版本见 `RELEASES/README.md`）。
2. 打开诊断页，确认 `state`、`backend`、`gpuFallbackReason`。
3. 依次测试 CPU / GPU / 自动 / 混合，记录 `lastErrorDetail`。
4. 有 USB 调试时：`adb logcat -s QibianciLlama LocalLlm`。
5. 进程级中止查 tombstone；不要把它当普通 Java 异常处理。
