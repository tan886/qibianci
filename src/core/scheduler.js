import { PASS_INTERVALS, ROUND_LABELS, STUDY } from './constants.js';
import { now as clockNow } from './clock.js';

/** 做完第 stage 遍后，距离下一遍的间隔；stage 0/1 及 >=7 都是 0。 */
export function offset(stage) {
  const s = Number(stage) || 0;
  if (s <= 6) return PASS_INTERVALS[s] || 0;
  return 0;
}

/**
 * 有效到期时间。
 * stage 2~6 且 nextReviewAt === 0 属于异常数据：按补充规格 N.4 现场重算，
 * 使统计/到期判断不会把它当成「不排期」。真正的回写在数据层做。
 */
export function effectiveNextReviewAt(p, now = clockNow()) {
  if (!p) return 0;
  const stage = Number(p.stage) || 0;
  if (stage >= 2 && stage < 7 && p.nextReviewAt === 0) {
    return calcNextReview(stage, p.firstStudyAt || now) || now;
  }
  return p.nextReviewAt;
}

/**
 * 数据修复（补充规格 N.4）：只处理 stage 2~6 且 nextReviewAt === 0 的词。
 * stage 0/1 与 >=7 不受影响。返回修复条数；调用方负责落盘。
 */
export function repairZeroNextReviews(progress, now = clockNow()) {
  let repaired = 0;
  for (const p of Object.values(progress || {})) {
    if (!p) continue;
    const stage = Number(p.stage) || 0;
    if (stage < 2 || stage >= 7) continue;
    if (p.nextReviewAt !== 0) continue;
    p.nextReviewAt = calcNextReview(stage, p.firstStudyAt || now) || now;
    p.modifiedAt = now;
    repaired += 1;
  }
  return repaired;
}

/**
 * 到期判定（核心规格 §2.3）。
 * stage 0/1 不参与；stage >= 7 已掌握不再排期。
 */
export function isDue(p, now = clockNow()) {
  const next = effectiveNextReviewAt(p, now);
  return !!p
    && p.firstStudyAt > 0
    && p.stage >= 2
    && p.stage < 7
    && next != null
    && next > 0
    && next <= now;
}


/**
 * 固定式排期，用于展示 / 预估。
 * stage >= 7 或没有下一遍间隔 → 0（不排期）。
 */
export function calcNextReview(stage, base) {
  const s = Number(stage) || 0;
  if (s >= 7) return 0;
  const off = offset(s);
  return off ? Number(base) + off : 0;
}

/**
 * 滚动式排期，复习时真正写入的 nextReviewAt（核心规格 §2.4 B）。
 * - 正常（factor=1）：max(firstStudyAt + 累计间隔, now + 增量)
 * - 模糊（0<factor<1）：now + max(round(delta*factor), 1 分钟)
 */
export function calcNextReviewRolling(stage, firstStudyAt, now, factor = 1) {
  const s = Number(stage) || 0;
  const nStr = offset(s + 1);
  if (!nStr) return 0;

  const prev = offset(s);
  const delta = nStr - prev;
  const f = factor > 0 && factor < 1 ? factor : 1;

  if (f < 1) {
    return now + Math.max(Math.round(delta * f), STUDY.REVIEW_MIN_MS);
  }
  return Math.max(Number(firstStudyAt) + nStr, now + delta);
}

/**
 * 列表标题用的遍数标签。参数 r 是「即将要做的那一遍」。
 * r > 7 → 第 r 遍·168小时复习；0/非法 → 待学习。
 */
export function getRoundLabel(r) {
  const n = Number(r);
  if (!Number.isFinite(n) || n <= 0) return ROUND_LABELS[0];
  if (n > 7) return `第${Math.floor(n)}遍·168小时复习`;
  return ROUND_LABELS[n] || ROUND_LABELS[0];
}

/**
 * 待复习分组（补充规格 N.4）：按「份 + stage」分组，跳过 stage<2 与 stage>=7。
 * 标题描述「即将进行的那一遍」= getRoundLabel(stage + 1)。
 * 返回按 part、stage 升序排列。
 */
export function calcUpcomingReviews(progress, now = clockNow()) {
  const groups = new Map();
  for (const p of Object.values(progress || {})) {
    if (!p) continue;
    if (!(p.stage >= 2) || p.stage >= 7) continue;
    if (!p.firstStudyAt) continue;
    const nextAt = effectiveNextReviewAt(p, now);
    if (nextAt == null) continue;

    const part = Number(p.part) || 0;
    const key = `${part}_${p.stage}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        part,
        stage: p.stage,
        label: getRoundLabel(p.stage + 1),
        count: 0,
        nextReviewAt: Infinity,
      };
      groups.set(key, g);
    }
    g.count += 1;
    if (nextAt > 0 && nextAt < g.nextReviewAt) g.nextReviewAt = nextAt;
  }

  return Array.from(groups.values())
    .map((g) => ({
      ...g,
      nextReviewAt: Number.isFinite(g.nextReviewAt) ? g.nextReviewAt : 0,
      due: Number.isFinite(g.nextReviewAt) && g.nextReviewAt <= now,
    }))
    .sort((a, b) => (a.part - b.part) || (a.stage - b.stage));
}

/** 当前轨所有份的到期词总数（首页红角标）。 */
export function totalDueCount(progress, now = clockNow()) {
  let n = 0;
  for (const p of Object.values(progress || {})) {
    if (isDue(p, now)) n += 1;
  }
  return n;
}

/**
 * 「提前复习」：本份里进行中的词（stage 2..6，有 nextReviewAt）取最小 stage。
 * 没有任何进行中的词 → 0。
 */
export function findEarlyStage(progress, part, now = clockNow()) {
  let min = 0;
  for (const p of Object.values(progress || {})) {
    if (!p) continue;
    if (Number(p.part) !== Number(part)) continue;
    if (p.stage < 2 || p.stage >= 7) continue;
    if (!p.firstStudyAt) continue;
    if (!effectiveNextReviewAt(p, now)) continue;
    if (!min || p.stage < min) min = p.stage;
  }
  return min;
}
