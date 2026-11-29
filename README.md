# 七遍词 · R10 完整源码工程（本地 7B AI + 原生系统语音）

这是「七遍词」Android APP 在 R9 基础上完成 R10 升级的完整工程：新增 Android 原生 TextToSpeech（`system` 语音服务商）、llama.cpp + Qwen2.5-7B-Instruct GGUF 本地推理、模型下载/导入/校验管理、悬浮 AI 英语助手，并与 R9 的 winkNLP、词典、规则句法解析协同教学。包含前端源码、Capacitor 配置、Android Studio 原生工程、C++/JNI 源码、测试、构建脚本和项目文档；不是 APK 反编译结果，也不是只有打包产物的空壳工程。

- Android versionName：`0.17.0`
- Android versionCode：`17`
- applicationId：`com.qibianci.app`
- 默认安装包签名：随工程提供的固定调试签名
- 前端包版本：`package.json` 已同步为 `0.17.0`；Android 版本以 `android/app/build.gradle` 为准。
- 模型不打包进 APK：APK 内不含 4.4GB GGUF，首次使用 AI 助手时下载或从文件导入。

> 安全说明：工程里没有任何真实的百度 API Key / Secret Key，也没有真实的腾讯云 SecretId / SecretKey。语音密钥只在 APP 运行时由用户填进本机 IndexedDB（`kv.baiduKeys`、`kv.tencentTtsKeys`），不写进源码，也默认不写进备份。工程内的 `qibianci-debug.keystore` 只是调试签名文件（密码 `android`），不是生产证书。

---

## 1. 技术栈和版本

| 层 | 技术 / 版本 |
|---|---|
| 前端构建 | Vite `^7.1.5` |
| 前端语言 | 原生 JavaScript（ES Modules），无 React/Vue |
| 样式 | 原生 CSS（`src/styles.css`） |
| 路由 | 自己实现的 hash 路由（`src/main.js`） |
| 本地数据库 | IndexedDB，数据库名 `qibianci`，当前版本 `3` |
| 单元测试 | Vitest `^3.2.4` + fake-indexeddb `^6.2.2` |
| 浏览器冒烟测试 | Playwright Core `^1.65.1`（可选） |
| 原生壳 | Capacitor `^8.6.2`（core / android / cli） |
| Capacitor 插件 | `@capacitor/app`、`@capacitor/filesystem`、`@capacitor/haptics`、`@capacitor/local-notifications`、`@capacitor/share` |
| 压缩包 | JSZip `^3.10.2` |
| 离线 NLP | winkNLP `2.4.0` + wink-eng-lite-web-model `1.8.1`（MIT，随 APK 打包） |
| 本地大模型 | Qwen2.5-7B-Instruct GGUF Q4_K_M（Apache-2.0，不打包进 APK） |
| 推理引擎 | llama.cpp（MIT）源码置于 `third_party/llama.cpp`，C++17 / NDK / CMake / JNI |
| 原生语音 | Android `TextToSpeech`，Capacitor 插件 `SystemTts`，无需云端密钥 |
| Android Gradle Plugin | `8.13.0` |
| Gradle Wrapper | `8.14.3` |
| JDK | 建议 JDK 21（Capacitor 8 插件以 Java 21 编译；JDK 17 会在部分插件上失败） |
| Android SDK | compileSdk / targetSdk `36`，minSdk `24` |
| 已测试构建环境 | Node.js `24.1.0`、npm `11.4.2`、JDK 21、Android SDK Platform 36、Build Tools 35/36 |

最低运行环境：Android 7.0（API 24）。

---

## 2. 工程目录结构

ZIP 解压后的根目录是 `qibianci-r10-source/`。

