import { kvGet, kvSet } from './db.js';
import { esc } from '../ui/dom.js';

export const CONFUSABLE_PAIRS_KEY = 'confusablePairs';

function keyOf(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Damerau-Levenshtein 距离（支持相邻字符颠倒算 1 次，如 diary/dairy、quite/quiet、angel/angle） */
export function damerauLevenshtein(aRaw, bRaw) {
  const a = String(aRaw || '').toLowerCase();
  const b = String(bRaw || '').toLowerCase();
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
  for (let i = 0; i <= la; i += 1) dp[i][0] = i;
  for (let j = 0; j <= lb; j += 1) dp[0][j] = j;

  for (let i = 1; i <= la; i += 1) {
    for (let j = 1; j <= lb; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = best;
    }
  }
  return dp[la][lb];
}

function consonantSkeleton(word) {
  return String(word || '').toLowerCase().replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
}

function isSimpleInflection(a, b) {
  const x = a.length <= b.length ? a : b;
  const y = a.length <= b.length ? b : a;
  if (y === `${x}s` || y === `${x}es` || y === `${x}ed` || y === `${x}d` || y === `${x}ing`) {
    return true;
  }
  if (x.endsWith('y') && (y === `${x.slice(0, -1)}ies` || y === `${x.slice(0, -1)}ied`)) {
    return true;
  }
  return false;
}

/**
 * 为全词库构建按长度分桶的易混词检索索引（3000 词单次检索 < 2ms）。
 */
export function buildConfusableIndex(corpusWords = []) {
  const byKey = new Map();
  const byLen = new Map();

  for (const raw of corpusWords || []) {
    const clean = String(raw?.word || '').replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if (!key || !/^[a-z\u00C0-\u024F][a-z\u00C0-\u024F'’ -]*$/i.test(key) || key.length < 3 || key.includes(' ')) continue;

    const existing = byKey.get(key);
    if (existing) {
      if (!existing.meaning && raw.meaning) existing.meaning = String(raw.meaning).trim();
      if (!existing.phonetic && raw.phonetic) existing.phonetic = String(raw.phonetic).trim();
      continue;
    }

    const entry = {
      key,
      word: clean,
      meaning: String(raw?.meaning || '').trim(),
      phonetic: String(raw?.phonetic || '').trim(),
      pos: String(raw?.pos || '').trim(),
      skeleton: consonantSkeleton(key),
    };
    byKey.set(key, entry);
    const len = key.length;
    if (!byLen.has(len)) byLen.set(len, []);
    byLen.get(len).push(entry);
  }

  return { byKey, byLen };
}

/**
 * 在全词库中自动查找与 targetWord 拼写最容易看串的词（Top limit 个）。
 */
export function findAutoConfusables(targetWord, corpusOrIndex, { limit = 2 } = {}) {
  const target = keyOf(typeof targetWord === 'string' ? targetWord : targetWord?.word);
  if (!target || target.length < 3 || target.includes(' ')) return [];

  const index = corpusOrIndex && corpusOrIndex.byLen instanceof Map
    ? corpusOrIndex
    : buildConfusableIndex(corpusOrIndex);

  const maxLen = target.length + 2;
  const minLen = Math.max(3, target.length - 2);
  const targetSkel = consonantSkeleton(target);
  const scored = [];

  for (let len = minLen; len <= maxLen; len += 1) {
    const bucket = index.byLen.get(len);
    if (!bucket) continue;
    for (const cand of bucket) {
      if (cand.key === target) continue;
      if (isSimpleInflection(target, cand.key)) continue;

      const dist = damerauLevenshtein(target, cand.key);
      if (dist > 2) continue;

      const minL = Math.min(target.length, cand.key.length);
      const maxL = Math.max(target.length, cand.key.length);
      let prefixLen = 0;
      while (prefixLen < minL && target[prefixLen] === cand.key[prefixLen]) prefixLen += 1;
      let suffixLen = 0;
      while (
        suffixLen < minL - prefixLen
        && target[target.length - 1 - suffixLen] === cand.key[cand.key.length - 1 - suffixLen]
      ) {
        suffixLen += 1;
      }

      const sameSkel = targetSkel.length >= 3 && cand.skeleton === targetSkel;
      const accept = (dist === 1 && (minL >= 4 || prefixLen >= 1 || suffixLen >= 2))
        || (sameSkel && dist <= 2)
        || (dist === 2 && maxL >= 6 && (prefixLen >= 3 || suffixLen >= 4 || (prefixLen >= 2 && suffixLen >= 2 && minL >= 6)));
      if (!accept) continue;

      // 综合相似度：距离越短越好；相同辅音骨架（adapt/adopt/adept）加权；首尾字母相同加权
      let score = dist === 1 ? 100 : (dist === 2 ? 60 : 40);
      if (sameSkel) score += 28;
      if (cand.key[0] === target[0]) score += 12;
      if (cand.key.at(-1) === target.at(-1)) score += 8;
      if (cand.meaning) score += 6;
      if (Math.abs(cand.key.length - target.length) === 0) score += 8;
      score += (prefixLen + suffixLen) * 2;

      // 判断易混原因标签
      let reason = '拼写相近';
      if (sameSkel) reason = '元音易混';
      else if (dist === 1 && cand.key.length === target.length) {
        let diffs = 0;
        for (let i = 0; i < target.length; i += 1) {
          if (target[i] !== cand.key[i]) diffs += 1;
        }
        reason = diffs === 2 ? '字母颠倒' : '一字之差';
      }

      scored.push({
        word: cand.word,
        key: cand.key,
        meaning: cand.meaning,
        phonetic: cand.phonetic,
        reason,
        dist,
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.dist - b.dist || a.word.localeCompare(b.word));
  return scored.slice(0, limit);
}

/** 高亮 otherWord 中与 baseWord 不同的字符片段（返回已转义 HTML），一眼区分 adapt vs adopt */
export function highlightWordDiffHtml(baseWord, otherWord) {
  const a = String(baseWord || '').toLowerCase();
  const b = String(otherWord || '');
  const bLow = b.toLowerCase();
  if (!a || !b) return esc(b);

  // 共同前缀 & 共同后缀
  let prefix = 0;
  const minLen = Math.min(a.length, bLow.length);
  while (prefix < minLen && a[prefix] === bLow[prefix]) prefix += 1;

  let suffix = 0;
  while (
    suffix < minLen - prefix
    && a[a.length - 1 - suffix] === bLow[bLow.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const head = b.slice(0, prefix);
  const mid = b.slice(prefix, b.length - suffix);
  const tail = suffix > 0 ? b.slice(b.length - suffix) : '';
  if (!mid) return esc(b);
  return `${esc(head)}<mark class="mc-diff-hl">${esc(mid)}</mark>${esc(tail)}`;
}

/* ---------------- 手动「⚡ 串了」双向绑定持久化 ---------------- */

export async function getConfusablePairsMap() {
  const raw = await kvGet(CONFUSABLE_PAIRS_KEY, {});
  return raw && typeof raw === 'object' ? { ...raw } : {};
}

export function getBoundConfusableKeys(wordText, pairsMap = {}) {
  const key = keyOf(wordText);
  if (!key || !pairsMap) return [];
  const list = pairsMap[key];
  return Array.isArray(list) ? list.filter(Boolean) : [];
}

export async function bindConfusablePair(wordA, wordB) {
  const a = keyOf(wordA);
  const b = keyOf(wordB);
  if (!a || !b || a === b) return { changed: false, pairsMap: await getConfusablePairsMap() };

  const map = await getConfusablePairsMap();
  const listA = Array.isArray(map[a]) ? [...map[a]] : [];
  const listB = Array.isArray(map[b]) ? [...map[b]] : [];
  let changed = false;

  if (!listA.includes(b)) {
    listA.push(b);
    map[a] = listA;
    changed = true;
  }
  if (!listB.includes(a)) {
    listB.push(a);
    map[b] = listB;
    changed = true;
  }
  if (changed) await kvSet(CONFUSABLE_PAIRS_KEY, map);
  return { changed, pairsMap: map };
}

export async function unbindConfusablePair(wordA, wordB) {
  const a = keyOf(wordA);
  const b = keyOf(wordB);
  if (!a || !b) return { changed: false, pairsMap: await getConfusablePairsMap() };

  const map = await getConfusablePairsMap();
  let changed = false;

  if (Array.isArray(map[a])) {
    const next = map[a].filter((x) => x !== b);
    if (next.length !== map[a].length) {
      changed = true;
      if (next.length) map[a] = next;
      else delete map[a];
    }
  }
  if (Array.isArray(map[b])) {
    const next = map[b].filter((x) => x !== a);
    if (next.length !== map[b].length) {
      changed = true;
      if (next.length) map[b] = next;
      else delete map[b];
    }
  }
  if (changed) await kvSet(CONFUSABLE_PAIRS_KEY, map);
  return { changed, pairsMap: map };
}

/**
 * 易混词对前后挨着穿插出题：
 * - 若队列中同时包含手动绑定的 A 与 B，自动将 B 挪到 A 后紧邻位置对比训练；
 * - 若 pullPartners=true（难词/观察区复测）且 B 不在队列内但在 corpusByKey 中，
 *   插入一张轻量「isConfusableCompanion: true」陪考卡紧跟在 A 后方对比。
 */
export function interleaveConfusablePairs(
  queue = [],
  pairsMap = {},
  corpusByKey = new Map(),
  { pullPartners = false } = {},
) {
  const src = Array.isArray(queue) ? queue : [];
  if (!src.length || !pairsMap || !Object.keys(pairsMap).length) return src.slice();

  const itemByKey = new Map();
  for (const item of src) {
    if (item?.key && !itemByKey.has(item.key)) {
      itemByKey.set(item.key, item);
    }
  }

  const placed = new Set();
  const result = [];

  for (const item of src) {
    if (!item?.key || placed.has(item.key)) continue;
    placed.add(item.key);
    result.push(item);

    const partnerKeys = getBoundConfusableKeys(item.key, pairsMap);
    for (const pKey of partnerKeys) {
      if (placed.has(pKey)) continue;
      const inQueue = itemByKey.get(pKey);
      if (inQueue) {
        placed.add(pKey);
        result.push({ ...inQueue, pairedWith: item.word?.word || item.key });
      } else if (pullPartners && corpusByKey?.has(pKey)) {
        const entry = corpusByKey.get(pKey);
        placed.add(pKey);
        result.push({
          key: pKey,
          word: {
            id: `cf_${pKey}`,
            word: entry.word,
            meaning: entry.meaning || '',
            phonetic: entry.phonetic || '',
            pos: entry.pos || '',
            sourceBankName: '易混陪考',
          },
          bankId: '',
          bankName: '易混陪考',
          sourceBanks: ['易混陪考'],
          sourceBankIds: [],
          cardMode: item.cardMode || 'en-cn',
          isConfusableCompanion: true,
          pairedWith: item.word?.word || item.key,
        });
      }
    }
  }

  return result;
}
