import { getBank, getCurrentTrackId, getTrack, saveProgressEntry } from '../data/db.js';
import { enrichWords } from '../data/dict.js';
import { now } from '../core/clock.js';
import { esc, toast } from './dom.js';
import { speak } from '../platform/speech.js';
import { stopPlaying } from '../platform/tts/engine.js';
import { mountAiFab, unmountAiFab, setWordAiContext } from './aiFab.js';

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

export async function renderQuickBrush(app) {
  const bankId = await app.getCurrentBankId();
  const bank = bankId ? await getBank(bankId) : null;
  if (!bank) {
    simplePage(app, '还没有词库', '先导入一个词库再来速刷');
    return;
  }
  const trackId = await getCurrentTrackId(bankId);
  const track = await getTrack(trackId);
  const sentence = (bank.kind || 'word') === 'sentence';
  if (!track || !track.words.length) {
    simplePage(app, `${sentence ? '句表' : '词表'}还是空的`, `先导入${sentence ? '句子' : '单词'}再来`);
    return;
  }

  const progress = track.progress || {};
  const displayMap = sentence ? null : await enrichWords(track.words);
  const displayOf = (word) => {
    if (!word) return word;
    return displayMap?.get(word.id) || word;
  };
  const state = {
    range: 'all',
    queue: [],
    index: 0,
    smartCounts: new Map(),
    showMeaning: false,
  };

  function buildQueue() {
    let list = track.words;
    if (state.range === 'marked') {
      list = list.filter((w) => {
        const p = progress[w.id];
        return p && Number(p.stage) > 0 && p.marked;
      });
    }
    state.queue = list.slice();
    state.index = 0;
    state.smartCounts = new Map();
  }

  app.root.innerHTML = `
    <div class="page quick-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">速刷</div>
        <div class="topbar-spacer"></div>
      </header>

      <div class="qb-tabs">
        <button class="wl-tab active" type="button" data-range="all">全部</button>
        <button class="wl-tab" type="button" data-range="marked">只看难词</button>
      </div>

      <div class="qb-main">
        <div class="qb-word-line">
          <button class="qb-word ${sentence ? 'sentence' : ''}" type="button" data-speak>—</button>
          ${sentence ? '' : '<button class="cz-speaker qb-speaker" type="button" data-speak2 aria-label="发音">🔊</button>'}
        </div>
        <div class="qb-hint">${sentence ? '根据中文回忆英文，点下方查看释义' : '点单词可听发音'}</div>
        <div class="qb-meaning-zone" data-zone></div>
        <div class="qb-count" data-count></div>
      </div>

      <div class="qb-actions">
        <button class="cz-btn no" type="button" data-unfamiliar>不熟</button>
        <button class="cz-btn yes" type="button" data-next>下一个 →</button>
      </div>
    </div>
  `;

  const wordBtn = app.root.querySelector('[data-speak]');
  const countEl = app.root.querySelector('[data-count]');
  const actions = app.root.querySelector('.qb-actions');
  const zoneEl = app.root.querySelector('[data-zone]');

  function renderZone(word) {
    const display = displayOf(word);
    if (!display) {
      zoneEl.innerHTML = '';
      return;
    }
    if (!state.showMeaning) {
      zoneEl.innerHTML = '<button class="cz-reveal qb-reveal" type="button" data-reveal>轻点查看释义</button>';
      return;
    }
    zoneEl.innerHTML = `
      <div class="cz-meaning-card qb-meaning" data-collapse>
        <div class="cz-meaning">${esc(display.meaning) || '<span class="muted">（暂无释义）</span>'}</div>
      </div>
    `;
  }

  zoneEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-reveal]')) {
      state.showMeaning = true;
      renderZone(currentWord());
      return;
    }
    if (e.target.closest('[data-collapse]')) {
      state.showMeaning = false;
      renderZone(currentWord());
    }
  });

  function currentWord() {
    return state.queue[state.index];
  }

  function setDone(content, showRetry = false) {
    wordBtn.textContent = content;
    wordBtn.disabled = true;
    zoneEl.innerHTML = '';
    countEl.textContent = '';
    actions.innerHTML = `
      ${showRetry ? '<button class="ghost-btn wide" type="button" data-retry>再来一轮</button>' : ''}
      <button class="ghost-btn wide" type="button" data-home>返回首页</button>
    `;
    actions.querySelector('[data-home]').addEventListener('click', () => app.navigate('home'));
    actions.querySelector('[data-retry]')?.addEventListener('click', () => {
      buildQueue();
      render();
    });
  }

  function render() {
    const word = currentWord();
    if (!word) {
      if (state.range === 'marked') {
        setDone(sentence ? '这个范围没有难句' : '这个范围没有难词', true);
      } else {
        setDone(state.queue.length ? '刷完了 🎉' : '词表还是空的', !!state.queue.length);
      }
      return;
    }
    setWordAiContext(app, word, {
      sentence, track, part: word.part, stage: progress[word.id]?.stage ?? 0, phase: 'quickbrush',
    });
    wordBtn.disabled = false;
    wordBtn.textContent = displayOf(word).word;
    state.showMeaning = false;
    renderZone(word);
    countEl.textContent = `第 ${state.index + 1} / ${state.queue.length} 个`;
    actions.innerHTML = `
      <button class="cz-btn no" type="button" data-unfamiliar>不熟</button>
      <button class="cz-btn yes" type="button" data-next>下一个 →</button>
    `;
    actions.querySelector('[data-unfamiliar]').addEventListener('click', handleUnfamiliar);
    actions.querySelector('[data-next]').addEventListener('click', handleNext);
  }

  async function handleUnfamiliar() {
    const word = currentWord();
    if (!word) return;
    const p = progress[word.id];
    if (p) {
      await saveProgressEntry(track.trackId, word.id, {
        failCount: (Number(p.failCount) || 0) + 1,
        consecutivePass: 0,
        modifiedAt: now(),
      }, word.part);
    }
    const count = state.smartCounts.get(word.id) || 0;
    if (count < 3) {
      state.smartCounts.set(word.id, count + 1);
      state.queue.splice(Math.min(state.index + 4, state.queue.length), 0, word);
      toast('再刷一次');
    }
    state.index += 1;
    render();
  }

  function handleNext() {
    if (!currentWord()) return;
    state.index += 1;
    render();
  }

  function speakCurrent() {
    // 句子速刷不朗读整句，避免提前听到英文答案。
    if (sentence) return;
    const word = currentWord();
    if (word && !speak(word.word)) toast('系统 TTS 不可用');
  }

  wordBtn.addEventListener('click', speakCurrent);
  app.root.querySelector('[data-speak2]')?.addEventListener('click', speakCurrent);
  app.root.querySelectorAll('[data-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.range = btn.dataset.range;
      app.root.querySelectorAll('[data-range]').forEach((b) => b.classList.toggle('active', b === btn));
      buildQueue();
      render();
    });
  });
  app.root.querySelector('[data-action="back"]').addEventListener('click', () => app.navigate('home'));
  app.setCleanup(() => { stopPlaying(); unmountAiFab(); });
  mountAiFab(app);

  buildQueue();
  render();
}
