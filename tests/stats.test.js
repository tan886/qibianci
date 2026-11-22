import { describe, it, expect } from 'vitest';
import { getStats, isBankCompleted, bankCompleteHint } from '../src/core/stats.js';

const words = Array.from({ length: 10 }, (_, i) => ({ id: `w${i}`, part: 1 }));

describe('getStats 掌握度', () => {
  it('空进度全是待学习', () => {
    const s = getStats(words, {}, null);
    expect(s.totalWords).toBe(10);
    expect(s.masteredWords).toBe(0);
    expect(s.learningWords).toBe(0);
    expect(s.pendingWords).toBe(10);
    expect(s.totalPercent).toBe(0);
    expect(s.stages).toHaveLength(8);
  });

  it('stage 按 0~7 钳位分桶，mastered = stage>=7', () => {
    const progress = {
      w0: { stage: 7 },
      w1: { stage: 9 }, // 额外遍按 7 算
      w2: { stage: 2 },
      w3: { stage: 0 },
    };
    const s = getStats(words, progress, { currentPart: 2, partCount: 4 });
    expect(s.stages[7].count).toBe(2);
    expect(s.stages[2].count).toBe(1);
    expect(s.stages[0].count).toBe(7);
    expect(s.masteredWords).toBe(2);
    expect(s.totalPercent).toBe(20);
    expect(s.learningWords).toBe(3);
    expect(s.currentPart).toBe(2);
    expect(s.partCount).toBe(4);
  });
});

describe('词库完成判定', () => {
  it('currentPart > partCount 即学完', () => {
    expect(isBankCompleted({ currentPart: 2, partCount: 1 })).toBe(true);
    expect(isBankCompleted({ currentPart: 1, partCount: 1 })).toBe(false);
    expect(isBankCompleted(null)).toBe(false);
  });

  it('完成副标区分是否全部满七遍', () => {
    expect(bankCompleteHint({ masteredWords: 10, totalWords: 10 })).toBe('七遍已学完 · 可随时自主复习');
    expect(bankCompleteHint({ masteredWords: 7, totalWords: 10 })).toBe('继续复习，还有 3 词未满七遍');
  });
});
