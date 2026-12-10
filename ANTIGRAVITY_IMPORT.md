# 在 Antigravity 中导入七遍词

## 一、克隆仓库

Private 仓库需要你本人已登录 GitHub：

```bash
git clone https://github.com/<你的账号>/qibianci-android.git
cd qibianci-android
```

如果没有命令行 Git，用 GitHub Desktop：File → Clone repository → 选择 `qibianci-android` → Clone。

## 二、打开项目

在 Antigravity 中打开**仓库根目录**（包含 `package.json` 与 `android/` 的那一层）。不要只打开 `android/`，也不要再找 `PROJECT/` 子目录——Git 仓库根就是项目根。

首次进入按顺序阅读：

1. `AGENTS.md`
2. `docs/handoff/START_HERE.md`
3. `docs/handoff/PROJECT_STATUS.md`
4. `docs/handoff/ARCHITECTURE.md`
5. `docs/handoff/BUILD_GUIDE.md`
6. `docs/handoff/CURRENT_ISSUES.md`
7. `docs/handoff/ROADMAP.md`

历史背景读 `docs/history/INDEX.md`；项目规则在 `.agents/rules/`，工作流在 `.agents/workflows/`。

## 三、恢复开发环境

```bash
node -v        # 期望 24.x
npm -v         # 期望 11.x
npm ci
npm test       # 期望 32 文件 / 277 用例通过
npm run build
```

Android：

1. 安装 JDK 21、Android SDK 36、Build Tools 36.0.0、NDK 29.0.13113456、CMake 3.31.6。
2. 在 `android/local.properties` 写入本机 SDK 路径：
   ```properties
   sdk.dir=/path/to/Android/Sdk
   ```
3. 从安全位置取回 `qibianci-debug.keystore`，放到 `android/app/qibianci-debug.keystore`。
4. 构建：
   ```bash
   npx cap sync android
   cd android
   ./gradlew assembleDebug
   ```

Windows 构建 Vulkan 需 `python -m pip install ziglang`；纯 CPU 包用 `-PqibianciCpuOnly`。

## 四、签名与数据连续性

- 证书 SHA-256：`738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`。
- 必须使用同一证书覆盖安装，否则用户学习数据会因卸载而丢失。
- 仓库不含 keystore；不要重新生成一个“看起来一样”的 debug keystore。

## 五、模型

模型实体不在仓库。打开 APP → 模型中心下载，或导入已有 GGUF。

- 清单与校验：`MODEL_CATALOG/README.md`
- 7B 官方版为两段文件，必须放在同一目录
- 默认模型：`qwen2.5-1.5b-instruct`

## 六、验证源码完整性

```bash
sha256sum -c SHA256SUMS.txt
```

Windows：

```powershell
Get-FileHash .\package.json -Algorithm SHA256
```

或对照 `MIGRATION_MANIFEST.json` 的 `keyFileSha256`。

## 七、接手后的第一件事

不要在未验证的情况下继续改 native 推理。先按 `docs/handoff/ROADMAP.md` 的 P0：

1. 安装 0.19.2 APK 到真机（OnePlus Ace 5 / Android 15）。
2. 打开「设置 → AI 英语助手 → 诊断与错误日志」。
3. 分别测试 CPU / GPU / 自动 / 混合。
4. 导出日志，回填 `docs/handoff/PROJECT_STATUS.md` 与 `R11.2.2修复报告.md`。

在拿到真机证据前，保持“四模式聊天未验证、Vulkan 未验证”的表述。

## 八、常见问题

| 现象 | 处理 |
|---|---|
| `SDK location not found` | 补 `android/local.properties` |
| Gradle wrapper 下载失败 | 使用本机 Gradle 8.14.3，或检查网络代理 |
| Vulkan shader 生成失败 | 安装 `ziglang` |
| 签名不一致无法覆盖安装 | 找回原 keystore，不要卸载重装 |
| 测试通过但真机失败 | 属正常边界；以真机日志为准，不要改口为“已验证” |
