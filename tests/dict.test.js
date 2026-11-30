import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import {
  deleteDB,
  createBankFromItems,
  createPlan,
  createShuffleTrack,
  getTrack,
  addWordToBank,
} from '../src/data/db.js';
import {
  detectDictColumns,
  parseDictJson,
  parseDelimitedText,
  parseDictTxtLine,
  dictEntryFromRow,
} from '../src/core/dictParser.js';
import {
  importDictFile,
  getDictEntry,
  enrichWords,
  fillTrackFromDict,
  clearDictCache,
} from '../src/data/dict.js';

beforeEach(async () => { clearDictCache(); await deleteDB(); });
afterAll(async () => { clearDictCache(); await deleteDB(); });

describe('词典解析', () => {
  it('ECDICT 表头优先把 translation 当释义列', () => {
    const header = ['word', 'phonetic', 'definition', 'translation', 'pos'];
    const map = detectDictColumns(header);
    expect(map).toMatchObject({ word: 0, phonetic: 1, meaning: 3, pos: 4, hasHeader: true, fallbackMeaning: 2 });
    const entry = dictEntryFromRow(['apple', '/ˈæpl/', 'a fruit', 'n. 苹果', 'n'], map);
    expect(entry).toMatchObject({ word: 'apple', meaning: 'n. 苹果', phonetic: '/ˈæpl/', pos: 'n' });
    const fallback = dictEntryFromRow(['apple', '/ˈæpl/', 'a fruit', '', 'n'], map);
    expect(fallback.meaning).toBe('a fruit');
  });

  it('CSV 引号、"" 转义和引号内换行', () => {
    const rows = parseDelimitedText('word,meaning\n"give up","放弃；\\n""认输"""\n');
    expect(rows[1][0]).toBe('give up');
    expect(rows[1][1]).toContain('认输');
  });

  it('JSON 字段兼容 word / 单词 / translation', () => {
    const entries = parseDictJson(JSON.stringify([
      { word: 'apple', phonetic: '/a/', translation: '苹果', pos: 'n' },
      { 单词: 'banana', 释义: '香蕉' },
    ]));
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ word: 'apple', meaning: '苹果', phonetic: '/a/', pos: 'n' });
    expect(entries[1].meaning).toBe('香蕉');
  });

  it('JSON 支持 words / dict 包装和 meaning 字段', () => {
    expect(parseDictJson(JSON.stringify({ words: [{ word: 'a', meaning: '甲' }] }))[0].meaning).toBe('甲');
    expect(parseDictJson(JSON.stringify({ dict: [{ word: 'b', translation: '乙' }] }))[0].meaning).toBe('乙');
  });

  it('TXT 支持制表符和「单词 释义」', () => {
    expect(parseDictTxtLine('apple\t/ˈæpl/\t苹果')).toMatchObject({
      word: 'apple', phonetic: '/ˈæpl/', meaning: '苹果',
    });
    expect(parseDictTxtLine('abandon 放弃；抛弃')).toMatchObject({
      word: 'abandon', meaning: '放弃；抛弃',
    });
  });

  it('UTF-8 BOM 与带引号逗号的 CSV 可导入', async () => {
    const text = '\uFEFFword,phonetic,translation,pos\n"apple","/a/","苹果, 苹果树","n"\n';
    const file = new File([text], 'bom.csv', { type: 'text/csv' });
    const res = await importDictFile(file, {
      onlyExisting: false,
      mapping: { word: 0, phonetic: 1, meaning: 2, pos: 3 },
      hasHeader: true,
      kind: 'csv',
      delimiter: ',',
    });
    expect(res.parsed).toBe(1);
    const entry = await getDictEntry('apple');
    expect(entry.phonetic).toBe('/a/');
    expect(entry.meaning).toBe('苹果, 苹果树');
    expect(entry.pos).toBe('n');
  });
});

