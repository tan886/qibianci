/**
 * 规则句法分析器：在 winkNLP 的词性/原型之上做浅层结构分析。
 * 明确边界：这不是统计依存句法分析器，复杂从句会给出保守结果和置信度提示。
 */

import { detectForm, isKnownVerb } from './morphology.js';

const DITRANSITIVE = new Set([
  'give', 'bring', 'send', 'show', 'tell', 'teach', 'pass', 'offer', 'buy',
  'pay', 'lend', 'promise', 'hand', 'throw', 'write', 'read', 'cook', 'get',
  'award', 'owe', 'wish', 'cost', 'leave', 'make',
]);

const COMPLEX_OBJECT = new Set([
  'tell', 'ask', 'want', 'advise', 'allow', 'expect', 'help', 'remind', 'force',
  'teach', 'invite', 'encourage', 'order', 'warn', 'persuade', 'cause', 'enable',
  'make', 'let', 'have', 'see', 'watch', 'hear', 'feel', 'find', 'keep', 'call',
  'name', 'elect', 'consider',
]);

// 这些动词后的名词是宾语，不是“间接宾语”
const CAUSATIVE_PERCEPTION = new Set([
  'make', 'let', 'have', 'see', 'watch', 'hear', 'feel', 'find', 'keep', 'call',
  'name', 'elect', 'consider',
]);

const LINKING = new Set([
  'be', 'become', 'seem', 'look', 'feel', 'sound', 'smell', 'taste', 'stay',
  'remain', 'grow', 'turn', 'get', 'appear',
]);

const RELATIVE_PRONOUNS = new Set(['who', 'whom', 'whose', 'which', 'that']);
const OBJECT_CLAUSE_MARKERS = new Set(['that', 'if', 'whether', 'wether']);
const OBJECT_CLAUSE_VERBS = new Set([
  'think', 'know', 'say', 'tell', 'believe', 'wonder', 'ask', 'hope', 'feel',
  'decide', 'remember', 'forget', 'find', 'show', 'mean', 'see', 'guess',
  'suppose', 'imagine', 'realize', 'realise', 'explain', 'suggest', 'doubt',
]);
const SUBORDINATORS = new Set([
  'because', 'if', 'when', 'while', 'although', 'though', 'after', 'before',
  'since', 'until', 'unless', 'as', 'whereas', 'whether', 'once', 'whenever',
  'wherever', 'if', 'even',
]);
const TIME_NOUNS = new Set(['day', 'week', 'month', 'year', 'morning', 'afternoon', 'evening', 'night', 'time', 'times']);
const TIME_WORDS = new Set(['yesterday', 'today', 'tomorrow', 'tonight', 'now', 'then', 'ago', 'later', 'soon']);
const DET_TIME = new Set(['every', 'each', 'this', 'that', 'last', 'next', 'some', 'all']);
const AUX_SET = new Set(['be', 'is', 'am', 'are', 'was', 'were', 'been', 'being', 'have', 'has', 'had', 'having', 'do', 'does', 'did', 'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must']);
const BE_SET = new Set(['be', 'is', 'am', 'are', 'was', 'were', 'been', 'being']);
const HAVE_SET = new Set(['have', 'has', 'had', 'having']);

const PATTERN_LABELS = {
  SV: '主谓结构',
  SVC: '主系表结构',
  SVO: '主谓宾结构',
  SVOO: '主谓双宾结构',
  SVOC: '主谓宾补结构',
  PASSIVE: '主谓结构（被动语态）',
  THERE: '存现句',
  UNKNOWN: '暂无法判断结构',
};

const CLAUSE_LABELS = {
  relative: '定语从句',
  object: '宾语从句',
  adverbial: '状语从句',
};

function inSpan(index, span) {
  return span && index >= span.start && index <= span.end;
}

function textOf(sentence, words, start, end) {
  if (start > end || !words[start] || !words[end]) return '';
  return sentence.slice(words[start].start, words[end].end);
}

function isNominal(pos) {
  return pos === 'noun' || pos === 'prop' || pos === 'pron' || pos === 'num';
}

function readNP(words, i, end) {
  if (i > end) return null;
  if (TIME_WORDS.has(words[i].lower)) return null;
  const start = i;
  let cursor = i;
  while (cursor <= end && ['det', 'adj', 'num'].includes(words[cursor].pos)) cursor += 1;
  if (cursor <= end && isNominal(words[cursor].pos)) {
    let head = cursor;
    cursor += 1;
    while (cursor <= end && words[cursor].pos === 'noun' && !TIME_WORDS.has(words[cursor].lower)) {
      head = cursor;
      cursor += 1;
    }
    // 并列名词短语：books and pens
    if (cursor + 1 <= end && words[cursor].pos === 'conj') {
      const second = readNP(words, cursor + 1, end);
      if (second) {
        cursor = second.end + 1;
        head = second.headIndex;
      }
    }
    return { start, end: cursor - 1, headIndex: head, type: 'np' };
  }
  return null;
}

function readPP(words, i, end) {
  if (i > end || words[i].pos !== 'prep') return null;
  const np = readNP(words, i + 1, end);
  if (!np) return { start: i, end: i, prepIndex: i, np: null, type: 'pp' };
  return { start: i, end: np.end, prepIndex: i, np, type: 'pp' };
}

