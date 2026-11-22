import {
  getBank,
  getCurrentTrackId,
  getTrack,
  toggleMark,
  clearKnown,
} from '../data/db.js';
import { esc, toast, openSheet, confirmDialog } from './dom.js';
import { speak } from '../platform/speech.js';

function simplePage(app, title, sub) {
  app.root.innerHTML = `
    <div class="page">
      <div class="empty-state">
        <div class="empty-title">${esc(title)}</div>
        <div class="empty-sub">${esc(sub)}</div>
        <button class="primary-btn" type="button" data-home>返回首页</button>
      </div>
    </div>
  `;
  app.root.querySelector('[data-home]').addEventListener('click', () => app.navigate('home'));
  app.setCleanup(null);
}

export async function renderWordList(app) {
  const bankId = await app.getCurrentBankId();
  const bank = bankId ? await getBank(bankId) : null;
  if (!bank) {
    simplePage(app, '还没有词库', '先导入一个词库再来看词表');
    return;
  }
  const trackId = await getCurrentTrackId(bankId);
  const track = await getTrack(trackId);
  if (!track || !track.words.length) {
    simplePage(app, '词表还是空的', '先导入单词再来');
    return;
  }

  const progress = track.progress || {};
  const plan = track.plan;
  const partCount = plan?.partCount || Math.max(0, ...track.words.map((w) => Number(w.part) || 0));
  const order = new Map(track.words.map((w, i) => [w.id, i]));
  const state = {
    tab: 'all',
    part: 0,
    search: '',
    showWord: true,
    showMeaning: true,
    showSyllable: true,
  };

  const markedCount = () => track.words.filter((w) => progress[w.id]?.marked).length;
  const knownCount = () => track.words.filter((w) => progress[w.id]?.known).length;

  app.root.innerHTML = `
    <div class="page wordlist-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">${esc(bank.name)} · 词表</div>
        <button class="topbar-text-btn" type="button" data-selftest>自测</button>
      </header>

      <div class="wl-tools">
        <button class="mini-chip active" type="button" data-toggle="word">单词</button>
        <button class="mini-chip active" type="button" data-toggle="meaning">释义</button>
        <button class="mini-chip active" type="button" data-toggle="syllable">音节</button>
      </div>

      <input class="text-input wl-search" id="wl-search" placeholder="输入单词或中文释义，搜整个词库" />

      <div class="wl-tabs">
        <button class="wl-tab active" type="button" data-tab="all">全部</button>
        <button class="wl-tab" type="button" data-tab="marked">标记 <span data-count="marked">${markedCount()}</span></button>
        <button class="wl-tab" type="button" data-tab="known">已认识 <span data-count="known">${knownCount()}</span></button>
        <button class="wl-quick" type="button" data-quick>速刷</button>
      </div>

      <button class="wl-clear" type="button" data-clear hidden>移除已认识</button>
      <div class="wl-parts" id="wl-parts"></div>
      <div class="wl-list" id="wl-rows"></div>
    </div>
  `;

  const $ = (sel) => app.root.querySelector(sel);
  const rowsEl = $('#wl-rows');
  const partsEl = $('#wl-parts');
  const clearBtn = $('[data-clear]');
  const searchEl = $('#wl-search');

  function filteredWords() {
    const q = state.search.trim().toLowerCase();
    let list = track.words;
    if (state.tab === 'marked') list = list.filter((w) => progress[w.id]?.marked);
    if (state.tab === 'known') list = list.filter((w) => progress[w.id]?.known);
    if (state.part) list = list.filter((w) => Number(w.part) === state.part);
    if (q) {
      list = list.filter((w) => (
        String(w.word || '').toLowerCase().includes(q)
        || String(w.meaning || '').toLowerCase().includes(q)
      ));
    }
    return list.slice().sort((a, b) => (
      (Number(a.part) - Number(b.part))
      || ((order.get(a.id) || 0) - (order.get(b.id) || 0))
    ));
  }

  function rowHtml(word) {
    const p = progress[word.id] || {};
    const marked = !!p.marked;
    const partTag = Number(word.part) ? `第${word.part}份` : '未分份';
    return `
      <div class="wl-row" data-row="${word.id}">
        <div class="wl-left">
          <span class="wl-part">${partTag}</span>
          ${state.showWord ? `
            <button class="wl-word" type="button" data-speak="${word.id}">${esc(word.word)}</button>
            ${word.phonetic ? `<div class="wl-phonetic">${esc(word.phonetic)}</div>` : ''}
            ${state.showSyllable && word.syllables ? `<div class="wl-syllable">${esc(word.syllables)}</div>` : ''}
          ` : ''}
        </div>
        ${state.showMeaning ? `<div class="wl-meaning">${esc(word.meaning) || '—'}</div>` : ''}
        <button class="wl-mark ${marked ? 'on' : ''}" type="button" data-mark="${word.id}">
          ${marked ? '已在难词本' : '加入难词本'}
        </button>
      </div>
    `;
  }

  function renderRows() {
    const list = filteredWords();
    rowsEl.innerHTML = list.length
      ? list.map(rowHtml).join('')
      : `<div class="mini-empty">${state.search ? '没有找到匹配的单词' : '这里还没有单词'}</div>`;
    app.root.querySelectorAll('[data-count="marked"]').forEach((el) => { el.textContent = markedCount(); });
    app.root.querySelectorAll('[data-count="known"]').forEach((el) => { el.textContent = knownCount(); });
    clearBtn.hidden = state.tab !== 'known';
  }

  function renderParts() {
    const chips = [`<button class="part-chip ${state.part === 0 ? 'active' : ''}" type="button" data-part="0">全部</button>`];
    const visible = Math.min(partCount, 6);
    for (let i = 1; i <= visible; i += 1) {
      chips.push(`<button class="part-chip ${state.part === i ? 'active' : ''}" type="button" data-part="${i}">第${i}份</button>`);
    }
    if (partCount > visible) {
      chips.push('<button class="part-chip" type="button" data-part-more>…</button>');
    }
    partsEl.innerHTML = chips.join('');
  }

  function openPartsSheet() {
    const body = document.createElement('div');
    body.className = 'part-sheet';
    body.innerHTML = `
      <button class="part-chip ${state.part === 0 ? 'active' : ''}" type="button" data-part="0">全部</button>
      ${Array.from({ length: partCount }, (_, i) => i + 1).map((i) => `
        <button class="part-chip ${state.part === i ? 'active' : ''}" type="button" data-part="${i}">第${i}份</button>
      `).join('')}
    `;
    const sheet = openSheet({ title: '按份筛选', body });
    body.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-part]');
      if (!btn) return;
      state.part = Number(btn.dataset.part);
      sheet.close();
      renderParts();
      renderRows();
    });
  }

  partsEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-part-more]')) {
      openPartsSheet();
      return;
    }
    const btn = e.target.closest('[data-part]');
    if (!btn) return;
    state.part = Number(btn.dataset.part);
    renderParts();
    renderRows();
  });

  app.root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tab = btn.dataset.tab;
      app.root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      renderRows();
    });
  });

  app.root.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.toggle;
      if (key === 'word') state.showWord = !state.showWord;
      if (key === 'meaning') state.showMeaning = !state.showMeaning;
      if (key === 'syllable') state.showSyllable = !state.showSyllable;
      btn.classList.toggle('active', state[key === 'word' ? 'showWord' : key === 'meaning' ? 'showMeaning' : 'showSyllable']);
      renderRows();
    });
  });

  searchEl.addEventListener('input', () => {
    state.search = searchEl.value;
    renderRows();
  });

  $('[data-quick]').addEventListener('click', () => app.navigate('quickbrush'));
  $('[data-selftest]').addEventListener('click', () => app.navigate('self-test'));

  clearBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '移除已认识？',
      message: '会把这些词从「已认识」里移除，重新进入学习计划。',
      confirmText: '移除',
      danger: true,
    });
    if (!ok) return;
    const n = await clearKnown(trackId);
    toast(`已移除 ${n} 个已认识`);
    renderRows();
  });

  rowsEl.addEventListener('click', async (e) => {
    const speakBtn = e.target.closest('[data-speak]');
    if (speakBtn) {
      const word = track.words.find((w) => w.id === speakBtn.dataset.speak);
      if (word && !speak(word.word)) toast('系统 TTS 不可用');
      return;
    }
    const markBtn = e.target.closest('[data-mark]');
    if (!markBtn) return;
    const word = track.words.find((w) => w.id === markBtn.dataset.mark);
    if (!word) return;
    try {
      const p = await toggleMark(trackId, word.id, word.part);
      progress[word.id] = p;
      if (navigator.vibrate) navigator.vibrate(20);
      toast(p.marked ? '已加入难词本' : '已移出难词本');
      renderRows();
    } catch (err) {
      toast(err.message || '标记失败');
    }
  });

  app.root.querySelector('[data-action="back"]').addEventListener('click', () => app.navigate('home'));
  app.setCleanup(null);
  renderParts();
  renderRows();
}
