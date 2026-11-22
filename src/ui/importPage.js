import { listBanks, getTrack, createBankFromItems } from '../data/db.js';
import { enrichItems } from '../data/dict.js';
import { parseText, parseFile } from '../core/importer.js';
import { esc, toast, openSheet, confirmDialog } from './dom.js';

export async function renderImport(app) {
  const state = {
    result: null,
    raw: '',
    kind: 'paste',
    fileName: '',
    splitBySpace: false,
  };

  app.root.innerHTML = `
    <div class="page import-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">导入词库</div>
        <div class="topbar-spacer"></div>
      </header>

      <div class="card import-card">
        <label class="field-label" for="bank-name">词库名</label>
        <input class="text-input" id="bank-name" value="我的词库" />

        <div class="field-label spaced">词条</div>
        <textarea class="paste-area" id="import-text" placeholder="每行一个词条，例如：&#10;apple 苹果&#10;give up 放弃"></textarea>
        <div class="muted" id="char-count">已输入 0 字</div>

        <div class="btn-row">
          <button class="btn-primary" type="button" data-action="parse">解析</button>
          <button class="btn-ghost" type="button" data-action="file">导入文件</button>
          <button class="btn-ghost" type="button" data-action="empty">新建空清单</button>
        </div>

        <div class="muted parse-stats" id="parse-stats">还没有解析</div>
        <div id="preview"></div>

        <button class="btn-ghost wide" type="button" data-action="split-space" hidden>按空格拆词</button>
        <button class="primary-btn wide" type="button" data-action="import" hidden>导入为新词库</button>

        <div class="format-tip">
          <b>支持的写法</b><br />
          apple 苹果 · give up 放弃 · abandon v. 放弃<br />
          也可以导入 TXT / CSV / JSON 文件
        </div>
      </div>

      <input type="file" id="file-input" hidden accept=".txt,.csv,.json,text/plain,text/csv,application/json" />
    </div>
  `;

  const $ = (sel) => app.root.querySelector(sel);
  const textarea = $('#import-text');
  const countEl = $('#char-count');
  const statsEl = $('#parse-stats');
  const previewEl = $('#preview');
  const importBtn = $('[data-action="import"]');
  const splitBtn = $('[data-action="split-space"]');

  const updateCount = () => {
    countEl.textContent = `已输入 ${textarea.value.length} 字`;
  };

  async function collectExistingWords() {
    const banks = await listBanks();
    const words = [];
    for (const bank of banks) {
      const track = await getTrack(bank.id);
      if (track) words.push(...track.words);
    }
    return words;
  }

  function renderPreview() {
    if (!state.result) {
      previewEl.innerHTML = '';
      importBtn.hidden = true;
      splitBtn.hidden = true;
      statsEl.textContent = '还没有解析';
      return;
    }

    const { items, stats } = state.result;
    statsEl.innerHTML = `解析 <b>${stats.total}</b> 条 · 新增 <b>${stats.newCount}</b> · 已有 <b>${stats.dupCount}</b>${state.fileName ? ` · ${esc(state.fileName)}` : ''}`;

    if (!items.length) {
      previewEl.innerHTML = '<div class="mini-empty">没有解析出词条</div>';
      importBtn.hidden = true;
      splitBtn.hidden = true;
      return;
    }

    const shown = items.slice(0, 100).map((item) => `
      <div class="prow">
        <span class="prow-word">${esc(item.word)}</span>
        <span class="prow-meaning">${esc(item.meaning) || '<span class="muted">（无释义）</span>'}</span>
        ${item.dup ? '<span class="badge">已有</span>' : ''}
      </div>
    `).join('');

    previewEl.innerHTML = `
      <div class="preview">
        ${shown}
        ${items.length > 100 ? `<div class="preview-more">只显示前 100 条，共 ${items.length} 条</div>` : ''}
      </div>
    `;
    importBtn.hidden = false;
    importBtn.textContent = `导入为新词库（${items.length} 词）`;
    splitBtn.hidden = false;
    splitBtn.textContent = state.splitBySpace ? '取消拆词' : '按空格拆词';
  }

  async function parseNow(raw, kind) {
    try {
      const existingWords = await collectExistingWords();
      state.result = kind === 'paste'
        ? parseText(raw, { existingWords, splitBySpace: state.splitBySpace })
        : parseFile(kind, raw, { existingWords, splitBySpace: state.splitBySpace });
      state.raw = raw;
      state.kind = kind;
      renderPreview();
    } catch (err) {
      state.result = null;
      renderPreview();
      toast(err.message || '解析失败');
    }
  }

  textarea.addEventListener('input', updateCount);
  updateCount();

  $('[data-action="back"]').addEventListener('click', () => app.navigate('home'));

  $('[data-action="parse"]').addEventListener('click', async () => {
    state.fileName = '';
    await parseNow(textarea.value, 'paste');
  });

  $('[data-action="file"]').addEventListener('click', () => {
    $('#file-input').click();
  });

  $('#file-input').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lower = file.name.toLowerCase();
    const kind = lower.endsWith('.json') ? 'json' : lower.endsWith('.csv') ? 'csv' : 'txt';
    state.fileName = file.name;
    textarea.value = text;
    updateCount();
    await parseNow(text, kind);
    event.target.value = '';
  });

  splitBtn.addEventListener('click', async () => {
    if (!state.splitBySpace) {
      const ok = await confirmDialog({
        title: '按空格拆词？',
        message: '会把像「apple banana cherry」这样的行拆成 3 个单词。注意：give up 这类词组也会被拆开，请谨慎使用。',
        confirmText: '仍然拆词',
        danger: true,
      });
      if (!ok) return;
      state.splitBySpace = true;
    } else {
      state.splitBySpace = false;
    }
    await parseNow(state.raw || textarea.value, state.kind);
  });

  importBtn.addEventListener('click', async () => {
    if (!state.result?.items.length) return;
    const name = $('#bank-name').value.trim() || '未命名词库';
    try {
      const items = await enrichItems(state.result.items);
      const { bank } = await createBankFromItems(name, items);
      await app.setCurrentBankId(bank.id);
      toast(`已导入「${bank.name}」${items.length} 词`);
      app.navigate('home');
    } catch (err) {
      toast(err.message || '导入失败');
    }
  });

  $('[data-action="empty"]').addEventListener('click', () => {
    const body = document.createElement('div');
    body.innerHTML = `
      <label class="field-label" for="empty-name">词库名</label>
      <input class="text-input" id="empty-name" value="我的词库" />
    `;
    const sheet = openSheet({
      title: '新建空清单',
      subtitle: '先建一个空词库，之后再补充单词',
      body,
      footer: '<button class="primary-btn wide" type="button" data-create>创建</button>',
    });
    sheet.footer.querySelector('[data-create]').addEventListener('click', async () => {
      const name = body.querySelector('#empty-name').value.trim() || '未命名词库';
      try {
        const { bank } = await createBankFromItems(name, []);
        await app.setCurrentBankId(bank.id);
        sheet.close();
        toast('空词库已创建');
        app.navigate('home');
      } catch (err) {
        toast(err.message || '创建失败');
      }
    });
  });
}
