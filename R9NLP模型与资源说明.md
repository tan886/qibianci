# R9 NLP 模型与资源说明

## 1. 依赖与许可证

| 组件 | 版本 | 体积（npm 解包） | 许可证 | 商业使用 |
|---|---|---|---|---|
| `wink-nlp` | 2.4.0 | 约 0.66 MB | MIT | 允许 |
| `wink-eng-lite-web-model` | 1.8.1 | 约 3.83 MB | MIT | 允许 |

版权与完整 MIT 文本见工程根目录 `THIRD_PARTY_NOTICES.md`。

## 2. 资源在哪里

- 源码依赖：`node_modules/wink-nlp/`、`node_modules/wink-eng-lite-web-model/`（不进入源码 ZIP，由 `npm ci` 恢复）。
- 生产构建：Vite 将模型拆成独立 chunk，本次构建输出在：
  - `dist/assets/model-CkzfYMNc.js`（3,807.42 KB，gzip 1,023.39 KB）
  - `dist/assets/wink-nlp-DH08uPNe.js`（37.79 KB）
- Android 资源：`npx cap sync android` 后复制到：
  - `android/app/src/main/assets/public/assets/model-CkzfYMNc.js`
  - `android/app/src/main/assets/public/assets/wink-nlp-DH08uPNe.js`
- Capacitor 通过本地 WebView 服务读取上述资源，不访问外网。

## 3. 加载方式

- APP 首页不加载模型。
- 用户第一次点击句子单词或“整句分析”时，`src/nlp/engine.js` 使用动态 `import()` 加载 winkNLP 和模型。
- 加载完成后单例复用；同一句分析结果进入内存 LRU（最多 160 句）。
- 不读取开发电脑路径，不依赖 `local.properties`，不依赖 Node 文件系统。

## 4. 离线保证

- 模型作为普通 JS 模块打包进 APK，安装后即可用。
- 首次使用不下载模型，不需要登录、API Key 或网络。
- 已执行断网冒烟：拦截并拒绝所有非 localhost 请求后，逐词解析、整句分析、词形和词典查询仍正常。
- 句子、词库、学习记录不会上传。

## 5. 体积与性能

- 模型 chunk 约 3.81 MB，gzip 约 1.02 MB；R9 APK 为 5,692,702 字节，比 R8 APK（4,439,111 字节）增加约 1.25 MB。
- 模型只在首次分析时解析，不阻塞首页、导入、学习和复习页面。
- 单句分析在当前 Chromium 环境为毫秒级；安卓真机 WebView 首次解析耗时、内存占用和低端机表现仍需真机验证。
- 未引入 WASM、原生库或大型神经网络模型，避免 APK 无意义膨胀。
