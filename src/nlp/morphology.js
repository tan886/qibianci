/**
 * 英语词形模块：原型由 NLP 模型给出，本模块只负责：
 * 1) 判断当前词形（过去式/过去分词/复数/比较级等）；
 * 2) 生成展示用的词形变化链。
 * 不负责用后缀规则猜测原型；规则候选只作为 NLP 原型缺失时的兜底，并由调用方用词典验证。
 */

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
  ['get', 'got', 'got/gotten', 'getting', 'gets'],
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
  ['fall', 'fell', 'fallen', 'falling', 'falls'],
  ['fly', 'flew', 'flown', 'flying', 'flies'],
  ['forget', 'forgot', 'forgotten', 'forgetting', 'forgets'],
  ['grow', 'grew', 'grown', 'growing', 'grows'],
  ['hear', 'heard', 'heard', 'hearing', 'hears'],
  ['hold', 'held', 'held', 'holding', 'holds'],
  ['ride', 'rode', 'ridden', 'riding', 'rides'],
  ['rise', 'rose', 'risen', 'rising', 'rises'],
  ['drive', 'drove', 'driven', 'driving', 'drives'],
  ['draw', 'drew', 'drawn', 'drawing', 'draws'],
  ['throw', 'threw', 'thrown', 'throwing', 'throws'],
  ['put', 'put', 'put', 'putting', 'puts'],
  ['cut', 'cut', 'cut', 'cutting', 'cuts'],
  ['let', 'let', 'let', 'letting', 'lets'],
  ['set', 'set', 'set', 'setting', 'sets'],
  ['hit', 'hit', 'hit', 'hitting', 'hits'],
  ['hurt', 'hurt', 'hurt', 'hurting', 'hurts'],
  ['cost', 'cost', 'cost', 'costing', 'costs'],
  ['shut', 'shut', 'shut', 'shutting', 'shuts'],
  ['spread', 'spread', 'spread', 'spreading', 'spreads'],
  ['mean', 'meant', 'meant', 'meaning', 'means'],
  ['lead', 'led', 'led', 'leading', 'leads'],
  ['feed', 'fed', 'fed', 'feeding', 'feeds'],
  ['seek', 'sought', 'sought', 'seeking', 'seeks'],
];

const IRREGULAR_NOUNS = [
  ['child', 'children'], ['man', 'men'], ['woman', 'women'],
  ['mouse', 'mice'], ['goose', 'geese'], ['foot', 'feet'],
  ['tooth', 'teeth'], ['person', 'people'], ['leaf', 'leaves'],
  ['life', 'lives'], ['wife', 'wives'], ['knife', 'knives'],
  ['half', 'halves'], ['shelf', 'shelves'], ['wolf', 'wolves'],
  ['analysis', 'analyses'], ['crisis', 'crises'], ['thesis', 'theses'],
  ['datum', 'data'], ['medium', 'media'], ['phenomenon', 'phenomena'],
  ['criterion', 'criteria'], ['cactus', 'cacti'], ['fungus', 'fungi'],
];

const IRREGULAR_ADJECTIVES = [
  ['good', 'better', 'best', 'adj'],
  ['well', 'better', 'best', 'adv'],
  ['bad', 'worse', 'worst', 'adj'],
  ['badly', 'worse', 'worst', 'adv'],
  ['far', 'farther/further', 'farthest/furthest', 'adj'],
  ['little', 'less', 'least', 'adj'],
  ['many', 'more', 'most', 'adj'],
  ['much', 'more', 'most', 'adj'],
  ['old', 'older/elder', 'oldest/eldest', 'adj'],
];