function isTimeNP(words, np) {
  if (!np) return false;
  for (let i = np.start; i <= np.end; i += 1) {
    const w = words[i];
    if (DET_TIME.has(w.lower) && words.slice(i + 1, np.end + 1).some((x) => TIME_NOUNS.has(x.lower))) return true;
  }
  return false;
}

function findRelativeClause(words) {
  for (let i = 1; i < words.length - 1; i += 1) {
    const w = words[i];
    if (!RELATIVE_PRONOUNS.has(w.lower)) continue;
    const prev = words[i - 1];
    if (!['noun', 'prop'].includes(prev.pos)) continue;
    let hasPredicate = false;
    for (let j = i + 1; j <= Math.min(i + 4, words.length - 1); j += 1) {
      if (words[j].pos === 'verb' || words[j].pos === 'aux') { hasPredicate = true; break; }
    }
    if (!hasPredicate) continue;
    let end = words.length - 1;
    for (let j = i + 2; j < words.length - 1; j += 1) {
      const cur = words[j];
      if (!(cur.pos === 'aux' || cur.pos === 'verb')) continue;
      const next = words[j + 1];
      if (!['det', 'pron', 'noun', 'prop', 'adj', 'num'].includes(next.pos)) continue;
      if (words[j - 1].pos === 'aux' || words[j - 1].pos === 'verb') continue;
      end = j - 1;
      break;
    }
    return { type: 'relative', label: CLAUSE_LABELS.relative, start: i, end, pronounIndex: i, antecedentIndex: i - 1 };
  }
  return null;
}

function findObjectClause(words, relative) {
  for (let i = 1; i < words.length - 1; i += 1) {
    if (!OBJECT_CLAUSE_MARKERS.has(words[i].lower)) continue;
    if (inSpan(i, relative)) continue;
    const prev = words[i - 1];
    if (prev.pos !== 'verb') continue;
    if (!OBJECT_CLAUSE_VERBS.has(prev.lemma) && !OBJECT_CLAUSE_VERBS.has(prev.lower)) continue;
    let end = words.length - 1;
    return { type: 'object', label: CLAUSE_LABELS.object, start: i, end, markerIndex: i, verbIndex: i - 1 };
  }
  return null;
}

function findAdverbialClause(words, sentence, relative, objectClause) {
  for (let i = 0; i < words.length - 1; i += 1) {
    const w = words[i];
    if (w.pos !== 'sconj' && !SUBORDINATORS.has(w.lower)) continue;
    if (inSpan(i, relative) || inSpan(i, objectClause)) continue;
    // 避免把比较 than 当作从句
    if (w.lower === 'than') continue;
    let end = words.length - 1;
    let mainStart = 0;
    let mainEnd = null;
    if (i === 0) {
      // 句首状语从句：到逗号为止
      let commaIndex = -1;
      for (let j = 0; j < words.length - 1; j += 1) {
        const between = sentence.slice(words[j].end, words[j + 1].start);
        if (between.includes(',')) { commaIndex = j; break; }
      }
      if (commaIndex >= 0) {
        end = commaIndex;
        mainStart = commaIndex + 1;
      }
    } else {
      mainEnd = i - 1;
    }
    return {
      type: 'adverbial', label: CLAUSE_LABELS.adverbial, start: i, end,
      subordinatorIndex: i, mainStart, mainEnd,
    };
  }
  return null;
}

function collectLeadingAdverbials(words, start, predicateStart, sentence) {
  const out = [];
  let cursor = start;
  while (cursor < predicateStart) {
    const w = words[cursor];
    if (w.pos === 'adv') {
      out.push({ start: cursor, end: cursor, type: 'adv', text: w.text });
      cursor += 1;
      continue;
    }
    if (w.pos === 'prep') {
      const pp = readPP(words, cursor, predicateStart - 1);
      if (pp) {
        out.push({ ...pp, text: textOf(sentence, words, pp.start, pp.end) });
        cursor = pp.end + 1;
        continue;
      }
    }
    break;
  }
  return { adverbials: out, subjectStart: cursor };
}

function computeTense(words, predicateStart, predicateEnd) {
  const pred = words.slice(predicateStart, predicateEnd + 1);
  const lowers = pred.map((w) => w.lower);
  const main = words[predicateEnd];
  const hasWill = lowers.some((x) => x === 'will' || x === 'shall');
  const hasWould = lowers.includes('would');
  const hasHave = lowers.some((x) => HAVE_SET.has(x));
  const hasHad = lowers.includes('had');
  const hasBe = lowers.some((x) => BE_SET.has(x));
  const bePast = lowers.some((x) => x === 'was' || x === 'were');
  const bePresent = lowers.some((x) => x === 'is' || x === 'am' || x === 'are');
  const modal = lowers.some((x) => ['can', 'could', 'may', 'might', 'must', 'should'].includes(x));
  if (hasWill) return '一般将来时';
  if (hasWould) return '过去将来时';
  if (hasHave) return hasHad ? '过去完成时' : '现在完成时';
  if (hasBe && main?.form === 'ing') return bePast ? '过去进行时' : '现在进行时';
  if (hasBe && main?.form === 'pp') return bePast ? '一般过去时（被动）' : '一般现在时（被动）';
  if (hasBe && main?.pos === 'aux') return bePast ? '一般过去时' : '一般现在时';
  if (modal) return '情态动词结构';
  if (main?.form === 'past') return '一般过去时';
  if (main?.form === 'third') return '一般现在时';
  if (main?.pos === 'verb' && main?.form === 'base' && bePresent) return '一般现在时';
  return '一般现在时';
}

