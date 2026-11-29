import { getDictEntry } from '../data/dict.js';
import { getLemmaCandidates, resolveWord } from '../core/sentenceAnalysis.js';
import { speakText } from '../platform/tts/engine.js';
import { esc, openSheet, toast } from './dom.js';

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

async function loadEntries(word) {
  const lower = String(word || '').toLowerCase();
  const lemmas = [...new Set([lower, ...getLemmaCandidates(lower).map((c) => c.lemma)])];
  const entries = {};
  await Promise.all(lemmas.map(async (lemma) => {
    try {
      const entry = await getDictEntry(lemma);
      if (entry) entries[lemma] = entry;
    } catch (err) {
      // 词典查询失败时继续使用已取得的条目；不影响弹窗。
    }
  }));
  return { entries, directEntry: entries[lower] || null };
}

function renderResult(body, data) {
  const {
    token, lower, lemma, lemmaKnown, ambiguous, entry, phonetic, dictMeaning, dictPos,
    posLabel, formLabel, forms, contextMeaning, role, subject, object, time,
    usage, posConfidence,
  } = data;
  const headWord = token;
  const meaning = dictMeaning || entry?.meaning || '';
  const showLemma = lemmaKnown && lemma !== lower;
  const alternatives = (ambiguous || []).filter((item) => item && item !== lemma);
  body.innerHTML = `
    <div class="sw-head">
      <div class="sw-word-line">
        <span class="sw-word">${esc(headWord)}</span>
        <button class="sw-say" type="button" data-say aria-label="播放发音">🔊</button>
      </div>
      <div class="sw-chips">
        ${phonetic ? `<span class="sw-phonetic">${esc(phonetic)}</span>` : ''}
        ${chip(posLabel, 'pos')}
        ${showLemma ? chip(`原型 ${lemma}`, 'lemma') : ''}
        ${formLabel && formLabel !== '当前词形' && formLabel !== '原形' ? chip(formLabel, 'form') : ''}
      </div>
    </div>

    ${!lemmaKnown ? `
      <div class="sw-warn">词典暂未收录当前词形，原型暂无法确定。以下只展示能确认的信息，不猜测原型。</div>
    ` : ''}
    ${!entry ? `
      <div class="sw-warn">离线词典中没有找到 ${esc(showLemma ? lemma : lower)} 的释义${lemmaKnown && showLemma ? '（原型由不规则词形表确定）' : ''}。</div>
    ` : ''}
    ${alternatives.length ? `
      <div class="sw-warn">结合语境还可能对应：${esc(alternatives.join(' / '))}。当前优先展示 ${esc(lemma)}，请结合上下文判断。</div>
    ` : ''}

    ${section('中文释义', meaning ? `<div class="sw-meaning">${esc(meaning)}</div>` : '<div class="sw-empty">词典暂无释义</div>')}
    ${section('词形变化', forms ? `<div class="sw-forms">${esc(forms)}</div>` : '')}
    ${section('当前句子', `<div class="sw-sentence">${esc(data.sentence || '')}</div>`)}
    ${section('当前语境意思', `
      <div>${esc(contextMeaning)}</div>
      ${posConfidence !== 'high' ? '<div class="sw-muted">词性判断为规则推测，仅供参考。</div>' : ''}
    `)}
    ${section('语法作用', `
      <div class="sw-role">${esc(role || '暂无法可靠判断')}</div>
      <div class="sw-grammar">
        ${subject ? `<span>主语：${esc(subject)}</span>` : ''}
        ${object ? `<span>宾语：${esc(object)}</span>` : ''}
        ${time ? `<span>时间：${esc(time)}</span>` : ''}
        ${data.tense ? `<span>时态：${esc(data.tense)}</span>` : ''}
      </div>
    `)}
    ${section('用法说明', `<div class="sw-usage">${esc(usage)}</div>`)}
    ${dictPos ? `<div class="sw-dict-pos">词典词性：${esc(dictPos)}</div>` : ''}
  `;
  body.querySelector('[data-say]')?.addEventListener('click', async () => {
    const res = await speakText(activeSheet?.word || headWord).catch(() => null);
    if (!res?.ok) toast(res?.message || '发音失败');
  });
}

export async function openSentenceWordSheet(token, wordIndex, sentence) {
  const word = String(token || '').trim();
  if (!word) return;
  activeSheet?.sheet?.close();

  const body = document.createElement('div');
  body.className = 'sentence-word-sheet';
  body.innerHTML = `
    <div class="sw-head">
      <div class="sw-word-line"><span class="sw-word">${esc(word)}</span></div>
      <div class="sw-loading">正在查询词典与语境…</div>
    </div>
  `;
  const sheet = openSheet({
    title: '单词解析',
    subtitle: '点击单词查看语境用法',
    body,
    footer: `
      <button class="btn-ghost" type="button" data-close>关闭</button>
      <button class="btn-primary" type="button" data-speak>播放单词</button>
    `,
    onClose: () => {
      if (activeSheet?.sheet === sheet) activeSheet = null;
    },
  });
  const state = { sheet, word, wordIndex, sentence, closed: false };
  activeSheet = state;
  sheet.footer.querySelector('[data-close]').addEventListener('click', () => {
    state.closed = true;
    sheet.close();
  });
  sheet.footer.querySelector('[data-speak]').addEventListener('click', async () => {
    const res = await speakText(word).catch(() => null);
    if (!res?.ok) toast(res?.message || '发音失败');
  });

  speakText(word).catch(() => {});

  let data = null;
  try {
    const { entries, directEntry } = await loadEntries(word);
    data = resolveWord({ token: word, wordIndex, sentence, directEntry, entries });
  } catch (err) {
    data = {
      token: word, lower: word.toLowerCase(), lemma: word.toLowerCase(), lemmaKnown: false,
      ambiguous: [], entry: null, phonetic: '', dictMeaning: '', dictPos: '',
      posLabel: '', formLabel: '', forms: '', contextMeaning: '词典查询失败，但不影响关闭弹窗或手动播放发音。',
      role: '暂无法可靠判断', subject: '', object: '', time: '', tense: '', usage: '', posConfidence: 'low',
      sentence,
    };
  }
  if (state.closed || activeSheet !== state) return;
  renderResult(body, data);
}
