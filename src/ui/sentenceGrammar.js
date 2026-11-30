import { analyzeSentence } from '../nlp/engine.js';
import { describeSentence } from '../nlp/resolve.js';
import { esc, openSheet } from './dom.js';

function row(label, value) {
  if (!value) return '';
  return `<div class="sg-row"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
}

function render(body, sentence, data, engine) {
  const confidenceLabel = data.confidence === 'high' ? '高' : data.confidence === 'medium' ? '中' : '低';
  body.innerHTML = `
    <div class="sg-sentence">${esc(sentence)}</div>
    <div class="sg-head">
      <div class="sg-pattern">${esc(data.patternLabel || '暂无法判断结构')}</div>
      <span class="sw-chip form">${esc(data.englishPattern || '')}</span>
      <span class="sw-chip confidence">置信度 ${esc(confidenceLabel)}</span>
    </div>

    <div class="sw-section">
      <div class="sw-section-title">句子成分</div>
      <div class="sg-rows">
        ${row('主语', data.subject)}
        ${row('谓语', data.predicate)}
        ${row('间接宾语', data.indirectObject)}
        ${row('直接宾语', data.directObject)}
        ${row('宾语补足语', data.objectComplement)}
        ${row('表语', data.subjectComplement)}
        ${row('时态', data.tense)}
        ${row('语态', data.voice)}
      </div>
    </div>

    ${data.adverbials?.length ? `
      <div class="sw-section">
        <div class="sw-section-title">状语 / 介词短语</div>
        <div class="sg-list">${data.adverbials.map((x) => `<span>${esc(x)}</span>`).join('')}</div>
      </div>
    ` : ''}

    ${data.clauses?.length ? `
      <div class="sw-section">
        <div class="sw-section-title">从句</div>
        ${data.clauses.map((c) => `
          <div class="sg-clause">
            <div class="sg-clause-head"><b>${esc(c.label)}</b>${c.tense ? `<span>${esc(c.tense)}</span>` : ''}</div>
            <div>${esc(c.text)}</div>
          </div>
        `).join('')}
      </div>
    ` : ''}

    ${data.nonFinite?.length ? `
      <div class="sw-section">
        <div class="sw-section-title">非谓语动词</div>
        <div class="sg-list">${data.nonFinite.map((x) => `<span>${esc(x)}</span>`).join('')}</div>
      </div>
    ` : ''}

    ${data.notes?.length ? `
      <div class="sw-section">
        <div class="sw-section-title">分析提示</div>
        <ul class="sw-notes">${data.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      </div>
    ` : ''}

    <div class="sw-sources">
      <div class="sw-source-title">分析来源</div>
      <div class="sw-source-row"><span>词性 / 原型</span><b>${esc(engine.name || 'winkNLP')} ${esc(engine.version || '')}（离线模型）</b></div>
      <div class="sw-source-row"><span>句子结构</span><b>规则浅层句法分析（非统计依存分析）</b></div>
      <div class="sw-source-row"><span>网络</span><b>不联网，不上传句子</b></div>
    </div>
  `;
}

export async function openSentenceGrammarSheet(sentence) {
  const text = String(sentence || '').trim();
  if (!text) return;
  const body = document.createElement('div');
  body.className = 'sentence-grammar-sheet';
  body.innerHTML = '<div class="sw-loading">正在离线分析整句结构…</div>';
  const sheet = openSheet({
    title: '整句分析',
    subtitle: '句型、成分、时态与从句',
    body,
    footer: '<button class="btn-primary" type="button" data-close>关闭</button>',
  });
  sheet.footer.querySelector('[data-close]').addEventListener('click', () => sheet.close());

  async function run() {
    body.innerHTML = '<div class="sw-loading">正在离线分析整句结构…</div>';
    try {
      const analysis = await analyzeSentence(text);
      const data = describeSentence(analysis.grammar);
      render(body, text, data, analysis.engine);
    } catch (err) {
      body.innerHTML = `<div class="sw-warn">整句分析失败：${esc(err?.message || '未知错误')}</div>
        <button class="btn-ghost" type="button" data-retry>重试分析</button>`;
      body.querySelector('[data-retry]')?.addEventListener('click', run);
    }
  }
  await run();
}