describe('词典导入 / 使用 / 加词', () => {
  it('ECDICT translation 为空时使用 definition 兜底', async () => {
    const header = ['word', 'phonetic', 'definition', 'translation', 'pos'];
    const text = 'word,phonetic,definition,translation,pos\napple,/a/,a fruit,,n\n';
    const file = new File([text], 'ecdict.csv', { type: 'text/csv' });
    const res = await importDictFile(file, {
      onlyExisting: false,
      mapping: detectDictColumns(header),
      hasHeader: true,
      kind: 'csv',
      delimiter: ',',
    });
    expect(res).toEqual({ parsed: 1, written: 1, matched: 0 });
    expect((await getDictEntry('apple')).meaning).toBe('a fruit');
  });

  it('重复导入不覆盖已有音标和释义', async () => {
    const first = new File(['word,phonetic,translation\napple,/a/,苹果\n'], 'a.csv', { type: 'text/csv' });
    const mapping = { word: 0, phonetic: 1, meaning: 2, pos: -1 };
    await importDictFile(first, { onlyExisting: false, mapping, hasHeader: true, kind: 'csv' });
    const second = new File(['word,phonetic,translation\napple,,苹果新译\n'], 'b.csv', { type: 'text/csv' });
    await importDictFile(second, { onlyExisting: false, mapping, hasHeader: true, kind: 'csv' });
    const entry = await getDictEntry('apple');
    expect(entry.phonetic).toBe('/a/');
    expect(entry.meaning).toBe('苹果');
  });

  it('只保留现有词库出现的单词，结果计数正确', async () => {
    await createBankFromItems('词典测试', [
      { word: 'apple', meaning: '' },
      { word: 'banana', meaning: '' },
    ]);
    const text = 'word,phonetic,translation\napple,/ˈæpl/,苹果\nbanana,/bəˈnɑːnə/,香蕉\ncherry,/ˈtʃeri/,樱桃\n';
    const file = new File([text], 'dict.csv', { type: 'text/csv' });
    const res = await importDictFile(file, {
      onlyExisting: true,
      mapping: { word: 0, phonetic: 1, meaning: 2, pos: -1 },
      hasHeader: true,
      kind: 'csv',
      delimiter: ',',
    });
    expect(res).toEqual({ parsed: 3, written: 2, matched: 2 });
    expect((await getDictEntry('APPLE')).meaning).toBe('苹果');
    expect(await getDictEntry('cherry')).toBeNull();
  });

  it('词本释义优先，词典只补缺；pos 放释义前', async () => {
    const { bank: bank1 } = await createBankFromItems('补全测试', [
      { word: 'apple', meaning: '我自己的释义' },
      { word: 'banana', meaning: '' },
    ]);
    const text = 'word,phonetic,translation,pos\napple,/a/,苹果,n\nbanana,/b/,香蕉,n\n';
    const file = new File([text], 'dict.csv', { type: 'text/csv' });
    await importDictFile(file, {
      onlyExisting: true,
      mapping: { word: 0, phonetic: 1, meaning: 2, pos: 3 },
      hasHeader: true,
      kind: 'csv',
      delimiter: ',',
    });
    const track = await getTrack(bank1.id);
    const map = await enrichWords(track.words);
    const apple = map.get(track.words[0].id);
    expect(apple.phonetic).toBe('/a/');
    expect(apple.meaning).toBe('我自己的释义');

    const bank2 = (await createBankFromItems('补全2', [
      { word: 'apple', meaning: '' },
      { word: 'banana', meaning: '' },
    ])).bank;
    expect(await fillTrackFromDict(bank2.id)).toBe(2);
    const filled = await getTrack(bank2.id);
    expect(filled.words[0].phonetic).toBe('/a/');
    expect(filled.words[1].meaning).toBe('n. 香蕉');
  });

  it('手动加词进最少份，乱序轨同步追加，同词去重', async () => {
    const { bank } = await createBankFromItems('加词测试', [
      { word: 'a', meaning: 'A' },
      { word: 'b', meaning: 'B' },
      { word: 'c', meaning: 'C' },
    ]);
    await createPlan(bank.id, { partCount: 2, mode: 'sequential' });
    const { track: rnd } = await createShuffleTrack(bank.id);
    const res = await addWordToBank(bank.id, { word: 'dragon', meaning: '龙' });
    expect(res.part).toBe(2); // 第 1 份有 a b，第 2 份只有 c
    const seq = await getTrack(bank.id);
    expect(seq.words.at(-1).word).toBe('dragon');
    expect(seq.words.at(-1).part).toBe(2);
    const rndAfter = await getTrack(rnd.trackId);
    expect(rndAfter.words.at(-1).word).toBe('dragon');
    await expect(addWordToBank(bank.id, { word: 'A', meaning: '' }))
      .rejects.toThrow('已经在词库');
  });
});
