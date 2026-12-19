import {
  listBanks,
  getTrack,
  getUnifiedHardBank,
  addWordToUnifiedHardBank,
  deleteWordFromBank,
  setWordMarkedInBank,
  syncUnitHardMarksToUnifiedBank,
  isNormalWordBank,
  flushAll,
} from '../data/db.js';
import { enrichWords } from '../data/dict.js';
import { getSettings, saveSettings } from '../data/settings.js';
import {
  MEMORY_CHECK_MODES,
  MEMORY_CHECK_MODE_META,
  MEMORY_CHECK_PRESET_SECS,
  MEMORY_CHECK_MIN_SEC,
  MEMORY_CHECK_MAX_SEC,
  HARD_ELIMINATION_TARGET_PASSES,
  normalizeMemoryCheckMode,
  normalizeMemoryCheckSec,
  memoryCheckSecToMs,
  formatSecLabel,
  filterSelectableUnitBanks,
  buildMemoryCheckQueue,
  prepareDirectionalQueue,
  summarizeMemoryCheck,
  nextHardEliminationState,
  summarizeHardElimination,
} from '../core/memoryCheck.js';
import { esc, toast } from './dom.js';
import { speak } from '../platform/speech.js';
import { stopPlaying } from '../platform/tts/engine.js';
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
    </div>
    <div class="big-card-foot mc-flip-cue">${esc(copy.revealBtn)}</div>
  `;
}

function buildBigBackHtml(cardMode, display) {
  const noteHtml = display.note ? `<div class="mc-note">${esc(display.note)}</div>` : '';
  if (cardMode === 'cn-en') {
    return `
      <div class="big-card-head">
        <span class="big-card-reminder">${formatMeaningHtml(display)}</span>
        <button class="cz-speaker qb-speaker" type="button" data-speak-ans aria-label="发音">🔊</button>
      </div>
      <div class="cz-divider"></div>
      <div class="big-card-center">
        <div class="big-card-word">${esc(display.word)}</div>
        ${display.phonetic ? `<div class="mc-check-phonetic">${esc(display.phonetic)}</div>` : ''}
        ${noteHtml}
      </div>
      <div class="big-card-foot">请在下方选择熟悉或不熟悉</div>
    `;
  }
  if (cardMode === 'audio') {
    return `
      <div class="big-card-head">
        <span class="big-card-reminder">听音核对</span>
        <button class="cz-speaker qb-speaker" type="button" data-speak-ans aria-label="发音">🔊</button>
      </div>
      <div class="cz-divider"></div>
      <div class="big-card-center">
        <div class="big-card-word">${esc(display.word)}</div>
        ${display.phonetic ? `<div class="mc-check-phonetic">${esc(display.phonetic)}</div>` : ''}
        <div class="big-card-sub-meaning">${formatMeaningHtml(display)}</div>
        ${noteHtml}
      </div>
      <div class="big-card-foot">请在下方选择熟悉或不熟悉</div>
    `;
  }
  return `
    <div class="big-card-head">
      <span class="big-card-reminder">${esc(display.word)}</span>
      <button class="cz-speaker qb-speaker" type="button" data-speak-ans aria-label="发音">🔊</button>
    </div>
    <div class="cz-divider"></div>
    <div class="big-card-center">
      <div class="big-card-meaning">${formatMeaningHtml(display)}</div>
      ${noteHtml}
    </div>
    <div class="big-card-foot">请在下方选择熟悉或不熟悉</div>
  `;
}

function snapFlipToFront(el) {
  if (!el) return;
  el.style.transition = 'none';
  el.classList.remove('flipped');
  void el.offsetWidth;
  el.style.transition = '';
}

/** 记忆强度检测模式：支持普通单元筛查（入难词本）与难词本连对 2 次剔除模式、全流程撤回与整卡 3D 掀牌 */
export async function renderMemoryCheck(app) {
  let disposed = false;
  let timerId = 0;

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = 0;
    }
  }

  let visibilityHandler = null;
  function clearVisibilityHandler() {
    if (visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visibilityHandler);
      visibilityHandler = null;
    }
  }

  app.setCleanup(() => {
    disposed = true;
    activeDeckCtrl?.destroy?.();
    activeDeckCtrl = null;
    stopTimer();
    clearVisibilityHandler();
    stopPlaying();
  });

  await syncUnitHardMarksToUnifiedBank().catch(() => {});
  const [allBanks, initialHardInfo, settings, currentBankId] = await Promise.all([
    listBanks(),
    getUnifiedHardBank(),
    getSettings(),
    app.getCurrentBankId(),
  ]);
  if (disposed) return;

  const unitBanks = filterSelectableUnitBanks(allBanks, initialHardInfo?.bank?.id || '');
  const unitEntries = await Promise.all(
    unitBanks.map(async (bank) => ({
      bank,
      words: (await getTrack(bank.id))?.words || [],
    })),
  );
  if (disposed) return;

  const nonEmptyUnits = unitEntries.filter((u) => u.words.length > 0);
  const initialHardCount = initialHardInfo?.track?.words?.length || 0;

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

  const activeUnit = currentBankId
    ? nonEmptyUnits.find((u) => u.bank.id === currentBankId)
    : null;
  const initialSelectedIds = activeUnit
    ? [activeUnit.bank.id]
    : (nonEmptyUnits.length ? [nonEmptyUnits[0].bank.id] : []);

  const state = {
    view: 'setup',
    sessionKind: 'units',
    hardInfo: initialHardInfo,
    selectedIds: new Set(initialSelectedIds),
    mode: normalizeMemoryCheckMode(settings.memoryCheckMode),
    timeoutSec: normalizeMemoryCheckSec(settings.memoryCheckSec),
    shuffle: settings.memoryCheckOrder === 'rnd',
    queue: [],
    enrichedMap: new Map(),
    index: 0,
    records: [],
    history: [],
    streakMap: new Map(),
    pendingWrites: [],
    hardAddedCount: 0,
    eliminatedCount: 0,
    sessionId: 0,
  };

  function persistPrefs(patch) {
    saveSettings(patch).catch(() => {});
  }

  function getSelectedEntries() {
    return unitEntries.filter((u) => state.selectedIds.has(u.bank.id) && u.words.length > 0);
  }

  function displayOf(item) {
    if (!item) return null;
    return (item.word.id && state.enrichedMap.get(item.word.id)) || item.word;
  }

  function updateHeaderBadge() {
    const badge = app.root.querySelector('[data-hard-badge]');
    if (!badge) return;
    if (state.sessionKind === 'hard-eliminate') {
      badge.textContent = `已剔除 ${state.eliminatedCount}`;
    } else {
      badge.textContent = `难词本 +${state.hardAddedCount}`;
    }
  }

  function syncTimeControlsInDom(updateInput = true) {
    const secText = formatSecLabel(state.timeoutSec);
    app.root.querySelectorAll('[data-tip-sec]').forEach((el) => {
      el.textContent = secText;
    });
    app.root.querySelectorAll('[data-time-preset]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.timePreset) === state.timeoutSec);
    });
    if (updateInput) {
      const input = app.root.querySelector('[data-time-input]');
      if (input) input.value = secText;
    }
  }

  async function refreshHardInfo() {
    state.hardInfo = await getUnifiedHardBank();
    return state.hardInfo;
  }

  function renderSetup() {
    stopTimer();
    clearVisibilityHandler();
    app.setBackHandler?.(null);
    state.view = 'setup';

    const chosen = getSelectedEntries();
    const previewQueue = buildMemoryCheckQueue(chosen, { shuffle: false, dedupe: true });
    const hardCount = state.hardInfo?.track?.words?.length || 0;
    const secText = formatSecLabel(state.timeoutSec);
    const modeMeta = MEMORY_CHECK_MODE_META[state.mode];

    app.root.innerHTML = `
      <div class="page mc-check-page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
          <div class="topbar-title">记忆强度检测</div>
          <div class="topbar-spacer"></div>
        </header>

        <div class="mc-check-tip card">
          <div class="mc-tip-title">${esc(modeMeta.label)} · <span data-tip-sec>${secText}</span> 秒回忆规则</div>
          <div class="mc-tip-line">• ${esc(modeMeta.desc)}。</div>
          <div class="mc-tip-line">• <b><span data-tip-sec>${secText}</span> 秒内想起</b>：轻点掀牌核对，对上了点「熟悉」，不符点「不熟悉」进难词本；<b>超时未点开</b>直接并入统一「难词本」。</div>
        </div>

        ${hardCount > 0 ? `
          <div class="mc-hard-banner">
            <div class="mc-hard-banner-info">
              <span>📕 统一难词本当前共 <b>${hardCount}</b> 词</span>
              <small>连续对上 ${HARD_ELIMINATION_TARGET_PASSES} 次自动剔除（原单元不受影响）</small>
            </div>
            <div class="mc-hard-banner-actions">
              <button class="mini-chip" type="button" data-action="open-hard">查看</button>
              <button class="mini-chip active" type="button" data-action="start-hard-eliminate">检测并剔除</button>
            </div>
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

        <div class="section-title">单题回忆限时（1–30 秒）</div>
        <div class="card mc-time-bar">
          <div class="mc-time-presets">
            ${MEMORY_CHECK_PRESET_SECS.map((sec) => `
              <button
                class="wl-tab ${state.timeoutSec === sec ? 'active' : ''}"
                type="button"
                data-time-preset="${sec}"
              >${sec}秒</button>
            `).join('')}
          </div>
          <div class="mc-time-stepper">
            <button class="mc-time-step-btn" type="button" data-time-step="-0.5" aria-label="减少0.5秒">−</button>
            <input
              class="mc-time-input"
              type="number"
              min="${MEMORY_CHECK_MIN_SEC}"
              max="${MEMORY_CHECK_MAX_SEC}"
              step="0.5"
              value="${secText}"
              data-time-input
              aria-label="自定义限时秒数"
            >
            <span class="mc-time-unit">秒</span>
            <button class="mc-time-step-btn" type="button" data-time-step="0.5" aria-label="增加0.5秒">+</button>
          </div>
        </div>

        <div class="qb-tabs mc-order-tabs">
          <button class="wl-tab ${!state.shuffle ? 'active' : ''}" type="button" data-order="seq">按单元顺序</button>
          <button class="wl-tab ${state.shuffle ? 'active' : ''}" type="button" data-order="rnd">随机打乱</button>
        </div>

        ${nonEmptyUnits.length > 0 ? `
          <div class="mc-setup-foot mc-setup-foot-top">
            <button class="primary-btn wide" type="button" data-action="start" ${previewQueue.length === 0 ? 'disabled' : ''}>
              开始检测（共 ${previewQueue.length} 词 · ${secText}秒限时）
            </button>
          </div>

          <div class="mc-unit-bar">
            <span class="mc-unit-summary">已选 ${chosen.length} / ${nonEmptyUnits.length} 个单元</span>
            <div class="mc-unit-ops">
              <button class="mini-chip" type="button" data-action="select-all">全选</button>
              <button class="mini-chip" type="button" data-action="clear-all">清空</button>
            </div>
          </div>

          <div class="mc-unit-list">
            ${unitEntries.map(({ bank, words }) => {
              const count = words.length;
              const checked = count > 0 && state.selectedIds.has(bank.id);
              return `
                <button
                  class="mc-unit-item ${checked ? 'selected' : ''} ${count === 0 ? 'empty' : ''}"
                  type="button"
                  data-unit-id="${esc(bank.id)}"
                  ${count === 0 ? 'disabled' : ''}
                >
                  <span class="mc-unit-check">${checked ? checkSvgHtml() : ''}</span>
                  <span class="mc-unit-name">${esc(bank.name)}</span>
                  <span class="mc-unit-count">${count} 词</span>
                </button>
              `;
            }).join('')}
          </div>

          <div class="mc-setup-foot">
            <button class="primary-btn wide" type="button" data-action="start" ${previewQueue.length === 0 ? 'disabled' : ''}>
              开始检测（共 ${previewQueue.length} 词 · ${secText}秒限时）
            </button>
          </div>
        ` : '<div class="muted" style="text-align:center;margin-top:8px">目前只有难词本，可直接点击上方「检测并剔除」</div>'}
      </div>
    `;

    app.root.querySelector('[data-action="back"]')?.addEventListener('click', () => app.navigate('home'));
    app.root.querySelector('[data-action="open-hard"]')?.addEventListener('click', async () => {
      if (!state.hardInfo?.bank?.id) return;
      await app.setCurrentBankId(state.hardInfo.bank.id);
      app.navigate('home');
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

    const applyTimeoutSec = (raw, syncInput = true) => {
      state.timeoutSec = normalizeMemoryCheckSec(raw);
      persistPrefs({ memoryCheckSec: state.timeoutSec });
      syncTimeControlsInDom(syncInput);
      app.root.querySelectorAll('[data-action="start"]').forEach((startBtn) => {
        startBtn.textContent = `开始检测（共 ${previewQueue.length} 词 · ${formatSecLabel(state.timeoutSec)}秒限时）`;
      });
    };

    app.root.querySelectorAll('[data-time-preset]').forEach((btn) => {
      btn.addEventListener('click', () => applyTimeoutSec(Number(btn.dataset.timePreset), true));
    });

    app.root.querySelectorAll('[data-time-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.dataset.timeStep) || 0;
        applyTimeoutSec(state.timeoutSec + delta, true);
      });
    });

    const timeInput = app.root.querySelector('[data-time-input]');
    timeInput?.addEventListener('input', () => {
      const val = Number(timeInput.value);
      if (Number.isFinite(val) && val > 0) applyTimeoutSec(val, false);
    });
    timeInput?.addEventListener('change', () => applyTimeoutSec(timeInput.value, true));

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
      state.selectedIds = new Set(nonEmptyUnits.map((u) => u.bank.id));
      renderSetup();
    });

    app.root.querySelector('[data-action="clear-all"]')?.addEventListener('click', () => {
      state.selectedIds = new Set();
      renderSetup();
    });

    app.root.querySelectorAll('[data-unit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.unitId;
        if (!id) return;
        if (state.selectedIds.has(id)) state.selectedIds.delete(id);
        else state.selectedIds.add(id);
        renderSetup();
      });
    });

    async function launchSession(kind, entries, btn) {
      const rawQueue = buildMemoryCheckQueue(entries, { shuffle: state.shuffle, dedupe: true });
      if (!rawQueue.length) {
        toast(kind === 'hard-eliminate' ? '难词本还是空的' : '请至少选择一个包含单词的单元');
        return;
      }
      if (kind === 'units') {
        app.root.querySelectorAll('[data-action="start"]').forEach((startBtn) => {
          startBtn.disabled = true;
          startBtn.textContent = '准备词库中…';
        });
      } else if (btn) {
        btn.disabled = true;
        btn.textContent = '准备词库中…';
      }
      try {
        const enrichedMap = await enrichWords(rawQueue.map((q) => q.word));
        if (disposed) return;
        const { items: readyQueue, skippedNoMeaning } = prepareDirectionalQueue(
          rawQueue,
          (it) => (it.word.id && enrichedMap.get(it.word.id)) || it.word,
          { mode: state.mode },
        );
        if (!readyQueue.length) {
          toast('所选词库缺少中文释义，请先补全释义或改用「看英想中」');
          renderSetup();
          return;
        }
        if (skippedNoMeaning > 0) {
          toast(`已跳过 ${skippedNoMeaning} 个无中文释义的词`);
        }
        state.sessionKind = kind;
        state.queue = readyQueue;
        state.enrichedMap = enrichedMap;
        state.index = 0;
        state.records = [];
        state.history = [];
        state.streakMap = new Map();
        state.pendingWrites = [];
        state.hardAddedCount = 0;
        state.eliminatedCount = 0;
        state.sessionId += 1;
        renderCard();
      } catch (err) {
        toast(err?.message || '启动检测失败');
        renderSetup();
      }
    }

    app.root.querySelectorAll('[data-action="start"]').forEach((startBtn) => {
      startBtn.addEventListener('click', (e) => {
        launchSession('units', getSelectedEntries(), e.currentTarget);
      });
    });

    app.root.querySelector('[data-action="start-hard-eliminate"]')?.addEventListener('click', async (e) => {
      const hard = await refreshHardInfo();
      if (!hard?.track?.words?.length) {
        toast('难词本还没有词');
        renderSetup();
        return;
      }
      launchSession('hard-eliminate', [{ bank: hard.bank, words: hard.track.words }], e.currentTarget);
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

  function recordOutcomeForHardElimination(item, display, outcome, historyEntry, burstAnchorEl) {
    const step = nextHardEliminationState({
      queue: state.queue,
      index: state.index,
      streakMap: state.streakMap,
      outcome,
    });
    state.streakMap.set(item.key, step.nextStreak);

    const record = {
      item,
      display,
      outcome,
      eliminated: step.action === 'remove',
      passCount: step.nextStreak,
    };
    state.records.push(record);

    if (step.action === 'requeue' && step.requeuedItem) {
      state.queue.push(step.requeuedItem);
      toast(`已对上 1/${HARD_ELIMINATION_TARGET_PASSES}，排到队尾稍后再测一次`);
      return;
    }

    if (step.action === 'remove') {
      const hardBankId = state.hardInfo?.bank?.id;
      const wordId = item.word.id;
      const sid = state.sessionId;
      state.eliminatedCount += 1;
      updateHeaderBadge();
      if (burstAnchorEl) burstFireworks(burstAnchorEl);
      toast(`连对 ${HARD_ELIMINATION_TARGET_PASSES} 次，已移出难词本！`);

      if (hardBankId && wordId) {
        historyEntry.dbAction = 'removed-from-hard';
        historyEntry.bankId = hardBankId;
        historyEntry.wordPayload = buildHardWordPayload(item, display);
        const write = deleteWordFromBank(hardBankId, wordId).catch((err) => {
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

    if (last.dbAction === 'added-to-hard' && last.bankId && last.addedWordId) {
      try {
        await deleteWordFromBank(last.bankId, last.addedWordId, { syncUnits: false });
        state.hardAddedCount = Math.max(0, state.hardAddedCount - 1);
      } catch (err) {
        console.warn('撤回难词写入失败', err);
      }
    } else if (last.dbAction === 'removed-from-hard' && last.wordPayload) {
      try {
        const res = await addWordToUnifiedHardBank(last.wordPayload);
        const restoredId = res?.word?.id;
        if (restoredId) {
          last.item.word.id = restoredId;
          state.queue.forEach((q) => {
            if (q.key === last.item.key) q.word.id = restoredId;
          });
        }
        state.eliminatedCount = Math.max(0, state.eliminatedCount - 1);
      } catch (err) {
        console.warn('撤回难词剔除失败', err);
      }
    }

    if (Array.isArray(last.prevUnitMarks) && last.prevUnitMarks.length) {
      for (const um of last.prevUnitMarks) {
        await setWordMarkedInBank(um.bankId, um.word, um.prevMarked).catch(() => {});
      }
    }

    state.index = last.prevIndex;
    toast('已返回上一词');
    renderCard({ enterFrom: 'left' });
  }

  let activeDeckCtrl = null;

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
    const streak = hardElim ? (state.streakMap.get(item.key) || 0) : 0;
    const timeoutMs = memoryCheckSecToMs(state.timeoutSec);
    const secText = formatSecLabel(state.timeoutSec);
    const warnMs = Math.min(1200, Math.round(timeoutMs * 0.4));
    const remainingAhead = state.queue.length - 1 - state.index;
    const sid = state.sessionId;
    const currentIndex = state.index;

    let cardPhase = 'recalling';
    let cardHandled = false;
    let remainingMs = timeoutMs;
    let lastTickAt = performance.now();

    const unitPillText = hardElim
      ? (item.word.sourceBankName || item.sourceBanks.join(' · ') || '难词本')
      : item.sourceBanks.join(' · ');

    app.root.innerHTML = `
      <div class="page quick-page mc-check-page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="quit" aria-label="退出检测">‹</button>
          <div class="topbar-title">${hardElim ? '难词剔除' : '记忆检测'} ${currentIndex + 1} / ${state.queue.length}</div>
          <span class="mc-hard-pill" data-hard-badge>
            ${hardElim ? `已剔除 ${state.eliminatedCount}` : `难词本 +${state.hardAddedCount}`}
          </span>
        </header>

        <div class="mc-timer-card">
          <div class="mc-timer-head">
            <div class="mc-timer-meta">
              <span class="mc-unit-pill">${esc(unitPillText)}</span>
              <span class="mc-dir-pill">${esc(copy.badge)}</span>
              ${hardElim ? `<span class="mc-pass-pill ${streak > 0 ? 'second' : ''}">${streak > 0 ? `二次确认 ${streak}/${HARD_ELIMINATION_TARGET_PASSES}` : '首次验证'}</span>` : ''}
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
      return `<button class="cz-btn undo mc-btn-undo" type="button" data-action="undo" ${state.history.length ? '' : 'disabled'}>↩ 上一个</button>`;
    }

    function renderPhase() {
      if (cardPhase === 'recalling') {
        snapFlipToFront(flipCardEl);
        statusSlotEl.innerHTML = '';
        actionsEl.innerHTML = `
          ${undoBtnHtml()}
          <button class="ghost-btn mc-giveup-btn" type="button" data-action="giveup">
            ${hardElim ? '没想起 · 留难词本' : '没想起 · 进难词本'}
          </button>
        `;
        return;
      }

      flipCardEl?.classList.add('flipped');

      if (cardPhase === 'revealed') {
        activeDeckCtrl?.setLabels(
          hardElim ? '不熟悉 · 留下' : '不熟悉 · 进难词本',
          hardElim ? '对上了 →' : '对上了 · 下一个 →',
        );
        if (timerLabelEl) {
          timerLabelEl.textContent = '已暂停 · 请核对答案（可左右划卡或点下方按钮）';
          timerLabelEl.classList.remove('warn', 'danger');
        }
        statusSlotEl.innerHTML = `<div class="mc-check-prompt">${esc(copy.prompt)}</div>`;
        const familiarLabel = hardElim
          ? (streak + 1 >= HARD_ELIMINATION_TARGET_PASSES
            ? `连对 ${HARD_ELIMINATION_TARGET_PASSES} 次 · 移出难词本 ✓`
            : '对上了 · 排到队尾 →')
          : '对上了 · 下一个 →';
        actionsEl.innerHTML = `
          ${undoBtnHtml()}
          <button class="cz-btn no mc-btn-unfamiliar" type="button" data-action="unfamiliar">
            ${hardElim ? '不熟悉 · 留下' : '不熟悉 · 进难词本'}
          </button>
          <button class="cz-btn yes mc-btn-familiar" type="button" data-action="familiar">${familiarLabel}</button>
        `;
        return;
      }

      if (cardPhase === 'timeout') {
        activeDeckCtrl?.setLabels('下一张 →', '下一张 →');
      }
      if (timerFillEl) {
        timerFillEl.style.width = '0%';
        timerFillEl.classList.remove('warn');
        timerFillEl.classList.add('danger');
      }
      if (timerLabelEl) {
        timerLabelEl.textContent = hardElim ? '0.0s · 连对已归零' : '0.0s · 已加入难词本';
        timerLabelEl.classList.remove('warn');
        timerLabelEl.classList.add('danger');
      }
      statusSlotEl.innerHTML = `
        <div class="mc-timeout-banner">
          ${hardElim
            ? `⏱ 超过 ${esc(secText)} 秒未想起 · 连对归零，继续留在「难词本」`
            : `⏱ 超过 ${esc(secText)} 秒未想起 · 已自动加入「难词本」`}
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
      remainingMs = 0;
      cardPhase = 'timeout';
      triggerRatingHaptic('unfamiliar').catch(() => {});
      playFeedbackSound('wrong').catch(() => {});

      const historyEntry = snapshotForUndo();
      state.history.push(historyEntry);

      if (hardElim) {
        recordOutcomeForHardElimination(item, display, 'timeout', historyEntry, null);
      } else {
        recordOutcomeForUnits(item, display, 'timeout', historyEntry);
      }

      renderPhase();
      if (cardMode === 'cn-en' && settings.autoSpeakWord) speakCurrent();
      if (manualGiveup && statusSlotEl) {
        statusSlotEl.innerHTML = `
          <div class="mc-timeout-banner">
            ${hardElim ? '📕 保留在「难词本」，请先核对记住' : '📕 已加入统一「难词本」，请先核对并记住'}
          </div>
        `;
      }
    }

    function revealAnswer() {
      if (disposed || sid !== state.sessionId || cardPhase !== 'recalling') return;
      stopTimer();
      clearVisibilityHandler();
      triggerRatingHaptic('unfamiliar').catch(() => {});
      cardPhase = 'revealed';
      renderPhase();
      if (cardMode === 'cn-en' && settings.autoSpeakWord) speakCurrent();
    }

    async function advanceWith(outcome, triggerEl = null, { fromSwipe = false, swipeDir = '' } = {}) {
      if (disposed || sid !== state.sessionId || cardHandled) return;
      cardHandled = true;
      stopTimer();
      clearVisibilityHandler();
      stopPlaying();

      const soundKind = outcome === 'familiar' ? 'correct' : 'wrong';
      if (outcome === 'familiar' || outcome === 'unfamiliar') {
        triggerRatingHaptic(outcome === 'familiar' ? 'remember' : 'unfamiliar').catch(() => {});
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
          recordOutcomeForHardElimination(item, display, outcome, historyEntry, triggerEl);
        } else {
          recordOutcomeForUnits(item, display, outcome, historyEntry);
        }
      }

      state.index += 1;
      renderCard();
    }

    renderPhase();
    updateTimerUi();
    activeDeckCtrl = attachDeckController({
      swipeWrapEl,
      peek1El,
      peek2El,
      leftLabel: hardElim ? '不熟悉 · 留下' : '不熟悉 · 进难词本',
      rightLabel: hardElim ? '对上了 →' : '对上了 · 下一个 →',
      canSwipe: () => !disposed && !cardHandled && cardPhase !== 'recalling',
      onTapFlip: () => {
        if (cardPhase === 'recalling') revealAnswer();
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
      if (cardPhase !== 'recalling') return;
      if (document.visibilityState === 'hidden') {
        if (lastTickAt != null) {
          remainingMs = Math.max(0, remainingMs - (performance.now() - lastTickAt));
          lastTickAt = null;
        }
      } else {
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
      if (lastTickAt == null) return;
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
        advanceWith('familiar', btn, { swipeDir: 'right' });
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

    app.root.querySelector('[data-action="quit"]')?.addEventListener('click', async () => {
      stopTimer();
      clearVisibilityHandler();
      stopPlaying();
      if (state.records.length > 0) {
        await finishSession();
      } else {
        renderSetup();
      }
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
    await flushAll();
    if (disposed) return;

    await refreshHardInfo();
    if (disposed) return;

    const totalHardBankWords = state.hardInfo?.track?.words?.length || 0;
    const hardBankId = state.hardInfo?.bank?.id || '';
    const secText = formatSecLabel(state.timeoutSec);
    const modeLabel = MEMORY_CHECK_MODE_META[state.mode].label;
    const hardElim = state.sessionKind === 'hard-eliminate';

    if (hardElim) {
      const elimSummary = summarizeHardElimination(state.records);
      app.root.innerHTML = `
        <div class="page mc-check-page">
          <header class="topbar">
            <button class="icon-btn" type="button" data-action="home" aria-label="返回首页">‹</button>
            <div class="topbar-title">难词本检测完成</div>
            <div class="topbar-spacer"></div>
          </header>

          <div class="card mc-summary-hero">
            <div class="mc-summary-pct" data-roll-pct>0%</div>
            <div class="mc-summary-sub">${esc(modeLabel)} · 限时 ${esc(secText)} 秒 · 难词本巩固 ${elimSummary.uniqueTotal} 词</div>
            <div class="mc-summary-pills">
              <span class="mc-stat-pill green">连对2次已移出 ${elimSummary.removedCount}</span>
              <span class="mc-stat-pill amber">仍留在难词本 ${elimSummary.keptCount}</span>
            </div>
            <div class="mc-summary-note">
              原单元词表与七遍进度均不受影响。如刚才手滑误删，可点击下方「放回难词本」立即恢复。难词本现剩 ${totalHardBankWords} 词。
            </div>
          </div>

          ${elimSummary.removedRecords.length > 0 ? `
            <div class="section-title">本次已移出「难词本」（${elimSummary.removedRecords.length} · 防误删可放回）</div>
            <div class="card mc-hard-list">
              ${elimSummary.removedRecords.map((rec, idx) => `
                <div class="mc-hard-row">
                  <div class="mc-hard-left">
                    <div class="mc-hard-word">${esc(rec.item.word.word)}</div>
                    <div class="mc-hard-source">${esc(rec.item.word.sourceBankName || rec.item.sourceBanks.join(' / '))}</div>
                  </div>
                  <div class="mc-hard-meaning">${esc(rec.display?.meaning || '（暂无释义）')}</div>
                  <button class="mini-chip active" type="button" data-restore-removed="${idx}">放回</button>
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${elimSummary.keptRecords.length > 0 ? `
            <div class="section-title">仍留在「难词本」（${elimSummary.keptRecords.length}）</div>
            <div class="card mc-hard-list">
              ${elimSummary.keptRecords.map((rec) => `
                <div class="mc-hard-row">
                  <div class="mc-hard-left">
                    <div class="mc-hard-word">${esc(rec.item.word.word)}</div>
                    <div class="mc-hard-source">${esc(rec.item.word.sourceBankName || rec.item.sourceBanks.join(' / '))}</div>
                  </div>
                  <div class="mc-hard-meaning">${esc(rec.display?.meaning || '（暂无释义）')}</div>
                  <span class="mc-outcome-tag unfamiliar">待巩固</span>
                </div>
              `).join('')}
            </div>
          ` : ''}

          <div class="mc-done-actions">
            ${hardBankId && totalHardBankWords > 0 ? `
              <button class="primary-btn wide" type="button" data-action="go-hard-bank">
                去「难词本」学习（剩 ${totalHardBankWords} 词）
              </button>
            ` : ''}
            <button class="ghost-btn wide" type="button" data-action="retest">继续检测 / 返回单元选择</button>
            <button class="ghost-btn wide" type="button" data-action="home">返回首页</button>
          </div>
        </div>
      `;

      animateNumber(app.root.querySelector('[data-roll-pct]'), elimSummary.strengthPercent, { suffix: '%', duration: 760 });
      if (elimSummary.removedCount > 0) {
        burstFireworks(app.root.querySelector('.mc-summary-hero'));
      }

      app.root.querySelectorAll('[data-restore-removed]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const rec = elimSummary.removedRecords[Number(btn.dataset.restoreRemoved)];
          if (!rec || btn.disabled) return;
          btn.disabled = true;
          try {
            await addWordToUnifiedHardBank(buildHardWordPayload(rec.item, rec.display || rec.item.word));
            const srcName = String(rec.item?.word?.sourceBankName || '').trim();
            if (srcName) {
              const all = await listBanks();
              const matched = all.find((b) => isNormalWordBank(b) && String(b.name || '').trim() === srcName);
              if (matched) await setWordMarkedInBank(matched.id, rec.item.word.word, true).catch(() => {});
            }
            triggerRatingHaptic('fuzzy').catch(() => {});
            btn.textContent = '已放回';
            toast(`已将 ${rec.item.word.word} 放回难词本`);
          } catch (err) {
            btn.disabled = false;
            toast(err?.message || '放回失败');
          }
        });
      });

      app.root.querySelector('[data-action="go-hard-bank"]')?.addEventListener('click', async () => {
        await app.setCurrentBankId(hardBankId);
        app.navigate('home');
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
                <div class="mc-hard-left">
                  <div class="mc-hard-word">${esc(rec.item.word.word)}</div>
                  <div class="mc-hard-source">${esc(rec.item.sourceBanks.join(' / '))}</div>
                </div>
                <div class="mc-hard-meaning">${esc(rec.display?.meaning || '（暂无释义）')}</div>
                <span class="mc-outcome-tag ${rec.outcome === 'timeout' ? 'timeout' : 'unfamiliar'}">
                  ${rec.outcome === 'timeout' ? `超${esc(secText)}秒` : '不熟悉'}
                </span>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <div class="mc-done-actions">
          ${hardBankId && totalHardBankWords > 0 ? `
            <button class="primary-btn wide" type="button" data-action="go-hard-bank">
              去「难词本」学习（共 ${totalHardBankWords} 词）
            </button>
            <button class="ghost-btn wide" type="button" data-action="eliminate-hard">
              立即对「难词本」检测并剔除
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
      app.navigate('home');
    });
    app.root.querySelector('[data-action="eliminate-hard"]')?.addEventListener('click', async () => {
      const hard = await refreshHardInfo();
      if (!hard?.track?.words?.length) return;
      state.sessionKind = 'hard-eliminate';
      const rawQueue = buildMemoryCheckQueue([{ bank: hard.bank, words: hard.track.words }], {
        shuffle: state.shuffle,
        dedupe: true,
      });
      const enrichedMap = await enrichWords(rawQueue.map((q) => q.word));
      const { items: readyQueue } = prepareDirectionalQueue(
        rawQueue,
        (it) => (it.word.id && enrichedMap.get(it.word.id)) || it.word,
        { mode: state.mode },
      );
      if (!readyQueue.length) {
        toast('难词本缺少可用释义');
        return;
      }
      state.queue = readyQueue;
      state.enrichedMap = enrichedMap;
      state.index = 0;
      state.records = [];
      state.history = [];
      state.streakMap = new Map();
      state.pendingWrites = [];
      state.hardAddedCount = 0;
      state.eliminatedCount = 0;
      state.sessionId += 1;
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
