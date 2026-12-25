#!/usr/bin/env bash
# 七遍词 Qibianci 一键历史 Releases 补全脚本（幂等、不覆盖已有 Tag、不删除旧附件）
# 请在已挂载 tan886/qibianci 写权限的 GitHub 环境中运行（需传入 staging 附件目录路径）。
set -euo pipefail
REPO="tan886/qibianci"
STAGING_DIR="${1:-/home/antigravity/archive_audit/release_staging}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> 1. 推送孤立历史归档分支与 20 个新历史 Tags（绝不强推、绝不碰旧 Tag）"
git push origin history/pre-git-archive
for t in stage2-v1.0 v0.3.0 v0.4.0 v0.5.0 v0.6.0 v0.7.0 v0.8.0 v0.9.0 v0.10.0 v0.11.0 v0.12.0 v0.13.0 v0.14.0 v0.15.0 v0.16.0 v0.17.0 v0.18.0 v0.18.1 v0.19.0 v0.19.1; do
  git push origin "$t"
done

echo "==> 2. 创建 20 个缺失的独立历史 GitHub Releases"
if gh release view "stage2-v1.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] stage2-v1.0 already exists"
else
  gh release create "stage2-v1.0" -R "$REPO" --title "stage2-v1.0 (Stage 2 / vc1) 首页、词库双轨、分份导入与 Capacitor 壳 [精确源码缺失]" --notes-file "$SCRIPT_DIR/new_releases/stage2-v1.0.md" --latest=false "$STAGING_DIR/stage2-v1.0/qibianci-stage2.apk" "$STAGING_DIR/stage2-v1.0/SHA256SUMS.txt"
  echo "  [created] stage2-v1.0"
fi
if gh release view "v0.3.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.3.0 already exists"
else
  gh release create "v0.3.0" -R "$REPO" --title "v0.3.0 (Stage 3 / vc3) 沉浸式背词卡、学习页、草稿恢复与设置页" --notes-file "$SCRIPT_DIR/new_releases/v0.3.0.md" --latest=false "$STAGING_DIR/v0.3.0/qibianci-stage3.apk" "$STAGING_DIR/v0.3.0/qibianci-stage3-source-sanitized.zip" "$STAGING_DIR/v0.3.0/SHA256SUMS.txt"
  echo "  [created] v0.3.0"
fi
if gh release view "v0.4.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.4.0 already exists"
else
  gh release create "v0.4.0" -R "$REPO" --title "v0.4.0 (Stage 4 / vc4) 复习会话、三键规则、智能加练与 60 词回看 [精确源码缺失]" --notes-file "$SCRIPT_DIR/new_releases/v0.4.0.md" --latest=false "$STAGING_DIR/v0.4.0/qibianci-stage4.apk" "$STAGING_DIR/v0.4.0/SHA256SUMS.txt"
  echo "  [created] v0.4.0"
fi
if gh release view "v0.5.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.5.0 already exists"
else
  gh release create "v0.5.0" -R "$REPO" --title "v0.5.0 (Stage 5 / vc5) 词表页、速刷模式、难词本与自主复习" --notes-file "$SCRIPT_DIR/new_releases/v0.5.0.md" --latest=false "$STAGING_DIR/v0.5.0/qibianci-stage5.apk" "$STAGING_DIR/v0.5.0/qibianci-stage5-source-sanitized.zip" "$STAGING_DIR/v0.5.0/SHA256SUMS.txt"
  echo "  [created] v0.5.0"
fi
if gh release view "v0.6.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.6.0 already exists"
else
  gh release create "v0.6.0" -R "$REPO" --title "v0.6.0 (Stage 6 / vc6) 学习趋势卡、打卡连续天数、JSON 备份与本地提醒" --notes-file "$SCRIPT_DIR/new_releases/v0.6.0.md" --latest=false "$STAGING_DIR/v0.6.0/qibianci-stage6.apk" "$STAGING_DIR/v0.6.0/qibianci-stage6-source-sanitized.zip" "$STAGING_DIR/v0.6.0/SHA256SUMS.txt"
  echo "  [created] v0.6.0"
