import {
  openDB,
  getTrack,
  listBanks,
  shuffleTrackId,
  applyWordPatches,
} from './db.js';
import {
  parseDictJson,
  parseDelimitedText,
  createDelimitedParser,
  detectDictColumns,
  dictEntryFromRow,
  parseDictTxtLine,
} from '../core/dictParser.js';

const entryCache = new Map();

export function foldAccents(word) {
  return String(word || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function keyOf(word) {
  return String(word || '').trim().toLowerCase();
}

export function formatPos(pos) {
  const value = String(pos || '').trim();
  if (!value) return '';
  return /^[A-Za-z]+$/.test(value) ? `${value}.` : value;
}

function meaningWithPos(entry) {
  const pos = formatPos(entry?.pos);
  return pos ? `${pos} ${entry.meaning}` : entry.meaning;
}

function get(store, key) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  }));
}

export function clearDictCache() {
  entryCache.clear();
}

export async function getDictEntry(word) {
  const key = keyOf(word);
  if (!key) return null;
  if (entryCache.has(key)) return entryCache.get(key);
  let entry = await get('dict', key);
  if (!entry) {
    const folded = foldAccents(key);
    if (folded && folded !== key) {
      entry = entryCache.has(folded) ? entryCache.get(folded) : await get('dict', folded);
      if (entry) entryCache.set(folded, entry);
    }
  }
  entryCache.set(key, entry);
  return entry;
}

/** 一次事务批量取：words 可以是字符串或词条对象 */
export async function getDictEntries(words) {
  const keys = [...new Set((words || []).map((w) => keyOf(typeof w === 'string' ? w : w?.word)).filter(Boolean))];
  const map = new Map();
  const missing = [];
  for (const key of keys) {
    if (entryCache.has(key)) map.set(key, entryCache.get(key));
    else missing.push(key);
  }
  if (missing.length) {
    const foldedPairs = [];
    const lookupKeys = new Set(missing);
    for (const k of missing) {
      const f = foldAccents(k);
      if (f && f !== k) {
        foldedPairs.push([k, f]);
        lookupKeys.add(f);
      }
    }
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('dict', 'readonly');
      const store = tx.objectStore('dict');
      const rawMap = new Map();
      const pending = [...lookupKeys].map((key) => {
        const req = store.get(key);
        req.onsuccess = () => {
          rawMap.set(key, req.result || null);
        };
        req.onerror = () => reject(req.error);
        return req;
      });
      tx.oncomplete = () => {
        for (const key of missing) {
          let entry = rawMap.get(key) || null;
          if (!entry) {
            const f = foldAccents(key);
            if (f && f !== key) entry = rawMap.get(f) || null;
          }
          entryCache.set(key, entry);
          map.set(key, entry);
        }
        resolve(pending);
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('读取词典被中止'));
    });
  }
  return map;
}

/** 词本自带的音标/释义优先，词典只补缺；用词典释义时把 pos 放前面 */
export function applyDictEntry(word, entry) {
  if (!entry || !word) return word;
  const out = { ...word };
  if (!out.phonetic && entry.phonetic) out.phonetic = entry.phonetic;
  if (!out.meaning && entry.meaning) {
    out.meaning = meaningWithPos(entry);
  }
  return out;
}

export async function enrichWord(word) {
  return applyDictEntry(word, await getDictEntry(word?.word));
}

/** 返回 Map<wordId, 补全后的词条副本>；跳过已同时具备音标和释义的词，避免无谓查库 */
export async function enrichWords(words) {
  const list = words || [];
  const needLookup = list.filter((w) => w && (!w.phonetic || !w.meaning));
  const map = needLookup.length ? await getDictEntries(needLookup) : new Map();
  const out = new Map();
  for (const word of list) {
    if (!word) continue;
    const entry = (!word.phonetic || !word.meaning) ? map.get(keyOf(word.word)) : null;
    out.set(word.id, entry ? applyDictEntry(word, entry) : word);
  }
  return out;
}

/** 导入词库时补全只有单词、没有释义的行；不覆盖已有内容 */
export async function enrichItems(items) {
  const map = await getDictEntries(items.map((it) => it.word));
  return (items || []).map((item) => {
    const entry = map.get(keyOf(item.word));
    if (!entry) return item;
    const out = { ...item };
    if (!out.phonetic && entry.phonetic) out.phonetic = entry.phonetic;
    if (!out.meaning && entry.meaning) {
      out.meaning = meaningWithPos(entry);
    }
    return out;
  });
}

