import { describe, it, expect } from 'vitest';
import { analyzeSentence } from '../src/nlp/engine.js';
import { resolveWord, describeSentence } from '../src/nlp/resolve.js';
import { tokenizeSentence } from '../src/nlp/tokenizer.js';

const ENTRIES = {
  father: { word: 'father', phonetic: '/ˈfɑːðə/', meaning: '父亲', pos: 'n.' },
  fathom: { word: 'fathom', phonetic: '/ˈfæðəm/', meaning: '英寻；理解', pos: 'n./v.' },
  tell: { word: 'tell', phonetic: '/tel/', meaning: '告诉；讲述', pos: 'v.' },
  make: { word: 'make', phonetic: '/meɪk/', meaning: '制作；使得', pos: 'v.' },
  friend: { word: 'friend', phonetic: '/frend/', meaning: '朋友', pos: 'n.' },
  carefully: { word: 'carefully', phonetic: '/ˈkeəfəli/', meaning: '小心地；仔细地', pos: 'adv.' },
  buy: { word: 'buy', phonetic: '/baɪ/', meaning: '买；购买', pos: 'v.' },
  book: { word: 'book', phonetic: '/bʊk/', meaning: '书；书籍', pos: 'n.' },
  run: { word: 'run', phonetic: '/rʌn/', meaning: '跑；奔跑', pos: 'v.' },
  good: { word: 'good', phonetic: '/ɡʊd/', meaning: '好的', pos: 'adj.' },
  well: { word: 'well', phonetic: '/wel/', meaning: '好地；很好地', pos: 'adv.' },
  leaf: { word: 'leaf', phonetic: '/liːf/', meaning: '叶子', pos: 'n.' },
  leave: { word: 'leave', phonetic: '/liːv/', meaning: '离开；留下', pos: 'v.' },
  see: { word: 'see', phonetic: '/siː/', meaning: '看见', pos: 'v.' },
  saw: { word: 'saw', phonetic: '/sɔː/', meaning: '锯子', pos: 'n.' },
  find: { word: 'find', phonetic: '/faɪnd/', meaning: '找到', pos: 'v.' },
  found: { word: 'found', phonetic: '/faʊnd/', meaning: '建立', pos: 'v.' },
  child: { word: 'child', phonetic: '/tʃaɪld/', meaning: '孩子', pos: 'n.' },
  teacher: { word: 'teacher', phonetic: '/ˈtiːtʃə/', meaning: '教师', pos: 'n.' },
  worker: { word: 'worker', phonetic: '/ˈwɜːkə/', meaning: '工人', pos: 'n.' },
  tall: { word: 'tall', phonetic: '/tɔːl/', meaning: '高的', pos: 'adj.' },
  fast: { word: 'fast', phonetic: '/fɑːst/', meaning: '快的；快地', pos: 'adj./adv.' },
  study: { word: 'study', phonetic: '/ˈstʌdi/', meaning: '学习', pos: 'v.' },
  bring: { word: 'bring', phonetic: '/brɪŋ/', meaning: '带来', pos: 'v.' },
  candy: { word: 'candy', phonetic: '/ˈkændi/', meaning: '糖果', pos: 'n.' },
  read: { word: 'read', phonetic: '/riːd/', meaning: '阅读', pos: 'v.' },
  write: { word: 'write', phonetic: '/raɪt/', meaning: '写', pos: 'v.' },
};

async function analyzeWithWord(sentence, target) {
  const analysis = await analyzeSentence(sentence);
  const word = analysis.words.find((w) => w.lower === target);
  expect(word, `找不到单词 ${target}`).toBeTruthy();
  return { analysis, data: resolveWord({ analysis, wordIndex: word.wordIndex, entries: ENTRIES }) };
}