const COMPARATIVE_BASES = new Set([
  'fast', 'hard', 'high', 'low', 'long', 'short', 'old', 'young', 'tall', 'small',
  'large', 'big', 'hot', 'cold', 'warm', 'cool', 'easy', 'happy', 'busy', 'early',
  'late', 'quick', 'slow', 'strong', 'weak', 'rich', 'poor', 'cheap', 'safe',
  'nice', 'fine', 'close', 'deep', 'wide', 'thin', 'fat', 'wet', 'dry', 'heavy',
  'pretty', 'funny', 'simple', 'clever', 'narrow', 'gentle', 'common', 'modern',
  'important', 'difficult', 'beautiful', 'interesting', 'careful', 'quiet',
  'bright', 'dark', 'clean', 'dirty', 'full', 'empty', 'soft', 'loud',
]);

const VERB_FORMS = new Map();
for (const [base, past, pp, ing, third] of IRREGULAR_VERBS) {
  if (!VERB_FORMS.has(base)) VERB_FORMS.set(base, { base, past, pp, ing, third });
}
const NOUN_FORMS = new Map(IRREGULAR_NOUNS);
const ADJ_FORMS = new Map();
for (const [base, comp, sup, pos] of IRREGULAR_ADJECTIVES) {
  if (!ADJ_FORMS.has(base)) ADJ_FORMS.set(base, { base, comp, sup, pos, alternatives: [] });
  else ADJ_FORMS.get(base).alternatives.push({ comp, sup, pos });
}

const FORM_LABELS = {
  base: '原形',
  third: '第三人称单数',
  past: '过去式',
  pp: '过去分词',
  ing: '现在分词',
  singular: '单数',
  plural: '复数',
  positive: '原级',
  comparative: '比较级',
  superlative: '最高级',
  current: '当前词形',
};

export function formLabelOf(key) {
  return FORM_LABELS[key] || '当前词形';
}

function isVowel(ch) {
  return 'aeiou'.includes(ch);
}

function endsCVC(word) {
  const w = String(word || '').toLowerCase();
  if (w.length < 3) return false;
  const a = w.at(-3);
  const b = w.at(-2);
  const c = w.at(-1);
  if (!a || !b || !c) return false;
  return !isVowel(a) && isVowel(b) && !isVowel(c) && !'wxy'.includes(c);
}

export function pluralOf(word) {
  const w = String(word || '').toLowerCase();
  if (NOUN_FORMS.has(w)) return NOUN_FORMS.get(w);
  if (/(s|x|z|ch|sh)$/.test(w)) return `${w}es`;
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ies`;
  return `${w}s`;
}

export function baseFromPlural(word) {
  const w = String(word || '').toLowerCase();
  for (const [base, plural] of NOUN_FORMS) if (plural === w) return base;
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('ves') && w.length > 4) return `${w.slice(0, -3)}f`;
  if (/(ches|shes|xes|zes|ses)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 2) return w.slice(0, -1);
  return '';
}

export function thirdOf(word) {
  const w = String(word || '').toLowerCase();
  const forms = VERB_FORMS.get(w);
  if (forms) return forms.third;
  return pluralOf(w);
}

export function pastOf(word) {
  const w = String(word || '').toLowerCase();
  const forms = VERB_FORMS.get(w);
  if (forms) return forms.past;
  if (w.endsWith('e')) return `${w}d`;
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ied`;
  if (endsCVC(w)) return `${w}${w.at(-1)}ed`;
  return `${w}ed`;
}

export function ppOf(word) {
  const w = String(word || '').toLowerCase();
  const forms = VERB_FORMS.get(w);
  if (forms) return forms.pp;
  return pastOf(w);
}

export function ingOf(word) {
  const w = String(word || '').toLowerCase();
  const forms = VERB_FORMS.get(w);
  if (forms) return forms.ing;
  if (w.endsWith('ie')) return `${w.slice(0, -2)}ying`;
  if (w.endsWith('e') && !/(ee|ye|oe)$/.test(w)) return `${w.slice(0, -1)}ing`;
  if (endsCVC(w)) return `${w}${w.at(-1)}ing`;
  return `${w}ing`;
}

