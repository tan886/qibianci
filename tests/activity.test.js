import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  createPlan,
  createShuffleTrack,
  shuffleTrackId,
  saveProgressEntry,
  getTrack,
} from '../src/data/db.js';
import { saveSettings } from '../src/data/settings.js';
import { bumpDailyCounter, getDailyCounters } from '../src/data/counters.js';
import {
  getTodayNewCount,
  getTrend,
  getTrendPair,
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

  it('趋势按内容类型合并正序与逆序，单词和句子完全独立', async () => {
    const word = await createBankFromItems('趋势单词', [
      { word: 'apple', meaning: '苹果' },
      { word: 'banana', meaning: '香蕉' },
    ]);
    await createPlan(word.bank.id, { partCount: 1 });
    await createShuffleTrack(word.bank.id);

    const sentence = await createBankFromItems('趋势句子', [
      { word: 'I like apples.', meaning: '我喜欢苹果。' },
      { word: 'See you.', meaning: '回见。' },
    ], { kind: 'sentence' });
    await createPlan(sentence.bank.id, { partCount: 1 });
    await createShuffleTrack(sentence.bank.id);

    const ts = Date.now();
    const wordRndId = shuffleTrackId(word.bank.id);
    const sentenceRndId = shuffleTrackId(sentence.bank.id);
    await bumpDailyCounter(word.bank.id, 'new', 2, ts);
    await bumpDailyCounter(wordRndId, 'new', 1, ts);
    await bumpDailyCounter(word.bank.id, 'review', 1, ts);
    await bumpDailyCounter(sentence.bank.id, 'new', 3, ts);
    await bumpDailyCounter(sentenceRndId, 'review', 2, ts);

    const pair = await getTrendPair(7, ts);
    const wordToday = pair.word.at(-1);
    const sentenceToday = pair.sentence.at(-1);
    expect(wordToday).toMatchObject({ newCount: 3, reviewCount: 1, total: 4 });
    expect(sentenceToday).toMatchObject({ newCount: 3, reviewCount: 2, total: 5 });

    const wordTrend = await getTrend(7, ts, 'word');
    expect(wordTrend.at(-1).newCount).toBe(3);
    const sentenceTrend = await getTrend(7, ts, 'sentence');
    expect(sentenceTrend.at(-1).reviewCount).toBe(2);
    const combined = await getTrend(7, ts);
    expect(combined.at(-1)).toMatchObject({ newCount: 6, reviewCount: 3, total: 9 });

    // 无法映射到现有词库的历史计数保持原样，不参与归类、也不会被删除。
    await bumpDailyCounter('legacy-unknown-track', 'new', 9, ts);
    expect((await getTrendPair(7, ts)).word.at(-1).newCount).toBe(3);
    expect((await getDailyCounters())['legacy-unknown-track']).toBeTruthy();
  });
});
