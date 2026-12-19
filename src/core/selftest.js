import { addDays, dayStart } from './dates.js';

export const SELFTEST_COUNT = 5;
export const SELFTEST_COUNTS = [5, 10, 20];
export const SELFTEST_MS = 30_000;

export function eligibleWords(words) {
  return (words || []).filter((w) => w && w.word && w.meaning);
}

function shuffle(list, rng) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 按范围取题源：全部 / 今天学过或复习过 / 难词本 */
export function scopeWords(words, progress, scope, ts) {
  const list = eligibleWords(words);
  if (scope === 'hard') return list.filter((w) => progress?.[w.id]?.marked);
  if (scope === 'today') {
    const start = dayStart(ts);
    const end = addDays(start, 1);
    return list.filter((w) => {
      const p = progress?.[w.id];
      if (!p) return false;
      const firstToday = p.firstStudyAt >= start && p.firstStudyAt < end;
      const reviewToday = p.lastReviewedAt >= start && p.lastReviewedAt < end;
      return firstToday || reviewToday;
    });
  }
  return list;
}

/**
 * 生成一轮题目。direction: 'cn-en'（题干中文、选英文）| 'en-cn'。
 * 只使用有释义的词；词库不足 4 个词时返回空数组。
 */
export function buildQuestions(candidates, pool, {
  count = SELFTEST_COUNT,
  direction = 'cn-en',
  rng = Math.random,
} = {}) {
  const usablePool = eligibleWords(pool);
  const poolKeys = new Set(usablePool.map((w) => w.word.toLowerCase()));
  if (poolKeys.size < 4) return [];

  const picked = shuffle(
    candidates.filter((w) => w && w.word && w.meaning),
    rng,
  ).slice(0, Math.max(1, count));

  return picked.map((word) => {
    const used = new Set([direction === 'cn-en' ? word.word.toLowerCase() : word.meaning]);
    const distractors = [];
    for (const cand of shuffle(usablePool, rng)) {
      if (distractors.length >= 3) break;
      if (cand.id === word.id) continue;
      const key = direction === 'cn-en' ? cand.word.toLowerCase() : cand.meaning;
      if (used.has(key)) continue;
      used.add(key);
      distractors.push(cand);
    }
    const options = shuffle([
      {
        text: direction === 'cn-en' ? word.word : word.meaning,
        wordText: word.word,
        meaning: word.meaning,
        correct: true,
      },
      ...distractors.map((d) => ({
        text: direction === 'cn-en' ? d.word : d.meaning,
        wordText: d.word,
        meaning: d.meaning,
        correct: false,
      })),
    ], rng);
    return {
      word,
      direction,
      stem: direction === 'cn-en' ? word.meaning : word.word,
      hint: direction === 'cn-en' ? '看中文 · 选英文' : '看英文 · 选中文',
      answer: direction === 'cn-en' ? word.word : word.meaning,
      options,
    };
  });
}
