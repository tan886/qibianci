# 工作流：准备发布

## 目标

产出一套可追溯的交付：源码、APK、SHA-256、修改说明、已知问题。

## 步骤

1. 确认版本三处一致：
   - `package.json` → version
   - `android/app/build.gradle` → versionCode / versionName
   - `src/ui/diagnosticsPage.js` → APP_VERSION
2. 全量测试：
   ```bash
   npm test
   npm run build
   ```
3. 构建 APK（见 `build-android-apk.md`），记录：
   - 文件大小
   - `aapt2 dump badging` 的 package 行
   - `apksigner` 证书 SHA-256
4. 打包源码 ZIP，排除：
   - `node_modules`、`dist`、`android/app/build`、`android/.gradle`、`android/build`、`android/app/.cxx`、`android/.kotlin`、`local.properties`、`*.log`
5. 计算 SHA-256：
   ```powershell
   Get-FileHash <file> -Algorithm SHA256
   ```
6. 生成 `SHA256SUMS.txt`，格式：`<sha256>  <filename>`。
7. 写修改说明：修改文件、行为变化、测试结果、未验证项。
8. 更新已知问题与真机结论（没有真机就写未验证）。

## 交付清单

- [ ] 源码 ZIP
- [ ] APK
- [ ] SHA256SUMS.txt
- [ ] 修改说明/修复报告
- [ ] 已知问题与未验证清单
- [ ] 签名证书指纹

## 禁止

- 不得让 APK 与源码来自不同构建。
- 不得伪造测试或真机结果。
- 不得把密钥、Token、日志原文打进包。
