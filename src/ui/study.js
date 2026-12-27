import {
  getBank,
  getCurrentTrackId,
  getTrack,
  commitStudiedWords,
  saveStudyDraft,
  getStudyDraft,
  clearStudyDraft,
  toggleMark,
  updateWordMeaning,
  updatePlan,
  saveProgressEntry,
  restoreProgressEntry,
  setKnown,
} from '../data/db.js';
import { getSettings, saveSettings, isFrontCollocationEnabled } from '../data/settings.js';
import { getStreakInfo, maybeCheckin } from '../data/activity.js';
import { bumpDailyCounter } from '../data/counters.js';
import { enrichWords } from '../data/dict.js';
import { now } from '../core/clock.js';
import { STUDY, MINUTE, HOUR } from '../core/constants.js';
import { calcStudyGroupSize, buildPass2ReviewIds } from '../core/studyOrder.js';
import { createCard } from './card.js';
import { esc, toast, formatClock } from './dom.js';
import { openMeaningEditor } from './wordEditor.js';
import { speak } from '../platform/speech.js';
import { prefetchTts, speakText, stopPlaying } from '../platform/tts/engine.js';
import { triggerRatingHaptic } from '../platform/haptics.js';
import { playFeedbackSound } from '../platform/soundEffects.js';
import { burstFireworks, burstParticles } from './motion.js';
import { syncReminder } from '../platform/notifications.js';
import { openSentenceWordSheet } from './sentenceLookup.js';
import { openSentenceGrammarSheet } from './sentenceGrammar.js';
import { mountAiFab, unmountAiFab, setWordAiContext } from './aiFab.js';
import { loadConfusableContext } from './confusableSheet.js';
import { getWordCollocationsMap, prefetchCollocations } from '../data/collocationsStore.js';

/** 单次会话内防重；不跨会话残留。 */

function simplePage(app, title, sub, actionText = '返回首页') {
  app.root.innerHTML = `
    <div class="page">
      <div class="empty-state">
        <div class="empty-title">${esc(title)}</div>
        <div class="empty-sub">${esc(sub)}</div>
        <button class="primary-btn" type="button" data-home>${esc(actionText)}</button>
      </div>
    </div>
  `;
  app.root.querySelector('[data-home]').addEventListener('click', () => app.navigate('home'));
  app.setCleanup(null);
}

