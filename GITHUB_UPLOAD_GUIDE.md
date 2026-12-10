# GitHub 上传指南（Private Repository）

本指南只描述你本人操作的步骤；不要向任何人提供账号、密码或 Token。

## 一、创建 Private 仓库

### 网页方式

1. 登录 GitHub → New repository。
2. Repository name：`qibianci-android`。
3. Visibility：**Private**。
4. **不要**勾选 “Add a README file / .gitignore / license”，因为本地已有完整文件。
5. Create repository，复制仓库地址（HTTPS 或 SSH）。

### GitHub Desktop 方式

1. File → New Repository。
2. Name：`qibianci-android`；Local path：选择 `qibianci-android-github` 的**父目录**。
3. 勾选 Private；不勾选初始化 README。
4. Create Repository（若目录已有文件，Desktop 会允许创建并显示为未提交变更）。

## 二、首次提交与推送（GitHub Desktop）

1. 打开 GitHub Desktop → Add Local Repository → 选择 `qibianci-android-github`。
2. 若提示不是 Git 仓库，选择 “create a repository here instead”。
3. 在 Changes 页确认文件数量（约 1060+），Summary 填：
   `chore: import qibianci R11.2.2 baseline (0.19.2 / versionCode 22)`
4. Commit to main。
5. Publish repository → 确认勾选 **Keep this code private**。
6. 推送完成后到 GitHub 网页确认仓库为 Private。

## 三、首次提交与推送（命令行，需本机已装 Git）

```bash
cd qibianci-android-github
git init
git branch -M main
git add .
git status                 # 确认没有 .env / *.keystore / *.apk / node_modules
git commit -m "chore: import qibianci R11.2.2 baseline (0.19.2 / versionCode 22)"
git remote add origin https://github.com/<你的账号>/qibianci-android.git
git push -u origin main
```

认证使用你自己的 GitHub 登录或 Personal Access Token；不要把 Token 写入远程 URL、脚本或文档。

## 四、提交前自检

```bash
git status --short
git ls-files | grep -E "\.(apk|aab|keystore|jks|gguf)$"   # 应为空
git ls-files | grep -E "(^|/)node_modules/"               # 应为空
git ls-files | grep -E "(^|/)(build|dist)/"               # 应为空
```

Windows PowerShell：

```powershell
git ls-files | Select-String -Pattern '\.(apk|aab|keystore|jks|gguf)$'
```

文件大小检查：本仓库最大单文件 8.59 MB（`vulkan_structs.hpp`），没有超过 50 MB 或 100 MB 的文件，不需要 Git LFS。

## 五、APK 的发布方式

推荐 GitHub Release：

1. 仓库页 → Releases → Draft a new release。
2. Tag：`v0.19.2`；Title：`七遍词 R11.2.2 (0.19.2)`。
3. 上传 `qibianci-android-github-artifacts/apk/qibianci-r11.2.2.apk` 与 `RELEASES/SHA256SUMS.txt`。
4. 说明中注明：真机测试未验证；四模式聊天、Vulkan 加速需真机确认。

不建议把 APK 直接 `git add` 进历史；如确需入库，先启用 Git LFS：

```bash
git lfs install
git lfs track "*.apk"
git add .gitattributes
```

## 六、历史资料与敏感内容

- 历史文档已包含 R5–R11.2.2，可随仓库上传。
- 源码中没有硬编码的百度/腾讯 TTS 密钥；密钥由用户在 APP 内填写。
- 仓库不含 keystore、`.env`、模型实体、APK。
- 如果未来加入 `.env`，确认 `.gitignore` 已忽略且未执行过 `git add -f`。

## 七、不要做的事

- 不要把仓库改成 Public 后再上传含个人学习数据的备份。
- 不要上传 `qibianci-android-github-artifacts/` 整个目录（含签名与 APK）。
- 不要使用 `git add -f` 绕过 `.gitignore`。
- 不要 force push 到 main。
