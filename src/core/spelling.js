import { calcNextReviewRolling } from './scheduler.js';

/** 大小写、前后空格、词组中间多余空格都不算错 */
export function normalizeSpelling(value) {
  return String(value == null ? '' : value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function isSpellingCorrect(word, input) {
  return normalizeSpelling(word) === normalizeSpelling(input);
}

/**
 * 拼对：每个 stage 只贡献 1 次 spellOk；每 2 次有效拼对换 1 个跳遍额度（最多 2），
 * 用掉 1 个额度 = 一次前进 2 遍，并把被跳过的遍号记进 spellSkipped。
 */
export function applySpellingSuccess(progress, now) {
  const p = { ...(progress || {}) };
  const stage = Number(p.stage) || 0;
  const spellOk = Number(p.spellOk) || 0;
  const spellOkStage = Number(p.spellOkStage) || 0;

  let nextSpellOk = spellOk;
  let nextOkStage = spellOkStage;
  if (spellOkStage !== stage) {
    nextSpellOk = spellOk + 1;
    nextOkStage = stage;
  }

  const voidAt = Number(p.spellVoidAt) || 0;
  const used = Number(p.spellSkipUsed) || 0;
  const quota = Math.min(2, Math.floor((nextSpellOk - voidAt) / 2));
  const nxt = Math.min(stage + 1, 7);
  let newStage = nxt;
  let skipUsed = used;
  const skipped = Array.isArray(p.spellSkipped) ? p.spellSkipped.slice() : [];

  if (quota - used > 0 && nxt < 7) {
    newStage = Math.min(7, nxt + 1);
    skipUsed = used + 1;
    skipped.push(nxt);
  }

  p.spellOk = nextSpellOk;
  p.spellOkStage = nextOkStage;
  p.spellSkipUsed = skipUsed;
  p.spellSkipped = skipped;
  p.stage = newStage;
  p.nextReviewAt = newStage >= 7
    ? 0
    : calcNextReviewRolling(newStage - 1, Number(p.firstStudyAt) || now, now, 1);
  p.consecutivePass = (Number(p.consecutivePass) || 0) + 1;

  if (p.marked && (Number(p.failCount) || 0) >= 2 && p.consecutivePass >= 2) {
    p.marked = false;
    p.markedAt = 0;
    p.failCount = 0;
  }

  p.lastReviewedAt = now;
  p.modifiedAt = now;
  return p;
}

/** 拼错：只把此前的有效拼对计数作废，不扣 stage/failCount */
export function applySpellingMiss(progress, now) {
  const p = { ...(progress || {}) };
  const spellOk = Number(p.spellOk) || 0;
  if (spellOk > 0) p.spellVoidAt = spellOk;
  p.modifiedAt = now;
  return p;
}
