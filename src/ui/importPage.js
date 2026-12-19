import { listBanks, getTrack, createBankFromItems, kvGet, kvSet } from '../data/db.js';
import { enrichItems } from '../data/dict.js';
import { parseText, parseFile } from '../core/importer.js';
import { parseSentenceText, parseSentenceFile } from '../core/sentenceParser.js';
import { esc, toast, openSheet, confirmDialog } from './dom.js';

/** 从导入文件名推导默认词库/句库名称（去掉目录和最后一个扩展名） */
export function deriveBankNameFromFile(fileName) {
  const raw = String(fileName || '').trim();
  if (!raw) return '';
  const base = raw.split(/[\\/]/).pop() || '';
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  return stem.replace(/\s+/g, ' ').trim();
}

export async function renderImport(app) {
  const homeKind = await kvGet('homeKind', 'word');
  const state = {
    result: null,
    raw: '',
    kind: 'paste',
    fileName: '',
    splitBySpace: false,
    bankKind: homeKind === 'sentence' ? 'sentence' : 'word',
    pairMode: null,
  };

  app.root.innerHTML = `
    <div class="page import-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">导入</div>
        <div class="topbar-spacer"></div>
      </header>

      <div class="card import-card">
        <div class="kind-switch">
          <button class="kind-btn ${state.bankKind === 'word' ? 'active' : ''}" type="button" data-bank-kind="word">单词</button>
          <button class="kind-btn ${state.bankKind === 'sentence' ? 'active' : ''}" type="button" data-bank-kind="sentence">句子</button>
        </div>

        <label class="field-label" for="bank-name">名称</label>
        <input class="text-input" id="bank-name" value="我的词库" />

        <div class="field-label spaced" data-content-label>词条</div>
        <textarea class="paste-area" id="import-text"></textarea>
        <div class="muted" id="char-count">已输入 0 字</div>

        <div class="btn-row">
          <button class="btn-primary" type="button" data-action="parse">解析</button>
          <button class="btn-ghost" type="button" data-action="file">导入文件</button>
          <button class="btn-ghost" type="button" data-action="empty" data-empty>新建空清单</button>
        </div>

        <div class="muted parse-stats" id="parse-stats">还没有解析</div>
        <div id="preview"></div>

        <button class="btn-ghost wide" type="button" data-action="pair" hidden>改为两行一组</button>
        <button class="btn-ghost wide" type="button" data-action="split-space" hidden>按空格拆词</button>
        <button class="primary-btn wide" type="button" data-action="import" hidden>导入为新词库</button>

        <div class="format-tip" id="format-tip"></div>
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
  const pairBtn = $('[data-action="pair"]');
  const nameInput = $('#bank-name');
  let userEditedName = false;
  let autoFileName = '';

  nameInput.addEventListener('input', () => {
    const val = nameInput.value.trim();
    userEditedName = Boolean(val) && val !== autoFileName;
  });

  function updateStaticTexts() {
    const sentence = state.bankKind === 'sentence';
    $('#format-tip').innerHTML = sentence
      ? `<b>支持的句子写法</b><br />
         英文句子 中文翻译 · 英文 | 中文 · 英文 === 中文 · 英文 - 中文<br />
         两行一组（奇数行英文、偶数行中文）会自动识别，也可手动切换<br />
         也可以导入 TXT / CSV / JSON 文件`
      : `<b>支持的写法</b><br />
         apple 苹果 · give up 放弃 · abandon v. 放弃<br />
         也可以导入 TXT / CSV / JSON 文件`;
    textarea.placeholder = sentence
      ? '每行一句，例如：\nThe cat is sleeping. 猫在睡觉。\nHow are you? 你好吗？'
      : '每行一个词条，例如：\napple 苹果\ngive up 放弃';
    $('[data-content-label]').textContent = sentence ? '句子' : '词条';
    const currentName = nameInput.value.trim();
    if (!currentName || currentName === '我的词库' || currentName === '我的句库') {
      nameInput.value = sentence ? '我的句库' : '我的词库';
    }
    $('[data-empty]').textContent = sentence ? '新建空句库' : '新建空清单';
  }

  const updateCount = () => {
    countEl.textContent = `已输入 ${textarea.value.length} 字`;
  };

  async function collectExisting(kind) {
    const banks = await listBanks();
    const words = [];
    for (const bank of banks) {
      if ((bank.kind || 'word') !== kind) continue;
      const track = await getTrack(bank.id);
      if (track) words.push(...track.words);
    }
    return words;
  }

  function effectivePairs() {
    return !!state.result?.usePairs;
  }

  function renderPreview() {
    const sentence = state.bankKind === 'sentence';
    if (!state.result) {
      previewEl.innerHTML = '';
      importBtn.hidden = true;
      splitBtn.hidden = true;
      pairBtn.hidden = true;
      statsEl.textContent = '还没有解析';
      return;
    }

    const { items, stats } = state.result;
    const unit = sentence ? '句' : '词';
    statsEl.innerHTML = `解析 <b>${stats.total}</b> ${unit} · 新增 <b>${stats.newCount}</b> · 已有 <b>${stats.dupCount}</b>${state.fileName ? ` · ${esc(state.fileName)}` : ''}`;

    if (!items.length) {
      previewEl.innerHTML = '<div class="mini-empty">没有解析出内容</div>';
      importBtn.hidden = true;
      splitBtn.hidden = true;
      pairBtn.hidden = !sentence;
      return;
    }

    const shown = items.slice(0, 100).map((item) => `
      <div class="prow ${sentence ? 'prow-sentence' : ''}">
        <span class="prow-word">${esc(item.word)}</span>
        <span class="prow-meaning">${esc(item.meaning) || '<span class="muted">（无翻译）</span>'}</span>
        ${item.dup ? '<span class="badge">已有</span>' : ''}
      </div>
    `).join('');

    previewEl.innerHTML = `
      ${sentence ? `<div class="pair-hint">${effectivePairs() ? '已按两行一组识别' : '按每行/分隔符解析'}</div>` : ''}
      <div class="preview">
        ${shown}
        ${items.length > 100 ? `<div class="preview-more">只显示前 100 条，共 ${items.length} 条</div>` : ''}
      </div>
    `;
    importBtn.hidden = false;
    importBtn.textContent = sentence
      ? `导入为句库（${items.length} 句）`
      : `导入为新词库（${items.length} 词）`;
    splitBtn.hidden = sentence;
    splitBtn.textContent = state.splitBySpace ? '取消拆词' : '按空格拆词';
    pairBtn.hidden = !sentence || !items.length || (state.kind !== 'paste' && state.kind !== 'txt');
    pairBtn.textContent = effectivePairs() ? '改为逐行解析' : '改为两行一组';
  }

  async function parseNow(raw, kind) {
    try {
      const existingWords = await collectExisting(state.bankKind);
      if (state.bankKind === 'sentence') {
        const existingSentences = existingWords.map((w) => w.word);
        state.result = kind === 'paste' || kind === 'txt'
          ? parseSentenceText(raw, { existingSentences, pairMode: state.pairMode })
          : parseSentenceFile(kind, raw, { existingSentences });
      } else {
        state.result = kind === 'paste'
          ? parseText(raw, { existingWords, splitBySpace: state.splitBySpace })
          : parseFile(kind, raw, { existingWords, splitBySpace: state.splitBySpace });
      }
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
  updateStaticTexts();

  $('[data-action="back"]').addEventListener('click', () => app.navigate('home'));

  app.root.querySelectorAll('[data-bank-kind]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = btn.dataset.bankKind === 'sentence' ? 'sentence' : 'word';
      if (next === state.bankKind) return;
      state.bankKind = next;
      state.pairMode = null;
      state.splitBySpace = false;
      app.root.querySelectorAll('[data-bank-kind]').forEach((b) => b.classList.toggle('active', b === btn));
      updateStaticTexts();
      if (state.raw || textarea.value.trim()) {
        await parseNow(state.raw || textarea.value, state.kind);
      } else {
        state.result = null;
        renderPreview();
      }
    });
  });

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
    const kind = lower.endsWith('.json')
      ? 'json'
      : (lower.endsWith('.csv') ? 'csv' : 'txt');
    state.fileName = file.name;
    state.pairMode = null;
    const derivedName = deriveBankNameFromFile(file.name);
    const currentName = nameInput.value.trim();
    const isDefaultOrAuto = !currentName
      || currentName === '我的词库'
      || currentName === '我的句库'
      || (autoFileName && currentName === autoFileName);
    if (derivedName && (!userEditedName || isDefaultOrAuto)) {
      nameInput.value = derivedName;
      autoFileName = derivedName;
      userEditedName = false;
    }
    textarea.value = text;
    updateCount();
    await parseNow(text, kind);
    event.target.value = '';
  });

  pairBtn.addEventListener('click', async () => {
    state.pairMode = !effectivePairs();
    await parseNow(state.raw || textarea.value, state.kind === 'paste' ? 'paste' : state.kind);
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
    const sentence = state.bankKind === 'sentence';
    const name = nameInput.value.trim() || (sentence ? '未命名句库' : '未命名词库');
    try {
      const items = sentence
        ? state.result.items
        : await enrichItems(state.result.items);
      const { bank } = await createBankFromItems(name, items, { kind: state.bankKind });
      await app.setCurrentBankId(bank.id);
      await kvSet('homeKind', state.bankKind);
      toast(`已导入「${bank.name}」${items.length} ${sentence ? '句' : '词'}`);
      app.navigate('home');
    } catch (err) {
      toast(err.message || '导入失败');
    }
  });

  $('[data-action="empty"]').addEventListener('click', () => {
    const sentence = state.bankKind === 'sentence';
    const body = document.createElement('div');
    body.innerHTML = `
      <label class="field-label" for="empty-name">${sentence ? '句库名' : '词库名'}</label>
      <input class="text-input" id="empty-name" value="${sentence ? '我的句库' : '我的词库'}" />
    `;
    const sheet = openSheet({
      title: sentence ? '新建空句库' : '新建空清单',
      subtitle: sentence ? '先建一个空句库，之后再补充句子' : '先建一个空词库，之后再补充单词',
      body,
      footer: '<button class="primary-btn wide" type="button" data-create>创建</button>',
    });
    sheet.footer.querySelector('[data-create]').addEventListener('click', async () => {
      const name = body.querySelector('#empty-name').value.trim()
        || (sentence ? '未命名句库' : '未命名词库');
      try {
        const { bank } = await createBankFromItems(name, [], { kind: state.bankKind });
        await app.setCurrentBankId(bank.id);
        await kvSet('homeKind', state.bankKind);
        sheet.close();
        toast(sentence ? '空句库已创建' : '空词库已创建');
        app.navigate('home');
      } catch (err) {
        toast(err.message || '创建失败');
      }
    });
  });
}
