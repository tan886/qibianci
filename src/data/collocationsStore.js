import { kvGet, kvSet } from './db.js';
import {
  normalizeCollocKey,
  parseCollocationInput,
  getBuiltinCollocations,
} from '../core/collocations.js';

export const WORD_COLLOCATIONS_KEY = 'wordCollocations';

const inflightMap = new Map();
const notFoundKeys = new Set();

function stripHtmlTags(text) {
  return String(text || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function firstText(node) {
  if (!node) return '';
  if (typeof node === 'string') return stripHtmlTags(node);
  if (Array.isArray(node)) return firstText(node[0]);
  return '';
}

function isGoodPhraseCandidate(phrase, targetKey) {
  const clean = String(phrase || '').replace(/\s+/g, ' ').trim();
  const low = clean.toLowerCase();
  if (!clean || clean.length < 3 || clean.length > 48) return false;
  if (!/[A-Za-z]/.test(clean)) return false;
  if (low === targetKey) return false;
  // 排除完整句子（末尾句号/问号/感叹号或词数过多）
  if (/[.!?]$/.test(clean)) return false;
  const wordCount = clean.split(' ').length;
  if (wordCount < 2 || wordCount > 6) return false;
  return true;
}

/**
 * 纯函数解析有道公开词组接口（`phrs` + `web_trans`）返回的 JSON。
 * 提取精准词组短语 + 简洁中文释义，自动去重与过滤噪音。
 */
export function parseYoudaoCollocationsJson(data, targetWord, { limit = 6 } = {}) {
  const targetKey = normalizeCollocKey(targetWord);
  if (!data || typeof data !== 'object' || !targetKey) return [];

  const stem = targetKey.length >= 5 ? targetKey.slice(0, targetKey.length - 1) : targetKey;
  const seen = new Set();
  const out = [];

  const pushItem = (phraseRaw, zhRaw) => {
    const phrase = stripHtmlTags(phraseRaw);
    const zh = stripHtmlTags(zhRaw).replace(/[;；]+$/, '');
    if (!isGoodPhraseCandidate(phrase, targetKey)) return;
    const low = phrase.toLowerCase();
    if (seen.has(low)) return;
    seen.add(low);
    // 中文过长时截取首个核心释义
    const shortZh = zh.length > 18 ? zh.split(/[；;，,]/)[0].trim().slice(0, 18) : zh;
    out.push({ phrase, zh: shortZh });
  };

  // 1) 优先取专业词组 phrs.phrs
  const phrList = Array.isArray(data?.phrs?.phrs) ? data.phrs.phrs : [];
  for (const row of phrList) {
    if (out.length >= limit) break;
    const phrObj = row?.phr;
    if (!phrObj) continue;
    const head = firstText(phrObj?.headword?.l?.i);
    const tr = firstText(phrObj?.trs?.[0]?.tr?.l?.i);
    if (head && tr) pushItem(head, tr);
  }

  // 2) 补充 web_trans 中的多词常见搭配（必须包含当前词词干）
  const webList = Array.isArray(data?.web_trans?.['web-translation'])
    ? data.web_trans['web-translation']
    : [];
  for (const row of webList) {
    if (out.length >= limit) break;
    const key = stripHtmlTags(row?.key);
    const low = key.toLowerCase();
    if (!low.includes(' ')) continue;
    if (!low.includes(stem)) continue;
    const val = firstText(row?.trans?.[0]?.value);
    if (key && val) pushItem(key, val);
  }

  return out.slice(0, limit);
}

/** 从有道公开词典轻量接口获取推荐固定搭配（仅请求 phrs + web_trans，约 2 KB） */
export async function fetchOnlineCollocations(
  wordText,
  { fetchImpl = globalThis.fetch, limit = 6, timeoutMs = 7000 } = {},
) {
  const clean = normalizeCollocKey(wordText);
  if (!clean || clean.includes(' ') || !/^[a-z][a-z'’-]*$/.test(clean)) return [];
  if (typeof fetchImpl !== 'function') {
    throw new Error('当前环境不支持联网请求');
  }

  const dicts = encodeURIComponent('{"count":2,"dicts":[["phrs","web_trans"]]}');
  const url = `https://dict.youdao.com/jsonapi?q=${encodeURIComponent(clean)}&dicts=${dicts}`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer = 0;
  if (controller && timeoutMs > 0) {
    timer = setTimeout(() => controller.abort(), timeoutMs);
  }
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res || !res.ok) {
      throw new Error(`词典接口请求失败（${res?.status || '网络错误'}）`);
    }
    const json = await res.json();
    return parseYoudaoCollocationsJson(json, clean, { limit });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ---------------- IndexedDB kv 全局固定搭配表 ---------------- */

export async function getWordCollocationsMap() {
  const raw = await kvGet(WORD_COLLOCATIONS_KEY, {});
  return raw && typeof raw === 'object' ? { ...raw } : {};
}

export async function saveWordCollocations(wordText, items, { source = 'manual' } = {}) {
  const key = normalizeCollocKey(wordText);
  const parsed = parseCollocationInput(items);
  const map = await getWordCollocationsMap();
  if (!key) return { changed: false, items: parsed, collocationsMap: map };

  if (source !== 'manual' && !parsed.length) {
    return { changed: false, items: [], collocationsMap: map };
  }

  map[key] = {
    items: parsed,
    source,
    updatedAt: Date.now(),
  };
  await kvSet(WORD_COLLOCATIONS_KEY, map);
  notFoundKeys.delete(key);
  return { changed: true, items: parsed, collocationsMap: map };
}

/**
 * 解析某个词最终展示的固定搭配（优先级：用户手动/已缓存 > 词条自带 phrases > 内置核心库）
 */
export function resolveWordCollocations(wordObj, collocationsMap = {}, { limit = 2 } = {}) {
  const wordText = typeof wordObj === 'string' ? wordObj : String(wordObj?.word || '');
  const key = normalizeCollocKey(wordText);
  if (!key) return { items: [], source: 'none' };

  const entry = collocationsMap && typeof collocationsMap === 'object' ? collocationsMap[key] : null;
  if (entry && (entry.source === 'manual' || (Array.isArray(entry.items) && entry.items.length > 0))) {
    return {
      items: (Array.isArray(entry.items) ? entry.items : []).slice(0, limit),
      source: entry.source || 'manual',
    };
  }

  if (wordObj && typeof wordObj === 'object' && wordObj.phrases) {
    const fromWord = parseCollocationInput(wordObj.phrases);
    if (fromWord.length) {
      return { items: fromWord.slice(0, limit), source: 'word' };
    }
  }

  const builtin = getBuiltinCollocations(key);
  if (builtin.length) {
    return { items: builtin.slice(0, limit), source: 'builtin' };
  }

  return { items: [], source: 'none' };
}

/**
 * 冷门词后台静默补齐并永久缓存：
 * - 已有本地/内置搭配或已被用户手动清空时绝不发起请求
 * - 会话内去重 + 空结果负缓存，防止反复请求
 */
export async function ensureOnlineCollocationsCached(
  wordText,
  collocationsMap,
  { fetchImpl, maxSave = 2 } = {},
) {
  const key = normalizeCollocKey(wordText);
  if (!key || key.includes(' ') || !/^[a-z][a-z'’-]*$/.test(key)) return [];
  const current = resolveWordCollocations(key, collocationsMap, { limit: maxSave });
  if (current.items.length > 0 || current.source === 'manual') return current.items;
  if (notFoundKeys.has(key)) return [];
  if (inflightMap.has(key)) return inflightMap.get(key);

  const task = (async () => {
    try {
      const fetched = await fetchOnlineCollocations(key, { fetchImpl, limit: maxSave });
      if (!fetched.length) {
        notFoundKeys.add(key);
        return [];
      }
      const saved = await saveWordCollocations(key, fetched, { source: 'online' });
      if (collocationsMap && typeof collocationsMap === 'object') {
        collocationsMap[key] = saved.collocationsMap[key];
      }
      return saved.items;
    } catch (_) {
      return [];
    } finally {
      inflightMap.delete(key);
    }
  })();

  inflightMap.set(key, task);
  return task;
}

/**
 * 一键批量导入固定搭配（整本词库 / 难词本）：
 * - 第 1 阶段：瞬间命中内置专升本/四级核心搭配库并落盘
 * - 第 2 阶段：小并发联网拉取其余冷门词搭配（跳过已手动编辑或已有搭配的词）
 */
export async function batchImportCollocationsForWords(
  words = [],
  {
    fetchImpl,
    concurrency = 4,
    maxPerWord = 2,
    onProgress,
    signal,
  } = {},
) {
  const map = await getWordCollocationsMap();
  const seen = new Set();
  const uniqueWords = [];
  for (const w of words || []) {
    const rawWord = typeof w === 'string' ? w : String(w?.word || '');
    const key = normalizeCollocKey(rawWord);
    if (!key || key.includes(' ') || key.length < 2 || !/^[a-z][a-z'’-]*$/.test(key)) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueWords.push({ key, word: rawWord.trim(), obj: typeof w === 'object' ? w : null });
  }

  let skippedCount = 0;
  let builtinCount = 0;
  let onlineCount = 0;
  let emptyCount = 0;
  let failedCount = 0;
  const needOnline = [];
  const total = uniqueWords.length;
  let done = 0;

  for (const item of uniqueWords) {
    const existing = map[item.key];
    if (existing && (existing.source === 'manual' || (Array.isArray(existing.items) && existing.items.length > 0))) {
      skippedCount += 1;
      done += 1;
      continue;
    }
    if (item.obj?.phrases && parseCollocationInput(item.obj.phrases).length > 0) {
      skippedCount += 1;
      done += 1;
      continue;
    }
    const builtin = getBuiltinCollocations(item.key);
    if (builtin.length) {
      map[item.key] = {
        items: builtin.slice(0, maxPerWord),
        source: 'builtin',
        updatedAt: Date.now(),
      };
      builtinCount += 1;
      done += 1;
      continue;
    }
    needOnline.push(item);
  }

  if (builtinCount > 0) {
    await kvSet(WORD_COLLOCATIONS_KEY, map);
  }
  onProgress?.({ done, total, builtinCount, onlineCount, failedCount, skippedCount });

  let cursor = 0;
  let dirtySinceSave = 0;
  const workerCount = Math.max(1, Math.min(concurrency, needOnline.length || 1));

  const runWorker = async () => {
    while (cursor < needOnline.length) {
      if (signal?.aborted) return;
      const item = needOnline[cursor];
      cursor += 1;
      try {
        const fetched = await fetchOnlineCollocations(item.key, { fetchImpl, limit: maxPerWord });
        if (fetched.length) {
          map[item.key] = {
            items: fetched,
            source: 'online',
            updatedAt: Date.now(),
          };
          onlineCount += 1;
          dirtySinceSave += 1;
        } else {
          emptyCount += 1;
        }
      } catch (_) {
        failedCount += 1;
      }
      done += 1;
      if (dirtySinceSave >= 12) {
        dirtySinceSave = 0;
        await kvSet(WORD_COLLOCATIONS_KEY, map);
      }
      onProgress?.({ done, total, builtinCount, onlineCount, failedCount, skippedCount });
    }
  };

  try {
    if (needOnline.length) {
      await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
    }
  } finally {
    if (dirtySinceSave > 0 || builtinCount > 0) {
      await kvSet(WORD_COLLOCATIONS_KEY, map);
    }
  }

  return {
    total,
    done,
    builtinCount,
    onlineCount,
    skippedCount,
    emptyCount,
    failedCount,
    collocationsMap: map,
  };
}
