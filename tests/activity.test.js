import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  createPlan,
  saveProgressEntry,
  getTrack,
} from '../src/data/db.js';
import { saveSettings } from '../src/data/settings.js';
import { bumpDailyCounter } from '../src/data/counters.js';
import {
  getTodayNewCount,
  getTrend,
  maybeCheckin,
  getStreakInfo,
} from '../src/data/activity.js';

beforeEach(async () => { await deleteDB(); });
afterAll(async () => { await deleteDB(); });

describe('每日活动 / 打卡', () => {
  it('今日新学达到目标 → 打卡，连续 1 天，趋势有一根新学柱', async () => {
    const { bank } = await createBankFromItems('测试词库', [
      { word: 'a', meaning: 'A' },
      { word: 'b', meaning: 'B' },
    ]);
    await createPlan(bank.id, { partCount: 1 });
    const track = await getTrack(bank.id);
    const ts = Date.now();
    await saveProgressEntry(bank.id, track.words[0].id, {
      stage: 2, firstStudyAt: ts, nextReviewAt: ts + 1_800_000,
    });
    await saveProgressEntry(bank.id, track.words[1].id, {
      stage: 2, firstStudyAt: ts, nextReviewAt: ts + 1_800_000,
    });
    await bumpDailyCounter(bank.id, 'new', 2, ts);
    await saveSettings({ dailyGoal: 2 });

    expect(await getTodayNewCount(ts)).toBe(2);
    const check = await maybeCheckin(ts);
    expect(check.newlyCheckedIn).toBe(true);
    expect(check.streak).toBe(1);

    const info = await getStreakInfo(ts);
    expect(info.streakDays).toBe(1);
    expect(info.todayWords).toBe(2);

    const trend = await getTrend(7, ts);
    const today = trend[trend.length - 1];
    expect(today.newCount).toBe(2);

    const again = await maybeCheckin(ts);
    expect(again.newlyCheckedIn).toBe(false);
    expect(again.checkedIn).toBe(true);
  });

  it('未达到目标不打卡', async () => {
    const { bank } = await createBankFromItems('测试词库', [
      { word: 'a', meaning: 'A' },
      { word: 'b', meaning: 'B' },
    ]);
    await createPlan(bank.id, { partCount: 1 });
    const track = await getTrack(bank.id);
    const ts = Date.now();
    await saveProgressEntry(bank.id, track.words[0].id, {
      stage: 2, firstStudyAt: ts, nextReviewAt: ts + 1_800_000,
    });
    await saveSettings({ dailyGoal: 20 });
    const check = await maybeCheckin(ts);
    expect(check.checkedIn).toBe(false);
    expect(check.newlyCheckedIn).toBe(false);
  });
});
