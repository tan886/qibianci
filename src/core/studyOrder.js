/**
 * 新学第 1 遍 → 第 2 遍记忆科学化排序与组大小计算（0.19.14）：
 * 1. calcStudyGroupSize：保持大份（50–60 词）仍为 5 组，同时避免小份（15–20 词）被切碎成 3–4 词一组。
 * 2. buildPass2ReviewIds：第 2 遍自动去重（兼容 smartRepeat）、错词/模糊优先、组内随机打乱，
 *    并避免刚学完最后一张词立刻出现在第 2 遍第 1 张（打破短期回声效应）。
 */

export function calcStudyGroupSize(totalWords, { sentence = false } = {}) {
  const total = Math.max(0, Math.floor(Number(totalWords) || 0));
  if (total === 0) return 1;
  const minGroup = sentence ? 5 : 10;
  return Math.min(total, Math.max(minGroup, Math.ceil(total / 5)));
}

export function shuffleInPlace(list, rng = Math.random) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

export function buildPass2ReviewIds(groupWords, ratingMap = new Map(), { lastWordId = '', rng = Math.random } = {}) {
  const seen = new Set();
  const weakIds = [];
  const rememberIds = [];

  for (const w of groupWords || []) {
    const id = w?.id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const rating = ratingMap instanceof Map ? ratingMap.get(id) : ratingMap?.[id];
    if (rating === 'unfamiliar' || rating === 'fuzzy') {
      weakIds.push(id);
    } else {
      rememberIds.push(id);
    }
  }

  shuffleInPlace(weakIds, rng);
  shuffleInPlace(rememberIds, rng);

  const ordered = [...weakIds, ...rememberIds];
  if (ordered.length >= 3 && lastWordId && ordered[0] === lastWordId) {
    if (weakIds.length >= 2) {
      const swapIdx = weakIds.length - 1;
      const tmp = ordered[0];
      ordered[0] = ordered[swapIdx];
      ordered[swapIdx] = tmp;
    } else if (weakIds.length === 0) {
      const swapIdx = Math.floor(ordered.length / 2);
      const tmp = ordered[0];
      ordered[0] = ordered[swapIdx];
      ordered[swapIdx] = tmp;
    }
  }

  return { ids: ordered, weakCount: weakIds.length };
}
