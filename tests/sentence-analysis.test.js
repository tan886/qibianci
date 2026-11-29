import { describe, it, expect } from 'vitest';
import {
  tokenizeSentence,
  getLemmaCandidates,
  selectLemma,
  resolveWord,
} from '../src/core/sentenceAnalysis.js';

const entries = {
  buy: { word: 'buy', phonetic: '/baɪ/', meaning: '买；购买', pos: 'v.' },
  book: { word: 'book', phonetic: '/bʊk/', meaning: '书；书籍', pos: 'n.' },
  run: { word: 'run', phonetic: '/rʌn/', meaning: '跑；奔跑', pos: 'v.' },
  good: { word: 'good', phonetic: '/ɡʊd/', meaning: '好的；更好的', pos: 'adj.' },
  well: { word: 'well', phonetic: '/wel/', meaning: '好地；很好地', pos: 'adv.' },
  leaf: { word: 'leaf', phonetic: '/liːf/', meaning: '叶子', pos: 'n.' },
  leave: { word: 'leave', phonetic: '/liːv/', meaning: '离开；留下', pos: 'v.' },
  see: { word: 'see', phonetic: '/siː/', meaning: '看见', pos: 'v.' },
  saw: { word: 'saw', phonetic: '/sɔː/', meaning: '锯子', pos: 'n.' },
  find: { word: 'find', phonetic: '/faɪnd/', meaning: '找到', pos: 'v.' },
  found: { word: 'found', phonetic: '/faʊnd/', meaning: '建立', pos: 'v.' },
  study: { word: 'study', phonetic: '/ˈstʌdi/', meaning: '学习', pos: 'v.' },
  child: { word: 'child', phonetic: '/tʃaɪld/', meaning: '孩子', pos: 'n.' },
  mouse: { word: 'mouse', phonetic: '/maʊs/', meaning: '老鼠', pos: 'n.' },
};

describe('句子分词', () => {
  it('保留原句空格、标点和大小写', () => {
    const sentence = 'She bought several books yesterday.';
    const tokens = tokenizeSentence(sentence);
    expect(tokens.map((t) => t.text).join('')).toBe(sentence);
    expect(tokens.filter((t) => t.isWord).map((t) => t.text)).toEqual([
      'She', 'bought', 'several', 'books', 'yesterday',
    ]);
    expect(tokens.at(-1)).toMatchObject({ text: '.', isWord: false });
  });

  it('撇号和连字符词不被拆开', () => {
    const tokens = tokenizeSentence("I don't like ice-cream.");
    expect(tokens.filter((t) => t.isWord).map((t) => t.text)).toEqual(['I', "don't", 'like', 'ice-cream']);
    expect(tokens.map((t) => t.text).join('')).toBe("I don't like ice-cream.");
  });
});

describe('词形还原候选', () => {
  const lemmas = (word) => getLemmaCandidates(word).map((c) => c.lemma);

  it('覆盖常见不规则动词和名词', () => {
    expect(lemmas('went')).toContain('go');
    expect(lemmas('bought')).toContain('buy');
    expect(lemmas('children')).toContain('child');
    expect(lemmas('mice')).toContain('mouse');
    expect(lemmas('saw')).toContain('see');
    expect(lemmas('found')).toContain('find');
  });

  it('leaves 同时提供 leaf / leave 候选，不强行唯一化', () => {
    const list = lemmas('leaves');
    expect(list).toContain('leaf');
    expect(list).toContain('leave');
  });

  it('规则候选仅在词典验证后才会被当作可靠原型', () => {
    const noDict = selectLemma({
      token: 'running', wordIndex: 3,
      sentence: 'The boy is running in the park.',
      directEntry: null, entries: {},
    });
    expect(noDict.lemma).toBe('run');
    expect(noDict.lemmaKnown).toBe(true);

    const unknown = selectLemma({
      token: 'flibbertigibbet', wordIndex: 1,
      sentence: 'A flibbertigibbet appeared.',
      directEntry: null, entries: {},
    });
    expect(unknown.lemmaKnown).toBe(false);
    expect(unknown.lemma).toBe('flibbertigibbet');
  });
});

describe('语境解析示例', () => {
  it('bought：原型 buy、过去式、谓语、过去时', () => {
    const data = resolveWord({
      token: 'bought', wordIndex: 1,
      sentence: 'She bought several books yesterday.',
      entries,
    });
    expect(data).toMatchObject({
      lemma: 'buy', lemmaKnown: true, formLabel: '过去式',
      posLabel: '动词', role: '谓语', subject: 'She', object: 'several books', time: 'yesterday',
      tense: '一般过去时',
    });
    expect(data.forms).toBe('buy → bought → bought');
    expect(data.contextMeaning).toContain('买');
    expect(data.contextMeaning).toContain('过去');
    expect(data.usage).toContain('一般过去时');
  });

  it('books：原型 book、复数、宾语', () => {
    const data = resolveWord({
      token: 'books', wordIndex: 3,
      sentence: 'She bought several books yesterday.',
      entries,
    });
    expect(data).toMatchObject({
      lemma: 'book', formLabel: '复数', posLabel: '名词', role: '宾语',
    });
    expect(data.forms).toBe('book → books');
    expect(data.contextMeaning).toContain('复数');
  });

  it('running：原型 run、现在分词、与 is 共同构成谓语', () => {
    const data = resolveWord({
      token: 'running', wordIndex: 3,
      sentence: 'The boy is running in the park.',
      entries,
    });
    expect(data).toMatchObject({
      lemma: 'run', formLabel: '现在分词', posLabel: '动词',
      subject: 'The boy', tense: '现在进行时',
    });
    expect(data.role).toContain('is');
    expect(data.forms).toBe('run → running');
    expect(data.usage).toContain('现在进行时');
  });

  it('better：按系表结构判断为形容词比较级', () => {
    const data = resolveWord({
      token: 'better', wordIndex: 3,
      sentence: 'This book is better.',
      entries,
    });
    expect(data.lemma).toBe('good');
    expect(data).toMatchObject({ formLabel: '比较级', posLabel: '形容词', role: '表语' });
    expect(data.forms).toBe('good → better → best');
  });

  it('leaves 根据上下文在 leaf / leave 之间选择', () => {
    const noun = resolveWord({
      token: 'leaves', wordIndex: 1,
      sentence: 'The leaves fall.',
      entries,
    });
    expect(noun.lemma).toBe('leaf');
    expect(noun.posLabel).toBe('名词');

    const verb = resolveWord({
      token: 'leaves', wordIndex: 1,
      sentence: 'She leaves home.',
      entries,
    });
    expect(verb.lemma).toBe('leave');
    expect(verb.posLabel).toBe('动词');
  });

  it('saw / found 结合上下文选择动词原型，而不是词典名词义', () => {
    const saw = resolveWord({
      token: 'saw', wordIndex: 1,
      sentence: 'I saw him.',
      entries,
    });
    expect(saw.lemma).toBe('see');
    expect(saw.posLabel).toBe('动词');

    const found = resolveWord({
      token: 'found', wordIndex: 1,
      sentence: 'I found it.',
      entries,
    });
    expect(found.lemma).toBe('find');
    expect(found.posLabel).toBe('动词');
  });

  it('无词典条目时明确提示，不编造释义', () => {
    const data = resolveWord({
      token: 'zorble', wordIndex: 1,
      sentence: 'The zorble is here.',
      entries: {},
    });
    expect(data.lemmaKnown).toBe(false);
    expect(data.dictMeaning).toBe('');
    expect(data.contextMeaning).toContain('暂未收录');
  });
});
