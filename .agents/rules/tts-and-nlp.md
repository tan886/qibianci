# TTS 与 NLP 规则

## TTS

- 统一入口：`src/platform/tts/engine.js`。
- 提供方：`baidu.js`（百度智能云）、`tencent.js`（腾讯云）、`system.js`（Android 系统 TTS，对应 `SystemTtsPlugin.java`）。
- 选择与回退顺序由 `engine.js` 决定；修改时必须保持“失败可见”，不得静默失败。
- 音频缓存：IndexedDB `tts` store；缓存键必须包含文本、提供方、音色、语速、音量、语言、格式。
- 密钥只存在本机（用户设置页填写），源码中不得出现 API Key/Secret。
- 不得把密钥写入日志、导出文件或迁移包。

## NLP

- 引擎：`wink-nlp` + `wink-eng-lite-web-model`，封装在 `src/nlp/`。
- 能力：分词、词性、词形还原、句子解析、语境解析。
- 词典：`src/data/dict.js`、`src/core/dictParser.js`，数据存 `dict` store。
- 修改词形/词性规则必须补 `tests/nlp.test.js` 或相关用例，避免影响句子分析与查词。

## 交互约束

- 自动朗读与手动朗读的触发条件不得随意改变（历史版本出现过自动朗读回归）。
- 语速/音调设置必须持久化，切换提供方后不得被重置。
- TTS 失败要有用户可见提示，并提供重试路径。