fi
if gh release view "v0.7.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.7.0 already exists"
else
  gh release create "v0.7.0" -R "$REPO" --title "v0.7.0 (Stage 7 / vc7) 拼写模式、WebView 发音与音标/音节显示" --notes-file "$SCRIPT_DIR/new_releases/v0.7.0.md" --latest=false "$STAGING_DIR/v0.7.0/qibianci-stage7.apk" "$STAGING_DIR/v0.7.0/qibianci-stage7-source-sanitized.zip" "$STAGING_DIR/v0.7.0/SHA256SUMS.txt"
  echo "  [created] v0.7.0"
fi
if gh release view "v0.8.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.8.0 already exists"
else
  gh release create "v0.8.0" -R "$REPO" --title "v0.8.0 (R1 / vc8) 卡片默认收起原位展开、计数式趋势与极速自测" --notes-file "$SCRIPT_DIR/new_releases/v0.8.0.md" --latest=false "$STAGING_DIR/v0.8.0/qibianci-r1.apk" "$STAGING_DIR/v0.8.0/qibianci-r1-source-sanitized.zip" "$STAGING_DIR/v0.8.0/SHA256SUMS.txt"
  echo "  [created] v0.8.0"
fi
if gh release view "v0.9.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.9.0 already exists"
else
  gh release create "v0.9.0" -R "$REPO" --title "v0.9.0 (R2 / vc9) 百度智能云 TTS、IndexedDB v2 音频缓存与 ZIP 备份" --notes-file "$SCRIPT_DIR/new_releases/v0.9.0.md" --latest=false "$STAGING_DIR/v0.9.0/qibianci-r2.apk" "$STAGING_DIR/v0.9.0/qibianci-r2-source-sanitized.zip" "$STAGING_DIR/v0.9.0/SHA256SUMS.txt"
  echo "  [created] v0.9.0"
fi
if gh release view "v0.10.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.10.0 already exists"
else
  gh release create "v0.10.0" -R "$REPO" --title "v0.10.0 (R3 / vc10) 离线词典（IndexedDB v3）、ECDICT 预设与手动加词" --notes-file "$SCRIPT_DIR/new_releases/v0.10.0.md" --latest=false "$STAGING_DIR/v0.10.0/qibianci-r3.apk" "$STAGING_DIR/v0.10.0/qibianci-r3-source-sanitized.zip" "$STAGING_DIR/v0.10.0/SHA256SUMS.txt"
  echo "  [created] v0.10.0"
fi
if gh release view "v0.11.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.11.0 already exists"
else
  gh release create "v0.11.0" -R "$REPO" --title "v0.11.0 (R4 / vc11) 单词/句子双模式、首页双 Tab 与句子导入背诵" --notes-file "$SCRIPT_DIR/new_releases/v0.11.0.md" --latest=false "$STAGING_DIR/v0.11.0/qibianci-r4.apk" "$STAGING_DIR/v0.11.0/qibianci-r4-source-sanitized.zip" "$STAGING_DIR/v0.11.0/SHA256SUMS.txt"
  echo "  [created] v0.11.0"
fi
if gh release view "v0.12.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.12.0 already exists"
else
  gh release create "v0.12.0" -R "$REPO" --title "v0.12.0 (R5 / vc12) R1–R5 全量回归与 Stage 7 旧备份迁移收尾" --notes-file "$SCRIPT_DIR/new_releases/v0.12.0.md" --latest=false "$STAGING_DIR/v0.12.0/qibianci-r5.apk" "$STAGING_DIR/v0.12.0/qibianci-r5-source-sanitized.zip" "$STAGING_DIR/v0.12.0/SHA256SUMS.txt"
  echo "  [created] v0.12.0"
fi
if gh release view "v0.13.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.13.0 already exists"
else
  gh release create "v0.13.0" -R "$REPO" --title "v0.13.0 (R6 / vc13) 百度/腾讯双云 TTS 统一引擎、句子看中背英与震动反馈" --notes-file "$SCRIPT_DIR/new_releases/v0.13.0.md" --latest=false "$STAGING_DIR/v0.13.0/qibianci-r6.apk" "$STAGING_DIR/v0.13.0/qibianci-r6-source-sanitized.zip" "$STAGING_DIR/v0.13.0/SHA256SUMS.txt"
  echo "  [created] v0.13.0"
