import { esc, toast } from './dom.js';
import { tokenizeSentence } from '../nlp/tokenizer.js';
import { triggerRatingHaptic } from '../platform/haptics.js';
import { attachDeckController } from './deckCard.js';
import {
  resolveWordConfusables,
  buildConfusableBoxHtml,
  wireConfusableBox,
} from './confusableSheet.js';
import {
  buildFrontCollocationHintHtml,
  wireFrontCollocationHint,
  buildCollocationBarHtml,
  wireCollocationBar,
} from './collocationSheet.js';

const SPEAKER = `
  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 9.5v5h3.4L12 18V6L7.4 9.5H4z"/>
    <path d="M15.5 8.5a5 5 0 0 1 0 7"/>
  </svg>
`;

const TAG = `
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3.5 12.2V4.5h7.7l9 9-7.4 7.4-9-8.7z"/>
    <circle cx="8" cy="9" r="1.2" fill="currentColor" stroke="none"/>
  </svg>
`;

function listText(value) {
  if (!value) return '';
  if (Array.isArray(value)) {
    return value.map((v) => (typeof v === 'string' ? v : v?.word || v?.text || '')).filter(Boolean).join(' / ');
  }
  return String(value);
}

function sentenceWordsHtml(text) {
  return tokenizeSentence(text).map((part) => {
    if (!part.isWord) return esc(part.text);
    return `<button class="cz-word-token" type="button" data-token="${esc(part.text)}" data-token-index="${part.wordIndex}">${esc(part.text)}</button>`;
  }).join('');
}

function exampleHtml(word) {
  const parts = [];
  if (word.example) {
    parts.push(`<div class="cz-ex-en">${esc(word.example)}</div>`);
  }
  if (word.exampleZh) {
    parts.push(`<div class="cz-ex-zh">${esc(word.exampleZh)}</div>`);
  }
  const confusables = listText(word.confusables);
  const phrases = listText(word.phrases);
  const synDiff = listText(word.synDiff);
  if (confusables) parts.push(`<div class="cz-ex-line"><b>易混</b> ${esc(confusables)}</div>`);
  if (phrases) parts.push(`<div class="cz-ex-line"><b>搭配</b> ${esc(phrases)}</div>`);
  if (synDiff) parts.push(`<div class="cz-ex-line"><b>辨析</b> ${esc(synDiff)}</div>`);
  return parts.join('');
}

function etymText(etymology) {
  if (!etymology) return '';
  if (typeof etymology === 'string') return etymology;
  const r = etymology.r || '';
  const m = etymology.m || '';
  if (r && m) return `词根：${r} · ${m}`;
  return r || m || '';
}

