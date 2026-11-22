import { describe, it, expect } from 'vitest';
import {
  offset,
  isDue,
  calcNextReview,
  calcNextReviewRolling,
  getRoundLabel,
  calcUpcomingReviews,
  totalDueCount,
  findEarlyStage,
  effectiveNextReviewAt,
  repairZeroNextReviews,
} from '../src/core/scheduler.js';
import { HOUR, MINUTE } from '../src/core/constants.js';

const NOW = 1_760_000_000_000;

describe('间隔表 offset', () => {
  it('stage 0/1 偏移为 0（立刻）', () => {
    expect(offset(0)).toBe(0);
    expect(offset(1)).toBe(0);
  });

  it('stage 2..6 是固定硬数字', () => {
    expect(offset(2)).toBe(1_800_000);
    expect(offset(3)).toBe(43_200_000);
    expect(offset(4)).toBe(129_600_000);
    expect(offset(5)).toBe(302_400_000);
    expect(offset(6)).toBe(604_800_000);
  });

  it('stage >= 7 没有下一遍间隔', () => {
    expect(offset(7)).toBe(0);
    expect(offset(8)).toBe(0);
  });
});

describe('calcNextReview（固定式）', () => {
  it('stage >= 7 不排期', () => {
    expect(calcNextReview(7, NOW)).toBe(0);
    expect(calcNextReview(8, NOW)).toBe(0);
  });

  it('按 firstStudyAt 加累计间隔', () => {
    expect(calcNextReview(2, NOW)).toBe(NOW + 30 * MINUTE);
    expect(calcNextReview(6, NOW)).toBe(NOW + 168 * HOUR);
  });

  it('stage 0/1 立刻，返回 0', () => {
    expect(calcNextReview(0, NOW)).toBe(0);
    expect(calcNextReview(1, NOW)).toBe(0);
  });
});

describe('calcNextReviewRolling（滚动式，核心规格 §2.4）', () => {
  it('规格例子：stage 2→3、首次学习在 1 小时前 → 11.5 小时后', () => {
    const firstStudyAt = NOW - HOUR;
    expect(calcNextReviewRolling(2, firstStudyAt, NOW, 1)).toBe(NOW + 11.5 * HOUR);
  });

  it('规格例子：模糊作答（factor=0.6）→ 6.9 小时后', () => {
    const firstStudyAt = NOW - HOUR;
    expect(calcNextReviewRolling(2, firstStudyAt, NOW, 0.6)).toBe(NOW + 6.9 * HOUR);
  });

  it('正常作答取「绝对排期」与「相对延迟」的较大者', () => {
    // 首次学习在 10 小时前：绝对排期 = now + 2h，相对延迟 = now + 11.5h
    const firstStudyAt = NOW - 10 * HOUR;
    expect(calcNextReviewRolling(2, firstStudyAt, NOW, 1)).toBe(NOW + 11.5 * HOUR);
  });

  it('stage 1→2 的模糊作答 = 30 分钟 * 0.6 = 18 分钟', () => {
    expect(calcNextReviewRolling(1, NOW - 1000, NOW, 0.6)).toBe(NOW + 18 * MINUTE);
  });

  it('stage >= 6 没有下一遍，返回 0', () => {
    expect(calcNextReviewRolling(6, NOW, NOW, 1)).toBe(0);
    expect(calcNextReviewRolling(7, NOW, NOW, 1)).toBe(0);
  });

  it('非法 factor 按 1 处理', () => {
    expect(calcNextReviewRolling(2, NOW - HOUR, NOW, 0)).toBe(NOW + 11.5 * HOUR);
    expect(calcNextReviewRolling(2, NOW - HOUR, NOW, 2)).toBe(NOW + 11.5 * HOUR);
  });
});

describe('isDue 到期判定', () => {
  const base = {
    firstStudyAt: NOW - HOUR,
    stage: 2,
    nextReviewAt: NOW - 1,
  };

  it('stage 2~6 且 nextReviewAt 到点 → 到期', () => {
    expect(isDue(base, NOW)).toBe(true);
  });

  it('stage 0/1 不参与到期', () => {
    expect(isDue({ ...base, stage: 0 }, NOW)).toBe(false);
    expect(isDue({ ...base, stage: 1 }, NOW)).toBe(false);
  });

  it('stage >= 7 不再排期', () => {
    expect(isDue({ ...base, stage: 7 }, NOW)).toBe(false);
  });

  it('没有 firstStudyAt / nextReviewAt 不到点 → 不到期', () => {
    expect(isDue({ ...base, firstStudyAt: 0 }, NOW)).toBe(false);
    expect(isDue({ ...base, nextReviewAt: NOW + 1000 }, NOW)).toBe(false);
    expect(isDue({ ...base, nextReviewAt: null }, NOW)).toBe(false);
  });

  it('stage 2~6 且 nextReviewAt===0：按 N.4 重算，不当成不排期', () => {
    // firstStudyAt 1 小时前 → 修复值 = firstStudyAt + 30 分钟 = 30 分钟前 → 已到期
    expect(effectiveNextReviewAt({ ...base, nextReviewAt: 0 }, NOW)).toBe(NOW - 30 * MINUTE);
    expect(isDue({ ...base, nextReviewAt: 0 }, NOW)).toBe(true);
  });

  it('stage 0/1 与 >=7 的 nextReviewAt===0 保持 0', () => {
    expect(effectiveNextReviewAt({ stage: 1, firstStudyAt: NOW - HOUR, nextReviewAt: 0 }, NOW)).toBe(0);
    expect(effectiveNextReviewAt({ stage: 7, firstStudyAt: NOW - HOUR, nextReviewAt: 0 }, NOW)).toBe(0);
  });
});

