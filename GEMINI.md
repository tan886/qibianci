# GEMINI.md — 七遍词项目说明入口

本仓库是「七遍词」Android APP 的最新源码（**`0.19.14` / `R11.2.14` / `versionCode 34`**）。

- **一站式接手入口**：见 [PROJECT_HANDOVER.md](PROJECT_HANDOVER.md) 与 [DOCUMENTATION_AUDIT.md](DOCUMENTATION_AUDIT.md)。
- 项目长期规则：见 `AGENTS.md`，必须遵守。
- 分步交接文档：`docs/handoff/START_HERE.md`。
- 当前状态：`docs/handoff/PROJECT_STATUS.md`。
- 架构：`docs/handoff/ARCHITECTURE.md`。
- 构建：`docs/handoff/BUILD_GUIDE.md`。
- 问题：`docs/handoff/CURRENT_ISSUES.md`。
- 历史资料：`docs/history/`（原文快照，仅作参考）。

快速验证：

```bash
npm ci
npm test
npm run build
```

关键约束：不得重建工程、不得覆盖最新源码、不得丢失用户数据、不得虚构真机或 Vulkan 结果。