export function comparativeOf(word) {
  const w = String(word || '').toLowerCase();
  const irr = ADJ_FORMS.get(w);
  if (irr) return irr.comp;
  if (w.length > 7 && !endsCVC(w)) return `more ${w}`;
  if (w.endsWith('y')) return `${w.slice(0, -1)}ier`;
  if (w.endsWith('e')) return `${w}r`;
  if (endsCVC(w)) return `${w}${w.at(-1)}er`;
  return `${w}er`;
}

export function superlativeOf(word) {
  const w = String(word || '').toLowerCase();
  const irr = ADJ_FORMS.get(w);
  if (irr) return irr.sup;
  if (w.length > 7 && !endsCVC(w)) return `most ${w}`;
  if (w.endsWith('y')) return `${w.slice(0, -1)}iest`;
  if (w.endsWith('e')) return `${w}st`;
  if (endsCVC(w)) return `${w}${w.at(-1)}est`;
  return `${w}est`;
}

export function verbForms(base) {
  const b = String(base || '').toLowerCase();
  return {
    base: b,
    third: thirdOf(b),
    past: pastOf(b),
    pp: ppOf(b),
    ing: ingOf(b),
  };
}

export function nounForms(base) {
  const b = String(base || '').toLowerCase();
  return { base: b, plural: pluralOf(b) };
}

export function adjectiveForms(base) {
  const b = String(base || '').toLowerCase();
  return { base: b, comparative: comparativeOf(b), superlative: superlativeOf(b) };
}

function splitForms(value) {
  return String(value || '').split('/').filter(Boolean);
}

/** 展示用词形链；词性不适用时返回空字符串，不硬凑。 */
export function formsLine(lemma, pos) {
  const b = String(lemma || '').toLowerCase();
  if (!b) return '';
  if (pos === 'verb' || pos === 'aux') {
    const f = verbForms(b);
    return `${f.base} → ${f.third} → ${f.past} → ${f.pp} → ${f.ing}`;
  }
  if (pos === 'noun' || pos === 'prop') {
    const f = nounForms(b);
    return `${f.base} → ${f.plural}`;
  }
  if (pos === 'adj' || pos === 'adv') {
    const f = adjectiveForms(b);
    return `${f.base} → ${f.comparative} → ${f.superlative}`;
  }
  return '';
}

/**
 * 判断当前词形。只使用 NLP 原型 + 已知词形表 + 受控规则；
 * 调用方传入 auxBefore（前面的助动词）区分过去式/过去分词。
 */
export function detectForm(token, lemma, pos, { auxBefore = [] } = {}) {
  const t = String(token || '').toLowerCase();
  const l = String(lemma || '').toLowerCase();
  if (!t) return { form: 'current', label: FORM_LABELS.current };
  if (!l || t === l) {
    if (pos === 'noun' || pos === 'prop') return { form: 'singular', label: FORM_LABELS.singular };
    if (pos === 'adj' || pos === 'adv') return { form: 'positive', label: FORM_LABELS.positive };
    if (pos === 'verb' || pos === 'aux') return { form: 'base', label: FORM_LABELS.base };
    return { form: 'current', label: FORM_LABELS.current };
  }
  if (pos === 'verb' || pos === 'aux') {
    const f = verbForms(l);
    const aux = auxBefore.map((x) => String(x || '').toLowerCase());
    if (splitForms(f.ing).includes(t)) return { form: 'ing', label: FORM_LABELS.ing };
    if (splitForms(f.third).includes(t)) return { form: 'third', label: FORM_LABELS.third };
    if (splitForms(f.past).includes(t) || splitForms(f.pp).includes(t)) {
      const perfect = aux.some((a) => ['have', 'has', 'had', 'having'].includes(a));
      const passive = aux.some((a) => ['be', 'is', 'am', 'are', 'was', 'were', 'been', 'being'].includes(a));
      if (perfect || passive) return { form: 'pp', label: FORM_LABELS.pp };
      return { form: 'past', label: FORM_LABELS.past };
    }
    return { form: 'current', label: FORM_LABELS.current };
  }
  if (pos === 'noun' || pos === 'prop') {
    const f = nounForms(l);
    if (splitForms(f.plural).includes(t)) return { form: 'plural', label: FORM_LABELS.plural };
    return { form: 'current', label: FORM_LABELS.current };
  }
  if (pos === 'adj' || pos === 'adv') {
    const f = adjectiveForms(l);
    if (splitForms(f.comparative).includes(t)) return { form: 'comparative', label: FORM_LABELS.comparative };
    if (splitForms(f.superlative).includes(t)) return { form: 'superlative', label: FORM_LABELS.superlative };
    return { form: 'current', label: FORM_LABELS.current };
  }
  return { form: 'current', label: FORM_LABELS.current };
}