describe('repairZeroNextReviews（补充规格 N.4）', () => {
  it('只修 stage 2~6 的 0 值，并返回修复条数', () => {
    const progress = {
      a: { stage: 2, firstStudyAt: NOW - HOUR, nextReviewAt: 0 },
      b: { stage: 6, firstStudyAt: NOW - HOUR, nextReviewAt: 0 },
      c: { stage: 1, firstStudyAt: NOW - HOUR, nextReviewAt: 0 },
      d: { stage: 7, firstStudyAt: NOW - HOUR, nextReviewAt: 0 },
      e: { stage: 3, firstStudyAt: NOW - HOUR, nextReviewAt: NOW },
    };
    expect(repairZeroNextReviews(progress, NOW)).toBe(2);
    expect(progress.a.nextReviewAt).toBe(NOW - 30 * MINUTE);
    expect(progress.b.nextReviewAt).toBe(NOW - HOUR + 168 * HOUR);
    expect(progress.c.nextReviewAt).toBe(0);
    expect(progress.d.nextReviewAt).toBe(0);
    expect(progress.e.nextReviewAt).toBe(NOW);
  });

  it('缺 firstStudyAt 时用 now 作基准', () => {
    const progress = { a: { stage: 2, firstStudyAt: 0, nextReviewAt: 0 } };
    expect(repairZeroNextReviews(progress, NOW)).toBe(1);
    expect(progress.a.nextReviewAt).toBe(NOW + 30 * MINUTE);
  });

  it('修复后待复习分组能看见这个词', () => {
    const progress = { a: { part: 1, stage: 2, firstStudyAt: NOW - HOUR, nextReviewAt: 0 } };
    repairZeroNextReviews(progress, NOW);
    const groups = calcUpcomingReviews(progress, NOW);
    expect(groups).toHaveLength(1);
    expect(groups[0].count).toBe(1);
    expect(groups[0].due).toBe(true);
  });
});

describe('getRoundLabel 遍数标签', () => {
  it('1~7 用标签表', () => {
    expect(getRoundLabel(1)).toBe('第1遍·初次背诵');
    expect(getRoundLabel(2)).toBe('第2遍·立刻复习');
    expect(getRoundLabel(3)).toBe('第3遍·30分钟复习');
    expect(getRoundLabel(4)).toBe('第4遍·12小时复习');
    expect(getRoundLabel(5)).toBe('第5遍·36小时复习');
    expect(getRoundLabel(6)).toBe('第6遍·84小时复习');
    expect(getRoundLabel(7)).toBe('第7遍·168小时复习 ✓');
  });

  it('>7 显示第 r 遍·168小时复习', () => {
    expect(getRoundLabel(8)).toBe('第8遍·168小时复习');
  });

  it('0 / 非法值显示待学习', () => {
    expect(getRoundLabel(0)).toBe('待学习');
    expect(getRoundLabel(-1)).toBe('待学习');
    expect(getRoundLabel(undefined)).toBe('待学习');
  });
});

describe('calcUpcomingReviews 待复习分组', () => {
  const progress = {
    a: { part: 1, stage: 2, firstStudyAt: 1, nextReviewAt: NOW - 1000 },
    b: { part: 1, stage: 2, firstStudyAt: 1, nextReviewAt: NOW + 5000 },
    c: { part: 1, stage: 6, firstStudyAt: 1, nextReviewAt: NOW + 9999 },
    d: { part: 2, stage: 3, firstStudyAt: 1, nextReviewAt: NOW - 500 },
    // 以下都应跳过
    e: { part: 1, stage: 1, firstStudyAt: 1, nextReviewAt: NOW - 1 },
    f: { part: 1, stage: 7, firstStudyAt: 1, nextReviewAt: NOW - 1 },
    g: { part: 1, stage: 2, firstStudyAt: 0, nextReviewAt: NOW - 1 },
  };

  it('按份 + stage 分组，标题描述即将进行的那一遍', () => {
    const groups = calcUpcomingReviews(progress, NOW);
    expect(groups.map((g) => [g.part, g.stage, g.count])).toEqual([
      [1, 2, 2],
      [1, 6, 1],
      [2, 3, 1],
    ]);
    expect(groups[0].label).toBe('第3遍·30分钟复习');
    expect(groups[1].label).toBe('第7遍·168小时复习 ✓');
    expect(groups[2].label).toBe('第4遍·12小时复习');
  });

  it('每组取最早 nextReviewAt，并判断是否到期', () => {
    const groups = calcUpcomingReviews(progress, NOW);
    expect(groups[0].nextReviewAt).toBe(NOW - 1000);
    expect(groups[0].due).toBe(true);
    expect(groups[1].due).toBe(false);
  });

  it('总到期数只算真正到期的词', () => {
    expect(totalDueCount(progress, NOW)).toBe(2);
  });
});

describe('findEarlyStage 提前复习', () => {
  it('取本份进行中的最小 stage', () => {
    const progress = {
      a: { part: 1, stage: 4, firstStudyAt: 1, nextReviewAt: NOW + 1 },
      b: { part: 1, stage: 2, firstStudyAt: 1, nextReviewAt: NOW + 1 },
      c: { part: 2, stage: 2, firstStudyAt: 1, nextReviewAt: NOW + 1 },
      d: { part: 1, stage: 7, firstStudyAt: 1, nextReviewAt: NOW + 1 },
    };
    expect(findEarlyStage(progress, 1)).toBe(2);
    expect(findEarlyStage(progress, 2)).toBe(2);
    expect(findEarlyStage(progress, 3)).toBe(0);
  });
});
