# 七遍词 GitHub 版本管理与安全工作流

## 一、仓库当前状态（2026-12-10 实测）

| 项目 | 实测值 |
|---|---|
| 远程仓库 `origin` | `https://github.com/tan886/qibianci.git` |
| 当前分支与跟踪 | `main` → `origin/main`（`0 ahead / 0 behind`） |
| 历史提交拓扑 | `ca9d967`（远程 Initial commit）→ `7458829`（远程 README）与 `65a72db`（导入 R11.2.2 基线 1049 文件）→ `1bb0d12`（合并提交） |
| 已追踪文件总数 | `1049`（最大文件 `vulkan_structs.hpp` ≈ 8.59 MiB，无 `>50MB` 文件，无需 Git LFS） |
| 线上仓库可见性 | **当前为 `public`（⚠️ 请立即在 GitHub 网页 Settings 中设为 Private）** |

> **历史安全警示**：本机原始备份 `qibianci-r11.2.2-source.zip` 与原开发目录内曾包含 `android/app/qibianci-debug.keystore` 和 `android/local.properties`，本次入库已剥离；日后严禁直接解压旧 ZIP 覆盖工作区并提交。

---

## 二、安全红线（绝对禁止入库）

1. **禁止提交的敏感/大体积内容**：
   - `*.keystore`、`*.jks`、`*.p12`、`*.pfx` 等签名私钥；
   - `.env`、`.env.*`（仅允许 `.env.example`）、`signing.properties`、`keystore.properties`；
   - 百度/腾讯 TTS 密钥、API Key、SecretKey、个人访问令牌；
   - `local.properties`（含本机绝对路径）；
   - `*.gguf`、`*.safetensors`、`*.onnx`、`*.tflite`（根目录 `/models/`）；
   - `*.apk`、`*.aab` 安装包；
   - `node_modules/`、`dist/`、`.gradle/`、`android/build/`、`android/app/build/`、`android/app/.cxx/`、`android/.kotlin/`、`*.log`。
2. **嵌套 `.gitignore` 注意事项**：
   - 根 `.gitignore` 负责项目级敏感文件与产物忽略。
   - `android/.gitignore` 额外忽略了 Capacitor 同步生成物（`app/src/main/assets/public`、`capacitor.config.json`、`capacitor.plugins.json`、`res/xml/config.xml`、`capacitor-cordova-android-plugins`），这些文件会在 `npm.cmd run sync:android` 时自动重新生成，无需强行跟踪。
   - **禁止使用 `git add -f` 绕过 `.gitignore`**。

---

## 三、标准日常开发提交流程（8 步规范）

1. **检查状态**：修改前执行 `git status -sb` 与 `git pull --ff-only`，确保工作区干净且与远程一致（禁止强制推送）。
2. **登记改动范围**：明确需求、影响范围与具体拟修改文件清单，坚持最小必要修改。
3. **实施代码修改**：同步检查版本约束（若升级版本，同步修改 `package.json`、`android/app/build.gradle`、`src/ui/diagnosticsPage.js`）。
4. **运行测试**：至少跑相关单测；跨模块或核心修改执行全量 `npm.cmd test`（基线 32 文件 / 277 用例）与 Android JUnit（13 用例）。
5. **检查构建**：运行 `npm.cmd run build`（或 `npm.cmd run sync:android`）；涉及原生 Java/C++ 时在具备签名与 `local.properties` 后运行 `gradlew.bat assembleDebug` 并核验 `aapt` / `apksigner` / SHA-256。
6. **编写修改说明**：整理修改摘要、测试结果、未验证边界（特别是真机项）。
7. **提交前敏感信息与大文件自检**（每次 `git commit` 前必跑）：
   ```powershell
   git status --short
   git diff --cached --name-only | Select-String -Pattern '\.(apk|aab|keystore|jks|p12|pfx|gguf|log)$|local\.properties|^\.env$'
   git grep -n -I -E "AKID[A-Za-z0-9]{13,}|sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY" -- . ":(exclude)third_party" ":(exclude)package-lock.json"
   ```
8. **经用户明确确认后推送**：执行 `git commit` 与 `git push origin main`，绝不执行 `git push --force`、历史重写或删除远程提交。

### 每次推送后的标准汇报清单

- 提交编号（Commit Hash）
- 修改文件清单
- 测试结果（区分前端 Vitest、Android JUnit 与真机状态）
- 构建结果
- 推送分支（如 `main`）
- GitHub 仓库地址（`https://github.com/tan886/qibianci`）

---

## 四、APK 与大型模型的分发规范

1. **APK 分发（GitHub Releases）**：
   - 将构建好的 APK（如 `qibianci-r11.2.2.apk`）与 `RELEASES/SHA256SUMS.txt` 作为 Release 附件上传。
   - **严禁把 `qibianci-android-github-artifacts/signing/` 传到 Release 或仓库**。
2. **GGUF 大模型管理**：
   - 不进 Git；统一由 `MODEL_CATALOG/model-catalog.json` 与 `android/app/src/main/assets/model-catalog.json`（两者需保持一致）维护 `repo`、固定 `revision`、`files[].name`、`files[].size` 与 `files[].sha256`，APP 内通过 `hf-mirror.com` 下载并强校验 SHA-256。
