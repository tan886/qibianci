import { describe, it, expect } from 'vitest';
import { dayStart, dateKey, addDays } from '../src/core/dates.js';
import { buildDailyStats } from '../src/core/trend.js';
import { calcStreak } from '../src/core/checkin.js';

const now = new Date(2026, 5, 15, 12, 0, 0).getTime();

describe('日期工具', () => {
  it('本地日期 key / 加天', () => {
    expect(dateKey(now)).toBe('2026-06-15');
    expect(dateKey(addDays(now, 1))).toBe('2026-06-16');
    expect(dayStart(now)).toBe(new Date(2026, 5, 15, 0, 0, 0).getTime());
  });
});

describe('组合：趋势与连续打卡', () => {
  it('跨天趋势 + 连续 2 天', () => {
    const d1 = new Date(2026, 5, 14, 10).getTime();
    const d2 = new Date(2026, 5, 15, 10).getTime();
    const tracks = [{
      words: [{ id: 'a' }, { id: 'b' }],
      progress: {
        a: { firstStudyAt: d1, lastReviewedAt: d1 },
        b: { firstStudyAt: d1, lastReviewedAt: d2 },
      },
    }];
    const buckets = buildDailyStats(tracks, 2, now);
    expect(buckets[0].newCount).toBe(2);
    expect(buckets[1].reviewCount).toBe(1);
    const streak = calcStreak({
      [dateKey(d1)]: {},
      [dateKey(d2)]: {},
    }, now);
    expect(streak.streakDays).toBe(2);
  });
});
