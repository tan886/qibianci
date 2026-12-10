/**
 * 掌握度统计（补充规格 G.5）。stage 按 0..7 钳位分 8 个桶。
 */
export function getStats(words = [], progress = {}, plan = null) {
  const stages = Array.from({ length: 8 }, (_, i) => ({
    stage: i,
    name: i === 0 ? '待学习' : i === 7 ? '已掌握' : `第${i}遍`,
    count: 0,
    percent: 0,
  }));

  let masteredWords = 0;
  let learningWords = 0;

  for (const w of words) {
    const p = progress[w.id];
    const raw = p ? Number(p.stage) || 0 : 0;
    const stage = Math.max(0, Math.min(7, raw));
    stages[stage].count += 1;
    if (stage >= 7) masteredWords += 1;
    if (stage > 0) learningWords += 1;
  }

  const totalWords = words.length;
  for (const s of stages) {
    s.percent = totalWords ? Math.round((s.count / totalWords) * 100) : 0;
  }

  return {
    totalWords,
    masteredWords,
    learningWords,
    pendingWords: stages[0].count,
    totalPercent: totalWords ? Math.round((masteredWords / totalWords) * 100) : 0,
    stages,
    currentPart: plan?.currentPart || 1,
    partCount: plan?.partCount || 0,
  };
}

/** 词库是否学完：游标越过总份数。 */
export function isBankCompleted(plan) {
  return !!plan && plan.partCount > 0 && plan.currentPart > plan.partCount;
}

/** 学完后的副标（补充规格 N.3）。 */
export function bankCompleteHint(stats) {
  if (!stats) return '';
  if (stats.masteredWords >= stats.totalWords) return '七遍已学完 · 可随时自主复习';
  return `继续复习，还有 ${stats.totalWords - stats.masteredWords} 词未满七遍`;
}

/** 按份统计词数。 */
export function countByPart(words = []) {
  const map = new Map();
  for (const w of words) {
    const part = Number(w.part) || 0;
    map.set(part, (map.get(part) || 0) + 1);
  }
  return map;
}
