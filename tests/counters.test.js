import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { deleteDB } from '../src/data/db.js';
import { bumpDailyCounter, getDailyCounters } from '../src/data/counters.js';
import { buildCounterStats } from '../src/core/trend.js';

const day = (d, h = 10) => new Date(2026, 0, d, h, 0, 0).getTime();

beforeEach(async () => { await deleteDB(); });
afterAll(async () => { await deleteDB(); });

describe('按轨道计数（kv）', () => {
  it('新学 / 复习分别累加，并按日期汇总成趋势', async () => {
    await bumpDailyCounter('track-a', 'new', 3, day(1));
    await bumpDailyCounter('track-a', 'review', 4, day(1));
    await bumpDailyCounter('track-b', 'new', 2, day(1));
    await bumpDailyCounter('track-a', 'review', 5, day(2));

    const all = await getDailyCounters();
    expect(all['track-a']['2026-01-01']).toEqual({ new: 3, review: 4 });

    const buckets = buildCounterStats(all, 2, day(2, 23));
    expect(buckets[0]).toMatchObject({ date: '2026-01-01', newCount: 5, reviewCount: 4, total: 9 });
    expect(buckets[1]).toMatchObject({ date: '2026-01-02', newCount: 0, reviewCount: 5, total: 5 });
  });

  it('没有计数的日期为 0，不回填旧数据', async () => {
    const buckets = buildCounterStats({}, 3, day(3, 22));
    expect(buckets.every((b) => b.total === 0)).toBe(true);
  });
});
