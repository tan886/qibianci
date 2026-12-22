import { getWordFrequencyInfo } from './wordFrequency.js';

/**
 * 分份算法：
 * - freq-front：高频词集中前几份（高频在前，中频在中，低频在后，份内轻洗牌防扎堆）。
 * - freq-even：按考频蛇形均匀分配到每份（每份高中低频数量相近，份内轻洗牌，1 份也会打乱）。
 * - shuffle：真正使用 Fisher-Yates 洗牌打乱全部词条顺序后再切块（哪怕 1 份也会打乱）。
 * - even：按原顺序轮询分发（第 i 个词进第 i % 份数 份，兼容旧调用与单测）。
 * - sequential：从最前面开始一段一段往后切（原顺序切块，不打乱）。
 */

function shuffleArrayInPlace(arr, rng = Math.random) {
  const src = arr.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  if (arr.length >= 2 && rng === Math.random && arr.every((w, i) => w === src[i])) {
    const tmp = arr[0];
    arr[0] = arr[arr.length - 1];
    arr[arr.length - 1] = tmp;
  }
  return arr;
}

function sortByFrequencyStable(words, dictFreqMap = null) {
  const src = Array.isArray(words) ? words : [];
  return src
    .map((word, idx) => ({
      word,
      idx,
      rank: getWordFrequencyInfo(word, dictFreqMap).rank,
    }))
    .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
    .map((item) => item.word);
}

/** 高频词集中前几份：按考频排序后连续切块，每份内部可轻洗牌避免同首字母扎堆 */
export function frequencyFrontParts(
  words,
  parts,
  { dictFreqMap = null, rng = Math.random, shuffleWithin = true } = {},
) {
  const n = Math.max(1, Math.floor(parts) || 1);
  const sorted = sortByFrequencyStable(words, dictFreqMap);
  const buckets = sequentialSlice(sorted, n);
  if (shuffleWithin && n > 1) {
    for (const bucket of buckets) {
      if (bucket.length > 1) shuffleArrayInPlace(bucket, rng);
    }
  }
  return buckets;
}

/** 均匀分配到每份：按考频排序后采用蛇形分桶（0→N-1, N-1→0），每份高中低频数量相近 */
export function frequencyEvenParts(
  words,
  parts,
  { dictFreqMap = null, rng = Math.random, shuffleWithin = true } = {},
) {
  const n = Math.max(1, Math.floor(parts) || 1);
  const sorted = sortByFrequencyStable(words, dictFreqMap);
  const buckets = Array.from({ length: n }, () => []);

  sorted.forEach((w, i) => {
    const row = Math.floor(i / n);
    const col = i % n;
    const bucketIdx = row % 2 === 0 ? col : (n - 1 - col);
    buckets[bucketIdx].push(w);
  });

  if (shuffleWithin) {
    for (const bucket of buckets) {
      if (bucket.length > 1) shuffleArrayInPlace(bucket, rng);
    }
  }
  return buckets;
}

export function shuffleParts(words, parts, rng = Math.random) {
  const src = Array.isArray(words) ? words : [];
  const out = shuffleArrayInPlace(src.slice(), rng);
  return sequentialSlice(out, parts);
}

export function sequentialSlice(words, parts) {
  const n = Math.max(1, Math.floor(parts) || 1);
  const base = Math.floor(words.length / n);
  const rem = words.length % n;
  const out = [];
  let pos = 0;
  for (let i = 0; i < n; i += 1) {
    const size = base + (i < rem ? 1 : 0);
    out.push(words.slice(pos, pos + size));
    pos += size;
  }
  return out;
}

export function roundRobinParts(words, parts) {
  const n = Math.max(1, Math.floor(parts) || 1);
  const out = Array.from({ length: n }, () => []);
  words.forEach((w, i) => {
    out[i % n].push(w);
  });
  return out;
}

export function splitIntoParts(words, parts, mode = 'even', rng = Math.random, opts = {}) {
  if (mode === 'freq-front') return frequencyFrontParts(words, parts, { ...opts, rng });
  if (mode === 'freq-even') return frequencyEvenParts(words, parts, { ...opts, rng });
  if (mode === 'shuffle') return shuffleParts(words, parts, rng);
  if (mode === 'sequential') return sequentialSlice(words, parts);
  return roundRobinParts(words, parts);
}

/**
 * 「分几份？」弹层的默认选中：
 * 总数 >= 300 → 预设 10；否则 → 自定义 max(1, round(总数 / 60))。
 */
export function defaultPartsSelection(total, perPart = 60) {
  const n = Math.max(0, Number(total) || 0);
  if (n >= 300 && perPart === 60) return { preset: 10, custom: null };
  return { preset: null, custom: Math.max(1, Math.round(n / perPart)) };
}

/** 「分为 N 份，每份约 M 个单词」里的 M。 */
export function averagePartSize(total, parts) {
  const n = Math.max(1, Math.floor(parts) || 1);
  return Math.round((Number(total) || 0) / n);
}
