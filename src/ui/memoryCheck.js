import {
  listBanks,
  getTrack,
  getUnifiedHardBank,
  addWordToUnifiedHardBank,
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
  normalizeMemoryCheckMode,
  normalizeMemoryCheckSec,
  memoryCheckSecToMs,
  formatSecLabel,
  filterSelectableUnitBanks,
  buildMemoryCheckQueue,
  prepareDirectionalQueue,
  summarizeMemoryCheck,
} from '../core/memoryCheck.js';
import { esc, toast } from './dom.js';
import { speak } from '../platform/speech.js';
import { stopPlaying } from '../platform/tts/engine.js';
import { triggerRatingHaptic } from '../platform/haptics.js';

const CARD_UI_COPY = {
  'en-cn': {
    badge: '英 → 中',
    revealBtn: '想起来了 · 点开查看中文释义',
    prompt: '与你想的中文意思一致吗？',
  },
  'cn-en': {
    badge: '中 → 英',
    revealBtn: '想起来了 · 点开查看英文单词',
    prompt: '与你想的英文单词一致吗？',
  },
  audio: {
    badge: '听音 → 词义',
    revealBtn: '想起来了 · 点开查看单词与释义',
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

function buildStemHtml(cardMode, display) {
  if (cardMode === 'cn-en') {
    return `
      <div class="mc-cn-stem card">
        <div class="mc-cn-stem-tag">请想出对应的英文单词</div>
        <div class="mc-cn-stem-text">${formatMeaningHtml(display)}</div>
      </div>
    `;
  }
  if (cardMode === 'audio') {
    return `
      <div class="mc-audio-stem card">
        <button class="mc-audio-play-btn" type="button" data-speak-audio>
          <span>🔊</span>
          <span>点击重听发音</span>
        </button>
        <div class="mc-audio-stem-hint">听发音，在限时内想起英文拼写与中文词义</div>
      </div>
    `;
  }
  return `
    <div class="qb-word-line">
      <button class="qb-word" type="button" data-speak>${esc(display.word)}</button>
      <button class="cz-speaker qb-speaker" type="button" data-speak2 aria-label="发音">🔊</button>
    </div>
    ${display.phonetic ? `<div class="mc-check-phonetic">${esc(display.phonetic)}</div>` : ''}
  `;
}

function buildAnswerCardHtml(cardMode, display) {
  const noteHtml = display.note ? `<div class="mc-note">${esc(display.note)}</div>` : '';
  if (cardMode === 'cn-en') {
    return `
      <div class="cz-meaning-card mc-revealed-card">
        <div class="mc-en-answer-line">
          <button class="mc-en-answer-word" type="button" data-speak-ans>${esc(display.word)}</button>
          <button class="cz-speaker qb-speaker" type="button" data-speak-ans2 aria-label="发音">🔊</button>
        </div>
        ${display.phonetic ? `<div class="mc-check-phonetic">${esc(display.phonetic)}</div>` : ''}
        ${noteHtml}
      </div>
    `;
  }
  if (cardMode === 'audio') {
    return `
      <div class="cz-meaning-card mc-revealed-card">
        <div class="mc-en-answer-line">
          <button class="mc-en-answer-word" type="button" data-speak-ans>${esc(display.word)}</button>
          <button class="cz-speaker qb-speaker" type="button" data-speak-ans2 aria-label="发音">🔊</button>
        </div>
        ${display.phonetic ? `<div class="mc-check-phonetic">${esc(display.phonetic)}</div>` : ''}
        <div class="cz-divider"></div>
        <div class="cz-meaning">${formatMeaningHtml(display)}</div>
        ${noteHtml}
      </div>
    `;
  }
  return `
    <div class="cz-meaning-card mc-revealed-card">
      <div class="cz-meaning">${formatMeaningHtml(display)}</div>
      ${noteHtml}
    </div>
  `;
}

/** 记忆强度检测模式：支持多模式方向 + 自定义限时 + 跨单元统一难词本 */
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
    stopTimer();
    clearVisibilityHandler();
    stopPlaying();
  });

  const [allBanks, initialHardInfo, settings] = await Promise.all([
    listBanks(),
    getUnifiedHardBank(),
    getSettings(),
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
  if (!nonEmptyUnits.length) {
    const hardCount = initialHardInfo?.track?.words?.length || 0;
    const extra = hardCount > 0
      ? `<button class="ghost-btn" type="button" data-open-hard>去「难词本」查看（${hardCount} 词）</button>`
      : '<button class="ghost-btn" type="button" data-go-import>去导入词库</button>';
    simplePage(
      app,
      '还没有可检测的单词单元',
      '先导入 Lesson 1、Lesson 2 等单词词库，再来检测记忆强度',
      extra,
    );
    app.root.querySelector('[data-go-import]')?.addEventListener('click', () => app.navigate('import'));
    app.root.querySelector('[data-open-hard]')?.addEventListener('click', async () => {
      await app.setCurrentBankId(initialHardInfo.bank.id);
      app.navigate('home');
    });
    return;
  }

  const state = {
    view: 'setup',
    hardInfo: initialHardInfo,
    selectedIds: new Set(nonEmptyUnits.map((u) => u.bank.id)),
    mode: normalizeMemoryCheckMode(settings.memoryCheckMode),
    timeoutSec: normalizeMemoryCheckSec(settings.memoryCheckSec),
    shuffle: settings.memoryCheckOrder === 'rnd',
    queue: [],
    enrichedMap: new Map(),
    index: 0,
    records: [],
    pendingWrites: [],
    hardAddedCount: 0,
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

  function enqueueHardWord(item, outcome) {
    const display = displayOf(item) || item.word;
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
      .then((res) => {
        if (disposed || sid !== state.sessionId) return res;
        record.addedToHard = !!res.added;
        record.alreadyInHard = !!res.alreadyExists;
        if (res.added) {
          state.hardAddedCount += 1;
          const badge = app.root.querySelector('[data-hard-badge]');
          if (badge) badge.textContent = `难词本 +${state.hardAddedCount}`;
        }
        return res;
      })
      .catch((err) => {
        console.error('写入难词本失败', err);
        if (!disposed) toast(err?.message || '写入难词本失败');
      });
    state.pendingWrites.push(write);
    return record;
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

  function renderSetup() {
    stopTimer();
    clearVisibilityHandler();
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
          <div class="mc-tip-line">• <b><span data-tip-sec>${secText}</span> 秒内想起</b>：点开核对，对上了点「熟悉」，不符点「不熟悉」进难词本；<b>超时未点开</b>直接并入统一「难词本」。</div>
        </div>

        ${hardCount > 0 ? `
          <div class="mc-hard-banner">
            <span>📕 统一难词本当前共 <b>${hardCount}</b> 词</span>
            <button class="mini-chip active" type="button" data-action="open-hard">去查看</button>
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
                <span class="mc-unit-check">${checked ? '✓' : ''}</span>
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
      const startBtn = app.root.querySelector('[data-action="start"]');
      if (startBtn) {
        startBtn.textContent = `开始检测（共 ${previewQueue.length} 词 · ${formatSecLabel(state.timeoutSec)}秒限时）`;
      }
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
      if (Number.isFinite(val) && val > 0) {
        applyTimeoutSec(val, false);
      }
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

    app.root.querySelector('[data-action="start"]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const entries = getSelectedEntries();
      const rawQueue = buildMemoryCheckQueue(entries, { shuffle: state.shuffle, dedupe: true });
      if (!rawQueue.length) {
        toast('请至少选择一个包含单词的单元');
        return;
      }
      btn.disabled = true;
      btn.textContent = '准备词库中…';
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
        state.queue = readyQueue;
        state.enrichedMap = enrichedMap;
        state.index = 0;
        state.records = [];
        state.pendingWrites = [];
        state.hardAddedCount = 0;
        state.sessionId += 1;
        renderCard();
      } catch (err) {
        toast(err?.message || '启动检测失败');
        renderSetup();
      }
    });
  }

  function renderCard() {
    stopTimer();
    clearVisibilityHandler();

    if (state.index >= state.queue.length) {
      finishSession();
      return;
    }

    state.view = 'testing';
    const item = state.queue[state.index];
    const display = displayOf(item);
    const cardMode = item.cardMode || 'en-cn';
    const copy = CARD_UI_COPY[cardMode] || CARD_UI_COPY['en-cn'];
    const timeoutMs = memoryCheckSecToMs(state.timeoutSec);
    const secText = formatSecLabel(state.timeoutSec);
    const warnMs = Math.min(1200, Math.round(timeoutMs * 0.4));
    const sid = state.sessionId;
    const currentIndex = state.index;

    let cardPhase = 'recalling'; // 'recalling' | 'revealed' | 'timeout'
    let cardHandled = false;
    let remainingMs = timeoutMs;
    let lastTickAt = performance.now();

    app.root.innerHTML = `
      <div class="page quick-page mc-check-page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="quit" aria-label="退出检测">‹</button>
          <div class="topbar-title">记忆检测 ${currentIndex + 1} / ${state.queue.length}</div>
          <span class="mc-hard-pill" data-hard-badge>难词本 +${state.hardAddedCount}</span>
        </header>

        <div class="mc-timer-card">
          <div class="mc-timer-head">
            <div class="mc-timer-meta">
              <span class="mc-unit-pill">${esc(item.sourceBanks.join(' · '))}</span>
              <span class="mc-dir-pill">${esc(copy.badge)}</span>
            </div>
            <span class="mc-timer-secs" data-timer-label>${formatSeconds(remainingMs)}s</span>
          </div>
          <div class="mc-timer-track">
            <div class="mc-timer-fill" data-timer-fill style="width:100%"></div>
          </div>
        </div>

        <div class="qb-main mc-check-main">
          ${buildStemHtml(cardMode, display)}
          <div class="mc-status-slot" data-status-slot></div>
          <div class="qb-meaning-zone mc-meaning-zone" data-zone></div>
        </div>

        <div class="qb-actions mc-check-actions" data-actions></div>
      </div>
    `;

    const timerLabelEl = app.root.querySelector('[data-timer-label]');
    const timerFillEl = app.root.querySelector('[data-timer-fill]');
    const statusSlotEl = app.root.querySelector('[data-status-slot]');
    const zoneEl = app.root.querySelector('[data-zone]');
    const actionsEl = app.root.querySelector('[data-actions]');

    const speakCurrent = () => speak(display.word);
    app.root.querySelector('[data-speak]')?.addEventListener('click', speakCurrent);
    app.root.querySelector('[data-speak2]')?.addEventListener('click', speakCurrent);
    app.root.querySelector('[data-speak-audio]')?.addEventListener('click', speakCurrent);

    if (cardMode === 'audio' || (cardMode === 'en-cn' && settings.autoSpeakWord)) {
      speakCurrent();
    }

    function updateTimerUi() {
      const pct = Math.max(0, Math.min(100, (remainingMs / timeoutMs) * 100));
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

    function renderPhase() {
      if (cardPhase === 'recalling') {
        statusSlotEl.innerHTML = '';
        zoneEl.innerHTML = `
          <button class="cz-reveal mc-reveal-btn" type="button" data-action="reveal">
            ${esc(copy.revealBtn)}
          </button>
        `;
        actionsEl.innerHTML = `
          <button class="ghost-btn wide" type="button" data-action="giveup">没想起 · 直接进难词本</button>
        `;
        return;
      }

      if (cardPhase === 'revealed') {
        if (timerLabelEl) {
          timerLabelEl.textContent = '已暂停 · 请核对答案';
          timerLabelEl.classList.remove('warn', 'danger');
        }
        statusSlotEl.innerHTML = `<div class="mc-check-prompt">${esc(copy.prompt)}</div>`;
        zoneEl.innerHTML = buildAnswerCardHtml(cardMode, display);
        actionsEl.innerHTML = `
          <button class="cz-btn no mc-btn-unfamiliar" type="button" data-action="unfamiliar">不熟悉 · 进难词本</button>
          <button class="cz-btn yes mc-btn-familiar" type="button" data-action="familiar">对上了 · 下一个 →</button>
        `;
        return;
      }

      if (timerFillEl) {
        timerFillEl.style.width = '0%';
        timerFillEl.classList.remove('warn');
        timerFillEl.classList.add('danger');
      }
      if (timerLabelEl) {
        timerLabelEl.textContent = '0.0s · 已加入难词本';
        timerLabelEl.classList.remove('warn');
        timerLabelEl.classList.add('danger');
      }
      statusSlotEl.innerHTML = `
        <div class="mc-timeout-banner">⏱ 超过 ${esc(secText)} 秒未想起 · 已自动加入「难词本」</div>
      `;
      zoneEl.innerHTML = buildAnswerCardHtml(cardMode, display);
      actionsEl.innerHTML = `
        <button class="primary-btn wide" type="button" data-action="next-timeout">下一个 →</button>
      `;
    }

    function triggerTimeout(manualGiveup = false) {
      if (disposed || sid !== state.sessionId || cardPhase !== 'recalling') return;
      stopTimer();
      clearVisibilityHandler();
      remainingMs = 0;
      cardPhase = 'timeout';
      triggerRatingHaptic('unfamiliar');
      enqueueHardWord(item, 'timeout');
      renderPhase();
      if (cardMode === 'cn-en' && settings.autoSpeakWord) speakCurrent();
      if (manualGiveup && statusSlotEl) {
        statusSlotEl.innerHTML = `
          <div class="mc-timeout-banner">📕 已加入统一「难词本」，请先核对并记住</div>
        `;
      }
    }

    function revealAnswer() {
      if (disposed || sid !== state.sessionId || cardPhase !== 'recalling') return;
      stopTimer();
      clearVisibilityHandler();
      cardPhase = 'revealed';
      renderPhase();
      if (cardMode === 'cn-en' && settings.autoSpeakWord) speakCurrent();
    }

    function advanceWith(outcome) {
      if (disposed || sid !== state.sessionId || cardHandled) return;
      cardHandled = true;
      stopTimer();
      clearVisibilityHandler();
      stopPlaying();

      if (outcome === 'familiar') {
        triggerRatingHaptic('remember');
        state.records.push({
          item,
          display,
          outcome: 'familiar',
          addedToHard: false,
          alreadyInHard: false,
        });
      } else if (outcome === 'unfamiliar') {
        triggerRatingHaptic('unfamiliar');
        enqueueHardWord(item, 'unfamiliar');
      }

      state.index += 1;
      renderCard();
    }

    renderPhase();
    updateTimerUi();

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

    zoneEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-action="reveal"]')) {
        revealAnswer();
      } else if (e.target.closest('[data-speak-ans], [data-speak-ans2]')) {
        speakCurrent();
      }
    });

    actionsEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-action="giveup"]')) {
        triggerTimeout(true);
      } else if (e.target.closest('[data-action="familiar"]')) {
        advanceWith('familiar');
      } else if (e.target.closest('[data-action="unfamiliar"]')) {
        advanceWith('unfamiliar');
      } else if (e.target.closest('[data-action="next-timeout"]')) {
        advanceWith('next-timeout');
      }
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

    state.hardInfo = await getUnifiedHardBank();
    if (disposed) return;

    const summary = summarizeMemoryCheck(state.records);
    const totalHardBankWords = state.hardInfo?.track?.words?.length || 0;
    const hardBankId = state.hardInfo?.bank?.id || '';
    const secText = formatSecLabel(state.timeoutSec);
    const modeLabel = MEMORY_CHECK_MODE_META[state.mode].label;

    app.root.innerHTML = `
      <div class="page mc-check-page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="home" aria-label="返回首页">‹</button>
          <div class="topbar-title">检测完成</div>
          <div class="topbar-spacer"></div>
        </header>

        <div class="card mc-summary-hero">
          <div class="mc-summary-pct">${summary.strengthPercent}%</div>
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
            <button class="ghost-btn wide" type="button" data-action="quickbrush-hard">
              直接速刷「难词本」
            </button>
          ` : ''}
          <button class="ghost-btn wide" type="button" data-action="retest">重新选择单元再测</button>
          <button class="ghost-btn wide" type="button" data-action="home">返回首页</button>
        </div>
      </div>
    `;

    app.root.querySelector('[data-action="go-hard-bank"]')?.addEventListener('click', async () => {
      await app.setCurrentBankId(hardBankId);
      app.navigate('home');
    });
    app.root.querySelector('[data-action="quickbrush-hard"]')?.addEventListener('click', async () => {
      await app.setCurrentBankId(hardBankId);
      app.navigate('quickbrush');
    });
    app.root.querySelector('[data-action="retest"]')?.addEventListener('click', () => renderSetup());
    app.root.querySelectorAll('[data-action="home"]').forEach((el) => {
      el.addEventListener('click', () => app.navigate('home'));
    });
  }

  renderSetup();
}
