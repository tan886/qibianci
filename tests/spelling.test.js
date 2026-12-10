import { describe, it, expect } from 'vitest';
import {
  normalizeSpelling,
  isSpellingCorrect,
  applySpellingSuccess,
  applySpellingMiss,
} from '../src/core/spelling.js';
import { HOUR } from '../src/core/constants.js';

const NOW = 1_760_000_000_000;
const base = {
  stage: 2,
  firstStudyAt: NOW - HOUR,
  nextReviewAt: NOW,
  spellOk: 0,
  spellOkStage: 0,
  spellVoidAt: 0,
  spellSkipUsed: 0,
  spellSkipped: [],
  consecutivePass: 0,
  failCount: 0,
  marked: false,
  markedAt: 0,
};

describe('拼写判定', () => {
  it('大小写、前后空格、词组中间多余空格都不算错', () => {
    expect(isSpellingCorrect('give up', '  GIVE   UP  ')).toBe(true);
    expect(isSpellingCorrect('Apple', 'apple')).toBe(true);
    expect(normalizeSpelling(' look   forward  to ')).toBe('look forward to');
  });

  it('拼错就是错', () => {
    expect(isSpellingCorrect('apple', 'appel')).toBe(false);
  });
});

describe('applySpellingSuccess', () => {
  it('第一次拼对：spellOk+1，stage+1，11.5 小时后（还没额度）', () => {
    const p = applySpellingSuccess(base, NOW);
    expect(p.spellOk).toBe(1);
    expect(p.spellOkStage).toBe(2);
    expect(p.spellSkipUsed).toBe(0);
    expect(p.stage).toBe(3);
    expect(p.nextReviewAt).toBe(NOW + 11.5 * HOUR);
  });

  it('同一 stage 重复拼对不重复加 spellOk', () => {
    const p = applySpellingSuccess({ ...base, spellOk: 1, spellOkStage: 2 }, NOW);
    expect(p.spellOk).toBe(1);
    expect(p.stage).toBe(3);
    expect(p.spellSkipUsed).toBe(0);
  });

  it('跨到下一个 stage 第二次拼对：获得 1 个额度，一次前进 2 遍', () => {
    const p = applySpellingSuccess({
      ...base,
      stage: 3,
      spellOk: 1,
      spellOkStage: 2,
    }, NOW);
    expect(p.spellOk).toBe(2);
    expect(p.stage).toBe(5);
    expect(p.spellSkipUsed).toBe(1);
    expect(p.spellSkipped).toEqual([4]);
    expect(p.nextReviewAt).toBeGreaterThan(NOW);
  });

  it('第 6 遍拼对：到 stage 7，nextReviewAt=0，不跳', () => {
    const p = applySpellingSuccess({ ...base, stage: 6 }, NOW);
    expect(p.stage).toBe(7);
    expect(p.nextReviewAt).toBe(0);
  });
});

describe('applySpellingMiss', () => {
  it('拼错把 spellOk 计数作废，不扣 stage', () => {
    const p = applySpellingMiss({ ...base, spellOk: 2, stage: 3 }, NOW);
    expect(p.spellVoidAt).toBe(2);
    expect(p.stage).toBe(3);
    expect(p.spellOk).toBe(2);
  });

  it('spellOk=0 时拼错不写 spellVoidAt', () => {
    const p = applySpellingMiss(base, NOW);
    expect(p.spellVoidAt).toBe(0);
  });
});
