import JSZip from 'jszip';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { exportAll, importAll, kvGet, kvSet } from '../data/db.js';
import { listTtsEntries, importTtsEntries, getTtsStats } from '../data/ttsCache.js';
import { now } from '../core/clock.js';
import { dateKey } from '../core/dates.js';

function stamp(ts = now()) {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dateKey(ts).replace(/-/g, '')}-${hh}${mm}`;
}

function jsonName() {
  return `qibianci-backup-${dateKey(now())}.json`;
}

function zipName() {
  return `qibianci-backup-${stamp()}.zip`;
}

function bytesOf(text) {
  return new TextEncoder().encode(String(text)).length;
}

/** 预计文件大小（字节）：JSON + 缓存音频 */
export async function estimateBackupSize({ includeTts = true } = {}) {
  const data = await exportAll();
  let bytes = bytesOf(JSON.stringify(data));
  if (includeTts) {
    const stats = await getTtsStats();
    bytes += stats.bytes + stats.count * 160;
  }
  return bytes;
}

/** 把 Blob 转成纯 Base64 字符串（不带 data: 前缀） */
export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error || new Error('读取音频失败'));
    reader.readAsDataURL(blob);
  });
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function writeAndShare(name, data, { base64 = false } = {}) {
  const result = await Filesystem.writeFile({
    path: name,
    data,
    directory: Directory.Cache,
    recursive: true,
  });
  try {
    await Share.share({
      title: '七遍词备份',
      text: '七遍词数据备份',
      files: [result.uri],
      dialogTitle: '保存或分享备份',
    });
  } catch (err) {
    // 用户取消分享不算失败
  } finally {
    try {
      await Filesystem.deleteFile({ path: name, directory: Directory.Cache });
    } catch (err) {
      // 临时文件删除失败不影响备份
    }
  }
  return result;
}

async function buildZip(data, { onProgress } = {}) {
  const zip = new JSZip();
  const entries = await listTtsEntries();
  const index = {};
  for (const row of entries) {
    index[row.key] = row.meta || {
      text: '',
      per: 0,
      spd: 5,
      pit: 5,
      vol: 5,
      size: row.size,
      createdAt: row.createdAt,
    };
  }
  zip.file('backup.json', JSON.stringify(data));
  zip.file('tts/index.json', JSON.stringify(index));
  for (let i = 0; i < entries.length; i += 1) {
    const row = entries[i];
    const buffer = await row.blob.arrayBuffer();
    zip.file(`tts/${row.key}.mp3`, buffer, { binary: true, compression: 'STORE' });
    onProgress?.({ phase: 'pack', done: i + 1, total: entries.length });
    if ((i + 1) % 50 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  onProgress?.({ phase: 'zip', done: entries.length, total: entries.length });
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return { blob, count: entries.length };
}

/**
 * 生成完整 ZIP 备份 Blob（含词库、句库、学习进度、打卡、设置及全部发音缓存；默认不含任何密钥）。
 */
export async function buildBackupZipBlob({ includeTts = true, includeKeys = false, onProgress } = {}) {
  const data = await exportAll({ includeKeys });
  const bankCount = Array.isArray(data.banks) ? data.banks.length : 0;
  const wordCount = Array.isArray(data.tracks)
    ? data.tracks.filter((t) => t && !String(t.trackId || '').endsWith(':rnd'))
      .reduce((sum, t) => sum + (Array.isArray(t.words) ? t.words.length : 0), 0)
    : 0;

  if (!includeTts) {
    const zip = new JSZip();
    zip.file('backup.json', JSON.stringify(data));
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    return {
      blob,
      count: 0,
      summary: { bankCount, wordCount, audioCount: 0 },
    };
  }

  const { blob, count } = await buildZip(data, { onProgress });
  return {
    blob,
    count,
    summary: { bankCount, wordCount, audioCount: count },
  };
}

/**
 * 导出备份。includeTts=false 时导出原来的纯 JSON；true 时导出 zip。
 */
export async function exportBackup({ includeTts = true, includeKeys = false, onProgress } = {}) {
  if (!includeTts) {
    const data = await exportAll({ includeKeys });
    const json = JSON.stringify(data, null, 2);
    const name = jsonName();
    if (Capacitor.isNativePlatform()) {
      await writeAndShare(name, json);
    } else {
      downloadBlob(new Blob([json], { type: 'application/json' }), name);
    }
    return { native: Capacitor.isNativePlatform(), fileName: name, json, count: 0 };
  }

  const { blob, count } = await buildBackupZipBlob({ includeTts: true, includeKeys, onProgress });
  const name = zipName();
  if (Capacitor.isNativePlatform()) {
    const base64 = await blobToBase64(blob);
    await writeAndShare(name, base64, { base64: true });
  } else {
    downloadBlob(blob, name);
  }
  return { native: Capacitor.isNativePlatform(), fileName: name, count };
}

function validateBackup(data) {
  if (!data || data.app !== 'qibianci') {
    throw new Error('这不是七遍词的备份文件');
  }
  if (!Array.isArray(data.banks) || !Array.isArray(data.tracks) || !Array.isArray(data.kv)) {
    throw new Error('备份文件格式不正确');
  }
  return data;
}

async function importDataPreservingKeys(data) {
  const hadBaidu = data.kv.some((row) => row?.key === 'baiduKeys');
  const hadTencent = data.kv.some((row) => row?.key === 'tencentTtsKeys');
  const existingBaidu = hadBaidu ? null : await kvGet('baiduKeys', null);
  const existingTencent = hadTencent ? null : await kvGet('tencentTtsKeys', null);
  const existingWebDav = await kvGet('webdavConfig', null);
  const existingCloudState = await kvGet('cloudBackupState', null);

  // 云端备份不包含本地凭据；即使导入旧包也保留当前本机的 WebDAV 配置
  const sanitizedData = {
    ...data,
    kv: data.kv.filter((row) => row?.key !== 'webdavConfig' && row?.key !== 'cloudBackupState'),
  };
  await importAll(sanitizedData);
  if (!hadBaidu && existingBaidu) {
    await kvSet('baiduKeys', existingBaidu);
  }
  if (!hadTencent && existingTencent) {
    await kvSet('tencentTtsKeys', existingTencent);
  }
  if (existingWebDav) {
    await kvSet('webdavConfig', existingWebDav);
  }
  if (existingCloudState) {
    await kvSet('cloudBackupState', existingCloudState);
  }
}

async function importZip(buffer, { onProgress } = {}) {
  const zip = await JSZip.loadAsync(buffer);
  const backupFile = zip.file('backup.json');
  if (!backupFile) throw new Error('zip 备份里没有 backup.json');
  const data = validateBackup(JSON.parse(await backupFile.async('string')));
  await importDataPreservingKeys(data);

  let index = {};
  const indexFile = zip.file('tts/index.json');
  if (indexFile) {
    try {
      index = JSON.parse(await indexFile.async('string')) || {};
    } catch (err) {
      index = {};
    }
  }
  const audioFiles = Object.keys(zip.files)
    .filter((name) => /^tts\/[^/]+\.mp3$/.test(name))
    .sort();
  let imported = 0;
  let skipped = 0;
  const batchSize = 40;
  for (let start = 0; start < audioFiles.length; start += batchSize) {
    const names = audioFiles.slice(start, start + batchSize);
    const entries = [];
    for (const name of names) {
      const key = name.slice(4, -4);
      const blob = await zip.file(name).async('blob');
      entries.push({ key, blob, meta: index[key] || { size: blob.size, createdAt: Date.now() } });
    }
    const res = await importTtsEntries(entries);
    imported += res.imported;
    skipped += res.skipped;
    onProgress?.({ done: Math.min(start + names.length, audioFiles.length), total: audioFiles.length });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return { kind: 'zip', audio: { imported, skipped, total: audioFiles.length } };
}

/**
 * 从二进制缓冲区恢复备份（同时支持纯 JSON 与 ZIP），供本地文件导入与云端快照回滚复用。
 */
export async function restoreBackupFromBuffer(buffer, { fileName = '', onProgress } = {}) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const isZip = (bytes[0] === 0x50 && bytes[1] === 0x4b) || /\.zip$/i.test(fileName || '');
  if (isZip) return importZip(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { onProgress });

  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(bytes));
  } catch (err) {
    throw new Error('备份文件不是有效的 JSON');
  }
  validateBackup(data);
  await importDataPreservingKeys(data);
  return { kind: 'json', audio: { imported: 0, skipped: 0, total: 0 } };
}

/**
 * 导入备份：同时接受旧版纯 JSON 和新版 zip。
 */
export async function restoreBackupFromFile(file, { onProgress } = {}) {
  const buffer = await file.arrayBuffer();
  return restoreBackupFromBuffer(buffer, { fileName: file.name || '', onProgress });
}

/** 兼容旧调用：纯 JSON 文本 */
export async function restoreBackupFromText(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error('备份文件不是有效的 JSON');
  }
  validateBackup(data);
  await importDataPreservingKeys(data);
  return data;
}