```text
qibianci-r10-source/
├── index.html                  # Vite 前端 HTML 入口
├── package.json                # npm 依赖与脚本
├── package-lock.json           # 锁定依赖版本
├── vite.config.js
├── capacitor.config.json       # Capacitor appId / webDir / CapacitorHttp
├── README.md                   # 本文件
├── R9当前功能实现情况.md        # 实际功能、NLP 能力、缺失、Bug、待验证
├── R9功能修改说明.md            # 本轮 NLP、解析、编辑功能的实现说明
├── R9测试报告.md                # 单元测试、NLP 专项、冒烟、构建与未执行项
├── R9NLP技术选型说明.md         # 选型对比、组件能力边界、离线验证
├── R9NLP模型与资源说明.md       # 模型体积、许可证、打包与加载方式
├── R9数据库兼容说明.md          # 数据结构、迁移、缓存与覆盖安装
├── THIRD_PARTY_NOTICES.md       # winkNLP / 模型 MIT 许可与版权
├── 环境配置说明.md              # 本机环境、JDK、SDK、keystore、双语音密钥配置
├── 源码交付说明.md              # 交付物、目录作用、修改/构建/未验证清单
├── 进度日志.md                  # 第一轮阶段 1–7 + 第二轮 R1–R9 记录
├── 我的取舍.md                  # 规格中没有定论处的实现选择
├── 已知问题.md                  # 已知问题汇总
├── src/
│   ├── main.js                 # 前端入口、hash 路由、页面调度
│   ├── styles.css              # 全部 UI 样式
│   ├── core/                   # 纯业务逻辑（可单测）
│   │   ├── constants.js        # 阶段、间隔、进度空值、轨道分隔符
│   │   ├── scheduler.js        # 七遍复习调度
│   │   ├── review.js           # 复习三键 / 自主复习规则
│   │   ├── split.js            # 分份、每份大小、默认份数
│   │   ├── shuffle.js          # 固定乱序轨
│   │   ├── importer.js         # 单词导入解析（文本/CSV/JSON）
│   │   ├── sentenceParser.js   # 句子导入解析
│   │   ├── sentenceAnalysis.js # 旧版规则兜底（已限制 -er/-est，不用于逐词解析）
│   │   ├── dictParser.js       # 词典 CSV/TSV/JSON/TXT 解析
│   │   ├── selftest.js         # 极速自测出题
│   │   ├── spelling.js         # 拼写判定
│   │   ├── stats.js            # 词库统计
│   │   ├── trend.js            # 趋势/计数器
│   │   ├── checkin.js          # 连续打卡
│   │   ├── dates.js / clock.js / ids.js
│   ├── nlp/                    # 本地离线 NLP（winkNLP + 规则）
│   │   ├── tokenizer.js        # 界面分词，保留原句空格/标点/大小写
│   │   ├── engine.js           # 模型加载、整句分析、LRU 缓存
│   │   ├── pos.js              # 词性映射与语境修正
│   │   ├── morphology.js       # 不规则词形表、词形变化
│   │   ├── parser.js           # 规则浅层句法、从句、时态
│   │   └── resolve.js          # 词典精确匹配、语境释义、来源
│   ├── data/                   # IndexedDB 与数据访问
│   │   ├── db.js               # 数据库、轨道、计划、进度、备份导入导出
│   │   ├── settings.js         # 设置项
│   │   ├── activity.js         # 今日已学、趋势、打卡
│   │   ├── counters.js         # 每日 new/review 计数
│   │   ├── dict.js             # 词典读写、补全、导入
│   │   └── ttsCache.js         # 发音缓存
│   ├── platform/               # 浏览器/原生适配
│   │   ├── baiduTts.js         # 百度 token、合成底层请求（兼容旧导出）
│   │   ├── tts/                # 统一语音入口
│   │   │   ├── engine.js       # 服务商注册表、缓存/播放/预取/批量下载
│   │   │   ├── baidu.js        # 百度配置、拆段、测试连接
│   │   │   └── tencent.js      # 腾讯云 TC3 签名、TextToVoice、音色预设
│   │   ├── haptics.js          # 评价按钮触感（原生 Haptics + Web 回退）
│   │   ├── speech.js           # speak() 对外封装
│   │   ├── ttsBulk.js          # 收集词库文本
│   │   ├── backup.js           # JSON / zip 备份、系统分享、导入
│   │   └── notifications.js    # 本地通知
│   └── ui/                     # 页面与组件
│       ├── home.js             # 首页（双 Tab、词库、计划、趋势）
│       ├── importPage.js       # 单词/句子导入页
│       ├── study.js            # 学习页
│       ├── reviewPage.js       # 复习页（普通/自主/难词本/拼写）
│       ├── reviewList.js       # 待复习列表
│       ├── wordlist.js         # 词表/句表
│       ├── quickbrush.js       # 速刷
│       ├── selfTest.js         # 极速自测
│       ├── settings.js         # 设置页
│       ├── ttsSettings.js      # 发音设置：百度/腾讯云切换与各自配置
│       ├── dictSettings.js     # 词典导入弹层
│       ├── dictHelp.js         # 词典格式说明与推荐来源
│       ├── card.js             # 沉浸式单词/句子卡、句子逐词按钮
│       ├── sentenceLookup.js   # 句子逐词解析底部弹窗
│       ├── sentenceGrammar.js  # 整句句法分析弹窗
│       ├── splitDialog.js      # 分几份弹层
│       ├── wordEditor.js       # 改释义弹层
│       ├── hardCreated.js      # 难词本生成完成页
│       └── dom.js              # toast / sheet / confirm 等 UI 基础
├── tests/                      # Vitest 单元测试（24 个文件）
├── scripts/                    # Playwright 冒烟测试（可选）
└── android/
    ├── build.gradle            # 根 Gradle 配置
    ├── settings.gradle
    ├── variables.gradle        # SDK 版本
    ├── gradle.properties
    ├── gradlew / gradlew.bat
    ├── gradle/wrapper/         # Gradle 8.14.3 wrapper
    ├── capacitor.settings.gradle
    ├── capacitor-cordova-android-plugins/
    └── app/
        ├── build.gradle        # applicationId / versionCode / 签名
        ├── capacitor.build.gradle
        ├── qibianci-debug.keystore  # 固定调试签名
        ├── proguard-rules.pro
        └── src/main/
            ├── AndroidManifest.xml
            ├── java/com/qibianci/app/MainActivity.java
            ├── assets/
            │   ├── capacitor.config.json
            │   ├── capacitor.plugins.json
            │   └── public/     # 最近一次 cap sync 生成的前端产物
            └── res/            # 图标、启动图、主题
```

