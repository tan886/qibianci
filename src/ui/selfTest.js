import { getBank, getCurrentTrackId, getTrack, toggleMark } from '../data/db.js';
import { now } from '../core/clock.js';
import { buildQuestions, scopeWords, SELFTEST_MS } from '../core/selftest.js';
import { esc, toast } from './dom.js';

const SCOPE_LABEL = { all: '全部词', today: '今日词', hard: '难词' };
const SCOPE_NEXT = { all: 'today', today: 'hard', hard: 'all' };
const DIR_LABEL = { 'cn-en': '中 → 英', 'en-cn': '英 → 中' };
const LETTERS = ['A', 'B', 'C', 'D'];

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
  const trackId = await getCurrentTrackId(bankId);
  const track = await getTrack(trackId);
  if (!track || !track.words.length) {
    simplePage(app, '词表还是空的', '先导入单词再来自测');
    return;
  }

  const progress = track.progress || {};
  const query = app.getQuery();
  const state = {
    direction: 'cn-en',
    scope: query.get('scope') === 'today' ? 'today' : 'all',
    questions: [],
    index: 0,
    answers: [],
    answered: false,
    startedAt: 0,
    finished: false,
  };
  let timer = 0;

  function stopTimer() {
    if (timer) {
      clearInterval(timer);
      timer = 0;
    }
  }

  function startRound() {
    stopTimer();
    const poolSize = new Set(
      track.words.filter((w) => w.word && w.meaning).map((w) => w.word.toLowerCase()),
    ).size;
    if (poolSize < 4) {
      toast('词太少，至少需要 4 个词');
      simplePage(app, '词太少，至少需要 4 个词', '给词库补几个带释义的词再来');
      return false;
    }
    const candidates = scopeWords(track.words, progress, state.scope, now());
    if (!candidates.length) {
      state.questions = [];
      renderEmpty();
      return false;
    }
    state.questions = buildQuestions(candidates, track.words, {
      direction: state.direction,
      count: 5,
    });
    if (!state.questions.length) {
      toast('词太少，至少需要 4 个词');
      simplePage(app, '词太少，至少需要 4 个词', '给词库补几个带释义的词再来');
      return false;
    }
    state.index = 0;
    state.answers = [];
    state.answered = false;
    state.finished = false;
    state.startedAt = Date.now();
    renderQuestion();
    timer = setInterval(tick, 100);
    return true;
  }

  function elapsed() {
    return Math.min(SELFTEST_MS, Date.now() - state.startedAt);
  }

  function tick() {
    if (state.finished) return;
    if (elapsed() >= SELFTEST_MS) {
      finishRound();
      return;
    }
    const fill = document.getElementById('st-fill');
    if (fill) fill.style.width = `${(elapsed() / SELFTEST_MS) * 100}%`;
  }

  function topRowHtml() {
    return `
      <div class="st-top">
        <div class="st-progress"><div class="st-progress-fill" id="st-fill" style="width:${(elapsed() / SELFTEST_MS) * 100}%"></div></div>
        <span class="st-count">${Math.min(state.index + 1, state.questions.length)}/${state.questions.length}</span>
        <button class="st-pill" type="button" data-dir>${DIR_LABEL[state.direction]}</button>
        <button class="st-pill" type="button" data-scope>${SCOPE_LABEL[state.scope]}</button>
      </div>
    `;
  }

  function wireTop() {
    app.root.querySelector('[data-dir]')?.addEventListener('click', () => {
      state.direction = state.direction === 'cn-en' ? 'en-cn' : 'cn-en';
      startRound();
    });
    app.root.querySelector('[data-scope]')?.addEventListener('click', () => {
      state.scope = SCOPE_NEXT[state.scope];
      startRound();
    });
  }

  function renderQuestion() {
    const q = state.questions[state.index];
    if (!q) {
      finishRound();
      return;
    }
    state.answered = false;
    app.root.innerHTML = `
      <div class="page selftest-page">
        ${topRowHtml()}
        <div class="st-body">
          <div class="st-stem-row">
            <div class="st-stem">${esc(q.stem)}</div>
            <span class="st-hint">${esc(q.hint)}</span>
          </div>
          <div class="st-options">
            ${q.options.map((opt, i) => `
              <button class="st-option" type="button" data-opt="${i}">
                <span class="st-letter">${LETTERS[i]}</span>
                <span class="st-option-text">${esc(opt.text)}</span>
              </button>
            `).join('')}
          </div>
          <div class="st-tip">点击选项，查看对错</div>
        </div>
      </div>
    `;
    wireTop();
    app.root.querySelectorAll('[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => choose(Number(btn.dataset.opt)));
    });
    app.setCleanup(() => stopTimer());
  }

  function choose(index) {
    if (state.answered || state.finished) return;
    state.answered = true;
    const q = state.questions[state.index];
    const chosen = q.options[index];
    state.answers.push({
      question: q,
      chosen: chosen?.text || '',
      correct: !!chosen?.correct,
    });
    app.root.querySelectorAll('[data-opt]').forEach((btn, i) => {
      btn.disabled = true;
      const opt = q.options[i];
      if (opt.correct) btn.classList.add('correct');
      else if (i === index) btn.classList.add('wrong');
    });
    if (navigator.vibrate) navigator.vibrate(chosen?.correct ? 10 : [20, 40, 20]);
    setTimeout(() => {
      if (state.finished) return;
      if (state.index + 1 >= state.questions.length) {
        finishRound();
        return;
      }
      state.index += 1;
      renderQuestion();
    }, 1000);
  }

  function finishRound() {
    if (state.finished) return;
    state.finished = true;
    stopTimer();
    const total = state.questions.length;
    const correct = state.answers.filter((a) => a.correct).length;
    const used = Math.max(1, Math.round(elapsed() / 1000));
    const wrong = state.answers.filter((a) => !a.correct);
    app.root.innerHTML = `
      <div class="page selftest-page">
        <div class="st-result">
          <div class="st-result-label">本轮结束</div>
          <div class="st-score">${correct} <span>/ ${total}</span></div>
          <div class="st-meta">用时 ${used} 秒 · 正确率 ${total ? Math.round((correct / total) * 100) : 0}%</div>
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
          if (navigator.vibrate) navigator.vibrate(10);
        } catch (err) {
          toast(err.message || '标记失败');
        }
      });
    });
    app.setCleanup(() => stopTimer());
  }

  function renderEmpty() {
    stopTimer();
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
    app.setCleanup(() => stopTimer());
  }

  startRound();
}
