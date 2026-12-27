import {
  getBank,
  getCurrentTrackId,
  getTrack,
  saveProgressEntry,
  restoreProgressEntry,
  toggleMark,
  updateWordMeaning,
  appendMarkedReviewLog,
} from '../data/db.js';
import { getSettings, isFrontCollocationEnabled } from '../data/settings.js';
import { now } from '../core/clock.js';
import { calcUpcomingReviews, findEarlyStage, getRoundLabel } from '../core/scheduler.js';
import { applyReviewRating, applyFreeReviewRating } from '../core/review.js';
import { isSpellingCorrect, applySpellingSuccess, applySpellingMiss } from '../core/spelling.js';
import { getStreakInfo, maybeCheckin } from '../data/activity.js';
import { bumpDailyCounter } from '../data/counters.js';
import { enrichWords } from '../data/dict.js';
import { createCard } from './card.js';
import { esc, toast, openSheet, formatRemaining } from './dom.js';
import { openMeaningEditor } from './wordEditor.js';
import { speak } from '../platform/speech.js';
import { prefetchTts, speakText, stopPlaying } from '../platform/tts/engine.js';
import { triggerRatingHaptic } from '../platform/haptics.js';
import { playFeedbackSound } from '../platform/soundEffects.js';
import { burstFireworks, burstParticles } from './motion.js';
import { openSentenceWordSheet } from './sentenceLookup.js';
import { openSentenceGrammarSheet } from './sentenceGrammar.js';
import { mountAiFab, unmountAiFab, setWordAiContext } from './aiFab.js';
import { loadConfusableContext } from './confusableSheet.js';
import { getWordCollocationsMap, prefetchCollocations } from '../data/collocationsStore.js';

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

function waitingPage(app, { bank, track, part, stage, groups, ts }) {
  const sentence = (bank.kind || 'word') === 'sentence';
  const itemName = sentence ? '句子' : '单词';
  const hasStarted = Object.values(track.progress || {}).some((p) => p && Number(p.stage) >= 2);
  if (!hasStarted) {
    simplePage(app, `这份${sentence ? '句库' : '词本'}还没开始学`, `学完一份后，这里会出现要复习的${itemName}`);
    return;
  }

  const waiting = groups.filter((g) => g.nextReviewAt > ts);
  const due = groups.filter((g) => g.due);
  let earlyPart = part;
  let earlyStage = stage;
  if (!earlyPart && groups.length) earlyPart = groups[0].part;
  if (!earlyStage) earlyStage = findEarlyStage(track.progress, earlyPart);
  if (!earlyStage && groups.length) {
    const g = groups.find((x) => x.part === earlyPart) || groups[0];
    earlyPart = g.part;
    earlyStage = g.stage;
  }

  const rows = (waiting.length ? waiting : groups).map((g) => {
    const percent = Math.min(100, Math.round((g.stage / 7) * 100));
    const left = g.nextReviewAt - ts;
    return `
      <div class="wait-row">
        <div class="wait-head">
          <span>第 ${g.part} 份 · ${g.label}</span>
          <span>${g.nextReviewAt > ts ? `${formatRemaining(left)}后` : '现在可以复习'}</span>
        </div>
        <div class="thin-track"><div class="thin-fill" style="width:${percent}%"></div></div>
      </div>
    `;
  }).join('');

  app.root.innerHTML = `
    <div class="page review-wait">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">复习</div>
        <div class="topbar-spacer"></div>
      </header>

      <div class="empty-state small">
        <div class="empty-title">还没到复习时间</div>
        <div class="empty-sub">现在复习会浪费一次记忆周期 · 到点我会提醒你</div>
      </div>

      <div class="card wait-card">
        <div class="wait-title">${esc(bank.name)}${track.mode === 'rnd' ? ' · 乱序轨' : ''}</div>
        ${rows || '<div class="mini-empty">记忆正在巩固中，明天再见</div>'}
      </div>

      <div class="wait-actions">
        ${earlyStage ? '<button class="primary-btn wide" type="button" data-early>提前复习</button>' : ''}
        ${due.length ? '<button class="ghost-btn wide" type="button" data-due>有到期任务，去复习列表</button>' : ''}
        <button class="ghost-btn wide" type="button" data-home>返回首页</button>
      </div>
    </div>
  `;

  app.root.querySelector('[data-action="back"]').addEventListener('click', () => app.navigate('review-list'));
  app.root.querySelector('[data-home]').addEventListener('click', () => app.navigate('home'));
  app.root.querySelector('[data-early]')?.addEventListener('click', () => {
    app.navigate(`review-session?part=${earlyPart}&stage=${earlyStage}&early=1`);
  });
  app.root.querySelector('[data-due]')?.addEventListener('click', () => app.navigate('review-list'));
  app.setCleanup(null);
}

