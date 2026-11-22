import { calcNextReviewRolling } from './scheduler.js';
import { STUDY } from './constants.js';

/**
 * 复习页三键的纯数据规则（核心规格 §2.5）。
 * - unfamiliar：stage 不动，failCount+1，consecutivePass=0
 * - fuzzy：stage+1，nextReviewAt 用 factor 0.6，fuzzyCount+1（不加 consecutivePass）
 * - remember：stage+1，nextReviewAt 用 factor 1，consecutivePass+1
 * - known：known=true，consecutivePass 只 +1（不额外加），stage 照常 +1
 * 返回新对象，不修改入参。
 */
export function applyReviewRating(progress, rating, now, { known = false } = {}) {
  const p = { ...(progress || {}) };
  const before = Number(p.stage) || 0;

  if (rating === 'unfamiliar') {
    p.failCount = (Number(p.failCount) || 0) + 1;
    p.consecutivePass = 0;
    p.lastFailAt = now;
    p.lastReviewedAt = now;
    p.modifiedAt = now;
    return p;
  }

  const factor = rating === 'fuzzy' ? STUDY.FUZZY_FACTOR : 1;
  p.nextReviewAt = calcNextReviewRolling(before, Number(p.firstStudyAt) || now, now, factor);
  p.stage = Math.min(before + 1, 7);

  if (known) {
    p.known = true;
    p.knownAt = now;
    p.consecutivePass = (Number(p.consecutivePass) || 0) + 1;
  } else if (rating === 'fuzzy') {
    p.fuzzyCount = (Number(p.fuzzyCount) || 0) + 1;
  } else {
    p.consecutivePass = (Number(p.consecutivePass) || 0) + 1;
  }

  // 连续通过 2 次且累计不熟 >=2 → 自动移出难词本，并清零 failCount
  if (p.marked && (Number(p.failCount) || 0) >= 2 && (Number(p.consecutivePass) || 0) >= 2) {
    p.marked = false;
    p.markedAt = 0;
    p.failCount = 0;
  }

  p.lastReviewedAt = now;
  p.modifiedAt = now;
  return p;
}

/**
 * 自主复习（freeReviewMode）：
 * - 不熟：stage 不动，failCount+1，consecutivePass=0
 * - 模糊 / 记住了：stage = min(stage+1, 7)，nextReviewAt = now + 12 小时，
 *   freeReviewCount+1；模糊记 fuzzyCount，记住了记 consecutivePass。
 */
export function applyFreeReviewRating(progress, rating, now) {
  const p = { ...(progress || {}) };
  if (rating === 'unfamiliar') {
    p.failCount = (Number(p.failCount) || 0) + 1;
    p.consecutivePass = 0;
    p.lastFailAt = now;
    p.lastReviewedAt = now;
    p.modifiedAt = now;
    return p;
  }

  p.stage = Math.min((Number(p.stage) || 0) + 1, 7);
  p.nextReviewAt = now + 12 * 3_600_000;
  p.freeReviewCount = (Number(p.freeReviewCount) || 0) + 1;
  if (rating === 'fuzzy') {
    p.fuzzyCount = (Number(p.fuzzyCount) || 0) + 1;
  } else {
    p.consecutivePass = (Number(p.consecutivePass) || 0) + 1;
  }

  if (p.marked && (Number(p.failCount) || 0) >= 2 && (Number(p.consecutivePass) || 0) >= 2) {
    p.marked = false;
    p.markedAt = 0;
    p.failCount = 0;
  }

  p.lastReviewedAt = now;
  p.modifiedAt = now;
  return p;
}

