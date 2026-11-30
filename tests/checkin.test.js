import { describe, it, expect } from 'vitest';
import { calcStreak } from '../src/core/checkin.js';

const now = new Date(2026, 0, 10, 12, 0, 0).getTime();

describe('calcStreak', () => {
  it('今天打卡 → 1 天', () => {
    const r = calcStreak({ '2026-01-10': { count: 20, time: now } }, now);
    expect(r.streakDays).toBe(1);
    expect(r.checkedInToday).toBe(true);
  });

  it('今天 + 昨天 + 前天 → 3 天', () => {
    const r = calcStreak({
      '2026-01-10': {},
      '2026-01-09': {},
      '2026-01-08': {},
      '2026-01-06': {},
    }, now);
    expect(r.streakDays).toBe(3);
  });

  it('最新是昨天 → 连续天数从昨天开始算', () => {
    const r = calcStreak({
      '2026-01-09': {},
      '2026-01-08': {},
    }, now);
    expect(r.streakDays).toBe(2);
    expect(r.checkedInToday).toBe(false);
  });

  it('断一天就停', () => {
    const r = calcStreak({
      '2026-01-10': {},
      '2026-01-08': {},
    }, now);
    expect(r.streakDays).toBe(1);
  });

  it('最新早于昨天 → 0', () => {
    expect(calcStreak({ '2026-01-07': {} }, now).streakDays).toBe(0);
  });

  it('没有记录 → 0', () => {
    expect(calcStreak({}, now).streakDays).toBe(0);
  });
});