function completionPage(app, { title, todayNew, hardCount, streakText, sentence = false }) {
  stopPlaying();
  unmountAiFab();
  app.root.innerHTML = `
    <div class="page finish-page review-done">
      <div class="done-icon">🎉</div>
      <h1 class="finish-title">${esc(title)}</h1>
      <div class="done-streak">${esc(streakText)}</div>
      <div class="done-stat">今日已学 <b>${todayNew}</b> 个词/句</div>
      ${hardCount ? `
        <button class="hard-card" type="button" data-hard>
          🔥 本份还有 ${hardCount} 个难词没攻克，建议来一轮攻坚遍 ›
        </button>
      ` : ''}
      ${sentence ? '' : `
        <button class="finish-selftest" type="button" data-selftest>
          极速自测 · 30 秒检测今日记忆效果
        </button>
      `}
      <button class="primary-btn wide" type="button" data-home>返回首页</button>
    </div>
  `;
  app.root.querySelector('[data-home]').addEventListener('click', () => app.navigate('home'));
  app.root.querySelector('[data-selftest]')?.addEventListener('click', () => {
    app.navigate('self-test?scope=today');
  });
  app.root.querySelector('[data-hard]')?.addEventListener('click', () => {
    app.navigate('review-session?marked=1&sort=markedAt');
  });
  burstFireworks(app.root.querySelector('.done-icon'));
  app.setCleanup(null);
}

