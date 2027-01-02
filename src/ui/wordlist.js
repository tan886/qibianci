import {
  getBank,
  getCurrentTrackId,
  getTrack,
  toggleMark,
  clearKnown,
  addWordToBank,
  addWordToUnifiedHardBank,
  updateWordInBank,
  deleteWordFromBank,
  deleteBank,
  isUnifiedHardBank,
} from '../data/db.js';
import {
  getHardMetaMap,
  summarizeHardTiers,
  getWatchStageLabel,
  formatDueRemaining,
  isWatchDue,
  normalizeWordKey,
  reopenGraduatedWord,
  WATCH_TOTAL_STAGES,
} from '../data/hardMeta.js';
import { enrichWords, getDictEntry, formatPos } from '../data/dict.js';
import {
  formatCollocationLines,
  parseCollocationInput,
} from '../core/collocations.js';
import {
  getWordCollocationsMap,
  resolveWordCollocations,
  saveWordCollocations,
  fetchOnlineCollocations,
  batchImportCollocationsForWords,
} from '../data/collocationsStore.js';
import { openCollocationEditorSheet } from './collocationSheet.js';
import { invalidateSentenceAnalysis } from '../nlp/engine.js';
import { esc, toast, openSheet, confirmDialog } from './dom.js';
import { speak, cleanCollocationSpeech } from '../platform/speech.js';
import { exportBankToTxt } from '../platform/bankExport.js';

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
  const sentence = (bank.kind || 'word') === 'sentence';
  const bankWord = sentence ? '句库' : '词库';
  const itemName = sentence ? '句子' : '单词';
  if (!track || !track.words.length) {
    app.root.innerHTML = `
      <div class="page wordlist-page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
          <div class="topbar-title">${esc(bank.name)} · ${sentence ? '句表' : '词表'}</div>
          <div class="topbar-actions">
            <button class="topbar-text-btn" type="button" data-add-word>${sentence ? '+ 加句' : '+ 加词'}</button>
          </div>
        </header>
        <div class="empty-state">
          <div class="empty-title">${sentence ? '句表' : '词表'}还是空的</div>
          <div class="empty-sub">可以直接手动添加${itemName}、导入新文件，或删除这个空${bankWord}</div>
          <div class="empty-actions">
            <button class="primary-btn wide" type="button" data-add-word>${sentence ? '+ 添加句子' : '+ 添加单词'}</button>
            <button class="ghost-btn wide" type="button" data-go-import>去导入文件</button>
            <button class="ghost-btn wide danger-text" type="button" data-delete-bank>删除该${bankWord}</button>
          </div>
        </div>
      </div>
    `;
    app.root.querySelector('[data-action="back"]').addEventListener('click', () => app.navigate('home'));
    app.root.querySelectorAll('[data-add-word]').forEach((btn) => {
      btn.addEventListener('click', () => openAddWord());
    });
    app.root.querySelector('[data-go-import]').addEventListener('click', () => app.navigate('import'));
    app.root.querySelector('[data-delete-bank]').addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: `删除${bankWord}？`,
        message: `「${bank.name}」的两条轨道和全部进度都会被删除。`,
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      await deleteBank(bank.id);
      await app.setCurrentBankId('');
      toast(`${bankWord}已删除`);
      app.navigate('home');
    });
    app.setCleanup(null);
    return;
  }

  const progress = track.progress || {};
  const plan = track.plan;
  const unit = sentence ? '句' : '词';
  const unifiedHard = isUnifiedHardBank(bank);
  let hardMetaMap = unifiedHard ? await getHardMetaMap() : {};
  let collocationsMap = sentence ? {} : await getWordCollocationsMap();
  const displayMap = sentence ? null : await enrichWords(track.words);
  const partCount = plan?.partCount || Math.max(0, ...track.words.map((w) => Number(w.part) || 0));
  const order = new Map(track.words.map((w, i) => [w.id, i]));
  const reqTab = app.getQuery?.()?.get('tab');
  const reqStage = app.getQuery?.()?.get('stage');
  const state = {
    tab: (reqTab === 'marked' || reqTab === 'known') ? reqTab : 'all',
    part: 0,
    watchStageFilter: (reqStage === '0' || reqStage === '1' || reqStage === '2') ? Number(reqStage) : -1,
    sort: 'default',
    search: '',
    showWord: true,
    showMeaning: true,
    showSyllable: true,
    expandedMeanings: new Set(),
    visibleLimit: 120,
  };
  if (unifiedHard && (reqTab === 'hard' || reqTab === 'watching' || reqTab === 'graduated')) {
    state.tab = reqTab;
  }
  const BATCH_SIZE = 120;
  let searchTimer = 0;
  let loadMoreObserver = null;
  let currentList = [];

  const markedCount = () => track.words.filter((w) => progress[w.id]?.marked).length;
  const knownCount = () => track.words.filter((w) => progress[w.id]?.known).length;
  const tierCounts = () => summarizeHardTiers(track.words, hardMetaMap);

  app.root.innerHTML = `
    <div class="page wordlist-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">${esc(bank.name)} · ${sentence ? '句表' : '词表'}</div>
        <div class="topbar-actions">
          ${sentence ? '' : '<button class="topbar-text-btn" type="button" data-selftest>自测</button>'}
          <button class="topbar-text-btn" type="button" data-add-word>${sentence ? '+ 加句' : '+ 加词'}</button>
        </div>
      </header>

      <div class="wl-tools">
        <button class="mini-chip active" type="button" data-toggle="word">${sentence ? '句子' : '单词'}</button>
        <button class="mini-chip active" type="button" data-toggle="meaning">${sentence ? '译文' : '释义'}</button>
        ${sentence ? '' : '<button class="mini-chip active" type="button" data-toggle="syllable">音节</button>'}
        ${sentence ? '' : '<button class="mini-chip" type="button" data-sort>原序</button>'}
        ${sentence ? '' : '<button class="mini-chip" type="button" data-batch-colloc>⚡ 一键导入搭配</button>'}
        <button class="mini-chip" type="button" data-export-txt>导出 TXT</button>
      </div>

      <input class="text-input wl-search" id="wl-search" placeholder="${sentence ? '输入句子或中文译文，搜整个句库' : '输入单词或中文释义，搜整个词库'}" />

      <div class="wl-tabs">
        ${unifiedHard ? `
          <button class="wl-tab ${state.tab === 'all' ? 'active' : ''}" type="button" data-tab="all">全部</button>
          <button class="wl-tab ${state.tab === 'hard' ? 'active' : ''}" type="button" data-tab="hard">难词 <span data-count="hard">${tierCounts().hardList.length}</span></button>
          <button class="wl-tab ${state.tab === 'watching' ? 'active' : ''}" type="button" data-tab="watching">观察中 <span data-count="watching">${tierCounts().watchingList.length}</span></button>
          <button class="wl-tab ${state.tab === 'graduated' ? 'active' : ''}" type="button" data-tab="graduated">已毕业 <span data-count="graduated">${tierCounts().graduatedList.length}</span></button>
        ` : `
          <button class="wl-tab ${state.tab === 'all' ? 'active' : ''}" type="button" data-tab="all">全部</button>
          <button class="wl-tab ${state.tab === 'marked' ? 'active' : ''}" type="button" data-tab="marked">标记 <span data-count="marked">${markedCount()}</span></button>
          <button class="wl-tab ${state.tab === 'known' ? 'active' : ''}" type="button" data-tab="known">已认识 <span data-count="known">${knownCount()}</span></button>
          <button class="wl-quick" type="button" data-quick>速刷</button>
        `}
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
    if (unifiedHard && state.tab === 'graduated') {
      return tierCounts().graduatedList
        .filter((m) => !q || m.word.toLowerCase().includes(q) || String(m.meaning || '').toLowerCase().includes(q))
        .map((m) => ({
          id: `grad_${normalizeWordKey(m.word)}`,
          word: m.word,
          meaning: m.meaning || '',
          sourceBankName: m.sourceBankName || '',
          _graduatedMeta: m,
        }));
    }
    let list = track.words;
    if (unifiedHard && state.tab === 'hard') {
      list = list.filter((w) => (hardMetaMap[normalizeWordKey(w.word)]?.tier || 'hard') !== 'watching');
    } else if (unifiedHard && state.tab === 'watching') {
      list = list.filter((w) => {
        const hm = hardMetaMap[normalizeWordKey(w.word)];
        if (hm?.tier !== 'watching') return false;
        if (state.watchStageFilter >= 0) {
          const st = Math.max(0, Math.min(WATCH_TOTAL_STAGES - 1, Number(hm.watchStage) || 0));
          return st === state.watchStageFilter;
        }
        return true;
      });
    } else {
      if (state.tab === 'marked') list = list.filter((w) => progress[w.id]?.marked);
      if (state.tab === 'known') list = list.filter((w) => progress[w.id]?.known);
    }
    if (state.part) list = list.filter((w) => Number(w.part) === state.part);
    if (q) {
      list = list.filter((w) => {
        const display = displayMap?.get(w.id) || w;
        return String(display.word || '').toLowerCase().includes(q)
          || String(display.meaning || '').toLowerCase().includes(q);
      });
    }
    if (state.sort === 'az') {
      return list.slice().sort((a, b) => String(a.word || '').localeCompare(String(b.word || '')));
    }
    return list.slice().sort((a, b) => (order.get(a.id) || 0) - (order.get(b.id) || 0));
  }

  function rowHtml(word) {
    if (word._graduatedMeta) {
      const m = word._graduatedMeta;
      return `
        <div class="wl-row" data-row="${esc(word.id)}">
          <div class="wl-row-top">
            <div class="wl-row-head">
              <span class="wl-part mc-tier-chip graduated">已毕业</span>
              <span class="wl-word">${esc(m.word)}</span>
              ${m.sourceBankName ? `<span class="wl-phonetic">${esc(m.sourceBankName)}</span>` : ''}
            </div>
            <div class="wl-row-actions">
              <button class="mini-chip active" type="button" data-reopen-grad="${esc(m.word)}">拉回难词</button>
            </div>
          </div>
          <div class="wl-meaning">${esc(m.meaning || '—')}</div>
        </div>
      `;
    }
    const p = progress[word.id] || {};
    const marked = !!p.marked;
    const hMeta = unifiedHard ? hardMetaMap[normalizeWordKey(word.word)] : null;
    let tierBadge = '';
    if (unifiedHard) {
      if (hMeta?.tier === 'watching') {
        tierBadge = `<span class="wl-part mc-tier-chip ${isWatchDue(hMeta) ? 'due' : 'watching'}">观察 ${(Number(hMeta.watchStage) || 0) + 1}/${WATCH_TOTAL_STAGES} · ${esc(formatDueRemaining(hMeta))}</span>`;
      }
    } else if (partCount > 1 && Number(word.part) > 0) {
      tierBadge = `<span class="wl-part">第${word.part}份</span>`;
    }
    const display = displayMap?.get(word.id) || word;
    const fullMeaning = String(display.meaning || '');
    const isLong = fullMeaning.length > 90;
    const expanded = state.expandedMeanings.has(word.id);
    const shownMeaning = isLong && !expanded ? `${fullMeaning.slice(0, 90)}…` : fullMeaning;
    const collocItems = sentence ? [] : resolveWordCollocations(display, collocationsMap, { limit: 2 }).items;
    const collocHtml = collocItems.length
      ? `<div class="wl-colloc-line">
          <span class="wl-colloc-badge">搭配</span>
          ${collocItems.map((it) => `<button class="wl-colloc-chip" type="button" data-speak-phrase="${esc(it.phrase)}"><b>${esc(it.phrase)}</b>${it.zh ? ` <span>${esc(it.zh)}</span>` : ''}</button>`).join('')}
          <button class="wl-colloc-plus" type="button" data-colloc="${word.id}" aria-label="编辑固定搭配">+</button>
        </div>`
      : '';
    return `
      <div class="wl-row" data-row="${word.id}">
        <div class="wl-row-top">
          <div class="wl-row-head">
            ${state.showWord ? `
              <button class="wl-word ${sentence ? 'sentence' : ''}" type="button" data-speak="${word.id}">${esc(display.word)}</button>
              ${!sentence && display.phonetic ? `<span class="wl-phonetic">${esc(display.phonetic)}</span>` : ''}
              ${!sentence && state.showSyllable && display.syllables ? `<span class="wl-syllable">${esc(display.syllables)}</span>` : ''}
            ` : ''}
            ${tierBadge}
          </div>
          <div class="wl-row-actions">
            ${unifiedHard
              ? `<button class="wl-icon-btn danger" type="button" data-del="${word.id}" aria-label="移出难词本" title="移出难词本">×</button>`
              : `<button class="wl-icon-btn wl-star ${marked ? 'on' : ''}" type="button" data-mark="${word.id}" aria-label="${marked ? '移出难词本' : '加入难词本'}" title="${marked ? '已在难词本' : '加入难词本'}">${marked ? '★' : '☆'}</button>`}
            <button class="wl-icon-btn" type="button" data-edit="${word.id}" aria-label="${sentence ? '编辑句子' : '编辑单词'}">✎</button>
          </div>
        </div>
        ${state.showMeaning ? `
          <div class="wl-meaning">
            ${esc(shownMeaning) || '—'}
            ${isLong ? `<button class="wl-expand" type="button" data-expand="${word.id}">${expanded ? '收起' : '展开'}</button>` : ''}
          </div>
          ${collocHtml}
        ` : ''}
      </div>
    `;
  }

  function disconnectLoadMore() {
    if (loadMoreObserver) {
      loadMoreObserver.disconnect();
      loadMoreObserver = null;
    }
  }

  function appendMoreRows() {
    const moreBtn = rowsEl.querySelector('[data-load-more]');
    if (!moreBtn) return;
    const prev = state.visibleLimit;
    state.visibleLimit = Math.min(currentList.length, prev + BATCH_SIZE);
    const sliceHtml = currentList.slice(prev, state.visibleLimit).map(rowHtml).join('');
    moreBtn.insertAdjacentHTML('beforebegin', sliceHtml);
    const remain = currentList.length - state.visibleLimit;
    if (remain > 0) {
      moreBtn.textContent = `加载更多（剩余 ${remain} ${unit}）`;
    } else {
      disconnectLoadMore();
      moreBtn.remove();
    }
  }

  function renderRows({ resetLimit = false } = {}) {
    if (resetLimit) state.visibleLimit = BATCH_SIZE;
    disconnectLoadMore();
    const list = filteredWords();
    currentList = list;
    const shown = list.slice(0, state.visibleLimit);
    const remain = list.length - shown.length;
    const moreHtml = remain > 0
      ? `<button class="ghost-btn wide" type="button" data-load-more>加载更多（剩余 ${remain} ${unit}）</button>`
      : '';
    rowsEl.innerHTML = list.length
      ? `${shown.map(rowHtml).join('')}${moreHtml}`
      : `<div class="mini-empty">${state.search ? '没有找到匹配的单词' : '这里还没有单词'}</div>`;
    app.root.querySelectorAll('[data-count="marked"]').forEach((el) => { el.textContent = markedCount(); });
    app.root.querySelectorAll('[data-count="known"]').forEach((el) => { el.textContent = knownCount(); });
    if (unifiedHard) {
      const tc = tierCounts();
      app.root.querySelectorAll('[data-count="hard"]').forEach((el) => { el.textContent = tc.hardList.length; });
      app.root.querySelectorAll('[data-count="watching"]').forEach((el) => { el.textContent = tc.watchingList.length; });
      app.root.querySelectorAll('[data-count="graduated"]').forEach((el) => { el.textContent = tc.graduatedList.length; });
    }
    clearBtn.hidden = state.tab !== 'known';

    const moreBtn = rowsEl.querySelector('[data-load-more]');
    if (moreBtn && typeof IntersectionObserver !== 'undefined') {
      loadMoreObserver = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) appendMoreRows();
      }, { rootMargin: '200px 0px' });
      loadMoreObserver.observe(moreBtn);
    }
  }

  function renderParts() {
    if (unifiedHard && state.tab === 'watching') {
      const tc = tierCounts();
      partsEl.hidden = false;
      partsEl.innerHTML = [
        `<button class="part-chip ${state.watchStageFilter === -1 ? 'active' : ''}" type="button" data-watch-stage="-1">全部 ${tc.watchingList.length}</button>`,
        `<button class="part-chip ${state.watchStageFilter === 0 ? 'active' : ''}" type="button" data-watch-stage="0">第1关 ${tc.watchStages[0].allList.length}</button>`,
        `<button class="part-chip ${state.watchStageFilter === 1 ? 'active' : ''}" type="button" data-watch-stage="1">第2关 ${tc.watchStages[1].allList.length}</button>`,
        `<button class="part-chip ${state.watchStageFilter === 2 ? 'active' : ''}" type="button" data-watch-stage="2">第3关 ${tc.watchStages[2].allList.length}</button>`,
      ].join('');
      return;
    }
    if (unifiedHard || partCount <= 1) {
      partsEl.innerHTML = '';
      partsEl.hidden = true;
      return;
    }
    partsEl.hidden = false;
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
      renderRows({ resetLimit: true });
    });
  }

  partsEl.addEventListener('click', (e) => {
    const wsBtn = e.target.closest('[data-watch-stage]');
    if (wsBtn) {
      state.watchStageFilter = Number(wsBtn.dataset.watchStage);
      renderParts();
      renderRows({ resetLimit: true });
      return;
    }
    if (e.target.closest('[data-part-more]')) {
      openPartsSheet();
      return;
    }
    const btn = e.target.closest('[data-part]');
    if (!btn) return;
    state.part = Number(btn.dataset.part);
    renderParts();
    renderRows({ resetLimit: true });
  });

  app.root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tab = btn.dataset.tab;
      app.root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      renderParts();
      renderRows({ resetLimit: true });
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
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchTimer = 0;
      state.search = searchEl.value;
      renderRows({ resetLimit: true });
    }, 150);
  });

  $('[data-quick]')?.addEventListener('click', () => app.navigate('quickbrush'));
  $('[data-selftest]')?.addEventListener('click', () => app.navigate('self-test'));
  $('[data-add-word]').addEventListener('click', () => openAddWord());
  $('[data-sort]')?.addEventListener('click', (e) => {
    state.sort = state.sort === 'az' ? 'default' : 'az';
    e.currentTarget.textContent = state.sort === 'az' ? 'A–Z' : '原序';
    e.currentTarget.classList.toggle('active', state.sort === 'az');
    renderRows({ resetLimit: true });
  });

  $('[data-export-txt]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (btn.disabled || !track.words.length) return;
    btn.disabled = true;
    try {
      const res = await exportBankToTxt(bank.id);
      toast(`已导出 ${res.fileName}（${res.count} ${unit}）`);
    } catch (err) {
      toast(err?.message || '导出失败');
    } finally {
      btn.disabled = false;
    }
  });

  $('[data-batch-colloc]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (btn.disabled || !track.words.length) return;
    btn.disabled = true;
    const orig = btn.textContent;
    btn.textContent = '导入中…';
    try {
      const res = await batchImportCollocationsForWords(track.words, {
        refreshLegacyOnline: true,
        onProgress: ({ done, total }) => {
          btn.textContent = `导入中 ${done}/${total}`;
        },
      });
      collocationsMap = res.collocationsMap || collocationsMap;
      toast(`搭配导入完成：内置 ${res.builtinCount}、联网 ${res.onlineCount}${res.failedCount ? `，失败 ${res.failedCount}` : ''}`);
      renderRows();
    } catch (err) {
      toast(err?.message || '批量导入失败');
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  });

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
    const reopenBtn = e.target.closest('[data-reopen-grad]');
    if (reopenBtn) {
      const wordText = reopenBtn.dataset.reopenGrad;
      const reopened = await reopenGraduatedWord(wordText);
      if (reopened) {
        await addWordToUnifiedHardBank({
          word: reopened.word,
          meaning: reopened.meaning || '',
          sourceBankName: reopened.sourceBankName || '',
        });
        hardMetaMap = await getHardMetaMap();
        const refreshed = await getTrack(trackId);
        if (refreshed) track.words = refreshed.words;
        toast(`已将「${wordText}」拉回难词本`);
        renderRows({ resetLimit: true });
      }
      return;
    }
    if (e.target.closest('[data-load-more]')) {
      appendMoreRows();
      return;
    }
    const expandBtn = e.target.closest('[data-expand]');
    if (expandBtn) {
      const id = expandBtn.dataset.expand;
      if (state.expandedMeanings.has(id)) state.expandedMeanings.delete(id);
      else state.expandedMeanings.add(id);
      renderRows();
      return;
    }
    const speakPhraseBtn = e.target.closest('[data-speak-phrase]');
    if (speakPhraseBtn) {
      speak(cleanCollocationSpeech(speakPhraseBtn.dataset.speakPhrase));
      return;
    }
    const collocBtn = e.target.closest('[data-colloc]');
    if (collocBtn) {
      const word = track.words.find((w) => w.id === collocBtn.dataset.colloc);
      if (word) {
        openCollocationEditorSheet(displayMap?.get(word.id) || word, {
          collocationsMap,
          bankId,
          onSaved: (nextMap) => {
            collocationsMap = nextMap || collocationsMap;
            renderRows();
          },
        });
      }
      return;
    }
    const speakBtn = e.target.closest('[data-speak]');
    if (speakBtn) {
      const word = track.words.find((w) => w.id === speakBtn.dataset.speak);
      if (word && !speak(word.word)) toast('系统 TTS 不可用');
      return;
    }
    const editBtn = e.target.closest('[data-edit]');
    if (editBtn) {
      const word = track.words.find((w) => w.id === editBtn.dataset.edit);
      if (word) openEditWord(word);
      return;
    }
    const delBtn = e.target.closest('[data-del]');
    if (delBtn) {
      const word = track.words.find((w) => w.id === delBtn.dataset.del);
      if (word) await deleteWord(word);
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
  app.setCleanup(() => {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = 0;
    }
    disconnectLoadMore();
  });
  renderParts();
  renderRows({ resetLimit: true });

  function openEditWord(word) {
    const body = document.createElement('div');
    if (sentence) {
      body.innerHTML = `
        <label class="field-label" for="edit-word">英文原句</label>
        <textarea class="text-input" id="edit-word" rows="3" spellcheck="false">${esc(word.word)}</textarea>
        <label class="field-label spaced" for="edit-meaning">中文翻译</label>
        <textarea class="text-input" id="edit-meaning" rows="2">${esc(word.meaning || '')}</textarea>
        <div class="muted dict-detect">保存后保持原句子 ID、分份和复习进度不变；下次打开会重新做离线 NLP 分析。</div>
      `;
    } else {
      const existingCollocs = resolveWordCollocations(displayMap?.get(word.id) || word, collocationsMap, { limit: 8 }).items;
      body.innerHTML = `
        <label class="field-label" for="edit-word">单词</label>
        <input class="text-input" id="edit-word" value="${esc(word.word)}" autocomplete="off" />
        <label class="field-label spaced" for="edit-meaning">中文释义</label>
        <textarea class="text-input" id="edit-meaning" rows="2">${esc(word.meaning || '')}</textarea>
        <label class="field-label spaced" for="edit-phrases">固定搭配（可选，每行一条）</label>
        <textarea class="text-input colloc-textarea" id="edit-phrases" rows="2" placeholder="例如：evade tax 逃税">${esc(formatCollocationLines(existingCollocs))}</textarea>
        <div class="colloc-fetch-row">
          <button class="mini-chip active" type="button" data-edit-fetch-colloc>🌐 获取推荐搭配</button>
          <span class="muted colloc-status" data-edit-colloc-status></span>
        </div>
        <label class="field-label spaced" for="edit-phonetic">音标（可选）</label>
        <input class="text-input" id="edit-phonetic" value="${esc(word.phonetic || '')}" autocomplete="off" />
        <label class="field-label spaced" for="edit-pos">词性（可选）</label>
        <input class="text-input" id="edit-pos" value="${esc(word.pos || '')}" placeholder="例如 n. / v. / adj." autocomplete="off" />
        <label class="field-label spaced" for="edit-note">备注（可选）</label>
        <input class="text-input" id="edit-note" value="${esc(word.note || '')}" autocomplete="off" />
        <div class="muted dict-detect">保存后同步顺序轨和乱序轨，单词 ID 与学习进度保持不变。</div>
      `;
    }
    const sheet = openSheet({
      title: sentence ? '编辑句子' : '编辑单词',
      subtitle: bank.name,
      body,
      footer: `
        ${sentence ? '' : '<button class="btn-ghost danger-text" type="button" data-delete-item>删除</button>'}
        <button class="btn-ghost" type="button" data-cancel>取消</button>
        <button class="btn-primary" type="button" data-save>保存</button>
      `,
    });
    sheet.footer.querySelector('[data-delete-item]')?.addEventListener('click', async () => {
      sheet.close();
      await deleteWord(word);
    });
    const wordInput = body.querySelector('#edit-word');
    const meaningInput = body.querySelector('#edit-meaning');
    if (!sentence) {
      const fetchBtn = body.querySelector('[data-edit-fetch-colloc]');
      const statusEl = body.querySelector('[data-edit-colloc-status]');
      const phrasesEl = body.querySelector('#edit-phrases');
      fetchBtn?.addEventListener('click', async () => {
        const w = wordInput.value.trim();
        if (!w) return;
        fetchBtn.disabled = true;
        statusEl.textContent = '获取中…';
        try {
          const online = await fetchOnlineCollocations(w, { limit: 6 });
          if (!online.length) {
            statusEl.textContent = '暂未查到';
            return;
          }
          const cur = parseCollocationInput(phrasesEl.value);
          const seen = new Set(cur.map((x) => x.phrase.toLowerCase()));
          const merged = [...cur];
          for (const it of online) {
            if (!seen.has(it.phrase.toLowerCase())) {
              seen.add(it.phrase.toLowerCase());
              merged.push(it);
            }
          }
          phrasesEl.value = formatCollocationLines(merged);
          statusEl.textContent = `已填入 ${online.length} 条`;
        } catch (err) {
          statusEl.textContent = err?.message || '获取失败';
        } finally {
          fetchBtn.disabled = false;
        }
      });
    }
    wordInput.focus();
    sheet.footer.querySelector('[data-cancel]').addEventListener('click', () => sheet.close());
    sheet.footer.querySelector('[data-save]').addEventListener('click', async () => {
      const nextWord = wordInput.value.trim();
      if (!nextWord) {
        toast(sentence ? '英文原句不能为空' : '单词不能为空');
        return;
      }
      const patch = { word: nextWord, meaning: meaningInput.value.trim() };
      let parsedPhrases = null;
      if (!sentence) {
        patch.phonetic = body.querySelector('#edit-phonetic').value.trim();
        patch.pos = body.querySelector('#edit-pos').value.trim();
        patch.note = body.querySelector('#edit-note').value.trim();
        parsedPhrases = parseCollocationInput(body.querySelector('#edit-phrases')?.value || '');
        patch.phrases = parsedPhrases;
      }
      try {
        await updateWordInBank(bankId, word.id, patch);
        if (!sentence && parsedPhrases !== null) {
          await saveWordCollocations(nextWord, parsedPhrases, { source: 'manual' });
        }
        if (sentence) {
          invalidateSentenceAnalysis(word.word);
          invalidateSentenceAnalysis(nextWord);
        }
        sheet.close();
        toast(sentence ? '句子已更新，进度已保留' : '单词已更新，进度已保留');
        await app.refresh();
      } catch (err) {
        toast(err.message || '保存失败');
      }
    });
  }

  async function deleteWord(word) {
    const ok = await confirmDialog({
      title: `删除「${word.word}」？`,
      message: '会从顺序轨和乱序轨移除，并删除这个词的学习进度；其他单词和复习计划不受影响。',
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteWordFromBank(bankId, word.id);
      toast('已删除');
      await app.refresh();
    } catch (err) {
      toast(err.message || '删除失败');
    }
  }

  function openAddWord() {
    const body = document.createElement('div');
    body.innerHTML = `
      <label class="field-label" for="add-word">${sentence ? '英文句子' : '单词'}</label>
      <input class="text-input" id="add-word" placeholder="${sentence ? '例如 The cat is sleeping.' : '例如 apple'}" autocomplete="off" />
      <label class="field-label spaced" for="add-meaning">${sentence ? '中文翻译' : '释义（可选）'}</label>
      <input class="text-input" id="add-meaning" placeholder="${sentence ? '例如 猫在睡觉。' : '留空会尝试从词典补全'}" autocomplete="off" />
      ${sentence ? '' : `
        <label class="field-label spaced" for="add-phrases">固定搭配（可选，每行一条）</label>
        <textarea class="text-input colloc-textarea" id="add-phrases" rows="2" placeholder="例如：evade tax 逃税"></textarea>
        <label class="field-label spaced" for="add-phonetic">音标（可选）</label>
        <input class="text-input" id="add-phonetic" placeholder="例如 /ˈæpl/" autocomplete="off" />
        <label class="field-label spaced" for="add-pos">词性（可选）</label>
        <input class="text-input" id="add-pos" placeholder="例如 n. / v. / adj." autocomplete="off" />
        <label class="field-label spaced" for="add-note">备注（可选）</label>
        <input class="text-input" id="add-note" autocomplete="off" />
      `}
      <div class="muted dict-detect">${sentence ? '已分份的句库会放进数据量最少的份；顺序轨和乱序轨会同步添加。' : '已分份的词库会放进数据量最少的份；顺序轨和乱序轨会同步添加。'}</div>
    `;
    const sheet = openSheet({
      title: sentence ? '加句' : '加词',
      subtitle: bank.name,
      body,
      footer: `
        <button class="btn-ghost" type="button" data-cancel>取消</button>
        <button class="btn-primary" type="button" data-save>保存</button>
      `,
    });
    const wordInput = body.querySelector('#add-word');
    const meaningInput = body.querySelector('#add-meaning');
    wordInput.focus();
    sheet.footer.querySelector('[data-cancel]').addEventListener('click', () => sheet.close());
    sheet.footer.querySelector('[data-save]').addEventListener('click', async () => {
      const word = wordInput.value.trim();
      if (!word) {
        toast(`请先填写${sentence ? '英文句子' : '单词'}`);
        return;
      }
      let meaning = meaningInput.value.trim();
      if (!sentence && !meaning) {
        const entry = await getDictEntry(word);
        if (entry?.meaning) {
          const pos = formatPos(entry.pos);
          meaning = pos ? `${pos} ${entry.meaning}` : entry.meaning;
        }
      }
      const parsedAddPhrases = sentence ? null : parseCollocationInput(body.querySelector('#add-phrases')?.value || '');
      const extra = sentence ? {} : {
        phonetic: body.querySelector('#add-phonetic').value.trim(),
        pos: body.querySelector('#add-pos').value.trim(),
        note: body.querySelector('#add-note').value.trim(),
        ...(parsedAddPhrases?.length ? { phrases: parsedAddPhrases } : {}),
      };
      try {
        const res = await addWordToBank(bankId, { word, meaning, ...extra });
        if (!sentence && parsedAddPhrases?.length) {
          await saveWordCollocations(res.word.word, parsedAddPhrases, { source: 'manual' });
        }
        sheet.close();
        toast(`已加入「${res.word.word}」${res.part ? ` · 第 ${res.part} 份` : ''}`);
        await app.refresh();
      } catch (err) {
        toast(err.message || '添加失败');
      }
    });
  }
}