> `android/local.properties` 故意没有放进 ZIP（它保存本机 SDK 路径）。打开 Android Studio 或在命令行构建时按第 5/6 节配置即可。
>
> `dist/`、`node_modules/`、`android/build/`、`android/app/build/`、`android/.gradle/` 等生成物没有放进 ZIP。`android/app/src/main/assets/public/` 是 Android 工程内必要的前端打包产物，已包含；改完前端后执行 `npx cap sync android` 会重新生成它。

---

## 3. 前端源码入口

- HTML 入口：`index.html`
- JS 入口：`src/main.js`
  - hash 路由：`home`、`import`、`review-list`、`review-session`、`study`、`settings`、`wordlist`、`quickbrush`、`hard-created`、`self-test`
  - 负责创建 `app` 对象、切换页面、维护 `currentBankId` 等
- 样式入口：`src/styles.css`
- 页面 UI 在 `src/ui/`，纯逻辑在 `src/core/`，数据访问在 `src/data/`，原生能力在 `src/platform/`。

---

## 4. Android 原生工程入口

- Android Studio 请打开 `android/` 目录（不是仓库根目录）。
- 原生入口 Activity：`android/app/src/main/java/com/qibianci/app/MainActivity.java`
- Manifest：`android/app/src/main/AndroidManifest.xml`
- 应用 ID、versionCode、versionName、签名：`android/app/build.gradle`
- Capacitor 配置：`capacitor.config.json`；同步到 Android 后的配置文件在 `android/app/src/main/assets/capacitor.config.json`
- 已启用 `CapacitorHttp`，Manifest 已声明 `INTERNET` 权限。
- 本地通知权限/精确闹钟权限由 `@capacitor/local-notifications` 与 Manifest 配置提供。

