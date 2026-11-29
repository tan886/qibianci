import { getDictEntry } from '../data/dict.js';
import { analyzeSentence } from '../nlp/engine.js';
import { dictionaryKeysFor, resolveWord } from '../nlp/resolve.js';
import { POS_LABELS } from '../nlp/pos.js';
import { speakText } from '../platform/tts/engine.js';
import { esc, openSheet, toast } from './dom.js';
import { openSentenceGrammarSheet } from './sentenceGrammar.js';
import { openAiAssistant } from './aiAssistant.js';

let activeSheet = null;

function chip(text, cls = '') {
  return text ? `<span class="sw-chip ${cls}">${esc(text)}</span>` : '';
}

function section(title, body) {
  if (!body) return '';
  return `
    <div class="sw-section">
      <div class="sw-section-title">${esc(title)}</div>
      <div class="sw-section-body">${body}</div>
    </div>
  `;
}

function grammarChips(grammar) {
  const items = [];
  if (grammar.subject?.text) items.push(`主语：${grammar.subject.text}`);
  if (grammar.predicate?.text) items.push(`谓语：${grammar.predicate.text}`);
  if (grammar.indirectObject?.text) items.push(`间接宾语：${grammar.indirectObject.text}`);
  if (grammar.directObject?.text) items.push(`直接宾语：${grammar.directObject.text}`);
  if (grammar.objectComplement?.text) items.push(`宾语补足语：${grammar.objectComplement.text}`);
  if (grammar.subjectComplement?.text) items.push(`表语：${grammar.subjectComplement.text}`);
  if (grammar.tense) items.push(`时态：${grammar.tense}`);
  return items.map((x) => `<span>${esc(x)}</span>`).join('');
}

function warningsHtml(data) {
  const warnings = [];
  if (!data.lemmaKnown) warnings.push('原型暂无法确定：当前显示的是原词本身，不编造原型。');
  if (!data.dictEntry) warnings.push('离线词典没有精确匹配到当前词形或可靠原型，未用相似单词的释义代替。');
  if (data.dictPos && data.dictPos !== '' && data.notes?.some((n) => n.includes('词性'))) {
    warnings.push('词典词性与上下文判断不一致，两个来源都已保留。');
  }
  if (data.grammar?.confidence === 'low') warnings.push('句子结构由规则推断，复杂句可能不准确。');
  return warnings.map((w) => `<div class="sw-warn">${esc(w)}</div>`).join('');
}

function sourcesHtml(data) {
  const engine = data.engine || {};
  return `
    <div class="sw-sources">
      <div class="sw-source-title">分析来源</div>
      ${(data.sourceLines || []).map((line) => `
        <div class="sw-source-row"><span>${esc(line.label)}</span><b>${esc(line.value)}</b></div>
      `).join('')}
      <div class="sw-source-row"><span>引擎</span><b>${esc(engine.name || 'winkNLP')} ${esc(engine.version || '')} · ${esc(engine.model || '')}（离线）</b></div>
    </div>
  `;
}