function runSession({
  app,
  bank,
  track,
  queue,
  part,
  stage,
  infoTitle,
  settings,
  allowSmartRepeat = false,
  spell = false,
  sentence = false,
  displayMap = null,
  onRating,
  onKnown,
  onFinish,
  onSpellSubmit,
  onSpellGiveUp,
}) {
  let lastAutoSpokenKey = '';
  const session = {
    queue: [...queue],
    index: 0,
    part,
    stage,
    cardShownAt: now(),
    smartCounts: new Map(),
    seen: [],
    finished: false,
  };

  let sentenceSpeaking = false;
  let confusableCtx = null;
  let collocationsMap = null;

  const card = createCard({
    spell,
    sentence,
    bankId: bank?.id || '',
    showFrontCollocation: !sentence && isFrontCollocationEnabled(settings, 'review'),
    getConfusableCtx: () => confusableCtx,
    getCollocationsMap: () => collocationsMap,
    onAnswer: (rating, _w, meta) => handleAnswer(rating, meta),
    onKnown: () => handleKnown(),
    onUndo: () => handleUndo(),
    onExpand: (word) => {
      if (sentence && settings.autoSpeakSentence !== false && word?.word) {
        speakText(word.word).catch(() => {});
      }
    },
    onMark: (word) => handleMark(word),
    onEdit: (word) => handleEdit(word),
    onSpeak: (word) => {
      // 单词卡的手动发音。
      if (sentence || !word?.word) return;
      if (!speak(word.word)) toast('系统 TTS 不可用');
    },
    // 句子卡：用户主动点击才朗读当前句子，不参与自动播放。
    onSpeakSentence: (word) => handleSpeakSentence(word),
    onTokenClick: (token, tokenIndex, word) => {
      openSentenceWordSheet(token, tokenIndex, word?.word || '', app);
    },
    onSentenceGrammar: (sentence) => {
      openSentenceGrammarSheet(sentence);
    },
    onPeek: () => handlePeek(),
    onPeekPrev: () => handlePeekPrev(),
    onSpellSubmit: (value) => handleSpellSubmit(value),
    onSpellGiveUp: () => handleSpellGiveUp(),
  });

  app.root.innerHTML = '';
  app.root.appendChild(card.el);
  mountAiFab(app);
  if (!sentence) {
    loadConfusableContext()
      .then((ctx) => {
        confusableCtx = ctx;
        card.refreshConfusables?.();
      })
      .catch(() => {});
    getWordCollocationsMap()
      .then((map) => {
        collocationsMap = map;
        card.refreshCollocations?.();
      })
      .catch(() => {});
  }
  app.setCleanup(() => { card.destroy(); stopPlaying(); unmountAiFab(); });

  let advancing = false;
  let peekIndex = -1;
  const undoStack = [];

  function syncUndoBtn() {
    card.setCanUndo(undoStack.length > 0);
  }

  function progressOf(word) {
    return word ? track.progress[word.id] : null;
  }

  function displayOf(word) {
    if (!word) return word;
    return displayMap?.get(word.id) || word;
  }

  function rememberSeen(word) {
    if (!word) return;
    if (session.seen.some((w) => w.id === word.id)) return;
    session.seen.push(word);
    if (session.seen.length > 60) session.seen.shift();
  }

  /** 复习页所有入口共用：只有单词卡自动朗读，句子卡一律不自动播放英文。 */
  function autoSpeakCard(word) {
    if (sentence) return;
    if (!settings.autoSpeakWord || !word?.word) return;
    const key = `${session.index}|${word.id}`;
    if (lastAutoSpokenKey === key) return;
    lastAutoSpokenKey = key;
    speakText(word.word).catch(() => {});
  }

  function updateSentenceSpeakLabel() {
    const btn = card.el.querySelector('[data-act="speak-sentence"]');
    const label = btn?.querySelector('[data-speak-label]');
    if (btn) btn.classList.toggle('playing', sentenceSpeaking);
    if (label) label.textContent = sentenceSpeaking ? '停止朗读' : '朗读英文';
  }

  /** 句子手动朗读：只朗读当前卡片句子，可重复播放、可中途停止。 */
  async function handleSpeakSentence(word) {
    if (!sentence) return;
    const text = word?.word;
    if (!text) return;
    if (sentenceSpeaking) {
      stopPlaying();
      sentenceSpeaking = false;
      updateSentenceSpeakLabel();
      return;
    }
    sentenceSpeaking = true;
    updateSentenceSpeakLabel();
    try {
      const res = await speakText(text);
      if (!res?.ok) toast(res?.message || '发音失败');
    } catch (err) {
      toast(err?.message || '发音失败');
    } finally {
      sentenceSpeaking = false;
      updateSentenceSpeakLabel();
    }
  }

  function updateInfo() {
    const total = session.queue.length;
    const percent = total ? Math.round((session.index / total) * 100) : 0;
    card.updateInfo({
      title: infoTitle,
      countdown: '不限时',
      meta: `已复习 ${session.index} / ${total}`,
      percent,
    });
  }

  async function finish() {
    if (session.finished) return;
    session.finished = true;
    await onFinish({ session });
  }

  function showCard({ enterFrom = '' } = {}) {
    if (session.index >= session.queue.length) {
      finish();
      return;
    }
    const word = session.queue[session.index];
    if (!word) {
      session.index += 1;
      showCard({ enterFrom });
      return;
    }
    const deckCount = Math.max(1, session.queue.length - session.index);
    card.setWord(displayOf(word), progressOf(word), { expanded: false, deckCount, enterFrom });
    // 切换卡片时停止上一词/上一句音频，避免串音。
    stopPlaying();
    if (sentence) {
      sentenceSpeaking = false;
      updateSentenceSpeakLabel();
    }
    setWordAiContext(app, word, {
      sentence, track, part: session.part, stage: progressOf(word)?.stage ?? 0, phase: 'review',
    });
    autoSpeakCard(word);
    if (!sentence) {
      const nextWords = session.queue.slice(session.index + 1, session.index + 4);
      prefetchTts(nextWords.map((w) => w.word)).catch(() => {});
      prefetchCollocations(nextWords, collocationsMap);
    }
    session.cardShownAt = now();
    updateInfo();
  }

  function maybeRepeat(word, rating, dwell) {
    if (!allowSmartRepeat || !settings.smartRepeat) return;
    const count = session.smartCounts.get(word.id) || 0;
    if (count >= 3) return;
    let reason = '';
    if (rating === 'unfamiliar') reason = 'unfamiliar';
    else if (dwell >= 12_000 && session.stage >= 4) reason = 'dwell';
    if (!reason) return;
    session.smartCounts.set(word.id, count + 1);
    session.queue.push(word);
    toast(reason === 'unfamiliar' ? '已加入加练，稍后再出现一次' : '这个词刚才想了较久，再加练一次');
  }

  async function advance() {
    session.index += 1;
    updateInfo();
    if (session.index >= session.queue.length) {
      await finish();
    } else {
      showCard();
    }
  }

  async function handleAnswer(rating, { fromSwipe = false } = {}) {
    if (advancing || card.isPeek) return;
    const word = session.queue[session.index];
    if (!word) return;
    advancing = true;
    try {
      triggerRatingHaptic(rating).catch(() => {});
      playFeedbackSound(rating === 'unfamiliar' ? 'wrong' : 'correct').catch(() => {});
      if (!fromSwipe) {
        await card.flyOut(rating === 'unfamiliar' ? 'left' : 'right');
      }

      undoStack.push({
        prevIndex: session.index,
        prevQueueLen: session.queue.length,
        wordId: word.id,
        prevProgress: track.progress[word.id] ? { ...track.progress[word.id] } : null,
        hadSmart: session.smartCounts.has(word.id),
        prevSmart: session.smartCounts.get(word.id) || 0,
      });
      syncUndoBtn();

      const ts = now();
      const dwell = ts - session.cardShownAt;
      maybeRepeat(word, rating, dwell);
      await onRating(word, rating, { ts, dwell, session });
      rememberSeen(word);
      await advance();
    } finally {
      advancing = false;
    }
  }

  async function handleKnown() {
    if (advancing || card.isPeek) return;
    const word = session.queue[session.index];
    if (!word) return;
    advancing = true;
    try {
      triggerRatingHaptic('remember').catch(() => {});
      playFeedbackSound('correct').catch(() => {});

      undoStack.push({
        prevIndex: session.index,
        prevQueueLen: session.queue.length,
        wordId: word.id,
        prevProgress: track.progress[word.id] ? { ...track.progress[word.id] } : null,
        hadSmart: session.smartCounts.has(word.id),
        prevSmart: session.smartCounts.get(word.id) || 0,
      });
      syncUndoBtn();

      app.root.querySelector('.st-known')?.classList.add('done');
      await onKnown(word, { ts: now(), session });
      await card.flyOut('right');
      rememberSeen(word);
      await advance();
    } finally {
      advancing = false;
    }
  }

  async function handleMark(word) {
    if (!word) return;
    try {
      const p = await toggleMark(track.trackId, word.id, session.part);
      track.progress[word.id] = p;
      card.setProgress(p);
      triggerRatingHaptic('fuzzy').catch(() => {});
      if (p.marked) burstParticles(card.el.querySelector('[data-act="mark"]'), { color: 'var(--amber)', count: 8 });
      toast(p.marked ? '已加入难词本' : '已移出难词本');
    } catch (err) {
      toast(err.message || '标记失败');
    }
  }

  async function handleSpellSubmit(value) {
    if (advancing || card.isPeek || !onSpellSubmit) return;
    const word = session.queue[session.index];
    if (!word) return;
    advancing = true;
    setTimeout(() => { advancing = false; }, 300);
    const snap = {
      prevIndex: session.index,
      prevQueueLen: session.queue.length,
      wordId: word.id,
      prevProgress: track.progress[word.id] ? { ...track.progress[word.id] } : null,
      hadSmart: session.smartCounts.has(word.id),
      prevSmart: session.smartCounts.get(word.id) || 0,
    };
    const res = await onSpellSubmit(word, value, { ts: now() });
    if (res?.correct) {
      undoStack.push(snap);
      syncUndoBtn();
      card.showSpellResult(true, word.word);
      triggerRatingHaptic('remember').catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 450));
      rememberSeen(word);
      await advance();
    } else {
      card.showSpellResult(false, word.word);
      triggerRatingHaptic('unfamiliar').catch(() => {});
      advancing = false;
    }
  }

  async function handleSpellGiveUp() {
    if (advancing || card.isPeek || !onSpellGiveUp) return;
    const word = session.queue[session.index];
    if (!word) return;
    advancing = true;
    setTimeout(() => { advancing = false; }, 300);
    triggerRatingHaptic('unfamiliar').catch(() => {});
    undoStack.push({
      prevIndex: session.index,
      prevQueueLen: session.queue.length,
      wordId: word.id,
      prevProgress: track.progress[word.id] ? { ...track.progress[word.id] } : null,
      hadSmart: session.smartCounts.has(word.id),
      prevSmart: session.smartCounts.get(word.id) || 0,
    });
    syncUndoBtn();
    await onSpellGiveUp(word, { ts: now() });
    card.exitSpell();
    rememberSeen(word);
    await advance();
  }

  async function handleUndo() {
    if (advancing || !undoStack.length) return;
    const snap = undoStack.pop();
    if (!snap) return;
    advancing = true;
    setTimeout(() => { advancing = false; }, 200);
    stopPlaying();
    triggerRatingHaptic('unfamiliar').catch(() => {});

    session.queue.length = snap.prevQueueLen;
    if (snap.hadSmart) session.smartCounts.set(snap.wordId, snap.prevSmart);
    else session.smartCounts.delete(snap.wordId);

    await restoreProgressEntry(track.trackId, snap.wordId, snap.prevProgress);
    session.index = snap.prevIndex;
    syncUndoBtn();
    toast('已撤回上一词');
    lastAutoSpokenKey = '';
    showCard({ enterFrom: 'left' });
  }

  function handleEdit(word) {
    if (!word) return;
    openMeaningEditor(word, async (value) => {
      await updateWordMeaning(track.trackId, word.id, value);
      word.meaning = value;
      card.rerender();
    }, {
      collocationsMap: sentence ? null : (collocationsMap || {}),
      sentence,
      onCollocationsSaved: (nextMap) => {
        collocationsMap = nextMap;
        card.refreshCollocations?.();
      },
    });
  }

  function handlePeek() {
    if (!session.seen.length) {
      toast('还没有更早的词');
      return;
    }
    peekIndex = session.seen.length - 1;
    const word = session.seen[peekIndex];
    card.setPeek(displayOf(word), progressOf(word));
  }

  function handlePeekPrev() {
    if (peekIndex <= 0) {
      toast('已经是最早的词了');
      return;
    }
    peekIndex -= 1;
    const word = session.seen[peekIndex];
    card.setPeek(displayOf(word), progressOf(word));
  }

  showCard();
  return session;
}