---

## 5. 安装依赖

在工程根目录（有 `package.json` 的那一级）：

```bash
npm ci
```

如果 `npm ci` 因网络失败，可改用：

```bash
npm install
```

需要 Node.js 18+，推荐 Node.js 20/22/24。依赖包括 Vite、Vitest、Capacitor CLI、Capacitor 插件、JSZip、Playwright Core 等。

---

## 6. 使用 Android Studio 打开项目

1. Android Studio → Open → 选择工程里的 `android/` 目录。
2. 首次打开时确认 Gradle JDK 为 **JDK 21**：
   - Settings → Build, Execution, Deployment → Build Tools → Gradle → Gradle JDK。
3. 配置 Android SDK：
   - 安装 Android SDK Platform 36、Build-Tools 35.0.0 或 36.0.0、Platform-Tools。
   - 如果 Android Studio 没有自动生成 `android/local.properties`，手动创建：
     ```properties
     sdk.dir=/你的/Android/Sdk
     ```
     或在命令行设置 `ANDROID_HOME` / `ANDROID_SDK_ROOT`。
4. Gradle Sync。
5. 运行配置选择 `app`，连接 Android 7.0+ 手机或启动模拟器，点 Run。

Gradle 版本由 `android/gradle/wrapper/gradle-wrapper.properties` 固定为 `8.14.3`，一般不需要手动安装 Gradle。

---

## 7. 运行项目

### 浏览器开发模式

```bash
npm run dev
```

Vite 会输出本地地址（默认 `http://localhost:5173`）。浏览器模式可以使用除「本地通知」「真实震动」等原生能力以外的功能；百度/腾讯云语音在浏览器中可能受 CORS 限制，实际以 APK 内 CapacitorHttp 为准。

### 浏览器预览构建产物

```bash
npm run build
npm run preview
```

### Android 真机/模拟器

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

或直接用 Android Studio 运行 `app`。安装 APK：

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 8. 重新编译 APK

