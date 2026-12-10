# 测试与发布规则

## 测试分层

| 层级 | 命令 | 说明 |
|---|---|---|
| 前端单元测试 | `npm test` | Vitest，当前基线 32 文件 / 277 用例 |
| 前端构建 | `npm run build` | 必须成功且生成 `dist/index.html` |
| Android JVM 单测 | `./gradlew testDebugUnitTest` | 本机环境可能异常，可改用 `java -cp ... JUnitCore` |
| APK 构建 | `./gradlew assembleDebug` | 需 Android SDK/NDK |
| 真机测试 | 手工 | 必须单独记录，不得用自动化替代 |

## 修改后最低要求

- 改动纯前端逻辑：运行相关测试；跨模块改动运行全量 `npm test`。
- 改动数据库：补迁移测试并跑 `db` 相关套件。
- 改动 native/JNI：必须构建 APK（有环境时），并说明真机未验证。
- 改动 UI：至少确认 `npm run build` 成功。

## 真机测试记录

必须记录：设备型号、Android 版本、ABI、模型、模式、Prompt、首 token、tok/s、实际后端、层数、错误 code/stage/detail、是否回退。

未执行的项目必须写“未验证”，禁止写“通过”。

## 发布交付

1. APK 与源码来自同一次构建。
2. 计算并记录 APK/源码 ZIP 的 SHA-256。
3. 记录 versionCode/versionName/签名证书指纹。
4. 提供修改清单、已知问题、未验证清单。
5. 不把 `node_modules`、`dist`、`build`、`.cxx`、日志打进源码包。

## 当前基线

- APK：`0.19.2` / versionCode 22 / arm64-v8a。
- 证书 SHA-256：`738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`。
- 真机：未验证。
