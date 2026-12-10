# R9 离线 NLP 技术选型说明

本轮任务书编号为「R6 NLP 升级」，但工作区实际基线已是 R8（0.15.0 / versionCode 15）。为避免 versionCode 回退导致无法覆盖安装和 IndexedDB 数据丢失，本轮按 **R9 / 0.16.0 / versionCode 16** 交付，功能范围对应任务书全部要求。

## 1. 候选方案对比

| 方案 | 分词 | 词性 | 词形还原 | 依存句法 | 浏览器/WebView | 模型体积 | 许可证 | 结论 |
|---|---|---|---|---|---|---|---|---|
| **winkNLP 2.4.0 + wink-eng-lite-web-model 1.8.1** | 支持 | 支持 | 支持 | **不提供** | 纯 JS，支持浏览器 | 核心约 0.66MB，模型约 3.8MB（未压缩） | MIT | **采用** |
| compromise | 支持 | 支持（规则式） | 支持 conjugation | 不提供 | 纯 JS | 约 1MB 级 | MIT | 未采用：词性为规则式，整体精度低于 wink 的英语模型 |
| spaCy + 英语模型 | 支持 | 支持 | 支持 | 支持 | Python 原生，WebView 不可直接运行；需 WASM/服务端 | 数十 MB 到数百 MB | MIT | 未采用：不符合纯前端 Capacitor 架构，体积和移植成本过高 |
| nlp.js（axa-group） | 支持 | 支持 | 有限 | 不提供 | Node/浏览器 | 中等 | MIT | 未采用：英语 POS/lemma 生态不如 wink 专注 |

> 关键结论：**winkNLP 不提供依存句法分析**。本项目的依存/句法结构由自研规则浅层解析器完成，界面会明确标注“规则浅层句法分析”，不把规则推断伪装成统计依存分析。

## 2. 最终架构

```text
NLP Engine（src/nlp/）
├── tokenizer.js  界面分词：保留原句空格/标点/大小写，生成 wordIndex 与字符位置
├── engine.js     winkNLP 加载、整句分析、LRU 缓存、缓存失效
├── pos.js        wink POS → 内部词性映射；物主限定词、动名词、there、比较级等语境修正
├── morphology.js 不规则动词/名词/形容词表；受控规则生成词形变化；判断当前词形
├── parser.js     规则浅层句法：主谓/主系表/主谓宾/双宾/宾补、从句、非谓语、介词短语、时态、语态
└── resolve.js    词典精确匹配、原型可靠性、语境释义、词性/原型/词典来源、置信度
```

### 2.1 winkNLP 实际能力

- Tokenization：支持，且提供 token 类型、前导空格。
- POS Tagging：支持，输出 Universal Dependencies 风格标签（NOUN/VERB/AUX/ADJ/ADV/PRON/DET/ADP/SCONJ 等）。
- Lemmatization：支持，实测 father→father、told→tell、taller→tall、bought→buy、children→child、leaves→leaf/leave（按上下文）、saw→see/saw（按上下文）。
- Sentence Boundary / NER：支持，但本功能未依赖。
- Dependency Parsing：**不支持**，由 `parser.js` 规则补充。

### 2.2 规则补充的能力

- 中文词性标签、句子成分标签。
- 五种基本句型：SV、SVC、SVO、SVOO、SVOC。
- 被动语态、常见时态（一般现在/过去/将来、进行、完成、情态）。
- 定语从句、宾语从句、状语从句的边界和角色。
- 不定式、动名词、现在分词、过去分词的角色。
- 介词短语、并列连词。
- 物主限定词、代词宾格、功能词说明。

## 3. 模型与资源

- 依赖：`wink-nlp@2.4.0`、`wink-eng-lite-web-model@1.8.1`。
- 体积：npm 解包约 0.66MB + 3.8MB；Vite 生产构建输出 `wink-nlp-DH08uPNe.js` 约 37.8KB、`model-CkzfYMNc.js` 约 3.81MB（gzip 约 1.02MB）。
- 打包方式：两个包都在 `dependencies` 中，模型作为 JS 模块随 APK 的 `assets/public/assets/model-*.js` 一起打包；**不联网下载、不读取开发机路径**。
- 许可证：均为 MIT，允许商业使用；版权与完整 MIT 文本见 `THIRD_PARTY_NOTICES.md`。
- 隐私：分析全部在 WebView 本地完成，不上传句子、词库或学习记录。

## 4. 离线与 WebView 兼容性

- 实现只使用纯 JavaScript 与 ES Modules，没有 WASM、原生插件或 Node 文件系统 API。
- `engine.js` 使用动态 `import()` 加载 winkNLP 和模型，Vite 会拆成同目录本地 chunk；Capacitor 通过本地 WebView 服务加载，不需要网络。
- 已在 Chromium 中通过“拦截并拒绝所有非 localhost 请求”的断网冒烟：逐词解析、整句分析、词形和词典查询均正常。
- 安卓真机 WebView 的动态 import、内存和首次加载耗时仍列为待真机验证项，未声称已验证。

## 5. 可靠性边界

1. winkNLP 的词性和原型是统计模型输出，不是 100% 正确；生僻词、专有名词、口语缩写可能出错。
2. 规则句法分析只做浅层结构，不构建完整依存树；复杂嵌套从句、省略、倒装、分裂句、短语动词可能只给出保守结果。
3. 词形规则候选必须能在离线词典或内置不规则表中验证；否则显示“原型暂无法确定”，不编造。
4. 词典只做精确匹配，不做模糊匹配、不删除词尾后查询相似词；`father` 不会命中 `fathom`。
5. 多义词按词性 + 句子成分 + 词形选择；无法确定时保留多个候选并标注来源。
6. 功能词（the/of/to/is 等）可能没有独立词典释义，界面会给出语法说明而不是伪造释义。
