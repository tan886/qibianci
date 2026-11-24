import { openDB } from './db.js';
import { hashSeed } from '../core/shuffle.js';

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
  const tx = db.transaction('tts', 'readwrite');
  tx.objectStore('tts').put(row);
  await txDone(tx);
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

export function countTtsEntries() {
  return listTtsEntries().then((rows) => rows.length);
}

export async function getTtsStats() {
  const rows = await listTtsEntries();
  return {
    count: rows.length,
    bytes: rows.reduce((sum, row) => sum + (Number(row.size) || 0), 0),
  };
}

/**
 * 清理缓存：
 * - 旧调用 { currentPer } 保持 R5 行为：只删非当前百度音色；
 * - 新调用 { provider, voiceId } 只清理当前服务商、非当前音色的缓存；
 * - 两者都为空时清理全部。
 */
export async function clearTtsCache({ provider = null, voiceId = null, currentPer = null } = {}) {
  const db = await openDB();
  const rows = await listTtsEntries();
  let keys;
  if (provider) {
    const keepVoice = String(voiceId ?? '');
    keys = rows
      .filter((r) => entryProvider(r) === provider && entryVoiceId(r) !== keepVoice)
      .map((r) => r.key);
  } else if (currentPer != null) {
    keys = rows.filter((r) => Number(r.meta?.per) !== Number(currentPer)).map((r) => r.key);
  } else {
    keys = rows.map((r) => r.key);
  }
  if (!keys.length) return 0;
  const tx = db.transaction('tts', 'readwrite');
  const store = tx.objectStore('tts');
  for (const key of keys) store.delete(key);
  await txDone(tx);
  return keys.length;
}

/** 导入音频：按缓存键合并，默认跳过已存在，不覆盖 */
export async function importTtsEntries(entries, { onProgress } = {}) {
  const list = (entries || []).filter((e) => e && e.key && e.blob);
  if (!list.length) return { imported: 0, skipped: 0 };
  const existing = new Set((await listTtsEntries()).map((r) => r.key));
  const db = await openDB();
  let imported = 0;
  let skipped = 0;
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (existing.has(entry.key)) {
      skipped += 1;
    } else {
      const tx = db.transaction('tts', 'readwrite');
      tx.objectStore('tts').put({
        key: entry.key,
        blob: entry.blob,
        size: Number(entry.meta?.size ?? entry.blob.size ?? 0) || 0,
        createdAt: Number(entry.meta?.createdAt) || Date.now(),
        meta: { ...entry.meta, createdAt: Number(entry.meta?.createdAt) || Date.now() },
      });
      await txDone(tx);
      imported += 1;
    }
    if ((i + 1) % 20 === 0 || i + 1 === list.length) {
      onProgress?.(i + 1, list.length);
    }
  }
  return { imported, skipped };
}
