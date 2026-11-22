import { addDays, dateKey, dayStart } from './dates.js';

/**
 * 连续打卡：最新打卡必须是今天或昨天，往前逐日比对，断一天就停。
 */
export function calcStreak(records, now) {
  const data = records || {};
  const today = dayStart(now);
  const todayKey = dateKey(today);
  const yesterdayKey = dateKey(addDays(today, -1));
  const checkedInToday = !!data[todayKey];

  let start = null;
  if (data[todayKey]) start = today;
  else if (data[yesterdayKey]) start = addDays(today, -1);
  if (start == null) return { streakDays: 0, checkedInToday };

  let streakDays = 0;
  for (let i = 0; i < 400; i += 1) {
    const key = dateKey(addDays(start, -i));
    if (data[key]) streakDays += 1;
    else break;
  }
  return { streakDays, checkedInToday };
}
