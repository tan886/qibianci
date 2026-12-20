import { openDB, kvGet, kvSet } from './db.js';
import { hashSeed } from '../core/shuffle.js';

const TTS_STATS_META_KEY = 'ttsStatsMeta';
const statsMemCache = new WeakMap();

function readStatsMeta(db) {
  return statsMemCache.get(db) || null;
}

async function saveStatsMeta(db, stats) {
  const clean = {
    count: Math.max(0, Number(stats?.count) || 0),
    bytes: Math.max(0, Number(stats?.bytes) || 0),
  };
  statsMemCache.set(db, clean);
  try {
    await kvSet(TTS_STATS_META_KEY, clean);
  } catch (err) {
    // 忽略元数据写入异常，不影响主缓存操作
  }
  return clean;
}

function scanTtsStatsFromCursor(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tts', 'readonly');
    const store = tx.objectStore('tts');
    let count = 0;
    let bytes = 0;
    if (typeof store.openCursor === 'function') {
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve({ count, bytes });
          return;
        }
        const row = cursor.value;
        count += 1;
        bytes += Number(row?.size) || 0;
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
      return;
    }
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = req.result || [];
      resolve({
        count: rows.length,
        bytes: rows.reduce((sum, r) => sum + (Number(r?.size) || 0), 0),
      });
    };
    req.onerror = () => reject(req.error);
  });
}

/** 归一化朗读文本：保留标点，压缩空白 */
export function normalizeTtsText(text) {
  return String(text == null ? '' : text)
    .replace(/\s+/g, ' ')
    .trim();
}

export function ttsParams(settings = {}) {
  const num = (a, b, fallback) => {
    const value = a ?? b;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    per: num(settings.ttsPer, settings.per, 0),
    spd: num(settings.ttsSpd, settings.spd, 5),
    pit: num(settings.ttsPit, settings.pit, 5),
    vol: num(settings.ttsVol, settings.vol, 5),
  };
}

/** 缓存键 = 参数 + 清洗后文本的哈希；换参数等于换一套缓存（百度 R5 旧键，保留兼容） */
export function ttsKey(text, params) {
  const p = ttsParams(params);
  const normalized = normalizeTtsText(text);
  const raw = `${p.per}|${p.spd}|${p.pit}|${p.vol}|${normalized}`;
  const a = hashSeed(raw).toString(36);
  const b = hashSeed(`${raw}#salt`).toString(36);
  return `tts_${a}_${b}`;
}

/**
 * 多服务商缓存键：包含服务商、音色、语速、音量、音调、语言、音频格式和文本。
 * 旧百度缓存使用 ttsKey 生成，通过 legacyBaiduKey 继续命中。
 */
export function providerCacheKey(provider, text, params = {}) {
  const normalized = normalizeTtsText(text);
  const raw = [
    String(provider || 'baidu'),
    String(params.voiceId ?? ''),
    String(params.speed ?? ''),
    String(params.volume ?? ''),
    String(params.pitch ?? ''),
    String(params.language ?? ''),
    String(params.format || 'mp3'),
    normalized,
  ].join('|');
  const a = hashSeed(raw).toString(36);
  const b = hashSeed(`${raw}#provider`).toString(36);
  return `tts2_${a}_${b}`;
}

export function legacyBaiduKey(text, params) {
  return ttsKey(text, params);
}

export function cacheKeysFor(provider, text, params = {}) {
  const primary = providerCacheKey(provider, text, params);
  const legacy = provider === 'baidu' && params.legacyBaidu ? legacyBaiduKey(text, params.legacyBaidu) : null;
  return { primary, legacy };
}

export function entryProvider(row) {
  return row?.meta?.provider || 'baidu';
}

export function entryVoiceId(row) {
  return String(row?.meta?.voiceId ?? row?.meta?.per ?? '');
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('语音缓存事务被中止'));
  });
}

export async function getTtsEntry(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tts', 'readonly');
    const req = tx.objectStore('tts').get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function putTtsEntry({ key, blob, meta }) {
  const size = Number(blob?.size ?? blob?.byteLength ?? 0) || 0;
  const row = {
    key,
    blob,
    size,
    createdAt: meta?.createdAt || Date.now(),
    meta: { ...meta, size, createdAt: meta?.createdAt || Date.now() },
  };
  const db = await openDB();
  let prevSize = null;
  const existing = await new Promise((resolve, reject) => {
    const tx = db.transaction('tts', 'readonly');
    const req = tx.objectStore('tts').get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  if (existing) prevSize = Number(existing.size) || 0;

  const tx = db.transaction('tts', 'readwrite');
  tx.objectStore('tts').put(row);
  await txDone(tx);

  const cached = readStatsMeta(db) || await kvGet(TTS_STATS_META_KEY, null).catch(() => null);
  if (cached && Number.isFinite(cached.count) && Number.isFinite(cached.bytes)) {
    const nextCount = prevSize == null ? cached.count + 1 : cached.count;
    const nextBytes = Math.max(0, cached.bytes + size - (prevSize == null ? 0 : prevSize));
    await saveStatsMeta(db, { count: nextCount, bytes: nextBytes });
  } else {
    statsMemCache.delete(db);
  }
  return row;
}

export async function listTtsEntries() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tts', 'readonly');
    const req = tx.objectStore('tts').getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function countTtsEntries() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tts', 'readonly');
    const store = tx.objectStore('tts');
    if (typeof store.count === 'function') {
      const req = store.count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => reject(req.error);
      return;
    }
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result || []).length);
    req.onerror = () => reject(req.error);
  });
}

