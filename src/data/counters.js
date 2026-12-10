import { kvGet, kvSet } from './db.js';
import { dateKey } from '../core/dates.js';
import { now } from '../core/clock.js';

/**
 * 按「轨道 + 日期」保存的学习计数，存在 kv 的 dailyCounters 里。
 * 结构：{ [trackId]: { "YYYY-MM-DD": { new: 0, review: 0 } } }
 * 只加字段，不改旧数据；没有记录的日期读出来就是 0。
 */
export const COUNTERS_KEY = 'dailyCounters';

async function readAll() {
  const value = await kvGet(COUNTERS_KEY, {});
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export async function bumpDailyCounter(trackId, type, count = 1, ts = now()) {
  const n = Number(count) || 0;
  if (!trackId || n <= 0) return;
  const all = await readAll();
  const day = dateKey(ts);
  const row = all[trackId] || (all[trackId] = {});
  const cell = row[day] || (row[day] = { new: 0, review: 0 });
  if (type === 'new') cell.new = (Number(cell.new) || 0) + n;
  else cell.review = (Number(cell.review) || 0) + n;
  await kvSet(COUNTERS_KEY, all);
}

export function getDailyCounters() {
  return readAll();
}
