import { tokenizeSentence } from './tokenizer.js';
import { buildWords } from './pos.js';
import { parseSentence } from './parser.js';

const CACHE_LIMIT = 160;
const analysisCache = new Map();

let nlpPromise = null;
let engineInfo = null;

async function loadNlp() {
  if (!nlpPromise) {
    nlpPromise = Promise.all([
      import('wink-nlp'),
      import('wink-eng-lite-web-model'),
    ]).then(([winkModule, modelModule]) => {
      const factory = winkModule.default || winkModule;
      const model = modelModule.default || modelModule;
      const nlp = typeof factory === 'function' ? factory(model) : factory;
      engineInfo = {
        name: 'winkNLP',
        version: '2.4.0',
        model: 'wink-eng-lite-web-model',
        modelVersion: '1.8.1',
        offline: true,
        license: 'MIT',
        capabilities: {
          tokenization: true,
          posTagging: true,
          lemmatization: true,
          morphology: '规则模块补充',
          dependencyParsing: '规则浅层句法分析（非统计依存分析）',
          contextAnalysis: '词典 + 词性 + 句法规则',
        },
      };
      return nlp;
    }).catch((err) => {
      nlpPromise = null;
      throw err;
    });
  }
  return nlpPromise;
}

function collectNlpTokens(doc, its) {
  const out = [];
  let offset = 0;
  doc.tokens().each((token) => {
    const preceding = token.out(its.precedingSpaces) || '';
    const value = token.out(its.value);
    offset += preceding.length;
    const start = offset;
    const end = start + value.length;
    out.push({
      text: value,
      start,
      end,
      pos: token.out(its.pos),
      lemma: token.out(its.lemma),
      normal: token.out(its.normal),
      type: token.out(its.type),
    });
    offset = end;
  });
  return out;
}

function cacheSet(key, value) {
  if (analysisCache.has(key)) analysisCache.delete(key);
  analysisCache.set(key, value);
  while (analysisCache.size > CACHE_LIMIT) {
    const oldest = analysisCache.keys().next().value;
    analysisCache.delete(oldest);
  }
}

/** 预热模型；失败时由调用方降级。 */
export async function warmupNlp() {
  await loadNlp();
  return engineInfo;
}

export function getNlpEngineInfo() {
  return engineInfo || {
    name: 'winkNLP',
    version: '2.4.0',
    model: 'wink-eng-lite-web-model',
    modelVersion: '1.8.1',
    offline: true,
    license: 'MIT',
  };
}

/**
 * 分析整句。结果按句子文本缓存；同一句里点击不同单词不会重复分析。
 * 任何失败都会抛出，由 UI 显示“分析失败”，不影响手动发音和关闭弹窗。
 */
export async function analyzeSentence(text, { force = false } = {}) {
  const sentence = String(text == null ? '' : text);
  const key = sentence.trim();
  if (!key) {
    return {
      sentence, words: [], tokens: [], grammar: parseSentence({ sentence, words: [] }),
      engine: getNlpEngineInfo(), cached: false,
    };
  }
  if (!force && analysisCache.has(key)) {
    const cached = analysisCache.get(key);
    analysisCache.delete(key);
    analysisCache.set(key, cached);
    return { ...cached, cached: true };
  }
  const nlp = await loadNlp();
  const its = nlp.its;
  const doc = nlp.readDoc(sentence);
  const nlpTokens = collectNlpTokens(doc, its);
  const tokens = tokenizeSentence(sentence);
  const words = buildWords({ sentence, uiTokens: tokens, nlpTokens });
  const grammar = parseSentence({ sentence, words });
  const analysis = {
    sentence,
    tokens,
    words,
    grammar,
    nlpTokens,
    engine: getNlpEngineInfo(),
    cached: false,
  };
  cacheSet(key, analysis);
  return analysis;
}

export function invalidateSentenceAnalysis(text) {
  analysisCache.delete(String(text == null ? '' : text).trim());
}

export function clearSentenceAnalysisCache() {
  analysisCache.clear();
}

export function getAnalysisCacheSize() {
  return analysisCache.size;
}