```bash
npm ci
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

产物：

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

也可以使用：

```bash
npm run apk:debug
```

该脚本等价于 `npm run build && npx cap sync android && cd android && ./gradlew assembleDebug`。

注意事项：

- `android/app/build.gradle` 里当前是 `versionCode 16`、`versionName "0.16.0"`。
- 发布新版本给手机覆盖安装时，**versionCode 必须递增**，否则 Android 不允许覆盖安装。
- 当前 `debug` 构建使用工程内固定调试签名：
  - 文件：`android/app/qibianci-debug.keystore`
  - storePassword：`android`
  - keyAlias：`androiddebugkey`
  - keyPassword：`android`
  - 这个签名只用于自用/调试；真要上架应用商店请换成自己的 release keystore，并妥善保管。
- 如果 Gradle 需要代理，可在命令行设置 JVM 参数（示例）：
  ```bash
  export JAVA_TOOL_OPTIONS="-Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=8080 -Dhttp.proxyHost=127.0.0.1 -Dhttp.proxyPort=8080"
  ```

---

## 9. 单词/句子数据存放在哪里，如何导入和修改

**工程没有内置固定的单词数据文件。** 这是自用工具，词库由用户在 APP 里导入后保存在本机 IndexedDB：

- 数据库：`qibianci`
- `banks`：词库/句库元数据（`kind: "word" | "sentence"`）
- `tracks`：轨道与单词/句子数组、计划、进度
- `kv`：设置、草稿、计数、打卡等
- `dict`：导入的词典（音标/释义/词性）
- `tts`：百度/腾讯云语音缓存（键含服务商）

导入入口：

- 首页右上 `+` → 导入页
- 支持粘贴、TXT、CSV、JSON
- 单词与句子类型在导入页顶部切换

单词解析逻辑：

- `src/core/importer.js`：`parseText`、`parseCsv`、`parseJson`、`parseFile`、`splitLine`、`dedupeItems`
- 支持格式：`apple 苹果`、`give up 放弃`、英文/中文分列、CSV 表头、JSON 数组等。

句子解析逻辑：

- `src/core/sentenceParser.js`：`parseSentenceText`、`parseSentenceCsv`、`parseSentenceJson`
- 支持 `英文 中文`、`英文 | 中文`、Tab、`===`、` - `、两行一组。

词典解析：

- `src/core/dictParser.js`：`detectDictColumns`、`dictEntryFromRow`、`createDelimitedParser`、`parseDictJson`
- `src/data/dict.js`：`importDictFile`、`getDictEntry`、`enrichWords`、`fillTrackFromDict`

修改词条：

- 学习/复习卡点铅笔可改当前词释义（`updateWordMeaning`）。
- 词表/句表右上「+ 加词 / + 加句」可新增（`addWordToBank`），会同步顺序轨和乱序轨。
- 词典补全：计划设置弹层「用词典补全音标和释义」。

---

## 10. 学习进度、复习记录数据存放在哪里

全部在本机 IndexedDB，不上传服务器。

- `banks`：词库信息、`kind`、`trackMode`、创建时间等。
- `tracks`：每个轨道一条记录
  - `words`：词条数组（`id`、`word`、`meaning`、`part`、可选 `phonetic/syllables` 等）
  - `plan`：`partCount`、`currentPart`、`partCompletedAt` 等
  - `progress[wordId]`：`stage`、`firstStudyAt`、`nextReviewAt`、`failCount`、`fuzzyCount`、`consecutivePass`、`lastReviewedAt`、`marked`、`freeReviewCount`、`hesitateCount` 等
  - 乱序轨 trackId 形如 `<bankId>@r`（`TRACK_SEP` 在 `src/core/constants.js`）
- `kv`
  - `settings`：主题、智能加练、学习计时、每日目标、提醒、时间偏移、发音参数
  - `dailyCounters`：按轨道 + 日期的 `{new, review}` 计数
  - `checkins`：打卡记录
  - `studyDraft:<trackId>`：学习草稿
  - `markedReviewLog:<trackId>`：难词本直接复习日志
  - `currentBankId`、`homeKind`、`baiduKeys`、`baiduToken`、`ttsCuid`
- `tts`：发音缓存 `{key, blob, size, createdAt, meta}`
- `dict`：词典 `{word, phonetic, meaning, pos}`

持久化与恢复：

- `src/data/db.js` 的 `saveProgressEntry`、`commitStudiedWords`、`saveStudyDraft`、`getStudyDraft`、`flushAll`
- 进度默认 300ms 防抖落盘；切后台、切轨、删除轨道、页面隐藏时会 flush。
- 备份：`src/platform/backup.js` + `src/data/db.js` 的 `exportAll` / `importAll`
  - 支持旧版纯 JSON、新版 zip（含音频）
  - 导入前会二次确认，整库覆盖；zip 音频按缓存键合并
  - 学习草稿不导出；词典不导出；语音密钥默认不导出
- 数据库版本：v1 → v2 新增 `tts`，v2 → v3 新增 `dict`，都是只加 store，不清旧数据。

---

## 11. 语音服务（百度 / 腾讯云 / 手机本地）相关代码和配置

代码位置：

- `src/platform/tts/engine.js`
  - 统一入口：`speakText`、`ensureTtsCached`、`getCachedTtsRecords`、`prefetchTts`、`downloadTtsTexts`、`stopPlaying`
  - 服务商注册表：百度、腾讯云、手机本地语音（`system`）
  - `system` 走 Android 原生 TextToSpeech，不生成音频缓存、不需要密钥、不发起网络请求
  - 百度/腾讯云先查缓存，未命中时调用当前服务合成，再写缓存并播放；未配置密钥回退系统 TTS
- `src/platform/tts/system.js`
  - `getSystemTtsStatus` / `getSystemTtsVoices` / `speakSystem` / `stopSystemTts` / `openSystemTtsSettings`
  - 原生插件：`android/app/src/main/java/com/qibianci/app/SystemTtsPlugin.java`
  - 浏览器环境使用 Web Speech 兜底，仅供开发预览，不等同于 Android 原生朗读
- `src/platform/tts/baidu.js`
  - `getBaiduKeys` / `saveBaiduKeys`、`synthesizeBaidu`、`testBaiduConnection`
  - token：`https://aip.baidubce.com/oauth/2.0/token`；合成：`https://tsn.baidu.com/text2audio`
