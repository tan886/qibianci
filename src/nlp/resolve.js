import { formsLine } from './morphology.js';
import { POS_LABELS } from './pos.js';

const ALT_LEMMAS = {
  better: ['good', 'well'],
  best: ['good', 'well'],
  worse: ['bad', 'badly'],
  worst: ['bad', 'badly'],
  farther: ['far'],
  further: ['far'],
  saw: ['see', 'saw'],
  found: ['find', 'found'],
  leaves: ['leaf', 'leave'],
  left: ['leave', 'left'],
  rose: ['rise', 'rose'],
  lying: ['lie', 'lie'],
  lay: ['lie', 'lay'],
  studied: ['study'],
  studies: ['study'],
  running: ['run'],
  written: ['write'],
};

const PRONOUN_GLOSS = {
  i: '我', me: '我（宾格）', my: '我的', mine: '我的',
  you: '你；你们', your: '你的；你们的', yours: '你的；你们的',
  he: '他', him: '他（宾格）', his: '他的',
  she: '她', her: '她（宾格）；她的', hers: '她的',
  it: '它', its: '它的',
  we: '我们', us: '我们（宾格）', our: '我们的', ours: '我们的',
  they: '他们；她们；它们', them: '他们（宾格）', their: '他们的', theirs: '他们的',
  this: '这个', that: '那个；那', these: '这些', those: '那些',
  who: '谁；关系代词', whom: '谁（宾格）；关系代词', whose: '谁的；关系代词', which: '哪一个；关系代词',
  someone: '某人', somebody: '某人', something: '某物', everyone: '每个人', everything: '一切',
  nobody: '没有人', nothing: '没有什么', there: '那里',
};

const DETERMINER_GLOSS = {
  the: '这个；那个（定冠词）', a: '一个（不定冠词）', an: '一个（不定冠词）',
  this: '这个', that: '那个', these: '这些', those: '那些',
  my: '我的', your: '你的；你们的', his: '他的', her: '她的', its: '它的',
  our: '我们的', their: '他们的', some: '一些', any: '一些；任何',
  every: '每一个', each: '每个', no: '没有', another: '另一个',
  both: '两者都', all: '所有', many: '许多', much: '许多', several: '几个',
};

const DICT_POS_GROUPS = {
  n: 'noun', noun: 'noun', 名: 'noun', 名词: 'noun',
  v: 'verb', verb: 'verb', 动: 'verb', 动词: 'verb',
  adj: 'adj', adjective: 'adj', 形: 'adj', 形容词: 'adj',
  adv: 'adv', adverb: 'adv', 副: 'adv', 副词: 'adv',
  pron: 'pron', pronoun: 'pron', 代: 'pron', 代词: 'pron',
  prep: 'prep', preposition: 'prep', 介: 'prep', 介词: 'prep',
  conj: 'conj', conjunction: 'conj', 连: 'conj', 连词: 'conj',
  det: 'det', determiner: 'det', 限定词: 'det',
  art: 'det', article: 'det', 冠词: 'det',
  num: 'num', numeral: 'num', 数: 'num', 数词: 'num',
  aux: 'aux', 助动词: 'aux',
};

function dictPosGroups(value) {
  const text = String(value || '').toLowerCase();
  if (!text) return [];
  const groups = new Set();
  for (const part of text.split(/[^a-z\u4e00-\u9fa5]+/)) {
    if (!part) continue;
    const group = DICT_POS_GROUPS[part];
    if (group) groups.add(group);
  }
  // 处理 "n." "v." 这类单字母
  for (const token of text.match(/[a-z]+|[\u4e00-\u9fa5]+/g) || []) {
    const group = DICT_POS_GROUPS[token];
    if (group) groups.add(group);
  }
  return [...groups];
}

function posMatches(entryPos, pos) {
  const groups = dictPosGroups(entryPos);
  if (!groups.length) return true; // 词典没有词性时不强行判定
  if (pos === 'prop' && groups.includes('noun')) return true;
  if (pos === 'aux' && groups.includes('verb')) return true;
  if (pos === 'det' && groups.includes('pron')) return true;
  return groups.includes(pos);
}

function posConflict(entryPos, pos) {
  const groups = dictPosGroups(entryPos);
  if (!groups.length) return false;
  if (pos === 'prop' && groups.includes('noun')) return false;
  if (pos === 'aux' && groups.includes('verb')) return false;
  if (pos === 'det' && groups.includes('pron')) return false;
  return !groups.includes(pos);
}