export async function renderStudy(app) {
  const bankId = await app.getCurrentBankId();
  const bank = bankId ? await getBank(bankId) : null;
  if (!bank) {
    simplePage(app, '还没有词库', '先去导入一个词库，再开始学习');
    return;
  }
  const sentence = (bank.kind || 'word') === 'sentence';
  const unit = sentence ? '句' : '词';
  const itemName = sentence ? '句子' : '单词';

  const trackId = await getCurrentTrackId(bankId);
  const track = await getTrack(trackId);
  if (!track?.plan) {
    simplePage(app, '还没有学习计划', '先在首页点「开始学习」并选择份数');
    return;
  }
  const plan = track.plan;
  if (plan.currentPart > plan.partCount) {
    simplePage(app, `${sentence ? '句库' : '词库'}已学完`, '七遍已学完，可以随时自主复习');
    return;
  }

  const part = Math.min(plan.currentPart, plan.partCount);
  const settings = await getSettings();
  const draft = await getStudyDraft(trackId);

  let queue = null;
  let restored = null;
  if (draft && draft.part === part && Array.isArray(draft.queueIds)) {
    const mapped = draft.queueIds
      .map((id) => track.words.find((w) => w.id === id))
      .filter(Boolean);
    if (mapped.length === draft.queueIds.length && mapped.every((w) => Number(w.part) === part)) {
      queue = mapped;
      restored = draft;
    }
  }
  if (!queue) {
    queue = track.words.filter((w) => {
      if (Number(w.part) !== part) return false;
      const p = track.progress[w.id];
      return !p?.known && !(Number(p?.stage) >= 2);
    });
  }

  if (!queue.length) {
    simplePage(app, `本份没有需要学的${itemName}`, `这些${itemName}可能已经认识或学过了，去复习里看看吧`);
    return;
  }

  const ts = now();
  const groupSize = calcStudyGroupSize(queue.length, { sentence });
  const initCursor = Math.max(0, Math.min(queue.length, restored?.cursor ?? 0));
  const initGroupStart = restored?.groupStart ?? Math.floor(initCursor / groupSize) * groupSize;
  const safeGroupStart = initGroupStart > initCursor ? 0 : initGroupStart;
  const rawGroupEnd = Number(restored?.groupEnd);
  const initGroupEnd = Number.isFinite(rawGroupEnd) && rawGroupEnd >= initCursor && rawGroupEnd > safeGroupStart
    ? Math.min(rawGroupEnd, queue.length)
    : Math.min(safeGroupStart + groupSize, queue.length);
  const session = {
    trackId,
    part,
    queue,
    groupSize,
    cursor: initCursor,
    phase: restored?.phase === 'review' ? 'review' : 'study',
    studiedIds: new Set(restored?.studiedIds || []),
    groupStart: safeGroupStart,
    groupEnd: initGroupEnd,
    groupNo: restored?.groupNo ?? Math.floor(initCursor / groupSize) + 1,
    groupStartAt: restored?.groupStartAt ?? ts,
    totalStartAt: restored?.totalStartAt ?? ts,
    totalUp: !!restored?.totalUp,
    reviewIds: (restored?.reviewIds || []).filter((id) => track.words.some((w) => w.id === id)),
    reviewIndex: restored?.reviewIndex ?? 0,
    reviewGroupNo: restored?.reviewGroupNo ?? 1,
    pass1Ratings: new Map(Object.entries(restored?.pass1Ratings || {})),
    seen: [],
    repeated: new Map(),
    finished: false,
    settings,
  };

  if (session.groupNo < 1) session.groupNo = 1;

  const displayMap = sentence ? null : await enrichWords(queue);
  const displayOf = (word) => {
    if (!word) return word;
    return displayMap?.get(word.id) || word;
  };

  let sentenceSpeaking = false;
  let confusableCtx = null;
  let collocationsMap = null;

  const card = createCard({
    sentence,
    bankId,
    showFrontCollocation: !sentence && isFrontCollocationEnabled(settings, 'study'),
    getConfusableCtx: () => confusableCtx,
    getCollocationsMap: () => collocationsMap,
    onAnswer: (rating, _w, meta) => handleAnswer(rating, meta),
    onMark: (word) => handleMark(word),
    onEdit: (word) => handleEdit(word),
    onSpeak: (word) => {
      // 单词卡的手动发音。
      if (sentence || !word?.word) return;
      if (!speak(word.word)) toast('系统 TTS 不可用');
    },
    // 句子卡：只有用户主动点击才朗读，且必须朗读当前卡片对应的句子。
    onSpeakSentence: (word) => handleSpeakSentence(word),
    onTokenClick: (token, tokenIndex, word) => {
      openSentenceWordSheet(token, tokenIndex, word?.word || '', app);
    },
    onSentenceGrammar: (sentence) => {
      openSentenceGrammarSheet(sentence);
    },
    onKnown: () => handleKnown(),
    onUndo: () => handleUndo(),
    onExpand: (word) => {
      if (sentence && session.settings.autoSpeakSentence !== false && word?.word) {
        speakText(word.word).catch(() => {});
      }
    },
    onPeek: () => handlePeek(),
    onPeekPrev: () => handlePeekPrev(),
  });

  app.root.innerHTML = '';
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
  app.root.appendChild(card.el);
  mountAiFab(app);

  let timer = 0;
  let advancing = false;
  let peekIndex = -1;
  let lastAutoSpokenKey = '';
  const undoStack = [];

  function syncUndoBtn() {
    card.setCanUndo(undoStack.length > 0);
  }

  function groupIndexNo() {
    return session.groupNo;
  }

  function currentWord() {
    return session.queue[session.cursor];
  }

  /**
   * 卡片自动发音：仅单词卡播放。
   * 句子学习要求用户先看中文自行回忆英文，任何自动朗读都属于干扰，必须完全禁止。
   */
  function autoSpeakCard(word) {
    if (sentence) return;
    if (!session.settings.autoSpeakWord || !word?.word) return;
    const index = session.phase === 'review' ? session.reviewIndex : session.cursor;
    const key = `${session.phase}|${index}|${word.id}`;
    if (lastAutoSpokenKey === key) return;
    lastAutoSpokenKey = key;
    speakText(word.word).catch(() => {});
  }

  /** 更新当前句子卡的朗读按钮文案（播放中允许再次点击停止）。 */
  function updateSentenceSpeakLabel() {
    const btn = card.el.querySelector('[data-act="speak-sentence"]');
    const label = btn?.querySelector('[data-speak-label]');
    if (btn) btn.classList.toggle('playing', sentenceSpeaking);
    if (label) label.textContent = sentenceSpeaking ? '停止朗读' : '朗读英文';
  }

  /** 句子手动朗读：仅由按钮触发，不影响计时、进度和答案显示。 */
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

  function progressOf(word) {
    return word ? track.progress[word.id] : null;
  }

  async function commitNewWords() {
    const n = await commitStudiedWords(session.trackId, [...session.studiedIds], session.part);
    if (n) {
      await bumpDailyCounter(session.trackId, 'new', n);
      const refreshed = await getTrack(session.trackId);
      if (refreshed?.progress) track.progress = refreshed.progress;
    }
    return n;
  }

  function rememberSeen(word) {
    if (!word) return;
    if (session.seen.some((w) => w.id === word.id)) return;
    session.seen.push(word);
    if (session.seen.length > 60) session.seen.shift();
  }

  function updateStudyInfo() {
    const countdown = !session.settings.studyTimer
      ? '计时关闭'
      : session.phase === 'review'
        ? '不限时'
        : session.totalUp
          ? '30 分钟已到'
          : (() => {
            const left = Math.max(0, session.groupStartAt + STUDY.GROUP_MS - now());
            const m = Math.floor(left / MINUTE);
            const s = Math.floor((left % MINUTE) / 1000);
            return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
          })();
    const title = session.phase === 'study'
      ? `第 ${groupIndexNo()} 组 · 5分钟学习`
      : `第 ${session.reviewGroupNo} 组 · 继续复习（不限时）`;
    const total = session.queue.length;
    const percent = total ? Math.round((session.studiedIds.size / total) * 100) : 0;
    card.updateInfo({
      title,
      countdown,
      meta: `已复习 ${session.studiedIds.size} / ${total}`,
      percent,
    });
  }

  function showCurrentStudyWord({ enterFrom = '' } = {}) {
    if (session.cursor >= session.queue.length) {
      enterReview().catch((err) => toast(err.message || '进入复习失败'));
      return;
    }
    const word = currentWord();
    if (!word) {
      session.cursor += 1;
      showCurrentStudyWord({ enterFrom });
      return;
    }
    const groupEnd = Math.min(session.groupEnd, session.queue.length);
    const deckCount = Math.max(1, groupEnd - session.cursor);
    card.setWord(displayOf(word), progressOf(word), { expanded: false, deckCount, enterFrom });
    // 切换卡片时停止上一词/上一句的朗读，避免串音。
    stopPlaying();
    if (sentence) {
      sentenceSpeaking = false;
      updateSentenceSpeakLabel();
    }
    setWordAiContext(app, word, {
      sentence, track, part: session.part, stage: progressOf(word)?.stage ?? 0, phase: 'study',
    });
    autoSpeakCard(word);
    if (!sentence) {
      const nextWords = session.queue.slice(session.cursor + 1, session.cursor + 4);
      prefetchTts(nextWords.map((w) => w.word)).catch(() => {});
      prefetchCollocations(nextWords, collocationsMap);
    }
    updateStudyInfo();
  }

  function showReviewCard({ enterFrom = '' } = {}) {
    if (session.reviewIndex >= session.reviewIds.length) {
      afterReview();
      return;
    }
    const word = track.words.find((w) => w.id === session.reviewIds[session.reviewIndex]);
    if (!word) {
      session.reviewIndex += 1;
      showReviewCard({ enterFrom });
      return;
    }
    const deckCount = Math.max(1, session.reviewIds.length - session.reviewIndex);
    card.setWord(displayOf(word), progressOf(word), { expanded: false, deckCount, enterFrom });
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
      const nextIds = session.reviewIds.slice(session.reviewIndex + 1, session.reviewIndex + 4);
      const nextWords = nextIds
        .map((id) => track.words.find((w) => w.id === id)?.word)
        .filter(Boolean);
      prefetchTts(nextWords).catch(() => {});
      prefetchCollocations(nextWords, collocationsMap);
    }
    updateStudyInfo();
  }

  async function applyRating(word, rating, reviewed) {
    if (!word) return;
    const p = track.progress[word.id];
    if (!p) return;
    const patch = { modifiedAt: now() };
    if (rating === 'unfamiliar') {
      patch.failCount = (Number(p.failCount) || 0) + 1;
      patch.consecutivePass = 0;
      patch.lastFailAt = now();
    } else if (rating === 'fuzzy') {
      patch.fuzzyCount = (Number(p.fuzzyCount) || 0) + 1;
    } else {
      patch.consecutivePass = (Number(p.consecutivePass) || 0) + 1;
    }
    if (reviewed) patch.lastReviewedAt = now();
    await saveProgressEntry(session.trackId, word.id, patch, session.part);
  }

  async function handleAnswer(rating, { fromSwipe = false } = {}) {
    if (advancing || card.isPeek) return;
    advancing = true;
    try {
      triggerRatingHaptic(rating).catch(() => {});
      playFeedbackSound(rating === 'unfamiliar' ? 'wrong' : 'correct').catch(() => {});
      if (!fromSwipe) {
        await card.flyOut(rating === 'unfamiliar' ? 'left' : 'right');
      }

      if (session.phase === 'study') {
        const word = currentWord();
        if (!word) return;
        const snap = {
          phase: 'study',
          wordId: word.id,
          prevCursor: session.cursor,
          prevReviewIndex: session.reviewIndex,
          prevQueueLen: session.queue.length,
          prevQueue: session.queue.slice(),
          prevGroupEnd: session.groupEnd,
          hadPass1Rating: session.pass1Ratings.has(word.id),
          prevPass1Rating: session.pass1Ratings.get(word.id),
          wasStudied: session.studiedIds.has(word.id),
          prevProgress: track.progress[word.id] ? { ...track.progress[word.id] } : null,
          hadRepeated: session.repeated.has(word.id),
          prevRepeated: session.repeated.get(word.id) || 0,
        };
        undoStack.push(snap);
        syncUndoBtn();

        await applyRating(word, rating, false);
        session.studiedIds.add(word.id);
        session.pass1Ratings.set(word.id, rating);
        rememberSeen(word);

        if (rating === 'unfamiliar' && session.settings.smartRepeat) {
          const count = session.repeated.get(word.id) || 0;
          if (count < 3) {
            session.repeated.set(word.id, count + 1);
            const insertAt = Math.min(session.cursor + 3, session.groupEnd, session.queue.length);
            session.queue.splice(insertAt, 0, word);
            session.groupEnd = Math.min(session.queue.length, session.groupEnd + 1);
            toast('已加入加练，稍后再出现一次');
          }
        }

        session.cursor += 1;
        await saveDraft();
        const groupDone = session.cursor >= session.groupEnd
          || session.cursor >= session.queue.length;
        if (groupDone) {
          await enterReview();
        } else {
          showCurrentStudyWord();
        }
        return;
      }

      if (session.phase === 'review') {
        const word = track.words.find((w) => w.id === session.reviewIds[session.reviewIndex]);
        if (!word) return;
        undoStack.push({
          phase: 'review',
          wordId: word.id,
          prevCursor: session.cursor,
          prevReviewIndex: session.reviewIndex,
          prevQueueLen: session.queue.length,
          wasStudied: session.studiedIds.has(word.id),
          prevProgress: track.progress[word.id] ? { ...track.progress[word.id] } : null,
          hadRepeated: false,
          prevRepeated: 0,
        });
        syncUndoBtn();

        await applyRating(word, rating, true);
        await bumpDailyCounter(session.trackId, 'review', 1);
        rememberSeen(word);
        session.reviewIndex += 1;
        await saveDraft();
        if (session.reviewIndex >= session.reviewIds.length) {
          await afterReview();
        } else {
          showReviewCard();
        }
      }
    } finally {
      advancing = false;
    }
  }

  async function enterReview() {
    if (session.phase === 'review') return;
    if (session.cursor === session.groupStart && session.cursor < session.queue.length) {
      session.groupStartAt = now();
      updateStudyInfo();
      return;
    }
    undoStack.length = 0;
    syncUndoBtn();
    session.phase = 'review';
    session.reviewGroupNo = session.groupNo;
    await commitNewWords();
    const groupSlice = session.queue
      .slice(session.groupStart, session.cursor)
      .filter((w) => session.studiedIds.has(w.id));
    const lastStudiedId = groupSlice.length ? groupSlice[groupSlice.length - 1].id : '';
    const { ids, weakCount } = buildPass2ReviewIds(groupSlice, session.pass1Ratings, { lastWordId: lastStudiedId });
    session.reviewIds = ids;
    session.reviewIndex = 0;
    await saveDraft();
    if (!session.reviewIds.length) {
      await afterReview();
      return;
    }
    toast(weakCount > 0 ? '第 2 遍 · 错词优先乱序巩固' : '第 2 遍 · 乱序立刻巩固');
    showReviewCard();
  }

  async function afterReview() {
    if (session.cursor >= session.queue.length) {
      await finishStudy();
      return;
    }
    if (session.totalUp) {
      await handle30Min();
      return;
    }
    session.phase = 'study';
    undoStack.length = 0;
    syncUndoBtn();
    session.groupNo += 1;
    session.groupStart = session.cursor;
    session.groupEnd = Math.min(session.groupStart + session.groupSize, session.queue.length);
    session.groupStartAt = now();
    session.reviewIds = [];
    session.reviewIndex = 0;
    await saveDraft();
    showCurrentStudyWord();
  }

  async function handle30Min() {
    if (session.finished) return;
    session.finished = true;
    stopTimer();
    await commitNewWords();
    await clearStudyDraft(session.trackId);
    toast('30 分钟已到，进入第 3 遍复习');
    app.navigate(`review-session?part=${session.part}&stage=2&early=1`);
  }

  async function finishStudy() {
    if (session.finished) return;
    session.finished = true;
    stopTimer();
    removeListeners();
    await commitNewWords();
    await clearStudyDraft(session.trackId);

    const ts = now();
    await updatePlan(session.trackId, {
      partCompletedAt: ts,
      partCompletedPart: session.part,
      lastStudyTime: ts,
      currentPart: session.part + 1,
    });

    const partWords = track.words.filter((w) => Number(w.part) === session.part);
    const n = partWords.length;
    await maybeCheckin(ts);
    const streakInfo = await getStreakInfo(ts);
    const todayNew = streakInfo.todayWords;

    stopPlaying();
    unmountAiFab();
    app.root.innerHTML = `
      <div class="page finish-page">
        <div class="finish-badge">本份已完成</div>
        <h1 class="finish-title">本份 ${n} ${unit}学完</h1>
        <p class="finish-sub">全部 ${n} 个${itemName}已学完 · 这份${itemName}从此是你的了</p>
        <div class="finish-pills">
          <span class="finish-pill"><b>${formatClock(ts + 30 * MINUTE)}</b> 30分钟后（第3遍）· ${n}${unit}</span>
          <span class="finish-pill"><b>${formatClock(ts + 12 * HOUR)}</b> 12小时后（第4遍）· ${n}${unit}</span>
        </div>
        <button class="finish-link" type="button" data-reminder>开启复习提醒（每天 20:00）</button>
        <div class="finish-today">${streakInfo.streakDays > 0 ? `🔥 连续打卡 ${streakInfo.streakDays} 天 · ` : ''}今日已学 <b>${todayNew}</b> 个词/句</div>
        <button class="primary-btn wide" type="button" data-home>返回首页</button>
      </div>
    `;
    app.root.querySelector('[data-reminder]').addEventListener('click', async (e) => {
      await saveSettings({ reminder: true });
      const res = await syncReminder(true);
      if (!res.native) toast('复习提醒已保存，APK 内每天 20:00 生效');
      else if (res.ok) toast('已开启复习提醒（每天 20:00）');
      else toast('通知权限未开启，请到系统设置里允许');
      e.currentTarget.textContent = '复习提醒已开启（每天 20:00）';
    });
    app.root.querySelector('[data-home]').addEventListener('click', () => app.navigate('home'));
    burstFireworks(app.root.querySelector('.finish-badge'));
    app.setCleanup(null);
  }

  async function handleKnown() {
    if (advancing || card.isPeek) return;
    const word = card.word;
    if (!word) return;
    advancing = true;
    try {
      triggerRatingHaptic('remember').catch(() => {});
      playFeedbackSound('correct').catch(() => {});

      undoStack.push({
        phase: session.phase,
        wordId: word.id,
        prevCursor: session.cursor,
        prevReviewIndex: session.reviewIndex,
        prevQueueLen: session.queue.length,
        prevQueue: session.queue.slice(),
        prevGroupEnd: session.groupEnd,
        hadPass1Rating: session.pass1Ratings.has(word.id),
        prevPass1Rating: session.pass1Ratings.get(word.id),
        wasStudied: session.studiedIds.has(word.id),
        prevProgress: track.progress[word.id] ? { ...track.progress[word.id] } : null,
        hadRepeated: session.repeated.has(word.id),
        prevRepeated: session.repeated.get(word.id) || 0,
      });
      syncUndoBtn();

      await setKnown(session.trackId, word.id, session.part);
      app.root.querySelector('.st-known')?.classList.add('done');
      toast('已归入我认识的词 · 学习计划里不再出现');
      await card.flyOut('right');

      if (session.phase === 'study') {
        session.cursor += 1;
        await saveDraft();
        if (session.cursor >= session.groupEnd
          || session.cursor >= session.queue.length) {
          await enterReview();
        } else {
          showCurrentStudyWord();
        }
      } else {
        session.reviewIndex += 1;
        await saveDraft();
        if (session.reviewIndex >= session.reviewIds.length) await afterReview();
        else showReviewCard();
      }
    } finally {
      advancing = false;
    }
  }

  async function handleUndo() {
    if (advancing || !undoStack.length) return;
    const snap = undoStack.pop();
    if (!snap || snap.phase !== session.phase) {
      syncUndoBtn();
      return;
    }
    advancing = true;
    setTimeout(() => { advancing = false; }, 200);
    stopPlaying();
    triggerRatingHaptic('unfamiliar').catch(() => {});

    if (Array.isArray(snap.prevQueue)) {
      session.queue = snap.prevQueue;
    } else {
      session.queue.length = snap.prevQueueLen;
    }
    if (Number.isFinite(snap.prevGroupEnd)) session.groupEnd = snap.prevGroupEnd;
    if (snap.hadPass1Rating) session.pass1Ratings.set(snap.wordId, snap.prevPass1Rating);
    else session.pass1Ratings.delete(snap.wordId);
    if (!snap.wasStudied) session.studiedIds.delete(snap.wordId);
    if (snap.hadRepeated) session.repeated.set(snap.wordId, snap.prevRepeated);
    else session.repeated.delete(snap.wordId);

    await restoreProgressEntry(session.trackId, snap.wordId, snap.prevProgress);
    session.cursor = snap.prevCursor;
    session.reviewIndex = snap.prevReviewIndex;
    await saveDraft();
    syncUndoBtn();
    toast('已撤回上一个操作');

    lastAutoSpokenKey = '';
    if (session.phase === 'study') showCurrentStudyWord({ enterFrom: 'left' });
    else showReviewCard({ enterFrom: 'left' });
  }

  async function handleMark(word) {
    if (!word) return;
    try {
      const p = await toggleMark(session.trackId, word.id, session.part);
      track.progress[word.id] = p;
      card.setProgress(p);
      triggerRatingHaptic('fuzzy').catch(() => {});
      if (p.marked) burstParticles(card.el.querySelector('[data-act="mark"]'), { color: 'var(--amber)', count: 8 });
      toast(p.marked ? '已加入难词本' : '已移出难词本');
    } catch (err) {
      toast(err.message || '标记失败');
    }
  }

  function handleEdit(word) {
    if (!word) return;
    openMeaningEditor(word, async (value) => {
      await updateWordMeaning(session.trackId, word.id, value);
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

  function draftPayload() {
    return {
      trackId: session.trackId,
      part: session.part,
      queueIds: session.queue.map((w) => w.id),
      cursor: session.cursor,
      phase: session.phase,
      studiedIds: [...session.studiedIds],
      groupStart: session.groupStart,
      groupEnd: session.groupEnd,
      groupNo: session.groupNo,
      groupStartAt: session.groupStartAt,
      totalStartAt: session.totalStartAt,
      totalUp: session.totalUp,
      reviewIds: session.reviewIds,
      reviewIndex: session.reviewIndex,
      reviewGroupNo: session.reviewGroupNo,
      pass1Ratings: Object.fromEntries(session.pass1Ratings),
    };
  }

  async function saveDraft() {
    if (session.finished) return;
    try {
      await saveStudyDraft(session.trackId, draftPayload());
    } catch (err) {
      console.warn('保存学习草稿失败', err);
    }
  }

  function tick() {
    if (session.finished) return;
    if (card.isPeek) return;
    const ts = now();
    if (session.settings.studyTimer) {
      if (!session.totalUp && ts - session.totalStartAt >= STUDY.TOTAL_MS) {
        session.totalUp = true;
        toast('30 分钟已到，学完本组后自动进入第 3 遍复习');
      }
      if (session.phase === 'study' && ts - session.groupStartAt >= STUDY.GROUP_MS) {
        if (session.cursor === session.groupStart) {
          session.groupStartAt = ts;
        } else {
          enterReview().catch((err) => toast(err.message || '进入复习失败'));
          return;
        }
      }
    }
    updateStudyInfo();
  }

  function stopTimer() {
    if (timer) {
      clearInterval(timer);
      timer = 0;
    }
  }

  const onHide = () => {
    if (session.finished) return;
    commitNewWords().catch(() => {});
    saveDraft();
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') onHide();
  };
  function removeListeners() {
    window.removeEventListener('pagehide', onHide);
    document.removeEventListener('visibilitychange', onVisibility);
  }

  async function cleanup() {
    card.destroy();
    stopTimer();
    removeListeners();
    stopPlaying();
    unmountAiFab();
    if (session.finished) return;
    try {
      await commitNewWords();
      await saveDraft();
    } catch (err) {
      console.warn('离开学习页保存失败', err);
    }
  }

  app.setCleanup(cleanup);
  window.addEventListener('pagehide', onHide);
  document.addEventListener('visibilitychange', onVisibility);

  if (restored) {
    if (session.phase === 'review' && session.reviewIndex < session.reviewIds.length) {
      toast('已恢复上次进度，继续复习本组');
    } else if (session.phase === 'study') {
      const remain = Math.max(0, Math.ceil(
        (session.groupStartAt + STUDY.GROUP_MS - now()) / MINUTE,
      ));
      toast(`已恢复上次进度，本组剩余 ${remain} 分钟`);
    }
  }

  if (session.phase === 'review') {
    if (session.reviewIndex < session.reviewIds.length) showReviewCard();
    else await afterReview();
  } else if (session.cursor >= session.queue.length) {
    await afterReview();
  } else if (session.cursor >= session.groupEnd) {
    await enterReview();
  } else {
    showCurrentStudyWord();
  }

  if (!session.finished) {
    timer = setInterval(tick, 1000);
    tick();
  }
}
