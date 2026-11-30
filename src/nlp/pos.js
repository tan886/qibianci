import {
  detectForm,
  formLabelOf,
  lemmaCandidatesForIng,
  lemmaForDegree,
  isKnownVerb,
} from './morphology.js';

const POS_MAP = {
  NOUN: 'noun',
  PROPN: 'prop',
  VERB: 'verb',
  AUX: 'aux',
  ADJ: 'adj',
  ADV: 'adv',
  PRON: 'pron',
  DET: 'det',
  ADP: 'prep',
  CCONJ: 'conj',
  SCONJ: 'sconj',
  PART: 'part',
  NUM: 'num',
  INTJ: 'intj',
  PUNCT: 'punct',
  SYM: 'sym',
  X: 'other',
};

export const POS_LABELS = {
  noun: '名词',
  prop: '专有名词',
  verb: '动词',
  aux: '助动词',
  adj: '形容词',
  adv: '副词',
  pron: '代词',
  det: '限定词',
  prep: '介词',
  conj: '并列连词',
  sconj: '从属连词',
  part: '小品词',
  num: '数词',
  intj: '感叹词',
  punct: '标点',
  other: '其他',
};

const POSSESSIVES = new Set(['my', 'your', 'his', 'her', 'its', 'our', 'their']);
const BE_AUX = new Set(['be', 'is', 'am', 'are', 'was', 'were', 'been', 'being']);
const GERUND_TAKERS = new Set([
  'enjoy', 'finish', 'mind', 'avoid', 'suggest', 'practice', 'practise', 'keep',
  'consider', 'stop', 'dislike', 'love', 'like', 'hate', 'start', 'begin',
  'continue', 'remember', 'forget', 'need', 'risk', 'imagine', 'miss',
]);

function overlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}

function headOf(covered) {
  const words = covered.filter((t) => t.type === 'word' && /[A-Za-z]/.test(t.text));
  return words.find((t) => !/^n['’]t$/i.test(t.text) && !/^['’]s$/i.test(t.text)) || words[0] || null;
}

function rawPosLabel(raw) {
  return POS_LABELS[POS_MAP[raw] || 'other'] || raw || '其他';
}

/**
 * 把界面 regex 分词与 winkNLP token 对齐。
 * 界面词索引保持不变，NLP 只提供词性/原型，不改变原句渲染。
 */
export function buildWords({ sentence, uiTokens, nlpTokens }) {
  const uiWords = uiTokens.filter((t) => t.isWord);
  const words = uiWords.map((token, index) => {
    const covered = nlpTokens.filter((t) => overlap(token.start, token.end, t.start, t.end));
    const head = headOf(covered);
    const raw = head?.pos || 'X';
    const mapped = POS_MAP[raw] || 'other';
    return {
      index,
      wordIndex: token.wordIndex,
      text: token.text,
      lower: token.lower,
      start: token.start,
      end: token.end,
      posRaw: raw,
      pos: mapped,
      posLabel: POS_LABELS[mapped] || '其他',
      posSource: head ? 'winkNLP 离线模型' : '规则分词',
      lemma: String(head?.lemma || token.lower).toLowerCase(),
      lemmaSource: 'winkNLP 离线模型',
      form: 'current',
      formLabel: formLabelOf('current'),
      covered,
    };
  });

  refinePos(words);
  for (let i = 0; i < words.length; i += 1) {
    assignForm(words, i);
  }
  return words;
}

function nextWord(words, i) {
  return words[i + 1] || null;
}

function prevWord(words, i) {
  return words[i - 1] || null;
}

function refinePos(words) {
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const prev = prevWord(words, i);
    const next = nextWord(words, i);

    // 物主代词 + 名词 = 限定词：His father / my book
    if (w.pos === 'pron' && POSSESSIVES.has(w.lower)) {
      const nextIsNominal = next && (['noun', 'prop', 'adj', 'num'].includes(next.pos)
        || (next.pos === 'noun'));
      if (nextIsNominal) {
        w.pos = 'det';
        w.posLabel = '限定词（物主）';
        w.posSource = 'winkNLP + 语境规则';
      }
    }

    // there 在 be 动词/实义动词后多为地点副词，而不是代词
    if (w.lower === 'there' && w.pos === 'pron') {
      if (prev && (prev.pos === 'verb' || prev.pos === 'aux' || prev.pos === 'noun')) {
        w.pos = 'adv';
        w.posLabel = '副词';
        w.posSource = 'winkNLP + 语境规则';
      }
    }

    // 介词 to 后面跟动词时，是不定式标记
    if (w.lower === 'to' && w.pos === 'part' && next && next.pos === 'verb') {
      w.infinitiveMarker = true;
    }

    // 动名词：enjoy reading / finish writing
    if (w.lower.endsWith('ing') && w.pos === 'noun' && prev && prev.pos === 'verb') {
      const prevLemma = String(prev.lemma || '').toLowerCase();
      if (GERUND_TAKERS.has(prevLemma) || GERUND_TAKERS.has(prev.lower)) {
        const candidates = lemmaCandidatesForIng(w.lower);
        const known = candidates.find((c) => isKnownVerb(c));
        w.pos = 'verb';
        w.posLabel = '动词（动名词）';
        w.posSource = 'winkNLP + 语境规则';
        w.gerund = true;
        if (known) {
          w.lemma = known;
          w.lemmaSource = '内置不规则词形表';
        } else if (candidates.length) {
          w.lemma = candidates[0];
          w.lemmaSource = '规则候选（待词典验证）';
          w.lemmaCandidate = true;
        }
      }
    }

    // -er / -est：只在形容词/副词上考虑比较级，名词 father/teacher/worker 绝不进入
    if ((w.pos === 'adj' || w.pos === 'adv') && (w.lower.endsWith('er') || w.lower.endsWith('est'))) {
      const degreeLemma = lemmaForDegree(w.lower);
      if (degreeLemma) {
        w.lemma = degreeLemma;
        w.lemmaSource = '常用词形表';
      }
    }

    // be + 过去分词 = 被动；保持动词词性，交给形态模块判断
    if (w.pos === 'verb' && prev && BE_AUX.has(prev.lower) && w.lower.endsWith('ed')) {
      w.possiblyParticiple = true;
    }
  }
}

function collectAuxBefore(words, i) {
  const out = [];
  for (let j = i - 1; j >= 0; j -= 1) {
    if (words[j].pos === 'aux' || words[j].pos === 'adv') {
      if (words[j].pos === 'aux') out.unshift(words[j].lower);
      continue;
    }
    break;
  }
  return out;
}

function assignForm(words, i) {
  const w = words[i];
  const auxBefore = collectAuxBefore(words, i);
  const detected = detectForm(w.lower, w.lemma, w.pos, { auxBefore });
  w.form = detected.form;
  w.formLabel = detected.label;
  if (w.gerund) w.formLabel = '动名词';
  if (w.pos === 'aux') {
    w.form = 'base';
    w.formLabel = '助动词';
  }
}

export function normalizePos(raw) {
  return POS_MAP[raw] || 'other';
}

export function posLabel(pos) {
  return POS_LABELS[pos] || '其他';
}

export { rawPosLabel };
