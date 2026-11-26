import { listBanks, getCurrentTrack, kvGet, kvSet, shuffleTrackId } from './db.js';
import { getSettings } from './settings.js';
import { getDailyCounters } from './counters.js';
import { buildCounterStats } from '../core/trend.js';
import { calcStreak } from '../core/checkin.js';
import { addDays, dateKey, dayStart } from '../core/dates.js';
import { now } from '../core/clock.js';

/** 每个词库当前生效轨道的数据（所有词库）；可按 kind 过滤 */
export async function getCurrentTracks(kind = null) {
  const banks = await listBanks();
  const tracks = [];
  for (const bank of banks) {
    if (kind && (bank.kind || 'word') !== kind) continue;
    const track = await getCurrentTrack(bank.id);
    if (track) tracks.push(track);
  }
  return tracks;
}

/** 全局「今日新学」：当天 firstStudyAt 的词数 */
export async function getTodayNewCount(ts = now()) {
  const tracks = await getCurrentTracks();
  const start = dayStart(ts);
  const end = addDays(start, 1);
  let count = 0;
  for (const track of tracks) {
    for (const word of track.words || []) {
      const p = track.progress?.[word.id];
      if (p && p.firstStudyAt >= start && p.firstStudyAt < end) count += 1;
    }
  }
  return count;
}

/**
 * 按内容类型生成趋势：单词与句子各自合并正序轨、乱序轨的每日计数。
 * dailyCounters 仍以 trackId 为键；这里只做读取归类，不修改原始记录。
 * 无法映射到现有词库的历史键保持原样，不删除、不猜测类型。
 */
export async function getTrendPair(days = 7, ts = now()) {
  const banks = await listBanks();
  const counters = await getDailyCounters();
  const scoped = { word: {}, sentence: {} };
  for (const bank of banks) {
    const kind = (bank.kind || 'word') === 'sentence' ? 'sentence' : 'word';
    const trackIds = [bank.id, shuffleTrackId(bank.id)];
    for (const trackId of trackIds) {
      const rows = counters[trackId];
      if (rows && typeof rows === 'object') scoped[kind][trackId] = rows;
    }
  }
  return {
    word: buildCounterStats(scoped.word, days, ts),
    sentence: buildCounterStats(scoped.sentence, days, ts),
  };
}

function mergeTrendBuckets(wordBuckets, sentenceBuckets) {
  return (wordBuckets || []).map((bucket, i) => {
    const other = sentenceBuckets?.[i];
    const newCount = bucket.newCount + (other?.newCount || 0);
    const reviewCount = bucket.reviewCount + (other?.reviewCount || 0);
    return { ...bucket, newCount, reviewCount, total: newCount + reviewCount };
  });
}

export async function getTrend(days = 7, ts = now(), kind = null) {
  const pair = await getTrendPair(days, ts);
  if (kind === 'word' || kind === 'sentence') return pair[kind];
  // 保留旧调用语义：不传类型时返回单词 + 句子合计。
  return mergeTrendBuckets(pair.word, pair.sentence);
}

export async function getCheckins() {
  const value = await kvGet('checkins', {});
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export async function getStreakInfo(ts = now()) {
  const records = await getCheckins();
  const info = calcStreak(records, ts);
  const todayWords = await getTodayNewCount(ts);
  return { ...info, todayWords, records };
}

/**
 * 今日新学词数 >= 每日目标时记一次打卡；已打卡则直接返回。
 */
export async function maybeCheckin(ts = now()) {
  const settings = await getSettings();
  const goal = Math.max(1, Number(settings.dailyGoal) || 20);
  const count = await getTodayNewCount(ts);
  const records = await getCheckins();
  const key = dateKey(ts);
  const existingStreak = calcStreak(records, ts).streakDays;

  if (records[key]) {
    return {
      checkedIn: true,
      newlyCheckedIn: false,
      count,
      goal,
      streak: existingStreak,
    };
  }
  if (count < goal) {
    return {
      checkedIn: false,
      newlyCheckedIn: false,
      count,
      goal,
      streak: existingStreak,
    };
  }

  records[key] = { count, time: ts };
  await kvSet('checkins', records);
  return {
    checkedIn: true,
    newlyCheckedIn: true,
    count,
    goal,
    streak: calcStreak(records, ts).streakDays,
  };
}
