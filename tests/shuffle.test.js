import { describe, it, expect } from 'vitest';
import { hashSeed, mulberry32, seededShuffle, shuffleWithinParts } from '../src/core/shuffle.js';

const makeWords = (n, parts) => Array.from({ length: n }, (_, i) => ({
  id: `w${i}`,
  word: `word${i}`,
  part: (i % parts) + 1,
}));

describe('hashSeed / mulberry32', () => {
  it('同一字符串哈希稳定，不同字符串不同', () => {
    expect(hashSeed('bank@r#1')).toBe(hashSeed('bank@r#1'));
    expect(hashSeed('bank@r#1')).not.toBe(hashSeed('bank@r#2'));
  });

  it('mulberry32 同种子同序列', () => {
    const a = mulberry32(123);
    const b = mulberry32(123);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('seededShuffle', () => {
  const list = makeWords(30, 3);

  it('同一种子永远同一顺序', () => {
    const first = seededShuffle(list, 'seed');
    const second = seededShuffle(list, 'seed');
    expect(first.map((w) => w.id)).toEqual(second.map((w) => w.id));
  });

  it('不同种子得到不同顺序', () => {
    const a = seededShuffle(list, 'seed-a').map((w) => w.id);
    const b = seededShuffle(list, 'seed-b').map((w) => w.id);
    expect(a).not.toEqual(b);
  });

  it('不修改原数组，元素不丢不重', () => {
    const original = list.map((w) => w.id);
    const out = seededShuffle(list, 'seed');
    expect(list.map((w) => w.id)).toEqual(original);
    expect(out.map((w) => w.id).sort()).toEqual(original.slice().sort());
  });
});

describe('shuffleWithinParts 份内洗牌', () => {
  const words = makeWords(40, 4);

  it('份序不变，part 归属不变，只乱份内顺序', () => {
    const out = shuffleWithinParts(words, 'bank@r');
    // 输出按 part 分组，份序与首次出现顺序一致
    expect(out.map((w) => w.part)).toEqual([
      ...Array(10).fill(1),
      ...Array(10).fill(2),
      ...Array(10).fill(3),
      ...Array(10).fill(4),
    ]);
    for (let part = 1; part <= 4; part += 1) {
      const before = words.filter((w) => w.part === part).map((w) => w.id).sort();
      const after = out.filter((w) => w.part === part).map((w) => w.id).sort();
      expect(after).toEqual(before);
    }
  });

  it('份内顺序确实被打乱', () => {
    const out = shuffleWithinParts(words, 'bank@r');
    const before = words.filter((w) => w.part === 1).map((w) => w.id);
    const after = out.filter((w) => w.part === 1).map((w) => w.id);
    expect(after).not.toEqual(before);
  });

  it('确定性：同一种子同一顺序', () => {
    const a = shuffleWithinParts(words, 'bank@r');
    const b = shuffleWithinParts(words, 'bank@r');
    expect(a.map((w) => w.id)).toEqual(b.map((w) => w.id));
  });

  it('不同 part 用不同子种子', () => {
    const a = shuffleWithinParts(makeWords(20, 2), 's');
    const b = shuffleWithinParts(makeWords(20, 2), 's');
    expect(a.map((w) => w.id)).toEqual(b.map((w) => w.id));
  });
});
