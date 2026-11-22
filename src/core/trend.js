import { addDays, dateKey, dayStart } from './dates.js';

/**
 * 只按词去重的趋势数据（开发提示词第 9 节）：
 * - 新学：firstStudyAt 落在当天
 * - 复习：lastReviewedAt 落在当天，且该天不是 firstStudyAt 那天
 * - 同一个词一天内多次复习只算 1 次
 * tracks: [{ trackId, words, progress }]
 */
export function buildDailyStats(tracks, days, now) {
  const n = Math.max(1, Math.floor(days) || 7);
  const end = dayStart(now);
  const buckets = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const ts = addDays(end, -i);
    buckets.push({
      date: dateKey(ts),
      ts,
      newCount: 0,
      reviewCount: 0,
    });
  }
  const map = new Map(buckets.map((b) => [b.date, b]));

  for (const track of tracks || []) {
    const progress = track?.progress || {};
    for (const word of track?.words || []) {
      const p = progress[word.id];
      if (!p) continue;
      if (p.firstStudyAt) {
        const b = map.get(dateKey(p.firstStudyAt));
        if (b) b.newCount += 1;
      }
      if (p.lastReviewedAt) {
        const reviewedDay = dateKey(p.lastReviewedAt);
        const firstDay = p.firstStudyAt ? dateKey(p.firstStudyAt) : '';
        if (reviewedDay !== firstDay) {
          const b = map.get(reviewedDay);
          if (b) b.reviewCount += 1;
        }
      }
    }
  }

  return buckets;
}

export function hasTrendData(buckets) {
  return (buckets || []).some((b) => b.newCount > 0 || b.reviewCount > 0);
}
