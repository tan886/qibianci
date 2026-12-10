# GitHub 仓库设置说明（qibianci-android）

## 一、仓库身份

| 项 | 值 |
|---|---|
| 建议仓库名 | `qibianci-android` |
| 可见性 | **Private** |
| 当前版本 | 七遍词 `0.19.2` / versionCode `22` |
| applicationId | `com.qibianci.app` |
| ABI | `arm64-v8a` |
| 默认分支建议 | `main` |

本目录（`qibianci-android-github/`）的**根目录就是仓库根**，直接对应 GitHub 仓库内容，不再嵌套 `PROJECT/`。

## 二、目录结构

```
qibianci-android-github/
├─ src/                    当前正式前端源码
├─ tests/                  32 个测试文件
├─ scripts/                开发冒烟脚本
├─ android/                完整 Android 工程（Gradle Wrapper、Java 插件、JNI、CMake）
├─ third_party/            llama.cpp 1.1.0、vulkan-headers（源码）
├─ docs/history/           R5–R11.2.2 历史文档原文
├─ docs/handoff/           交接文档（架构、状态、问题、路线图、构建）
├─ .agents/rules/          8 份项目长期规则
├─ .agents/workflows/      6 份可复用工作流
├─ MODEL_CATALOG/          模型清单与下载校验信息
├─ DIAGNOSTICS/            故障与日志说明
├─ RELEASES/               APK 记录与 SHA-256（不含 APK 实体）
├─ AGENTS.md、GEMINI.md    Antigravity 规则入口
├─ package.json、package-lock.json、vite.config.js、capacitor.config.json
└─ .gitignore、.gitattributes、.env.example
```

## 三、当前正式源码

**仓库根目录整体**就是当前正式源码，不是示例工程，也不是 R9/R10 旧版。判断依据：

- `package.json` → `0.19.2`
- `android/app/build.gradle` → `versionCode 22` / `versionName "0.19.2"`
- `src/ui/diagnosticsPage.js` → `APP_VERSION = '0.19.2'`
- `docs/handoff/PROJECT_STATUS.md` 记录当前实现与未验证项

## 四、不进入 Git 的内容

| 内容 | 原因 | 存放位置 |
|---|---|---|
| `node_modules/`、`dist/`、`build/`、`.gradle/`、`.cxx/`、`.kotlin/` | 依赖与构建缓存 | 本地重新生成 |
| `local.properties` | 机器相关 SDK 路径 | 本机生成 |
| `.env`、密钥 | 隐私 | 用户本机 |
| `*.keystore`、`*.jks` | 签名材料 | `qibianci-android-github-artifacts/signing/` |
| `*.apk`、`*.aab` | 大型二进制 | `qibianci-android-github-artifacts/apk/` 或 GitHub Release |
| `*.gguf` 模型实体 | 0.5–4.7 GB | 按 `MODEL_CATALOG/` 下载 |

`android/gradle/wrapper/gradle-wrapper.jar` 是构建必需，未被忽略；`android/app/src/main/assets/public/` 是 Capacitor 同步产物，为保证克隆后可直接构建而保留。

## 五、本机 Git 状态（重要）

当前机器**没有可用的 `git` 命令**：`git --version` 无法识别，常见安装路径与 GitHub Desktop 自带路径也未找到。因此本目录**尚未初始化 `.git`**，也没有任何提交历史（原项目本来就没有 Git 仓库，未伪造）。

两种初始化方式任选其一：

### 方式 A：GitHub Desktop（推荐，不需要命令行）

1. 打开 GitHub Desktop → File → Add Local Repository。
2. 选择 `qibianci-android-github` 目录。
3. 若提示该目录不是 Git 仓库，选择 “create a repository here instead”。
4. Name 填 `qibianci-android`，Local path 指向该目录，勾选 Private（或创建后到 GitHub 网页改为 Private）。
5. 首次提交信息建议：`chore: import qibianci R11.2.2 baseline (0.19.2 / versionCode 22)`。

### 方式 B：安装 Git 后命令行

```bash
cd qibianci-android-github
git init
git branch -M main
git add .
git commit -m "chore: import qibianci R11.2.2 baseline (0.19.2 / versionCode 22)"
git remote add origin https://github.com/<你的账号>/qibianci-android.git
git push -u origin main
```

> 不要要求任何人提供 GitHub 账号、密码或 Token；推送由你本人完成。

## 六、签名恢复

- 仓库**不含** `qibianci-debug.keystore`（`.gitignore` 已排除）。
- 原文件已备份到：`qibianci-android-github-artifacts/signing/qibianci-debug.keystore`。
- 证书 SHA-256：`738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`。
- 恢复构建：把 keystore 放回 `android/app/qibianci-debug.keystore`，或按 `BUILD_GUIDE.md` 调整签名配置。
- 覆盖安装 R11 系列 APK 必须使用同一证书；不要重新生成 debug keystore。
- 仓库中 `android/app/build.gradle` 保留的是 Android SDK 默认 debug 口令（公开默认值，不是私人凭据）；正式的 release keystore 与口令不得入库。

## 七、源码完整性验证

```bash
# 仓库根目录
sha256sum -c SHA256SUMS.txt          # Linux/macOS
Get-FileHash <file> -Algorithm SHA256 # Windows
```

或对照 `MIGRATION_MANIFEST.json` 中的 `keyFileSha256` 与 `FILE_INVENTORY.txt`。

## 八、构建

```bash
npm ci
npm test
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

环境要求与常见问题见 `docs/handoff/BUILD_GUIDE.md`（JDK 21、SDK 36、NDK 29.0.13113456、CMake 3.31.6；Windows Vulkan 需 Zig）。

## 九、模型与 APK

- 模型实体不入库；`MODEL_CATALOG/README.md` 提供 modelId、固定 revision、文件名、大小、SHA-256、许可证。
- 当前与历史 APK 不入库；`RELEASES/README.md` 提供版本与校验值，实体在 `qibianci-android-github-artifacts/apk/`。
- 如需在 GitHub 上分发 APK，使用 **Release** 附件，不建议塞进 Git 历史。
