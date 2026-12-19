/**
 * 分份算法。
 * - shuffle：真正使用 Fisher-Yates 洗牌打乱全部词条顺序后再切块（哪怕 1 份也会打乱）。
 * - even：按原顺序轮询分发（第 i 个词进第 i % 份数 份，兼容旧调用与单测）。
 * - sequential：从最前面开始一段一段往后切（原顺序切块）。
 */

export function shuffleParts(words, parts, rng = Math.random) {
  const src = Array.isArray(words) ? words : [];
  const out = src.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  if (out.length >= 2 && rng === Math.random && out.every((w, i) => w === src[i])) {
    const tmp = out[0];
    out[0] = out[out.length - 1];
    out[out.length - 1] = tmp;
  }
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

export function splitIntoParts(words, parts, mode = 'even', rng = Math.random) {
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
