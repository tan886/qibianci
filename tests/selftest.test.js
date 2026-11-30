import { describe, it, expect } from 'vitest';
import { buildQuestions, scopeWords, eligibleWords } from '../src/core/selftest.js';

const ts = new Date(2026, 0, 3, 12, 0, 0).getTime();
const todayStart = new Date(2026, 0, 3, 0, 0, 0).getTime();
const words = ['a', 'b', 'c', 'd', 'e', 'f'].map((w, i) => ({
  id: w,
  word: w,
  meaning: `义${i}`,
  part: 1,
}));
const progress = {
  a: { firstStudyAt: todayStart + 1000 },
  b: { lastReviewedAt: todayStart + 2000 },
  c: { firstStudyAt: todayStart - 86400000, marked: true },
};

describe('极速自测', () => {
  it('只取有释义的词', () => {
    expect(eligibleWords([...words, { id: 'x', word: 'x', meaning: '' }])).toHaveLength(6);
  });

  it('范围：今天学过或复习过 / 难词', () => {
    expect(scopeWords(words, progress, 'today', ts).map((w) => w.id)).toEqual(['a', 'b']);
    expect(scopeWords(words, progress, 'hard', ts).map((w) => w.id)).toEqual(['c']);
    expect(scopeWords(words, progress, 'all', ts)).toHaveLength(6);
  });

  it('5 题、4 个不重复选项、正确答案在选项里', () => {
    const qs = buildQuestions(words, words, { count: 5, direction: 'cn-en', rng: () => 0.3 });
    expect(qs).toHaveLength(5);
    for (const q of qs) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options.map((o) => o.text)).size).toBe(4);
      expect(q.options.filter((o) => o.correct)).toHaveLength(1);
      expect(q.options.find((o) => o.correct).text).toBe(q.word.word);
    }
  });

  it('英 → 中：题干是英文，选项是释义', () => {
    const [q] = buildQuestions(words, words, { count: 1, direction: 'en-cn', rng: () => 0.5 });
    expect(q.stem).toBe(q.word.word);
    expect(q.options.find((o) => o.correct).text).toBe(q.word.meaning);
  });

  it('词库不足 4 个词返回空', () => {
    expect(buildQuestions(words.slice(0, 3), words.slice(0, 3))).toEqual([]);
  });
});
