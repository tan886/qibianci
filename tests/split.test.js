import { describe, it, expect } from 'vitest';
import {
  sequentialSlice,
  roundRobinParts,
  splitIntoParts,
  defaultPartsSelection,
  averagePartSize,
} from '../src/core/split.js';

const makeWords = (n) => Array.from({ length: n }, (_, i) => ({ id: `w${i}` }));

describe('sequentialSlice 顺序切块', () => {
  it('前 rem 份各多 1 个', () => {
    const parts = sequentialSlice(makeWords(10), 3);
    expect(parts.map((p) => p.length)).toEqual([4, 3, 3]);
    expect(parts[0].map((w) => w.id)).toEqual(['w0', 'w1', 'w2', 'w3']);
  });

  it('61 个词分 3 份 → 21/20/20', () => {
    expect(sequentialSlice(makeWords(61), 3).map((p) => p.length)).toEqual([21, 20, 20]);
  });
});

describe('roundRobinParts 均匀分配（原顺序轮询）', () => {
  it('第 i 个词进第 i % 份数 份', () => {
    const parts = roundRobinParts(makeWords(10), 3);
    expect(parts.map((p) => p.length)).toEqual([4, 3, 3]);
    expect(parts[0].map((w) => w.id)).toEqual(['w0', 'w3', 'w6', 'w9']);
    expect(parts[1].map((w) => w.id)).toEqual(['w1', 'w4', 'w7']);
    expect(parts[2].map((w) => w.id)).toEqual(['w2', 'w5', 'w8']);
  });

  it('1 份就是全部', () => {
    expect(roundRobinParts(makeWords(61), 1)[0]).toHaveLength(61);
  });
});

describe('splitIntoParts', () => {
  it('默认 even → 轮询', () => {
    const parts = splitIntoParts(makeWords(10), 3);
    expect(parts[0][0].id).toBe('w0');
    expect(parts[0][1].id).toBe('w3');
  });

  it('sequential → 连续切块', () => {
    const parts = splitIntoParts(makeWords(10), 3, 'sequential');
    expect(parts[0].map((w) => w.id)).toEqual(['w0', 'w1', 'w2', 'w3']);
  });
});

describe('默认份数选择', () => {
  it('总数 >= 300 选预设 10', () => {
    expect(defaultPartsSelection(300)).toEqual({ preset: 10, custom: null });
    expect(defaultPartsSelection(672)).toEqual({ preset: 10, custom: null });
  });

  it('小词库按 总数/60 取整，至少 1 份', () => {
    expect(defaultPartsSelection(61)).toEqual({ preset: null, custom: 1 });
    expect(defaultPartsSelection(120)).toEqual({ preset: null, custom: 2 });
    expect(defaultPartsSelection(3)).toEqual({ preset: null, custom: 1 });
    expect(defaultPartsSelection(0)).toEqual({ preset: null, custom: 1 });
  });

  it('每份约数', () => {
    expect(averagePartSize(61, 1)).toBe(61);
    expect(averagePartSize(672, 10)).toBe(67);
  });
});