describe('本地 NLP 分词与句法分析', () => {
  it('分词保留原句并支持撇号/连字符', () => {
    const sentence = "His father didn't buy ice-cream.";
    const tokens = tokenizeSentence(sentence);
    expect(tokens.map((t) => t.text).join('')).toBe(sentence);
    expect(tokens.filter((t) => t.isWord).map((t) => t.text)).toEqual(['His', 'father', "didn't", 'buy', 'ice-cream']);
  });

  it('15 句专项：句型、时态和核心成分', async () => {
    const cases = [
      ['His father told him to make friends carefully.', 'SVOC', '一般过去时', 'His father', 'told', 'him', 'to make friends carefully'],
      ['He brought me some candies.', 'SVOO', '一般过去时', 'He', 'brought', 'me', 'some candies'],
      ['The teacher is teaching English.', 'SVO', '现在进行时', 'The teacher', 'is teaching', '', 'English'],
      ['She studies English every day.', 'SVO', '一般现在时', 'She', 'studies', '', 'English'],
      ['He is taller than his brother.', 'SVC', '一般现在时', 'He', 'is', '', ''],
      ['She runs faster than me.', 'SV', '一般现在时', 'She', 'runs', '', ''],
      ['The children are playing football.', 'SVO', '现在进行时', 'The children', 'are playing', '', 'football'],
      ['I have finished my homework.', 'SVO', '现在完成时', 'I', 'have finished', '', 'my homework'],
      ['The book was written by him.', 'PASSIVE', '一般过去时（被动）', 'The book', 'was written', '', ''],
      ['I want to learn English.', 'SVO', '一般现在时', 'I', 'want', '', 'to learn English'],
      ['She enjoys reading books.', 'SVO', '一般现在时', 'She', 'enjoys', '', 'reading books'],
      ['He asked me to help him.', 'SVOC', '一般过去时', 'He', 'asked', 'me', 'to help him'],
      ['This is the best book.', 'SVC', '一般现在时', 'This', 'is', '', 'the best book'],
      ['I saw a man running.', 'SVOC', '一般过去时', 'I', 'saw', '', 'a man'],
      ['The boy who is standing there is my brother.', 'SVC', '一般现在时', 'The boy', 'is', '', 'my brother'],
    ];
    for (const [sentence, pattern, tense, subject, predicate, io, obj] of cases) {
      const analysis = await analyzeSentence(sentence);
      const g = analysis.grammar;
      expect(g.pattern, sentence).toBe(pattern);
      expect(g.tense, sentence).toBe(tense);
      expect(g.subject?.text, sentence).toBe(subject);
      expect(g.predicate?.text, sentence).toBe(predicate);
      if (io) expect(g.indirectObject?.text, sentence).toBe(io);
      if (obj && pattern !== 'SVOO') {
        const actual = g.directObject?.text || g.objectComplement?.text || g.subjectComplement?.text || '';
        expect(actual, sentence).toBe(obj);
      }
    }
  });

  it('15 句中的从句与双宾/宾补结构', async () => {
    const a = await analyzeSentence('The boy who is standing there is my brother.');
    expect(a.grammar.clauses[0]).toMatchObject({ type: 'relative' });
    expect(a.grammar.clauses[0].text).toContain('who is standing there');
    expect(a.grammar.clauses[0].tense).toBe('现在进行时');

    const b = await analyzeSentence('He brought me some candies.');
    expect(b.grammar.indirectObject.text).toBe('me');
    expect(b.grammar.directObject.text).toBe('some candies');

    const c = await analyzeSentence('I saw a man running.');
    expect(c.grammar.directObject.text).toBe('a man');
    expect(c.grammar.objectComplement.text).toBe('running');
  });
});

