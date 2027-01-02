import { kvGet, kvSet } from './db.js';
import { now } from '../core/clock.js';

export const HARD_META_KEY = 'hardWordMeta';
export const HARD_CHECK_DEFAULT_SEC = 5;
export const HESITATE_TIME_RATIO = 0.7;

const HOUR_MS = 3_600_000;

/**
 * 观察区 3 关间隔复测：
 * - 第 1 关（隔天）：进观察区后 12h 到期
 * - 第 2 关（第 3 天）：max(enteredWatchAt + 72h, now + 48h) 到期
 * - 第 3 关（第 7 天）：max(enteredWatchAt + 168h, now + 96h) 到期
 */
export const WATCH_STAGE_OFFSETS_MS = [12 * HOUR_MS, 72 * HOUR_MS, 168 * HOUR_MS];
export const WATCH_STAGE_DELTAS_MS = [12 * HOUR_MS, 48 * HOUR_MS, 96 * HOUR_MS];
export const WATCH_STAGE_LABELS = [
  '第1关·隔天复测',
  '第2关·第3天复测',
  '第3关·第7天复测',
];
export const WATCH_TOTAL_STAGES = 3;

/** 四档独立进度池：未过难词与观察 3 关彻底分开，互不混测 */
export const HARD_PROGRESS_BUCKETS = [
  { id: 'hard', icon: '📕', shortLabel: '未过难词', title: '未过难词', sub: '待过第1遍 · 补进度' },
  { id: 'watch-0', watchStage: 0, icon: '⏳', shortLabel: '第1关·隔天', title: '第1关 · 隔天复测', sub: '已过1遍 · 今日第2遍' },
  { id: 'watch-1', watchStage: 1, icon: '⏳', shortLabel: '第2关·第3天', title: '第2关 · 第3天复测', sub: '已过2遍 · 第3天巩固' },
  { id: 'watch-2', watchStage: 2, icon: '🎓', shortLabel: '第3关·毕业关', title: '第3关 · 第7天毕业', sub: '已过3遍 · 过关即毕业' },
];

const VALID_HARD_BUCKET_IDS = new Set(HARD_PROGRESS_BUCKETS.map((b) => b.id));

export function normalizeHardBucketId(id) {
  const s = String(id || '').trim();
  return VALID_HARD_BUCKET_IDS.has(s) ? s : '';
}

export function getHardBucketMeta(id) {
  const norm = normalizeHardBucketId(id) || 'hard';
  return HARD_PROGRESS_BUCKETS.find((b) => b.id === norm) || HARD_PROGRESS_BUCKETS[0];
}

