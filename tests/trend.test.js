import { describe, it, expect } from 'vitest';
import { buildDailyStats, hasTrendData } from '../src/core/trend.js';

const day = (d, h = 10) => new Date(2026, 0, d, h, 0, 0).getTime();

const tracks = [{
  trackId: 'bank1',
  words: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  progress: {
    a: { firstStudyAt: day(2), lastReviewedAt: day(2) },
    b: { firstStudyAt: day(1), lastReviewedAt: day(2) },
    c: { firstStudyAt: day(1), lastReviewedAt: day(1) },
  },
}];

describe('buildDailyStats（按词去重）', () => {
  const buckets = buildDailyStats(tracks, 3, day(3, 23));

  it('同一天既首次学习又复习只算新学', () => {
    expect(buckets[1].date).toBe('2026-01-02');
    expect(buckets[1].newCount).toBe(1);
    expect(buckets[1].reviewCount).toBe(1); // b 的 lastReviewedAt 在 1/2
  });

  it('只统计 firstStudyAt 当天为新学', () => {
    expect(buckets[0].date).toBe('2026-01-01');
    expect(buckets[0].newCount).toBe(2);
    expect(buckets[0].reviewCount).toBe(0);
  });

  it('按词去重，同一天多次复习只算 1 次', () => {
    const multi = [{
      words: [{ id: 'x' }],
      progress: { x: { firstStudyAt: day(1), lastReviewedAt: day(2) } },
    }];
    const b = buildDailyStats(multi, 2, day(2, 23));
    expect(b[1].reviewCount).toBe(1);
  });

  it('无数据检测', () => {
    expect(hasTrendData(buckets)).toBe(true);
    expect(hasTrendData(buildDailyStats([], 7, day(3)))).toBe(false);
  });
});