/** 比较级/最高级原型兜底：只在受控常用词表和已知不规则表里查，不裸删后缀。 */
export function lemmaForDegree(word) {
  const w = String(word || '').toLowerCase();
  for (const [base, forms] of ADJ_FORMS) {
    if (splitForms(forms.comp).includes(w) || splitForms(forms.sup).includes(w)) return base;
    for (const alt of forms.alternatives) {
      if (splitForms(alt.comp).includes(w) || splitForms(alt.sup).includes(w)) return base;
    }
  }
  if (w.endsWith('er') && w.length > 3) {
    const cand = w.slice(0, -2);
    if (COMPARATIVE_BASES.has(cand)) return cand;
    const candE = w.slice(0, -1);
    if (COMPARATIVE_BASES.has(candE)) return candE;
    if (w.endsWith('ier')) {
      const y = `${w.slice(0, -3)}y`;
      if (COMPARATIVE_BASES.has(y)) return y;
    }
    if (/([b-df-hj-np-tv-z])\1(er)$/.test(w)) {
      const doubled = w.slice(0, -3);
      if (COMPARATIVE_BASES.has(doubled)) return doubled;
    }
  }
  if (w.endsWith('est') && w.length > 4) {
    const cand = w.slice(0, -3);
    if (COMPARATIVE_BASES.has(cand)) return cand;
    const candE = w.slice(0, -2);
    if (COMPARATIVE_BASES.has(candE)) return candE;
    if (w.endsWith('iest')) {
      const y = `${w.slice(0, -4)}y`;
      if (COMPARATIVE_BASES.has(y)) return y;
    }
    if (/([b-df-hj-np-tv-z])\1(est)$/.test(w)) {
      const doubled = w.slice(0, -4);
      if (COMPARATIVE_BASES.has(doubled)) return doubled;
    }
  }
  return '';
}

/** -ing 原型兜底：返回候选，是否可信由调用方结合词典/已知动词表判断。 */
export function lemmaCandidatesForIng(word) {
  const w = String(word || '').toLowerCase();
  if (!w.endsWith('ing') || w.length < 5) return [];
  const out = [];
  for (const [base, forms] of VERB_FORMS) {
    if (forms.ing === w) out.push(base);
  }
  const stem = w.slice(0, -3);
  out.push(stem, `${stem}e`);
  if (/([b-df-hj-np-tv-z])\1$/.test(stem)) out.push(stem.slice(0, -1));
  if (w.endsWith('ying')) out.push(`${w.slice(0, -4)}ie`);
  return [...new Set(out.filter(Boolean))];
}

export function isKnownVerb(word) {
  return VERB_FORMS.has(String(word || '').toLowerCase());
}

export function isComparativeBase(word) {
  return COMPARATIVE_BASES.has(String(word || '').toLowerCase());
}

export function lemmaIsRegularVerb(lemma) {
  const l = String(lemma || '').toLowerCase();
  return /^[a-z]+$/.test(l) && l.length > 1 && !VERB_FORMS.has(l);
}
