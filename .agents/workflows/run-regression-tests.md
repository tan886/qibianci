# 工作流：执行回归测试

## 目标

在改动后确认功能没有回退，并区分自动化结果与真机结果。

## 必跑

```bash
cd PROJECT
npm test
npm run build
```

基线：32 个测试文件、277 个用例通过；`dist/index.html` 生成成功。

## 按改动选择

| 改动区域 | 追加测试 |
|---|---|
| 数据库/迁移 | `tests/db.test.js`、`tests/db-migration.test.js`、`tests/backup.test.js` |
| 七遍算法 | `tests/scheduler.test.js`、`tests/review.test.js`、`tests/stats.test.js` |
| 导入/词典 | `tests/importer.test.js`、`tests/dict.test.js`、`tests/split.test.js` |
| NLP | `tests/nlp.test.js`、`tests/sentence-analysis.test.js` |
| TTS | `tests/tts.test.js`、`tests/tts-provider.test.js`、`tests/r11-tts-speed.test.js` |
| AI/本地模型 | `tests/r11-2-1-chat.test.js`、`tests/r11-2-2-diagnostics.test.js`、`tests/r11-2-backend.test.js`、`tests/r11-model-catalog.test.js` |
| 悬浮球 | `tests/r11-fab-geometry.test.js` |

## Android 单测（有环境时）

```bash
cd android
./gradlew testDebugUnitTest
```

若 Gradle test worker 报 `ClassNotFoundException`（本机环境问题），改用：

```bash
java -cp "app/build/tmp/kotlin-classes/debug;app/build/intermediates/javac/debug/compileDebugJavaWithJavac/classes;<junit.jar>;<hamcrest.jar>" org.junit.runner.JUnitCore com.qibianci.app.ModelErrorCodesTest
```

## 真机回归（有设备时）

1. 覆盖安装同签名 APK，确认学习数据仍在。
2. CPU / GPU / 自动 / 混合各发一次固定问题。
3. 切换模型后继续聊天。
4. 停止生成、导出日志。
5. 记录结果，未执行项写“未验证”。

## 输出

- 通过的测试数量与命令。
- 失败项与原因。
- 未执行项及原因（无设备/无 SDK）。
