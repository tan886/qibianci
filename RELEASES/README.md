# APK 发布记录（APK 不在 Git 仓库中）

为避免把 18–30 MB 的二进制塞进普通 Git 历史，本仓库**不提交 APK**。APK 保存在仓库外的 `qibianci-android-github-artifacts/apk/`，或通过 GitHub Release 上传。

| 文件 | versionName | versionCode | 大小（字节） | SHA-256 |
|---|---|---:|---:|---|
| `qibianci-r11.2.9.apk` | 0.19.9 | 29 | 18,954,045 | `90c7e87073cc9b9bb05643014bf67519366881f6ec6d38d458f8ffad0244a365` |
| `qibianci-r11.2.8.apk` | 0.19.8 | 28 | 18,388,053 | `5fb6f86d1934d88323cc2143b499a5d60e38540136b10e2c5214f2310457b6d6` |
| `qibianci-r11.2.7.apk` | 0.19.7 | 27 | 18,387,005 | `733c6e9a961c839d4a281fe92d432689601579ff932b8d6fe0125bdeebbf101c` |
| `qibianci-r11.2.6.apk` | 0.19.6 | 26 | 18,379,149 | `07b4388bb0fc2ff7b7143496a72d071fe0d13410e2c88af94ad2adf6ac1a327a` |
| `qibianci-r11.2.5.apk` | 0.19.5 | 25 | 18,375,253 | `bd707edf9f1f1a65b622e4e9cc6131b8cf7ae96899cef6b269e731adb5fe2d1f` |
| `qibianci-r11.2.4.apk` | 0.19.4 | 24 | 18,360,897 | `dcde4b60cd5cb14b5baee9995875ee45705b957f123e97d5edde0597115acc3d` |
| `qibianci-r11.2.3.apk` | 0.19.3 | 23 | 18,350,745 | `1c78c1d62dacaee278f5c56c674ed07a3d493fd303be3ac3d27d288ce9de895f` |
| `qibianci-r11.2.2.apk` | 0.19.2 | 22 | 18,349,733 | `d8e58b9ba6c4908c5457b193e4acb95b972ed6385c8383ea55e4ae7809de452b` |
| `qibianci-r11.2.1.apk` | 0.19.1 | 21 | 18,331,997 | `2c9c7e801a321b15e5486baacd143684fb98340f8b0261184da56b25db42b414` |
| `qibianci-r11.2.apk` | 0.19.0 | 20 | 30,400,688 | `8472a245de23886f0967b00b524c43e71dd0e47201626c80cacd7101b943cb7c` |
| `qibianci-r11.apk` | 0.18.1 | 19 | 8,727,521 | `dc21868b837babb39b7e775de777a81c0766944f663b3875f759391bdb77ea7a` |

- 九个 R11 系列 APK（连同 R9/R10 共 11 个，及后续 R11.2.7–R11.2.9 合计 14 个）使用同一证书：`CN=Android Debug`，SHA-256 `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`。
- 当前测试版为 `qibianci-r11.2.9.apk`（0.19.9 / versionCode 29，新增坚果云/WebDAV 每日全盘自动云备份（含发音、默认流量可传、默认保留最近 30 次/支持自定义或永久保存/固定快照永不清理与一键回滚，严禁上传任何语音或网盘密钥），并修复首页切词库后底栏「句子」失灵、「今天」趋势气泡与进度条底槽不随主题变色、7 天趋势 0 值显示）；上一版为 `qibianci-r11.2.8.apk`（0.19.8 / versionCode 28）。
- **安装与升级规则**：
  - 所有版本共享 `com.qibianci.app` 与同一调试签名，满足 `versionCode` 单调递增时（如从 `vc23`/`vc28` 升至 `vc29`）可直接覆盖安装，IndexedDB 学习数据、词库与 TTS 缓存保留不丢失。
  - **严禁直接安装低 `versionCode` 旧包或卸载重装**：Android 拒绝覆盖降级，卸载会永久清空本地 IndexedDB 与 `files/models/`；如需回退请先在 APP 设置页导出 ZIP 备份。
- 校验：`sha256sum -c SHA256SUMS.txt` 或 PowerShell `Get-FileHash`。
- **在线分发与归档（GitHub Releases）**：
  - 全系列安装包（`0.16.0` R9 至 `0.19.9` R11.2.9，共 14 个 APK）托管于 `https://github.com/tan886/qibianci/releases`（`v0.19.9` 标记为 `Latest`；`0.16.0–0.19.1` 归档于 `archive-r9-to-r11.2.1`），方便跨设备直接下载。
  - **长期发版规范**：今后每次改动代码并构建新版本后，必须同步创建 `v<versionName>` Tag 并将最新 APK、更新后的 `SHA256SUMS.txt` 及**全部细节改动**上传至 GitHub Releases（严禁上传签名私钥）。
