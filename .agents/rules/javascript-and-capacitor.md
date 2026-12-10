# JavaScript 与 Capacitor 规则

## 模块规范

- 使用原生 ES Module，文件扩展名 `.js`，不使用 CommonJS。
- 共享函数必须在调用文件顶部显式 `import`；禁止依赖隐式全局。
- 新增导出时检查所有调用方的导入是否齐全（曾有 `getModelRuntimeSettings` 缺失导入导致真机白屏/报错）。
- 循环依赖必须消除，必要时抽出纯函数模块。

## 页面与生命周期

- 页面函数接收 `app` 对象，可调用 `app.navigate`、`app.refresh`、`app.setCleanup`。
- 页面必须通过 `app.setCleanup(fn)` 清理事件监听、定时器、Capacitor 监听器。
- 异步渲染失败要捕获并显示错误状态，不允许整页静默空白。

## Capacitor

- 仅在 `Capacitor.isNativePlatform()` 为真时调用原生插件。
- 统一在 `src/platform/` 封装插件调用，UI 不直接 `registerPlugin`。
- 插件事件监听必须 `await addListener` 并在结束时 `remove()`。
- 新增原生依赖需同时更新 `package.json` 与 `android` 同步配置。

## 兼容

- 浏览器环境（`npm run dev`）必须有降级路径，不能因缺少原生能力而崩溃。
- 不使用未在目标 WebView 验证的 API；必要时做特性检测。

## 禁止

- 不得引入大型框架重写现有 UI。
- 不得在 UI 中硬编码密钥或 Token。
- 不得吞掉 Promise 异常导致错误不可见；错误必须可记录、可展示。
