import { describe, it, expect } from 'vitest';
import { applyReviewRating, applyFreeReviewRating } from '../src/core/review.js';
import { HOUR } from '../src/core/constants.js';

const NOW = 1_760_000_000_000;
const base = {
  stage: 2,
  firstStudyAt: NOW - HOUR,
  nextReviewAt: NOW,
  failCount: 0,
  fuzzyCount: 0,
  consecutivePass: 0,
  marked: false,
  markedAt: 0,
  known: false,
};

describe('applyReviewRating', () => {
  it('记住了：stage+1，11.5 小时后（规格例子）', () => {
    const p = applyReviewRating(base, 'remember', NOW);
    expect(p.stage).toBe(3);
    expect(p.nextReviewAt).toBe(NOW + 11.5 * HOUR);
    expect(p.consecutivePass).toBe(1);
    expect(p.lastReviewedAt).toBe(NOW);
  });

  it('模糊：stage+1，6.9 小时后（规格例子），fuzzyCount+1，不加 consecutivePass', () => {
    const p = applyReviewRating(base, 'fuzzy', NOW);
    expect(p.stage).toBe(3);
    expect(p.nextReviewAt).toBe(NOW + 6.9 * HOUR);
    expect(p.fuzzyCount).toBe(1);
    expect(p.consecutivePass).toBe(0);
  });

  it('不熟：stage 与 nextReviewAt 不动，failCount+1，consecutivePass 清零', () => {
    const p = applyReviewRating({ ...base, consecutivePass: 3, nextReviewAt: 123 }, 'unfamiliar', NOW);
    expect(p.stage).toBe(2);
    expect(p.nextReviewAt).toBe(123);
    expect(p.failCount).toBe(1);
    expect(p.consecutivePass).toBe(0);
    expect(p.lastFailAt).toBe(NOW);
  });

  it('第 6 遍记住 → stage 7，nextReviewAt=0', () => {
    const p = applyReviewRating({ ...base, stage: 6 }, 'remember', NOW);
    expect(p.stage).toBe(7);
    expect(p.nextReviewAt).toBe(0);
  });

  it('已认识：known=true，consecutivePass 只加 1 次，stage 照常 +1', () => {
    const p = applyReviewRating(base, 'remember', NOW, { known: true });
    expect(p.known).toBe(true);
    expect(p.knownAt).toBe(NOW);
    expect(p.consecutivePass).toBe(1);
    expect(p.stage).toBe(3);
  });

  it('连续通过 2 次且 failCount>=2 → 自动移出难词本并清零 failCount', () => {
    const p = applyReviewRating({
      ...base,
      marked: true,
      markedAt: 1,
      failCount: 2,
      consecutivePass: 1,
    }, 'remember', NOW);
    expect(p.consecutivePass).toBe(2);
    expect(p.marked).toBe(false);
    expect(p.markedAt).toBe(0);
    expect(p.failCount).toBe(0);
  });
});

describe('applyFreeReviewRating（自主复习）', () => {
  it('记住了：stage 封顶 7，nextReviewAt 固定 +12 小时，freeReviewCount+1', () => {
    const p = applyFreeReviewRating({ ...base, stage: 7, freeReviewCount: 2 }, 'remember', NOW);
    expect(p.stage).toBe(7);
    expect(p.nextReviewAt).toBe(NOW + 12 * HOUR);
    expect(p.freeReviewCount).toBe(3);
    expect(p.consecutivePass).toBe(1);
  });

  it('模糊：stage+1，同样固定 +12 小时，fuzzyCount+1', () => {
    const p = applyFreeReviewRating({ ...base, stage: 3 }, 'fuzzy', NOW);
    expect(p.stage).toBe(4);
    expect(p.nextReviewAt).toBe(NOW + 12 * HOUR);
    expect(p.fuzzyCount).toBe(1);
    expect(p.freeReviewCount).toBe(1);
  });

  it('不熟：stage 与 nextReviewAt 不动', () => {
    const p = applyFreeReviewRating({ ...base, stage: 7, nextReviewAt: 999 }, 'unfamiliar', NOW);
    expect(p.stage).toBe(7);
    expect(p.nextReviewAt).toBe(999);
    expect(p.failCount).toBe(1);
    expect(p.consecutivePass).toBe(0);
  });
});
