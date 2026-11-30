const WORD_RE = /[A-Za-z]+(?:['’\-][A-Za-z]+)*/g;

const IRREGULAR_VERBS = [
  ['be', 'was/were', 'been', 'being', 'is'],
  ['have', 'had', 'had', 'having', 'has'],
  ['do', 'did', 'done', 'doing', 'does'],
  ['go', 'went', 'gone', 'going', 'goes'],
  ['buy', 'bought', 'bought', 'buying', 'buys'],
  ['see', 'saw', 'seen', 'seeing', 'sees'],
  ['find', 'found', 'found', 'finding', 'finds'],
  ['leave', 'left', 'left', 'leaving', 'leaves'],
  ['run', 'ran', 'run', 'running', 'runs'],
  ['study', 'studied', 'studied', 'studying', 'studies'],
  ['take', 'took', 'taken', 'taking', 'takes'],
  ['come', 'came', 'come', 'coming', 'comes'],
  ['get', 'got', 'gotten', 'getting', 'gets'],
  ['make', 'made', 'made', 'making', 'makes'],
  ['know', 'knew', 'known', 'knowing', 'knows'],
  ['think', 'thought', 'thought', 'thinking', 'thinks'],
  ['say', 'said', 'said', 'saying', 'says'],
  ['tell', 'told', 'told', 'telling', 'tells'],
  ['give', 'gave', 'given', 'giving', 'gives'],
  ['eat', 'ate', 'eaten', 'eating', 'eats'],
  ['drink', 'drank', 'drunk', 'drinking', 'drinks'],
  ['speak', 'spoke', 'spoken', 'speaking', 'speaks'],
  ['break', 'broke', 'broken', 'breaking', 'breaks'],
  ['choose', 'chose', 'chosen', 'choosing', 'chooses'],
  ['begin', 'began', 'begun', 'beginning', 'begins'],
  ['bring', 'brought', 'brought', 'bringing', 'brings'],
  ['build', 'built', 'built', 'building', 'builds'],
  ['catch', 'caught', 'caught', 'catching', 'catches'],
  ['teach', 'taught', 'taught', 'teaching', 'teaches'],
  ['fight', 'fought', 'fought', 'fighting', 'fights'],
  ['write', 'wrote', 'written', 'writing', 'writes'],
  ['read', 'read', 'read', 'reading', 'reads'],
  ['feel', 'felt', 'felt', 'feeling', 'feels'],
  ['keep', 'kept', 'kept', 'keeping', 'keeps'],
  ['sleep', 'slept', 'slept', 'sleeping', 'sleeps'],
  ['swim', 'swam', 'swum', 'swimming', 'swims'],
  ['sing', 'sang', 'sung', 'singing', 'sings'],
  ['sit', 'sat', 'sat', 'sitting', 'sits'],
  ['stand', 'stood', 'stood', 'standing', 'stands'],
  ['understand', 'understood', 'understood', 'understanding', 'understands'],
  ['wear', 'wore', 'worn', 'wearing', 'wears'],
  ['win', 'won', 'won', 'winning', 'wins'],
  ['lose', 'lost', 'lost', 'losing', 'loses'],
  ['meet', 'met', 'met', 'meeting', 'meets'],
  ['pay', 'paid', 'paid', 'paying', 'pays'],
  ['sell', 'sold', 'sold', 'selling', 'sells'],
  ['send', 'sent', 'sent', 'sending', 'sends'],
  ['spend', 'spent', 'spent', 'spending', 'spends'],
  ['sit', 'sat', 'sat', 'sitting', 'sits'],
  ['leave', 'left', 'left', 'leaving', 'leaves'],
  ['fall', 'fell', 'fallen', 'falling', 'falls'],
  ['fly', 'flew', 'flown', 'flying', 'flies'],
  ['forget', 'forgot', 'forgotten', 'forgetting', 'forgets'],
  ['grow', 'grew', 'grown', 'growing', 'grows'],
  ['hear', 'heard', 'heard', 'hearing', 'hears'],
  ['hold', 'held', 'held', 'holding', 'holds'],
  ['ride', 'rode', 'ridden', 'riding', 'rides'],
  ['rise', 'rose', 'risen', 'rising', 'rises'],
  ['run', 'ran', 'run', 'running', 'runs'],
  ['drive', 'drove', 'driven', 'driving', 'drives'],
  ['draw', 'drew', 'drawn', 'drawing', 'draws'],
  ['throw', 'threw', 'thrown', 'throwing', 'throws'],
];

const IRREGULAR_NOUNS = [
  ['child', 'children'], ['man', 'men'], ['woman', 'women'],
  ['mouse', 'mice'], ['goose', 'geese'], ['foot', 'feet'],
  ['tooth', 'teeth'], ['person', 'people'], ['leaf', 'leaves'],
  ['life', 'lives'], ['wife', 'wives'], ['knife', 'knives'],
  ['half', 'halves'], ['shelf', 'shelves'], ['wolf', 'wolves'],
  ['analysis', 'analyses'], ['crisis', 'crises'],
];

const IRREGULAR_ADJECTIVES = [
  ['good', 'better', 'best', 'adj'],
  ['well', 'better', 'best', 'adv'],
  ['bad', 'worse', 'worst', 'adj'],
  ['far', 'farther', 'farthest', 'adj'],
  ['far', 'further', 'furthest', 'adj'],
  ['little', 'less', 'least', 'adj'],
  ['many', 'more', 'most', 'adj'],
  ['much', 'more', 'most', 'adj'],
];

const VERB_FORMS = new Map();
for (const [base, past, pp, ing, third] of IRREGULAR_VERBS) {
  if (!VERB_FORMS.has(base)) {
    VERB_FORMS.set(base, { base, past, pp, ing, third });
  }
}
const NOUN_FORMS = new Map(IRREGULAR_NOUNS);
const ADJ_FORMS = new Map();
for (const [base, comp, sup, pos] of IRREGULAR_ADJECTIVES) {
  if (!ADJ_FORMS.has(base)) ADJ_FORMS.set(base, { base, comp, sup, pos, alternatives: [] });
  else ADJ_FORMS.get(base).alternatives.push({ comp, sup, pos });
}

const FORM_INDEX = new Map();
function addForm(form, candidate) {
  if (!form) return;
  for (const part of String(form).split('/')) {
    const key = part.toLowerCase();
    const list = FORM_INDEX.get(key) || [];
    if (!list.some((item) => item.lemma === candidate.lemma && item.pos === candidate.pos && item.form === candidate.form)) {
      list.push(candidate);
    }
    FORM_INDEX.set(key, list);
  }
}
for (const [base, forms] of VERB_FORMS) {
  addForm(base, { lemma: base, form: '原形', pos: 'verb', source: 'irregular', confidence: 'high' });
  addForm(forms.past, { lemma: base, form: '过去式', pos: 'verb', source: 'irregular', confidence: 'high' });
  addForm(forms.pp, { lemma: base, form: '过去分词', pos: 'verb', source: 'irregular', confidence: 'high' });
  addForm(forms.ing, { lemma: base, form: '现在分词', pos: 'verb', source: 'irregular', confidence: 'high' });
  addForm(forms.third, { lemma: base, form: '第三人称单数', pos: 'verb', source: 'irregular', confidence: 'high' });
}
for (const [base, plural] of NOUN_FORMS) {
  addForm(base, { lemma: base, form: '单数', pos: 'noun', source: 'irregular', confidence: 'high' });
  addForm(plural, { lemma: base, form: '复数', pos: 'noun', source: 'irregular', confidence: 'high' });
}
for (const [base, forms] of ADJ_FORMS) {
  addForm(base, { lemma: base, form: '原级', pos: forms.pos, source: 'irregular', confidence: 'high' });
  addForm(forms.comp, { lemma: base, form: '比较级', pos: forms.pos, source: 'irregular', confidence: 'high' });
  addForm(forms.sup, { lemma: base, form: '最高级', pos: forms.pos, source: 'irregular', confidence: 'high' });
  for (const alt of forms.alternatives) {
    addForm(alt.comp, { lemma: base, form: '比较级', pos: alt.pos, source: 'irregular', confidence: 'high' });
    addForm(alt.sup, { lemma: base, form: '最高级', pos: alt.pos, source: 'irregular', confidence: 'high' });
  }
}

const AUX = new Set(['is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'having', 'do', 'does', 'did', 'will', 'would', 'can', 'could', 'shall', 'should', 'may', 'might', 'must']);
/** 旧规则兜底只对受控常用形容词/副词考虑比较级，避免 father→fath。 */
const COMPARATIVE_STEMS = new Set([
  'fast', 'hard', 'high', 'low', 'long', 'short', 'old', 'young', 'tall', 'small',
  'large', 'big', 'hot', 'cold', 'warm', 'cool', 'easy', 'happy', 'busy', 'early',
  'late', 'quick', 'slow', 'strong', 'weak', 'rich', 'poor', 'cheap', 'safe',
  'nice', 'fine', 'close', 'deep', 'wide', 'thin', 'fat', 'wet', 'dry', 'heavy',
  'pretty', 'funny', 'simple', 'clever', 'narrow', 'gentle', 'common', 'modern',
  'important', 'difficult', 'beautiful', 'interesting', 'careful', 'quiet',
  'bright', 'dark', 'clean', 'dirty', 'full', 'empty', 'soft', 'loud',
]);const BE = new Set(['is', 'am', 'are', 'was', 'were', 'be', 'been', 'being']);
const HAVE = new Set(['have', 'has', 'had', 'having']);
const MODALS = new Set(['will', 'would', 'can', 'could', 'shall', 'should', 'may', 'might', 'must']);
const PRONOUNS = new Set(['i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them', 'this', 'that', 'these', 'those', 'who', 'which', 'what', 'someone', 'something', 'everyone', 'everything', 'nobody', 'nothing']);
const DETERMINERS = new Set(['a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'some', 'any', 'many', 'much', 'several', 'few', 'little', 'each', 'every', 'no', 'another', 'both', 'all', 'more', 'most']);
const PREPS = new Set(['in', 'on', 'at', 'to', 'for', 'with', 'by', 'from', 'of', 'about', 'under', 'over', 'after', 'before', 'during', 'without', 'between', 'into', 'through', 'across', 'near', 'behind', 'up', 'down']);
const CONJUNCTIONS = new Set(['and', 'or', 'but', 'so', 'because', 'if', 'when', 'while', 'although', 'though', 'than', 'as']);
const TIME_ADVERBS = new Set(['yesterday', 'today', 'tomorrow', 'now', 'then', 'soon', 'later', 'ago', 'always', 'often', 'never', 'sometimes', 'already', 'just', 'still', 'here', 'there', 'very', 'quite', 'too', 'also', 'again']);

const POS_LABELS = {
  noun: '名词', verb: '动词', adj: '形容词', adv: '副词', prep: '介词',
  conj: '连词', pron: '代词', det: '限定词', aux: '助动词', num: '数词',
  art: '冠词', other: '其他',
};

function parseDictPos(value) {
  const text = String(value || '').toLowerCase();
  const out = new Set();
  if (/(^|[\s/;,.])n\.?(?=$|[\s/;,.]|\d)/.test(text) || text.includes('名')) out.add('noun');
  if (/(^|[\s/;,.])v\.?(?=$|[\s/;,.]|\d)/.test(text) || text.includes('动')) out.add('verb');
  if (/adj|形/.test(text)) out.add('adj');
  if (/adv|副/.test(text)) out.add('adv');
  if (/prep|介/.test(text)) out.add('prep');
  if (/conj|连/.test(text)) out.add('conj');
  if (/pron|代/.test(text)) out.add('pron');
  if (/det|限定/.test(text)) out.add('det');
  if (/aux|助/.test(text)) out.add('aux');
  return [...out];
}

export function tokenizeSentence(text) {
  const source = String(text == null ? '' : text);
  const out = [];
  let last = 0;
  let wordIndex = 0;
  WORD_RE.lastIndex = 0;
  let match = WORD_RE.exec(source);
  while (match) {
    if (match.index > last) out.push({ text: source.slice(last, match.index), isWord: false });
    out.push({
      text: match[0],
      isWord: true,
      wordIndex,
      lower: match[0].toLowerCase().replace(/[’]/g, "'"),
    });
    wordIndex += 1;
    last = match.index + match[0].length;
    match = WORD_RE.exec(source);
  }
  if (last < source.length) out.push({ text: source.slice(last), isWord: false });
  return out;
}

function dedupe(candidates) {
  const seen = new Set();
  return candidates.filter((c) => {
    const key = `${c.lemma}|${c.pos}|${c.form}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function ruleCandidates(word) {
  const out = [];
  const add = (lemma, form, pos) => {
    if (lemma && lemma !== word) out.push({ lemma, form, pos, source: 'rule', confidence: 'low' });
  };
  if (word.endsWith('ies') && word.length > 4) {
    add(`${word.slice(0, -3)}y`, '复数', 'noun');
    add(`${word.slice(0, -3)}y`, '第三人称单数', 'verb');
  }
  if (word.endsWith('ied') && word.length > 4) add(`${word.slice(0, -3)}y`, '过去式', 'verb');
  if (word.endsWith('ing') && word.length > 5) {
    const stem = word.slice(0, -3);
    add(stem, '现在分词', 'verb');
    add(`${stem}e`, '现在分词', 'verb');
    if (/([b-df-hj-np-tv-z])\1$/.test(stem)) add(stem.slice(0, -1), '现在分词', 'verb');
    if (word.endsWith('ying')) add(`${word.slice(0, -4)}ie`, '现在分词', 'verb');
  }
  if (word.endsWith('ed') && word.length > 4) {
    const stem = word.slice(0, -2);
    add(stem, '过去式', 'verb');
    add(`${stem}e`, '过去式', 'verb');
    if (/([b-df-hj-np-tv-z])\1$/.test(stem)) add(stem.slice(0, -1), '过去式', 'verb');
  }
  if (word.endsWith('es') && word.length > 3) {
    add(word.slice(0, -2), '复数', 'noun');
    add(word.slice(0, -1), '第三人称单数', 'verb');
  } else if (word.endsWith('s') && !word.endsWith('ss') && word.length > 2) {
    add(word.slice(0, -1), '复数', 'noun');
    add(word.slice(0, -1), '第三人称单数', 'verb');
  }
  if (word.endsWith('er') && word.length > 4) {
    const stem = word.slice(0, -2);
    const stemE = `${stem}e`;
    const verified = COMPARATIVE_STEMS.has(stem) || COMPARATIVE_STEMS.has(stemE)
      || (word.endsWith('ier') && COMPARATIVE_STEMS.has(`${word.slice(0, -3)}y`))
      || (/([b-df-hj-np-tv-z])\1$/.test(stem) && COMPARATIVE_STEMS.has(stem.slice(0, -1)));
    if (!verified) return out;
    add(stem, '比较级', 'adj');
    add(stemE, '比较级', 'adj');
    if (word.endsWith('ier')) add(`${word.slice(0, -3)}y`, '比较级', 'adj');
    if (/([b-df-hj-np-tv-z])\1$/.test(stem)) add(stem.slice(0, -1), '比较级', 'adj');
  }
  if (word.endsWith('est') && word.length > 5) {
    const stem = word.slice(0, -3);
    const stemE = `${stem}e`;
    const verified = COMPARATIVE_STEMS.has(stem) || COMPARATIVE_STEMS.has(stemE)
      || (word.endsWith('iest') && COMPARATIVE_STEMS.has(`${word.slice(0, -4)}y`))
      || (/([b-df-hj-np-tv-z])\1$/.test(stem) && COMPARATIVE_STEMS.has(stem.slice(0, -1)));
    if (!verified) return out;
    add(stem, '最高级', 'adj');
    add(stemE, '最高级', 'adj');
    if (word.endsWith('iest')) add(`${word.slice(0, -4)}y`, '最高级', 'adj');
    if (/([b-df-hj-np-tv-z])\1$/.test(stem)) add(stem.slice(0, -1), '最高级', 'adj');
  }
  return out;
}

export function getLemmaCandidates(word) {
  const lower = String(word || '').toLowerCase().replace(/[’]/g, "'");
  if (!lower) return [];
  const irregular = (FORM_INDEX.get(lower) || []).map((c) => ({ ...c }));
  return dedupe([...irregular, ...ruleCandidates(lower)]);
}

function wordAt(tokens, wordIndex) {
  return tokens.find((t) => t.isWord && t.wordIndex === wordIndex) || null;
}

function neighbouringWords(tokens) {
  const words = tokens.filter((t) => t.isWord);
  return words;
}

function detectPos({ tokens, wordIndex, token, dictEntry, candidates }) {
  const words = neighbouringWords(tokens);
  const index = words.findIndex((w) => w.wordIndex === wordIndex);
  const current = words[index];
  const prev = index > 0 ? words[index - 1].lower : '';
  const next = index >= 0 && index + 1 < words.length ? words[index + 1].lower : '';
  const dictPos = parseDictPos(dictEntry?.pos);
  const hasVerb = candidates.some((c) => c.pos === 'verb');
  const hasNoun = candidates.some((c) => c.pos === 'noun');
  const hasAdj = candidates.some((c) => c.pos === 'adj');
  const lower = current?.lower || String(token || '').toLowerCase();

  if (AUX.has(lower)) return { pos: 'aux', label: POS_LABELS.aux, confidence: 'high' };
  if (CONJUNCTIONS.has(lower)) return { pos: 'conj', label: POS_LABELS.conj, confidence: 'high' };
  if (DETERMINERS.has(lower)) return { pos: 'det', label: POS_LABELS.det, confidence: 'high' };
  if (PRONOUNS.has(lower)) return { pos: 'pron', label: POS_LABELS.pron, confidence: 'high' };
  if (PREPS.has(lower)) return { pos: 'prep', label: POS_LABELS.prep, confidence: 'high' };
  if (TIME_ADVERBS.has(lower) || (lower.endsWith('ly') && !dictPos.includes('adj'))) {
    return { pos: 'adv', label: POS_LABELS.adv, confidence: 'high' };
  }
  if (BE.has(prev) && lower.endsWith('ing')) return { pos: 'verb', label: POS_LABELS.verb, confidence: 'high' };
  if (HAVE.has(prev) && candidates.some((c) => c.form === '过去分词')) return { pos: 'verb', label: POS_LABELS.verb, confidence: 'high' };
  if (MODALS.has(prev)) return { pos: 'verb', label: POS_LABELS.verb, confidence: 'high' };
  if (prev === 'to' && (hasVerb || dictPos.includes('verb'))) return { pos: 'verb', label: POS_LABELS.verb, confidence: 'high' };
  if (hasVerb && candidates.some((c) => c.pos === 'verb' && ['过去式', '过去分词', '第三人称单数'].includes(c.form))) {
    if (index === 0 || PRONOUNS.has(words[index - 1]?.lower) || dictPos.includes('verb')) {
      return { pos: 'verb', label: POS_LABELS.verb, confidence: 'high' };
    }
  }
  if (hasNoun && (DETERMINERS.has(prev) || /^\d+$/.test(prev))) {
    return { pos: 'noun', label: POS_LABELS.noun, confidence: 'high' };
  }
  if (hasAdj && next && (dictPos.includes('noun') || hasNoun)) {
    return { pos: 'adj', label: POS_LABELS.adj, confidence: 'medium' };
  }
  if (BE.has(prev) && hasAdj) return { pos: 'adj', label: POS_LABELS.adj, confidence: 'high' };
  if (BE.has(prev) && hasNoun) return { pos: 'noun', label: POS_LABELS.noun, confidence: 'medium' };
  if (PREPS.has(prev) && hasNoun) return { pos: 'noun', label: POS_LABELS.noun, confidence: 'medium' };
  if (hasVerb) return { pos: 'verb', label: POS_LABELS.verb, confidence: 'medium' };
  if (hasNoun) return { pos: 'noun', label: POS_LABELS.noun, confidence: 'medium' };
  if (hasAdj) return { pos: 'adj', label: POS_LABELS.adj, confidence: 'medium' };
  if (dictPos.length) {
    const first = dictPos[0];
    return { pos: first, label: POS_LABELS[first] || first, confidence: 'low' };
  }
  if (lower.endsWith('ing')) return { pos: 'verb', label: POS_LABELS.verb, confidence: 'low' };
  return { pos: 'other', label: POS_LABELS.other, confidence: 'low' };
}

function scoreCandidate(candidate, posInfo, directEntry, directLower) {
  let score = 0;
  if (candidate.source === 'irregular') score += 3;
  if (candidate.pos === posInfo.pos) score += 5;
  if (candidate.lemma === directLower && directEntry) score += 1;
  if (candidate.source === 'rule') score += 1;
  return score;
}

export function selectLemma({ token, wordIndex, sentence, directEntry = null, entries = {} }) {
  const tokens = tokenizeSentence(sentence);
  const tokenInfo = tokens.find((t) => t.isWord && t.wordIndex === wordIndex);
  const lower = (tokenInfo?.lower || String(token || '').toLowerCase()).replace(/[’]/g, "'");
  const candidates = getLemmaCandidates(lower);
  if (directEntry) {
    candidates.push({ lemma: lower, form: '当前词形', pos: null, source: 'direct', confidence: 'low' });
  }
  const posInfo = detectPos({ tokens, wordIndex, token: lower, dictEntry: directEntry, candidates });
  const withEntry = candidates.filter((c) => entries[c.lemma]);
  const pool = withEntry.length ? withEntry : candidates;
  const ranked = pool
    .map((c) => ({ ...c, score: scoreCandidate(c, posInfo, directEntry, lower) }))
    .sort((a, b) => b.score - a.score);
  const chosen = ranked[0] || null;
  const ambiguous = ranked.filter((c) => c.score === chosen?.score && c.lemma !== chosen?.lemma && c.source !== 'direct').map((c) => c.lemma);
  const entry = chosen ? (entries[chosen.lemma] || (chosen.lemma === lower ? directEntry : null)) : directEntry;
  const reliable = !!(chosen && (chosen.source === 'irregular' || entry));
  return {
    tokens,
    tokenInfo,
    lower,
    candidates: ranked,
    chosen,
    entry,
    ambiguous,
    posInfo,
    lemma: reliable && chosen ? chosen.lemma : lower,
    lemmaKnown: !!(reliable && chosen),
    formLabel: chosen?.form || '',
  };
}

function formsFor(lemma, token, formLabel) {
  const lower = lemma.toLowerCase();
  const verb = VERB_FORMS.get(lower);
  if (verb) {
    if (formLabel === '现在分词' || formLabel === '第三人称单数') {
      return `${verb.base} → ${token}`;
    }
    return `${verb.base} → ${verb.past} → ${verb.pp}`;
  }
  const plural = NOUN_FORMS.get(lower);
  if (plural) return `${lower} → ${plural}`;
  const adj = ADJ_FORMS.get(lower);
  if (adj) return `${lower} → ${adj.comp} → ${adj.sup}`;
  if (formLabel && token && lower !== token) return `${lower} → ${token}`;
  return token || lower;
}

function findMainVerb(tokens, analysisByIndex) {
  const words = tokens.filter((t) => t.isWord);
  return words.find((w) => {
    const info = analysisByIndex.get(w.wordIndex);
    return info?.pos === 'verb' && !AUX.has(w.lower);
  }) || null;
}

function roleFor({ words, index, pos, tokens, mainVerb }) {
  const current = words[index];
  const prev = index > 0 ? words[index - 1].lower : '';
  const next = index + 1 < words.length ? words[index + 1].lower : '';
  if (pos === 'det') return next ? `限定词，修饰 ${words[index + 1].text}` : '限定词作用';
  if (pos === 'conj') return '连词，连接句子成分';
  if (pos === 'prep') return '介词，引导介词短语';
  if (pos === 'aux') return '助动词，和后面的动词共同构成谓语';
  if (pos === 'adv') return '状语，修饰动作或状态';
  if (pos === 'verb') {
    if (prev && AUX.has(prev)) return `与 ${words[index - 1].text} 共同构成谓语`;
    if (mainVerb && current.wordIndex === mainVerb.wordIndex) return '谓语';
    return '动词，作谓语或谓语的一部分';
  }
  if (pos === 'adj') {
    if (BE.has(prev)) return '表语';
    if (next) return `定语，修饰后面的 ${words[index + 1].text}`;
    return '形容词，具体成分需结合完整结构判断';
  }
  if (pos === 'noun' || pos === 'pron') {
    if (PREPS.has(prev)) return '介词宾语';
    if (mainVerb && current.wordIndex < mainVerb.wordIndex) return '主语';
    if (mainVerb && current.wordIndex > mainVerb.wordIndex) {
      if (BE.has(words[Math.max(0, index - 1)]?.lower)) return '表语';
      return '宾语';
    }
    if (BE.has(prev)) return '表语';
    return '名词或代词，具体成分需结合完整结构判断';
  }
  return '暂无法可靠判断';
}

function subjectObject(tokens, mainVerb, analysisByIndex) {
  const words = tokens.filter((t) => t.isWord);
  if (!mainVerb) return { subject: '', object: '', time: '' };
  const verbIndex = words.findIndex((w) => w.wordIndex === mainVerb.wordIndex);
  const subjectWords = words.slice(0, verbIndex).filter((w) => !AUX.has(w.lower));
  const subject = subjectWords.map((w) => w.text).join(' ');
  let objectWords = [];
  for (let i = verbIndex + 1; i < words.length; i += 1) {
    const info = analysisByIndex.get(words[i].wordIndex);
    if (info?.pos === 'adv' || info?.pos === 'prep') break;
    objectWords.push(words[i].text);
  }
  let object = objectWords.join(' ');
  if (AUX.has(words[verbIndex - 1]?.lower)) {
    const beIndex = verbIndex - 1;
    const after = words.slice(beIndex + 1).filter((w) => !AUX.has(w.lower));
    if (!after.length) object = '';
  }
  const time = words.slice(verbIndex + 1).filter((w) => TIME_ADVERBS.has(w.lower)).map((w) => w.text).join(' ');
  return { subject, object, time };
}

function tenseFor(tokens, mainVerb, analysisByIndex) {
  const words = tokens.filter((t) => t.isWord);
  const lowers = words.map((w) => w.lower);
  if (lowers.some((w, i) => ['is', 'am', 'are'].includes(w) && lowers[i + 1]?.endsWith('ing'))) return '现在进行时';
  if (lowers.some((w, i) => ['was', 'were'].includes(w) && lowers[i + 1]?.endsWith('ing'))) return '过去进行时';
  if (lowers.some((w, i) => HAVE.has(w) && analysisByIndex.get(words[i + 1]?.wordIndex)?.formLabel === '过去分词')) return '完成时';
  if (lowers.includes('will')) return '一般将来时';
  const mainInfo = mainVerb ? analysisByIndex.get(mainVerb.wordIndex) : null;
  if (mainInfo?.formLabel === '过去式') return '一般过去时';
  return '一般现在时';
}

function formNote(token, lemma, formLabel) {
  if (!lemma || lemma === token || formLabel === '原形' || formLabel === '当前词形' || formLabel === '单数') return '';
  return `${token} 是 ${lemma} 的${formLabel}`;
}

function contextMeaning(entry, formLabel, posInfo) {
  if (!entry?.meaning) return '词典暂未收录该词条，无法提供可靠中文释义。';
  const base = entry.meaning;
  const suffix = {
    过去式: '（过去式，表示过去发生）',
    过去分词: '（过去分词，常与助动词构成完成时或被动语态）',
    现在分词: '（现在分词，表示正在进行或与助动词构成进行时）',
    第三人称单数: '（第三人称单数形式）',
    复数: '（复数，表示多个）',
    比较级: '（比较级）',
    最高级: '（最高级）',
  }[formLabel] || '';
  const prefix = posInfo.confidence === 'low' ? '结合上下文推测：' : '';
  return `${prefix}${base}${suffix}`;
}

export function resolveWord({ token, wordIndex, sentence, directEntry = null, entries = {} }) {
  const resolved = selectLemma({ token, wordIndex, sentence, directEntry, entries });
  const { tokens, lower, lemma, lemmaKnown, chosen, entry, posInfo, formLabel } = resolved;
  const words = tokens.filter((t) => t.isWord);
  const index = words.findIndex((w) => w.wordIndex === wordIndex);
  const analysisByIndex = new Map();
  for (const w of words) {
    if (w.wordIndex === wordIndex) {
      analysisByIndex.set(w.wordIndex, { pos: posInfo.pos, formLabel });
    } else {
      const info = detectPos({ tokens, wordIndex: w.wordIndex, token: w.lower, dictEntry: null, candidates: getLemmaCandidates(w.lower) });
      analysisByIndex.set(w.wordIndex, { pos: info.pos, formLabel: '' });
    }
  }
  const mainVerb = findMainVerb(tokens, analysisByIndex);
  const role = roleFor({ words, index, pos: posInfo.pos, tokens, mainVerb });
  const { subject, object, time } = subjectObject(tokens, mainVerb, analysisByIndex);
  const tense = tenseFor(tokens, mainVerb, analysisByIndex);
  const note = formNote(lower, lemma, formLabel);
  const posLabel = posInfo.label;
  const context = contextMeaning(entry, formLabel, posInfo);
  const prevLower = words[index - 1]?.lower || '';
  const usageParts = [];
  if (note) usageParts.push(`${note}。`);
  if (posInfo.pos === 'verb' && formLabel === '过去式') {
    usageParts.push('本句使用一般过去时，因此使用过去式。');
  }
  if (formLabel === '现在分词' && BE.has(prevLower)) {
    usageParts.push('本句使用现在进行时，结构为 be + 现在分词，因此使用现在分词。');
  }
  if (formLabel === '复数') usageParts.push('这里表示多个，因此使用复数形式。');
  if (formLabel === '比较级') usageParts.push('这里用于比较，因此使用比较级。');
  usageParts.push(`${lower} 在句子中作${role}。`);
  if (subject) usageParts.push(`主语是 ${subject}。`);
  if (object) usageParts.push(`宾语是 ${object}。`);
  if (time) usageParts.push(`${time} 表示时间。`);
  if (tense) usageParts.push(`句子时态：${tense}。`);
  const usage = usageParts.join('');
  return {
    token,
    lower,
    lemma,
    lemmaKnown,
    ambiguous: resolved.ambiguous,
    entry,
    phonetic: entry?.phonetic || '',
    dictMeaning: entry?.meaning || '',
    dictPos: entry?.pos || '',
    pos: posInfo.pos,
    posLabel,
    posConfidence: posInfo.confidence,
    formLabel,
    forms: formsFor(lemma, lower, formLabel),
    contextMeaning: context,
    role,
    subject,
    object,
    time,
    tense,
    usage,
    sentence,
    analysisByIndex,
    tokens,
  };
}

export function tokensToHtmlSegments(sentence) {
  return tokenizeSentence(sentence);
}
