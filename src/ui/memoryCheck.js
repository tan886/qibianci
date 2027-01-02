import {
  listBanks,
  getTrack,
  getUnifiedHardBank,
  addWordToUnifiedHardBank,
  deleteWordFromBank,
  setWordMarkedInBank,
  syncUnitHardMarksToUnifiedBank,
  isNormalWordBank,
  saveMemoryCheckDraft,
  getMemoryCheckDraft,
  clearMemoryCheckDraft,
  flushAll,
} from '../data/db.js';
import {
  HARD_CHECK_DEFAULT_SEC,
  HESITATE_TIME_RATIO,
  WATCH_TOTAL_STAGES,
  HARD_PROGRESS_BUCKETS,
  normalizeHardBucketId,
  getHardBucketMeta,
  pickDefaultHardBucket,
  resolveHardBucketWords,
  getHardMetaMap,
  saveHardMetaEntry,
  restoreHardMetaEntry,
  markHardMetaFailed,
  reopenGraduatedWord,
  classifyMemorySpeed,
  advanceHardMeta,
  summarizeHardTiers,
  getWatchStageLabel,
  normalizeWordKey,
} from '../data/hardMeta.js';
import {
  buildConfusableIndex,
  getConfusablePairsMap,
  interleaveConfusablePairs,
} from '../data/confusables.js';
import {
  resolveWordConfusables,
  buildConfusableBoxHtml,
  wireConfusableBox,
} from './confusableSheet.js';
import {
  getWordCollocationsMap,
  batchImportCollocationsForWords,
  prefetchCollocations,
} from '../data/collocationsStore.js';
import {
  buildFrontCollocationHintHtml,
  wireFrontCollocationHint,
  buildCollocationBarHtml,
  wireCollocationBar,
} from './collocationSheet.js';
import { enrichWords } from '../data/dict.js';
import { getSettings, saveSettings, isFrontCollocationEnabled } from '../data/settings.js';
import {
  MEMORY_CHECK_MODES,
  MEMORY_CHECK_MODE_META,
  MEMORY_CHECK_PRESET_SECS,
  HARD_CHECK_PRESET_SECS,
  MEMORY_CHECK_MIN_SEC,
  MEMORY_CHECK_MAX_SEC,
  HARD_ELIMINATION_TARGET_PASSES,
  MIN_HARD_BATCH_SIZE,
  MAX_HARD_BATCH_SIZE,
  DEFAULT_HARD_BATCH_SIZE,
  HARD_BATCH_PRESETS,
  MIN_REQUEUE_GAP,
  normalizeMemoryCheckMode,
  normalizeMemoryCheckSec,
  normalizeHardBatchSize,
  splitHardWordsIntoBatches,
  appendRequeuedItemWithSpacer,
  memoryCheckSecToMs,
  formatSecLabel,
  filterSelectableUnitBanks,
  buildSelectableCheckEntries,
  buildMemoryCheckQueue,
  prepareDirectionalQueue,
  summarizeMemoryCheck,
  nextHardEliminationState,
} from '../core/memoryCheck.js';
import { now } from '../core/clock.js';
import { esc, toast, openSheet } from './dom.js';
import { speak } from '../platform/speech.js';
import { prefetchTts, stopPlaying } from '../platform/tts/engine.js';
import { triggerRatingHaptic } from '../platform/haptics.js';
import { playFeedbackSound } from '../platform/soundEffects.js';
import { attachDeckController } from './deckCard.js';
import { animateNumber, burstFireworks, checkSvgHtml } from './motion.js';

const CARD_UI_COPY = {
  'en-cn': {
    badge: '英 → 中',
    revealBtn: '想起来了 · 轻点掀牌看中文',
    prompt: '与你想的中文意思一致吗？',
  },
  'cn-en': {
    badge: '中 → 英',
    revealBtn: '想起来了 · 轻点掀牌看英文',
    prompt: '与你想的英文单词一致吗？',
  },
  audio: {
    badge: '听音 → 词义',
    revealBtn: '想起来了 · 轻点掀牌核对',
    prompt: '英文单词和中文意思都对上了吗？',
  },
};

function simplePage(app, title, sub, extra = '') {
  app.root.innerHTML = `
    <div class="page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-home aria-label="返回">‹</button>
        <div class="topbar-title">记忆强度检测</div>
        <div class="topbar-spacer"></div>
      </header>
      <div class="empty-state">
        <div class="empty-title">${esc(title)}</div>
        <div class="empty-sub">${esc(sub)}</div>
        ${extra}
        <button class="primary-btn" type="button" data-home>返回首页</button>
      </div>
    </div>
  `;
  app.root.querySelectorAll('[data-home]').forEach((el) => {
    el.addEventListener('click', () => app.navigate('home'));
  });
}

function buildHardWordPayload(item, display) {
  return {
    word: item.word.word,
    meaning: display.meaning || item.word.meaning || '',
    phonetic: display.phonetic || item.word.phonetic || '',
    pos: display.pos || item.word.pos || '',
    note: display.note || item.word.note || '',
    syllables: display.syllables || item.word.syllables || '',
    example: display.example || item.word.example || '',
    exampleZh: display.exampleZh || item.word.exampleZh || '',
    sourceBankName: item.sourceBanks.join(' / '),
  };
}

function formatSeconds(ms) {
  return (Math.max(0, Math.ceil(ms / 100)) / 10).toFixed(1);
}

function formatMeaningHtml(display) {
  const posHtml = display.pos ? `<span class="mc-pos">${esc(display.pos)}</span>` : '';
  return display.meaning
    ? `${posHtml}${esc(display.meaning)}`
    : '<span class="muted">（暂无释义）</span>';
}

function buildBigFrontHtml(cardMode, display, copy) {
  if (cardMode === 'cn-en') {
    return `
      <div class="big-card-head">
        <span class="mc-dir-pill">${esc(copy.badge)}</span>
        <span class="big-card-hint-tag">回忆英文</span>
      </div>
      <div class="big-card-center">
        <div class="big-card-meaning">${formatMeaningHtml(display)}</div>
      </div>
      <div class="big-card-foot mc-flip-cue">${esc(copy.revealBtn)}</div>
    `;
  }
  if (cardMode === 'audio') {
    return `
      <div class="big-card-head">
        <span class="mc-dir-pill">${esc(copy.badge)}</span>
        <span class="big-card-hint-tag">听音辨词</span>
      </div>
      <div class="big-card-center">
        <button class="mc-audio-play-btn" type="button" data-speak-audio>
          <span>🔊</span>
          <span>点击重听发音</span>
        </button>
        <div class="mc-audio-stem-hint">听发音，在限时内想起拼写与词义</div>
      </div>
      <div class="big-card-foot mc-flip-cue">${esc(copy.revealBtn)}</div>
    `;
  }
  return `
    <div class="big-card-head">
      <span class="mc-dir-pill">${esc(copy.badge)}</span>
      <button class="cz-speaker qb-speaker" type="button" data-speak aria-label="发音">🔊</button>
    </div>
    <div class="big-card-center">
      <div class="big-card-word">${esc(display.word)}</div>
      ${display.phonetic ? `<div class="mc-check-phonetic">${esc(display.phonetic)}</div>` : ''}
      <div class="mc-front-colloc-slot" data-mc-front-colloc-slot></div>
    </div>
    <div class="big-card-foot mc-flip-cue">${esc(copy.revealBtn)}</div>
  `;
}

function buildBigBackHtml(cardMode, display) {
  const noteHtml = display.note ? `<div class="mc-note">${esc(display.note)}</div>` : '';
  const collocSlot = '<div class="mc-colloc-slot" data-mc-colloc-slot></div>';
  const cfSlot = '<div class="mc-cf-slot" data-mc-cf-slot></div>';
  if (cardMode === 'cn-en') {
    return `
      <div class="big-card-head">
        <span class="big-card-reminder">${formatMeaningHtml(display)}</span>
        <button class="cz-speaker qb-speaker" type="button" data-speak-ans aria-label="发音">🔊</button>
      </div>
      <div class="cz-divider"></div>
      <div class="big-card-center cz-back-scroll">
        <div class="big-card-word">${esc(display.word)}</div>
        ${display.phonetic ? `<div class="mc-check-phonetic">${esc(display.phonetic)}</div>` : ''}
        ${collocSlot}
        ${noteHtml}
        ${cfSlot}
      </div>
      <div class="big-card-foot" data-card-back-foot>左右滑卡或点下方按钮</div>
    `;
  }
  if (cardMode === 'audio') {
    return `
      <div class="big-card-head">
        <span class="big-card-reminder">听音核对</span>
        <button class="cz-speaker qb-speaker" type="button" data-speak-ans aria-label="发音">🔊</button>
      </div>
      <div class="cz-divider"></div>
      <div class="big-card-center cz-back-scroll">
        <div class="big-card-word">${esc(display.word)}</div>
        ${display.phonetic ? `<div class="mc-check-phonetic">${esc(display.phonetic)}</div>` : ''}
        <div class="big-card-sub-meaning">${formatMeaningHtml(display)}</div>
        ${collocSlot}
        ${noteHtml}
        ${cfSlot}
      </div>
      <div class="big-card-foot" data-card-back-foot>左右滑卡或点下方按钮</div>
    `;
  }
  return `
    <div class="big-card-head">
      <span class="big-card-reminder">${esc(display.word)}</span>
      <button class="cz-speaker qb-speaker" type="button" data-speak-ans aria-label="发音">🔊</button>
    </div>
    <div class="cz-divider"></div>
    <div class="big-card-center cz-back-scroll">
      <div class="big-card-meaning">${formatMeaningHtml(display)}</div>
      ${collocSlot}
      ${noteHtml}
      ${cfSlot}
    </div>
    <div class="big-card-foot" data-card-back-foot>左右滑卡或点下方按钮</div>
  `;
}

function snapFlipToFront(el) {
  if (!el) return;
  el.style.transition = 'none';
  el.classList.remove('flipped');
  void el.offsetWidth;
  el.style.transition = '';
}

/**
 * 记忆强度检测模式（v2 三层难词过渡 + 独立 5s 复测限时 + 70% 耗时勉强判定 + 易混词防串）：
 * - 普通单元筛查（默认 3s）：超时/不熟写入统一「难词本」（hard 层）
 * - 难词本 & 观察区复测（默认 5s）：
 *   - 难词层（hard）：同场利落连对 2 次 → 升入「观察中」第 1 关（隔天 12h 复测，不直接删）
 *   - 观察区（watching）：隔天(12h) → 第 3 天(72h) → 第 7 天(168h)，3 关全过才正式毕业；中途错/超时退回 hard
 *   - 犹豫保护（耗时 > 70% 自动记为犹豫）：不涨连对/不晋级，排回队尾或顺延 12h
 * - 全程自动匹配相似拼写易混词 + 支持「⚡ 串了」手动绑定成对并在复测中前后挨着出题对比
 */