function isPassive(words, predicateStart, predicateEnd) {
  const pred = words.slice(predicateStart, predicateEnd + 1);
  return pred.some((w) => BE_SET.has(w.lower)) && words[predicateEnd]?.form === 'pp';
}

function setRole(roles, index, role, structure = '', note = '') {
  roles.set(index, { role, structure, note });
}

function assignSubjectRoles(roles, words, subjectIndices, sentence) {
  if (!subjectIndices.length) return;
  const subjectText = textOf(sentence, words, subjectIndices[0], subjectIndices.at(-1));
  const headIndex = [...subjectIndices].reverse().find((i) => isNominal(words[i].pos));
  const possessiveModifiers = subjectIndices.filter((i) => (
    words[i].pos === 'det' && ['my', 'your', 'his', 'her', 'its', 'our', 'their'].includes(words[i].lower)
  ));
  const headNote = possessiveModifiers.length
    ? `${possessiveModifiers.map((i) => words[i].text).join('、')} 是物主限定词，修饰 ${words[headIndex]?.text || ''}`
    : '';
  for (const i of subjectIndices) {
    const w = words[i];
    if (i === headIndex) {
      setRole(roles, i, '主语中心词', `主语：${subjectText}`, headNote);
      continue;
    }
    if (w.pos === 'det' && ['my', 'your', 'his', 'her', 'its', 'our', 'their'].includes(w.lower)) {
      setRole(roles, i, '物主限定词', `所属结构：${subjectText}`, `${w.text} 是物主限定词，修饰 ${words[headIndex]?.text || ''}`);
    } else if (w.pos === 'det') {
      setRole(roles, i, '限定词', `所属结构：${subjectText}`);
    } else if (w.pos === 'adj') {
      setRole(roles, i, '定语', `所属结构：${subjectText}`, `${w.text} 修饰 ${words[headIndex]?.text || ''}`);
    } else if (w.pos === 'noun' || w.pos === 'prop') {
      setRole(roles, i, '定语（名词修饰语）', `所属结构：${subjectText}`);
    } else if (w.pos === 'pron') {
      setRole(roles, i, '主语', `主语：${subjectText}`);
    } else {
      setRole(roles, i, '主语部分', `主语：${subjectText}`);
    }
  }
}

function assignPredicateRoles(roles, words, predicateStart, predicateEnd, sentence, mainVerbIndex) {
  const predicateText = textOf(sentence, words, predicateStart, predicateEnd);
  for (let i = predicateStart; i <= predicateEnd; i += 1) {
    const w = words[i];
    if (i === mainVerbIndex) {
      setRole(roles, i, '谓语', `谓语：${predicateText}`);
    } else if (w.pos === 'aux') {
      setRole(roles, i, '助动词', `谓语：${predicateText}`);
    } else {
      setRole(roles, i, '谓语部分', `谓语：${predicateText}`);
    }
  }
}

function roleForPrep(pp, words, sentence) {
  const prep = words[pp.prepIndex]?.lower;
  if (prep === 'by' && pp.np) return '状语（方式/施事）';
  if (['in', 'on', 'at', 'under', 'over', 'near', 'behind'].includes(prep)) return '状语（地点）';
  if (['after', 'before', 'during', 'since', 'until'].includes(prep)) return '状语（时间）';
  if (prep === 'with') return '状语（方式/伴随）';
  if (prep === 'for') return '状语（目的）';
  if (prep === 'from') return '状语（来源）';
  if (prep === 'than') return '状语（比较）';
  if (prep === 'of') return '定语（所属）';
  return '状语（介词短语）';
}

function assignPPRoles(roles, words, pp, sentence) {
  const prep = words[pp.prepIndex];
  const phraseText = textOf(sentence, words, pp.start, pp.end);
  setRole(roles, pp.start, '介词', `介词短语：${phraseText}`);
  if (pp.np) {
    const role = roleForPrep(pp, words, sentence);
    for (let i = pp.np.start; i <= pp.np.end; i += 1) {
      const w = words[i];
      if (i === pp.np.headIndex) {
        setRole(roles, i, '介词宾语', `介词短语：${phraseText}（${role}）`);
      } else if (w.pos === 'det') {
        setRole(roles, i, '限定词', `介词短语：${phraseText}`);
      } else if (w.pos === 'adj' || w.pos === 'noun') {
        setRole(roles, i, '定语', `介词短语：${phraseText}`);
      } else {
        setRole(roles, i, '介词短语成分', `介词短语：${phraseText}`);
      }
    }
  }
  void prep;
}

