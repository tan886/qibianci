import JSZip from 'jszip';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { kvGet, kvSet } from '../data/db.js';
import { exportAllDictEntries, importDictEntriesBatch } from '../data/dict.js';
import { dateKey } from '../core/dates.js';
import { now } from '../core/clock.js';
import { buildBackupZipBlob, blobToBase64, restoreBackupFromBuffer } from './backup.js';
import {
  DEFAULT_WEBDAV_URL,
  DEFAULT_WEBDAV_DIR,
  normalizeWebDavBaseUrl,
  normalizeRemoteDir,
  joinWebDavUrl,
  parseWebDavListXml,
  getWebDavClient,
  isWebDavSupported,
} from './webdav.js';

export const WEBDAV_CONFIG_KEY = 'webdavConfig';
export const CLOUD_BACKUP_STATE_KEY = 'cloudBackupState';
export const MANIFEST_FILE_NAME = 'manifest.json';
export const DICT_BACKUP_FILE_NAME = 'qibianci-dict.zip';
export const DICT_META_FILE_NAME = 'qibianci-dict-meta.json';
export const AUTO_RETRY_COOLDOWN_MS = 15 * 60 * 1000;

export const DEFAULT_WEBDAV_CONFIG = {
  enabled: false,
  url: DEFAULT_WEBDAV_URL,
  remoteDir: DEFAULT_WEBDAV_DIR,
  username: '',
  password: '',
  wifiOnly: false, // 默认允许手机流量 + Wi-Fi 自动上传，可随时切为仅 Wi-Fi
  retentionCount: 30, // 默认保留最近 30 次每日快照；0 表示永久保存不自动清理
};

export const DEFAULT_CLOUD_STATE = {
  lastSuccessDate: '',
  lastSuccessAt: 0,
  lastAttemptAt: 0,
  lastFailedAt: 0,
  lastError: '',
  lastFileName: '',
  lastSizeBytes: 0,
  lastReason: '',
};

let activeJob = null;

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function normalizeRetentionCount(value) {
  if (value === '' || value === null || value === undefined) return 30;
  const n = Number.parseInt(String(value), 10);
  if (!Number.isFinite(n) || n < 0) return 30;
  if (n === 0) return 0; // 永久保存
  return Math.min(3650, n);
}

export function dailyBackupFileName(dateStr = dateKey(now())) {
  const clean = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr)) ? String(dateStr) : dateKey(now());
  return `qibianci-daily-${clean}.zip`;
}

export function pinnedBackupFileName(ts = now()) {
  const d = new Date(ts);
  const stamp = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
  return `qibianci-pin-${stamp}.zip`;
}

export function classifyBackupFileName(fileName) {
  const name = String(fileName || '');
  if (!name || name.toLowerCase() === DICT_BACKUP_FILE_NAME.toLowerCase()) {
    return { kind: 'ignore', date: '' };
  }
  const dailyMatch = name.match(/^qibianci-daily-(\d{4}-\d{2}-\d{2})\.zip$/i);
  if (dailyMatch) {
    return { kind: 'daily', date: dailyMatch[1] };
  }
  const pinMatch = name.match(/^qibianci-pin-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(\d{2})\.zip$/i);
  if (pinMatch) {
    return { kind: 'pin', date: pinMatch[1], time: `${pinMatch[2]}:${pinMatch[3]}:${pinMatch[4]}` };
  }
  if (/^qibianci-.*\.zip$/i.test(name)) {
    return { kind: 'other', date: '' };
  }
  return { kind: 'ignore', date: '' };
}

/**
 * 计算超过保留次数的旧每日快照：
 * - retentionCount <= 0 代表永久保留，返回 []
 * - 固定快照（pin）永远不会被选中清理
 */
export function selectSnapshotsToPrune(snapshots = [], retentionCount = 30) {
  const limit = normalizeRetentionCount(retentionCount);
  if (limit === 0) return [];

  const dailies = (snapshots || [])
    .filter((s) => s && (s.kind === 'daily' || classifyBackupFileName(s.fileName).kind === 'daily'))
    .slice()
    .sort((a, b) => {
      const da = String(a.date || classifyBackupFileName(a.fileName).date || '');
      const db = String(b.date || classifyBackupFileName(b.fileName).date || '');
      if (da !== db) return db.localeCompare(da);
      return (Number(b.createdAt || b.lastModified) || 0) - (Number(a.createdAt || a.lastModified) || 0);
    });

  return dailies.slice(limit);
}

