import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { getBank, getTrack, stripTrackId } from '../data/db.js';
import { enrichWords, formatPos } from '../data/dict.js';

/** 净化导出的词库 TXT 文件名，避免非法字符与重复 `.txt.txt` */
export function sanitizeExportFileName(bankName) {
  let clean = String(bankName ?? '').trim();
  clean = clean.replace(/\.txt$/i, '').trim();
  clean = clean
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim();
  if (!clean) clean = '词库';
  return `${clean}.txt`;
}

function meaningStartsWithPos(meaning, formattedPos) {
  if (!meaning || !formattedPos) return false;
  const bare = formattedPos.replace(/\./g, '').trim();
  if (!bare) return false;
  const escaped = bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped}\\s*\\.?`, 'i').test(meaning);
}

/** 格式化单行词条：`单词  释义`（严格双空格分隔，兼容 importer.js 无损回导） */
export function formatExportWordLine(wordObj, { sentence = false } = {}) {
  const word = String(wordObj?.word ?? '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!word) return '';

  let meaning = String(wordObj?.meaning ?? '')
    .replace(/\r?\n+/g, '；')
    .replace(/\s+/g, ' ')
    .trim();

  if (!sentence && meaning && wordObj?.pos) {
    const pos = formatPos(wordObj.pos);
    if (pos && !meaningStartsWithPos(meaning, pos)) {
      meaning = `${pos} ${meaning}`;
    }
  }

  return meaning ? `${word}  ${meaning}` : word;
}

/** 将整份词条列表转换为一行一词的纯文本内容 */
export function buildBankTxtContent(words = [], { sentence = false } = {}) {
  return (words || [])
    .map((w) => formatExportWordLine(w, { sentence }))
    .filter(Boolean)
    .join('\n');
}

function downloadTextBlob(text, fileName) {
  if (typeof document === 'undefined' || typeof URL?.createObjectURL !== 'function') return;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * 一键导出任意词库 / 句库 / 难词本为 `<词库名字>.txt`：
 * - 主顺序取自基础顺序轨 `getTrack(baseId)`
 * - 单词库经 `enrichWords()` 补全（改过的词库释义优先，裸词自动带上词典显示的释义）
 * - 原生端走 `Filesystem.writeFile(Encoding.UTF8)` + `Share.share` 并在 `finally` 删除临时文件
 */
export async function exportBankToTxt(bankId) {
  const baseId = stripTrackId(bankId);
  const [bank, track] = await Promise.all([getBank(baseId), getTrack(baseId)]);
  if (!bank || !track?.words?.length) {
    throw new Error('词库还是空的，暂无可导出的词条');
  }

  const sentence = (bank.kind || 'word') === 'sentence';
  const displayMap = sentence ? null : await enrichWords(track.words);
  const orderedWords = track.words.map((w) => displayMap?.get(w.id) || w);
  const text = buildBankTxtContent(orderedWords, { sentence });
  const fileName = sanitizeExportFileName(bank.name);
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    const res = await Filesystem.writeFile({
      path: fileName,
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    try {
      await Share.share({
        title: fileName,
        text: `${bank.name}（${orderedWords.length} ${sentence ? '句' : '词'}）`,
        files: [res.uri],
        dialogTitle: `保存或分享 ${fileName}`,
      });
    } catch (_) {
      // 用户取消分享不算失败
    } finally {
      try {
        await Filesystem.deleteFile({ path: fileName, directory: Directory.Cache });
      } catch (_) {
        // 清理临时缓存失败不影响导出结果
      }
    }
  } else {
    downloadTextBlob(text, fileName);
  }

  return {
    native: isNative,
    fileName,
    count: orderedWords.length,
    text,
  };
}