export async function getTtsStats({ force = false } = {}) {
  const db = await openDB();
  if (!force) {
    const mem = readStatsMeta(db);
    if (mem) return { ...mem };
  }
  const count = await countTtsEntries();
  if (count === 0) {
    return saveStatsMeta(db, { count: 0, bytes: 0 });
  }
  if (!force) {
    const meta = await kvGet(TTS_STATS_META_KEY, null).catch(() => null);
    if (meta && Number(meta.count) === count && Number.isFinite(Number(meta.bytes))) {
      const clean = { count, bytes: Math.max(0, Number(meta.bytes)) };
      statsMemCache.set(db, clean);
      return clean;
    }
  }
  const scanned = await scanTtsStatsFromCursor(db);
  return saveStatsMeta(db, scanned);
}

/**
 * 清理缓存：
 * - 旧调用 { currentPer } 保持 R5 行为：只删非当前百度音色；
 * - 新调用 { provider, voiceId } 只清理当前服务商、非当前音色的缓存；
 * - 两者都为空时清理全部。
 */
export async function clearTtsCache({ provider = null, voiceId = null, currentPer = null } = {}) {
  const db = await openDB();
  if (!provider && currentPer == null) {
    const prevCount = await countTtsEntries();
    if (!prevCount) {
      await saveStatsMeta(db, { count: 0, bytes: 0 });
      return 0;
    }
    const tx = db.transaction('tts', 'readwrite');
    tx.objectStore('tts').clear();
    await txDone(tx);
    await saveStatsMeta(db, { count: 0, bytes: 0 });
    return prevCount;
  }
  const rows = await listTtsEntries();
  let keys;
  let removedBytes = 0;
  let remainBytes = 0;
  if (provider) {
    const keepVoice = String(voiceId ?? '');
    keys = [];
    for (const r of rows) {
      if (entryProvider(r) === provider && entryVoiceId(r) !== keepVoice) {
        keys.push(r.key);
        removedBytes += Number(r.size) || 0;
      } else {
        remainBytes += Number(r.size) || 0;
      }
    }
  } else {
    keys = [];
    for (const r of rows) {
      if (Number(r.meta?.per) !== Number(currentPer)) {
        keys.push(r.key);
        removedBytes += Number(r.size) || 0;
      } else {
        remainBytes += Number(r.size) || 0;
      }
    }
  }
  if (!keys.length) return 0;
  const tx = db.transaction('tts', 'readwrite');
  const store = tx.objectStore('tts');
  for (const key of keys) store.delete(key);
  await txDone(tx);
  await saveStatsMeta(db, { count: rows.length - keys.length, bytes: Math.max(0, remainBytes) });
  return keys.length;
}

/** 导入音频：按缓存键合并，默认跳过已存在，不覆盖 */
export async function importTtsEntries(entries, { onProgress } = {}) {
  const list = (entries || []).filter((e) => e && e.key && e.blob);
  if (!list.length) return { imported: 0, skipped: 0 };
  const existingRows = await listTtsEntries();
  const existing = new Set(existingRows.map((r) => r.key));
  let totalCount = existingRows.length;
  let totalBytes = existingRows.reduce((sum, r) => sum + (Number(r.size) || 0), 0);
  const db = await openDB();
  let imported = 0;
  let skipped = 0;
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (existing.has(entry.key)) {
      skipped += 1;
    } else {
      const size = Number(entry.meta?.size ?? entry.blob.size ?? 0) || 0;
      const tx = db.transaction('tts', 'readwrite');
      tx.objectStore('tts').put({
        key: entry.key,
        blob: entry.blob,
        size,
        createdAt: Number(entry.meta?.createdAt) || Date.now(),
        meta: { ...entry.meta, createdAt: Number(entry.meta?.createdAt) || Date.now() },
      });
      await txDone(tx);
      existing.add(entry.key);
      totalCount += 1;
      totalBytes += size;
      imported += 1;
    }
    if ((i + 1) % 20 === 0 || i + 1 === list.length) {
      onProgress?.(i + 1, list.length);
    }
  }
  await saveStatsMeta(db, { count: totalCount, bytes: totalBytes });
  return { imported, skipped };
}
