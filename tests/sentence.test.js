import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import { deleteDB, createBankFromItems, listBanks, importAll } from '../src/data/db.js';
import {
  splitSentenceLine,
  detectSentencePairs,
  parseSentenceText,
  parseSentenceCsv,
  parseSentenceJson,
} from '../src/core/sentenceParser.js';
import { defaultPartsSelection } from '../src/core/split.js';

beforeEach(async () => { await deleteDB(); });
afterAll(async () => { await deleteDB(); });

describe('句子解析', () => {
  it('第一个中文字符为界，保留英文末尾标点', () => {
    const item = splitSentenceLine('The cat is sleeping. 猫在睡觉。');
    expect(item.word).toBe('The cat is sleeping.');
    expect(item.meaning).toBe('猫在睡觉。');
  });

  it('支持 | / tab / === / - 分隔', () => {
    expect(splitSentenceLine('How are you? | 你好吗？')).toEqual({ word: 'How are you?', meaning: '你好吗？' });
    expect(splitSentenceLine('How are you?\t你好吗？').meaning).toBe('你好吗？');
    expect(splitSentenceLine('How are you? === 你好吗？').meaning).toBe('你好吗？');
    expect(splitSentenceLine('How are you? - 你好吗？').meaning).toBe('你好吗？');
  });

  it('只有英文的行保留，翻译为空', () => {
    expect(splitSentenceLine('Just English.')).toEqual({ word: 'Just English.', meaning: '' });
  });

  it('两行一组自动识别，可手动关闭', () => {
    const text = 'Hello.\n你好。\nGoodbye.\n再见。';
    expect(detectSentencePairs(text.split('\n'))).toBe(true);
    const auto = parseSentenceText(text);
    expect(auto.usePairs).toBe(true);
    expect(auto.items[1]).toMatchObject({ word: 'Goodbye.', meaning: '再见。' });
    const off = parseSentenceText(text, { pairMode: false });
    expect(off.usePairs).toBe(false);
    expect(off.items.map((i) => i.word)).toEqual(['Hello.', 'Goodbye.']);
  });

  it('CSV / JSON 格式和去重', () => {
    const csv = parseSentenceCsv('en,zh\nHello.,你好。\nHello.,重复\n');
    expect(csv.items).toHaveLength(1);

    const json = parseSentenceJson(JSON.stringify({
      sentences: [
        { en: 'Hello.', zh: '你好。' },
        { text: 'Goodbye.', translation: '再见。' },
      ],
    }));
    expect(json.items).toHaveLength(2);
    expect(json.items[1]).toMatchObject({ word: 'Goodbye.', meaning: '再见。' });

    const existing = parseSentenceText('Hello. 你好。', { existingSentences: ['hello.'] });
    expect(existing.items[0].dup).toBe(true);
    expect(existing.stats.dupCount).toBe(1);
  });

  it('分份默认值：句子每份约 15 句', () => {
    expect(defaultPartsSelection(30, 15).custom).toBe(2);
    expect(defaultPartsSelection(60, 60).custom).toBe(1);
    expect(defaultPartsSelection(300, 15).custom).toBe(20);
    expect(defaultPartsSelection(300, 60)).toEqual({ preset: 10, custom: null });
  });
});

describe('句库 kind', () => {
  it('新建句库带 kind=sentence，旧备份缺 kind 默认 word', async () => {
    const { bank } = await createBankFromItems('句库A', [{ word: 'Hello.', meaning: '你好。' }], { kind: 'sentence' });
    expect(bank.kind).toBe('sentence');
    const banks = await listBanks();
    expect(banks[0].kind).toBe('sentence');

    await deleteDB();
    await importAll({
      banks: [{ id: 'old', name: '旧词库', createdAt: 1, trackMode: 'seq' }],
      tracks: [],
      kv: [],
    });
    expect((await listBanks())[0].kind).toBe('word');
  });
});