/**
 * 合并云端 manifest.json 元数据与 PROPFIND 真实文件列表：
 * 即使换机或 manifest 损坏，仍可完整列出所有可回滚的云端快照。
 */
export function mergeManifestAndRemoteFiles(manifestItems = [], remoteFiles = []) {
  const metaMap = new Map();
  for (const item of manifestItems || []) {
    if (item && item.fileName) metaMap.set(item.fileName, item);
  }

  const out = [];
  for (const rf of remoteFiles || []) {
    if (!rf || !rf.fileName || rf.fileName === MANIFEST_FILE_NAME) continue;
    const cls = classifyBackupFileName(rf.fileName);
    if (cls.kind === 'ignore') continue;
    const meta = metaMap.get(rf.fileName) || {};
    const kind = meta.kind === 'pin' || cls.kind === 'pin' ? 'pin' : (cls.kind === 'daily' ? 'daily' : 'other');
    const createdAt = Number(meta.createdAt || rf.lastModified || 0);
    out.push({
      fileName: rf.fileName,
      kind,
      date: meta.date || cls.date || (createdAt ? dateKey(createdAt) : ''),
      createdAt,
      size: Number(rf.size || meta.size || 0),
      note: String(meta.note || '').trim(),
      bankCount: Number(meta.bankCount || 0),
      wordCount: Number(meta.wordCount || 0),
      audioCount: Number(meta.audioCount || 0),
      appVersion: String(meta.appVersion || ''),
    });
  }

  return out.sort((a, b) => {
    if (a.kind === 'pin' && b.kind !== 'pin') return -1;
    if (a.kind !== 'pin' && b.kind === 'pin') return 1;
    if (a.date !== b.date) return String(b.date).localeCompare(String(a.date));
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

export function shouldRunAutoBackup({
  config,
  state,
  today = dateKey(now()),
  nowMs = now(),
  online = true,
  isWifi = true,
} = {}) {
  if (!config?.enabled) return { ok: false, reason: 'disabled' };
  if (!String(config.url || '').trim() || !String(config.username || '').trim() || !String(config.password || '')) {
    return { ok: false, reason: 'unconfigured' };
  }
  if (!online) return { ok: false, reason: 'offline' };
  if (config.wifiOnly && !isWifi) return { ok: false, reason: 'wifi_only' };
  if (state?.lastSuccessDate === today) return { ok: false, reason: 'already_backed_up' };
  const lastFail = Number(state?.lastFailedAt || 0);
  if (lastFail > 0 && nowMs - lastFail < AUTO_RETRY_COOLDOWN_MS) {
    return { ok: false, reason: 'cooldown' };
  }
  return { ok: true, reason: 'due' };
}

export async function getCloudBackupConfig() {
  const saved = await kvGet(WEBDAV_CONFIG_KEY, {});
  return {
    ...DEFAULT_WEBDAV_CONFIG,
    ...(saved || {}),
    url: normalizeWebDavBaseUrl(saved?.url || DEFAULT_WEBDAV_URL),
    remoteDir: normalizeRemoteDir(saved?.remoteDir || DEFAULT_WEBDAV_DIR),
    wifiOnly: Boolean(saved?.wifiOnly),
    retentionCount: normalizeRetentionCount(saved?.retentionCount ?? 30),
  };
}

export async function saveCloudBackupConfig(patch = {}) {
  const current = await getCloudBackupConfig();
  const next = {
    ...current,
    ...patch,
    url: normalizeWebDavBaseUrl(patch.url ?? current.url),
    remoteDir: normalizeRemoteDir(patch.remoteDir ?? current.remoteDir),
    username: String(patch.username ?? current.username).trim(),
    password: String(patch.password ?? current.password),
    wifiOnly: Boolean(patch.wifiOnly ?? current.wifiOnly),
    retentionCount: normalizeRetentionCount(patch.retentionCount ?? current.retentionCount),
  };
  await kvSet(WEBDAV_CONFIG_KEY, next);
  return next;
}

export async function getCloudBackupState() {
  const saved = await kvGet(CLOUD_BACKUP_STATE_KEY, {});
  return { ...DEFAULT_CLOUD_STATE, ...(saved || {}) };
}

async function patchCloudState(patch) {
  const next = { ...(await getCloudBackupState()), ...patch };
  await kvSet(CLOUD_BACKUP_STATE_KEY, next);
  return next;
}

function authParams(config) {
  return {
    baseUrl: normalizeWebDavBaseUrl(config.url),
    remoteDir: normalizeRemoteDir(config.remoteDir),
    username: String(config.username || '').trim(),
    password: String(config.password || ''),
  };
}

function manifestUrlOf(config) {
  return joinWebDavUrl(config.url, normalizeRemoteDir(config.remoteDir), MANIFEST_FILE_NAME);
}

function fileUrlOf(config, fileName) {
  return joinWebDavUrl(config.url, normalizeRemoteDir(config.remoteDir), fileName);
}

async function readManifest(client, config) {
  try {
    const res = await client.downloadText({
      url: manifestUrlOf(config),
      username: config.username,
      password: config.password,
    });
    if (!res?.exists || !res?.text) return { version: 1, items: [] };
    const parsed = JSON.parse(res.text);
    return {
      version: 1,
      items: Array.isArray(parsed?.items) ? parsed.items : [],
    };
  } catch (err) {
    return { version: 1, items: [] };
  }
}

async function writeManifest(client, config, items) {
  const payload = JSON.stringify({
    version: 1,
    updatedAt: now(),
    items,
  }, null, 2);
  await client.uploadText({
    url: manifestUrlOf(config),
    text: payload,
    contentType: 'application/json; charset=utf-8',
    username: config.username,
    password: config.password,
  });
}

function base64ToBytes(b64) {
  const clean = String(b64 || '').replace(/^data:[^;]+;base64,/, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function testCloudBackupConnection(configOverride = null) {
  const config = configOverride
    ? {
      ...(await getCloudBackupConfig()),
      ...configOverride,
      url: normalizeWebDavBaseUrl(configOverride.url),
      remoteDir: normalizeRemoteDir(configOverride.remoteDir),
    }
    : await getCloudBackupConfig();
  const client = getWebDavClient();
  return client.testConnection(authParams(config));
}

export async function listCloudSnapshots(configOverride = null) {
  const config = configOverride || (await getCloudBackupConfig());
  const client = getWebDavClient();
  const listRes = await client.listFiles(authParams(config));
  const remoteFiles = parseWebDavListXml(listRes?.xml || '');
  const manifest = await readManifest(client, config);
  return mergeManifestAndRemoteFiles(manifest.items, remoteFiles);
}

export async function runCloudBackupNow({
  kind = 'daily',
  note = '',
  reason = 'manual',
  onProgress,
} = {}) {
  if (activeJob) return activeJob;

  activeJob = (async () => {
    const startedAt = now();
    const today = dateKey(startedAt);
    const config = await getCloudBackupConfig();
    if (!config.username || !config.password) {
      throw new Error('请先填写坚果云 / WebDAV 账号和应用专用密码');
    }
    if (!isWebDavSupported()) {
      throw new Error('WebDAV 云端直连需在 Android 客户端内使用');
    }

    const client = getWebDavClient();
    const fileName = kind === 'pin' ? pinnedBackupFileName(startedAt) : dailyBackupFileName(today);
    const cachePath = `cloud-backup/${fileName}`;

    await patchCloudState({ lastAttemptAt: startedAt });
    try {
      onProgress?.({ phase: 'pack', label: '正在打包全盘数据与发音缓存…' });
      const { blob, summary } = await buildBackupZipBlob({
        includeTts: true,
        includeKeys: false, // 强制排除腾讯/百度语音密钥与 WebDAV 凭据
        onProgress: ({ phase, done, total }) => {
          if (phase === 'pack') {
            onProgress?.({ phase: 'pack', label: `正在打包发音 ${done}/${total}…` });
          } else if (phase === 'zip') {
            onProgress?.({ phase: 'zip', label: '正在压缩备份包…' });
          }
        },
      });

      const base64 = await blobToBase64(blob);
      await Filesystem.writeFile({
        path: cachePath,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });

      onProgress?.({ phase: 'dir', label: '正在连接坚果云备份目录…' });
      await client.ensureDir(authParams(config));

      onProgress?.({ phase: 'upload', label: '正在上传云端备份…' });
      await client.uploadCacheFile({
        url: fileUrlOf(config, fileName),
        cachePath,
        contentType: 'application/zip',
        username: config.username,
        password: config.password,
      });

      // 更新云端清单
      onProgress?.({ phase: 'manifest', label: '正在更新快照清单…' });
      const manifest = await readManifest(client, config);
      const nextEntry = {
        fileName,
        kind: kind === 'pin' ? 'pin' : 'daily',
        date: today,
        createdAt: startedAt,
        size: blob.size,
        note: String(note || '').trim(),
        bankCount: summary.bankCount,
        wordCount: summary.wordCount,
        audioCount: summary.audioCount,
      };
      let nextItems = manifest.items.filter((x) => x && x.fileName !== fileName);
      nextItems.unshift(nextEntry);

      // 仅每日快照且上传成功后，按保留次数清理超期旧 daily 快照（绝不删除 pin 快照）
      let prunedCount = 0;
      if (kind === 'daily' && config.retentionCount > 0) {
        const listRes = await client.listFiles(authParams(config));
        const remoteFiles = parseWebDavListXml(listRes?.xml || '');
        const merged = mergeManifestAndRemoteFiles(nextItems, remoteFiles);
        const toPrune = selectSnapshotsToPrune(merged, config.retentionCount);
        for (const item of toPrune) {
          try {
            await client.deleteFile({
              url: fileUrlOf(config, item.fileName),
              username: config.username,
              password: config.password,
            });
            nextItems = nextItems.filter((x) => x.fileName !== item.fileName);
            prunedCount += 1;
          } catch (err) {
            // 单条删除失败不影响主备份成功
          }
        }
      }

      await writeManifest(client, config, nextItems);

      await patchCloudState({
        lastSuccessDate: kind === 'daily' ? today : (await getCloudBackupState()).lastSuccessDate,
        lastSuccessAt: startedAt,
        lastFailedAt: 0,
        lastError: '',
        lastFileName: fileName,
        lastSizeBytes: blob.size,
        lastReason: reason,
      });

      return {
        ok: true,
        fileName,
        size: blob.size,
        summary,
        prunedCount,
      };
    } catch (err) {
      const msg = err?.message || '云端备份失败';
      await patchCloudState({
        lastFailedAt: now(),
        lastError: msg,
        lastReason: reason,
      });
      throw err;
    } finally {
      try {
        await Filesystem.deleteFile({ path: cachePath, directory: Directory.Cache });
      } catch (err) {
        // 清理临时缓存失败不影响结果
      }
    }
  })();

  try {
    return await activeJob;
  } finally {
    activeJob = null;
  }
}

export async function pinCloudSnapshot(sourceFileName, note = '') {
  const config = await getCloudBackupConfig();
  const client = getWebDavClient();
  const destFileName = pinnedBackupFileName(now());
  const srcUrl = fileUrlOf(config, sourceFileName);
  const dstUrl = fileUrlOf(config, destFileName);
  const cachePath = `cloud-backup/pin-${Date.now()}.zip`;

  let copied = false;
  try {
    const copyRes = await client.copyFile({
      sourceUrl: srcUrl,
      destUrl: dstUrl,
      username: config.username,
      password: config.password,
    });
    copied = Boolean(copyRes?.ok);
  } catch (err) {
    copied = false;
  }

  // 若部分 WebDAV 服务禁用 COPY，则下载后重传作为兜底
  if (!copied) {
    try {
      await client.downloadToCacheFile({
        url: srcUrl,
        cachePath,
        username: config.username,
        password: config.password,
      });
      await client.uploadCacheFile({
        url: dstUrl,
        cachePath,
        contentType: 'application/zip',
        username: config.username,
        password: config.password,
      });
    } finally {
      try {
        await Filesystem.deleteFile({ path: cachePath, directory: Directory.Cache });
      } catch (err) {
        // 忽略
      }
    }
  }

  const manifest = await readManifest(client, config);
  const srcMeta = manifest.items.find((x) => x && x.fileName === sourceFileName) || {};
  const cls = classifyBackupFileName(sourceFileName);
  const pinnedEntry = {
    ...srcMeta,
    fileName: destFileName,
    kind: 'pin',
    date: srcMeta.date || cls.date || dateKey(now()),
    createdAt: now(),
    note: String(note || srcMeta.note || `固定自 ${srcMeta.date || sourceFileName}`).trim(),
  };
  const nextItems = [pinnedEntry, ...manifest.items.filter((x) => x && x.fileName !== destFileName)];
  await writeManifest(client, config, nextItems);
  return pinnedEntry;
}

export async function deleteCloudSnapshot(fileName) {
  const config = await getCloudBackupConfig();
  const client = getWebDavClient();
  await client.deleteFile({
    url: fileUrlOf(config, fileName),
    username: config.username,
    password: config.password,
  });
  const manifest = await readManifest(client, config);
  const nextItems = manifest.items.filter((x) => x && x.fileName !== fileName);
  await writeManifest(client, config, nextItems);
}

export async function restoreCloudSnapshot(fileName, { onProgress } = {}) {
  const config = await getCloudBackupConfig();
  const client = getWebDavClient();
  const cachePath = `cloud-backup/restore-${Date.now()}.zip`;
  try {
    onProgress?.({ phase: 'download', label: '正在下载云端快照…' });
    await client.downloadToCacheFile({
      url: fileUrlOf(config, fileName),
      cachePath,
      username: config.username,
      password: config.password,
    });

    onProgress?.({ phase: 'restore', label: '正在校验并恢复数据与发音…' });
    const fileRes = await Filesystem.readFile({
      path: cachePath,
      directory: Directory.Cache,
    });
    const buffer = typeof fileRes.data === 'string'
      ? base64ToBytes(fileRes.data)
      : new Uint8Array(await fileRes.data.arrayBuffer());

    return await restoreBackupFromBuffer(buffer, {
      fileName,
      onProgress: ({ done, total }) => {
        if (done % 40 === 0 || done === total) {
          onProgress?.({ phase: 'audio', label: `正在恢复发音 ${done}/${total}…` });
        }
      },
    });
  } finally {
    try {
      await Filesystem.deleteFile({ path: cachePath, directory: Directory.Cache });
    } catch (err) {
      // 忽略清理失败
    }
  }
}

export async function maybeAutoCloudBackup({ reason = 'auto' } = {}) {
  if (!isWebDavSupported() || activeJob) return { ran: false, reason: 'skipped' };
  if (typeof location !== 'undefined' && /^#\/?(memory-check|study|review-session|self-test|quickbrush)\b/.test(location.hash || '')) {
    return { ran: false, reason: 'busy_scene' };
  }
  const [config, state] = await Promise.all([getCloudBackupConfig(), getCloudBackupState()]);
  const client = getWebDavClient();
  const net = await client.getNetworkStatus();
  const gate = shouldRunAutoBackup({
    config,
    state,
    today: dateKey(now()),
    nowMs: now(),
    online: net?.connected !== false,
    isWifi: Boolean(net?.isWifi),
  });
  if (!gate.ok) return { ran: false, reason: gate.reason };

  try {
    const res = await runCloudBackupNow({ kind: 'daily', reason });
    return { ran: true, ...res };
  } catch (err) {
    return { ran: false, reason: 'error', error: err?.message || '自动备份失败' };
  }
}

/* ---------------- 离线词典单独云端备份（换机专用，不随每日自动备份重复传） ---------------- */

export async function buildDictZipBlob() {
  const entries = await exportAllDictEntries();
  if (!entries.length) {
    throw new Error('当前还没有导入离线词典');
  }
  const exportedAt = now();
  const zip = new JSZip();
  zip.file('dict-meta.json', JSON.stringify({
    version: 1,
    count: entries.length,
    exportedAt,
  }));
  zip.file('dict.json', JSON.stringify(entries));
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  return { blob, count: entries.length, exportedAt };
}

export async function restoreDictFromBuffer(buffer, { onProgress } = {}) {
  const zip = await JSZip.loadAsync(buffer);
  const dictFile = zip.file('dict.json');
  if (!dictFile) {
    throw new Error('云端词典包里缺少 dict.json');
  }
  let entries;
  try {
    entries = JSON.parse(await dictFile.async('string'));
  } catch (err) {
    throw new Error('云端词典数据已损坏，无法解析');
  }
  if (!Array.isArray(entries)) {
    throw new Error('云端词典格式不正确');
  }
  return importDictEntriesBatch(entries, { onProgress });
}

export async function getCloudDictMeta(configOverride = null) {
  const config = configOverride || (await getCloudBackupConfig());
  const client = getWebDavClient();
  let meta = null;
  try {
    const metaRes = await client.downloadText({
      url: fileUrlOf(config, DICT_META_FILE_NAME),
      username: config.username,
      password: config.password,
    });
    if (metaRes?.exists && metaRes?.text) {
      meta = JSON.parse(metaRes.text);
    }
  } catch (err) {
    meta = null;
  }

  let remoteFile = null;
  try {
    const listRes = await client.listFiles(authParams(config));
    const files = parseWebDavListXml(listRes?.xml || '');
    remoteFile = files.find((f) => f.fileName.toLowerCase() === DICT_BACKUP_FILE_NAME.toLowerCase()) || null;
  } catch (err) {
    remoteFile = null;
  }

  if (!meta && !remoteFile) return null;
  return {
    fileName: DICT_BACKUP_FILE_NAME,
    count: Number(meta?.count || 0),
    size: Number(remoteFile?.size || meta?.size || 0),
    uploadedAt: Number(meta?.uploadedAt || remoteFile?.lastModified || 0),
  };
}

export async function uploadCloudDict({ onProgress } = {}) {
  const config = await getCloudBackupConfig();
  if (!config.username || !config.password) {
    throw new Error('请先填写坚果云 / WebDAV 账号和应用专用密码');
  }
  if (!isWebDavSupported()) {
    throw new Error('WebDAV 云端直连需在 Android 客户端内使用');
  }

  const client = getWebDavClient();
  const cachePath = `cloud-backup/${DICT_BACKUP_FILE_NAME}`;
  try {
    onProgress?.({ phase: 'pack', label: '正在压缩本机离线词典…' });
    const { blob, count, exportedAt } = await buildDictZipBlob();
    const base64 = await blobToBase64(blob);
    await Filesystem.writeFile({
      path: cachePath,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });

    onProgress?.({ phase: 'dir', label: '正在连接坚果云备份目录…' });
    await client.ensureDir(authParams(config));

    onProgress?.({ phase: 'upload', label: `正在上传词典（${count} 条）…` });
    await client.uploadCacheFile({
      url: fileUrlOf(config, DICT_BACKUP_FILE_NAME),
      cachePath,
      contentType: 'application/zip',
      username: config.username,
      password: config.password,
    });

    const meta = {
      version: 1,
      fileName: DICT_BACKUP_FILE_NAME,
      count,
      size: blob.size,
      uploadedAt: exportedAt,
    };
    await client.uploadText({
      url: fileUrlOf(config, DICT_META_FILE_NAME),
      text: JSON.stringify(meta, null, 2),
      contentType: 'application/json; charset=utf-8',
      username: config.username,
      password: config.password,
    });
    return meta;
  } finally {
    try {
      await Filesystem.deleteFile({ path: cachePath, directory: Directory.Cache });
    } catch (err) {
      // 忽略清理失败
    }
  }
}

export async function restoreCloudDict({ onProgress } = {}) {
  const config = await getCloudBackupConfig();
  if (!config.username || !config.password) {
    throw new Error('请先填写坚果云 / WebDAV 账号和应用专用密码');
  }
  if (!isWebDavSupported()) {
    throw new Error('WebDAV 云端直连需在 Android 客户端内使用');
  }

  const client = getWebDavClient();
  const cachePath = `cloud-backup/restore-dict-${Date.now()}.zip`;
  try {
    onProgress?.({ phase: 'download', label: '正在从坚果云下载离线词典…' });
    await client.downloadToCacheFile({
      url: fileUrlOf(config, DICT_BACKUP_FILE_NAME),
      cachePath,
      username: config.username,
      password: config.password,
    });

    onProgress?.({ phase: 'restore', label: '正在解压并写入本机词典…' });
    const fileRes = await Filesystem.readFile({
      path: cachePath,
      directory: Directory.Cache,
    });
    const buffer = typeof fileRes.data === 'string'
      ? base64ToBytes(fileRes.data)
      : new Uint8Array(await fileRes.data.arrayBuffer());

    return await restoreDictFromBuffer(buffer, {
      onProgress: ({ done, total }) => {
        onProgress?.({ phase: 'import', label: `正在恢复词典 ${done} / ${total}…` });
      },
    });
  } finally {
    try {
      await Filesystem.deleteFile({ path: cachePath, directory: Directory.Cache });
    } catch (err) {
      // 忽略清理失败
    }
  }
}

export async function deleteCloudDict() {
  const config = await getCloudBackupConfig();
  const client = getWebDavClient();
  await client.deleteFile({
    url: fileUrlOf(config, DICT_BACKUP_FILE_NAME),
    username: config.username,
    password: config.password,
  });
  await client.deleteFile({
    url: fileUrlOf(config, DICT_META_FILE_NAME),
    username: config.username,
    password: config.password,
  });
}