- `src/platform/tts/tencent.js`
  - 接口：`POST https://tts.tencentcloudapi.com`，`Action=TextToVoice`，`Version=2019-08-23`
  - `buildTencentHeaders`：TC3-HMAC-SHA256 签名（`content-type;host;x-tc-action`，UTC 日期）
  - `requestTencentSegment`：JSON 请求、base64 音频解析、错误码映射、超时处理
  - `splitTextForTencent`：按 140 字符保守拆段，适配腾讯云中英文长度限制
  - `TENCENT_VOICE_PRESETS`：常用音色预设，同时允许手动填写官方 VoiceType
- `src/data/ttsCache.js`
  - `providerCacheKey` / `cacheKeysFor`：缓存键含服务商、文本、音色、语速、音量、音调、语言、格式
  - 百度旧 `tts_<hash>` 缓存继续作为 legacy 键命中，切换回百度仍可用
- `src/ui/ttsSettings.js`：设置页「发音」分组，百度/腾讯云切换、各自独立配置、试听、批量下载
- `src/platform/speech.js`：`speak()` 封装，所有页面统一走当前服务
- `src/platform/ttsBulk.js`：收集当前词库/全部词库文本

配置方式（不需要改源码）：

1. 百度智能云控制台创建「语音合成」应用，获取 API Key / Secret Key。
2. 腾讯云控制台创建语音合成应用，获取 AppID / SecretId / SecretKey，并确认所选音色已开通。
3. APP → 设置 → 发音 → 选择「百度语音」「腾讯云语音」或「手机本地语音」；云端服务分别填写并「保存并测试连接」，手机本地语音直接检测系统引擎和英语音色。
4. 百度可设置发音人（per）、语速、音调、音量；腾讯云可设置 VoiceType、语速、音量、语言、采样率、编码。
5. 两家密钥分别保存到 IndexedDB `kv.baiduKeys` 和 `kv.tencentTtsKeys`，切换服务不会覆盖另一家。
6. 试听/批量下载都会明确消耗对应服务额度，批量下载前有确认弹窗，不会后台自动大量请求。

缓存与安全：

- 切换服务商后，播放、预取、批量下载都会立即走新服务商。
- 百度与腾讯云的缓存键不同，不会串音；旧百度缓存不清空。
- 默认备份不包含两家密钥；即使勾选「包含语音密钥」，也仍排除 access_token。
- 源码中没有真实密钥；冒烟测试中的 `baidu-api-key`、`tx-secret-id` 等只是 mock 假值。
- 客户端本地保存密钥无法达到服务端密钥保护级别；若未来公开分发，应改用后端代理或临时凭证。

---

## 12. 哪些功能已完成、哪些仍有问题

以实际代码为准的完整清单见：

- `R9当前功能实现情况.md`

