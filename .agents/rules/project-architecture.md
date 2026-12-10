# 项目架构规则

## 分层

- `src/ui/`：页面与交互，基于 hash 路由（`src/main.js`），无框架。
- `src/core/`：纯算法与领域逻辑，不得依赖 DOM。
- `src/data/`：IndexedDB 与设置读写。
- `src/platform/`：Capacitor 能力封装（TTS、备份、通知、LLM）。
- `src/nlp/`：wink-nlp 封装。
- `android/app/src/main/java/com/qibianci/app/`：原生插件与模型管理。
- `android/app/src/main/cpp/`：JNI 与 llama.cpp 接入。
- `third_party/`：llama.cpp 与 Vulkan headers，源码内构建。

## 依赖方向

- `ui → core/data/platform`，反向依赖禁止。
- `core` 不引用 `ui`、不直接使用 Capacitor。
- `platform` 可以调用 `data` 与 `core`，但不得反向被 `core` 依赖。
- 新增页面必须在 `src/main.js` 注册路由，并在离开时清理监听器/定时器。

## 禁止

- 不得把模型文件、APK、构建产物（`dist/`、`node_modules/`、`android/app/build/`、`.cxx/`、`.gradle/`）提交或打包进源码交付。
- 不得引入第二套状态管理或 UI 框架来“重写”现有页面。
- 不得把大段业务逻辑塞进 `main.js` 或单个 UI 文件。

## 修改前检查

1. 找到对应模块与现有测试。
2. 确认数据结构与路由影响面。
3. 修改后运行相关测试；跨模块修改跑全量测试。
