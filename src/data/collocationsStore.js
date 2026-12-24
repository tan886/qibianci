import { kvGet, kvSet } from './db.js';
import {
  normalizeCollocKey,
  parseCollocationInput,
  getBuiltinCollocations,
} from '../core/collocations.js';

export const WORD_COLLOCATIONS_KEY = 'wordCollocations';
export const COLLOC_CACHE_SCHEMA = 2;

const inflightMap = new Map();
const notFoundKeys = new Set();

const INDUSTRIAL_JARGON_RE = /\b(molding|mold|mould|machine|pump|valve|cylinder|engine|boiler|alloy|turbine|hydraulic|pneumatic|circuit|diode|resistor|capacitor|lathe|weld|welding|casting)\b/i;
const USAGE_STRUCTURE_RE = /\b(be|become|get|make|take|have|hold|give|pay|put|keep|set|carry|bring|play|sb\.|sth\.|doing|to do|one's|yourself|oneself)\b/i;
const PREP_PATTERN_RE = /\b(of|to|with|in|for|from|on|at|about|by|into|against|over|upon|between|through)\b/i;
const WORD_HEAD_RE = /^[a-z\u00C0-\u024F][a-z\u00C0-\u024F'’-]*$/i;

function foldAccents(word) {
  return String(word || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function stripHtmlTags(text) {
  return String(text || '')
    .replace(/\u00a0/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstText(node) {
  if (!node) return '';
  if (typeof node === 'string') return stripHtmlTags(node);
  if (Array.isArray(node)) return firstText(node[0]);
  return '';
}

function cleanCandidatePhrase(phraseRaw) {
  let clean = stripHtmlTags(phraseRaw)
    .replace(/\s*\/\s*/g, '/')
    .trim();
  // 如 "prohibit sb. from doing sth. /be prohibited to do sth." 过长时保留主句型
  if (clean.length > 42 && clean.includes('/')) {
    clean = clean.split('/')[0].trim();
  }
  return clean.replace(/\s+/g, ' ').trim();
}

function isGoodPhraseCandidate(phrase, targetKey) {
  const clean = String(phrase || '').replace(/\s+/g, ' ').trim();
  const low = clean.toLowerCase();
  if (!clean || clean.length < 3 || clean.length > 52) return false;
  if (!/[A-Za-z\u00C0-\u024F]/.test(clean)) return false;
  if (low === targetKey || foldAccents(low) === foldAccents(targetKey)) return false;
  // 排除完整句子（末尾句号/问号/感叹号，但允许 sth. / sb. 等缩写结尾）
  if (/[!?]$/.test(clean)) return false;
  if (/\.$/.test(clean) && !/(sb|sth|etc|eg|ie)\.$/i.test(clean)) return false;
  const wordCount = clean.split(' ').length;
  if (wordCount < 2 || wordCount > 7) return false;
  return true;
}

/**
 * 纯函数解析有道公开接口返回的考试用法与固定搭配（专升本/四级优先）：
 * Tier 1 (100): individual.highExpression（真题高分表达/句型）
 * Tier 2 (85):  individual.idiomatic（习惯搭配/用法）
 * Tier 3 (75):  expand_ec.word[].transList[].content.sents[].usages[]（柯林斯与真题句法用法）
 * Tier 4 (40):  phrs.phrs + web_trans（兜底，工程术语降权）
 */
export function parseYoudaoCollocationsJson(data, targetWord, { limit = 6 } = {}) {
  const targetKey = normalizeCollocKey(targetWord);
  if (!data || typeof data !== 'object' || !targetKey) return [];

  const foldedTarget = foldAccents(targetKey);
  const stem = foldedTarget.length >= 5 ? foldedTarget.slice(0, foldedTarget.length - 1) : foldedTarget;
  const bestByKey = new Map();

  const pushScored = (phraseRaw, zhRaw, baseScore) => {
    const phrase = cleanCandidatePhrase(phraseRaw);
    const zh = stripHtmlTags(zhRaw).replace(/[;；]+$/, '');
    if (!isGoodPhraseCandidate(phrase, targetKey)) return;
    const low = phrase.toLowerCase();

    let score = baseScore;
    if (USAGE_STRUCTURE_RE.test(phrase)) score += 18;
    if (PREP_PATTERN_RE.test(phrase)) score += 12;
    if (INDUSTRIAL_JARGON_RE.test(phrase)) score -= 45;
    if (phrase.split(' ').length >= 3 && phrase.split(' ').length <= 5) score += 4;

    const shortZh = zh.length > 20 ? zh.split(/[；;，,]/)[0].trim().slice(0, 20) : zh;
    const prev = bestByKey.get(low);
    if (!prev || score > prev.score) {
      bestByKey.set(low, { phrase, zh: shortZh, score });
    }
  };

  // Tier 1: 高考/专升本/四六级高分表达
  const highExprs = Array.isArray(data?.individual?.highExpression)
    ? data.individual.highExpression
    : [];
  for (const row of highExprs) {
    const en = row?.expression?.en;
    const zh = row?.expression?.zh;
    if (en && zh) pushScored(en, zh, 100);
  }

  // Tier 2: 习惯搭配与固定用法
  const idioms = Array.isArray(data?.individual?.idiomatic)
    ? data.individual.idiomatic
    : [];
  for (const row of idioms) {
    const en = row?.colloc?.en;
    const zh = row?.colloc?.zh;
    if (en && zh) pushScored(en, zh, 85);
  }

  // Tier 3: 柯林斯与真题用法结构 expand_ec.usages
  const expWords = Array.isArray(data?.expand_ec?.word) ? data.expand_ec.word : [];
  for (const wObj of expWords) {
    const transList = Array.isArray(wObj?.transList) ? wObj.transList : [];
    for (const t of transList) {
      const sents = Array.isArray(t?.content?.sents) ? t.content.sents : [];
      for (const s of sents) {
        const usages = Array.isArray(s?.usages) ? s.usages : [];
        for (const u of usages) {
          if (u?.phrase && u?.phraseTrans) {
            pushScored(u.phrase, u.phraseTrans, 75);
          }
        }
      }
    }
  }

  // Tier 4: 常规词组 phrs.phrs 与 web_trans（兜底）
  const phrList = Array.isArray(data?.phrs?.phrs) ? data.phrs.phrs : [];
  for (const row of phrList) {
    const phrObj = row?.phr;
    if (!phrObj) continue;
    const head = firstText(phrObj?.headword?.l?.i);
    const tr = firstText(phrObj?.trs?.[0]?.tr?.l?.i);
    if (head && tr) pushScored(head, tr, 40);
  }

  const webList = Array.isArray(data?.web_trans?.['web-translation'])
    ? data.web_trans['web-translation']
    : [];
  for (const row of webList) {
    const key = stripHtmlTags(row?.key);
    const low = foldAccents(key.toLowerCase());
    if (!low.includes(' ')) continue;
    if (!low.includes(stem)) continue;
    const val = firstText(row?.trans?.[0]?.value);
    if (key && val) pushScored(key, val, 36);
  }

  const ranked = [...bestByKey.values()].sort((a, b) => (
    b.score - a.score || a.phrase.length - b.phrase.length
  ));
  return ranked.slice(0, limit).map(({ phrase, zh }) => ({ phrase, zh }));
}

/** 从有道公开词典轻量接口获取推荐固定搭配（用法库优先，含重音词自动去重音查询） */
export async function fetchOnlineCollocations(
  wordText,
  { fetchImpl = globalThis.fetch, limit = 6, timeoutMs = 7000 } = {},
) {
  const rawClean = normalizeCollocKey(wordText);
  if (!rawClean || rawClean.includes(' ') || !WORD_HEAD_RE.test(rawClean)) return [];
  if (typeof fetchImpl !== 'function') {
    throw new Error('当前环境不支持联网请求');
  }

  const queryWord = foldAccents(rawClean);
  const dicts = encodeURIComponent('{"count":4,"dicts":[["individual","expand_ec","phrs","web_trans"]]}');
  const url = `https://dict.youdao.com/jsonapi?q=${encodeURIComponent(queryWord)}&dicts=${dicts}`;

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
    return parseYoudaoCollocationsJson(json, queryWord, { limit });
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
    schemaVersion: COLLOC_CACHE_SCHEMA,
    updatedAt: Date.now(),
  };
  await kvSet(WORD_COLLOCATIONS_KEY, map);
  notFoundKeys.delete(key);
  return { changed: true, items: parsed, collocationsMap: map };
}

/**
 * 解析某个词最终展示的固定搭配（优先级：用户手动/新缓存 > 词条自带 phrases > 内置核心库）
 */
export function resolveWordCollocations(wordObj, collocationsMap = {}, { limit = 2 } = {}) {
  const wordText = typeof wordObj === 'string' ? wordObj : String(wordObj?.word || '');
  const key = normalizeCollocKey(wordText);
  if (!key) return { items: [], source: 'none', schemaVersion: 0 };

  const entry = collocationsMap && typeof collocationsMap === 'object' ? collocationsMap[key] : null;
  if (entry && (entry.source === 'manual' || (Array.isArray(entry.items) && entry.items.length > 0))) {
    return {
      items: (Array.isArray(entry.items) ? entry.items : []).slice(0, limit),
      source: entry.source || 'manual',
      schemaVersion: Number(entry.schemaVersion) || 1,
    };
  }

  if (wordObj && typeof wordObj === 'object' && wordObj.phrases) {
    const fromWord = parseCollocationInput(wordObj.phrases);
    if (fromWord.length) {
      return { items: fromWord.slice(0, limit), source: 'word', schemaVersion: COLLOC_CACHE_SCHEMA };
    }
  }

  const builtin = getBuiltinCollocations(key);
  if (builtin.length) {
    return { items: builtin.slice(0, limit), source: 'builtin', schemaVersion: COLLOC_CACHE_SCHEMA };
  }

  return { items: [], source: 'none', schemaVersion: 0 };
}

/**
 * 静默拉取并永久缓存冷门词（或升级旧 schema v1 在线缓存为用法型 v2）：
 * - 绝不覆盖用户手动编辑（source === 'manual'）
 * - 会话内去重 + 空结果负缓存
 */
export async function ensureOnlineCollocationsCached(
  wordText,
  collocationsMap,
  { fetchImpl, maxSave = 2 } = {},
) {
  const key = normalizeCollocKey(wordText);
  if (!key || key.includes(' ') || !WORD_HEAD_RE.test(key)) return [];
  const current = resolveWordCollocations(key, collocationsMap, { limit: maxSave });
  const isLegacyOnline = current.source === 'online' && current.schemaVersion < COLLOC_CACHE_SCHEMA;
  if ((current.items.length > 0 && !isLegacyOnline) || current.source === 'manual') return current.items;
  if (notFoundKeys.has(key)) return [];
  if (inflightMap.has(key)) return inflightMap.get(key);

  const task = (async () => {
    try {
      const fetched = await fetchOnlineCollocations(key, { fetchImpl, limit: maxSave });
      if (!fetched.length) {
        if (!isLegacyOnline) notFoundKeys.add(key);
        return current.items;
      }
      const saved = await saveWordCollocations(key, fetched, { source: 'online' });
      if (collocationsMap && typeof collocationsMap === 'object') {
        collocationsMap[key] = saved.collocationsMap[key];
      }
      return saved.items;
    } catch (_) {
      return current.items;
    } finally {
      inflightMap.delete(key);
    }
  })();

  inflightMap.set(key, task);
  return task;
}

/**
 * 预加载接下来若干单词的用法搭配（镜像 prefetchTts，不阻塞翻牌）
 */
export function prefetchCollocations(words = [], collocationsMap, { maxCount = 3, fetchImpl } = {}) {
  if (!collocationsMap || typeof collocationsMap !== 'object') return;
  const list = Array.isArray(words) ? words.slice(0, maxCount) : [];
  for (const w of list) {
    const wordText = typeof w === 'string' ? w : String(w?.word || '');
    if (!wordText) continue;
    ensureOnlineCollocationsCached(wordText, collocationsMap, { fetchImpl, maxSave: 2 }).catch(() => {});
  }
}

/**
 * 一键批量导入固定搭配（整本词库 / 难词本）：
 * - 第 1 阶段：瞬间命中内置专升本/四级核心搭配库并落盘
 * - 第 2 阶段：小并发联网拉取冷门词（支持 refreshLegacyOnline 将旧 v1 工业词组升级为考试用法 v2）
 * - 绝不覆盖用户手动编辑（source === 'manual'）
 */
export async function batchImportCollocationsForWords(
  words = [],
  {
    fetchImpl,
    concurrency = 4,
    maxPerWord = 2,
    refreshLegacyOnline = false,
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
    if (!key || key.includes(' ') || key.length < 2 || !WORD_HEAD_RE.test(key)) continue;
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
    const isLegacyOnline = existing?.source === 'online' && (Number(existing.schemaVersion) || 1) < COLLOC_CACHE_SCHEMA;
    if (existing && existing.source === 'manual') {
      skippedCount += 1;
      done += 1;
      continue;
    }
    if (existing && Array.isArray(existing.items) && existing.items.length > 0 && !(refreshLegacyOnline && isLegacyOnline)) {
      skippedCount += 1;
      done += 1;
      continue;
    }
    if (!isLegacyOnline && item.obj?.phrases && parseCollocationInput(item.obj.phrases).length > 0) {
      skippedCount += 1;
      done += 1;
      continue;
    }
    const builtin = getBuiltinCollocations(item.key);
    if (builtin.length) {
      map[item.key] = {
        items: builtin.slice(0, maxPerWord),
        source: 'builtin',
        schemaVersion: COLLOC_CACHE_SCHEMA,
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
            schemaVersion: COLLOC_CACHE_SCHEMA,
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