function hardDetailSheet(app, track, markedWords) {
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="hard-detail">
      ${markedWords.map((w) => `
        <div class="prow">
          <span class="prow-word">${esc(w.word)}</span>
          <span class="prow-meaning">${esc(w.meaning)}</span>
          <span class="badge">${w.part ? `第${w.part}份` : '未分份'}</span>
        </div>
      `).join('')}
    </div>
  `;
  const sheet = openSheet({
    title: '还有难词没攻克',
    subtitle: `共 ${markedWords.length} 个，建议再来一轮`,
    body,
    footer: '<button class="ghost-btn wide" type="button" data-close>关闭</button>',
  });
  sheet.footer.querySelector('[data-close]').addEventListener('click', () => sheet.close());
}

export async function renderReviewPage(app) {
  const query = app.getQuery();
  const bankId = await app.getCurrentBankId();
  const bank = bankId ? await getBank(bankId) : null;
  if (!bank) {
    simplePage(app, '还没有词库', '先去导入一个词库再来复习');
    return;
  }
  const sentence = (bank.kind || 'word') === 'sentence';
  const unit = sentence ? '句' : '词';
  const itemName = sentence ? '句子' : '单词';
  const displayFor = async (queue) => (sentence ? null : enrichWords(queue));

  const trackId = await getCurrentTrackId(bankId);
  const track = await getTrack(trackId);
  if (!track) {
    simplePage(app, '还没有词库数据', '先在首页选择或导入一个词库');
    return;
  }

  const ts = now();
  const progress = track.progress || {};
  const settings = await getSettings();
  const free = query.get('free') === '1';
  const markedMode = query.get('marked') === '1';

  if (markedMode) {
    const sort = query.get('sort') === 'part' ? 'part' : 'markedAt';
    let markedWords = track.words.filter((w) => progress[w.id]?.marked);
    markedWords = markedWords.slice().sort((a, b) => {
      const pa = progress[a.id]?.markedAt || 0;
      const pb = progress[b.id]?.markedAt || 0;
      if (sort === 'part') {
        return (Number(a.part) - Number(b.part)) || (pb - pa);
      }
      return pb - pa;
    });
    if (!markedWords.length) {
      simplePage(app, '难词本还是空的', `在背${itemName}卡或${sentence ? '句表' : '词表'}里点「难词本」把${itemName}加进来`);
      return;
    }

    const stats = { total: markedWords.length, known: 0, unknown: 0 };
    const log = [];
    const displayMap = await displayFor(markedWords);
    runSession({
      app,
      bank,
      track,
      queue: markedWords,
      part: 0,
      stage: 4,
      infoTitle: `难词本 · ${markedWords.length} ${unit}`,
      settings: { ...settings, smartRepeat: false },
      allowSmartRepeat: false,
      sentence,
      displayMap,
      onRating: async (word, rating, { ts: t }) => {
        log.push({ wordId: word.id, rating, at: t, stage: -1, source: 'marked' });
        await bumpDailyCounter(track.trackId, 'review', 1, t);
        if (rating === 'remember') stats.known += 1;
        else stats.unknown += 1;
      },
      onKnown: async (word, { ts: t }) => {
        log.push({ wordId: word.id, rating: 'remember', at: t, stage: -1, source: 'marked', known: true });
        stats.known += 1;
        toast('已归入我认识的词');
      },
      onFinish: async () => {
        await appendMarkedReviewLog(track.trackId, log);
        const remaining = track.words.filter((w) => track.progress[w.id]?.marked);
        const t = now();
        await maybeCheckin(t);
        const streakInfo = await getStreakInfo(t);
        stopPlaying();
        unmountAiFab();
        app.root.innerHTML = `
          <div class="page finish-page review-done">
            <div class="done-icon">🎉</div>
            <h1 class="finish-title">难词本复习完成</h1>
            <div class="done-streak">${streakInfo.streakDays > 0 ? `🔥 连续打卡 ${streakInfo.streakDays} 天` : '开始你的打卡之旅'}</div>
            <div class="muted" style="margin-top:6px">共 ${stats.total} ${unit} · 认识 ${stats.known} · 不认识 ${stats.unknown}</div>
            <div class="marked-summary">
              <div><b>${stats.total}</b><span>总数</span></div>
              <div><b>${stats.known}</b><span>认识</span></div>
              <div><b>${stats.unknown}</b><span>不认识</span></div>
            </div>
            <div class="done-stat">今日已学 <b>${streakInfo.todayWords}</b> 个词/句</div>
            <button class="primary-btn wide" type="button" data-home>返回首页</button>
          </div>
        `;
        app.root.querySelector('[data-home]').addEventListener('click', () => app.navigate('home'));
        app.setCleanup(null);
        if (remaining.length && app.getRoute() === 'review-session') {
          setTimeout(() => {
            if (app.getRoute() === 'review-session') hardDetailSheet(app, track, remaining);
          }, 1500);
        }
      },
    });
    return;
  }

  if (!track.plan) {
    simplePage(app, '还没有学习计划', '先在首页开始学习一份');
    return;
  }
  const plan = track.plan;

  if (free) {
    const part = Math.min(Number(query.get('part')) || plan.currentPart, plan.partCount);
    const queue = track.words.filter((w) => {
      const p = progress[w.id];
      return Number(w.part) === part
        && p
        && Number(p.stage) >= 7
        && p.firstStudyAt;
    });
    if (!queue.length) {
      simplePage(app, `本份暂无可自主复习的${itemName}`, `本份还没有学满七遍的${itemName}，先学完再来巩固吧`);
      return;
    }

    runSession({
      app,
      bank,
      track,
      queue,
      part,
      stage: 7,
      infoTitle: `第 ${part} 份 · 自主复习`,
      settings,
      allowSmartRepeat: false,
      sentence,
      displayMap: await displayFor(queue),
      onRating: async (word, rating, { ts: t }) => {
        const p = applyFreeReviewRating(track.progress[word.id] || {}, rating, t);
        await saveProgressEntry(track.trackId, word.id, p, part);
        track.progress[word.id] = p;
        await bumpDailyCounter(track.trackId, 'review', 1, t);
      },
      onKnown: async (word, { ts: t }) => {
        const p = applyFreeReviewRating(track.progress[word.id] || {}, 'remember', t);
        p.known = true;
        p.knownAt = t;
        await saveProgressEntry(track.trackId, word.id, p, part);
        track.progress[word.id] = p;
        toast('已归入我认识的词');
      },
      onFinish: async () => {
        const t = now();
        await maybeCheckin(t);
        const info = await getStreakInfo(t);
        const partWords = track.words.filter((w) => Number(w.part) === part);
        const hardCount = partWords.filter((w) => track.progress[w.id]?.marked).length;
        completionPage(app, {
          title: '本份已再巩固一遍',
          todayNew: info.todayWords,
          hardCount,
          streakText: info.streakDays > 0 ? `🔥 连续打卡 ${info.streakDays} 天` : '开始你的打卡之旅',
          sentence,
        });
      },
    });
    return;
  }

  let part = Number(query.get('part')) || 0;
  let stage = Number(query.get('stage')) || 0;
  const early = query.get('early') === '1';
  const groups = calcUpcomingReviews(progress, ts);
  const dueGroups = groups.filter((g) => g.due);

  if (!part) {
    if (dueGroups.length) {
      part = dueGroups[0].part;
      stage = dueGroups[0].stage;
    } else {
      part = Math.min(plan.currentPart, plan.partCount);
      stage = findEarlyStage(progress, part);
    }
  }
  if (!stage) stage = findEarlyStage(progress, part);

  if (!part || !stage || stage < 2 || stage >= 7) {
    waitingPage(app, { bank, track, part, stage, groups, ts });
    return;
  }

  const partWords = track.words.filter((w) => Number(w.part) === Number(part));
  const queue = partWords.filter((w) => {
    const p = progress[w.id];
    if (!p) return false;
    if (Number(p.stage) !== Number(stage)) return false;
    if (!p.firstStudyAt) return false;
    if (early) return true;
    return p.nextReviewAt != null && p.nextReviewAt > 0 && p.nextReviewAt <= ts;
  });

  if (!queue.length) {
    waitingPage(app, { bank, track, part, stage, groups, ts });
    return;
  }

  if (early) toast(`提前复习：只复习第 ${stage + 1} 遍`);

  runSession({
    app,
    bank,
    track,
    queue,
    part,
    stage,
    infoTitle: `第 ${part} 份 · ${getRoundLabel(stage + 1)}${early ? ' · 提前' : ''}`,
    settings,
    allowSmartRepeat: true,
    spell: true,
    sentence,
    displayMap: await displayFor(queue),
    onSpellSubmit: async (word, value, { ts: t }) => {
      const p = track.progress[word.id] || {};
      await bumpDailyCounter(track.trackId, 'review', 1, t);
      if (isSpellingCorrect(word.word, value)) {
        const next = applySpellingSuccess(p, t);
        await saveProgressEntry(track.trackId, word.id, next, part);
        track.progress[word.id] = next;
        if (next.stage > (Number(p.stage) || 0) + 1) {
          toast(`拼对了 · 跳过第 ${(Number(p.stage) || 0) + 1} 遍`);
        }
        return { correct: true };
      }
      const next = applySpellingMiss(p, t);
      await saveProgressEntry(track.trackId, word.id, next, part);
      track.progress[word.id] = next;
      return { correct: false };
    },
    onSpellGiveUp: async (word, { ts: t }) => {
      const p = applyReviewRating(track.progress[word.id] || {}, 'fuzzy', t);
      await saveProgressEntry(track.trackId, word.id, p, part);
      track.progress[word.id] = p;
      await bumpDailyCounter(track.trackId, 'review', 1, t);
      toast('已按模糊处理');
    },
    onRating: async (word, rating, { ts: t, dwell }) => {
      const p = applyReviewRating(track.progress[word.id] || {}, rating, t);
      if (dwell >= 5_000) {
        p.hesitateCount = (Number(p.hesitateCount) || 0) + 1;
      }
      await saveProgressEntry(track.trackId, word.id, p, part);
      track.progress[word.id] = p;
      await bumpDailyCounter(track.trackId, 'review', 1, t);
    },
    onKnown: async (word, { ts: t }) => {
      const p = applyReviewRating(track.progress[word.id] || {}, 'remember', t, { known: true });
      await saveProgressEntry(track.trackId, word.id, p, part);
      track.progress[word.id] = p;
      toast('已归入我认识的词 · 学习计划里不再出现');
    },
    onFinish: async () => {
      const t = now();
      await maybeCheckin(t);
      const info = await getStreakInfo(t);
      const hardCount = partWords.filter((w) => track.progress[w.id]?.marked).length;
      completionPage(app, {
        title: '今日打卡成功！',
        todayNew: info.todayWords,
        hardCount,
        streakText: info.streakDays > 0 ? `🔥 连续打卡 ${info.streakDays} 天` : '开始你的打卡之旅',
        sentence,
      });
    },
  });
}