function entryKey(entry) {
  return String(entry?.word || '').toLowerCase();
}

export function dictionaryKeysFor(word) {
  const keys = new Set();
  if (!word) return [];
  const lower = String(word.lower || word.text || '').toLowerCase();
  const lemma = String(word.lemma || lower).toLowerCase();
  keys.add(lower);
  keys.add(lemma);
  for (const alt of ALT_LEMMAS[lower] || []) keys.add(alt);
  for (const alt of ALT_LEMMAS[lemma] || []) keys.add(alt);
  return [...keys].filter(Boolean);
}

function chooseEntry({ word, entries }) {
  const lower = String(word.lower || '').toLowerCase();
  const lemma = String(word.lemma || lower).toLowerCase();
  const direct = entries[lower] || null;
  const lemmaEntry = entries[lemma] || null;
  const altEntries = dictionaryKeysFor(word)
    .filter((key) => key !== lower && key !== lemma)
    .map((key) => ({ key, entry: entries[key] }))
    .filter((x) => x.entry);
  const nonBaseForm = !['base', 'singular', 'positive', 'current'].includes(word.form);

  let chosen = null;
  let source = '';
  if (nonBaseForm && lemmaEntry && posMatches(lemmaEntry.pos, word.pos)) {
    chosen = lemmaEntry;
    source = '原型词条';
  } else if (direct && posMatches(direct.pos, word.pos)) {
    chosen = direct;
    source = '当前词形';
  } else if (lemmaEntry) {
    chosen = lemmaEntry;
    source = '原型词条';
  } else if (direct) {
    chosen = direct;
    source = '当前词形';
  } else {
    const alt = altEntries.find((x) => posMatches(x.entry.pos, word.pos)) || altEntries[0];
    if (alt) {
      chosen = alt.entry;
      source = '候选词条（按词性）';
    }
  }
  return { chosen, source, direct, lemmaEntry, altEntries, nonBaseForm };
}

function fallbackRole(pos) {
  return {
    noun: '名词性成分',
    prop: '专有名词性成分',
    pron: '代词性成分',
    det: '限定词',
    verb: '动词性成分',
    aux: '助动词',
    adj: '形容词性成分',
    adv: '状语',
    prep: '介词',
    conj: '并列连词',
    sconj: '从属连词',
    part: '小品词',
    num: '数词',
    other: '暂无法判断的句子成分',
  }[pos] || '暂无法可靠判断';
}

function functionWordContext(word, role) {
  if (word.pos === 'pron') return `代词，在句中作${role || '代词性成分'}。`;
  if (word.pos === 'det') return `限定词，在句中起限定作用${role && role !== '限定词' ? `（${role}）` : ''}。`;
  if (word.pos === 'aux') return '助动词，与主要动词一起构成谓语。';
  if (word.pos === 'prep') return '介词，引导介词短语。';
  if (word.pos === 'conj') return '并列连词，连接并列成分。';
  if (word.pos === 'sconj') return '从属连词，引导从句。';
  if (word.pos === 'part') return '小品词/不定式标记，本身没有独立词义。';
  return '';
}

function clauseOf(grammar, index) {
  return (grammar.clauses || []).find((c) => index >= c.start && index <= c.end) || null;
}

function wordTenseFor(grammar, index, word) {
  const clause = clauseOf(grammar, index);
  if (clause?.tense) return { tense: clause.tense, scope: clause.label };
  if (word.pos === 'verb' || word.pos === 'aux') return { tense: grammar.tense, scope: '主句' };
  return { tense: grammar.tense, scope: '主句' };
}

function contextSuffix(word, role) {
  const bits = [];
  if (role) bits.push(`在本句中作${role}`);
  if (word.form === 'past') bits.push('表示过去发生的动作');
  else if (word.form === 'pp') bits.push('过去分词形式');
  else if (word.form === 'ing') bits.push('表示正在进行或非谓语动作');
  else if (word.form === 'third') bits.push('第三人称单数形式');
  else if (word.form === 'plural') bits.push('表示多个');
  else if (word.form === 'comparative') bits.push('用于比较');
  else if (word.form === 'superlative') bits.push('表示最高程度');
  return bits.length ? `；${bits.join('，')}。` : '。';
}