fi
if gh release view "v0.14.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.14.0 already exists"
else
  gh release create "v0.14.0" -R "$REPO" --title "v0.14.0 (R7 / vc14) 学习页单词自动发音与趋势按内容类型双视图" --notes-file "$SCRIPT_DIR/new_releases/v0.14.0.md" --latest=false "$STAGING_DIR/v0.14.0/qibianci-r7.apk" "$STAGING_DIR/v0.14.0/qibianci-r7-source-sanitized.zip" "$STAGING_DIR/v0.14.0/SHA256SUMS.txt"
  echo "  [created] v0.14.0"
fi
if gh release view "v0.15.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.15.0 already exists"
else
  gh release create "v0.15.0" -R "$REPO" --title "v0.15.0 (R8 / vc15) 复习全入口自动发音与规则版句子逐词解析" --notes-file "$SCRIPT_DIR/new_releases/v0.15.0.md" --latest=false "$STAGING_DIR/v0.15.0/qibianci-r8.apk" "$STAGING_DIR/v0.15.0/qibianci-r8-source-sanitized.zip" "$STAGING_DIR/v0.15.0/SHA256SUMS.txt"
  echo "  [created] v0.15.0"
fi
if gh release view "v0.16.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.16.0 already exists"
else
  gh release create "v0.16.0" -R "$REPO" --title "v0.16.0 (R9 / vc16) winkNLP 离线句法分析、词形还原修复与词句在线编辑" --notes-file "$SCRIPT_DIR/new_releases/v0.16.0.md" --latest=false "$STAGING_DIR/v0.16.0/qibianci-r9.apk" "$STAGING_DIR/v0.16.0/qibianci-r9-source-sanitized.zip" "$STAGING_DIR/v0.16.0/SHA256SUMS.txt"
  echo "  [created] v0.16.0"
fi
if gh release view "v0.17.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.17.0 already exists"
else
  gh release create "v0.17.0" -R "$REPO" --title "v0.17.0 (R10 / vc17) Android 原生系统 TTS + llama.cpp 本地 AI 助手" --notes-file "$SCRIPT_DIR/new_releases/v0.17.0.md" --latest=false "$STAGING_DIR/v0.17.0/qibianci-r10.apk" "$STAGING_DIR/v0.17.0/R10_MINIMAL_SOURCE.zip" "$STAGING_DIR/v0.17.0/R10_FULL_SOURCE.zip" "$STAGING_DIR/v0.17.0/SHA256SUMS.txt"
  echo "  [created] v0.17.0"
fi
if gh release view "v0.18.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.18.0 already exists"
else
  gh release create "v0.18.0" -R "$REPO" --title "v0.18.0 (R11 / R11-fix1 / vc18) 5 款 Qwen2.5 多模型目录、断点下载与 -O3 修复 [精确源码缺失]" --notes-file "$SCRIPT_DIR/new_releases/v0.18.0.md" --latest=false "$STAGING_DIR/v0.18.0/qibianci-r11-0.18.0-vc18.apk" "$STAGING_DIR/v0.18.0/SHA256SUMS.txt"
  echo "  [created] v0.18.0"
fi
if gh release view "v0.18.1" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.18.1 already exists"
else
  gh release create "v0.18.1" -R "$REPO" --title "v0.18.1 (R11.1 / vc19) 恢复句子手动朗读英文、通用 AI 提示词优化与 7B 内存提示" --notes-file "$SCRIPT_DIR/new_releases/v0.18.1.md" --latest=false "$STAGING_DIR/v0.18.1/qibianci-r11.apk" "$STAGING_DIR/v0.18.1/qibianci-r11-source.zip" "$STAGING_DIR/v0.18.1/SHA256SUMS.txt"
  echo "  [created] v0.18.1"
fi
if gh release view "v0.19.0" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.19.0 already exists"
else
  gh release create "v0.19.0" -R "$REPO" --title "v0.19.0 (R11.2 / vc20) 默认启用 Vulkan 后端、四模式策略与模型性能页 [精确源码缺失]" --notes-file "$SCRIPT_DIR/new_releases/v0.19.0.md" --latest=false "$STAGING_DIR/v0.19.0/qibianci-r11.2.apk" "$STAGING_DIR/v0.19.0/SHA256SUMS.txt"
  echo "  [created] v0.19.0"