export function createCard(options = {}) {
  const el = document.createElement('div');
  el.className = 'cz';

  const state = {
    word: null,
    progress: null,
    expanded: false,
    infoShown: false,
    exampleOpen: false,
    peek: false,
    deckCount: 1,
    enterFrom: '',
    canUndo: !!options.canUndo,
    info: { title: '', meta: '', countdown: '', percent: 0 },
    spellEnabled: !!options.spell,
    spellOk: 0,
    spellMode: false,
    spellResult: null,
  };
  let saved = null;
  let deckCtrl = null;

  function hasExamples(word) {
    return !!(word.example || word.exampleZh || word.confusables || word.phrases || word.synDiff);
  }

  function flipTo(nextExpanded) {
    const word = state.word;
    if (!word || state.spellMode) return;
    const sentence = !!options.sentence;
    const hasMeaning = !!String(word.meaning || '').trim();
    if (sentence && nextExpanded && !hasMeaning) return;

    state.expanded = !!nextExpanded;
    const flipEl = el.querySelector('[data-flip-card]');
    const mainEl = el.querySelector('.cz-main');
    flipEl?.classList.toggle('flipped', state.expanded);
    mainEl?.classList.toggle('expanded', state.expanded);
    mainEl?.classList.toggle('collapsed', !state.expanded);

    if (state.expanded) {
      triggerRatingHaptic('unfamiliar').catch(() => {});
      updateCollocationSlot();
      options.onExpand?.(state.word);
    }
  }

  function render() {
    deckCtrl?.destroy?.();
    deckCtrl = null;

    const word = state.word;
    if (!word) {
      el.innerHTML = '<div class="cz-empty">本组没有单词</div>';
      return;
    }
    const p = state.progress;
    const stage = p ? Number(p.stage) || 0 : 0;
    const marked = !!p?.marked;
    const isPeek = state.peek;
    const expanded = state.expanded;
    const sentence = !!options.sentence;
    const canSpell = !sentence && !isPeek && state.spellEnabled && stage > 1 && options.onSpellSubmit;
    const canKnown = !isPeek && options.onKnown;
    const len = String(word.word || '').length;
    const wordSize = len > 22 ? 'tiny' : len > 14 ? 'small' : '';
    const sentenceSize = len <= 40 ? 's40' : (len <= 90 ? 's90' : 'smore');
    const showExamples = !sentence && hasExamples(word) && state.exampleOpen;
    const etym = sentence ? '' : etymText(word.etymology);
    let meaningText = String(word.meaning || '');
    if (!sentence && meaningText.length > 60) meaningText = `${meaningText.slice(0, 60)}…`;
    const sentenceHasMeaning = !!meaningText.trim();
    const notches = Array.from({ length: 7 }, (_, i) => (
      `<span class="cz-notch ${i < stage ? 'passed' : ''}"></span>`
    )).join('');
    const ahead = Math.max(0, (Number(state.deckCount) || 1) - 1);

    el.innerHTML = `
      <div class="cz-top">
        ${options.onUndo
          ? `<button class="cz-icon cz-prev cz-undo-btn" type="button" data-act="undo" ${state.canUndo ? '' : 'disabled'} aria-label="返回上一个">↩</button>`
          : `<button class="cz-icon cz-prev" type="button" data-act="peek" ${isPeek || options.onPeek ? '' : 'hidden'} aria-label="回看更早的词">‹</button>`}
        <div class="cz-tools">
          ${isPeek ? `<div class="cz-notches">${notches}</div>` : `
            ${canKnown ? '<button class="cz-icon st-known" type="button" data-act="known" aria-label="已认识">✓</button>' : ''}
            ${canSpell ? `<button class="cz-icon st-spell ${state.spellMode ? 'active' : ''}" type="button" data-act="spell" aria-label="拼写">✎<span class="cz-spell-badge ${state.spellOk >= 2 ? 'ok' : ''}">${Math.min(state.spellOk, 2)}</span></button>` : ''}
            <button class="cz-icon st-q" type="button" data-act="info" aria-label="进度">?</button>
          `}
        </div>
      </div>

      <div class="cz-info" ${state.infoShown ? '' : 'hidden'}>
        <div class="cz-info-track"><div class="cz-info-fill"></div><span class="cz-info-dot"></span></div>
        <div class="cz-info-row">
          <span class="cz-info-title"></span>
          <span class="cz-countdown"></span>
        </div>
        <div class="cz-info-meta"></div>
      </div>

      <div class="cz-main ${expanded ? 'expanded' : 'collapsed'} ${showExamples ? 'examples-open' : ''}">
        ${state.spellMode ? `
          <div class="cz-spell">
            <div class="cz-spell-label">在这里拼写…</div>
            <input class="cz-spell-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" />
            ${state.spellResult ? `
              <div class="cz-spell-result ${state.spellResult.correct ? 'ok' : 'bad'}">
                ${state.spellResult.correct
                  ? '✓ 拼对了'
                  : `✗ 拼错了 · 正确：${esc(state.spellResult.expected || '')}`}
              </div>
            ` : ''}
            <div class="cz-spell-actions">
              <button class="primary-btn" type="button" data-spell-submit>提交</button>
              <button class="ghost-btn" type="button" data-spell-giveup>想不起来</button>
            </div>
          </div>
        ` : `
          <div class="mc-deck-stage cz-deck-stage" data-deck-stage>
            <div class="mc-deck-peek mc-deck-peek-2" data-peek2 ${ahead >= 2 ? '' : 'hidden'}></div>
            <div class="mc-deck-peek mc-deck-peek-1" data-peek1 ${ahead >= 1 ? '' : 'hidden'}></div>
            <div class="deck-swipe-wrap" data-swipe-wrap>
              <div class="mc-flip-scene">
                <div class="mc-flip-card big-flip-card cz-flip-card ${expanded ? 'flipped' : ''}" data-flip-card>
                  <div class="mc-flip-face mc-flip-front big-card-face cz-card-face">
                    ${sentence ? `
                      <div class="big-card-head">
                        <span class="mc-dir-pill">句子回忆</span>
                        ${sentenceHasMeaning && options.onEdit ? '<button class="cz-edit cz-edit-prompt-icon" type="button" data-act="edit" aria-label="修改译文">✎</button>' : ''}
                      </div>
                      <div class="big-card-center">
                        <div class="cz-sentence prompt">${esc(meaningText) || '<span class="cz-missing">该句缺少中文翻译，请先补充译文。</span>'}</div>
                        <div class="cz-sentence-hint">${sentenceHasMeaning ? '根据中文回忆英文句子' : '补充译文后才能查看英文答案'}</div>
                        ${!sentenceHasMeaning && options.onEdit ? '<button class="cz-edit cz-edit-prompt" type="button" data-act="edit">补充译文</button>' : ''}
                      </div>
                      <div class="big-card-foot mc-flip-cue">${sentenceHasMeaning ? '轻点卡片掀牌查看英文答案' : ''}</div>
                    ` : `
                      <div class="big-card-head">
                        <span class="mc-dir-pill">${stage > 0 ? `第 ${stage} 遍` : '新词学习'}</span>
                        <button class="cz-speaker" type="button" data-act="speak" aria-label="发音">${SPEAKER}</button>
                      </div>
                      <div class="big-card-center">
                        <div class="cz-word ${wordSize}">${esc(word.word)}</div>
                        ${(word.phonetic || word.syllables) ? `
                          <div class="cz-sub">
                            ${word.phonetic ? `<span class="cz-phonetic">${esc(word.phonetic)}</span>` : ''}
                            ${word.syllables ? `<span class="cz-syllables">${esc(word.syllables)}</span>` : ''}
                          </div>
                        ` : ''}
                        <div class="cz-front-colloc-slot" data-cz-front-colloc-slot></div>
                      </div>
                      <div class="big-card-foot mc-flip-cue">轻点卡片掀牌查看释义</div>
                    `}
                  </div>

                  <div class="mc-flip-face mc-flip-back big-card-face cz-card-face cz-back-face">
                    ${sentence ? `
                      <div class="big-card-head">
                        <span class="big-card-reminder">${esc(meaningText || '英文原句')}</span>
                        <div class="cz-back-head-tools">
                          ${options.onSpeakSentence ? `<button class="cz-grammar-btn cz-sentence-speak" type="button" data-act="speak-sentence" aria-label="朗读英文">${SPEAKER}<span data-speak-label>朗读英文</span></button>` : ''}
                          ${options.onSentenceGrammar ? '<button class="cz-grammar-btn" type="button" data-act="grammar">整句分析</button>' : ''}
                        </div>
                      </div>
                      <div class="cz-divider"></div>
                      <div class="big-card-center cz-back-scroll">
                        <div class="cz-sentence answer ${sentenceSize}">${sentenceWordsHtml(word.word)}</div>
                      </div>
                      <div class="cz-back-foot">
                        <button class="cz-mark ${marked ? 'marked' : ''}" type="button" data-act="mark">
                          ${TAG} <span>难词本</span>
                        </button>
                        <span class="big-card-foot-tip">左滑不熟 · 右滑记住了</span>
                      </div>
                    ` : `
                      <div class="big-card-head">
                        <span class="big-card-reminder">${esc(word.word)}</span>
                        <div class="cz-back-head-tools">
                          <button class="cz-speaker" type="button" data-act="speak" aria-label="发音">${SPEAKER}</button>
                          ${options.onEdit ? '<button class="cz-edit" type="button" data-act="edit" aria-label="改释义">✎</button>' : ''}
                        </div>
                      </div>
                      <div class="cz-divider"></div>
                      <div class="big-card-center cz-back-scroll">
                        <div class="cz-meaning big-card-meaning">${esc(meaningText) || '<span class="muted">（暂无释义）</span>'}</div>
                        <div class="cz-colloc-slot" data-cz-colloc-slot></div>
                        ${etym ? `<div class="cz-etym">${esc(etym)}</div>` : ''}
                        <div class="cz-cf-slot" data-cz-cf-slot></div>
                        ${hasExamples(word) ? `
                          <button class="cz-ex-toggle" type="button" data-act="example">
                            例句与用法 <span class="cz-tri ${state.exampleOpen ? 'open' : ''}">▾</span>
                          </button>
                          <div class="cz-example" data-example-box ${showExamples ? '' : 'hidden'}>${exampleHtml(word)}</div>
                        ` : ''}
                      </div>
                      <div class="cz-back-foot">
                        <button class="cz-mark ${marked ? 'marked' : ''}" type="button" data-act="mark">
                          ${TAG} <span>难词本</span>
                        </button>
                        <span class="big-card-foot-tip">左滑不熟 · 右滑记住了</span>
                      </div>
                    `}
                  </div>
                </div>
              </div>
            </div>
          </div>
        `}
      </div>

      <div class="cz-bottom" ${state.spellMode ? 'hidden' : ''}>
        ${isPeek
          ? '<button class="cz-back" type="button" data-act="back">回到当前词</button>'
          : `
            <button class="cz-btn no" type="button" data-rating="unfamiliar">不熟</button>
            <button class="cz-btn fuzzy" type="button" data-rating="fuzzy">模糊</button>
            <button class="cz-btn yes" type="button" data-rating="remember">记住了 ✓</button>
          `}
      </div>
    `;

    bind();
    updateCollocationSlot();
    updateConfusableSlot();
    updateInfo(state.info);
    if (state.spellMode) el.querySelector('.cz-spell-input')?.focus();
  }

  function updateCollocationSlot() {
    if (options.sentence || state.peek || state.spellMode || !state.word?.word) return;
    const frontSlot = el.querySelector('[data-cz-front-colloc-slot]');
    const slot = el.querySelector('[data-cz-colloc-slot]');
    const map = typeof options.getCollocationsMap === 'function' ? options.getCollocationsMap() : null;
    if (!map) {
      if (frontSlot) frontSlot.innerHTML = '';
      if (slot) slot.innerHTML = '';
      return;
    }
    if (frontSlot) {
      if (options.showFrontCollocation !== false) {
        frontSlot.innerHTML = buildFrontCollocationHintHtml(state.word, map, { enabled: true });
        wireFrontCollocationHint(frontSlot, state.word, map, {
          autoFetchIfEmpty: true,
          onFetched: () => updateCollocationSlot(),
        });
      } else {
        frontSlot.innerHTML = '';
      }
    }
    if (!slot) return;
    slot.innerHTML = buildCollocationBarHtml(state.word, map, { limit: 1, showEditBtn: true });
    wireCollocationBar(slot, state.word, map, {
      bankId: options.bankId || '',
      autoFetchIfEmpty: state.expanded,
      onChanged: () => updateCollocationSlot(),
    });
  }

  function updateConfusableSlot() {
    if (options.sentence || state.peek || state.spellMode || !state.word?.word) return;
    const slot = el.querySelector('[data-cz-cf-slot]');
    if (!slot) return;
    const ctx = typeof options.getConfusableCtx === 'function' ? options.getConfusableCtx() : null;
    if (!ctx) {
      slot.innerHTML = '';
      return;
    }
    const cf = resolveWordConfusables(state.word, ctx, { autoLimit: 2 });
    slot.innerHTML = buildConfusableBoxHtml(state.word.word, cf, { showBindBtn: true });
    wireConfusableBox(slot, state.word.word, ctx, {
      onChanged: () => updateConfusableSlot(),
    });
  }

  function bind() {
    el.querySelector('[data-act="undo"]')?.addEventListener('click', () => options.onUndo?.());
    el.querySelector('[data-act="peek"]')?.addEventListener('click', () => {
      if (state.peek) {
        if (options.onPeekPrev) options.onPeekPrev();
        else backToCurrent();
        return;
      }
      options.onPeek?.();
    });
    el.querySelector('[data-act="known"]')?.addEventListener('click', () => options.onKnown?.());
    el.querySelector('[data-act="spell"]')?.addEventListener('click', () => {
      if (state.spellMode) exitSpell();
      else enterSpell();
    });
    const submitSpell = () => {
      const input = el.querySelector('.cz-spell-input');
      options.onSpellSubmit?.(input ? input.value : '');
    };
    el.querySelector('[data-spell-submit]')?.addEventListener('click', submitSpell);
    el.querySelector('.cz-spell-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitSpell();
      }
    });
    el.querySelector('[data-spell-giveup]')?.addEventListener('click', () => options.onSpellGiveUp?.());
    el.querySelector('[data-act="info"]')?.addEventListener('click', () => {
      state.infoShown = !state.infoShown;
      el.querySelector('.cz-info').hidden = !state.infoShown;
      updateInfo(state.info);
    });
    el.querySelectorAll('[data-act="speak"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        options.onSpeak?.(state.word);
      });
    });
    el.querySelector('[data-act="speak-sentence"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      options.onSpeakSentence?.(state.word);
    });
    el.querySelector('[data-act="grammar"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      options.onSentenceGrammar?.(state.word?.word || '');
    });
    el.querySelectorAll('[data-token]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        options.onTokenClick?.(btn.dataset.token, Number(btn.dataset.tokenIndex), state.word);
      });
    });
    el.querySelectorAll('[data-act="edit"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        options.onEdit?.(state.word);
      });
    });
    el.querySelector('[data-act="example"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      state.exampleOpen = !state.exampleOpen;
      const box = el.querySelector('[data-example-box]');
      const tri = el.querySelector('.cz-tri');
      const mainEl = el.querySelector('.cz-main');
      if (box) box.hidden = !state.exampleOpen;
      if (tri) tri.classList.toggle('open', state.exampleOpen);
      mainEl?.classList.toggle('examples-open', state.exampleOpen);
    });
    el.querySelector('[data-act="mark"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      options.onMark?.(state.word);
    });
    el.querySelector('[data-act="back"]')?.addEventListener('click', () => backToCurrent());
    el.querySelectorAll('[data-rating]').forEach((btn) => {
      btn.addEventListener('click', () => options.onAnswer?.(btn.dataset.rating, state.word, { fromSwipe: false }));
    });

    const swipeWrapEl = el.querySelector('[data-swipe-wrap]');
    if (swipeWrapEl && !state.spellMode) {
      deckCtrl = attachDeckController({
        swipeWrapEl,
        peek1El: el.querySelector('[data-peek1]'),
        peek2El: el.querySelector('[data-peek2]'),
        leftLabel: '不熟',
        rightLabel: '记住了 ✓',
        canSwipe: () => !state.spellMode && !state.peek && state.expanded,
        onTapFlip: () => flipTo(!state.expanded),
        onBlockedSwipe: () => {
          triggerRatingHaptic('fuzzy').catch(() => {});
          toast('先轻点卡片翻牌查看释义再划走');
        },
        onSwipeLeft: () => options.onAnswer?.('unfamiliar', state.word, { fromSwipe: true }),
        onSwipeRight: () => options.onAnswer?.('remember', state.word, { fromSwipe: true }),
      });
      if (state.enterFrom) {
        const dir = state.enterFrom;
        state.enterFrom = '';
        deckCtrl?.flyInFrom(dir);
      }
    }
  }

  function updateInfo(info) {
    state.info = { ...state.info, ...info };
    const box = el.querySelector('.cz-info');
    if (!box) return;
    const title = box.querySelector('.cz-info-title');
    const meta = box.querySelector('.cz-info-meta');
    const countdown = box.querySelector('.cz-countdown');
    const fill = box.querySelector('.cz-info-fill');
    const dot = box.querySelector('.cz-info-dot');
    const pct = Math.max(0, Math.min(100, Number(state.info.percent) || 0));
    if (title) title.textContent = state.info.title || '';
    if (meta) meta.textContent = state.info.meta || '';
    if (countdown) countdown.textContent = state.info.countdown || '';
    if (fill) fill.style.width = `${pct}%`;
    if (dot) dot.style.left = `${pct}%`;
  }

  function setWord(word, progress, { expanded = false, deckCount = 1, enterFrom = '' } = {}) {
    saved = null;
    state.word = word;
    state.progress = progress || null;
    state.expanded = !!expanded;
    state.deckCount = Math.max(1, Number(deckCount) || 1);
    state.enterFrom = enterFrom || '';
    state.exampleOpen = false;
    state.infoShown = false;
    state.peek = false;
    state.spellMode = false;
    state.spellResult = null;
    state.spellOk = Number(progress?.spellOk) || 0;
    render();
  }

  function setProgress(progress) {
    state.progress = progress || null;
    state.spellOk = Number(progress?.spellOk) || 0;
    const markBtn = el.querySelector('[data-act="mark"]');
    if (markBtn) {
      markBtn.classList.toggle('marked', !!progress?.marked);
    } else {
      render();
    }
  }

  function setPeek(word, progress) {
    if (!saved) saved = { word: state.word, progress: state.progress };
    state.word = word;
    state.progress = progress || null;
    state.expanded = false;
    state.exampleOpen = false;
    state.infoShown = false;
    state.peek = true;
    state.spellMode = false;
    state.spellResult = null;
    render();
  }

  function backToCurrent() {
    if (!saved) return;
    state.word = saved.word;
    state.progress = saved.progress;
    saved = null;
    state.peek = false;
    state.expanded = false;
    state.exampleOpen = false;
    state.infoShown = false;
    state.spellMode = false;
    state.spellResult = null;
    render();
  }

  function enterSpell() {
    state.spellMode = true;
    state.spellResult = null;
    state.expanded = false;
    render();
  }

  function exitSpell() {
    state.spellMode = false;
    state.spellResult = null;
    render();
  }

  function showSpellResult(correct, expected = '') {
    state.spellMode = true;
    state.spellResult = { correct: !!correct, expected };
    render();
  }

  function setSpell(enabled, spellOk = 0) {
    state.spellEnabled = !!enabled;
    state.spellOk = Number(spellOk) || 0;
    render();
  }

  function setCanUndo(enabled) {
    state.canUndo = !!enabled;
    const btn = el.querySelector('[data-act="undo"]');
    if (btn) btn.disabled = !state.canUndo;
  }

  async function flyOut(dir = 'right') {
    if (!deckCtrl || state.spellMode) return false;
    return deckCtrl.flyOut(dir);
  }

  function destroy() {
    deckCtrl?.destroy?.();
    deckCtrl = null;
  }

  return {
    el,
    setWord,
    setProgress,
    setPeek,
    setCanUndo,
    flyOut,
    destroy,
    backToCurrent,
    enterSpell,
    exitSpell,
    showSpellResult,
    setSpell,
    updateInfo,
    refreshConfusables: updateConfusableSlot,
    refreshCollocations: updateCollocationSlot,
    get word() { return state.word; },
    get progress() { return state.progress; },
    get isPeek() { return state.peek; },
    get isSpell() { return state.spellMode; },
    rerender: render,
  };
}
