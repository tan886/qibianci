# 模型清单（来源：android/app/src/main/assets/model-catalog.json，catalogVersion 1，2026-11-29）

模型文件不随迁移包提供（体积 0.5–4.7GB）。APP 内模型中心会按固定 revision 与官方 SHA-256 校验后加载。

下载地址规则：`https://hf-mirror.com/<repo>/resolve/<revision>/<fileName>`。

## 1. Qwen2.5-0.5B-Instruct（`qwen2.5-0.5b-instruct`）

- 参数/量化：0.5B / Q4_K_M，GGUF，qwen2
- 仓库：`Qwen/Qwen2.5-0.5B-Instruct-GGUF`
- revision：`9217f5db79a29953eb74d5343926648285ec7e67`
- 文件：`qwen2.5-0.5b-instruct-q4_k_m.gguf`，491,400,032 B
- SHA-256：`74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db`
- 许可证：Apache-2.0；nLayers 24；建议可用内存 ≥ 1.17 GiB
- CPU/GPU：均支持；已验证设备：无（真机未验证）

## 2. Qwen2.5-1.5B-Instruct（`qwen2.5-1.5b-instruct`，默认）

- 参数/量化：1.5B / Q4_K_M，GGUF，qwen2
- 仓库：`Qwen/Qwen2.5-1.5B-Instruct-GGUF`
- revision：`91cad51170dc346986eccefdc2dd33a9da36ead9`
- 文件：`qwen2.5-1.5b-instruct-q4_k_m.gguf`，1,117,320,736 B
- SHA-256：`6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e`
- 许可证：Apache-2.0；nLayers 28；建议可用内存 ≥ 2.25 GiB
- CPU/GPU：均支持；已验证设备：无

## 3. Qwen2.5-3B-Instruct（`qwen2.5-3b-instruct`）

- 参数/量化：3B / Q4_K_M，GGUF，qwen2
- 仓库：`Qwen/Qwen2.5-3B-Instruct-GGUF`
- revision：`7dabda4d13d513e3e842b20f0d435c732f172cbe`
- 文件：`qwen2.5-3b-instruct-q4_k_m.gguf`，2,104,932,768 B
- SHA-256：`626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d`
- 许可证：Apache-2.0；nLayers 36；建议可用内存 ≥ 3.75 GiB
- CPU/GPU：均支持；已验证设备：无

## 4. Qwen2.5-7B-Instruct（`qwen2.5-7b-instruct`，官方两段式）

- 参数/量化：7B / Q4_K_M，GGUF，qwen2
- 仓库：`Qwen/Qwen2.5-7B-Instruct-GGUF`
- revision：`bb5d59e06d9551d752d08b292a50eb208b07ab1f`
- 文件 1：`qwen2.5-7b-instruct-q4_k_m-00001-of-00002.gguf`，3,993,201,344 B
  SHA-256：`dfce12e3862a5283ccfb88221b48480e58745165de856439950d0f22590580db`
- 文件 2：`qwen2.5-7b-instruct-q4_k_m-00002-of-00002.gguf`，689,872,288 B
  SHA-256：`539cf93f78e887edea1c04e2d7d8cdaca9d01dae9c9025bcb8accbe29df3d72a`
- 合计：4,683,073,632 B；许可证：Apache-2.0；nLayers 28；建议可用内存 ≥ 7.0 GiB
- CPU/GPU：均支持；已验证设备：无；注意：两段必须放在同一目录

## 5. Qwen2.5-7B-Instruct R10 兼容包（`qwen2.5-7b-instruct-legacy`）

- 参数/量化：7B / Q4_K_M，GGUF，qwen2
- 仓库：`bartowski/Qwen2.5-7B-Instruct-GGUF`（第三方量化，非 Qwen 官方）
- revision：`8911e8a47f92bac19d6f5c64a2e2095bd2f7d031`
- 文件：`Qwen2.5-7B-Instruct-Q4_K_M.gguf`，4,683,074,240 B
- SHA-256：`65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423`
- 许可证：Apache-2.0；nLayers 28；建议可用内存 ≥ 7.0 GiB
- 用途：R10 已下载单文件用户的升级兼容；界面单独标注来源

## 通用说明

- 所有 `revision` 为固定 commit，避免 `main` 漂移。
- `recommended` 默认：contextSize 2048、threads 4（3B/7B 为 6）、maxTokens 512、gpuLayers 0。
- GPU 支持为代码能力声明，**不代表已在任何真机验证**。
- 不要编造未列出的下载链接或哈希；如需新增模型，先查官方 LFS 元数据并写入 `model-catalog.json`，再补 `tests/r11-model-catalog.test.js`。