export function normalizeWordKey(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function blankHardMeta(word = '', sourceBankName = '', meaning = '') {
  return {
    word: String(word || '').trim(),
    meaning: String(meaning || '').trim(),
    sourceBankName: String(sourceBankName || '').trim(),
    tier: 'hard',
    watchStage: 0,
    enteredWatchAt: 0,
    nextCheckAt: 0,
    failCount: 0,
    hesitateCount: 0,
    lastCheckedAt: 0,
    graduatedAt: 0,
    updatedAt: 0,
  };
}

/** 判定本次作答速度：耗时 > 限时 70% 或手动点「有点犹豫」视为勉强 */
export function classifyMemorySpeed({ elapsedMs = 0, timeoutMs = 5000, manualHesitate = false } = {}) {
  if (manualHesitate) return 'hesitate';
  const limit = Math.max(100, Number(timeoutMs) || 5000);
  const used = Math.max(0, Number(elapsedMs) || 0);
  return used > limit * HESITATE_TIME_RATIO ? 'hesitate' : 'crisp';
}

export function isWatchDue(meta, nowTs = now()) {
  if (!meta || meta.tier !== 'watching') return false;
  return (Number(meta.nextCheckAt) || 0) <= nowTs;
}

export function getWatchStageLabel(meta) {
  const idx = Math.max(0, Math.min(WATCH_TOTAL_STAGES - 1, Number(meta?.watchStage) || 0));
  return WATCH_STAGE_LABELS[idx];
}

export function formatDueRemaining(meta, nowTs = now()) {
  if (!meta || meta.tier !== 'watching') return '';
  const diff = (Number(meta.nextCheckAt) || 0) - nowTs;
  if (diff <= 0) return '今日到期';
  const hours = Math.ceil(diff / HOUR_MS);
  if (hours < 24) return `${hours}小时后`;
  return `${Math.ceil(hours / 24)}天后`;
}

/**
 * 纯函数：三层难词状态机转移。
 * - hard → watching（同场利落连对 2 次，enteredWatchAt=nowTs，nextCheckAt=+12h）
 * - watching 3 关：利落答对逐关推进（12h → 72h → 168h → graduated）
 * - watching 中勉强答对：不晋升也不退回，顺延 12h 复核
 * - watching 中超时/不熟：立即退回 hard，关卡归零
 */
export function advanceHardMeta(
  prevEntry,
  {
    outcome = 'familiar',
    speed = 'crisp',
    nowTs = now(),
    promotedFromStreak = false,
    word = '',
    meaning = '',
    sourceBankName = '',
  } = {},
) {
  const base = {
    ...blankHardMeta(word || prevEntry?.word, sourceBankName || prevEntry?.sourceBankName, meaning || prevEntry?.meaning),
    ...(prevEntry || {}),
  };
  if (word) base.word = String(word).trim();
  if (meaning && !base.meaning) base.meaning = String(meaning).trim();
  if (sourceBankName && !base.sourceBankName) base.sourceBankName = String(sourceBankName).trim();
  base.updatedAt = nowTs;
  base.lastCheckedAt = nowTs;

  const tier = base.tier === 'watching' || base.tier === 'graduated' ? base.tier : 'hard';

  if (tier === 'watching') {
    if (outcome === 'familiar' && speed === 'crisp') {
      const nextStage = (Number(base.watchStage) || 0) + 1;
      if (nextStage >= WATCH_TOTAL_STAGES) {
        return {
          transition: 'graduated',
          entry: {
            ...base,
            tier: 'graduated',
            watchStage: WATCH_TOTAL_STAGES,
            nextCheckAt: 0,
            graduatedAt: nowTs,
          },
        };
      }
      const entered = Number(base.enteredWatchAt) || nowTs;
      const targetAt = Math.max(
        entered + WATCH_STAGE_OFFSETS_MS[nextStage],
        nowTs + WATCH_STAGE_DELTAS_MS[nextStage],
      );
      return {
        transition: 'watch-advance',
        entry: {
          ...base,
          tier: 'watching',
          watchStage: nextStage,
          enteredWatchAt: entered,
          nextCheckAt: targetAt,
        },
      };
    }

    if (outcome === 'familiar' && speed === 'hesitate') {
      return {
        transition: 'watch-hesitate',
        entry: {
          ...base,
          tier: 'watching',
          hesitateCount: (Number(base.hesitateCount) || 0) + 1,
          nextCheckAt: nowTs + WATCH_STAGE_OFFSETS_MS[0],
        },
      };
    }

    return {
      transition: 'demoted-to-hard',
      entry: {
        ...base,
        tier: 'hard',
        watchStage: 0,
        enteredWatchAt: 0,
        nextCheckAt: 0,
        failCount: (Number(base.failCount) || 0) + 1,
      },
    };
  }

  // hard 或 graduated 重新进入
  if (outcome === 'familiar' && speed === 'crisp' && promotedFromStreak) {
    return {
      transition: 'to-watching',
      entry: {
        ...base,
        tier: 'watching',
        watchStage: 0,
        enteredWatchAt: nowTs,
        nextCheckAt: nowTs + WATCH_STAGE_OFFSETS_MS[0],
        graduatedAt: 0,
      },
    };
  }

  if (outcome === 'familiar' && speed === 'hesitate') {
    return {
      transition: 'hesitate-requeue',
      entry: {
        ...base,
        tier: 'hard',
        hesitateCount: (Number(base.hesitateCount) || 0) + 1,
      },
    };
  }

  if (outcome === 'timeout' || outcome === 'unfamiliar') {
    return {
      transition: 'stay-hard',
      entry: {
        ...base,
        tier: 'hard',
        watchStage: 0,
        enteredWatchAt: 0,
        nextCheckAt: 0,
        failCount: (Number(base.failCount) || 0) + 1,
      },
    };
  }

  return {
    transition: 'stay-hard',
    entry: { ...base, tier },
  };
}

/** 汇总统一难词本当前三层及四档进度池分布 */
export function summarizeHardTiers(hardWords = [], metaMap = {}, nowTs = now()) {
  const hardList = [];
  const watchingList = [];
  const dueWatchList = [];
  const waitingWatchList = [];
  const watchStages = [0, 1, 2].map((stage) => ({
    stage,
    id: `watch-${stage}`,
    label: WATCH_STAGE_LABELS[stage],
    allList: [],
    dueList: [],
    waitingList: [],
  }));

  for (let i = 0; i < (hardWords || []).length; i += 1) {
    const w = hardWords[i];
    const key = normalizeWordKey(w?.word);
    if (!key) continue;
    const meta = metaMap?.[key] || null;
    if (meta?.tier === 'watching') {
      const wrapped = { word: w, meta };
      const stageIdx = Math.max(0, Math.min(WATCH_TOTAL_STAGES - 1, Number(meta.watchStage) || 0));
      const ws = watchStages[stageIdx];
      watchingList.push(wrapped);
      ws.allList.push(wrapped);
      if (isWatchDue(meta, nowTs)) {
        dueWatchList.push(wrapped);
        ws.dueList.push(wrapped);
      } else {
        waitingWatchList.push(wrapped);
        ws.waitingList.push(wrapped);
      }
    } else {
      hardList.push({ word: w, meta, _idx: i });
    }
  }

  hardList.sort((a, b) => (
    (Number(a.meta?.lastCheckedAt) || 0) - (Number(b.meta?.lastCheckedAt) || 0)
    || (a._idx - b._idx)
  ));
  for (const item of hardList) delete item._idx;

  dueWatchList.sort((a, b) => (Number(a.meta?.nextCheckAt) || 0) - (Number(b.meta?.nextCheckAt) || 0));
  waitingWatchList.sort((a, b) => (Number(a.meta?.nextCheckAt) || 0) - (Number(b.meta?.nextCheckAt) || 0));
  for (const ws of watchStages) {
    ws.dueList.sort((a, b) => (Number(a.meta?.nextCheckAt) || 0) - (Number(b.meta?.nextCheckAt) || 0));
    ws.waitingList.sort((a, b) => (Number(a.meta?.nextCheckAt) || 0) - (Number(b.meta?.nextCheckAt) || 0));
  }

  const graduatedList = Object.values(metaMap || {})
    .filter((m) => m && m.tier === 'graduated')
    .sort((a, b) => (Number(b.graduatedAt) || 0) - (Number(a.graduatedAt) || 0));

  return {
    hardList,
    watchingList,
    dueWatchList,
    waitingWatchList,
    watchStages,
    graduatedList,
  };
}

/**
 * 选择默认进度池：
 * - 若用户偏好档当前有待测词（hard 或 dueList > 0）则保留；
 * - 否则只要「未过难词」还有词，优先默认选中它（方便先补齐昨日剩余）；
 * - 否则依次选第一个有到期词的观察关；
 * - 若全部无到期词，则选第一个有未到期词的观察关；兜底 'hard'。
 */
export function pickDefaultHardBucket(tiers, preferredBucket = '') {
  const pref = normalizeHardBucketId(preferredBucket);
  const stages = Array.isArray(tiers?.watchStages) ? tiers.watchStages : [];
  if (pref === 'hard' && (tiers?.hardList?.length || 0) > 0) return 'hard';
  if (pref.startsWith('watch-')) {
    const idx = Number(pref.slice(6));
    if ((stages[idx]?.dueList?.length || 0) > 0) return pref;
  }
  if ((tiers?.hardList?.length || 0) > 0) return 'hard';
  for (const s of stages) {
    if ((s?.dueList?.length || 0) > 0) return s.id;
  }
  if (pref.startsWith('watch-')) {
    const idx = Number(pref.slice(6));
    if ((stages[idx]?.waitingList?.length || 0) > 0) return pref;
  }
  for (const s of stages) {
    if ((s?.waitingList?.length || 0) > 0) return s.id;
  }
  return 'hard';
}

/** 严格按单一进度池提取待测词（绝不跨池混测）。 */
export function resolveHardBucketWords(tiers, bucketId, { includeWaiting = false } = {}) {
  const norm = normalizeHardBucketId(bucketId) || 'hard';
  const meta = getHardBucketMeta(norm);
  if (norm === 'hard') {
    const list = Array.isArray(tiers?.hardList) ? tiers.hardList : [];
    return {
      bucketId: 'hard',
      meta,
      words: list.map((x) => x.word),
      dueCount: list.length,
      waitingCount: 0,
      totalCount: list.length,
    };
  }
  const stageIdx = Number(norm.slice(6)) || 0;
  const ws = tiers?.watchStages?.[stageIdx] || { allList: [], dueList: [], waitingList: [] };
  const picked = includeWaiting ? [...ws.dueList, ...ws.waitingList] : ws.dueList;
  return {
    bucketId: norm,
    meta,
    words: picked.map((x) => x.word),
    dueCount: ws.dueList.length,
    waitingCount: ws.waitingList.length,
    totalCount: ws.allList.length,
  };
}

/* ---------------- kv 持久化读写（不升 DB 版本） ---------------- */

export async function getHardMetaMap() {
  const raw = await kvGet(HARD_META_KEY, {});
  return raw && typeof raw === 'object' ? { ...raw } : {};
}

export async function saveHardMetaEntry(wordKeyOrText, entry) {
  const key = normalizeWordKey(wordKeyOrText);
  if (!key) return null;
  const map = await getHardMetaMap();
  if (entry) map[key] = entry;
  else delete map[key];
  await kvSet(HARD_META_KEY, map);
  return entry || null;
}

export async function restoreHardMetaEntry(wordKeyOrText, prevEntry) {
  return saveHardMetaEntry(wordKeyOrText, prevEntry || null);
}

/** 将已毕业或观察中的单词退回「难词本」（重练用） */
export async function markHardMetaFailed({ word, meaning = '', sourceBankName = '' } = {}, nowTs = now()) {
  const key = normalizeWordKey(word);
  if (!key) return null;
  const map = await getHardMetaMap();
  const prev = map[key] || blankHardMeta(word, sourceBankName, meaning);
  const { entry } = advanceHardMeta(prev, {
    outcome: 'unfamiliar',
    speed: 'crisp',
    nowTs,
    word,
    meaning,
    sourceBankName,
  });
  map[key] = entry;
  await kvSet(HARD_META_KEY, map);
  return entry;
}

export async function reopenGraduatedWord(wordKeyOrText, nowTs = now()) {
  const key = normalizeWordKey(wordKeyOrText);
  if (!key) return null;
  const map = await getHardMetaMap();
  const prev = map[key];
  if (!prev) return null;
  const next = {
    ...prev,
    tier: 'hard',
    watchStage: 0,
    enteredWatchAt: 0,
    nextCheckAt: 0,
    graduatedAt: 0,
    updatedAt: nowTs,
  };
  map[key] = next;
  await kvSet(HARD_META_KEY, map);
  return next;
}
