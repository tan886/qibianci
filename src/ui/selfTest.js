import { getBank, getCurrentTrackId, getTrack, toggleMark } from '../data/db.js';
import { enrichWords } from '../data/dict.js';
import { getSettings, saveSettings, isFrontCollocationEnabled } from '../data/settings.js';
import { getWordCollocationsMap, prefetchCollocations } from '../data/collocationsStore.js';
import { buildFrontCollocationHintHtml, wireFrontCollocationHint } from './collocationSheet.js';
import { now } from '../core/clock.js';
import { buildQuestions, scopeWords, SELFTEST_COUNT, SELFTEST_COUNTS } from '../core/selftest.js';
import { esc, toast } from './dom.js';
import { speak } from '../platform/speech.js';
import { prefetchTts, stopPlaying } from '../platform/tts/engine.js';
import { triggerRatingHaptic } from '../platform/haptics.js';
import { playFeedbackSound } from '../platform/soundEffects.js';
import { animateNumber, burstCheckSparkle, burstFireworks, burstParticles, checkSvgHtml } from './motion.js';

const SCOPE_LABEL = { all: '全部词', today: '今日词', hard: '难词' };
const SCOPE_NEXT = { all: 'today', today: 'hard', hard: 'all' };
const DIR_LABEL = { 'cn-en': '中 → 英', 'en-cn': '英 → 中' };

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