fi
if gh release view "v0.19.1" -R "$REPO" >/dev/null 2>&1; then
  echo "  [skip] v0.19.1 already exists"
else
  gh release create "v0.19.1" -R "$REPO" --title "v0.19.1 (R11.2.1 / vc21) 修复聊天 ReferenceError、JNI 全量异常捕获与显存预检" --notes-file "$SCRIPT_DIR/new_releases/v0.19.1.md" --latest=false "$STAGING_DIR/v0.19.1/qibianci-r11.2.1.apk" "$STAGING_DIR/v0.19.1/qibianci-r11.2.1-source.zip" "$STAGING_DIR/v0.19.1/SHA256SUMS.txt"
  echo "  [created] v0.19.1"
fi


echo "==> 3a. 幂等补充已有 Release 缺失的源码包与校验文件（绝不覆盖/删除旧附件）"
upload_if_missing() {
  local tag="$1"
  local file="$2"
  local fname
  fname="$(basename "$file")"
  if [[ ! -f "$file" ]]; then
    echo "  [warn] missing supplement file: $file"
    return 0
  fi
  if gh release view "$tag" -R "$REPO" --json assets --jq '.assets[].name' | grep -Fxq "$fname"; then
    echo "  [skip] $tag already has $fname"
  else
    gh release upload "$tag" -R "$REPO" "$file"
    echo "  [uploaded] $tag <- $fname"
  fi
}
upload_if_missing "v0.19.2" "$STAGING_DIR/supplements/v0.19.2/qibianci-r11.2.2-source.zip"
upload_if_missing "v0.19.2" "$STAGING_DIR/supplements/v0.19.2/SHA256SUMS.txt"
upload_if_missing "v0.19.3" "$STAGING_DIR/supplements/v0.19.3/SHA256SUMS.txt"
upload_if_missing "v0.19.4" "$STAGING_DIR/supplements/v0.19.4/SHA256SUMS.txt"
upload_if_missing "v0.19.5" "$STAGING_DIR/supplements/v0.19.5/SHA256SUMS.txt"

echo "==> 3. 无损规范化已有 23 个 Releases 正文（原文已折叠保留，不删除旧附件）"
gh release edit "v0.19.23" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.23.md" --latest=true
gh release edit "v0.19.22" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.22.md" --latest=false
gh release edit "v0.19.21" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.21.md" --latest=false
gh release edit "v0.19.20" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.20.md" --latest=false
gh release edit "v0.19.19" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.19.md" --latest=false
gh release edit "v0.19.18" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.18.md" --latest=false
gh release edit "v0.19.17" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.17.md" --latest=false
gh release edit "v0.19.16" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.16.md" --latest=false
gh release edit "v0.19.15" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.15.md" --latest=false
gh release edit "v0.19.14" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.14.md" --latest=false
gh release edit "v0.19.13" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.13.md" --latest=false
gh release edit "v0.19.12" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.12.md" --latest=false
gh release edit "v0.19.11" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.11.md" --latest=false
gh release edit "v0.19.10" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.10.md" --latest=false
gh release edit "v0.19.9" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.9.md" --latest=false
gh release edit "v0.19.8" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.8.md" --latest=false
gh release edit "v0.19.7" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.7.md" --latest=false
gh release edit "v0.19.6" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.6.md" --latest=false
gh release edit "v0.19.5" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.5.md" --latest=false
gh release edit "v0.19.4" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.4.md" --latest=false
gh release edit "v0.19.3" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.3.md" --latest=false
gh release edit "v0.19.2" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/v0.19.2.md" --latest=false
gh release edit "archive-r9-to-r11.2.1" -R "$REPO" --notes-file "$SCRIPT_DIR/existing_revisions/archive-r9-to-r11.2.1.md" --latest=false

echo "==> 4. 推送 main 分支历史文档更新（不移动 v0.19.23 Tag）"
git push origin main
echo "==> 完成！请访问 https://github.com/tan886/qibianci/releases 验收全部 43 个 Releases。"
