import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { deleteDB } from '../src/data/db.js';
import {
  ttsKey,
  putTtsEntry,
  getTtsEntry,
  getTtsStats,
  clearTtsCache,
  importTtsEntries,
} from '../src/data/ttsCache.js';
import { splitTextForFreeTts } from '../src/platform/tts/freeOnline.js';

const P = { per: 0, spd: 5, pit: 5, vol: 5 };

beforeEach(async () => { await deleteDB(); });
afterAll(async () => { await deleteDB(); });

describe('语音缓存', () => {
  it('缓存键包含音色参数与清洗后文本', () => {
    expect(ttsKey(' apple ', P)).toBe(ttsKey('apple', P));
    expect(ttsKey('apple', P)).not.toBe(ttsKey('apple', { ...P, per: 1 }));
    expect(ttsKey('apple', P)).not.toBe(ttsKey('banana', P));
  });

  it('写入 / 统计 / 只清理非当前音色', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mp3' });
    await putTtsEntry({ key: 'k0', blob, meta: { text: 'a', per: 0, spd: 5, pit: 5, vol: 5 } });
    await putTtsEntry({ key: 'k1', blob, meta: { text: 'b', per: 1, spd: 5, pit: 5, vol: 5 } });
    const stats = await getTtsStats();
    expect(stats.count).toBe(2);
    expect(stats.bytes).toBe(6);
    expect((await getTtsEntry('k0')).meta.text).toBe('a');

    expect(await clearTtsCache({ currentPer: 0 })).toBe(1);
    expect((await getTtsStats()).count).toBe(1);
    expect(await getTtsEntry('k0')).toBeTruthy();
    expect(await getTtsEntry('k1')).toBeNull();
  });

  it('导入音频按 key 合并，已存在跳过', async () => {
    const blob = new Blob([new Uint8Array([9])], { type: 'audio/mp3' });
    await putTtsEntry({ key: 'same', blob, meta: { text: 'x' } });
    const res = await importTtsEntries([
      { key: 'same', blob, meta: { text: 'old' } },
      { key: 'fresh', blob, meta: { text: 'new', size: 1 } },
    ]);
    expect(res).toEqual({ imported: 1, skipped: 1 });
    expect((await getTtsEntry('same')).meta.text).toBe('x');
    expect((await getTtsEntry('fresh')).meta.text).toBe('new');
  });
});

describe('长文本拆段', () => {
  it('按标点拆段且每段不超过 180 字符', () => {
    const text = `${'This is a long sentence for testing free online speech. '.repeat(10)}`;
    const segments = splitTextForFreeTts(text);
    expect(segments.length).toBeGreaterThan(1);
    for (const seg of segments) expect([...seg].length).toBeLessThanOrEqual(180);
  });

  it('空文本返回空数组', () => {
    expect(splitTextForFreeTts('   ')).toEqual([]);
    expect(splitTextForFreeTts('apple')).toEqual(['apple']);
  });
});
