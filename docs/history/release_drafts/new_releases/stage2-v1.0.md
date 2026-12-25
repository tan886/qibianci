## 版本基本信息

| 字段 | 内容 |
|---|---|
| 版本名称 | **Stage 2** |
| versionName | `1.0` |
| versionCode | `1` |
| 发布日期 | `2026-11-22 17:06:12 +0800` |
| 发布类型 | 正式历史版本（仅 APK） |
| 对应开发阶段 | 第一阶段：原型与基础闭环 |
| 对应 Git Tag | `stage2-v1.0`（孤立历史归档分支 `history/pre-git-archive`，`39e04b96e3`，树内 `1` 文件） |
| 包名 / 架构 | `com.qibianci.app` / `arm64-v8a` |
| 签名证书 SHA-256 | `738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed` |
| 资料来源 | 档案一 `04_RELEASE_APK/Stage2-Stage7/` |
| 完整程度 | 部分完整（原版 APK 完整；精确源码缺失） |

## 新增功能

- 落地首页、词库切换弹层、顺序/固定乱序双轨卡片、分份弹层与重新分份、词表导入页、待复习列表与 Capacitor Android 壳。

## 功能优化

- 从 Stage 1 纯数据层原型推进至可安装运行的 Android 首版界面框架。

## Bug 修复

- 无独立变更报告记录（无源码与独立 Bug 文档）。

## 技术更新

- **数据库**：IndexedDB `qibianci` v1
- 确立包名 `com.qibianci.app` 与固定调试签名证书（SHA-256 `738c7b68...`）；APK 实测 `versionCode=1`、`versionName="1.0"`。

## 测试情况

- **自动化测试**：无独立自动化测试报告留存
- **模拟器测试**：无
- **真机测试**：未验证

## 安装说明

- **系统与数据兼容**：Android 7.0+（`minSdk 24`），`arm64-v8a`，IndexedDB `qibianci` v1。
- **同证书签名说明**：本版本与全系列历史包（`Stage 2` 至 `v0.19.23`）使用同一调试签名证书（SHA-256：`738c7b68d0af535be19234b480d5ec83235e69521aba614cec14147f8ead9eed`），仅支持 **`versionCode` 由低向高**覆盖安装保留数据。
- **严禁直接降级**：切勿在高版本（如 `v0.19.23 / vc43`）上直接安装本旧包，Android 会拒绝降级；强制卸载重装会永久清空本地 IndexedDB 学习记录、词库与 TTS 缓存。本归档 Release 仅供历史溯源与空白测试环境复现。

## 下载附件

> ⚠️ **精确源码缺失声明**：本版本在双份历史档案中未保留精确源码包。为严格遵守版本真实性，对应的 Git 归档 Tag（`history/pre-git-archive` 分支）仅包含 `SOURCE_MISSING_NOTICE.md` 说明文件，**绝不以其他版本源码冒充**。

- **原版 APK**：`qibianci-stage2.apk`｜大小：`4,160,440` 字节｜SHA-256：`ecc71bd12003428aa630fd891cbda2d10a3471ddaf626b9d69db77f91de26bd2`
- **校验文件**：`SHA256SUMS.txt`


## 已知问题

- 精确源码缺失（Stage 3 之前未入 Git）；早期第一阶段 5 份旧文档误写 versionName 为空（已按 APK 实测 `1.0` 纠正）。