function renderResult(body, data, state) {
  const sourceWord = data.word;
  const headWord = data.token;
  const phonetic = data.phonetic;
  const posText = data.posLabel || POS_LABELS[data.pos] || '';
  const showLemma = data.lemmaKnown && data.lemma;
  const formsText = data.forms || '该词性没有需要展示的词形变化';
  const dictMeaning = data.dictMeaning || '';
  body.innerHTML = `
    <div class="sw-head">
      <div class="sw-word-line">
        <span class="sw-word">${esc(headWord)}</span>
        <button class="sw-say" type="button" data-say aria-label="播放发音">🔊</button>
      </div>
      <div class="sw-chips">
        ${phonetic ? `<span class="sw-phonetic">${esc(phonetic)}</span>` : ''}
        ${chip(posText, 'pos')}
        ${showLemma ? chip(`原型 ${data.lemma}`, 'lemma') : ''}
        ${chip(data.formLabel, 'form')}
        ${chip(`置信度 ${data.posConfidence === 'high' ? '高' : data.posConfidence === 'medium' ? '中' : '低'}`, 'confidence')}
      </div>
    </div>

    ${warningsHtml(data)}

    ${section('中文释义', dictMeaning
      ? `<div class="sw-meaning">${esc(dictMeaning)}</div><div class="sw-dict-note">词典来源：${esc(data.dictSource || '离线词典')}</div>`
      : `<div class="sw-empty">${esc(data.contextMeaning)}</div>`)}

    ${section('当前语境意思', `<div class="sw-context">${esc(data.contextMeaning)}</div>`)}

    ${section('词形变化', `<div class="sw-forms">${esc(formsText)}</div>`)}

    ${section('当前句子', `<div class="sw-sentence">${esc(data.sentence || '')}</div>`)}

    ${section('语法作用', `
      <div class="sw-role">${esc(data.role)}</div>
      ${data.structure ? `<div class="sw-structure">${esc(data.structure)}</div>` : ''}
      ${data.modifierNote ? `<div class="sw-note">${esc(data.modifierNote)}</div>` : ''}
      <div class="sw-grammar">${grammarChips(data.grammar)}</div>
    `)}

    ${section('用法说明', `<div class="sw-usage">${esc(data.usage)}</div>`)}
    ${(data.notes || []).length ? section('不确定提示', `<ul class="sw-notes">${data.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`) : ''}
    ${sourcesHtml(data)}
  `;
  body.querySelector('[data-say]')?.addEventListener('click', async () => {
    const res = await speakText(state.word || headWord).catch(() => null);
    if (!res?.ok) toast(res?.message || '发音失败');
  });
  void sourceWord;
}

function renderError(body, word, message) {
  body.innerHTML = `
    <div class="sw-head">
      <div class="sw-word-line">
        <span class="sw-word">${esc(word)}</span>
        <button class="sw-say" type="button" data-say aria-label="播放发音">🔊</button>
      </div>
      <div class="sw-loading">离线语法分析失败</div>
    </div>
    <div class="sw-warn">${esc(message || '分析失败，但不影响关闭弹窗或手动播放发音。')}</div>
    <div class="sw-section">
      <div class="sw-section-title">可继续操作</div>
      <div class="sw-section-body">
        <div class="sw-empty">可以手动播放单词发音，或关闭弹窗继续学习。词典与学习进度不会受影响。</div>
        <button class="btn-ghost" type="button" data-retry>重试分析</button>
      </div>
    </div>
  `;
  body.querySelector('[data-say]')?.addEventListener('click', async () => {
    const res = await speakText(word).catch(() => null);
    if (!res?.ok) toast(res?.message || '发音失败');
  });
}

async function loadEntriesForWord(word) {
  const keys = dictionaryKeysFor(word);
  const entries = {};
  await Promise.all(keys.map(async (key) => {
    try {
      const entry = await getDictEntry(key);
      if (entry) entries[key] = entry;
    } catch (err) {
      // 单条查询失败不影响其他词条
    }
  }));
  return entries;
}

export async function openSentenceWordSheet(token, wordIndex, sentence, app = null) {
  const word = String(token || '').trim();
  if (!word) return;
  activeSheet?.sheet?.close();
  // 点击句子中的单词只朗读该单词，并取消整句自动朗读。
  speakText(word).catch(() => {});

  const body = document.createElement('div');
  body.className = 'sentence-word-sheet';
  body.innerHTML = `
    <div class="sw-head">
      <div class="sw-word-line"><span class="sw-word">${esc(word)}</span></div>
      <div class="sw-loading">正在离线分析词性与句子结构…</div>
    </div>
  `;
  const sheet = openSheet({
    title: '单词解析',
    subtitle: '离线 NLP · 点击单词查看语境用法',
    body,
    footer: `
      <button class="btn-ghost" type="button" data-close>关闭</button>
      <button class="btn-ghost" type="button" data-grammar>整句分析</button>
      ${app ? '<button class="btn-ghost" type="button" data-ai>问 AI</button>' : ''}
      <button class="btn-primary" type="button" data-speak>播放单词</button>
    `,
    onClose: () => {
      if (activeSheet?.sheet === sheet) activeSheet = null;
    },
  });
  const state = { sheet, word, wordIndex, sentence, app, closed: false, analysisData: null };
  activeSheet = state;

  sheet.footer.querySelector('[data-close]').addEventListener('click', () => {
    state.closed = true;
    sheet.close();
  });
  sheet.footer.querySelector('[data-speak]').addEventListener('click', async () => {
    const res = await speakText(state.word).catch(() => null);
    if (!res?.ok) toast(res?.message || '发音失败');
  });
  sheet.footer.querySelector('[data-grammar]').addEventListener('click', () => {
    openSentenceGrammarSheet(sentence);
  });
  sheet.footer.querySelector('[data-ai]')?.addEventListener('click', () => {
    const data = state.analysisData;
    if (!app) return;
    openAiAssistant(app, {
      ...(app.aiContext || {}),
      kind: 'sentence',
      sentence,
      translation: app.aiContext?.translation || '',
      word: data?.token || word,
      meaning: data?.dictMeaning || data?.contextMeaning || '',
      phonetic: data?.phonetic || '',
      pos: data?.posLabel || '',
      lemma: data?.lemma || '',
      forms: data?.forms || '',
      role: data?.role || '',
      grammarPattern: data?.grammar?.patternLabel || '',
      nlpNote: (data?.notes || []).join('；'),
    });
  });

  speakText(word).catch(() => {});

  async function runAnalysis() {
    body.innerHTML = `
      <div class="sw-head">
        <div class="sw-word-line"><span class="sw-word">${esc(word)}</span></div>
        <div class="sw-loading">正在离线分析词性与句子结构…</div>
      </div>
    `;
    try {
      const analysis = await analyzeSentence(sentence);
      if (state.closed || activeSheet !== state) return;
      const target = analysis.words.find((w) => w.wordIndex === wordIndex)
        || analysis.words.find((w) => w.lower === word.toLowerCase());
      if (!target) {
        renderError(body, word, '没有在句子分析结果中找到这个单词，可能是分词边界差异。');
        return;
      }
      state.word = target.text;
      const entries = await loadEntriesForWord(target);
      if (state.closed || activeSheet !== state) return;
      const data = resolveWord({ analysis, wordIndex: target.wordIndex, entries });
      if (!data) {
        renderError(body, word, '没有生成单词解析结果。');
        return;
      }
      state.analysisData = data;
      renderResult(body, data, state);
    } catch (err) {
      if (state.closed || activeSheet !== state) return;
      renderError(body, word, err?.message || '离线分析失败');
      body.querySelector('[data-retry]')?.addEventListener('click', runAnalysis);
    }
  }

  await runAnalysis();
}
