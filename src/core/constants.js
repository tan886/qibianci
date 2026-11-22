import { now as clockNow } from './clock.js';

export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

/**
 * 间隔表（毫秒）。
 * 语义：offset(r) = 做完第 r 遍之后，要等多久才做第 r+1 遍。
 * stage 0、1 不在表里 → 偏移 0，即「立刻」。
 */
export const PASS_INTERVALS = {
  2: 1_800_000, // 30 分钟
  3: 43_200_000, // 12 小时
  4: 129_600_000, // 36 小时
  5: 302_400_000, // 84 小时
  6: 604_800_000, // 168 小时
};

/** 遍数标签表：下标即 stage（已完成遍数）。stage 1 只在 UI 出现，不落盘。 */
export const ROUND_LABELS = [
  '待学习',
  '第1遍·初次背诵',
  '第2遍·立刻复习',
  '第3遍·30分钟复习',
  '第4遍·12小时复习',
  '第5遍·36小时复习',
  '第6遍·84小时复习',
  '第7遍·168小时复习 ✓',
];

/** 词性缩写白名单（15 个） */
export const POS_ABBRS = new Set([
  'n', 'v', 'vt', 'vi', 'adj', 'adv', 'prep',
  'conj', 'pron', 'art', 'num', 'int', 'interj', 'aux', 'abbr',
]);

export const TRACK_SEP = '@r';

export const STUDY = {
  GROUP_MS: 5 * MINUTE, // 每组第 1 遍最多 5 分钟
  TOTAL_MS: 30 * MINUTE, // 第 1+2 遍总时长 30 分钟
  REVIEW_DELAY_MS: 30 * MINUTE, // 提交后 nextReviewAt = now + 30 分钟
  FIRST_STUDY_RESET_MS: 12 * HOUR, // 距首次学习超过 12 小时则重设 firstStudyAt
  REVIEW_MIN_MS: MINUTE, // 模糊作答最短间隔 1 分钟
  FUZZY_FACTOR: 0.6,
};

export const DEFAULT_DAILY_GOAL = 20;

/** 进度落盘：内存为准，300ms 防抖；页面隐藏/退出/切轨时强制落盘 */
export const PROGRESS_FLUSH_DELAY_MS = 300;

/** 新建进度条目的统一形状 */
export function blankProgress(part = 0, now = clockNow()) {
  return {
    part,
    stage: 0,
    firstStudyAt: 0,
    nextReviewAt: 0,
    lastReviewedAt: 0,
    modifiedAt: now,
    failCount: 0,
    consecutivePass: 0,
    lastFailAt: 0,
    hesitateCount: 0,
    fuzzyCount: 0,
    marked: false,
    markedAt: 0,
    known: false,
    knownAt: 0,
    freeReviewCount: 0,
    spellOk: 0,
    spellOkStage: 0,
    spellVoidAt: 0,
    spellSkipUsed: 0,
    spellSkipped: [],
  };
}
