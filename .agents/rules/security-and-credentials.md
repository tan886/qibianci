# 安全与凭据规则

## 禁止入库

- API Key、Secret Key、Access Token、密码、云服务凭据。
- 用户个人数据、完整聊天记录、系统 Prompt 全文（默认日志也不记录）。
- 签名口令除现有 `build.gradle` debug 配置外，不得扩散到文档/外部仓库。

## 当前密钥来源

- 百度 TTS、腾讯云 TTS：用户在 APP 设置页填写，保存在本机 IndexedDB/设置中。
- 源码与迁移包中**没有**硬编码的 TTS 密钥。
- 模型下载使用公开 Hugging Face 镜像地址，不需要私钥。

## 日志与导出

- 诊断日志默认只记录：时间、级别、模块、阶段、错误码、长度/token、模型 ID、请求 ID、后端、参数。
- 不记录聊天正文、Prompt 全文、密钥。
- 导出前检查文件大小；导出文件由用户自行保管。

## 迁移包

- 不得包含 `.env`、keystore 口令、个人 Token。
- `PROJECT/android/app/qibianci-debug.keystore` 是项目既有 debug 签名文件，用于覆盖安装连续性；应仅存放在受控位置，不要上传公共仓库。
- 如需正式发布，创建独立 release keystore，口令由用户离线保管，本文档不记录口令。

## 环境模板

- 构建期不需要环境变量；如后续引入，使用 `.env.example` 提供空值模板，真实值放本机且不入库。