export function resolveWord({ analysis, wordIndex, entries = {} }) {
  const grammar = analysis.grammar;
  const word = analysis.words.find((w) => w.wordIndex === wordIndex || w.index === wordIndex);
  if (!word) return null;
  const lower = String(word.lower || word.text || '').toLowerCase();
  const originalLemma = String(word.lemma || lower).toLowerCase();
  const roleInfo = grammar.roles?.get(word.index) || null;
  let role = roleInfo?.role || fallbackRole(word.pos);

  const predicateWords = grammar.predicate
    ? analysis.words.slice(grammar.predicate.start, grammar.predicate.end + 1)
    : [];
  const auxText = predicateWords.filter((w) => w.pos === 'aux').map((w) => w.text).join(' ');
  if (grammar.predicate && word.index === grammar.predicate.verbIndex) {
    if (word.form === 'ing' && auxText) role = `谓语（与 ${auxText} 共同构成谓语）`;
    else if (grammar.voice === '被动语态') role = '谓语（被动语态）';
    else if (word.form === 'pp' && auxText) role = `谓语（与 ${auxText} 构成完成时）`;
    else if (word.pos === 'aux' && grammar.pattern === 'SVC') role = '系动词（谓语）';
  }

  let lemma = originalLemma;
  let lemmaKnown = true;
  let lemmaSource = word.lemmaSource || 'winkNLP 离线模型';
  if (word.lemmaCandidate && !entries[originalLemma]) {
    lemmaKnown = false;
    lemma = lower;
    lemmaSource = '原型暂无法确定';
  } else if (!originalLemma) {
    lemmaKnown = false;
    lemma = lower;
    lemmaSource = '原型暂无法确定';
  }

  const picked = chooseEntry({ word, entries });
  const { chosen, source: dictSource, direct, lemmaEntry, altEntries } = picked;
  const dictMeaning = String(chosen?.meaning || '').trim();
  const dictPos = String(chosen?.pos || '').trim();
  const phonetic = String(chosen?.phonetic || '').trim();
  const posLabel = POS_LABELS[word.pos] || word.posLabel || '其他';
  const formLabel = word.formLabel || '当前词形';
  const forms = lemmaKnown ? formsLine(lemma, word.pos) : '';
  const tenseInfo = wordTenseFor(grammar, word.index, word);
  const posConfidence = word.posSource?.includes('规则') || word.lemmaSource?.includes('规则')
    ? (word.lemmaCandidate ? 'low' : 'medium')
    : 'high';

  let contextMeaning = '';
  const gloss = PRONOUN_GLOSS[lower] || DETERMINER_GLOSS[lower] || '';
  if (dictMeaning) {
    contextMeaning = `${dictMeaning}${contextSuffix(word, role)}`;
  } else if (gloss) {
    contextMeaning = `${gloss}${contextSuffix(word, role)}`;
  } else if (functionWordContext(word, role)) {
    contextMeaning = `词典未收录独立释义；${functionWordContext(word, role)}`;
  } else {
    contextMeaning = `词典暂未收录该词形或原型，无法提供可靠中文释义；NLP 判断为${posLabel}。`;
  }

  const notes = [];
  if (!lemmaKnown) notes.push('原型暂无法确定：当前词典/NLP 没有给出可靠的原型，已显示当前词本身，不编造原型。');
  if (!chosen) notes.push('离线词典没有匹配到当前词形或可靠原型；未使用相似单词的释义冒充。');
  if (dictPos && posConflict(dictPos, word.pos)) {
    notes.push(`词典词性为“${dictPos}”，NLP 结合句子判断为${posLabel}；两者都保留，不覆盖用户词典。`);
  }
  if (direct && lemmaEntry && entryKey(direct) !== entryKey(lemmaEntry) && dictSource === '原型词条') {
    notes.push(`当前词形“${lower}”在词典中另有词条${direct.pos ? `（${direct.pos}${direct.meaning ? `：${direct.meaning}` : ''}）` : ''}；本句按${formLabel}处理，优先使用原型“${lemma}”的释义。`);
  }
  if (altEntries.length) {
    notes.push(`还查到相关词条：${altEntries.map((x) => `${x.key}${x.entry.pos ? `（${x.entry.pos}）` : ''}`).join('、')}；已按词性和语境选择。`);
  }
  if (!wordTenseFor(grammar, word.index, word).tense) {
    notes.push('未能可靠判断时态。');
  }
  if (grammar.confidence === 'low') {
    notes.push('句子结构由规则推断，复杂句可能不准确，请结合上下文理解。');
  }

  const usageParts = [];
  const formNote = lemmaKnown && lemma !== lower && !['base', 'singular', 'positive', 'current'].includes(word.form)
    ? `${lower} 是 ${lemma} 的${formLabel}。`
    : '';
  if (formNote) usageParts.push(formNote);
  if (word.pos === 'verb' || word.pos === 'aux' || role.includes('谓语') || role.includes('动词')) {
    usageParts.push(`本句时态：${tenseInfo.tense}${tenseInfo.scope === '主句' ? '' : `（${tenseInfo.scope}）`}。`);
  }
  usageParts.push(`${lower} 在句子中作${role}。`);
  if (roleInfo?.note) usageParts.push(`${roleInfo.note}。`);
  if (grammar.subject) usageParts.push(`主语：${grammar.subject.text}。`);
  if (grammar.predicate) usageParts.push(`谓语：${grammar.predicate.text}。`);
  if (grammar.indirectObject) usageParts.push(`间接宾语：${grammar.indirectObject.text}。`);
  if (grammar.directObject) usageParts.push(`直接宾语：${grammar.directObject.text}。`);
  if (grammar.objectComplement) usageParts.push(`宾语补足语：${grammar.objectComplement.text}。`);
  if (grammar.subjectComplement) usageParts.push(`表语：${grammar.subjectComplement.text}。`);

  const sourceLines = [
    { label: '词性', value: `${posLabel} · ${word.posSource || 'winkNLP 离线模型'}` },
    {
      label: '原型',
      value: lemmaKnown
        ? `${lemma} · ${lemmaSource}`
        : '原型暂无法确定（显示当前词本身）',
    },
    {
      label: '词典',
      value: chosen
        ? `${dictSource}：${chosen.word || lower}${chosen.pos ? `（${chosen.pos}）` : ''}`
        : '未收录',
    },
  ];

  return {
    word,
    token: word.text,
    lower,
    lemma,
    lemmaKnown,
    lemmaSource,
    phonetic,
    pos: word.pos,
    posLabel,
    posRaw: word.posRaw,
    posSource: word.posSource,
    posConfidence,
    form: word.form,
    formLabel,
    forms,
    dictEntry: chosen,
    dictMeaning,
    dictPos,
    dictSource,
    meaning: dictMeaning,
    contextMeaning,
    role,
    structure: roleInfo?.structure || '',
    modifierNote: roleInfo?.note || '',
    subject: grammar.subject?.text || '',
    object: grammar.directObject?.text || '',
    indirectObject: grammar.indirectObject?.text || '',
    objectComplement: grammar.objectComplement?.text || '',
    subjectComplement: grammar.subjectComplement?.text || '',
    predicate: grammar.predicate?.text || '',
    tense: tenseInfo.tense,
    tenseScope: tenseInfo.scope,
    sentenceTense: grammar.tense,
    usage: usageParts.join(''),
    notes,
    sourceLines,
    grammar,
    sentence: analysis.sentence,
    engine: analysis.engine,
  };
}

export function describeSentence(grammar) {
  if (!grammar) return null;
  return {
    pattern: grammar.pattern,
    patternLabel: grammar.patternLabel,
    englishPattern: grammar.englishPattern,
    tense: grammar.tense,
    voice: grammar.voice,
    confidence: grammar.confidence,
    subject: grammar.subject?.text || '',
    predicate: grammar.predicate?.text || '',
    indirectObject: grammar.indirectObject?.text || '',
    directObject: grammar.directObject?.text || '',
    objectComplement: grammar.objectComplement?.text || '',
    subjectComplement: grammar.subjectComplement?.text || '',
    adverbials: (grammar.adverbials || []).map((a) => a.text).filter(Boolean),
    clauses: (grammar.clauses || []).map((c) => ({ type: c.type, label: c.label, text: c.text, tense: c.tense || '' })),
    nonFinite: (grammar.nonFinite || []).map((n) => n.text).filter(Boolean),
    notes: grammar.notes || [],
  };
}