export async function putDictBatch(entries) {
  if (!entries?.length) return 0;
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('dict', 'readwrite');
    const store = tx.objectStore('dict');
    for (const entry of entries) {
      const key = keyOf(entry.word);
      if (!key) continue;
      const req = store.get(key);
      req.onsuccess = () => {
        const old = req.result || null;
        const row = { ...(old || {}), word: key };
        if (!row.phonetic && entry.phonetic) row.phonetic = String(entry.phonetic);
        if (!row.meaning && entry.meaning) row.meaning = String(entry.meaning);
        if (!row.pos && entry.pos) row.pos = String(entry.pos);
        if (!row.freq && Number(entry.freq) > 0) row.freq = Math.round(Number(entry.freq));
        store.put(row);
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('写入词典被中止'));
  });
  for (const entry of entries) entryCache.delete(keyOf(entry.word));
  return entries.length;
}

export async function countDict() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('dict', 'readonly');
    const req = tx.objectStore('dict').count();
    req.onsuccess = () => resolve(req.result || 0);
    req.onerror = () => reject(req.error);
  });
}

/** 导出全部离线词典词条（归一化紧凑格式，供单独云端备份） */
export async function exportAllDictEntries() {
  const db = await openDB();
  const rows = await new Promise((resolve, reject) => {
    const tx = db.transaction('dict', 'readonly');
    const req = tx.objectStore('dict').getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  const out = [];
  for (const row of rows) {
    const word = keyOf(row?.word);
    if (!word) continue;
    const item = { word };
    if (row.phonetic) item.phonetic = String(row.phonetic);
    if (row.meaning) item.meaning = String(row.meaning);
    if (row.pos) item.pos = String(row.pos);
    out.push(item);
  }
  return out;
}

/** 分批导入离线词典词条（避免大词典一次事务阻塞 WebView），返回导入总数 */
export async function importDictEntriesBatch(entries = [], { batchSize = 800, onProgress } = {}) {
  const list = Array.isArray(entries) ? entries.filter((e) => e && keyOf(e.word)) : [];
  const total = list.length;
  if (!total) return { count: 0, total: 0 };
  const step = Math.max(50, Math.floor(Number(batchSize) || 800));
  let done = 0;
  for (let start = 0; start < total; start += step) {
    const slice = list.slice(start, start + step);
    await putDictBatch(slice);
    done = Math.min(total, start + slice.length);
    onProgress?.({ done, total });
    if (done < total) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  clearDictCache();
  return { count: done, total };
}

/** 所有词库（顺序轨 + 乱序轨）里出现过的单词，用于「只保留现有词库单词」 */
export async function getExistingWordSet() {
  const banks = await listBanks();
  const set = new Set();
  for (const bank of banks) {
    const seq = await getTrack(bank.id);
    const rnd = await getTrack(shuffleTrackId(bank.id));
    for (const track of [seq, rnd]) {
      for (const word of track?.words || []) {
        const key = keyOf(word.word);
        if (key) set.add(key);
      }
    }
  }
  return set;
}

/**
 * 用词典补全当前轨道里缺失的音标/释义。
 * 返回补全的词数。
 */
export async function fillTrackFromDict(trackId) {
  const track = await getTrack(trackId);
  if (!track) return 0;
  const map = await getDictEntries(track.words);
  const patches = {};
  for (const word of track.words) {
    const entry = map.get(keyOf(word.word));
    if (!entry) continue;
    const patch = {};
    if (!word.phonetic && entry.phonetic) patch.phonetic = entry.phonetic;
    if (!word.meaning && entry.meaning) {
      patch.meaning = meaningWithPos(entry);
    }
    if (patch.phonetic || patch.meaning) patches[word.id] = patch;
  }
  return applyWordPatches(trackId, patches);
}

/* ---------------- 文件读取 / 导入 ---------------- */

const CHUNK_SIZE = 256 * 1024;

async function* readChunks(file) {
  for (let offset = 0; offset < file.size; offset += CHUNK_SIZE) {
    yield await file.slice(offset, Math.min(file.size, offset + CHUNK_SIZE)).text();
  }
}

export function dictFileKind(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.tsv')) return 'tsv';
  return 'txt';
}

/**
 * 读取表头 / 第一行，返回自动识别的列映射，供设置页弹出确认。
 */
export async function inspectDictFile(file) {
  const kind = dictFileKind(file.name);
  if (kind === 'json') {
    const text = await file.text();
    const entries = parseDictJson(text);
    return { kind, delimiter: ',', header: [], mapping: null, count: entries.length, jsonEntries: entries };
  }
  const delimiter = kind === 'tsv' ? '\t' : (kind === 'csv' ? ',' : '');
  if (kind === 'txt') {
    let buffer = '';
    for await (const chunk of readChunks(file)) {
      buffer += chunk;
      const line = buffer.split(/\r?\n/).find((l) => l.trim());
      if (line) {
        const hasTab = line.includes('\t');
        const hasComma = line.includes(',');
        return {
          kind,
          delimiter: hasTab ? '\t' : (hasComma ? ',' : ''),
          header: [],
          mapping: null,
          sample: line.slice(0, 200),
        };
      }
      if (buffer.length > CHUNK_SIZE) break;
    }
    return { kind, delimiter: '', header: [], mapping: null, sample: '' };
  }

  const parser = createDelimitedParser(delimiter);
  let buffer = '';
  for await (const chunk of readChunks(file)) {
    buffer += chunk;
    const rows = parser.push(chunk);
    if (rows.length) {
      const header = rows[0].map((c) => String(c).trim());
      return {
        kind,
        delimiter,
        header,
        mapping: detectDictColumns(header),
        count: null,
      };
    }
    if (buffer.length > 2 * CHUNK_SIZE) break;
  }
  const rows = parser.finish();
  if (rows.length) {
    const header = rows[0].map((c) => String(c).trim());
    return { kind, delimiter, header, mapping: detectDictColumns(header), count: null };
  }
  return { kind, delimiter, header: [], mapping: null, count: 0 };
}

/**
 * 流式导入词典：分块读取、每 2000 条写入 IndexedDB。
 * mapping: {word, phonetic, meaning, pos} 列下标，-1 表示不使用。
 */
export async function importDictFile(file, {
  onlyExisting = false,
  mapping = null,
  hasHeader = true,
  delimiter = ',',
  kind = 'csv',
  onProgress,
} = {}) {
  const existing = await getExistingWordSet();
  let parsed = 0;
  let written = 0;
  const matched = new Set();
  let batch = [];

  const flush = async () => {
    if (!batch.length) return;
    await putDictBatch(batch);
    batch = [];
    onProgress?.({ parsed, written, matched: matched.size });
    await new Promise((resolve) => setTimeout(resolve, 0));
  };

  const takeEntry = async (entry) => {
    if (!entry) return;
    parsed += 1;
    const key = keyOf(entry.word);
    if (existing.has(key)) matched.add(key);
    if (onlyExisting && !existing.has(key)) return;
    batch.push(entry);
    written += 1;
    if (batch.length >= 2000) await flush();
  };

  if (kind === 'json') {
    const entries = parseDictJson(await file.text());
    for (const entry of entries) await takeEntry(entry);
  } else if (kind === 'txt' && !delimiter) {
    let buffer = '';
    for await (const chunk of readChunks(file)) {
      buffer += chunk;
      let idx = buffer.indexOf('\n');
      while (idx >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        await takeEntry(parseDictTxtLine(line));
        idx = buffer.indexOf('\n');
      }
      await flushIfNeeded();
    }
    if (buffer.trim()) await takeEntry(parseDictTxtLine(buffer));
  } else {
    const delim = kind === 'tsv' ? '\t' : delimiter || ',';
    const parser = createDelimitedParser(delim);
    let firstRow = true;
    const handleRow = async (row) => {
      if (!row.some((cell) => String(cell).trim())) return;
      if (firstRow) {
        firstRow = false;
        if (hasHeader) return;
      }
      const useMapping = mapping || { word: 0, phonetic: 1, meaning: 2, pos: -1 };
      await takeEntry(dictEntryFromRow(row, useMapping));
    };
    for await (const chunk of readChunks(file)) {
      const rows = parser.push(chunk);
      for (const row of rows) await handleRow(row);
      await flushIfNeeded();
    }
    for (const row of parser.finish()) await handleRow(row);
  }

  await flush();
  clearDictCache();
  onProgress?.({ parsed, written, matched: matched.size });
  return { parsed, written, matched: matched.size };
}

async function flushIfNeeded() {
  // 让出主线程，避免大文件解析期间 UI 卡死
  await new Promise((resolve) => setTimeout(resolve, 0));
}

export { parseDelimitedText };