export async function renderMemoryCheck(app) {
  let disposed = false;
  let timerId = 0;
  let visibilityHandler = null;
  let activeDeckCtrl = null;
  let state = null;
  let collocationsMap = null;
  let confusableCtx = null;
  let enhancementsPromise = null;

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = 0;
    }
  }

  function clearVisibilityHandler() {
    if (visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visibilityHandler);
      visibilityHandler = null;
    }
  }

  function isValidDraft(d) {
    return Boolean(
      d
      && Array.isArray(d.queue)
      && d.queue.length > 0
      && Number.isInteger(d.index)
      && d.index >= 0
      && d.index < d.queue.length,
    );
  }

  function buildDraftPayload() {
    return {
      version: 1,
      sessionKind: state.sessionKind,
      mode: state.mode,
      timeoutSec: state.timeoutSec,
      hardTimeoutSec: state.hardTimeoutSec,
      shuffle: state.shuffle,
      selectedIds: Array.from(state.selectedIds),
      batchMeta: state.batchMeta || null,
      queue: state.queue,
      index: state.index,
      streakEntries: Array.from(state.streakMap.entries()),
      records: state.records,
      history: state.history.slice(-12),
      hardAddedCount: state.hardAddedCount,
      toWatchCount: state.toWatchCount,
      graduatedCount: state.graduatedCount,
    };
  }

  async function persistActiveDraft() {
    if (!state || state.view !== 'testing' || state.index >= state.queue.length) return;
    const payload = buildDraftPayload();
    state.activeDraft = payload;
    await saveMemoryCheckDraft(payload).catch(() => {});
  }

  app.setCleanup(() => {
    disposed = true;
    try {
      if (state && state.view === 'testing' && state.index < state.queue.length) {
        saveMemoryCheckDraft(buildDraftPayload()).catch(() => {});
      }
    } catch {
      // 忽略离开页面保存草稿异常
    }
    try {
      activeDeckCtrl?.destroy?.();
    } catch {
      // 忽略卡片控制器销毁异常
    }
    activeDeckCtrl = null;
    stopTimer();
    clearVisibilityHandler();
    stopPlaying();
  });

  // 首帧 0ms 秒开轻量骨架，立即卸掉首页 WebGL 与毛玻璃图层防 GPU 竞态闪退
  app.root.innerHTML = `
    <div class="page mc-check-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">记忆强度检测</div>
        <div class="topbar-spacer"></div>
      </header>
      <div class="card mc-loading-card">
        <div class="mc-loading-title">正在读取词库进度…</div>
        <div class="mc-loading-sub">按未过难词 / 第1关 / 第2关 / 第3关分开统计</div>
      </div>
    </div>
  `;
  app.root.querySelector('[data-action="back"]')?.addEventListener('click', () => app.navigate('home'));

  // 单次并行读取基础数据（不再重复全库扫描 2 遍，易混词索引与搭配表推迟至开测时懒加载）
  const [allBanks, fetchedHardInfo, initialMetaMap, settings, currentBankId, savedDraft] = await Promise.all([
    listBanks(),
    getUnifiedHardBank(),
    getHardMetaMap(),
    getSettings(),
    app.getCurrentBankId(),
    getMemoryCheckDraft().catch(() => null),
  ]);
  if (disposed) return;

  let initialHardInfo = fetchedHardInfo;
  const unitBanks = filterSelectableUnitBanks(allBanks, initialHardInfo?.bank?.id || '');
  const unitEntries = await Promise.all(
    unitBanks.map(async (bank) => {
      const track = await getTrack(bank.id);
      return {
        bank,
        words: track?.words || [],
        _progress: track?.progress || null,
      };
    }),
  );
  if (disposed) return;

  // 内存预检：仅在发现普通单元存在未同步难词时才执行一次补齐写入
  const existingHardKeys = new Set(
    (initialHardInfo?.track?.words || []).map((w) => normalizeWordKey(w?.word)).filter(Boolean),
  );
  let hasUnsyncedHard = false;
  for (const u of unitEntries) {
    const prog = u._progress;
    if (!prog) continue;
    for (const w of u.words) {
      if (!prog[w.id]?.marked) continue;
      const k = normalizeWordKey(w?.word);
      if (k && !existingHardKeys.has(k)) {
        hasUnsyncedHard = true;
        break;
      }
    }
    if (hasUnsyncedHard) break;
  }
  for (const u of unitEntries) delete u._progress;

  if (hasUnsyncedHard) {
    await syncUnitHardMarksToUnifiedBank().catch(() => {});
    if (disposed) return;
    initialHardInfo = await getUnifiedHardBank();
    if (disposed) return;
  }

  const nonEmptyUnits = unitEntries.filter((u) => u.words.length > 0);
  const initialHardCount = initialHardInfo?.track?.words?.length || 0;

  // 懒加载全词库易混词索引与固定搭配缓存，进入检测设置页 0 阻塞
  async function ensureSessionEnhancements() {
    if (confusableCtx && collocationsMap) return { confusableCtx, collocationsMap };
    if (!enhancementsPromise) {
      enhancementsPromise = Promise.all([
        getConfusablePairsMap().catch(() => ({})),
        getWordCollocationsMap().catch(() => ({})),
      ]).then(([pairsMap, cMap]) => {
        const corpusWords = [];
        for (const u of nonEmptyUnits) corpusWords.push(...u.words);
        if (state?.hardInfo?.track?.words?.length) corpusWords.push(...state.hardInfo.track.words);
        confusableCtx = {
          index: buildConfusableIndex(corpusWords),
          pairsMap: pairsMap || {},
        };
        collocationsMap = cMap || {};
        return { confusableCtx, collocationsMap };
      }).finally(() => {
        enhancementsPromise = null;
      });
    }
    return enhancementsPromise;
  }

  if (!nonEmptyUnits.length && initialHardCount === 0) {
    simplePage(
      app,
      '还没有可检测的单词单元',
      '先导入 Lesson 1、Lesson 2 等单词词库，再来检测记忆强度',
      '<button class="ghost-btn" type="button" data-go-import>去导入词库</button>',
    );
    app.root.querySelector('[data-go-import]')?.addEventListener('click', () => app.navigate('import'));
    return;
  }

  const initialEntries = buildSelectableCheckEntries(initialHardInfo, unitEntries);
  const initialNonEmptyEntries = initialEntries.filter((u) => u.words.length > 0);
  const activeUnit = currentBankId
    ? initialNonEmptyEntries.find((u) => u.bank.id === currentBankId)
    : null;
  const initialSelectedIds = activeUnit
    ? [activeUnit.bank.id]
    : (nonEmptyUnits.length
      ? [nonEmptyUnits[0].bank.id]
      : (initialNonEmptyEntries.length ? [initialNonEmptyEntries[0].bank.id] : []));

  state = {
    view: 'setup',
    sessionKind: 'units',
    hardInfo: initialHardInfo,
    hardMetaMap: initialMetaMap || {},
    selectedIds: new Set(initialSelectedIds),
    mode: normalizeMemoryCheckMode(settings.memoryCheckMode),
    timeoutSec: normalizeMemoryCheckSec(settings.memoryCheckSec),
    hardTimeoutSec: normalizeMemoryCheckSec(settings.hardMemoryCheckSec ?? HARD_CHECK_DEFAULT_SEC),
    hardBatchSize: normalizeHardBatchSize(settings.hardBatchSize ?? DEFAULT_HARD_BATCH_SIZE),
    hardBucket: normalizeHardBucketId(settings.hardCheckBucket || ''),
    hardBucketManual: false,
    selectedHardBatchIdx: 0,
    timeTab: null,
    batchMeta: null,
    activeDraft: isValidDraft(savedDraft) ? savedDraft : null,
    shuffle: settings.memoryCheckOrder === 'rnd',
    queue: [],
    enrichedMap: new Map(),
    index: 0,
    records: [],
    history: [],
    streakMap: new Map(),
    pendingWrites: [],
    hardAddedCount: 0,
    toWatchCount: 0,
    graduatedCount: 0,
    sessionId: 0,
  };

  function persistPrefs(patch) {
    saveSettings(patch).catch(() => {});
  }

  function getAllSelectableEntries() {
    return buildSelectableCheckEntries(state.hardInfo, unitEntries);
  }

  function getSelectedEntries() {
    return getAllSelectableEntries().filter((u) => state.selectedIds.has(u.bank.id) && u.words.length > 0);
  }

  function displayOf(item) {
    if (!item) return null;
    return (item.word.id && state.enrichedMap.get(item.word.id)) || item.word;
  }

  function currentTimeoutSec() {
    return state.sessionKind === 'hard-eliminate' ? state.hardTimeoutSec : state.timeoutSec;
  }

  function updateHeaderBadge() {
    const badge = app.root.querySelector('[data-hard-badge]');
    if (!badge) return;
    if (state.sessionKind === 'hard-eliminate') {
      const moved = state.toWatchCount + state.graduatedCount;
      badge.textContent = moved > 0 ? `晋级 ${moved}` : `难词复测`;
    } else {
      badge.textContent = `难词本 +${state.hardAddedCount}`;
    }
  }

  function syncTimeControlsInDom(scope, val, updateInput = true) {
    const secText = formatSecLabel(val);
    app.root.querySelectorAll(`[data-tip-sec="${scope}"]`).forEach((el) => {
      el.textContent = secText;
    });
    app.root.querySelectorAll(`[data-time-tab-sec="${scope}"]`).forEach((el) => {
      el.textContent = secText;
    });
    app.root.querySelectorAll(`[data-time-preset="${scope}"]`).forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.sec) === val);
    });
    if (updateInput) {
      const input = app.root.querySelector(`[data-time-input="${scope}"]`);
      if (input) input.value = secText;
    }
  }

  async function refreshHardInfo() {
    const [hard, metaMap] = await Promise.all([
      getUnifiedHardBank(),
      getHardMetaMap(),
    ]);
    state.hardInfo = hard;
    state.hardMetaMap = metaMap || {};
    if (confusableCtx) {
      const pairsMap = await getConfusablePairsMap().catch(() => confusableCtx.pairsMap || {});
      confusableCtx.pairsMap = pairsMap || {};
    }
    return hard;
  }

  function resolveActiveHardBucket(tiers) {
    if (state.hardBucketManual && state.hardBucket) {
      const manualInfo = resolveHardBucketWords(tiers, state.hardBucket, { includeWaiting: true });
      if (manualInfo.totalCount > 0) return state.hardBucket;
    }
    return pickDefaultHardBucket(tiers, state.hardBucket);
  }

  function buildHardBucketWords(bucketId, { includeWaiting = false } = {}) {
    const hardWords = state.hardInfo?.track?.words || [];
    const tiers = summarizeHardTiers(hardWords, state.hardMetaMap, now());
    const info = resolveHardBucketWords(tiers, bucketId, { includeWaiting });
    return { ...info, tiers };
  }

  function renderSetup() {
    stopTimer();
    clearVisibilityHandler();
    app.setBackHandler?.(null);
    state.view = 'setup';

    const allEntries = getAllSelectableEntries();
    const nonEmptyEntries = allEntries.filter((u) => u.words.length > 0);
    const chosen = getSelectedEntries();
    const isHardOnlySelection = chosen.length === 1 && chosen[0].isHardEntry;
    const previewQueue = buildMemoryCheckQueue(chosen, { shuffle: false, dedupe: true });
    const hardWords = state.hardInfo?.track?.words || [];
    const tiers = summarizeHardTiers(hardWords, state.hardMetaMap, now());
    const activeBucket = resolveActiveHardBucket(tiers);
    const bucketInfo = resolveHardBucketWords(tiers, activeBucket, { includeWaiting: false });
    const bucketFullInfo = resolveHardBucketWords(tiers, activeBucket, { includeWaiting: true });
    const hasDueInBucket = bucketInfo.words.length > 0;
    const hardBatches = splitHardWordsIntoBatches(bucketInfo.words, state.hardBatchSize);
    if (state.selectedHardBatchIdx >= hardBatches.length) {
      state.selectedHardBatchIdx = 0;
    }
    const activeBatch = hardBatches[state.selectedHardBatchIdx] || bucketInfo.words;
    const secText = formatSecLabel(state.timeoutSec);
    const hardSecText = formatSecLabel(state.hardTimeoutSec);
    const modeMeta = MEMORY_CHECK_MODE_META[state.mode];
    const isUsingBatch = isHardOnlySelection && hardBatches.length > 1;
    const hardStartCount = hasDueInBucket
      ? (activeBatch?.length || 0)
      : bucketFullInfo.words.length;
    const startBtnText = isHardOnlySelection
      ? `开始难词复测 · ${bucketInfo.meta.shortLabel}${isUsingBatch ? ` 第${state.selectedHardBatchIdx + 1}/${hardBatches.length}组` : ''} (${hardStartCount || 0}词 · ${hardSecText}s)`
      : `开始检测 · 共 ${previewQueue.length} 词 (${secText}s)`;

    const activeTimeScope = state.timeTab || (isHardOnlySelection ? 'hard' : 'unit');
    const activeTimePresets = activeTimeScope === 'hard' ? HARD_CHECK_PRESET_SECS : MEMORY_CHECK_PRESET_SECS;
    const activeTimeVal = activeTimeScope === 'hard' ? state.hardTimeoutSec : state.timeoutSec;
    const activeTimeText = activeTimeScope === 'hard' ? hardSecText : secText;
    const activeTimeAria = activeTimeScope === 'hard' ? '难词复测限时秒数' : '首轮限时秒数';

    const draft = isValidDraft(state.activeDraft) ? state.activeDraft : null;
    const draftPendingStreak = draft
      ? (draft.streakEntries || []).filter(([, v]) => Number(v) > 0).length
      : 0;
    const draftLabelText = draft?.batchMeta?.bucketLabel
      ? `难词复测 · ${esc(draft.batchMeta.bucketLabel)}`
      : (draft?.sessionKind === 'hard-eliminate' ? '难词复测' : '单元记忆检测');

    app.root.innerHTML = `
      <div class="page mc-check-page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
          <div class="topbar-title">记忆强度检测</div>
          <div class="topbar-spacer"></div>
        </header>

        ${draft ? `
          <div class="card mc-resume-card">
            <div class="mc-resume-head">
              <span class="mc-resume-title">📌 上次检测未完成 · 可接着测</span>
              <span class="mc-unit-count">${draft.index} / ${draft.queue.length}</span>
            </div>
            <div class="mc-resume-sub">
              ${draftLabelText}${draft.batchMeta?.label ? `（${esc(draft.batchMeta.label)}）` : ''} · 进度已自动保存${draftPendingStreak ? ` · 含 ${draftPendingStreak} 个待二次确认词` : ''}，杀后台重启也还在。
            </div>
            <div class="mc-resume-actions">
              <button class="primary-btn" type="button" data-action="resume-draft">▶ 继续上次检测</button>
              ${(draft.records || []).length > 0 ? `<button class="mini-chip" type="button" data-action="settle-draft">提前结算 (${draft.records.length})</button>` : ''}
              <button class="mini-chip danger" type="button" data-action="discard-draft">放弃存档</button>
            </div>
          </div>
        ` : ''}

        <div class="mc-check-tip mc-check-tip-compact card">
          <div class="mc-tip-compact-row">
            <span class="mc-tip-title">${esc(modeMeta.label)}</span>
            <span class="mc-tip-secs">单元 <b data-tip-sec="unit">${secText}</b>s · 难词 <b data-tip-sec="hard">${hardSecText}</b>s</span>
          </div>
          <div class="mc-tip-line">四档进度严格分开：点哪一档就只测哪一档，绝不混在一起；耗时超 70% 自动判犹豫再巩固。</div>
        </div>

        ${(hardWords.length > 0 || tiers.graduatedList.length > 0) ? `
          <div class="mc-hard-banner mc-tier-banner">
            <div class="mc-hard-top-row">
              <div class="mc-hard-stat-line">
                <span>📕 难词 <b>${tiers.hardList.length}</b></span>
                <span>⏳ 观察 <b>${tiers.watchingList.length}</b></span>
                <span>🎓 毕业 <b>${tiers.graduatedList.length}</b></span>
              </div>
              <div class="mc-hard-top-ops">
                ${hardWords.length > 0 ? '<button class="mini-chip" type="button" data-action="import-hard-colloc">⚡搭配</button>' : ''}
                ${hardWords.length > 0 ? '<button class="mini-chip" type="button" data-action="open-hard">查看</button>' : ''}
              </div>
            </div>
            <div class="mc-hard-banner-note">点选下面任意一档单独测 · 收尾自动插 ${MIN_REQUEUE_GAP} 张防误判垫词</div>

            <div class="mc-bucket-grid" role="tablist" aria-label="难词进度分池">
              ${HARD_PROGRESS_BUCKETS.map((b) => {
                const isHard = b.id === 'hard';
                const ws = isHard ? null : tiers.watchStages[b.watchStage];
                const bTotal = isHard ? tiers.hardList.length : ws.allList.length;
                const bDue = isHard ? tiers.hardList.length : ws.dueList.length;
                const bWait = isHard ? 0 : ws.waitingList.length;
                let badgeHtml = '<span class="mc-bucket-badge muted">0 词</span>';
                if (isHard && bTotal > 0) {
                  badgeHtml = `<span class="mc-bucket-badge hot">${bTotal} 词</span>`;
                } else if (!isHard && bDue > 0) {
                  badgeHtml = `<span class="mc-bucket-badge hot">到期 ${bDue}${bWait > 0 ? `<i>+${bWait}</i>` : ''}</span>`;
                } else if (!isHard && bWait > 0) {
                  badgeHtml = `<span class="mc-bucket-badge wait">待到 ${bWait}</span>`;
                }
                return `
                  <button
                    class="mc-bucket-card ${activeBucket === b.id ? 'active' : ''} ${bTotal === 0 ? 'is-empty' : ''}"
                    type="button"
                    role="tab"
                    aria-selected="${activeBucket === b.id ? 'true' : 'false'}"
                    data-hard-bucket="${b.id}"
                    ${bTotal === 0 ? 'disabled' : ''}
                  >
                    <div class="mc-bucket-head">
                      <span class="mc-bucket-title">${b.icon} ${esc(b.shortLabel)}</span>
                      ${badgeHtml}
                    </div>
                    <div class="mc-bucket-sub">${esc(b.sub)}</div>
                  </button>
                `;
              }).join('')}
            </div>

            ${bucketInfo.words.length >= MIN_HARD_BATCH_SIZE ? `
              <div class="mc-batch-bar">
                <div class="mc-batch-head">
                  <span>「${esc(bucketInfo.meta.shortLabel)}」每组词数（最低 ${MIN_HARD_BATCH_SIZE} 词，防瞬时记忆误判）</span>
                </div>
                <div class="mc-batch-presets">
                  ${HARD_BATCH_PRESETS.map((sz) => `
                    <button class="wl-tab ${state.hardBatchSize === sz ? 'active' : ''}" type="button" data-hard-batch-size="${sz}">
                      ${sz === 0 ? '全部' : (sz === DEFAULT_HARD_BATCH_SIZE ? `${sz}词·推荐` : `${sz}词`)}
                    </button>
                  `).join('')}
                  <label class="mc-batch-custom">
                    <span>自定</span>
                    <input class="mc-batch-input" type="number" min="${MIN_HARD_BATCH_SIZE}" max="${MAX_HARD_BATCH_SIZE}" step="1" value="${state.hardBatchSize === 0 ? DEFAULT_HARD_BATCH_SIZE : state.hardBatchSize}" data-hard-batch-input aria-label="自定义每组难词数量" />
                  </label>
                </div>
                ${hardBatches.length > 1 ? `
                  <div class="mc-batch-pills">
                    ${hardBatches.map((grp, gi) => `
                      <button class="mini-chip ${state.selectedHardBatchIdx === gi ? 'active' : ''}" type="button" data-hard-batch-idx="${gi}">
                        第${gi + 1}组 · ${grp.length}
                      </button>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
            ` : ''}

            ${hasDueInBucket ? `
              <div class="mc-hard-banner-actions">
                <button class="mini-chip active mc-hard-go-btn" type="button" data-action="start-hard-review">
                  ${activeBucket === 'hard' ? '▶ 攻克未过难词' : `▶ 复测${esc(bucketInfo.meta.shortLabel)}`} · ${hardBatches.length > 1 ? `第 ${state.selectedHardBatchIdx + 1}/${hardBatches.length} 组 (${activeBatch.length}词)` : `共 ${bucketInfo.words.length} 词`}
                </button>
                ${bucketInfo.waitingCount > 0 ? `<button class="mini-chip" type="button" data-action="start-hard-bucket-waiting">含未到期(${bucketInfo.totalCount})</button>` : ''}
              </div>
            ` : (bucketInfo.waitingCount > 0 ? `
              <div class="mc-bucket-empty-note">本关今日暂无到期词（${bucketInfo.waitingCount} 词未到复测时间）</div>
              <div class="mc-hard-banner-actions">
                <button class="mini-chip active mc-hard-go-btn" type="button" data-action="start-hard-bucket-waiting">
                  提前抽查「${esc(bucketInfo.meta.shortLabel)}」（${bucketInfo.waitingCount}词）
                </button>
              </div>
            ` : '')}
          </div>
        ` : ''}

        <div class="section-title">检测模式</div>
        <div class="mc-mode-grid">
          ${MEMORY_CHECK_MODES.map((m) => {
            const info = MEMORY_CHECK_MODE_META[m];
            return `
              <button class="mc-mode-btn ${state.mode === m ? 'active' : ''}" type="button" data-mode="${m}">
                <span class="mc-mode-title">${esc(info.label)}</span>
                <span class="mc-mode-sub">${esc(info.short)}</span>
              </button>
            `;
          }).join('')}
        </div>

        <div class="card mc-time-card">
          <div class="mc-time-card-head">
            <span class="mc-time-card-title">限时设置（1–30秒）</span>
            <div class="mc-time-scope-tabs" role="tablist" aria-label="切换限时配置项">
              <button class="mc-time-scope-tab ${activeTimeScope === 'unit' ? 'active' : ''}" type="button" role="tab" aria-selected="${activeTimeScope === 'unit' ? 'true' : 'false'}" data-time-tab="unit">
                单元 <span data-time-tab-sec="unit">${secText}</span>s
              </button>
              <button class="mc-time-scope-tab ${activeTimeScope === 'hard' ? 'active' : ''}" type="button" role="tab" aria-selected="${activeTimeScope === 'hard' ? 'true' : 'false'}" data-time-tab="hard">
                难词 <span data-time-tab-sec="hard">${hardSecText}</span>s
              </button>
            </div>
          </div>
          <div class="mc-time-bar mc-time-bar-inner">
            <div class="mc-time-presets">
              ${activeTimePresets.map((sec) => `
                <button
                  class="wl-tab ${activeTimeVal === sec ? 'active' : ''}"
                  type="button"
                  data-time-preset="${activeTimeScope}"
                  data-sec="${sec}"
                >${sec}秒</button>
              `).join('')}
            </div>
            <div class="mc-time-stepper">
              <button class="mc-time-step-btn" type="button" data-time-step="${activeTimeScope}" data-delta="-0.5" aria-label="减少0.5秒">−</button>
              <input
                class="mc-time-input"
                type="number"
                min="${MEMORY_CHECK_MIN_SEC}"
                max="${MEMORY_CHECK_MAX_SEC}"
                step="0.5"
                value="${activeTimeText}"
                data-time-input="${activeTimeScope}"
                aria-label="${activeTimeAria}"
              >
              <span class="mc-time-unit">秒</span>
              <button class="mc-time-step-btn" type="button" data-time-step="${activeTimeScope}" data-delta="0.5" aria-label="增加0.5秒">+</button>
            </div>
          </div>
        </div>

        <div class="qb-tabs mc-order-tabs">
          <button class="wl-tab ${!state.shuffle ? 'active' : ''}" type="button" data-order="seq">按单元顺序</button>
          <button class="wl-tab ${state.shuffle ? 'active' : ''}" type="button" data-order="rnd">随机打乱</button>
        </div>

        ${nonEmptyEntries.length > 0 ? `
          <div class="mc-setup-foot mc-setup-foot-top">
            <button class="primary-btn wide" type="button" data-action="start" ${previewQueue.length === 0 ? 'disabled' : ''}>
              ${startBtnText}
            </button>
          </div>

          <div class="mc-unit-bar">
            <span class="mc-unit-summary">已选 ${chosen.length} / ${nonEmptyEntries.length} 个词库</span>
            <div class="mc-unit-ops">
              <button class="mini-chip" type="button" data-action="select-all">全选</button>
              <button class="mini-chip" type="button" data-action="clear-all">清空</button>
            </div>
          </div>

          <div class="mc-unit-list">
            ${allEntries.map(({ bank, words, isHardEntry }) => {
              const count = words.length;
              const checked = count > 0 && state.selectedIds.has(bank.id);
              return `
                <button
                  class="mc-unit-item ${isHardEntry ? 'is-hard-entry' : ''} ${checked ? 'selected' : ''} ${count === 0 ? 'empty' : ''}"
                  type="button"
                  data-unit-id="${esc(bank.id)}"
                  ${count === 0 ? 'disabled' : ''}
                >
                  <span class="mc-unit-check">${checked ? checkSvgHtml() : ''}</span>
                  <span class="mc-unit-name">${isHardEntry ? '📕 ' : ''}${esc(bank.name)}${isHardEntry ? ' <span class="mc-unit-hard-tag">难词汇总</span>' : ''}</span>
                  <span class="mc-unit-count">${count} 词</span>
                </button>
              `;
            }).join('')}
          </div>

          <div class="mc-setup-foot">
            <button class="primary-btn wide" type="button" data-action="start" ${previewQueue.length === 0 ? 'disabled' : ''}>
              ${startBtnText}
            </button>
          </div>
        ` : '<div class="muted" style="text-align:center;margin-top:8px">暂无可选词库，先导入词库后再来检测</div>'}
      </div>
    `;

    app.root.querySelector('[data-action="back"]')?.addEventListener('click', () => app.navigate('home'));
    app.root.querySelector('[data-action="resume-draft"]')?.addEventListener('click', () => {
      if (draft) resumeFromDraft(draft);
    });
    app.root.querySelector('[data-action="settle-draft"]')?.addEventListener('click', async () => {
      if (!draft) return;
      state.sessionKind = draft.sessionKind || 'units';
      state.mode = normalizeMemoryCheckMode(draft.mode);
      state.timeoutSec = normalizeMemoryCheckSec(draft.timeoutSec);
      state.hardTimeoutSec = normalizeMemoryCheckSec(draft.hardTimeoutSec ?? HARD_CHECK_DEFAULT_SEC);
      state.queue = draft.queue || [];
      state.index = draft.index || 0;
      state.records = draft.records || [];
      state.streakMap = new Map(draft.streakEntries || []);
      state.pendingWrites = [];
      state.hardAddedCount = Number(draft.hardAddedCount) || 0;
      state.toWatchCount = Number(draft.toWatchCount) || 0;
      state.graduatedCount = Number(draft.graduatedCount) || 0;
      await finishSession();
    });
    app.root.querySelector('[data-action="discard-draft"]')?.addEventListener('click', async () => {
      await clearMemoryCheckDraft();
      state.activeDraft = null;
      toast('已放弃未完成的检测存档');
      renderSetup();
    });

    app.root.querySelectorAll('[data-hard-batch-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSize = normalizeHardBatchSize(btn.dataset.hardBatchSize);
        if (nextSize === state.hardBatchSize) return;
        state.hardBatchSize = nextSize;
        state.selectedHardBatchIdx = 0;
        persistPrefs({ hardBatchSize: nextSize });
        renderSetup();
      });
    });

    const batchInput = app.root.querySelector('[data-hard-batch-input]');
    if (batchInput) {
      batchInput.addEventListener('change', () => {
        const raw = Number(batchInput.value);
        const clamped = normalizeHardBatchSize(raw);
        if (raw > 0 && raw < MIN_HARD_BATCH_SIZE) {
          toast(`每组最低 ${MIN_HARD_BATCH_SIZE} 词（防止瞬时记忆误判），已自动调整`);
        }
        state.hardBatchSize = clamped;
        state.selectedHardBatchIdx = 0;
        persistPrefs({ hardBatchSize: clamped });
        renderSetup();
      });
    }

    app.root.querySelectorAll('[data-hard-batch-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedHardBatchIdx = Number(btn.dataset.hardBatchIdx) || 0;
        renderSetup();
      });
    });

    app.root.querySelectorAll('[data-hard-bucket]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextId = normalizeHardBucketId(btn.dataset.hardBucket);
        if (!nextId) return;
        state.hardBucket = nextId;
        state.hardBucketManual = true;
        state.selectedHardBatchIdx = 0;
        if (state.hardInfo?.bank?.id) {
          state.selectedIds = new Set([state.hardInfo.bank.id]);
          state.timeTab = null;
        }
        persistPrefs({ hardCheckBucket: nextId });
        renderSetup();
      });
    });

    app.root.querySelector('[data-action="open-hard"]')?.addEventListener('click', async () => {
      if (!state.hardInfo?.bank?.id) return;
      await app.setCurrentBankId(state.hardInfo.bank.id);
      if (activeBucket === 'hard') {
        app.navigate('wordlist?tab=hard');
      } else {
        const stageIdx = Number(activeBucket.slice(6)) || 0;
        app.navigate(`wordlist?tab=watching&stage=${stageIdx}`);
      }
    });

    app.root.querySelector('[data-action="import-hard-colloc"]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (btn.disabled || !hardWords.length) return;
      btn.disabled = true;
      const orig = btn.textContent;
      btn.textContent = '导入中…';
      try {
        await ensureSessionEnhancements();
        const res = await batchImportCollocationsForWords(hardWords, {
          refreshLegacyOnline: true,
          onProgress: ({ done, total }) => {
            if (!disposed) btn.textContent = `导入中 ${done}/${total}`;
          },
        });
        collocationsMap = res.collocationsMap || collocationsMap;
        toast(`搭配导入完成：内置 ${res.builtinCount}、联网 ${res.onlineCount}${res.failedCount ? `，失败 ${res.failedCount}` : ''}`);
      } catch (err) {
        toast(err?.message || '批量导入失败');
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });

    app.root.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = normalizeMemoryCheckMode(btn.dataset.mode);
        if (nextMode === state.mode) return;
        state.mode = nextMode;
        persistPrefs({ memoryCheckMode: nextMode });
        renderSetup();
      });
    });

    const applyTimeout = (scope, raw, syncInput = true) => {
      const normalized = normalizeMemoryCheckSec(raw);
      if (scope === 'hard') {
        state.hardTimeoutSec = normalized;
        persistPrefs({ hardMemoryCheckSec: normalized });
        if (isHardOnlySelection) {
          app.root.querySelectorAll('[data-action="start"]').forEach((startBtn) => {
            startBtn.textContent = `开始难词复测 · ${bucketInfo.meta.shortLabel}${isUsingBatch ? ` 第${state.selectedHardBatchIdx + 1}/${hardBatches.length}组` : ''} (${hardStartCount || 0}词 · ${formatSecLabel(state.hardTimeoutSec)}s)`;
          });
        }
      } else {
        state.timeoutSec = normalized;
        persistPrefs({ memoryCheckSec: normalized });
        if (!isHardOnlySelection) {
          app.root.querySelectorAll('[data-action="start"]').forEach((startBtn) => {
            startBtn.textContent = `开始检测 · 共 ${previewQueue.length} 词 (${formatSecLabel(state.timeoutSec)}s)`;
          });
        }
      }
      syncTimeControlsInDom(scope, normalized, syncInput);
    };

    app.root.querySelectorAll('[data-time-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.timeTab === 'hard' ? 'hard' : 'unit';
        if (nextTab === activeTimeScope && state.timeTab === nextTab) return;
        state.timeTab = nextTab;
        renderSetup();
      });
    });

    app.root.querySelectorAll('[data-time-preset]').forEach((btn) => {
      btn.addEventListener('click', () => applyTimeout(btn.dataset.timePreset, Number(btn.dataset.sec), true));
    });

    app.root.querySelectorAll('[data-time-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.timeStep;
        const delta = Number(btn.dataset.delta) || 0;
        const cur = scope === 'hard' ? state.hardTimeoutSec : state.timeoutSec;
        applyTimeout(scope, cur + delta, true);
      });
    });

    app.root.querySelectorAll('[data-time-input]').forEach((input) => {
      const scope = input.dataset.timeInput;
      input.addEventListener('input', () => {
        const val = Number(input.value);
        if (Number.isFinite(val) && val > 0) applyTimeout(scope, val, false);
      });
      input.addEventListener('change', () => applyTimeout(scope, input.value, true));
    });

    app.root.querySelectorAll('[data-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextShuffle = btn.dataset.order === 'rnd';
        if (nextShuffle === state.shuffle) return;
        state.shuffle = nextShuffle;
        persistPrefs({ memoryCheckOrder: nextShuffle ? 'rnd' : 'seq' });
        renderSetup();
      });
    });

    app.root.querySelector('[data-action="select-all"]')?.addEventListener('click', () => {
      state.selectedIds = new Set(nonEmptyEntries.map((u) => u.bank.id));
      state.timeTab = null;
      renderSetup();
    });

    app.root.querySelector('[data-action="clear-all"]')?.addEventListener('click', () => {
      state.selectedIds = new Set();
      state.timeTab = null;
      renderSetup();
    });

    app.root.querySelectorAll('[data-unit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.unitId;
        if (!id) return;
        if (state.selectedIds.has(id)) state.selectedIds.delete(id);
        else state.selectedIds.add(id);
        state.timeTab = null;
        renderSetup();
      });
    });

    async function resumeFromDraft(draftToRestore) {
      try {
        await Promise.all([refreshHardInfo(), ensureSessionEnhancements()]);
        if (disposed) return;
        let queue = Array.isArray(draftToRestore.queue) ? draftToRestore.queue.map((q) => ({ ...q, word: { ...(q.word || {}) } })) : [];
        const kind = draftToRestore.sessionKind === 'hard-eliminate' ? 'hard-eliminate' : 'units';
        let startIdx = Math.max(0, Math.min(queue.length, Number(draftToRestore.index) || 0));

        if (kind === 'hard-eliminate') {
          const currentHardByKey = new Map();
          for (const w of state.hardInfo?.track?.words || []) {
            const k = normalizeWordKey(w?.word);
            if (k) currentHardByKey.set(k, w);
          }
          const past = queue.slice(0, startIdx);
          const upcoming = [];
          for (const q of queue.slice(startIdx)) {
            if (q.isConfusableCompanion) {
              upcoming.push(q);
              continue;
            }
            const latest = currentHardByKey.get(q.key);
            if (latest) {
              upcoming.push({ ...q, word: { ...q.word, id: latest.id } });
            }
          }
          queue = [...past, ...upcoming];
        }

        if (!queue.length || startIdx >= queue.length) {
          state.records = Array.isArray(draftToRestore.records) ? draftToRestore.records : [];
          state.sessionKind = kind;
          state.queue = queue;
          state.index = startIdx;
          if (state.records.length > 0) {
            await finishSession();
          } else {
            await clearMemoryCheckDraft();
            state.activeDraft = null;
            toast('存档里的单词已全部处理完');
            renderSetup();
          }
          return;
        }

        const enrichedMap = await enrichWords(queue.map((q) => q.word));
        if (disposed) return;
        state.sessionKind = kind;
        state.mode = normalizeMemoryCheckMode(draftToRestore.mode);
        state.timeoutSec = normalizeMemoryCheckSec(draftToRestore.timeoutSec);
        state.hardTimeoutSec = normalizeMemoryCheckSec(draftToRestore.hardTimeoutSec ?? HARD_CHECK_DEFAULT_SEC);
        state.shuffle = !!draftToRestore.shuffle;
        state.selectedIds = new Set(Array.isArray(draftToRestore.selectedIds) ? draftToRestore.selectedIds : state.selectedIds);
        state.batchMeta = draftToRestore.batchMeta || null;
        state.queue = queue;
        state.enrichedMap = enrichedMap;
        state.index = startIdx;
        state.records = Array.isArray(draftToRestore.records) ? draftToRestore.records : [];
        state.history = Array.isArray(draftToRestore.history) ? draftToRestore.history : [];
        state.streakMap = new Map(Array.isArray(draftToRestore.streakEntries) ? draftToRestore.streakEntries : []);
        state.pendingWrites = [];
        state.hardAddedCount = Number(draftToRestore.hardAddedCount) || 0;
        state.toWatchCount = Number(draftToRestore.toWatchCount) || 0;
        state.graduatedCount = Number(draftToRestore.graduatedCount) || 0;
        state.sessionId += 1;
        toast(`已恢复进度：第 ${startIdx + 1} / ${queue.length} 词`);
        renderCard();
      } catch (err) {
        toast(err?.message || '恢复检测存档失败');
        renderSetup();
      }
    }

    async function launchSession(kind, entries, btn, { pullPartners = false, allowShuffle = false, batchMeta = null } = {}) {
      const rawQueue = buildMemoryCheckQueue(entries, {
        shuffle: kind === 'hard-eliminate' ? (allowShuffle && state.shuffle) : state.shuffle,
        dedupe: true,
      });
      if (!rawQueue.length) {
        toast(kind === 'hard-eliminate' ? '当前没有待复测的难词' : '请至少选择一个包含单词的单元');
        return;
      }
      if (btn) {
        btn.disabled = true;
        btn.textContent = '准备词库中…';
      }
      try {
        const [enrichedMap] = await Promise.all([
          enrichWords(rawQueue.map((q) => q.word)),
          ensureSessionEnhancements(),
        ]);
        if (disposed) return;
        const { items: dirQueue, skippedNoMeaning } = prepareDirectionalQueue(
          rawQueue,
          (it) => (it.word.id && enrichedMap.get(it.word.id)) || it.word,
          { mode: state.mode },
        );
        if (!dirQueue.length) {
          toast('所选词库缺少中文释义，请先补全释义或改用「看英想中」');
          renderSetup();
          return;
        }
        if (skippedNoMeaning > 0) {
          toast(`已跳过 ${skippedNoMeaning} 个无中文释义的词`);
        }

        // 易混词对前后挨着出题对比（难词复测时可拉入不在队内的已绑搭档陪考）
        const interleaved = interleaveConfusablePairs(
          dirQueue,
          confusableCtx.pairsMap,
          confusableCtx.index.byKey,
          { pullPartners },
        );

        state.sessionKind = kind;
        state.batchMeta = batchMeta;
        state.queue = interleaved;
        state.enrichedMap = enrichedMap;
        state.index = 0;
        state.records = [];
        state.history = [];
        state.streakMap = new Map();
        state.pendingWrites = [];
        state.hardAddedCount = 0;
        state.toWatchCount = 0;
        state.graduatedCount = 0;
        state.sessionId += 1;
        state.view = 'testing';
        await persistActiveDraft();
        renderCard();
      } catch (err) {
        toast(err?.message || '启动检测失败');
        renderSetup();
      }
    }

    app.root.querySelectorAll('[data-action="start"]').forEach((startBtn) => {
      startBtn.addEventListener('click', async (e) => {
        const picked = getSelectedEntries();
        if (picked.length === 1 && picked[0].isHardEntry) {
          await refreshHardInfo();
          const freshTiers = summarizeHardTiers(state.hardInfo?.track?.words || [], state.hardMetaMap, now());
          const targetBucket = resolveActiveHardBucket(freshTiers);
          const dueInfo = resolveHardBucketWords(freshTiers, targetBucket, { includeWaiting: false });
          const useAll = dueInfo.words.length === 0 && dueInfo.waitingCount > 0;
          const info = useAll
            ? resolveHardBucketWords(freshTiers, targetBucket, { includeWaiting: true })
            : dueInfo;
          if (!info.words.length || !state.hardInfo?.bank) {
            toast('当前进度档暂无可测单词');
            renderSetup();
            return;
          }
          const batches = splitHardWordsIntoBatches(info.words, state.hardBatchSize);
          const idx = useAll ? 0 : Math.min(state.selectedHardBatchIdx, batches.length - 1);
          const batchWords = batches[idx] || info.words;
          const batchMeta = {
            hardBucket: targetBucket,
            bucketLabel: info.meta.shortLabel,
            groupIndex: idx,
            totalGroups: batches.length,
            batchSize: state.hardBatchSize,
            label: batches.length > 1 ? `第 ${idx + 1}/${batches.length} 组` : '',
          };
          launchSession(
            'hard-eliminate',
            [{ bank: state.hardInfo.bank, words: batchWords }],
            e.currentTarget,
            { pullPartners: true, allowShuffle: true, batchMeta },
          );
          return;
        }
        launchSession('units', picked, e.currentTarget, { pullPartners: false });
      });
    });

    app.root.querySelector('[data-action="start-hard-review"]')?.addEventListener('click', async (e) => {
      await refreshHardInfo();
      const info = buildHardBucketWords(activeBucket, { includeWaiting: false });
      if (!info.words.length || !state.hardInfo?.bank) {
        toast(`「${info.meta.shortLabel}」当前没有待测单词`);
        renderSetup();
        return;
      }
      const batches = splitHardWordsIntoBatches(info.words, state.hardBatchSize);
      const idx = Math.min(state.selectedHardBatchIdx, batches.length - 1);
      const batchWords = batches[idx] || info.words;
      const batchMeta = {
        hardBucket: activeBucket,
        bucketLabel: info.meta.shortLabel,
        groupIndex: idx,
        totalGroups: batches.length,
        batchSize: state.hardBatchSize,
        label: batches.length > 1 ? `第 ${idx + 1}/${batches.length} 组` : '',
      };
      launchSession(
        'hard-eliminate',
        [{ bank: state.hardInfo.bank, words: batchWords }],
        e.currentTarget,
        { pullPartners: true, allowShuffle: true, batchMeta },
      );
    });

    app.root.querySelector('[data-action="start-hard-bucket-waiting"]')?.addEventListener('click', async (e) => {
      await refreshHardInfo();
      const info = buildHardBucketWords(activeBucket, { includeWaiting: true });
      if (!info.words.length || !state.hardInfo?.bank) {
        toast(`「${info.meta.shortLabel}」当前是空的`);
        renderSetup();
        return;
      }
      const batches = splitHardWordsIntoBatches(info.words, state.hardBatchSize);
      const batchWords = batches[0] || info.words;
      const batchMeta = {
        hardBucket: activeBucket,
        bucketLabel: info.meta.shortLabel,
        includeWaiting: true,
        groupIndex: 0,
        totalGroups: batches.length,
        batchSize: state.hardBatchSize,
        label: batches.length > 1 ? `第 1/${batches.length} 组` : '含未到期',
      };
      launchSession(
        'hard-eliminate',
        [{ bank: state.hardInfo.bank, words: batchWords }],
        e.currentTarget,
        { pullPartners: true, allowShuffle: true, batchMeta },
      );
    });
  }

  function recordOutcomeForUnits(item, display, outcome, historyEntry) {
    if (outcome === 'familiar') {
      state.records.push({
        item,
        display,
        outcome: 'familiar',
        addedToHard: false,
        alreadyInHard: false,
      });
      return;
    }

    const record = {
      item,
      display,
      outcome,
      addedToHard: false,
      alreadyInHard: false,
    };
    state.records.push(record);
    const sid = state.sessionId;
    const prevMeta = state.hardMetaMap[item.key] ? { ...state.hardMetaMap[item.key] } : null;
    historyEntry.metaKey = item.key;
    historyEntry.prevMeta = prevMeta;

    const write = addWordToUnifiedHardBank(buildHardWordPayload(item, display))
      .then(async (res) => {
        if (disposed || sid !== state.sessionId) return res;
        record.addedToHard = !!res.added;
        record.alreadyInHard = !!res.alreadyExists;
        historyEntry.bankId = res.bankId;
        if (res.added) {
          historyEntry.dbAction = 'added-to-hard';
          historyEntry.addedWordId = res.word?.id || '';
          state.hardAddedCount += 1;
          updateHeaderBadge();
        }
        // 更新难词元数据（若之前是已毕业/观察中，退回 hard 层并累加 failCount）
        const updatedMeta = await markHardMetaFailed({
          word: item.word.word,
          meaning: display.meaning || item.word.meaning || '',
          sourceBankName: item.sourceBanks.join(' / '),
        }, now());
        if (updatedMeta) state.hardMetaMap[item.key] = updatedMeta;

        // 同步标记真实来源单元的难词状态（绝不串到未包含此词的其他单元）
        const sourceIds = Array.isArray(item.sourceBankIds) && item.sourceBankIds.length
          ? item.sourceBankIds
          : (item.bankId ? [item.bankId] : []);
        const prevUnitMarks = [];
        for (const srcId of sourceIds) {
          const markRes = await setWordMarkedInBank(srcId, item.word.word, true).catch(() => null);
          if (markRes?.updated) {
            prevUnitMarks.push({ bankId: srcId, word: item.word.word, prevMarked: markRes.prevMarked });
          }
        }
        historyEntry.prevUnitMarks = prevUnitMarks;
        return res;
      })
      .catch((err) => {
        console.error('写入难词本失败', err);
        if (!disposed) toast(err?.message || '写入难词本失败');
      });
    state.pendingWrites.push(write);
  }

  function recordOutcomeForHardElimination(item, display, outcome, speed, historyEntry, burstAnchorEl) {
    // 易混搭档陪考卡：不改变原难词状态机与删除原词
    if (item.isConfusableCompanion) {
      state.records.push({
        item,
        display,
        outcome,
        transition: 'companion',
        isCompanion: true,
      });
      if (outcome !== 'familiar') {
        toast(`易混搭档「${item.word.word}」没记牢，建议加进难词本对比练`);
      }
      return;
    }

    const prevMeta = state.hardMetaMap[item.key] ? { ...state.hardMetaMap[item.key] } : null;
    const curTier = prevMeta?.tier === 'watching' ? 'watching' : 'hard';
    historyEntry.metaKey = item.key;
    historyEntry.prevMeta = prevMeta;

    const step = nextHardEliminationState({
      queue: state.queue,
      index: state.index,
      streakMap: state.streakMap,
      outcome,
      tier: curTier,
      speed,
      useTransition: true,
    });
    state.streakMap.set(item.key, step.nextStreak);

    const metaRes = advanceHardMeta(prevMeta, {
      outcome,
      speed,
      nowTs: now(),
      promotedFromStreak: step.action === 'to-watching',
      word: item.word.word,
      meaning: display.meaning || item.word.meaning || '',
      sourceBankName: item.word.sourceBankName || item.sourceBanks.join(' / '),
    });

    const record = {
      item,
      display,
      outcome,
      speed,
      transition: metaRes.transition,
      prevTier: curTier,
      nextMeta: metaRes.entry,
      passCount: step.nextStreak,
    };
    state.records.push(record);

    const gatherSpacerCandidates = () => {
      const cf = resolveWordConfusables(display.word, confusableCtx, { autoLimit: 3 });
      const list = [];
      for (const c of [...(cf.manual || []), ...(cf.auto || [])]) {
        if (!c?.word) continue;
        list.push({
          key: normalizeWordKey(c.word),
          word: { word: c.word, meaning: c.meaning || '', phonetic: c.phonetic || '', pos: c.pos || '' },
          sourceBanks: [c.bankName || '易混干扰'],
        });
      }
      return list;
    };

    if (step.action === 'hesitate-requeue' && step.requeuedItem) {
      state.hardMetaMap[item.key] = metaRes.entry;
      const { spacersAdded } = appendRequeuedItemWithSpacer(
        state.queue,
        state.index,
        step.requeuedItem,
        { minGap: MIN_REQUEUE_GAP, extraCandidates: gatherSpacerCandidates() },
      );
      const write = saveHardMetaEntry(item.key, metaRes.entry).catch(() => {});
      state.pendingWrites.push(write);
      toast(spacersAdded > 0
        ? `有点犹豫，暂不计连对，已垫 ${spacersAdded} 词后重练`
        : '有点犹豫，先不计入连对，排到队尾再练一次');
      return;
    }

    if (step.action === 'requeue' && step.requeuedItem) {
      const { spacersAdded } = appendRequeuedItemWithSpacer(
        state.queue,
        state.index,
        step.requeuedItem,
        { minGap: MIN_REQUEUE_GAP, extraCandidates: gatherSpacerCandidates() },
      );
      toast(spacersAdded > 0
        ? `已对上 1/${HARD_ELIMINATION_TARGET_PASSES}，已垫 ${spacersAdded} 词防误判后再确认`
        : `干脆利落！已对上 1/${HARD_ELIMINATION_TARGET_PASSES}，排到队尾再确认一次`);
      return;
    }

    state.hardMetaMap[item.key] = metaRes.entry;
    const metaWrite = saveHardMetaEntry(item.key, metaRes.entry).catch(() => {});
    state.pendingWrites.push(metaWrite);

    if (metaRes.transition === 'to-watching') {
      state.toWatchCount += 1;
      updateHeaderBadge();
      toast('连对 2 次！已升入「观察中」，明天再复测一次');
      return;
    }

    if (metaRes.transition === 'watch-advance') {
      toast(`观察过关！进入「${getWatchStageLabel(metaRes.entry)}」`);
      return;
    }

    if (metaRes.transition === 'watch-hesitate') {
      toast('有点犹豫，暂不晋级，顺延 12 小时后再复核');
      return;
    }

    if (metaRes.transition === 'demoted-to-hard') {
      toast('已退回「难词本」，连对清零重新巩固');
      return;
    }

    if (metaRes.transition === 'graduated') {
      const hardBankId = state.hardInfo?.bank?.id;
      const wordId = item.word.id;
      const sid = state.sessionId;
      state.graduatedCount += 1;
      updateHeaderBadge();
      if (burstAnchorEl) burstFireworks(burstAnchorEl);
      toast(`3 关全部通过！「${item.word.word}」正式毕业 🎉`);

      if (hardBankId && wordId) {
        historyEntry.dbAction = 'graduated-removed';
        historyEntry.bankId = hardBankId;
        historyEntry.wordPayload = buildHardWordPayload(item, display);
        const write = deleteWordFromBank(hardBankId, wordId, { clearHardMeta: false }).catch((err) => {
          console.error('移出难词本失败', err);
          if (!disposed && sid === state.sessionId) toast(err?.message || '移出难词本失败');
        });
        state.pendingWrites.push(write);
      }
    }
  }

  async function undoPrevious() {
    if (!state.history.length || disposed) return;
    stopTimer();
    clearVisibilityHandler();
    stopPlaying();
    triggerRatingHaptic('unfamiliar').catch(() => {});

    const pending = state.pendingWrites.splice(0, state.pendingWrites.length);
    if (pending.length) {
      await Promise.all(pending);
      if (disposed) return;
    }

    const last = state.history.pop();
    if (!last) return;

    state.records.pop();
    state.queue.length = last.prevQueueLength;

    if (last.hadPrevStreak) state.streakMap.set(last.item.key, last.prevStreak);
    else state.streakMap.delete(last.item.key);

    if (last.metaKey) {
      if (last.prevMeta) state.hardMetaMap[last.metaKey] = last.prevMeta;
      else delete state.hardMetaMap[last.metaKey];
      await restoreHardMetaEntry(last.metaKey, last.prevMeta).catch(() => {});
    }

    if (last.dbAction === 'added-to-hard' && last.bankId && last.addedWordId) {
      try {
        await deleteWordFromBank(last.bankId, last.addedWordId, { syncUnits: false, clearHardMeta: false });
        state.hardAddedCount = Math.max(0, state.hardAddedCount - 1);
      } catch (err) {
        console.warn('撤回难词写入失败', err);
      }
    } else if (last.dbAction === 'graduated-removed' && last.wordPayload) {
      try {
        const res = await addWordToUnifiedHardBank(last.wordPayload);
        const restoredId = res?.word?.id;
        if (restoredId) {
          last.item.word.id = restoredId;
          state.queue.forEach((q) => {
            if (q.key === last.item.key) q.word.id = restoredId;
          });
        }
        state.graduatedCount = Math.max(0, state.graduatedCount - 1);
      } catch (err) {
        console.warn('撤回毕业移出失败', err);
      }
    }

    if (Array.isArray(last.prevUnitMarks) && last.prevUnitMarks.length) {
      for (const um of last.prevUnitMarks) {
        await setWordMarkedInBank(um.bankId, um.word, um.prevMarked).catch(() => {});
      }
    }

    state.index = last.prevIndex;
    await persistActiveDraft();
    toast('已返回上一词');
    renderCard({ enterFrom: 'left' });
  }

  function renderCard({ enterFrom = '' } = {}) {
    activeDeckCtrl?.destroy?.();
    activeDeckCtrl = null;
    stopTimer();
    clearVisibilityHandler();

    if (state.index >= state.queue.length) {
      finishSession();
      return;
    }

    state.view = 'testing';
    const hardElim = state.sessionKind === 'hard-eliminate';
    const item = state.queue[state.index];
    const display = displayOf(item);
    const cardMode = item.cardMode || 'en-cn';
    const copy = CARD_UI_COPY[cardMode] || CARD_UI_COPY['en-cn'];
    const meta = hardElim ? (state.hardMetaMap[item.key] || null) : null;
    const isWatching = hardElim && !item.isConfusableCompanion && meta?.tier === 'watching';
    const streak = hardElim && !isWatching ? (state.streakMap.get(item.key) || 0) : 0;
    const activeSec = currentTimeoutSec();
    const timeoutMs = memoryCheckSecToMs(activeSec);
    const secText = formatSecLabel(activeSec);
    const warnMs = Math.min(1500, Math.round(timeoutMs * 0.35));
    const remainingAhead = state.queue.length - 1 - state.index;
    const sid = state.sessionId;
    const currentIndex = state.index;

    let cardPhase = 'recalling';
    let cardHandled = false;
    let remainingMs = timeoutMs;
    let elapsedAtRevealMs = 0;
    let lastTickAt = performance.now();

    const unitPillText = item.isEchoSpacer
      ? '⚡ 防误判垫词'
      : (item.isConfusableCompanion
        ? `⚡ 对比 ${item.pairedWith || ''}`
        : (hardElim
          ? (item.word.sourceBankName || item.sourceBanks.join(' · ') || '难词本')
          : item.sourceBanks.join(' · ')));

    let badgeHtml = '';
    if (hardElim) {
      if (item.isEchoSpacer) {
        badgeHtml = '<span class="mc-pass-pill companion">干扰巩固</span>';
      } else if (item.isConfusableCompanion) {
        badgeHtml = '<span class="mc-pass-pill companion">易混对比</span>';
      } else if (isWatching) {
        badgeHtml = `<span class="mc-pass-pill watching">观察 ${(Number(meta?.watchStage) || 0) + 1}/${WATCH_TOTAL_STAGES}</span>`;
      } else {
        badgeHtml = `<span class="mc-pass-pill ${streak > 0 ? 'second' : ''}">${streak > 0 ? `二次 ${streak}/${HARD_ELIMINATION_TARGET_PASSES}` : '首次'}</span>`;
      }
    }

    const topBadgeText = hardElim
      ? ((state.toWatchCount + state.graduatedCount) > 0
        ? `晋级 ${state.toWatchCount + state.graduatedCount}`
        : `待练 ${Math.max(0, state.queue.length - currentIndex)}`)
      : `难词本 +${state.hardAddedCount}`;

    app.root.innerHTML = `
      <div class="page quick-page mc-check-page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="quit" aria-label="退出检测">‹</button>
          <div class="topbar-title">${hardElim ? esc(state.batchMeta?.bucketLabel || '难词复测') : '记忆检测'} ${currentIndex + 1} / ${state.queue.length}</div>
          <span class="mc-hard-pill" data-hard-badge>${topBadgeText}</span>
        </header>

        <div class="mc-timer-card">
          <div class="mc-timer-head">
            <div class="mc-timer-meta">
              <span class="mc-unit-pill">${esc(unitPillText)}</span>
              ${badgeHtml}
            </div>
            <span class="mc-timer-secs" data-timer-label>${formatSeconds(remainingMs)}s</span>
          </div>
          <div class="mc-timer-track">
            <div class="mc-timer-fill" data-timer-fill style="width:100%"></div>
          </div>
        </div>

        <div class="qb-main qb-big-stage mc-check-main">
          <div class="mc-deck-stage">
            ${remainingAhead >= 2 ? '<div class="mc-deck-peek mc-deck-peek-2" data-peek2></div>' : ''}
            ${remainingAhead >= 1 ? '<div class="mc-deck-peek mc-deck-peek-1" data-peek1></div>' : ''}
            <div class="deck-swipe-wrap" data-swipe-wrap>
              <div class="mc-flip-scene">
                <div class="mc-flip-card big-flip-card" data-flip-card>
                  <div class="mc-flip-face mc-flip-front big-card-face">
                    ${buildBigFrontHtml(cardMode, display, copy)}
                  </div>
                  <div class="mc-flip-face mc-flip-back big-card-face">
                    ${buildBigBackHtml(cardMode, display)}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="mc-status-slot" data-status-slot></div>
        </div>

        <div class="qb-actions mc-check-actions" data-actions></div>
      </div>
    `;

    const timerLabelEl = app.root.querySelector('[data-timer-label]');
    const timerFillEl = app.root.querySelector('[data-timer-fill]');
    const statusSlotEl = app.root.querySelector('[data-status-slot]');
    const swipeWrapEl = app.root.querySelector('[data-swipe-wrap]');
    const peek1El = app.root.querySelector('[data-peek1]');
    const peek2El = app.root.querySelector('[data-peek2]');
    const flipCardEl = app.root.querySelector('[data-flip-card]');
    const actionsEl = app.root.querySelector('[data-actions]');

    const speakCurrent = () => speak(display.word);

    const mountCollocationSlot = () => {
      const frontSlot = app.root.querySelector('[data-mc-front-colloc-slot]');
      if (frontSlot) {
        const showFront = cardMode === 'en-cn' && isFrontCollocationEnabled(settings, 'memoryCheck');
        if (showFront) {
          frontSlot.innerHTML = buildFrontCollocationHintHtml(display, collocationsMap, { enabled: true });
          wireFrontCollocationHint(frontSlot, display, collocationsMap, {
            autoFetchIfEmpty: !item.isConfusableCompanion,
            onFetched: (nextMap) => {
              if (nextMap) collocationsMap = nextMap;
              mountCollocationSlot();
            },
          });
        } else {
          frontSlot.innerHTML = '';
        }
      }
      const slot = app.root.querySelector('[data-mc-colloc-slot]');
      if (!slot) return;
      slot.innerHTML = buildCollocationBarHtml(display, collocationsMap, { limit: 1, showEditBtn: true });
      wireCollocationBar(slot, display, collocationsMap, {
        bankId: item.bankId || (hardElim ? state.hardInfo?.bank?.id || '' : ''),
        autoFetchIfEmpty: !item.isConfusableCompanion,
        onChanged: (nextMap) => {
          if (nextMap) collocationsMap = nextMap;
          mountCollocationSlot();
        },
      });
    };
    mountCollocationSlot();
    const upcomingWords = state.queue.slice(currentIndex + 1, currentIndex + 4).map((q) => q?.word?.word).filter(Boolean);
    prefetchCollocations(upcomingWords, collocationsMap);
    if (upcomingWords.length) {
      prefetchTts(upcomingWords).catch(() => {});
    }

    const mountConfusableSlot = () => {
      const slot = app.root.querySelector('[data-mc-cf-slot]');
      if (!slot) return;
      const cf = resolveWordConfusables(display.word, confusableCtx, { autoLimit: 2 });
      slot.innerHTML = buildConfusableBoxHtml(display.word, cf, { showBindBtn: true });
      wireConfusableBox(slot, display.word, confusableCtx, {
        onChanged: () => mountConfusableSlot(),
      });
    };
    mountConfusableSlot();

    if (cardMode === 'audio' || (cardMode === 'en-cn' && settings.autoSpeakWord)) {
      speakCurrent();
    }

    function updateTimerUi() {
      const pct = Math.max(0, Math.min(100, (remainingMs / timeoutMs) * 100));
      if (cardPhase === 'timeout') {
        activeDeckCtrl?.setLabels('下一张 →', '下一张 →');
      }
      if (timerFillEl) {
        timerFillEl.style.width = `${pct.toFixed(1)}%`;
        timerFillEl.classList.toggle('warn', remainingMs > 0 && remainingMs <= warnMs);
        timerFillEl.classList.toggle('danger', remainingMs <= 0);
      }
      if (timerLabelEl && cardPhase === 'recalling') {
        timerLabelEl.textContent = `${formatSeconds(remainingMs)}s`;
        timerLabelEl.classList.toggle('warn', remainingMs > 0 && remainingMs <= warnMs);
      }
    }

    function undoBtnHtml() {
      return `<button class="cz-btn undo mc-btn-undo" type="button" data-action="undo" ${state.history.length ? '' : 'disabled'}>↩</button>`;
    }

    function renderPhase() {
      const backFootEl = swipeWrapEl?.querySelector('[data-card-back-foot]');

      if (cardPhase === 'recalling') {
        snapFlipToFront(flipCardEl);
        if (backFootEl) backFootEl.hidden = false;
        statusSlotEl.innerHTML = '';
        actionsEl.innerHTML = `
          ${undoBtnHtml()}
          <button class="ghost-btn mc-giveup-btn" type="button" data-action="giveup">
            ${item.isConfusableCompanion ? '没想起 · 看答案' : (hardElim ? '没想起 · 留难词本' : '没想起 · 进难词本')}
          </button>
        `;
        return;
      }

      flipCardEl?.classList.add('flipped');

      if (cardPhase === 'revealed') {
        if (backFootEl) backFootEl.hidden = false;
        const autoSpeed = classifyMemorySpeed({ elapsedMs: elapsedAtRevealMs, timeoutMs });
        const slowFlag = hardElim && !item.isConfusableCompanion && autoSpeed === 'hesitate';
        activeDeckCtrl?.setLabels(
          hardElim ? (isWatching ? '不熟 · 退回难词' : '不熟 · 留下') : '不熟 · 进难词本',
          hardElim ? (slowFlag ? '犹豫 · 再巩固' : '对上了 →') : '对上了 · 下一个 →',
        );
        if (timerLabelEl) {
          timerLabelEl.textContent = `${formatSeconds(elapsedAtRevealMs)}s${slowFlag ? ' · 偏慢' : ''}`;
          timerLabelEl.classList.toggle('warn', slowFlag);
          timerLabelEl.classList.remove('danger');
        }
        statusSlotEl.innerHTML = slowFlag
          ? `<div class="mc-hesitate-tip">⏱ 耗时 ${formatSeconds(elapsedAtRevealMs)}s 偏慢，记为犹豫再巩固一次</div>`
          : `<div class="mc-check-prompt">${esc(copy.prompt)}</div>`;

        let familiarLabel = '对上了 →';
        if (hardElim && !item.isConfusableCompanion) {
          if (slowFlag) {
            familiarLabel = isWatching ? '犹豫 · 明天再测' : '犹豫 · 队尾再练';
          } else if (isWatching) {
            familiarLabel = (Number(meta?.watchStage) || 0) + 1 >= WATCH_TOTAL_STAGES
              ? '通过 · 毕业 🎉'
              : '通过 →';
          } else {
            familiarLabel = streak + 1 >= HARD_ELIMINATION_TARGET_PASSES
              ? '连对2次 · 观察 →'
              : '对上了 →';
          }
        }

        actionsEl.innerHTML = `
          ${undoBtnHtml()}
          <button class="cz-btn no mc-btn-unfamiliar" type="button" data-action="unfamiliar">
            ${hardElim ? (isWatching ? '退回难词' : '不熟悉') : '不熟悉'}
          </button>
          <button class="cz-btn yes mc-btn-familiar" type="button" data-action="familiar">${familiarLabel}</button>
        `;
        return;
      }

      if (backFootEl) backFootEl.hidden = true;
      if (cardPhase === 'timeout') {
        activeDeckCtrl?.setLabels('下一张 →', '下一张 →');
      }
      if (timerFillEl) {
        timerFillEl.style.width = '0%';
        timerFillEl.classList.remove('warn');
        timerFillEl.classList.add('danger');
      }
      if (timerLabelEl) {
        timerLabelEl.textContent = '已超时';
        timerLabelEl.classList.remove('warn');
        timerLabelEl.classList.add('danger');
      }
      statusSlotEl.innerHTML = `
        <div class="mc-timeout-banner">
          ${item.isConfusableCompanion
            ? '⏱ 超时未想起 · 易混对比词，请记住差异'
            : (isWatching
              ? `⏱ 超过 ${esc(secText)} 秒未想起 · 已退回难词本`
              : (hardElim
                ? (streak > 0
                  ? `⏱ 超过 ${esc(secText)} 秒未想起 · 连对归零，继续留在难词本`
                  : `⏱ 超过 ${esc(secText)} 秒未想起 · 继续留在难词本`)
                : `⏱ 超过 ${esc(secText)} 秒未想起 · 已加入难词本`))}
        </div>
      `;
      actionsEl.innerHTML = `
        ${undoBtnHtml()}
        <button class="primary-btn mc-next-timeout-btn" type="button" data-action="next-timeout">下一个 →</button>
      `;
    }

    function snapshotForUndo() {
      return {
        prevIndex: state.index,
        prevQueueLength: state.queue.length,
        item,
        hadPrevStreak: state.streakMap.has(item.key),
        prevStreak: state.streakMap.get(item.key) || 0,
        metaKey: '',
        prevMeta: null,
        dbAction: '',
        bankId: '',
        addedWordId: '',
        wordPayload: null,
      };
    }

    function triggerTimeout(manualGiveup = false) {
      if (disposed || sid !== state.sessionId || cardPhase !== 'recalling') return;
      stopTimer();
      clearVisibilityHandler();
      elapsedAtRevealMs = timeoutMs;
      remainingMs = 0;
      cardPhase = 'timeout';
      triggerRatingHaptic('unfamiliar').catch(() => {});
      playFeedbackSound('wrong').catch(() => {});

      const historyEntry = snapshotForUndo();
      state.history.push(historyEntry);

      if (hardElim) {
        recordOutcomeForHardElimination(item, display, 'timeout', 'crisp', historyEntry, null);
      } else {
        recordOutcomeForUnits(item, display, 'timeout', historyEntry);
      }

      renderPhase();
      if (cardMode === 'cn-en' && settings.autoSpeakWord) speakCurrent();
      if (manualGiveup && statusSlotEl) {
        statusSlotEl.innerHTML = `
          <div class="mc-timeout-banner">
            ${item.isConfusableCompanion
              ? '📕 易混陪考词，请先核对记住差异'
              : (isWatching
                ? '📕 已退回「难词本」，请先核对并记住'
                : (hardElim ? '📕 保留在「难词本」，请先核对记住' : '📕 已加入统一「难词本」，请先核对并记住'))}
          </div>
        `;
      }
    }

    function revealAnswer() {
      if (disposed || sid !== state.sessionId || cardPhase !== 'recalling') return;
      stopTimer();
      clearVisibilityHandler();
      elapsedAtRevealMs = Math.max(0, Math.min(timeoutMs, timeoutMs - remainingMs));
      triggerRatingHaptic('unfamiliar').catch(() => {});
      cardPhase = 'revealed';
      renderPhase();
      if (cardMode === 'cn-en' && settings.autoSpeakWord) speakCurrent();
    }

    async function advanceWith(outcome, triggerEl = null, { fromSwipe = false, swipeDir = '', manualHesitate = false } = {}) {
      if (disposed || sid !== state.sessionId || cardHandled) return;
      cardHandled = true;
      stopTimer();
      clearVisibilityHandler();
      stopPlaying();

      const speed = classifyMemorySpeed({
        elapsedMs: elapsedAtRevealMs,
        timeoutMs,
        manualHesitate,
      });

      if (outcome === 'familiar' || outcome === 'unfamiliar') {
        const soundKind = outcome === 'familiar' && speed === 'crisp' ? 'correct' : 'wrong';
        triggerRatingHaptic(outcome === 'familiar' ? (speed === 'hesitate' ? 'fuzzy' : 'remember') : 'unfamiliar').catch(() => {});
        playFeedbackSound(soundKind).catch(() => {});
      }

      if (!fromSwipe && activeDeckCtrl) {
        const dir = swipeDir || (outcome === 'familiar' ? 'right' : 'left');
        await activeDeckCtrl.flyOut(dir);
        if (disposed || sid !== state.sessionId) return;
      }

      if (outcome === 'familiar' || outcome === 'unfamiliar') {
        const historyEntry = snapshotForUndo();
        state.history.push(historyEntry);
        if (hardElim) {
          recordOutcomeForHardElimination(item, display, outcome, speed, historyEntry, triggerEl);
        } else {
          recordOutcomeForUnits(item, display, outcome, historyEntry);
        }
      }

      if (state.pendingWrites.length) {
        await Promise.all(state.pendingWrites.splice(0, state.pendingWrites.length));
        if (disposed || sid !== state.sessionId) return;
      }

      state.index += 1;
      if (state.index < state.queue.length) {
        await persistActiveDraft();
      }
      renderCard();
    }

    let timerPaused = false;
    let quitSheetOpen = false;
    function pauseTimer() {
      if (cardPhase !== 'recalling' || timerPaused) return;
      timerPaused = true;
      if (lastTickAt != null) {
        remainingMs = Math.max(0, remainingMs - (performance.now() - lastTickAt));
        lastTickAt = null;
      }
    }
    function resumeTimer() {
      if (disposed || sid !== state.sessionId || cardPhase !== 'recalling') return;
      timerPaused = false;
      lastTickAt = performance.now();
    }

    renderPhase();
    updateTimerUi();
    activeDeckCtrl = attachDeckController({
      swipeWrapEl,
      peek1El,
      peek2El,
      leftLabel: hardElim ? '不熟悉' : '不熟悉 · 进难词本',
      rightLabel: hardElim ? '对上了 →' : '对上了 · 下一个 →',
      canSwipe: () => !disposed && !cardHandled && !quitSheetOpen && cardPhase !== 'recalling',
      onTapFlip: () => {
        if (!quitSheetOpen && cardPhase === 'recalling') revealAnswer();
      },
      onBlockedSwipe: () => {
        triggerRatingHaptic('fuzzy').catch(() => {});
        toast('先轻点卡片翻牌查看释义再划走');
      },
      onSwipeLeft: () => {
        const outcome = cardPhase === 'timeout' ? 'next-timeout' : 'unfamiliar';
        advanceWith(outcome, null, { fromSwipe: true });
      },
      onSwipeRight: () => {
        const outcome = cardPhase === 'timeout' ? 'next-timeout' : 'familiar';
        advanceWith(outcome, null, { fromSwipe: true });
      },
    });
    if (enterFrom) activeDeckCtrl?.flyInFrom(enterFrom);

    visibilityHandler = () => {
      if (document.visibilityState === 'hidden') {
        if (state.view === 'testing' && state.index < state.queue.length) {
          saveMemoryCheckDraft(buildDraftPayload()).catch(() => {});
        }
        if (cardPhase === 'recalling' && lastTickAt != null) {
          remainingMs = Math.max(0, remainingMs - (performance.now() - lastTickAt));
          lastTickAt = null;
        }
      } else if (cardPhase === 'recalling' && !timerPaused && !quitSheetOpen) {
        lastTickAt = performance.now();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', visibilityHandler);
    }

    timerId = setInterval(() => {
      if (disposed || sid !== state.sessionId || cardPhase !== 'recalling') {
        stopTimer();
        return;
      }
      if (lastTickAt == null || timerPaused || quitSheetOpen) return;
      const nowMs = performance.now();
      remainingMs = Math.max(0, remainingMs - (nowMs - lastTickAt));
      lastTickAt = nowMs;
      updateTimerUi();
      if (remainingMs <= 0) {
        triggerTimeout(false);
      }
    }, 50);

    swipeWrapEl?.addEventListener('click', (e) => {
      if (e.target.closest('[data-speak], [data-speak-audio], [data-speak-ans]')) {
        e.stopPropagation();
        speakCurrent();
      }
    });

    actionsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const act = btn.dataset.action;
      if (act === 'undo') {
        undoPrevious();
      } else if (act === 'giveup') {
        triggerTimeout(true);
      } else if (act === 'familiar') {
        advanceWith('familiar', btn, { swipeDir: 'right', manualHesitate: false });
      } else if (act === 'unfamiliar') {
        advanceWith('unfamiliar', btn, { swipeDir: 'left' });
      } else if (act === 'next-timeout') {
        advanceWith('next-timeout', btn, { swipeDir: 'right' });
      }
    });

    app.setBackHandler?.(() => {
      app.root.querySelector('[data-action="quit"]')?.click();
      return true;
    });

    app.root.querySelector('[data-action="quit"]')?.addEventListener('click', () => {
      if (quitSheetOpen || disposed) return;
      quitSheetOpen = true;
      pauseTimer();
      stopPlaying();
      let handledExit = false;

      const body = document.createElement('div');
      body.innerHTML = `
        <p class="dialog-message">当前已自动保存到本机，哪怕划掉后台或重启软件，下次打开也能直接接着测（保留所有 1/2 连对状态）。</p>
        <div class="mc-quit-sheet-actions">
          <button class="primary-btn wide" type="button" data-quit-choice="save-exit">保存进度并退出（下次接着测）</button>
          ${state.records.length > 0 ? `<button class="ghost-btn wide" type="button" data-quit-choice="settle">提前结算已测的 ${state.records.length} 词</button>` : ''}
          <button class="ghost-btn wide" type="button" data-quit-choice="resume">继续检测</button>
        </div>
      `;

      const sheet = openSheet({
        title: `暂停检测（${state.index} / ${state.queue.length}）`,
        body,
        onClose: () => {
          quitSheetOpen = false;
          if (!handledExit) resumeTimer();
        },
      });

      body.addEventListener('click', async (e) => {
        const choiceBtn = e.target.closest('[data-quit-choice]');
        if (!choiceBtn) return;
        const choice = choiceBtn.dataset.quitChoice;
        if (choice === 'resume') {
          sheet.close();
          return;
        }
        handledExit = true;
        if (choice === 'save-exit') {
          await persistActiveDraft();
          sheet.close();
          stopTimer();
          clearVisibilityHandler();
          await refreshHardInfo();
          toast('检测进度已保存，下次可接着测');
          renderSetup();
          return;
        }
        if (choice === 'settle') {
          sheet.close();
          await finishSession();
        }
      });
    });
  }

  async function finishSession() {
    stopTimer();
    clearVisibilityHandler();
    stopPlaying();
    app.setBackHandler?.(null);
    state.view = 'done';

    app.root.innerHTML = `
      <div class="page">
        <div class="empty-state">
          <div class="empty-title">正在整理检测结果…</div>
        </div>
      </div>
    `;

    await Promise.all(state.pendingWrites);
    await clearMemoryCheckDraft().catch(() => {});
    state.activeDraft = null;
    await flushAll();
    if (disposed) return;

    await refreshHardInfo();
    if (disposed) return;

    const totalHardBankWords = state.hardInfo?.track?.words?.length || 0;
    const hardBankId = state.hardInfo?.bank?.id || '';
    const secText = formatSecLabel(currentTimeoutSec());
    const modeLabel = MEMORY_CHECK_MODE_META[state.mode].label;
    const hardElim = state.sessionKind === 'hard-eliminate';

    if (hardElim) {
      const tiersAfter = summarizeHardTiers(state.hardInfo?.track?.words || [], state.hardMetaMap, now());
      const testedBucket = normalizeHardBucketId(state.batchMeta?.hardBucket) || 'hard';
      const testedBucketMeta = getHardBucketMeta(testedBucket);
      const sameBucketAfter = resolveHardBucketWords(tiersAfter, testedBucket, { includeWaiting: false });
      const sameNextBatches = splitHardWordsIntoBatches(sameBucketAfter.words, state.hardBatchSize);
      const otherBucketId = pickDefaultHardBucket(tiersAfter);
      const otherBucketInfo = otherBucketId !== testedBucket
        ? resolveHardBucketWords(tiersAfter, otherBucketId, { includeWaiting: false })
        : null;
      const byKey = new Map();
      for (const rec of state.records) {
        if (!rec?.item?.key || rec.isCompanion) continue;
        const k = rec.item.key;
        byKey.set(k, rec);
      }
      const uniqueRecs = Array.from(byKey.values());
      const graduatedRecs = uniqueRecs.filter((r) => r.transition === 'graduated');
      const toWatchRecs = uniqueRecs.filter((r) => r.transition === 'to-watching');
      const watchAdvRecs = uniqueRecs.filter((r) => r.transition === 'watch-advance');
      const stayedRecs = uniqueRecs.filter((r) => !['graduated', 'to-watching', 'watch-advance'].includes(r.transition));
      const winCount = graduatedRecs.length + toWatchRecs.length + watchAdvRecs.length;
      const pct = uniqueRecs.length ? Math.round((winCount / uniqueRecs.length) * 100) : 0;

      app.root.innerHTML = `
        <div class="page mc-check-page">
          <header class="topbar">
            <button class="icon-btn" type="button" data-action="home" aria-label="返回首页">‹</button>
            <div class="topbar-title">${esc(testedBucketMeta.shortLabel)}完成</div>
            <div class="topbar-spacer"></div>
          </header>

          <div class="card mc-summary-hero">
            <div class="mc-summary-pct" data-roll-pct>0%</div>
            <div class="mc-summary-sub">${esc(modeLabel)} · ${esc(testedBucketMeta.shortLabel)} · 限时 ${esc(secText)} 秒 · 共复核 ${uniqueRecs.length} 词</div>
            <div class="mc-summary-pills">
              ${graduatedRecs.length ? `<span class="mc-stat-pill green">🎓 毕业 ${graduatedRecs.length}</span>` : ''}
              ${toWatchRecs.length ? `<span class="mc-stat-pill amber">⏳ 入观察区 ${toWatchRecs.length}</span>` : ''}
              ${watchAdvRecs.length ? `<span class="mc-stat-pill green">📈 观察晋级 ${watchAdvRecs.length}</span>` : ''}
              <span class="mc-stat-pill danger">📕 待巩固 ${stayedRecs.length}</span>
            </div>
            <div class="mc-summary-note">
              ${sameNextBatches.length === 0 ? `🎉 「${esc(testedBucketMeta.shortLabel)}」当前待测已全部清零！` : `「${esc(testedBucketMeta.shortLabel)}」还剩 ${sameBucketAfter.words.length} 词。`}
              当前分布：未过难词 ${tiersAfter.hardList.length} · 观察中 ${tiersAfter.watchingList.length} · 已毕业 ${tiersAfter.graduatedList.length}。
            </div>
          </div>

          ${graduatedRecs.length > 0 ? `
            <div class="section-title">🎓 本次正式毕业（3 关间隔全过 · 防误删可拉回）</div>
            <div class="card mc-hard-list">
              ${graduatedRecs.map((rec, idx) => `
                <div class="mc-hard-row">
                  <div class="mc-hard-top">
                    <div class="mc-hard-head">
                      <span class="mc-hard-word">${esc(rec.item.word.word)}</span>
                      <span class="mc-hard-source">${esc(rec.item.word.sourceBankName || rec.item.sourceBanks.join(' / '))}</span>
                    </div>
                    <button class="mini-chip active" type="button" data-restore-grad="${idx}">拉回</button>
                  </div>
                  <div class="mc-hard-meaning">${esc(rec.display?.meaning || '（暂无释义）')}</div>
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${(toWatchRecs.length > 0 || watchAdvRecs.length > 0) ? `
            <div class="section-title">⏳ 已升入观察中 / 晋级下一关</div>
            <div class="card mc-hard-list">
              ${[...toWatchRecs, ...watchAdvRecs].map((rec) => `
                <div class="mc-hard-row">
                  <div class="mc-hard-top">
                    <div class="mc-hard-head">
                      <span class="mc-hard-word">${esc(rec.item.word.word)}</span>
                      <span class="mc-hard-source">${esc(getWatchStageLabel(rec.nextMeta))}</span>
                    </div>
                    <span class="mc-outcome-tag familiar">${rec.transition === 'to-watching' ? '隔天复测' : '已晋级'}</span>
                  </div>
                  <div class="mc-hard-meaning">${esc(rec.display?.meaning || '（暂无释义）')}</div>
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${stayedRecs.length > 0 ? `
            <div class="section-title">📕 退回 / 仍留在难词本（${stayedRecs.length}）</div>
            <div class="card mc-hard-list">
              ${stayedRecs.map((rec) => `
                <div class="mc-hard-row">
                  <div class="mc-hard-top">
                    <div class="mc-hard-head">
                      <span class="mc-hard-word">${esc(rec.item.word.word)}</span>
                      <span class="mc-hard-source">${rec.transition === 'demoted-to-hard' ? '观察掉队已退回' : (rec.transition === 'watch-hesitate' ? '勉强·顺延12h' : '待巩固')}</span>
                    </div>
                    <span class="mc-outcome-tag unfamiliar">${rec.transition === 'watch-hesitate' ? '勉强' : '待练'}</span>
                  </div>
                  <div class="mc-hard-meaning">${esc(rec.display?.meaning || '（暂无释义）')}</div>
                </div>
              `).join('')}
            </div>
          ` : ''}

          <div class="mc-done-actions">
            ${sameNextBatches.length > 0 ? `
              <button class="primary-btn wide" type="button" data-action="next-hard-batch">
                ▶ 继续下一组「${esc(testedBucketMeta.shortLabel)}」（${sameNextBatches[0].length} 词 · 本档还剩 ${sameBucketAfter.words.length} 词）
              </button>
            ` : (otherBucketInfo && otherBucketInfo.words.length > 0 ? `
              <button class="primary-btn wide" type="button" data-action="switch-next-bucket">
                ▶ 去测「${esc(otherBucketInfo.meta.shortLabel)}」（待测 ${otherBucketInfo.words.length} 词）
              </button>
            ` : '')}
            ${hardBankId && totalHardBankWords > 0 ? `
              <button class="${(sameNextBatches.length > 0 || (otherBucketInfo && otherBucketInfo.words.length > 0)) ? 'ghost-btn' : 'primary-btn'} wide" type="button" data-action="go-hard-bank">
                查看难词本与观察区（${totalHardBankWords} 词）
              </button>
            ` : ''}
            <button class="ghost-btn wide" type="button" data-action="retest">继续检测 / 返回单元选择</button>
            <button class="ghost-btn wide" type="button" data-action="home">返回首页</button>
          </div>
        </div>
      `;

      animateNumber(app.root.querySelector('[data-roll-pct]'), pct, { suffix: '%', duration: 760 });
      if (graduatedRecs.length > 0 || toWatchRecs.length > 0) {
        burstFireworks(app.root.querySelector('.mc-summary-hero'));
      }

      app.root.querySelectorAll('[data-restore-grad]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const rec = graduatedRecs[Number(btn.dataset.restoreGrad)];
          if (!rec || btn.disabled) return;
          btn.disabled = true;
          try {
            await reopenGraduatedWord(rec.item.key);
            await addWordToUnifiedHardBank(buildHardWordPayload(rec.item, rec.display || rec.item.word));
            const srcName = String(rec.item?.word?.sourceBankName || '').trim();
            if (srcName) {
              const all = await listBanks();
              const matched = all.find((b) => isNormalWordBank(b) && String(b.name || '').trim() === srcName);
              if (matched) await setWordMarkedInBank(matched.id, rec.item.word.word, true).catch(() => {});
            }
            triggerRatingHaptic('fuzzy').catch(() => {});
            btn.textContent = '已拉回';
            toast(`已将 ${rec.item.word.word} 拉回难词本`);
          } catch (err) {
            btn.disabled = false;
            toast(err?.message || '拉回失败');
          }
        });
      });

      async function launchNextFromBucket(bucketId) {
        await Promise.all([refreshHardInfo(), ensureSessionEnhancements()]);
        const info = buildHardBucketWords(bucketId, { includeWaiting: false });
        if (!info.words.length || !state.hardInfo?.bank) {
          renderSetup();
          return;
        }
        const batches = splitHardWordsIntoBatches(info.words, state.hardBatchSize);
        const batchWords = batches[0] || info.words;
        const rawQueue = buildMemoryCheckQueue([{ bank: state.hardInfo.bank, words: batchWords }], {
          shuffle: state.shuffle,
          dedupe: true,
        });
        const enrichedMap = await enrichWords(rawQueue.map((q) => q.word));
        const { items: dirQueue } = prepareDirectionalQueue(
          rawQueue,
          (it) => (it.word.id && enrichedMap.get(it.word.id)) || it.word,
          { mode: state.mode },
        );
        if (!dirQueue.length) {
          toast('难词本缺少可用释义');
          return;
        }
        state.hardBucket = bucketId;
        state.hardBucketManual = true;
        state.sessionKind = 'hard-eliminate';
        state.batchMeta = {
          hardBucket: bucketId,
          bucketLabel: info.meta.shortLabel,
          groupIndex: 0,
          totalGroups: batches.length,
          batchSize: state.hardBatchSize,
          label: batches.length > 1 ? `剩余 ${info.words.length} 词 · 本组 ${batchWords.length} 词` : '',
        };
        state.queue = interleaveConfusablePairs(dirQueue, confusableCtx.pairsMap, confusableCtx.index.byKey, { pullPartners: true });
        state.enrichedMap = enrichedMap;
        state.index = 0;
        state.records = [];
        state.history = [];
        state.streakMap = new Map();
        state.pendingWrites = [];
        state.hardAddedCount = 0;
        state.toWatchCount = 0;
        state.graduatedCount = 0;
        state.sessionId += 1;
        state.view = 'testing';
        await persistActiveDraft();
        renderCard();
      }

      app.root.querySelector('[data-action="next-hard-batch"]')?.addEventListener('click', () => {
        launchNextFromBucket(testedBucket);
      });
      app.root.querySelector('[data-action="switch-next-bucket"]')?.addEventListener('click', () => {
        if (otherBucketId) launchNextFromBucket(otherBucketId);
      });
      app.root.querySelector('[data-action="go-hard-bank"]')?.addEventListener('click', async () => {
        await app.setCurrentBankId(hardBankId);
        app.navigate('wordlist');
      });
      app.root.querySelector('[data-action="retest"]')?.addEventListener('click', async () => {
        await refreshHardInfo();
        renderSetup();
      });
      app.root.querySelectorAll('[data-action="home"]').forEach((el) => {
        el.addEventListener('click', () => app.navigate('home'));
      });
      return;
    }

    const summary = summarizeMemoryCheck(state.records);

    app.root.innerHTML = `
      <div class="page mc-check-page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="home" aria-label="返回首页">‹</button>
          <div class="topbar-title">检测完成</div>
          <div class="topbar-spacer"></div>
        </header>

        <div class="card mc-summary-hero">
          <div class="mc-summary-pct" data-roll-pct>0%</div>
          <div class="mc-summary-sub">${esc(modeLabel)} · 限时 ${esc(secText)} 秒 · 共检测 ${summary.total} 词</div>
          <div class="mc-summary-pills">
            <span class="mc-stat-pill green">熟悉对上 ${summary.familiarCount}</span>
            <span class="mc-stat-pill danger">超${esc(secText)}秒 ${summary.timeoutCount}</span>
            <span class="mc-stat-pill amber">不熟悉 ${summary.unfamiliarCount}</span>
          </div>
          <div class="mc-summary-note">
            ${summary.hardTotal > 0
              ? `本次共 ${summary.hardTotal} 词归入统一「难词本」（新增 ${summary.newlyAddedCount} 词${summary.alreadyInHardCount ? `，原有 ${summary.alreadyInHardCount} 词` : ''}），难词本现共 ${totalHardBankWords} 词。`
              : `本次检测全部在 ${secText} 秒内想起并核对一致！${totalHardBankWords > 0 ? `难词本目前共 ${totalHardBankWords} 词。` : ''}`}
          </div>
        </div>

        ${summary.hardRecords.length > 0 ? `
          <div class="section-title">本次加入「难词本」的词（${summary.hardRecords.length}）</div>
          <div class="card mc-hard-list">
            ${summary.hardRecords.map((rec) => `
              <div class="mc-hard-row">
                <div class="mc-hard-top">
                  <div class="mc-hard-head">
                    <span class="mc-hard-word">${esc(rec.item.word.word)}</span>
                    <span class="mc-hard-source">${esc(rec.item.sourceBanks.join(' / '))}</span>
                  </div>
                  <span class="mc-outcome-tag ${rec.outcome === 'timeout' ? 'timeout' : 'unfamiliar'}">
                    ${rec.outcome === 'timeout' ? `超${esc(secText)}秒` : '不熟悉'}
                  </span>
                </div>
                <div class="mc-hard-meaning">${esc(rec.display?.meaning || '（暂无释义）')}</div>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <div class="mc-done-actions">
          ${hardBankId && totalHardBankWords > 0 ? `
            <button class="primary-btn wide" type="button" data-action="eliminate-hard">
              立即复测「难词本」（默认 ${formatSecLabel(state.hardTimeoutSec)} 秒）
            </button>
            <button class="ghost-btn wide" type="button" data-action="go-hard-bank">
              查看难词本与观察区（共 ${totalHardBankWords} 词）
            </button>
            <button class="ghost-btn wide" type="button" data-action="quickbrush-hard">
              直接速刷「难词本」
            </button>
          ` : ''}
          <button class="ghost-btn wide" type="button" data-action="retest">重新选择单元再测</button>
          <button class="ghost-btn wide" type="button" data-action="home">返回首页</button>
        </div>
      </div>
    `;

    animateNumber(app.root.querySelector('[data-roll-pct]'), summary.strengthPercent, { suffix: '%', duration: 760 });
    if (summary.strengthPercent >= 80) {
      burstFireworks(app.root.querySelector('.mc-summary-hero'));
    }

    app.root.querySelector('[data-action="go-hard-bank"]')?.addEventListener('click', async () => {
      await app.setCurrentBankId(hardBankId);
      app.navigate('wordlist');
    });
    app.root.querySelector('[data-action="eliminate-hard"]')?.addEventListener('click', async () => {
      await Promise.all([refreshHardInfo(), ensureSessionEnhancements()]);
      const freshTiers = summarizeHardTiers(state.hardInfo?.track?.words || [], state.hardMetaMap, now());
      const targetBucket = pickDefaultHardBucket(freshTiers, 'hard');
      const info = resolveHardBucketWords(freshTiers, targetBucket, { includeWaiting: false });
      if (!info.words.length || !state.hardInfo?.bank) return;
      const batches = splitHardWordsIntoBatches(info.words, state.hardBatchSize);
      const batchWords = batches[0] || info.words;
      state.hardBucket = targetBucket;
      state.sessionKind = 'hard-eliminate';
      state.batchMeta = {
        hardBucket: targetBucket,
        bucketLabel: info.meta.shortLabel,
        groupIndex: 0,
        totalGroups: batches.length,
        batchSize: state.hardBatchSize,
        label: batches.length > 1 ? `第 1/${batches.length} 组` : '',
      };
      const rawQueue = buildMemoryCheckQueue([{ bank: state.hardInfo.bank, words: batchWords }], {
        shuffle: false,
        dedupe: true,
      });
      const enrichedMap = await enrichWords(rawQueue.map((q) => q.word));
      const { items: dirQueue } = prepareDirectionalQueue(
        rawQueue,
        (it) => (it.word.id && enrichedMap.get(it.word.id)) || it.word,
        { mode: state.mode },
      );
      if (!dirQueue.length) {
        toast('难词本缺少可用释义');
        return;
      }
      state.queue = interleaveConfusablePairs(
        dirQueue,
        confusableCtx.pairsMap,
        confusableCtx.index.byKey,
        { pullPartners: true },
      );
      state.enrichedMap = enrichedMap;
      state.index = 0;
      state.records = [];
      state.history = [];
      state.streakMap = new Map();
      state.pendingWrites = [];
      state.hardAddedCount = 0;
      state.toWatchCount = 0;
      state.graduatedCount = 0;
      state.sessionId += 1;
      state.view = 'testing';
      await persistActiveDraft();
      renderCard();
    });
    app.root.querySelector('[data-action="quickbrush-hard"]')?.addEventListener('click', async () => {
      await app.setCurrentBankId(hardBankId);
      app.navigate('quickbrush');
    });
    app.root.querySelector('[data-action="retest"]')?.addEventListener('click', async () => {
      await refreshHardInfo();
      renderSetup();
    });
    app.root.querySelectorAll('[data-action="home"]').forEach((el) => {
      el.addEventListener('click', () => app.navigate('home'));
    });
  }

  renderSetup();
}
