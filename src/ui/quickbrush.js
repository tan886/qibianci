import { getBank, getCurrentTrackId, getTrack, saveProgressEntry, restoreProgressEntry } from '../data/db.js';
import { enrichWords } from '../data/dict.js';
import { getSettings, saveSettings, isFrontCollocationEnabled } from '../data/settings.js';
import { getWordCollocationsMap, prefetchCollocations } from '../data/collocationsStore.js';
import {
  buildFrontCollocationHintHtml,
  wireFrontCollocationHint,
  buildCollocationBarHtml,
  wireCollocationBar,
} from './collocationSheet.js';
import { now } from '../core/clock.js';
import { esc, toast } from './dom.js';
import { speak } from '../platform/speech.js';
import { prefetchTts, stopPlaying } from '../platform/tts/engine.js';
import { triggerRatingHaptic } from '../platform/haptics.js';
import { playFeedbackSound } from '../platform/soundEffects.js';
import { attachDeckController } from './deckCard.js';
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
  let collocationsMap = sentence ? null : await getWordCollocationsMap();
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
      list = list.filter((w) => !!progress[w.id]?.marked);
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

      <div class="qb-main qb-big-stage">
        <div class="mc-deck-stage qb-deck-stage" data-deck-stage>
          <div class="mc-deck-peek mc-deck-peek-2" data-peek2 hidden></div>
          <div class="mc-deck-peek mc-deck-peek-1" data-peek1 hidden></div>
          <div class="deck-swipe-wrap" data-swipe-wrap>
            <div class="mc-flip-scene">
              <div class="mc-flip-card big-flip-card" data-flip-card>
                <div class="mc-flip-face mc-flip-front big-card-face" data-front-face></div>
                <div class="mc-flip-face mc-flip-back big-card-face" data-back-face></div>
              </div>
            </div>
          </div>
        </div>

        <div class="qb-empty-done" data-done-box hidden></div>
        <div class="qb-count" data-count></div>
      </div>

      <div class="qb-actions"></div>
    </div>
  `;

  const deckStageEl = app.root.querySelector('[data-deck-stage]');
  const peek1El = app.root.querySelector('[data-peek1]');
  const peek2El = app.root.querySelector('[data-peek2]');
  const swipeWrapEl = app.root.querySelector('[data-swipe-wrap]');
  const flipCardEl = app.root.querySelector('[data-flip-card]');
  const frontFaceEl = app.root.querySelector('[data-front-face]');
  const backFaceEl = app.root.querySelector('[data-back-face]');
  const doneBoxEl = app.root.querySelector('[data-done-box]');
  const countEl = app.root.querySelector('[data-count]');
  const actions = app.root.querySelector('.qb-actions');
  const dirBtn = app.root.querySelector('[data-dir]');
  let busy = false;

  function currentWord() {
    return state.queue[state.index];
  }

  function speakCurrent() {
    const word = currentWord();
    if (word && !speak(word.word)) toast('系统 TTS 不可用');
  }

  function mountQuickBrushCollocations(display, cnToEn) {
    if (sentence || !display || !collocationsMap) return;
    const frontSlot = frontFaceEl.querySelector('[data-qb-front-colloc-slot]');
    const backSlot = backFaceEl.querySelector('[data-qb-back-colloc-slot]');
    const showFront = !cnToEn && isFrontCollocationEnabled(settings, 'quickbrush');
    if (frontSlot) {
      if (showFront) {
        frontSlot.innerHTML = buildFrontCollocationHintHtml(display, collocationsMap, { enabled: true });
        wireFrontCollocationHint(frontSlot, display, collocationsMap, {
          autoFetchIfEmpty: true,
          onFetched: (nextMap) => {
            if (nextMap) collocationsMap = nextMap;
            mountQuickBrushCollocations(display, cnToEn);
          },
        });
      } else {
        frontSlot.innerHTML = '';
      }
    }
    if (backSlot) {
      backSlot.innerHTML = buildCollocationBarHtml(display, collocationsMap, { limit: 1, showEditBtn: true });
      wireCollocationBar(backSlot, display, collocationsMap, {
        bankId,
        autoFetchIfEmpty: false,
        onChanged: (nextMap) => {
          if (nextMap) collocationsMap = nextMap;
          mountQuickBrushCollocations(display, cnToEn);
        },
      });
    }
  }

  function renderCardFaces(word) {
    const display = displayOf(word);
    if (!display) return;
    const cnToEn = state.direction === 'cn-en';
    const dirTag = cnToEn ? '中 → 英' : '英 → 中';

    frontFaceEl.innerHTML = `
      <div class="big-card-head">
        <span class="mc-dir-pill">${dirTag}</span>
        ${cnToEn ? '<span class="big-card-hint-tag">回忆英文</span>' : '<button class="cz-speaker qb-speaker" type="button" data-speak-front aria-label="发音">🔊</button>'}
      </div>
      <div class="big-card-center">
        ${cnToEn
          ? `<div class="big-card-meaning ${sentence ? 'sentence' : ''}">${esc(display.meaning) || '<span class="muted">（暂无中文释义）</span>'}</div>`
          : `
            <div class="big-card-word ${sentence ? 'sentence' : ''}">${esc(display.word)}</div>
            ${display.phonetic && !sentence ? `<div class="mc-check-phonetic">${esc(display.phonetic)}</div>` : ''}
            ${!sentence ? '<div class="mc-front-colloc-slot" data-qb-front-colloc-slot></div>' : ''}
          `}
      </div>
      <div class="big-card-foot">轻点卡片掀牌翻面</div>
    `;

    backFaceEl.innerHTML = `
      <div class="big-card-head">
        <span class="big-card-reminder">${esc(cnToEn ? (display.meaning || '') : display.word)}</span>
        <button class="cz-speaker qb-speaker" type="button" data-speak-back aria-label="发音">🔊</button>
      </div>
      <div class="cz-divider"></div>
      <div class="big-card-center cz-back-scroll">
        ${cnToEn
          ? `
            <div class="big-card-word ${sentence ? 'sentence' : ''}">${esc(display.word)}</div>
            ${display.phonetic && !sentence ? `<div class="mc-check-phonetic">${esc(display.phonetic)}</div>` : ''}
          `
          : `<div class="big-card-meaning ${sentence ? 'sentence' : ''}">${esc(display.meaning) || '<span class="muted">（暂无释义）</span>'}</div>`}
        ${!sentence ? '<div class="mc-colloc-slot" data-qb-back-colloc-slot></div>' : ''}
      </div>
      <div class="big-card-foot">轻点可翻回正面</div>
    `;

    mountQuickBrushCollocations(display, cnToEn);
  }

  function snapFlipToFront(el) {
    if (!el) return;
    el.style.transition = 'none';
    el.classList.remove('flipped');
    void el.offsetWidth;
    el.style.transition = '';
  }

  function toggleFlip() {
    const word = currentWord();
    if (!word || busy) return;
    state.showMeaning = !state.showMeaning;
    flipCardEl.classList.toggle('flipped', state.showMeaning);
    if (state.showMeaning) {
      triggerRatingHaptic('unfamiliar').catch(() => {});
      if (state.direction === 'cn-en' && shouldAutoSpeak()) {
        speakCurrent();
      }
    }
  }

  swipeWrapEl?.addEventListener('click', (e) => {
    if (e.target.closest('[data-speak-front], [data-speak-back]')) {
      e.stopPropagation();
      speakCurrent();
    }
  });

  const deckCtrl = attachDeckController({
    swipeWrapEl,
    peek1El,
    peek2El,
    leftLabel: '不熟',
    rightLabel: '下一个 →',
    canSwipe: () => !busy && !!currentWord(),
    onTapFlip: () => toggleFlip(),
    onSwipeLeft: () => handleUnfamiliar({ fromSwipe: true }),
    onSwipeRight: () => handleNext({ fromSwipe: true }),
  });

  function setDone(content, showRetry = false) {
    deckStageEl.hidden = true;
    doneBoxEl.hidden = false;
    doneBoxEl.textContent = content;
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

  function render({ enterFrom = '' } = {}) {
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

    const cnToEn = state.direction === 'cn-en';
    const remainingAhead = state.queue.length - 1 - state.index;

    setWordAiContext(app, word, {
      sentence, track, part: word.part, stage: progress[word.id]?.stage ?? 0, phase: 'quickbrush',
    });

    doneBoxEl.hidden = true;
    deckStageEl.hidden = false;
    if (peek1El) peek1El.hidden = remainingAhead < 1;
    if (peek2El) peek2El.hidden = remainingAhead < 2;
    deckCtrl?.reset();
    if (enterFrom) deckCtrl?.flyInFrom(enterFrom);

    state.showMeaning = false;
    snapFlipToFront(flipCardEl);
    renderCardFaces(word);
    const upcomingWords = state.queue.slice(state.index + 1, state.index + 4).map((w) => w?.word).filter(Boolean);
    if (!sentence && collocationsMap) {
      prefetchCollocations(upcomingWords, collocationsMap);
    }
    if (upcomingWords.length) {
      prefetchTts(upcomingWords).catch(() => {});
    }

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

  async function handleUnfamiliar({ fromSwipe = false } = {}) {
    const word = currentWord();
    if (!word || busy) return;
    busy = true;
    try {
      triggerRatingHaptic('unfamiliar').catch(() => {});
      playFeedbackSound('wrong').catch(() => {});
      if (!fromSwipe && deckCtrl) {
        await deckCtrl.flyOut('left');
      }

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
    } finally {
      busy = false;
    }
  }

  async function handleNext({ fromSwipe = false } = {}) {
    const word = currentWord();
    if (!word || busy) return;
    busy = true;
    try {
      triggerRatingHaptic('remember').catch(() => {});
      playFeedbackSound('correct').catch(() => {});
      if (!fromSwipe && deckCtrl) {
        await deckCtrl.flyOut('right');
      }
      state.history.push({
        prevIndex: state.index,
        wordId: word.id,
        prevProgress: null,
        skipProgress: true,
        insertedAt: -1,
      });
      state.index += 1;
      render();
    } finally {
      busy = false;
    }
  }

  async function handleUndo() {
    if (busy) return;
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
    render({ enterFrom: 'left' });
  }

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
  app.setCleanup(() => { deckCtrl?.destroy(); stopPlaying(); unmountAiFab(); });
  mountAiFab(app);

  buildQueue();
  render();
}