function parseInfinitive(words, start, end, roles, sentence, roleLabel) {
  let i = start;
  if (words[i].lower !== 'to') return null;
  setRole(roles, i, '不定式标记', `不定式：${textOf(sentence, words, start, end)}`);
  i += 1;
  let verbIndex = -1;
  let cursor = i;
  if (cursor <= end && words[cursor].pos === 'adv') cursor += 1;
  if (cursor <= end && words[cursor].pos === 'verb') {
    verbIndex = cursor;
    setRole(roles, cursor, `不定式中心动词（${roleLabel}）`, `不定式：${textOf(sentence, words, start, end)}`);
    cursor += 1;
  }
  const np = readNP(words, cursor, end);
  if (np) {
    for (let j = np.start; j <= np.end; j += 1) {
      if (j === np.headIndex) setRole(roles, j, '宾语（不定式内部）', `不定式：${textOf(sentence, words, start, end)}`);
      else setRole(roles, j, '定语', `不定式：${textOf(sentence, words, start, end)}`);
    }
    cursor = np.end + 1;
  }
  while (cursor <= end) {
    const w = words[cursor];
    if (w.pos === 'adv') {
      setRole(roles, cursor, '状语（修饰不定式）', `不定式：${textOf(sentence, words, start, end)}`);
    } else if (w.pos === 'prep') {
      const pp = readPP(words, cursor, end);
      if (pp) {
        assignPPRoles(roles, words, pp, sentence);
        cursor = pp.end;
      }
    }
    cursor += 1;
  }
  return { start, end, verbIndex };
}

/**
 * 主入口。
 */