简要结论：

- 已完成（R10 新增）：Android 原生系统 TTS、手机本地语音设置、单词/整句自动朗读与切卡取消、llama.cpp + Qwen2.5-7B GGUF 本地推理、CPU 推理与流式输出、模型下载/断点续传/暂停取消/SHA-256/文件导入/删除、悬浮 AI 助手、当前单词/句子/点击词/NLP/词典上下文、聊天历史与上下文裁剪、APP 后台停止生成。
- R9 已有：数据层、分份、双轨、学习/复习/自主复习/难词本/速刷、词表/句表、趋势、打卡、设置、备份、提醒、极速自测、百度/腾讯云双语音、词典导入、句子看中文背英文、评价震动、本地离线 NLP（winkNLP 分词/词性/词形还原 + 规则句法）、逐词语境解析、整句语法分析、句子编辑、单词编辑/新增/删除、开发选项时间偏移。
- 部分实现/按需求不做：句子自测、句子拼写、句子词典补全、词典进备份、通知仅每天 20:00、趋势不回填旧数据、腾讯云实时 WebSocket、依存句法为规则浅层分析而非统计模型、复杂从句可能保守；R10 的 Vulkan/GPU 推理未启用，模型切换仅支持固定单模型。
- 主要风险：真机行为（7B 加载与推理速度、内存峰值、Vulkan、原生 TTS、模型下载/导入、震动、通知、安全区）尚未在安卓设备上完成验收；CPU 推理速度在 12GB 手机上未知。

---

## 13. 测试

单元测试：

```bash
npm test
```

覆盖 25 个测试文件、221 个用例，包含调度、复习、分份、乱序、导入、词典、句子、NLP 词性与词形、语境解析、编辑同步、趋势合并、打卡、迁移、TTS 缓存、服务商缓存键、腾讯签名、系统 TTS 服务商归一化、R10 模型常量、震动、自动发音默认值等。

Playwright 冒烟（可选）：

```bash
npm run dev -- --host 127.0.0.1 --port 5173
# 另一个终端
node scripts/smoke.mjs
node scripts/smoke-r1.mjs
node scripts/smoke-r2.mjs
node scripts/smoke-r3.mjs
node scripts/smoke-r4.mjs
node scripts/smoke-r5.mjs
node scripts/smoke-r6.mjs
node scripts/smoke-r7.mjs
node scripts/smoke-r8.mjs
node scripts/smoke-r9.mjs
node scripts/smoke-r9-edit.mjs
node scripts/smoke-review.mjs
node scripts/smoke-phase5.mjs
node scripts/smoke-phase6.mjs
node scripts/smoke-phase7.mjs
```

需要本机有 Chromium；脚本会尝试读取 `CHROME_PATH` 或 Puppeteer 缓存。没有浏览器时会跳过并输出 `SKIP`。

---

## 14. 构建产物与交付物

- 源码 ZIP：`qibianci-r10-source.zip`（本工程，完整可编辑源码）
- 对应 APK：`qibianci-r10.apk`（交付目录中单独提供，versionCode 17 / versionName 0.17.0）
- 功能修改说明：`R10功能修改说明.md`
- 测试报告：`R10测试报告.md`
- 环境与原生构建：`R10环境配置与构建说明.md`
- 模型下载与导入：`R10模型下载与导入说明.md`
- 模型许可证与依赖：`R10模型许可证与第三方依赖.md`
- 数据兼容说明：`R10数据兼容说明.md`
- 已知问题：`R10已知问题.md`
- 第三方许可证：`THIRD_PARTY_NOTICES.md`
- 交付说明：`源码交付说明.md`
- 进度记录：`进度日志.md`
- 取舍记录：`我的取舍.md`
- 已知问题：`已知问题.md`

这是当前 R9 的实际源码工程，没有为了打包而重构业务逻辑，也没有把反编译代码当源码。