describe('father 等易错词：不用后缀猜原型', () => {
  it('father 是名词、原型 father、单数、主语中心词', async () => {
    const { data } = await analyzeWithWord('His father told him to make friends carefully.', 'father');
    expect(data.lemma).toBe('father');
    expect(data.posLabel).toBe('名词');
    expect(data.formLabel).toBe('单数');
    expect(data.role).toBe('主语中心词');
    expect(data.dictMeaning).toBe('父亲');
    expect(data.forms).toBe('father → fathers');
    expect(data.notes.join(' ')).not.toContain('fath');
    expect(data.contextMeaning).not.toContain('Fathom');
    expect(data.structure).toBe('主语：His father');
    expect(data.modifierNote).toContain('物主限定词');
    expect(data.tense).toBe('一般过去时');
  });

  it('teacher / worker 是名词，不被 -er 误判为比较级', async () => {
    const teacher = await analyzeWithWord('The teacher is teaching English.', 'teacher');
    expect(teacher.data.posLabel).toBe('名词');
    expect(teacher.data.lemma).toBe('teacher');
    expect(teacher.data.formLabel).toBe('单数');
    const worker = await analyzeWithWord('The worker is tired.', 'worker');
    expect(worker.data.posLabel).toBe('名词');
    expect(worker.data.lemma).toBe('worker');
    expect(worker.data.formLabel).toBe('单数');
  });

  it('told / him / make / carefully 的语境作用', async () => {
    const told = await analyzeWithWord('His father told him to make friends carefully.', 'told');
    expect(told.data).toMatchObject({
      lemma: 'tell', posLabel: '动词', formLabel: '过去式', role: '谓语', tense: '一般过去时',
    });
    const him = await analyzeWithWord('His father told him to make friends carefully.', 'him');
    expect(him.data.role).toBe('间接宾语');
    expect(him.data.contextMeaning).toContain('他');
    const make = await analyzeWithWord('His father told him to make friends carefully.', 'make');
    expect(make.data.role).toContain('不定式中心动词');
    expect(make.data.formLabel).toBe('原形');
    const carefully = await analyzeWithWord('His father told him to make friends carefully.', 'carefully');
    expect(carefully.data.role).toContain('状语');
  });

  it('taller / faster / better 的比较级与原型', async () => {
    const taller = await analyzeWithWord('He is taller than his brother.', 'taller');
    expect(taller.data).toMatchObject({ lemma: 'tall', posLabel: '形容词', formLabel: '比较级', role: '表语' });
    expect(taller.data.forms).toBe('tall → taller → tallest');

    const faster = await analyzeWithWord('She runs faster than me.', 'faster');
    expect(faster.data).toMatchObject({ lemma: 'fast', posLabel: '副词', formLabel: '比较级' });
    expect(faster.data.role).toContain('状语');

    const better = await analyzeWithWord('This book is better.', 'better');
    expect(better.data).toMatchObject({ lemma: 'good', posLabel: '形容词', formLabel: '比较级', role: '表语' });
    expect(better.data.forms).toBe('good → better → best');
  });

  it('bought / brought / children / studies', async () => {
    const bought = await analyzeWithWord('She bought several books yesterday.', 'bought');
    expect(bought.data).toMatchObject({ lemma: 'buy', formLabel: '过去式', role: '谓语' });
    expect(bought.data.forms).toBe('buy → buys → bought → bought → buying');

    const books = await analyzeWithWord('She bought several books yesterday.', 'books');
    expect(books.data).toMatchObject({ lemma: 'book', formLabel: '复数', role: '宾语' });
    expect(books.data.forms).toBe('book → books');

    const brought = await analyzeWithWord('He brought me some candies.', 'brought');
    expect(brought.data).toMatchObject({ lemma: 'bring', formLabel: '过去式' });

    const children = await analyzeWithWord('The children are playing football.', 'children');
    expect(children.data).toMatchObject({ lemma: 'child', formLabel: '复数', role: '主语中心词' });

    const studies = await analyzeWithWord('She studies English every day.', 'studies');
    expect(studies.data).toMatchObject({ lemma: 'study', formLabel: '第三人称单数', role: '谓语' });
  });

  it('leaves / saw / found 结合语境选择原型', async () => {
    const leaves = await analyzeWithWord('The leaves fall.', 'leaves');
    expect(leaves.data).toMatchObject({ lemma: 'leaf', posLabel: '名词', formLabel: '复数' });

    const saw = await analyzeWithWord('I saw him.', 'saw');
    expect(saw.data).toMatchObject({ lemma: 'see', posLabel: '动词', formLabel: '过去式' });
    expect(saw.data.notes.join(' ')).toContain('锯子');

    const found = await analyzeWithWord('I found it.', 'found');
    expect(found.data).toMatchObject({ lemma: 'find', posLabel: '动词', formLabel: '过去式' });
  });

  it('written / reading / best 的语境词形', async () => {
    const written = await analyzeWithWord('The book was written by him.', 'written');
    expect(written.data).toMatchObject({ lemma: 'write', formLabel: '过去分词' });
    expect(written.data.role).toContain('被动');

    const reading = await analyzeWithWord('She enjoys reading books.', 'reading');
    expect(reading.data).toMatchObject({ lemma: 'read', posLabel: '动词' });
    expect(reading.data.formLabel).toBe('动名词');
    expect(reading.data.role).toContain('动名词');

    const best = await analyzeWithWord('This is the best book.', 'best');
    expect(best.data).toMatchObject({ lemma: 'good', formLabel: '最高级' });
    expect(best.data.forms).toBe('good → better → best');
  });
});

describe('词典匹配安全边界', () => {
  it('精确匹配 father，不用 fathom / fath 冒充', async () => {
    const { data } = await analyzeWithWord('His father told him to make friends carefully.', 'father');
    expect(data.dictEntry.word).toBe('father');
    expect(data.dictMeaning).toBe('父亲');
    expect(data.dictMeaning).not.toContain('英寻');
  });

  it('词典只有 fathom 时，father 不乱配释义', async () => {
    const analysis = await analyzeSentence('His father is here.');
    const word = analysis.words.find((w) => w.lower === 'father');
    const data = resolveWord({
      analysis,
      wordIndex: word.wordIndex,
      entries: { fathom: ENTRIES.fathom },
    });
    expect(data.dictMeaning).toBe('');
    expect(data.contextMeaning).toContain('暂未收录');
    expect(data.contextMeaning).not.toContain('英寻');
  });

  it('当前词形与原型冲突时保留来源并说明', async () => {
    const analysis = await analyzeSentence('I saw him.');
    const word = analysis.words.find((w) => w.lower === 'saw');
    const data = resolveWord({
      analysis,
      wordIndex: word.wordIndex,
      entries: { saw: ENTRIES.saw, see: ENTRIES.see },
    });
    expect(data.lemma).toBe('see');
    expect(data.dictMeaning).toBe('看见');
    expect(data.notes.join(' ')).toContain('锯子');
  });

  it('句子结构可序列化并带置信度', async () => {
    const analysis = await analyzeSentence('The boy who is standing there is my brother.');
    const described = describeSentence(analysis.grammar);
    expect(described.confidence).toBe('medium');
    expect(described.clauses[0].label).toBe('定语从句');
    expect(described.notes.length).toBeGreaterThan(0);
  });
});
