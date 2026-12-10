import { describe, it, expect } from 'vitest';
import {
  cleanLine,
  splitLine,
  parseText,
  parseCsv,
  parseJson,
  isHeaderLine,
  splitItemsBySpace,
} from '../src/core/importer.js';

describe('cleanLine 行清洗', () => {
  it('去掉行首序号、引号、破折号', () => {
    expect(cleanLine('1. apple 苹果')).toBe('apple 苹果');
    expect(cleanLine('2、banana 香蕉')).toBe('banana 香蕉');
    expect(cleanLine('“apple 苹果”')).toBe('apple 苹果');
    expect(cleanLine('- apple 苹果')).toBe('apple 苹果');
  });

  it('去掉行尾句号、逗号、分号、空白', () => {
    expect(cleanLine('apple 苹果。')).toBe('apple 苹果');
    expect(cleanLine('apple 苹果，  ')).toBe('apple 苹果');
  });
});

describe('splitLine 英文格式切分', () => {
  it('give up 放弃：词组整体保留', () => {
    expect(splitLine('give up 放弃')).toEqual({ word: 'give up', meaning: '放弃' });
  });

  it('look forward to 期待：三词短语也不拆', () => {
    expect(splitLine('look forward to 期待')).toEqual({
      word: 'look forward to',
      meaning: '期待',
    });
  });

  it('apple 苹果', () => {
    expect(splitLine('apple 苹果')).toEqual({ word: 'apple', meaning: '苹果' });
  });

  it('词性缩写从词里剥出来拼到释义前', () => {
    expect(splitLine('abandon v. 放弃')).toEqual({ word: 'abandon', meaning: 'v. 放弃' });
    expect(splitLine('apple n. 苹果；苹果树')).toEqual({
      word: 'apple',
      meaning: 'n. 苹果；苹果树',
    });
  });

  it('制表符（优先级最高）', () => {
    expect(splitLine('apple\t苹果')).toEqual({ word: 'apple', meaning: '苹果' });
  });

  it('等号 / 全角竖线', () => {
    expect(splitLine('apple=苹果')).toEqual({ word: 'apple', meaning: '苹果' });
    expect(splitLine('apple｜苹果')).toEqual({ word: 'apple', meaning: '苹果' });
  });

  it('2 个以上空格也算分隔', () => {
    expect(splitLine('apple  苹果')).toEqual({ word: 'apple', meaning: '苹果' });
  });

  it('破折号分隔', () => {
    expect(splitLine('apple — 苹果')).toEqual({ word: 'apple', meaning: '苹果' });
  });

  it('单个空格仍是英文词组的一部分，不误拆', () => {
    expect(splitLine('take off 起飞')).toEqual({ word: 'take off', meaning: '起飞' });
  });

  it('逗号特例：左侧无英文时按逗号切', () => {
    expect(splitLine('故,n.缘故，原因')).toEqual({ word: '故', meaning: 'n.缘故，原因' });
  });

  it('英文在前、逗号在中间 → 整条英文作词，释义去前导逗号', () => {
    expect(splitLine('apple, 苹果')).toEqual({ word: 'apple', meaning: '苹果' });
  });

  it('中文短词 + 单个空格（释义够长）', () => {
    const r = splitLine('剩余价值 剩余价值是指由劳动者创造的被资本家无偿占有的价值');
    expect(r.word).toBe('剩余价值');
    expect(r.meaning.startsWith('剩余价值是指')).toBe(true);
  });

  it('冒号分隔', () => {
    expect(splitLine('apple：苹果')).toEqual({ word: 'apple', meaning: '苹果' });
  });

  it('没有释义也能解析', () => {
    expect(splitLine('apple')).toEqual({ word: 'apple', meaning: '' });
  });

  it('空行返回 null', () => {
    expect(splitLine('   ')).toBeNull();
  });
});

describe('parseText 粘贴 / TXT', () => {
  const sample = `word meaning
apple 苹果
give up 放弃
apple 苹果
banana 香蕉`;

  it('自动跳过表头，按小写去重', () => {
    const { items, stats } = parseText(sample);
    expect(items.map((i) => i.word)).toEqual(['apple', 'give up', 'banana']);
    expect(stats.total).toBe(3);
    expect(stats.newCount).toBe(3);
  });

  it('与已有词库重复的标已有，不计入新增', () => {
    const { items, stats } = parseText('apple 苹果\nbanana 香蕉', {
      existingWords: [{ word: 'Apple' }],
    });
    expect(items[0].dup).toBe(true);
    expect(items[1].dup).toBe(false);
    expect(stats.newCount).toBe(1);
    expect(stats.dupCount).toBe(1);
  });

  it('按空格拆词：词组拆开、释义清空', () => {
    const { items } = parseText('give up 放弃\nlook forward to 期待', { splitBySpace: true });
    expect(items.map((i) => i.word)).toEqual(['give', 'up', 'look', 'forward', 'to']);
    expect(items.every((i) => i.meaning === '')).toBe(true);
  });
});

describe('isHeaderLine 表头识别', () => {
  it('识别中英文表头', () => {
    expect(isHeaderLine('单词 释义')).toBe(true);
    expect(isHeaderLine('word,meaning')).toBe(true);
    expect(isHeaderLine('Word Meaning Phonetic')).toBe(true);
  });

  it('普通词条不算表头', () => {
    expect(isHeaderLine('apple 苹果')).toBe(false);
  });
});

describe('parseCsv', () => {
  it('带表头，按列取值', () => {
    const csv = 'word,meaning,phonetic\napple,苹果,/ˈæpl/\ngive up,放弃,';
    const { items } = parseCsv(csv);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({ word: 'apple', meaning: '苹果', phonetic: '/ˈæpl/', dup: false });
    expect(items[1].word).toBe('give up');
  });

  it('不带表头，默认前两列', () => {
    const { items } = parseCsv('apple,苹果\nbanana,香蕉');
    expect(items.map((i) => i.word)).toEqual(['apple', 'banana']);
  });

  it('支持引号包裹的字段', () => {
    const { items } = parseCsv('"give up","放弃, 舍弃"');
    expect(items[0]).toEqual({ word: 'give up', meaning: '放弃, 舍弃', dup: false });
  });

  it('单列时退回逐行解析', () => {
    const { items } = parseCsv('apple 苹果\ngive up 放弃');
    expect(items.map((i) => i.word)).toEqual(['apple', 'give up']);
  });
});

describe('parseJson', () => {
  it('对象数组', () => {
    const { items } = parseJson('[{"word":"apple","meaning":"苹果","phonetic":"/ˈæpl/"}]');
    expect(items[0].word).toBe('apple');
    expect(items[0].phonetic).toBe('/ˈæpl/');
  });

  it('字符串数组按行解析', () => {
    const { items } = parseJson('["give up 放弃","apple 苹果"]');
    expect(items.map((i) => i.word)).toEqual(['give up', 'apple']);
  });

  it('{words:[...]} 结构', () => {
    const { items } = parseJson('{"words":[{"word":"apple","meaning":"苹果"}]}');
    expect(items).toHaveLength(1);
  });

  it('坏 JSON 抛出可读错误', () => {
    expect(() => parseJson('{oops')).toThrow('JSON 解析失败');
  });
});

describe('splitItemsBySpace', () => {
  it('拆开并按小写去重', () => {
    const out = splitItemsBySpace([
      { word: 'give up', meaning: '放弃' },
      { word: 'up', meaning: '向上' },
    ]);
    expect(out).toEqual([
      { word: 'give', meaning: '', dup: undefined },
      { word: 'up', meaning: '', dup: undefined },
    ]);
  });
});
