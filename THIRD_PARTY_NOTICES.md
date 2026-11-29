# 第三方组件与许可证

本工程新增的离线 NLP 组件均通过 npm 随源码安装，并随前端构建产物打包进 APK。

## wink-nlp 2.4.0

- 用途：分词、词性标注、词形还原、命名实体等基础 NLP。
- 许可证：MIT。
- 来源：https://github.com/winkjs/wink-nlp
- 版权：Copyright (c) 2017-25 GRAYPE Systems Private Limited

```text
The MIT License

Copyright (c) 2017-25  GRAYPE Systems Private Limited

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## wink-eng-lite-web-model 1.8.1

- 用途：winkNLP 的英语轻量 Web 模型（词性、原型、词形等数据）。
- 许可证：MIT。
- 来源：https://github.com/winkjs/wink-eng-lite-web-model
- 版权：Copyright (c) 2017-20 GRAYPE Systems Private Limited

```text
The MIT License

Copyright (c) 2017-20  GRAYPE Systems Private Limited

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

---

## R10 新增：llama.cpp

- 项目：ggml-org/llama.cpp
- 用途：Android 端 GGUF 大模型推理引擎（静态链接进 `libqibianci_llm.so`）
- 源码：`third_party/llama.cpp/`
- 许可证：MIT
- 版权：Copyright (c) 2023-2026 The ggml authors
- 完整许可证文本见 `third_party/llama.cpp/LICENSE`。

## R10 新增：Qwen2.5-7B-Instruct GGUF

- 原始模型：Qwen/Qwen2.5-7B-Instruct
- 许可证：Apache License 2.0
- GGUF 转换仓库：bartowski/Qwen2.5-7B-Instruct-GGUF
- 固定 revision：8911e8a47f92bac19d6f5c64a2e2095bd2f7d031
- 文件：Qwen2.5-7B-Instruct-Q4_K_M.gguf
- SHA-256：65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423
- 模型不打包进 APK，由用户下载或导入，许可证文本随模型仓库提供。
- Apache-2.0：https://www.apache.org/licenses/LICENSE-2.0
