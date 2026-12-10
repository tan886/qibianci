/**
 * 确定性洗牌：字符串哈希 + mulberry32 + Fisher-Yates。
 * 规格只说「标准 32 位字符串哈希」，未给出原实现，这里用 FNV-1a（见 我的取舍.md）。
 */

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 同一种子永远得到同一顺序；不改原数组。 */
export function seededShuffle(list, seed) {
  const out = list.slice();
  const rnd = mulberry32(hashSeed(seed));
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/**
 * 份内洗牌（补充规格 G.3）：
 * 先按 part 分组（份序 = part 首次出现顺序），每份内部用 seed#part 洗牌。
 */
export function shuffleWithinParts(words, seed) {
  const order = [];
  const groups = new Map();
  for (const w of words) {
    const part = Number(w.part) || 0;
    if (!groups.has(part)) {
      groups.set(part, []);
      order.push(part);
    }
    groups.get(part).push(w);
  }
  const out = [];
  for (const part of order) {
    out.push(...seededShuffle(groups.get(part), `${seed}#${part}`));
  }
  return out;
}
