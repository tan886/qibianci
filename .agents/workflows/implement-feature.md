# 工作流：增量开发新功能

## 目标

在现有工程上做最小、可验证的增量修改，不重写、不破坏既有功能。

## 步骤

1. 明确需求边界：改哪个页面/模块、影响哪些数据、是否需要原生能力。
2. 阅读相关源码与测试，列出要改的文件（尽量少）。
3. 若涉及数据：
   - 优先复用现有 store/字段；
   - 必须升级 DB 时写兼容迁移并补测试。
4. 若涉及 UI：
   - 在 `src/main.js` 注册路由；
   - 通过 `app.setCleanup` 清理监听器。
5. 若涉及原生：
   - 遵循 `.agents/rules/native-llm-vulkan.md`；
   - 错误必须带 stage/code/detail。
6. 实现后：
   ```bash
   npm test
   npm run build
   ```
7. 如有 Android 改动且有环境：
   ```bash
   npm run sync:android
   cd android && ./gradlew assembleDebug
   ```
8. 输出修改清单、测试结果、未验证项。

## 禁止

- 不得顺手重构无关模块。
- 不得改变七遍算法语义（除非需求明确且补充回归测试）。
- 不得删除现有入口或功能。