export function parseSentence({ sentence, words }) {
  const empty = {
    pattern: 'UNKNOWN', patternLabel: PATTERN_LABELS.UNKNOWN, englishPattern: '',
    subject: null, predicate: null, indirectObject: null, directObject: null,
    objectComplement: null, subjectComplement: null, adverbials: [], clauses: [],
    nonFinite: [], prepositional: [], tense: '', voice: '', confidence: 'low',
    notes: ['句子为空或无法分析'], mainVerbIndex: -1, roles: new Map(),
  };
  if (!words.length) return empty;

  const relative = findRelativeClause(words);
  const objectClause = findObjectClause(words, relative);
  const adverbial = findAdverbialClause(words, sentence, relative, objectClause);
  const clauses = [relative, objectClause, adverbial].filter(Boolean);

  let mainStart = adverbial?.mainStart || 0;
  let mainEnd = adverbial?.mainEnd != null ? adverbial.mainEnd : words.length - 1;
  if (objectClause) mainEnd = Math.max(mainEnd, objectClause.end);
  if (mainStart > mainEnd) mainStart = 0;

  // 1. 找主句谓语
  let predicateStart = -1;
  for (let i = mainStart; i <= mainEnd; i += 1) {
    if (inSpan(i, relative)) { i = relative.end; continue; }
    if (inSpan(i, objectClause) && objectClause.start > predicateStart && predicateStart >= 0) break;
    if (inSpan(i, adverbial) && i === adverbial.start) break;
    const w = words[i];
    if (!(w.pos === 'aux' || w.pos === 'verb')) continue;
    if (i > 0 && words[i - 1].lower === 'to') continue;
    if (w.form === 'ing' && (words[i + 1]?.pos === 'aux' || words[i + 1]?.pos === 'verb')) continue;
    predicateStart = i;
    break;
  }

  let predicateEnd = predicateStart;

  if (predicateStart < 0) {
    // 词典/模型偶尔会把句末动词标成名词（如 The leaves fall.）
    // 只在内置动词表中确认过是动词时才兜底，不靠后缀猜。
    for (let i = mainEnd; i > mainStart; i -= 1) {
      if (inSpan(i, relative) || inSpan(i, objectClause) || inSpan(i, adverbial)) continue;
      const w = words[i];
      if (!isKnownVerb(w.lower)) continue;
      const detected = detectForm(w.lower, w.lower, 'verb');
      w.pos = 'verb';
      w.posLabel = '动词';
      w.posSource = '内置动词表 + 语境规则';
      w.lemma = w.lower;
      w.lemmaSource = '内置不规则词形表';
      w.form = detected.form;
      w.formLabel = detected.label;
      predicateStart = i;
      predicateEnd = i;
      break;
    }
  }

  if (predicateStart < 0) {
    return {
      ...empty,
      patternLabel: '暂无法判断结构',
      notes: ['未能可靠识别主句谓语，已停止句型判断。'],
      clauses: clauses.map((c) => ({ ...c, text: textOf(sentence, words, c.start, c.end) })),
    };
  }

  if (words[predicateStart].pos === 'aux') {
    let j = predicateStart + 1;
    while (j <= mainEnd && words[j].pos === 'adv') j += 1;
    if (j <= mainEnd && words[j].pos === 'verb' && words[j].lower !== 'to') {
      predicateEnd = j;
    }
  }
  const mainVerbIndex = words[predicateEnd].pos === 'aux' ? predicateStart : predicateEnd;

  // 2. 主语
  const leading = collectLeadingAdverbials(words, mainStart, predicateStart, sentence);
  const subjectIndices = [];
  for (let i = leading.subjectStart; i < predicateStart; i += 1) {
    if (inSpan(i, relative)) { i = relative.end; continue; }
    if (inSpan(i, adverbial) || inSpan(i, objectClause)) continue;
    subjectIndices.push(i);
  }
  const subjectText = subjectIndices.length ? textOf(sentence, words, subjectIndices[0], subjectIndices.at(-1)) : '';
  const subjectHead = [...subjectIndices].reverse().find((i) => isNominal(words[i].pos)) ?? -1;

  const roles = new Map();
  assignSubjectRoles(roles, words, subjectIndices, sentence);
  assignPredicateRoles(roles, words, predicateStart, predicateEnd, sentence, mainVerbIndex);

  const adverbials = [...leading.adverbials];
  const nonFinite = [];
  const prepositional = [];
  for (const pp of leading.adverbials.filter((a) => a.type === 'pp')) {
    assignPPRoles(roles, words, pp, sentence);
    prepositional.push(pp);
  }

  const grammar = {
    pattern: 'SV',
    patternLabel: PATTERN_LABELS.SV,
    englishPattern: 'SV',
    subject: subjectIndices.length ? {
      text: subjectText,
      start: subjectIndices[0],
      end: subjectIndices.at(-1),
      headIndex: subjectHead,
    } : null,
    predicate: {
      text: textOf(sentence, words, predicateStart, predicateEnd),
      start: predicateStart,
      end: predicateEnd,
      verbIndex: mainVerbIndex,
    },
    indirectObject: null,
    directObject: null,
    objectComplement: null,
    subjectComplement: null,
    adverbials,
    clauses: [],
    nonFinite,
    prepositional,
    tense: computeTense(words, predicateStart, predicateEnd),
    voice: '',
    confidence: 'high',
    notes: [],
    mainVerbIndex,
    mainStart,
    mainEnd,
    roles,
  };

  const passive = isPassive(words, predicateStart, predicateEnd);
  const mainLemma = String(words[mainVerbIndex]?.lemma || words[mainVerbIndex]?.lower || '');
  const linking = LINKING.has(mainLemma) || (words[predicateEnd]?.pos === 'aux' && BE_SET.has(words[predicateEnd].lower));

  // 3. 谓语之后
  let cursor = predicateEnd + 1;
  const trailingAdverbials = [];
  const readTrailingAdverbial = () => {
    while (cursor <= mainEnd) {
      if (inSpan(cursor, relative)) { cursor = relative.end + 1; continue; }
      if (inSpan(cursor, objectClause)) break;
      if (inSpan(cursor, adverbial)) break;
      const w = words[cursor];
      if (TIME_WORDS.has(w.lower)) {
        trailingAdverbials.push({ start: cursor, end: cursor, type: 'adv', text: w.text });
        setRole(roles, cursor, '状语（时间）', `时间状语：${w.text}`);
        cursor += 1;
        continue;
      }
      if (w.pos === 'adv') {
        trailingAdverbials.push({ start: cursor, end: cursor, type: 'adv', text: w.text });
        setRole(roles, cursor, '状语', `状语：${w.text}`);
        cursor += 1;
        continue;
      }
      if (w.pos === 'prep') {
        const pp = readPP(words, cursor, mainEnd);
        if (pp) {
          const item = { ...pp, text: textOf(sentence, words, pp.start, pp.end) };
          trailingAdverbials.push(item);
          prepositional.push(item);
          assignPPRoles(roles, words, pp, sentence);
          cursor = pp.end + 1;
          continue;
        }
      }
      break;
    }
  };

  if (passive) {
    grammar.pattern = 'PASSIVE';
    grammar.patternLabel = PATTERN_LABELS.PASSIVE;
    grammar.englishPattern = 'SV (passive)';
    grammar.voice = '被动语态';
    readTrailingAdverbial();
    const agent = trailingAdverbials.find((a) => a.type === 'pp' && words[a.prepIndex]?.lower === 'by');
    if (agent) grammar.agent = { text: agent.text, start: agent.start, end: agent.end };
  } else if (linking) {
    // 主系表
    let comp = null;
    if (cursor <= mainEnd && words[cursor].pos === 'adj') {
      comp = { start: cursor, end: cursor, headIndex: cursor, type: 'adj', text: words[cursor].text };
      setRole(roles, cursor, '表语', `表语：${words[cursor].text}`);
      cursor += 1;
      readTrailingAdverbial();
    } else {
      const np = readNP(words, cursor, mainEnd);
      if (np) {
        comp = { ...np, text: textOf(sentence, words, np.start, np.end) };
        for (let i = np.start; i <= np.end; i += 1) {
          if (i === np.headIndex) setRole(roles, i, '表语中心词', `表语：${comp.text}`);
          else if (words[i].pos === 'det') setRole(roles, i, '限定词', `表语：${comp.text}`);
          else setRole(roles, i, '定语', `表语：${comp.text}`);
        }
        cursor = np.end + 1;
        readTrailingAdverbial();
      }
    }
    if (comp) {
      grammar.pattern = 'SVC';
      grammar.patternLabel = PATTERN_LABELS.SVC;
      grammar.englishPattern = 'SVC';
      grammar.subjectComplement = comp;
      grammar.confidence = 'high';
    } else {
      grammar.pattern = 'SV';
      grammar.patternLabel = PATTERN_LABELS.SV;
      grammar.englishPattern = 'SV';
      readTrailingAdverbial();
    }
  } else {
    // 主谓宾 / 双宾 / 复合宾语
    const firstNP = readNP(words, cursor, mainEnd);
    if (firstNP && isTimeNP(words, firstNP)) {
      const item = { ...firstNP, type: 'np-time', text: textOf(sentence, words, firstNP.start, firstNP.end) };
      trailingAdverbials.push(item);
      for (let i = firstNP.start; i <= firstNP.end; i += 1) setRole(roles, i, '状语（时间）', `时间状语：${item.text}`);
      cursor = firstNP.end + 1;
      readTrailingAdverbial();
    } else if (firstNP) {
      cursor = firstNP.end + 1;
      while (cursor <= mainEnd && words[cursor].pos === 'adv') {
        trailingAdverbials.push({ start: cursor, end: cursor, type: 'adv', text: words[cursor].text });
        setRole(roles, cursor, '状语', `状语：${words[cursor].text}`);
        cursor += 1;
      }
      const firstText = textOf(sentence, words, firstNP.start, firstNP.end);
      let secondNP = null;
      if (cursor <= mainEnd) secondNP = readNP(words, cursor, mainEnd);
      const next = words[cursor];
      const toInfinitive = next && next.lower === 'to' && words[cursor + 1]?.pos === 'verb';
      const bareVerb = next && next.pos === 'verb';
      const adjectiveOC = next && next.pos === 'adj' && COMPLEX_OBJECT.has(mainLemma);

      if (toInfinitive || bareVerb || adjectiveOC) {
        grammar.pattern = 'SVOC';
        grammar.patternLabel = PATTERN_LABELS.SVOC;
        grammar.englishPattern = 'SVOC';
        const ioLabel = COMPLEX_OBJECT.has(mainLemma) && !CAUSATIVE_PERCEPTION.has(mainLemma) ? '间接宾语' : '宾语';
        const firstObject = { ...firstNP, text: firstText, roleLabel: ioLabel };
        if (ioLabel === '间接宾语') grammar.indirectObject = firstObject;
        else grammar.directObject = firstObject;
        for (let i = firstNP.start; i <= firstNP.end; i += 1) {
          if (i === firstNP.headIndex) setRole(roles, i, ioLabel, `${ioLabel}：${firstText}`);
          else if (words[i].pos === 'det') setRole(roles, i, '限定词', `${ioLabel}：${firstText}`);
          else setRole(roles, i, '定语', `${ioLabel}：${firstText}`);
        }
        if (toInfinitive) {
          let end = mainEnd;
          const inf = parseInfinitive(words, cursor, end, roles, sentence, '作宾语补足语');
          if (inf) {
            grammar.objectComplement = {
              ...inf,
              text: textOf(sentence, words, inf.start, inf.end),
              type: 'infinitive',
            };
            nonFinite.push(grammar.objectComplement);
            cursor = inf.end + 1;
          }
        } else if (bareVerb) {
          const end = mainEnd;
          for (let i = cursor; i <= end; i += 1) {
            const w = words[i];
            if (i === cursor) setRole(roles, i, '宾语补足语（动词）', `宾语补足语：${textOf(sentence, words, cursor, end)}`);
            else if (w.pos === 'noun' || w.pos === 'pron') setRole(roles, i, '宾语（补足语内部）', `宾语补足语：${textOf(sentence, words, cursor, end)}`);
            else if (w.pos === 'adv') setRole(roles, i, '状语（修饰补足语）', `宾语补足语：${textOf(sentence, words, cursor, end)}`);
          }
          grammar.objectComplement = {
            start: cursor, end, type: 'bare-verb',
            text: textOf(sentence, words, cursor, end),
          };
          nonFinite.push(grammar.objectComplement);
          cursor = end + 1;
        } else if (adjectiveOC) {
          setRole(roles, cursor, '宾语补足语（形容词）', `宾语补足语：${words[cursor].text}`);
          grammar.objectComplement = { start: cursor, end: cursor, type: 'adj', text: words[cursor].text };
          cursor += 1;
        }
        grammar.confidence = 'medium';
      } else if (secondNP && DITRANSITIVE.has(mainLemma)) {
        grammar.pattern = 'SVOO';
        grammar.patternLabel = PATTERN_LABELS.SVOO;
        grammar.englishPattern = 'SVOO';
        const secondText = textOf(sentence, words, secondNP.start, secondNP.end);
        grammar.indirectObject = { ...firstNP, text: firstText };
        grammar.directObject = { ...secondNP, text: secondText };
        for (let i = firstNP.start; i <= firstNP.end; i += 1) {
          if (i === firstNP.headIndex) setRole(roles, i, '间接宾语', `间接宾语：${firstText}`);
          else if (words[i].pos === 'det') setRole(roles, i, '限定词', `间接宾语：${firstText}`);
          else setRole(roles, i, '定语', `间接宾语：${firstText}`);
        }
        for (let i = secondNP.start; i <= secondNP.end; i += 1) {
          if (i === secondNP.headIndex) setRole(roles, i, '直接宾语', `直接宾语：${secondText}`);
          else if (words[i].pos === 'det') setRole(roles, i, '限定词', `直接宾语：${secondText}`);
          else setRole(roles, i, '定语', `直接宾语：${secondText}`);
        }
        cursor = secondNP.end + 1;
        readTrailingAdverbial();
        grammar.confidence = 'medium';
      } else {
        grammar.pattern = 'SVO';
        grammar.patternLabel = PATTERN_LABELS.SVO;
        grammar.englishPattern = 'SVO';
        grammar.directObject = { ...firstNP, text: firstText };
        for (let i = firstNP.start; i <= firstNP.end; i += 1) {
          if (i === firstNP.headIndex) setRole(roles, i, '宾语', `宾语：${firstText}`);
          else if (words[i].pos === 'det') setRole(roles, i, '限定词', `宾语：${firstText}`);
          else setRole(roles, i, '定语', `宾语：${firstText}`);
        }
        if (secondNP) {
          // 第二个名词短语多为时间/方式状语（如 every day）
          const secondText = textOf(sentence, words, secondNP.start, secondNP.end);
          const isTime = isTimeNP(words, secondNP);
          trailingAdverbials.push({ ...secondNP, type: isTime ? 'np-time' : 'np', text: secondText });
          for (let i = secondNP.start; i <= secondNP.end; i += 1) {
            setRole(roles, i, isTime ? '状语（时间）' : '状语', `${isTime ? '时间状语' : '状语'}：${secondText}`);
          }
          cursor = secondNP.end + 1;
        }
        readTrailingAdverbial();
        grammar.confidence = 'high';
      }
    } else if (cursor <= mainEnd && TIME_WORDS.has(words[cursor].lower)) {
      const item = { start: cursor, end: cursor, type: 'adv', text: words[cursor].text };
      trailingAdverbials.push(item);
      setRole(roles, cursor, '状语（时间）', `时间状语：${words[cursor].text}`);
      cursor += 1;
      readTrailingAdverbial();
      grammar.pattern = 'SV';
      grammar.patternLabel = PATTERN_LABELS.SV;
      grammar.englishPattern = 'SV';
    } else if (cursor <= mainEnd && words[cursor].lower === 'to' && words[cursor + 1]?.pos === 'verb') {
      grammar.pattern = 'SVO';
      grammar.patternLabel = `${PATTERN_LABELS.SVO}（不定式作宾语）`;
      grammar.englishPattern = 'SVO';
      const inf = parseInfinitive(words, cursor, mainEnd, roles, sentence, '作宾语');
      if (inf) {
        grammar.directObject = { ...inf, text: textOf(sentence, words, inf.start, inf.end), type: 'infinitive' };
        nonFinite.push(grammar.directObject);
        cursor = inf.end + 1;
      }
      readTrailingAdverbial();
      grammar.confidence = 'medium';
    } else if (cursor <= mainEnd && words[cursor].pos === 'verb' && words[cursor].form === 'ing') {
      const gerund = words[cursor];
      setRole(roles, cursor, '动名词，作宾语', `动名词短语：${gerund.text}`);
      grammar.pattern = 'SVO';
      grammar.patternLabel = `${PATTERN_LABELS.SVO}（动名词作宾语）`;
      grammar.englishPattern = 'SVO';
      let end = cursor;
      const np = readNP(words, cursor + 1, mainEnd);
      if (np) {
        const text = textOf(sentence, words, np.start, np.end);
        for (let i = np.start; i <= np.end; i += 1) {
          if (i === np.headIndex) setRole(roles, i, '宾语（动名词后）', `动名词宾语：${text}`);
          else setRole(roles, i, '定语', `动名词宾语：${text}`);
        }
        end = np.end;
      }
      grammar.directObject = { start: cursor, end, text: textOf(sentence, words, cursor, end), type: 'gerund' };
      nonFinite.push(grammar.directObject);
      cursor = end + 1;
      readTrailingAdverbial();
      grammar.confidence = 'medium';
    } else if (objectClause && objectClause.start > predicateEnd) {
      grammar.pattern = 'SVO';
      grammar.patternLabel = `${PATTERN_LABELS.SVO}（宾语从句）`;
      grammar.englishPattern = 'SVO';
      grammar.directObject = {
        start: objectClause.start, end: objectClause.end,
        text: textOf(sentence, words, objectClause.start, objectClause.end), type: 'clause',
      };
      grammar.confidence = 'medium';
    } else {
      grammar.pattern = 'SV';
      grammar.patternLabel = PATTERN_LABELS.SV;
      grammar.englishPattern = 'SV';
      readTrailingAdverbial();
    }
  }

  // 4. 从句角色与文本
  const clauseOutput = [];
  for (const clause of clauses) {
    const text = textOf(sentence, words, clause.start, clause.end);
    const item = { ...clause, text };
    grammar.clauses.push(item);
    clauseOutput.push(item);
    if (clause.type === 'relative') {
      setRole(roles, clause.pronounIndex, '关系代词，引导定语从句', `定语从句：${text}`, `先行词：${words[clause.antecedentIndex]?.text || ''}`);
      // 定语从句内部主谓
      let verbIndex = -1;
      for (let i = clause.start + 1; i <= clause.end; i += 1) {
        if (words[i].pos === 'verb' && words[i].form !== 'ing') { verbIndex = i; break; }
        if (words[i].pos === 'verb' && verbIndex < 0) verbIndex = i;
      }
      for (let i = clause.start + 1; i <= clause.end; i += 1) {
        if (i === verbIndex) setRole(roles, i, '定语从句谓语', `定语从句：${text}`);
        else if (words[i].pos === 'aux') setRole(roles, i, '定语从句助动词', `定语从句：${text}`);
        else if (words[i].pos === 'adv') setRole(roles, i, '定语从句状语', `定语从句：${text}`);
        else if (isNominal(words[i].pos) && roles.get(i)?.role === undefined) setRole(roles, i, '定语从句成分', `定语从句：${text}`);
      }
      const relTense = computeTense(words, clause.start + 1, Math.max(clause.start + 1, verbIndex));
      item.tense = relTense;
    } else if (clause.type === 'object') {
      setRole(roles, clause.markerIndex, '引导宾语从句', `宾语从句：${text}`);
      for (let i = clause.start + 1; i <= clause.end; i += 1) {
        const w = words[i];
        if (w.pos === 'aux') setRole(roles, i, '宾语从句助动词', `宾语从句：${text}`);
        else if (w.pos === 'verb') setRole(roles, i, '宾语从句谓语', `宾语从句：${text}`);
        else if (w.pos === 'adj') setRole(roles, i, '宾语从句表语', `宾语从句：${text}`);
        else if (isNominal(w.pos)) setRole(roles, i, '宾语从句成分', `宾语从句：${text}`);
      }
      item.tense = computeTense(words, clause.start + 1, clause.end);
    } else if (clause.type === 'adverbial') {
      setRole(roles, clause.subordinatorIndex, '从属连词，引导状语从句', `状语从句：${text}`);
      for (let i = clause.start + 1; i <= clause.end; i += 1) {
        const w = words[i];
        if (w.pos === 'aux') setRole(roles, i, '状语从句助动词', `状语从句：${text}`);
        else if (w.pos === 'verb') setRole(roles, i, '状语从句谓语', `状语从句：${text}`);
        else if (w.pos === 'adj') setRole(roles, i, '状语从句表语', `状语从句：${text}`);
        else if (isNominal(w.pos)) setRole(roles, i, '状语从句成分', `状语从句：${text}`);
      }
      item.tense = computeTense(words, clause.start + 1, clause.end);
    }
  }

  // 5. 非谓语兜底角色（未被处理的分词/不定式）
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (roles.has(i)) continue;
    if (w.pos === 'verb' && w.form === 'ing') {
      const prev = words[i - 1];
      if (prev && ['noun', 'prop'].includes(prev.pos)) {
        setRole(roles, i, '现在分词作定语', `修饰 ${prev.text}`);
      }
    } else if (w.pos === 'verb' && w.form === 'pp' && i > 0) {
      const prev = words[i - 1];
      if (prev && ['noun', 'prop'].includes(prev.pos)) setRole(roles, i, '过去分词作定语', `修饰 ${prev.text}`);
    }
  }

  // 6. 并列连词
  for (let i = 0; i < words.length; i += 1) {
    if (words[i].pos === 'conj' && !roles.has(i)) {
      setRole(roles, i, '并列连词', '并列结构');
      grammar.notes.push(`第 ${i + 1} 个词是并列连词，连接并列成分。`);
    }
  }

  // 7. 介词短语补记（非主语/状语的剩余 PP）
  for (let i = 0; i < words.length; i += 1) {
    if (words[i].pos === 'prep' && !roles.has(i)) {
      const pp = readPP(words, i, words.length - 1);
      if (pp) {
        assignPPRoles(roles, words, pp, sentence);
        prepositional.push(pp);
        i = pp.end;
      }
    }
  }

  grammar.adverbials = [...adverbials, ...trailingAdverbials];
  grammar.nonFinite = nonFinite;
  grammar.prepositional = prepositional;

  // 8. 句型后缀与置信度
  const extras = grammar.clauses.map((c) => c.label);
  if (extras.length) {
    grammar.patternLabel = `${grammar.patternLabel}＋${extras.join('＋')}`;
    grammar.confidence = grammar.clauses.length > 1 ? 'low' : 'medium';
  }
  if (!grammar.subject) {
    grammar.notes.push('未识别到明确主语，可能是祈使句或省略句。');
    grammar.confidence = 'low';
  }
  if (grammar.clauses.some((c) => c.type === 'relative')) {
    grammar.notes.push('定语从句边界由规则推断，复杂嵌套句可能不准确。');
  }
  if (grammar.clauses.some((c) => c.type === 'object')) {
    grammar.notes.push('宾语从句由引导词和前面的动词推断，复杂句可能不准确。');
  }
  if (grammar.clauses.some((c) => c.type === 'adverbial')) {
    grammar.notes.push('状语从句由从属连词推断，复杂句可能不准确。');
  }
  if (grammar.pattern === 'SVOO' || grammar.pattern === 'SVOC') {
    grammar.notes.push('双宾语或复合宾语结构由动词和后面的成分推断，建议结合语境理解。');
  }
  if (adverbial && adverbial.mainEnd == null && adverbial.mainStart === 0) {
    // 句首状语从句未找到逗号时，提示可能不准确
    grammar.notes.push('句首状语从句未找到明确逗号，主句边界可能不准确。');
    grammar.confidence = 'low';
  }

  grammar.roles = roles;
  return grammar;
}

export { PATTERN_LABELS, CLAUSE_LABELS };
