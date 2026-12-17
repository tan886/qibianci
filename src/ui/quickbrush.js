import { getBank, getCurrentTrackId, getTrack, saveProgressEntry, restoreProgressEntry } from '../data/db.js';
import { enrichWords } from '../data/dict.js';
import { getSettings, saveSettings } from '../data/settings.js';
import { now } from '../core/clock.js';
import { esc, toast } from './dom.js';
import { speak } from '../platform/speech.js';
import { stopPlaying } from '../platform/tts/engine.js';
import { triggerRatingHaptic } from '../platform/haptics.js';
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
  const [trackId, settings] = await Promise.all([getCurrentTrackId(bankId), getSettings()]);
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
    direction: settings.quickBrushDir === 'cn-en' ? 'cn-en' : 'en-cn',
    queue: [],
    index: 0,
    smartCounts: new Map(),
    history: [],
    showMeaning: false,
  };

  const shouldAutoSpeak = () => (sentence ? settings.autoSpeakSentence !== false : settings.autoSpeakWord !== false);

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
    state.history = [];
  }

  app.root.innerHTML = `
    <div class="page quick-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">速刷</div>
        <button class="st-pill qb-dir-pill" type="button" data-dir>${state.direction === 'cn-en' ? '中 → 英' : '英 → 中'}</button>
      </header>

      <div class="qb-tabs">
        <button class="wl-tab active" type="button" data-range="all">全部</button>
        <button class="wl-tab" type="button" data-range="marked">${sentence ? '只看难句' : '只看难词'}</button>
      </div>

      <div class="qb-main">
        <div class="qb-word-line" data-stem-line>
          <button class="qb-word ${sentence ? 'sentence' : ''}" type="button" data-speak>—</button>
          <button class="cz-speaker qb-speaker" type="button" data-speak2 aria-label="发音">🔊</button>
        </div>
        <div class="qb-hint" data-hint></div>

        <div class="mc-deck-stage qb-deck-stage">
          <div class="mc-deck-peek mc-deck-peek-2" data-peek2 hidden></div>
          <div class="mc-deck-peek mc-deck-peek-1" data-peek1 hidden></div>
          <div class="mc-flip-scene">
            <div class="mc-flip-card" data-flip-card>
              <div class="mc-flip-face mc-flip-front">
                <button class="cz-reveal qb-reveal" type="button" data-reveal></button>
              </div>
              <div class="mc-flip-face mc-flip-back">
                <div class="cz-meaning-card qb-meaning" data-collapse>
                  <div class="cz-meaning" data-answer-text></div>
                  <div class="qb-ans-tools" data-ans-tools hidden>
                    <button class="mini-chip" type="button" data-speak-ans>🔊 朗读英文</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="qb-count" data-count></div>
      </div>

      <div class="qb-actions"></div>
    </div>
  `;

  const stemLineEl = app.root.querySelector('[data-stem-line]');
  const wordBtn = app.root.querySelector('[data-speak]');
  const speakBtn2 = app.root.querySelector('[data-speak2]');
  const hintEl = app.root.querySelector('[data-hint]');
  const countEl = app.root.querySelector('[data-count]');
  const actions = app.root.querySelector('.qb-actions');
  const dirBtn = app.root.querySelector('[data-dir]');
  const deckStageEl = app.root.querySelector('.qb-deck-stage');
  const peek1El = app.root.querySelector('[data-peek1]');
  const peek2El = app.root.querySelector('[data-peek2]');
  const flipCardEl = app.root.querySelector('[data-flip-card]');
  const revealBtnEl = app.root.querySelector('[data-reveal]');
  const answerTextEl = app.root.querySelector('[data-answer-text]');
  const ansToolsEl = app.root.querySelector('[data-ans-tools]');

  function currentWord() {
    return state.queue[state.index];
  }

  function speakCurrent() {
    const word = currentWord();
    if (word && !speak(word.word)) toast('系统 TTS 不可用');
  }

  function syncFlipState(word) {
    const display = displayOf(word);
    if (!display) return;
    const cnToEn = state.direction === 'cn-en';
    flipCardEl?.classList.toggle('flipped', state.showMeaning);
    if (revealBtnEl) {
      revealBtnEl.textContent = cnToEn
        ? (sentence ? '轻点查看英文句子' : '轻点查看英文单词')
        : '轻点查看中文释义';
    }
    if (cnToEn) {
      answerTextEl.textContent = display.word || '（暂无内容）';
      answerTextEl.classList.toggle('sentence', sentence);
      ansToolsEl.hidden = false;
    } else {
      answerTextEl.innerHTML = esc(display.meaning) || '<span class="muted">（暂无释义）</span>';
      answerTextEl.classList.remove('sentence');
      ansToolsEl.hidden = true;
    }
  }

  flipCardEl?.addEventListener('click', (e) => {
    const word = currentWord();
    if (!word) return;
    if (e.target.closest('[data-speak-ans]')) {
      e.stopPropagation();
      speakCurrent();
      return;
    }
    if (e.target.closest('[data-reveal]')) {
      state.showMeaning = true;
      triggerRatingHaptic('unfamiliar').catch(() => {});
      syncFlipState(word);
      if (state.direction === 'cn-en' && shouldAutoSpeak()) {
        speakCurrent();
      }
      return;
    }
    if (e.target.closest('[data-collapse]')) {
      state.showMeaning = false;
      syncFlipState(word);
    }
  });

  function setDone(content, showRetry = false) {
    stemLineEl.hidden = false;
    wordBtn.textContent = content;
    wordBtn.disabled = true;
    wordBtn.classList.remove('meaning-stem');
    if (speakBtn2) speakBtn2.hidden = true;
    hintEl.textContent = '';
    deckStageEl.hidden = true;
    countEl.textContent = '';
    actions.innerHTML = `
      ${state.history.length ? '<button class="cz-btn undo" type="button" data-undo>↩ 上一个</button>' : ''}
      ${showRetry ? '<button class="ghost-btn wide" type="button" data-retry>再来一轮</button>' : ''}
      <button class="ghost-btn wide" type="button" data-home>返回首页</button>
    `;
    actions.querySelector('[data-home]')?.addEventListener('click', () => app.navigate('home'));
    actions.querySelector('[data-undo]')?.addEventListener('click', handleUndo);
    actions.querySelector('[data-retry]')?.addEventListener('click', () => {
      buildQueue();
      render();
    });
  }

  function render() {
    stopPlaying();
    const word = currentWord();
    if (!word) {
      if (state.range === 'marked') {
        setDone(sentence ? '这个范围没有难句' : '这个范围没有难词', true);
      } else {
        setDone(state.queue.length ? '刷完了 🎉' : '词表还是空的', !!state.queue.length);
      }
      return;
    }

    const display = displayOf(word);
    const cnToEn = state.direction === 'cn-en';
    const remainingAhead = state.queue.length - 1 - state.index;

    setWordAiContext(app, word, {
      sentence, track, part: word.part, stage: progress[word.id]?.stage ?? 0, phase: 'quickbrush',
    });

    deckStageEl.hidden = false;
    if (peek1El) peek1El.hidden = remainingAhead < 1;
    if (peek2El) peek2El.hidden = remainingAhead < 2;

    if (cnToEn) {
      wordBtn.disabled = true;
      wordBtn.classList.add('meaning-stem');
      wordBtn.textContent = display.meaning || '（暂无中文释义）';
      if (speakBtn2) speakBtn2.hidden = true;
      hintEl.textContent = '根据中文回忆英文，翻开卡片可听发音';
    } else {
      wordBtn.disabled = false;
      wordBtn.classList.remove('meaning-stem');
      wordBtn.textContent = display.word;
      if (speakBtn2) speakBtn2.hidden = false;
      hintEl.textContent = sentence ? '点击英文或喇叭可听整句发音' : '点单词可听发音';
    }

    state.showMeaning = false;
    syncFlipState(word);

    if (!cnToEn && shouldAutoSpeak()) {
      speakCurrent();
    }

    countEl.textContent = `第 ${state.index + 1} / ${state.queue.length} 个`;
    actions.innerHTML = `
      <button class="cz-btn undo" type="button" data-undo ${state.history.length ? '' : 'disabled'}>↩ 上一个</button>
      <button class="cz-btn no" type="button" data-unfamiliar>不熟</button>
      <button class="cz-btn yes" type="button" data-next>下一个 →</button>
    `;
    actions.querySelector('[data-undo]')?.addEventListener('click', handleUndo);
    actions.querySelector('[data-unfamiliar]').addEventListener('click', handleUnfamiliar);
    actions.querySelector('[data-next]').addEventListener('click', handleNext);
  }

  async function handleUnfamiliar() {
    const word = currentWord();
    if (!word) return;
    triggerRatingHaptic('unfamiliar').catch(() => {});

    const p = progress[word.id];
    const snap = {
      prevIndex: state.index,
      wordId: word.id,
      prevProgress: p ? { ...p } : null,
      hadPrevSmart: state.smartCounts.has(word.id),
      prevSmartCount: state.smartCounts.get(word.id) || 0,
      insertedAt: -1,
    };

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
      const insertIdx = Math.min(state.index + 4, state.queue.length);
      state.queue.splice(insertIdx, 0, word);
      snap.insertedAt = insertIdx;
      toast('再刷一次');
    }

    state.history.push(snap);
    state.index += 1;
    render();
  }

  function handleNext() {
    const word = currentWord();
    if (!word) return;
    triggerRatingHaptic('remember').catch(() => {});
    state.history.push({
      prevIndex: state.index,
      wordId: word.id,
      prevProgress: null,
      skipProgress: true,
      insertedAt: -1,
    });
    state.index += 1;
    render();
  }

  async function handleUndo() {
    const last = state.history.pop();
    if (!last) return;
    stopPlaying();
    triggerRatingHaptic('unfamiliar').catch(() => {});

    if (last.insertedAt >= 0 && state.queue[last.insertedAt]?.id === last.wordId) {
      state.queue.splice(last.insertedAt, 1);
    }
    if (!last.skipProgress) {
      await restoreProgressEntry(track.trackId, last.wordId, last.prevProgress);
    }
    if (last.hadPrevSmart) {
      state.smartCounts.set(last.wordId, last.prevSmartCount);
    } else if (!last.skipProgress) {
      state.smartCounts.delete(last.wordId);
    }

    state.index = last.prevIndex;
    render();
  }

  wordBtn.addEventListener('click', () => {
    if (state.direction === 'cn-en') return;
    speakCurrent();
  });
  speakBtn2?.addEventListener('click', speakCurrent);

  dirBtn?.addEventListener('click', () => {
    state.direction = state.direction === 'cn-en' ? 'en-cn' : 'cn-en';
    dirBtn.textContent = state.direction === 'cn-en' ? '中 → 英' : '英 → 中';
    saveSettings({ quickBrushDir: state.direction }).catch(() => {});
    triggerRatingHaptic('fuzzy').catch(() => {});
    render();
  });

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