export async function renderSelfTest(app) {
  const bankId = await app.getCurrentBankId();
  const bank = bankId ? await getBank(bankId) : null;
  if (!bank) {
    simplePage(app, '还没有词库', '先去导入一个词库再自测');
    return;
  }
  if ((bank.kind || 'word') === 'sentence') {
    simplePage(app, '句子暂不支持自测', '句子库可以在句表里速刷和复习');
    return;
  }
  const [trackId, settings] = await Promise.all([getCurrentTrackId(bankId), getSettings()]);
  const track = await getTrack(trackId);
  if (!track || !track.words.length) {
    simplePage(app, '词表还是空的', '先导入单词再来自测');
    return;
  }

  const progress = track.progress || {};
  const [displayMap, initialCollocMap] = await Promise.all([
    enrichWords(track.words),
    getWordCollocationsMap(),
  ]);
  let collocationsMap = initialCollocMap || {};
  const displayOf = (word) => (word && displayMap.get(word.id)) || word;
  const query = app.getQuery();
  const initialCount = SELFTEST_COUNTS.includes(Number(settings.selfTestCount))
    ? Number(settings.selfTestCount)
    : SELFTEST_COUNT;
  const state = {
    direction: 'en-cn',
    scope: query.get('scope') === 'today' ? 'today' : 'all',
    count: initialCount,
    questions: [],
    index: 0,
    answers: [],
    answered: false,
    currentHadMiss: false,
    startedAt: 0,
    finished: false,
  };
  let nextTimer = 0;
  let ansSpeakTimer = 0;

  function stopNextTimer() {
    if (nextTimer) {
      clearTimeout(nextTimer);
      nextTimer = 0;
    }
    if (ansSpeakTimer) {
      clearTimeout(ansSpeakTimer);
      ansSpeakTimer = 0;
    }
  }

  function stopTimer() {
    stopNextTimer();
  }

  function cleanup() {
    stopTimer();
    stopPlaying();
  }

  function startRound() {
    cleanup();
    const usable = track.words.map(displayOf);
    const poolSize = new Set(
      usable.filter((w) => w.word && w.meaning).map((w) => w.word.toLowerCase()),
    ).size;
    if (poolSize < 4) {
      toast('词太少，至少需要 4 个词');
      simplePage(app, '词太少，至少需要 4 个词', '给词库补几个带释义的词再来');
      return false;
    }
    const candidates = scopeWords(usable, progress, state.scope, now());
    if (!candidates.length) {
      state.questions = [];
      renderEmpty();
      return false;
    }
    state.questions = buildQuestions(candidates, usable, {
      direction: state.direction,
      count: state.count,
    });
    if (!state.questions.length) {
      toast('词太少，至少需要 4 个词');
      simplePage(app, '词太少，至少需要 4 个词', '给词库补几个带释义的词再来');
      return false;
    }
    state.index = 0;
    state.answers = [];
    state.answered = false;
    state.currentHadMiss = false;
    state.finished = false;
    state.startedAt = Date.now();
    renderQuestion();
    return true;
  }

  function elapsed() {
    return Math.max(0, Date.now() - state.startedAt);
  }

  function progressPct() {
    const total = state.questions.length;
    if (!total) return 0;
    return Math.min(100, Math.round(((state.index + (state.answered ? 1 : 0)) / total) * 100));
  }

  function syncProgressFill() {
    const fill = app.root.querySelector('#st-fill');
    if (fill) fill.style.width = `${progressPct()}%`;
  }

  function topRowHtml() {
    return `
      <div class="st-top">
        <button class="st-pill st-undo" type="button" data-undo-q ${state.index === 0 && !state.answered ? 'disabled' : ''}>↩ 上一题</button>
        <div class="st-progress"><div class="st-progress-fill" id="st-fill" style="width:${progressPct()}%"></div></div>
        <span class="st-count">${Math.min(state.index + 1, state.questions.length)}/${state.questions.length}</span>
        <button class="st-pill" type="button" data-count-pick>${state.count}题</button>
        <button class="st-pill" type="button" data-dir>${DIR_LABEL[state.direction]}</button>
        <button class="st-pill" type="button" data-scope>${SCOPE_LABEL[state.scope]}</button>
      </div>
    `;
  }

  function wireTop() {
    app.root.querySelector('[data-undo-q]')?.addEventListener('click', handleUndoQuestion);
    app.root.querySelector('[data-count-pick]')?.addEventListener('click', async () => {
      const idx = SELFTEST_COUNTS.indexOf(state.count);
      const next = SELFTEST_COUNTS[(idx + 1) % SELFTEST_COUNTS.length];
      state.count = next;
      await saveSettings({ selfTestCount: next });
      triggerRatingHaptic('fuzzy').catch(() => {});
      toast(`已切换为每轮 ${next} 题`);
      startRound();
    });
    app.root.querySelector('[data-dir]')?.addEventListener('click', () => {
      state.direction = state.direction === 'cn-en' ? 'en-cn' : 'cn-en';
      triggerRatingHaptic('fuzzy').catch(() => {});
      startRound();
    });
    app.root.querySelector('[data-scope]')?.addEventListener('click', () => {
      state.scope = SCOPE_NEXT[state.scope];
      triggerRatingHaptic('fuzzy').catch(() => {});
      startRound();
    });
  }

  function speakWord(wordText) {
    if (wordText && !speak(wordText)) toast('系统 TTS 不可用');
  }

  function renderQuestion({ skipAutoSpeak = false } = {}) {
    stopNextTimer();
    const q = state.questions[state.index];
    if (!q) {
      finishRound();
      return;
    }
    state.answered = false;
    state.currentHadMiss = false;
    const isEnCn = q.direction === 'en-cn';
    const enriched = displayOf(q.word);

    app.root.innerHTML = `
      <div class="page selftest-page">
        ${topRowHtml()}
        <div class="st-body st-body-thumb">
          <div class="st-hero">
            ${isEnCn ? `
              <button class="st-hero-word" type="button" data-speak-stem>${esc(q.stem)}</button>
              <button class="st-hero-phonetic" type="button" data-speak-stem2>
                <span>🔊</span>
                <span>${esc(enriched?.phonetic || '点击发音')}</span>
              </button>
              ${isFrontCollocationEnabled(settings, 'selfTest') ? '<div class="st-front-colloc-slot" data-st-front-colloc-slot></div>' : ''}
            ` : `
              <div class="st-hero-cn">${esc(q.stem)}</div>
              <span class="st-hint">${esc(q.hint)}</span>
            `}
          </div>

          <div class="st-lower">
            <div class="st-options st-grid-2x2">
              ${q.options.map((opt, i) => `
                <button class="st-option st-block-option" type="button" data-opt="${i}">
                  <span class="st-opt-badge" data-opt-badge hidden></span>
                  <div class="st-opt-sub" data-opt-sub hidden></div>
                  <div class="st-option-text">${esc(opt.text)}</div>
                </button>
              `).join('')}
            </div>
            <div class="st-tip" data-st-tip>${isEnCn ? '点击下方大方块作答 · 点英文随时重听' : '看中文，点击下方英文大方块作答'}</div>
          </div>
        </div>
      </div>
    `;

    wireTop();
    app.root.querySelector('[data-speak-stem]')?.addEventListener('click', () => speakWord(q.word.word));
    app.root.querySelector('[data-speak-stem2]')?.addEventListener('click', () => speakWord(q.word.word));
    const mountStFrontColloc = () => {
      if (!isEnCn || !isFrontCollocationEnabled(settings, 'selfTest')) return;
      const slot = app.root.querySelector('[data-st-front-colloc-slot]');
      if (!slot) return;
      slot.innerHTML = buildFrontCollocationHintHtml(enriched, collocationsMap, { enabled: true });
      wireFrontCollocationHint(slot, enriched, collocationsMap, {
        autoFetchIfEmpty: true,
        onFetched: (nextMap) => {
          if (nextMap) collocationsMap = nextMap;
          if (!state.finished && state.questions[state.index] === q) mountStFrontColloc();
        },
      });
    };
    mountStFrontColloc();
    const upcomingWords = state.questions.slice(state.index + 1, state.index + 4).map((x) => x?.word?.word).filter(Boolean);
    prefetchCollocations(upcomingWords, collocationsMap);
    if (upcomingWords.length) {
      prefetchTts(upcomingWords).catch(() => {});
    }
    app.root.querySelectorAll('[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => choose(Number(btn.dataset.opt)));
    });
    app.setCleanup(cleanup);

    if (!skipAutoSpeak && isEnCn && settings.autoSpeakWord !== false) {
      speakWord(q.word.word);
    }
  }

  function handleUndoQuestion() {
    if (state.finished) return;
    stopNextTimer();
    stopPlaying();
    if (state.answered) {
      state.answers.pop();
      state.answered = false;
      triggerRatingHaptic('unfamiliar').catch(() => {});
      renderQuestion();
      return;
    }
    if (state.index > 0) {
      state.index -= 1;
      state.answers.pop();
      triggerRatingHaptic('unfamiliar').catch(() => {});
      renderQuestion();
    }
  }

  function choose(index) {
    if (state.answered || state.finished) return;
    const q = state.questions[state.index];
    const chosen = q.options[index];
    const buttons = Array.from(app.root.querySelectorAll('[data-opt]'));
    const chosenBtn = buttons[index];
    if (!chosenBtn || chosenBtn.disabled) return;

    const isCorrect = !!chosen?.correct;
    const subEl = chosenBtn.querySelector('[data-opt-sub]');

    if (!isCorrect) {
      state.currentHadMiss = true;
      chosenBtn.disabled = true;
      chosenBtn.classList.remove('wrong');
      void chosenBtn.offsetWidth;
      chosenBtn.classList.add('wrong');
      if (subEl) {
        subEl.textContent = q.direction === 'en-cn' ? (chosen.wordText || '') : (chosen.meaning || '');
        subEl.hidden = !subEl.textContent;
      }
      triggerRatingHaptic('unfamiliar').catch(() => {});
      playFeedbackSound('wrong').catch(() => {});
      return;
    }

    state.answered = true;
    syncProgressFill();
    const undoBtn = app.root.querySelector('[data-undo-q]');
    if (undoBtn) undoBtn.disabled = false;

    state.answers.push({
      question: q,
      chosen: chosen?.text || '',
      correct: !state.currentHadMiss,
    });

    buttons.forEach((btn, i) => {
      btn.disabled = true;
      const opt = q.options[i];
      const badgeEl = btn.querySelector('[data-opt-badge]');
      const sEl = btn.querySelector('[data-opt-sub]');

      if (i === index) {
        btn.classList.remove('wrong', 'dimmed');
        btn.classList.add('correct');
        if (badgeEl) {
          badgeEl.hidden = false;
          badgeEl.innerHTML = checkSvgHtml();
        }
        if (sEl && opt.wordText && q.direction === 'en-cn') {
          sEl.textContent = opt.wordText;
          sEl.hidden = false;
        } else if (sEl && opt.meaning && q.direction === 'cn-en') {
          sEl.textContent = opt.meaning;
          sEl.hidden = false;
        }
      } else {
        btn.classList.remove('wrong');
        btn.classList.add('dimmed');
      }
    });

    const badgeTarget = chosenBtn.querySelector('[data-opt-badge]') || chosenBtn;
    triggerRatingHaptic('remember').catch(() => {});
    playFeedbackSound('correct').catch(() => {});
    burstCheckSparkle(badgeTarget);

    stopNextTimer();

    // 看中想英：选对后错峰 110ms 自动读正确英文单词，避免与叮咚音效抢声
    if (q.direction === 'cn-en' && settings.autoSpeakWord !== false) {
      ansSpeakTimer = setTimeout(() => {
        if (!state.finished) speakWord(q.word.word);
      }, 110);
    }
    const tipEl = app.root.querySelector('[data-st-tip]');
    if (tipEl) {
      tipEl.innerHTML = `<button class="mini-chip" type="button" data-replay-ans>🔊 ${esc(q.word.word)} · 再听一遍</button>`;
      tipEl.querySelector('[data-replay-ans]')?.addEventListener('click', () => speakWord(q.word.word));
    }

    nextTimer = setTimeout(() => {
      if (state.finished) return;
      if (state.index + 1 >= state.questions.length) {
        finishRound();
        return;
      }
      state.index += 1;
      renderQuestion();
    }, 850);
  }

  function finishRound() {
    if (state.finished) return;
    state.finished = true;
    cleanup();
    const total = state.questions.length;
    const correct = state.answers.filter((a) => a.correct).length;
    const pct = total ? Math.round((correct / total) * 100) : 0;
    const used = Math.max(1, Math.round(elapsed() / 1000));
    const wrong = state.answers.filter((a) => !a.correct);

    app.root.innerHTML = `
      <div class="page selftest-page">
        <div class="st-result">
          <div class="st-result-label">本轮结束</div>
          <div class="st-score"><b data-st-score>0</b> <span>/ ${total}</span></div>
          <div class="st-meta">用时 ${used} 秒 · 正确率 <span data-st-pct>0%</span></div>
          ${wrong.length ? `
            <div class="st-wrong-title">错题 ${wrong.length} 个</div>
            <div class="st-wrong-list">
              ${wrong.map((a) => `
                <div class="st-wrong-row">
                  <div class="st-wrong-text">
                    <b>${esc(a.question.stem)}</b>
                    <small>${esc(a.question.answer)}</small>
                  </div>
                  <button class="st-mark" type="button" data-mark="${a.question.word.id}">加入难词本</button>
                </div>
              `).join('')}
            </div>
          ` : '<div class="st-all-right">🎉 全部答对</div>'}
          <div class="st-result-actions">
            <button class="primary-btn wide" type="button" data-again>再来一轮</button>
            <button class="ghost-btn wide" type="button" data-home>返回</button>
          </div>
        </div>
      </div>
    `;

    animateNumber(app.root.querySelector('[data-st-score]'), correct, { duration: 640 });
    animateNumber(app.root.querySelector('[data-st-pct]'), pct, { suffix: '%', duration: 760 });
    if (pct >= 80 && total > 0) {
      burstFireworks(app.root.querySelector('.st-result'));
    }

    app.root.querySelector('[data-again]').addEventListener('click', () => startRound());
    app.root.querySelector('[data-home]').addEventListener('click', () => app.navigate('home'));
    app.root.querySelectorAll('[data-mark]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const word = track.words.find((w) => w.id === btn.dataset.mark);
        if (!word) return;
        try {
          const p = await toggleMark(track.trackId, word.id, word.part);
          track.progress[word.id] = p;
          btn.textContent = p.marked ? '已加入难词本' : '已移出难词本';
          btn.disabled = true;
          triggerRatingHaptic('fuzzy').catch(() => {});
          if (p.marked) burstParticles(btn, { color: 'var(--amber)', count: 10 });
        } catch (err) {
          toast(err.message || '标记失败');
        }
      });
    });
    app.setCleanup(cleanup);
  }

  function renderEmpty() {
    cleanup();
    const label = SCOPE_LABEL[state.scope];
    app.root.innerHTML = `
      <div class="page selftest-page">
        <div class="st-top">
          <div class="st-progress"><div class="st-progress-fill" style="width:0%"></div></div>
          <button class="st-pill" type="button" data-dir>${DIR_LABEL[state.direction]}</button>
          <button class="st-pill" type="button" data-scope>${label}</button>
        </div>
        <div class="empty-state">
          <div class="empty-title">${label}里还没有可以自测的词</div>
          <div class="empty-sub">换一个范围，或先去学几个词</div>
          <button class="ghost-btn" type="button" data-home>返回</button>
        </div>
      </div>
    `;
    wireTop();
    app.root.querySelector('[data-home]').addEventListener('click', () => app.navigate('home'));
    app.setCleanup(cleanup);
  }

  startRound();
}
