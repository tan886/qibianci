import {
  listBanks,
  getCurrentTrack,
  getTrackOverview,
  switchTrack,
  createPlan,
  resplitPlan,
  deleteBank,
  reorderBanks,
  resetBankProgress,
  removeShuffleTrack,
  isUnifiedHardBank,
  mergeBanksToNewBank,
  kvGet,
  kvSet,
  getMemoryCheckDraft,
} from '../data/db.js';
import { animateNumber, checkSvgHtml } from './motion.js';
import { isBankCompleted, bankCompleteHint } from '../core/stats.js';
import { calcUpcomingReviews, totalDueCount } from '../core/scheduler.js';
import { averagePartSize } from '../core/split.js';
import { now, getTimeOffset, formatOffset } from '../core/clock.js';
import { hasTrendData } from '../core/trend.js';
import { weekdayShort, monthDay, dateKey } from '../core/dates.js';
import { getTrendPair } from '../data/activity.js';
import { fillTrackFromDict } from '../data/dict.js';
import { esc, toast, openSheet, confirmDialog, formatRemaining } from './dom.js';
import { openSplitDialog } from './splitDialog.js';
import { mountLiquidTabBar } from './liquidGlass.js';
import { attachDragReorder } from './dragReorder.js';
import { maybeAutoCloudBackup } from '../platform/cloudBackup.js';
import { exportBankToTxt } from '../platform/bankExport.js';
import { triggerRatingHaptic } from '../platform/haptics.js';

let appRef = null;
const trendRangeByKind = { word: 7, sentence: 7 };
const trendSelectedByKind = { word: null, sentence: null };
const trendViewByKind = { word: null, sentence: null };
let tabController = null;
let pagerSwipeCtrl = null;
let pagerMotion = null;
let homeAutoBackupTimer = 0;
let activeHomeKind = 'word';
let latestHomePair = { word: null, sentence: null };
let homeSwitchSeq = 0;

async function collectDueBanks(banks, ts) {
  const entries = await Promise.all((banks || []).map(async (bank) => {
    const track = await getCurrentTrack(bank.id);
    const progress = track?.progress || {};
    const groups = calcUpcomingReviews(progress, ts);
    const dueGroups = groups.filter((g) => g.due);
    const dueCount = totalDueCount(progress, ts);
    return { bank, dueCount, dueGroups, firstDue: dueGroups[0] || null };
  }));
  const dueBanks = entries
    .filter((item) => item.dueCount > 0)
    .sort((a, b) => b.dueCount - a.dueCount);
  const totalDueAll = dueBanks.reduce((sum, item) => sum + item.dueCount, 0);
  return { totalDueAll, dueBanks };
}

async function buildHomeDataForKind(kind, shared) {
  const {
    allBanks,
    savedCurrentId,
    savedWordId,
    savedSentenceId,
    ts,
    trends,
    isActiveKind,
  } = shared;
  const banks = allBanks.filter((b) => (b.kind || 'word') === kind);
  if (!banks.length) return { banks: [], allBanks, kind, trends };
  const kindKey = `currentBankId:${kind}`;
  const rememberedId = kind === 'sentence' ? savedSentenceId : savedWordId;
  let bank = rememberedId ? banks.find((b) => b.id === rememberedId) : null;
  if (!bank) {
    bank = (isActiveKind ? banks.find((b) => b.id === savedCurrentId) : null) || banks[0];
  }
  const syncWrites = [];
  if (isActiveKind && savedCurrentId !== bank.id) syncWrites.push(appRef.setCurrentBankId(bank.id));
  if (rememberedId !== bank.id) syncWrites.push(kvSet(kindKey, bank.id));
  const [overview, current, dueSummary] = await Promise.all([
    getTrackOverview(bank.id),
    getCurrentTrack(bank.id),
    collectDueBanks(banks, ts),
    ...syncWrites,
  ]);
  const mode = overview.mode;
  const stats = (mode === 'rnd' ? overview.rnd : overview.seq) || overview.seq;
  const plan = mode === 'rnd' ? overview.rndPlan : overview.seqPlan;
  const progress = current?.progress || {};
  const groups = calcUpcomingReviews(progress, ts);
  const markedCount = (current?.words || []).filter((w) => progress[w.id]?.marked).length;
  const freeCount = (current?.words || []).filter((w) => {
    const p = progress[w.id];
    return p && Number(p.stage) >= 7 && p.firstStudyAt;
  }).length;
  return {
    banks,
    allBanks,
    kind,
    bank,
    overview,
    current,
    mode,
    stats,
    plan,
    progress,
    now: ts,
    trends,
    due: totalDueCount(progress, ts),
    totalDueAll: dueSummary.totalDueAll,
    dueBanks: dueSummary.dueBanks,
    groups,
    dueGroups: groups.filter((g) => g.due),
    markedCount,
    freeCount,
    hasProgress: Object.values(progress).some((p) => p && Number(p.stage) >= 2),
    mcDraft: kind === 'word' ? (shared.mcDraft || null) : null,
  };
}

async function loadHomePair() {
  const [allBanks, rawKind, savedCurrentId, savedWordId, savedSentenceId, rawMcDraft] = await Promise.all([
    listBanks(),
    kvGet('homeKind', 'word'),
    kvGet('currentBankId', ''),
    kvGet('currentBankId:word', ''),
    kvGet('currentBankId:sentence', ''),
    getMemoryCheckDraft().catch(() => null),
  ]);
  const mcDraft = rawMcDraft && Array.isArray(rawMcDraft.queue) && rawMcDraft.queue.length > 0 && rawMcDraft.index < rawMcDraft.queue.length
    ? rawMcDraft
    : null;
  const activeKind = rawKind === 'sentence' ? 'sentence' : 'word';
  const ts = now();
  const [wordTrends, sentenceTrends] = await Promise.all([
    getTrendPair(trendRangeByKind.word, ts),
    trendRangeByKind.sentence === trendRangeByKind.word
      ? Promise.resolve(null)
      : getTrendPair(trendRangeByKind.sentence, ts),
  ]);
  const sharedBase = { allBanks, savedCurrentId, savedWordId, savedSentenceId, ts, mcDraft };
  const [word, sentence] = await Promise.all([
    buildHomeDataForKind('word', {
      ...sharedBase,
      trends: wordTrends,
      isActiveKind: activeKind === 'word',
    }),
    buildHomeDataForKind('sentence', {
      ...sharedBase,
      trends: sentenceTrends || wordTrends,
      isActiveKind: activeKind === 'sentence',
    }),
  ]);
  return { kind: activeKind, word, sentence };
}

function statusChip(data) {
  if (!data.plan) return { text: '未分份', cls: '' };
  if (isBankCompleted(data.plan)) return { text: '已学完', cls: 'green' };
  if (data.hasProgress) return { text: '待继续', cls: 'indigo' };
  return { text: '未开始', cls: '' };
}

function dueBarText(data, unit = '词') {
  if (data.dueGroups.length) {
    const first = data.dueGroups[0];
    return {
      title: `${data.dueGroups.length} 份待复习`,
      sub: `第${first.part}份 · ${first.label} · ${first.count}${unit}${data.dueGroups.length > 1 ? ' 等' : ''}`,
      cta: '去复习 →',
      cls: 'amber',
    };
  }
  if (data.groups.length) {
    const next = data.groups.reduce((a, b) => (a.nextReviewAt <= b.nextReviewAt ? a : b));
    return {
      title: '暂无到期复习',
      sub: `第${next.part}份 · ${next.label} · ${formatRemaining(next.nextReviewAt - data.now)}后可开始`,
      cta: '提前复习 →',
      cls: 'amber',
    };
  }
  if (data.markedCount > 0) {
    return {
      title: '暂无到期复习',
      sub: `本单元难词本有 ${data.markedCount} ${unit} · 可直接查看或复习`,
      cta: '难词本 →',
      cls: 'amber',
    };
  }
  if (data.freeCount > 0) {
    return {
      title: '暂无到期复习',
      sub: `已有 ${data.freeCount} ${unit} 可自主复习`,
      cta: '更多复习 →',
      cls: 'amber',
    };
  }
  return {
    title: '暂无到期复习',
    sub: data.plan && data.hasProgress ? '记忆正在巩固中，明天再见' : '这份内容还没开始学',
    cta: '',
    cls: 'muted',
  };
}

function trendScale(buckets) {
  const max = Math.max(1, ...buckets.map((b) => b.total ?? (b.newCount + b.reviewCount)));
  return {
    max,
    ticks: [max, Math.round((max * 2) / 3), Math.round(max / 3), 0],
  };
}

function trendChartHtml(buckets, range, unit = '词', paneKind = 'word') {
  const { max, ticks } = trendScale(buckets);
  const todayKey = dateKey(now());
  const selectedVal = trendSelectedByKind[paneKind];
  const selected = selectedVal == null ? todayKey : selectedVal;
  const current = buckets.find((b) => b.date === selected) || null;
  const dense = range === 30;
  return `
    <div class="trend-chart-area ${dense ? 'dense' : ''}">
      <div class="trend-yaxis">
        ${ticks.map((t) => `<span>${t}</span>`).join('')}
      </div>
      <div class="trend-plot" data-trend-blank>
        <div class="trend-grid">
          <span></span><span></span><span></span><span></span>
        </div>
        <div class="trend-cols">
          ${buckets.map((b, i) => {
    const total = b.total ?? (b.newCount + b.reviewCount);
    const h = total ? Math.max(3, Math.round((total / max) * 106)) : 0;
    const isToday = b.date === todayKey;
    const isSelected = b.date === selected;
    const showValue = total > 0 && (!dense || isSelected);
    const label = range === 7
      ? (isToday ? '今天' : weekdayShort(b.ts))
      : (isToday ? '今天' : (i % 5 === 0 ? monthDay(b.ts) : ''));
    const edge = i < 2 ? 'edge-left' : (i >= buckets.length - 2 ? 'edge-right' : '');
    return `
            <button class="trend-col ${isSelected ? 'selected' : ''}" type="button" data-trend-day="${b.date}" aria-label="${b.date}">
              ${isSelected && current ? `
                <span class="trend-bubble ${edge}" style="bottom:${h + 20}px">
                  <b>${isToday ? '今天' : `${new Date(b.ts).getMonth() + 1}月${new Date(b.ts).getDate()}日`}</b>
                  <span>新学 ${b.newCount} ${unit} · 复习 ${b.reviewCount} 次 · 共 ${total}</span>
                </span>
              ` : ''}
              ${showValue ? `<span class="trend-value" style="bottom:${h + 3}px">${total}</span>` : ''}
              ${total > 0 ? `<span class="trend-bar" style="height:${h}px"></span>` : ''}
              <span class="trend-xlabel ${isToday ? 'today' : ''}">
                ${isToday ? '<i class="trend-caret">▼</i>' : ''}${label}
              </span>
            </button>
          `;
  }).join('')}
        </div>
      </div>
    </div>
  `;
}

function trendCardHtml(data, paneKind = 'word') {
  const pk = paneKind === 'sentence' ? 'sentence' : 'word';
  const activeKind = trendViewByKind[pk] || data.kind || pk;
  const range = trendRangeByKind[pk] || 7;
  const buckets = data.trends?.[activeKind] || [];
  const has = hasTrendData(buckets);
  const unit = activeKind === 'sentence' ? '句' : '词';
  return `
    <div class="card trend-card" data-trend-card>
      <div class="trend-head">
        <span class="trend-title">学习趋势</span>
        <div class="trend-head-tools">
          <div class="trend-tabs trend-kind-tabs">
            <button class="${activeKind === 'word' ? 'active' : ''}" type="button" data-trend-kind="word">单词</button>
            <button class="${activeKind === 'sentence' ? 'active' : ''}" type="button" data-trend-kind="sentence">句子</button>
          </div>
          <div class="trend-tabs">
            <button class="${range === 7 ? 'active' : ''}" type="button" data-trend="7">7天</button>
            <button class="${range === 30 ? 'active' : ''}" type="button" data-trend="30">30天</button>
          </div>
        </div>
      </div>
      ${has
        ? trendChartHtml(buckets, range, unit, pk)
        : `<div class="trend-empty">最近 ${range} 天还没有${unit === '句' ? '句子' : '单词'}学习记录</div>`}
    </div>
  `;
}

function tabbarHtml(kind) {
  return `
    <nav class="home-tabs coolapk-dock" data-home-tabs data-active-kind="${kind}" role="tablist" aria-label="学习模式切换">
      <div class="home-dock-glass" aria-hidden="true"></div>
      <div class="home-tab-lens-backdrop" data-lens-backdrop aria-hidden="true"></div>
      <canvas class="home-dock-canvas" data-dock-canvas aria-hidden="true"></canvas>
      <div class="home-tab-thumb" data-tab-thumb aria-hidden="true"></div>
      <button class="home-tab ${kind === 'word' ? 'active' : ''}" type="button" role="tab" aria-selected="${kind === 'word' ? 'true' : 'false'}" data-home-kind="word">
        <span class="home-tab-label">单词</span>
      </button>
      <button class="home-tab ${kind === 'sentence' ? 'active' : ''}" type="button" role="tab" aria-selected="${kind === 'sentence' ? 'true' : 'false'}" data-home-kind="sentence">
        <span class="home-tab-label">句子</span>
      </button>
    </nav>
  `;
}

function homeHtml(data) {
  const kind = data.kind || 'word';
  const sentence = kind === 'sentence';
  const unit = sentence ? '句' : '词';
  const bankWord = sentence ? '句库' : '词库';
  const itemName = sentence ? '句子' : '单词';
  const chip = statusChip(data);
  const total = data.stats.totalWords;
  const mastered = data.stats.masteredWords;
  const pct = data.stats.totalPercent;
  const plan = data.plan;
  const currentPart = plan ? Math.min(plan.currentPart, plan.partCount) : 0;
  const banner = getTimeOffset() !== 0
    ? `<div class="time-banner">时间偏移中：${formatOffset(getTimeOffset())}</div>`
    : '';

  const subtitle = !plan
    ? (total ? `共 ${total} ${unit} · 还没有学习计划` : `${bankWord}还是空的，先去导入${itemName}`)
    : isBankCompleted(plan)
      ? bankCompleteHint(data.stats)
      : `共 ${plan.partCount} 份 · 本份约 ${averagePartSize(total, plan.partCount)} ${unit}`;

  let mainLabel = '开始学习 →';
  if (!total) mainLabel = `${bankWord}为空`;
  else if (plan && isBankCompleted(plan)) mainLabel = '自主复习 →';
  else if (plan && data.hasProgress) mainLabel = '继续学习 →';

  const due = dueBarText(data, unit);
  const seqPct = data.overview.seq?.totalPercent ?? 0;
  const rndPct = data.overview.rnd ? data.overview.rnd.totalPercent : null;

  return `
      ${banner}
      <div class="home-head">
        <div class="home-title-row">
          <h1 class="home-title">七遍词</h1>
          <button class="icon-btn" type="button" data-action="settings" aria-label="设置">⚙</button>
        </div>
        <div class="bank-row">
          <button class="bank-picker" type="button" data-action="banks">
            <span class="bank-book">${sentence ? '💬' : '📖'}</span>
            <span class="bank-name">${esc(data.bank.name)}</span>
            <span class="chev">▾</span>
          </button>
          ${data.totalDueAll > 0 ? `<button class="due-badge" type="button" data-action="due-banks" aria-label="查看待复习${bankWord}（共 ${data.totalDueAll} ${unit}）">${data.totalDueAll}</button>` : ''}
          <button class="add-btn" type="button" data-action="import" aria-label="导入${bankWord}">+</button>
        </div>
      </div>

      <div class="card main-card">
        <div class="mc-head">
          <div class="mc-title-wrap">
            <span class="mc-title">${esc(data.bank.name)}</span>
            <span class="chip ${chip.cls}">${chip.text}</span>
          </div>
          <button class="mini-icon" type="button" data-action="plan" aria-label="学习计划设置">⚙</button>
        </div>
        <div class="mc-sub">${esc(subtitle)}</div>
        <div class="mc-quick">
          <button class="mini-chip" type="button" data-action="quickbrush">速刷</button>
          <button class="mini-chip" type="button" data-action="wordlist">${sentence ? '句表' : '词表'}</button>
          ${sentence ? '' : '<button class="mini-chip" type="button" data-action="selftest">自测</button>'}
          ${sentence ? '' : `<button class="mini-chip" type="button" data-action="memory-check">记忆检测${data.mcDraft ? ` <span class="mc-home-resume-tag">续 ${data.mcDraft.index}/${data.mcDraft.queue.length}</span>` : ''}</button>`}
        </div>
        <div class="mc-percent">${pct}%</div>
        <div class="mc-percent-label">掌握度</div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%"></div>
          <span class="progress-dot" style="left:${pct}%"></span>
          <span class="progress-text">${mastered} / ${total} ${unit}</span>
        </div>
        <div class="mc-foot">${plan ? `已掌握 ${mastered} ${unit} · 第 ${currentPart}/${plan.partCount} 份` : `已掌握 ${mastered} ${unit} · 尚未分份`}</div>
        <button class="primary-btn wide" type="button" data-action="main">${mainLabel}</button>
      </div>

      <button class="due-bar" type="button" data-action="due">
        <span class="due-icon">⏰</span>
        <span class="due-info">
          <span class="due-title">${due.title}</span>
          <span class="due-sub">${esc(due.sub)}</span>
        </span>
        ${due.cta ? `<span class="due-cta ${due.cls}">${due.cta}</span>` : ''}
      </button>

      <div class="track-row">
        <button class="track-card ${data.mode === 'seq' ? 'active' : ''}" type="button" data-track="seq">
          <span class="track-name">顺序轨</span>
          <span class="track-pct">${seqPct}%</span>
        </button>
        <button class="track-card ${data.mode === 'rnd' ? 'active' : ''}" type="button" data-track="rnd">
          <span class="track-name">乱序轨</span>
          <span class="track-pct">${rndPct == null ? '未创建' : `${rndPct}%`}</span>
        </button>
      </div>

      ${trendCardHtml(data, kind)}
  `;
}

function emptyHtml(kind) {
  const sentence = kind === 'sentence';
  const banner = getTimeOffset() !== 0
    ? `<div class="time-banner">时间偏移中：${formatOffset(getTimeOffset())}</div>`
    : '';
  return `
      ${banner}
      <div class="home-head">
        <div class="home-title-row">
          <h1 class="home-title">七遍词</h1>
          <button class="icon-btn" type="button" data-action="settings" aria-label="设置">⚙</button>
        </div>
      </div>
      <div class="empty-state">
        <div class="empty-emoji">${sentence ? '💬' : '📚'}</div>
        <div class="empty-title">还没有${sentence ? '句库' : '选择词库'}</div>
        <div class="empty-sub">${sentence ? '导入一个句库，开始七遍背句子' : '挑选一个词库，开始你的七遍学习之旅'}</div>
        <button class="primary-btn" type="button" data-action="import">导入${sentence ? '句库' : '词库'}</button>
      </div>
  `;
}

function renderHomePane(paneEl, data, { animateNum = false } = {}) {
  if (!paneEl || !data) return;
  if (!data.banks.length) {
    paneEl.innerHTML = emptyHtml(data.kind);
    paneEl.querySelector('[data-action="settings"]')?.addEventListener('click', () => appRef.navigate('settings'));
    paneEl.querySelector('[data-action="import"]')?.addEventListener('click', () => appRef.navigate('import'));
  } else {
    paneEl.innerHTML = homeHtml(data);
    const pctEl = paneEl.querySelector('.mc-percent');
    const pctTarget = Number(data.stats.totalPercent) || 0;
    if (animateNum) {
      animateNumber(pctEl, pctTarget, { suffix: '%', duration: 760 });
    } else if (pctEl) {
      pctEl.textContent = `${pctTarget}%`;
    }
    wireHome(paneEl, data);
  }
}

function setActivePaneClass(shellEl, kind) {
  if (!shellEl) return;
  shellEl.querySelectorAll('[data-home-pane]').forEach((pane) => {
    pane.classList.toggle('is-active', pane.dataset.homePane === kind);
  });
}

function clamp01(v) {
  return Math.max(0, Math.min(1, Number(v) || 0));
}

/** 临界阻尼页面滑动步进（严格限制在 [0, 1]，零过冲、零回弹晃动）。 */
export function stepCriticalPager({ value = 0, velocity = 0, target = 0, stiffness = 320 } = {}, dt = 1 / 60) {
  const clampedDt = Math.min(0.04, Math.max(0.001, Number(dt) || 1 / 60));
  const t = clamp01(target);
  const k = Math.max(100, Number(stiffness) || 320);
  const c = 2 * Math.sqrt(k);
  const substeps = Math.max(1, Math.ceil(clampedDt / (1 / 240)));
  const h = clampedDt / substeps;
  let x = clamp01(value);
  let v = Number(velocity) || 0;
  for (let i = 0; i < substeps; i += 1) {
    v += (-k * (x - t) - c * v) * h;
    x += v * h;
  }
  if (x <= 0 && v < 0) { x = 0; v = 0; }
  if (x >= 1 && v > 0) { x = 1; v = 0; }
  x = clamp01(x);
  const settled = Math.abs(t - x) < 0.0012 && Math.abs(v) < 0.01;
  return {
    value: settled ? t : x,
    velocity: settled ? 0 : v,
    settled,
  };
}

function applyPagerProgress(shellEl, progress) {
  const viewportEl = shellEl?.querySelector('[data-home-body]');
  const trackEl = shellEl?.querySelector('[data-home-pager-track]');
  if (!viewportEl || !trackEl) return;
  const p = clamp01(progress);
  trackEl.style.transform = `translate3d(${(-p * 50).toFixed(3)}%, 0, 0)`;
  const isSliding = Math.abs(p - Math.round(p)) > 0.002;
  viewportEl.classList.toggle('is-sliding', isSliding);
}

function createHomePagerMotion(shellEl, initialKind = 'word') {
  const state = {
    value: initialKind === 'sentence' ? 1 : 0,
    velocity: 0,
    target: initialKind === 'sentence' ? 1 : 0,
    stiffness: 300,
  };
  let rafId = 0;
  let lastTs = 0;
  let disposed = false;

  const stop = () => {
    if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    rafId = 0;
  };

  const ensureLoop = () => {
    if (disposed || rafId) return;
    if (typeof requestAnimationFrame !== 'function') {
      const next = stepCriticalPager(state, 0.016);
      state.value = next.value;
      state.velocity = next.velocity;
      applyPagerProgress(shellEl, state.value);
      return;
    }
    lastTs = performance.now();
    const tick = (nowMs) => {
      rafId = 0;
      if (disposed) return;
      const dt = Math.min(0.04, Math.max(0.004, (nowMs - lastTs) / 1000));
      lastTs = nowMs;
      const next = stepCriticalPager(state, dt);
      state.value = next.value;
      state.velocity = next.velocity;
      applyPagerProgress(shellEl, state.value);
      if (!next.settled) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
  };

  return {
    syncFromDock(progress, view) {
      if (disposed) return;
      if (view?.externalScrub) {
        stop();
        const p = clamp01(progress);
        state.value = p;
        state.target = p;
        state.velocity = 0;
        applyPagerProgress(shellEl, p);
        return;
      }
      if (view?.down) {
        // 用户正在底栏按住/来回拖动玻璃：页面用临界阻尼柔顺追随，绝不瞬移或抖出边界
        state.target = clamp01(progress);
        state.stiffness = 420;
        ensureLoop();
        return;
      }
      // 松手或单击切换：完全忽略底栏玻璃的欠阻尼果冻回弹，页面只朝目标做一次稳顺滑动
      const target = view?.idx === 1 ? 1 : 0;
      state.target = target;
      state.stiffness = 300;
      if (Math.abs(state.value - target) < 0.0012 && Math.abs(state.velocity) < 0.01) {
        state.value = target;
        state.velocity = 0;
        applyPagerProgress(shellEl, target);
        stop();
        return;
      }
      ensureLoop();
    },
    snap(kind) {
      stop();
      const p = kind === 'sentence' ? 1 : 0;
      state.value = p;
      state.target = p;
      state.velocity = 0;
      applyPagerProgress(shellEl, p);
    },
    destroy() {
      disposed = true;
      stop();
    },
  };
}

function persistActiveKindSwitch(nextKind) {
  const seq = ++homeSwitchSeq;
  activeHomeKind = nextKind === 'sentence' ? 'sentence' : 'word';
  Promise.resolve().then(async () => {
    await kvSet('homeKind', activeHomeKind);
    if (seq !== homeSwitchSeq) return;
    const nextData = latestHomePair[activeHomeKind];
    if (nextData?.bank?.id) {
      await appRef?.setCurrentBankId(nextData.bank.id);
    } else {
      const all = await listBanks();
      const savedId = await kvGet(`currentBankId:${activeHomeKind}`, '');
      const target = (savedId ? all.find((b) => b.id === savedId && (b.kind || 'word') === activeHomeKind) : null)
        || all.find((b) => (b.kind || 'word') === activeHomeKind);
      if (target && seq === homeSwitchSeq) await appRef?.setCurrentBankId(target.id);
    }
  }).catch(() => {});
}

function attachHomePagerSwipe(viewportEl, shellEl) {
  if (!viewportEl) return null;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let startProgress = 0;
  let lastX = 0;
  let lastTs = 0;
  let velocity = 0; // progress / s
  let currentProgress = 0;
  let lock = null; // null | 'horizontal' | 'vertical'
  let scrubbing = false;

  const isEdgeStart = (clientX) => {
    const vw = (typeof window !== 'undefined' && window.innerWidth) || viewportEl.clientWidth || 360;
    return clientX < 24 || clientX > vw - 24;
  };

  const reset = () => {
    pointerId = null;
    lock = null;
    scrubbing = false;
    viewportEl.classList.remove('is-scrubbing');
  };

  const onPointerDown = (e) => {
    if (!tabController || e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.isPrimary === false) return;
    if (isEdgeStart(e.clientX)) return; // 左右边缘 24px 留给安卓系统侧滑返回手势
    if (e.target.closest?.('.sheet-backdrop, .trend-plot')) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    lastX = e.clientX;
    lastTs = performance.now();
    velocity = 0;
    startProgress = activeHomeKind === 'sentence' ? 1 : 0;
    currentProgress = startProgress;
    lock = null;
    scrubbing = false;
  };

  const onPointerMove = (e) => {
    if (pointerId == null || e.pointerId !== pointerId || !tabController) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!lock) {
      if (Math.hypot(dx, dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.25) {
        lock = 'horizontal';
        scrubbing = true;
        viewportEl.classList.add('is-scrubbing', 'is-sliding');
        tabController.beginExternalScrub();
      } else {
        lock = 'vertical';
        return;
      }
    }

    if (lock !== 'horizontal') return;
    e.preventDefault();

    const width = Math.max(220, viewportEl.clientWidth || 360);
    const nowMs = performance.now();
    const dt = Math.max(0.008, (nowMs - lastTs) / 1000);
    const rawProgress = startProgress - dx / width;
    // 超界边缘增加柔和橡皮筋阻尼
    let damped = rawProgress;
    if (rawProgress < 0) damped = rawProgress * 0.25;
    else if (rawProgress > 1) damped = 1 + (rawProgress - 1) * 0.25;
    velocity = Math.max(-6, Math.min(6, (rawProgress - currentProgress) / dt));
    currentProgress = Math.max(-0.14, Math.min(1.14, damped));
    lastX = e.clientX;
    lastTs = nowMs;

    tabController.updateExternalScrub(currentProgress);
    applyPagerProgress(shellEl, currentProgress);
  };

  const finish = (cancelled = false) => {
    if (pointerId == null) return;
    const wasScrubbing = scrubbing;
    const finalProgress = currentProgress;
    const finalVel = velocity;
    reset();
    if (!wasScrubbing || !tabController) return;

    if (cancelled) {
      tabController.commitExternalScrub(activeHomeKind, 0);
      return;
    }

    const projected = finalProgress + finalVel * 0.12;
    const nextKind = projected >= 0.5 ? 'sentence' : 'word';
    const changed = tabController.commitExternalScrub(nextKind, finalVel);
    if (changed) {
      setActivePaneClass(shellEl, nextKind);
      triggerRatingHaptic('fuzzy').catch(() => {});
      persistActiveKindSwitch(nextKind);
    }
  };

  const onPointerUp = (e) => {
    if (pointerId != null && e.pointerId !== pointerId) return;
    finish(false);
  };
  const onPointerCancel = (e) => {
    if (pointerId != null && e.pointerId !== pointerId) return;
    finish(true);
  };

  viewportEl.addEventListener('pointerdown', onPointerDown);
  viewportEl.addEventListener('pointermove', onPointerMove, { passive: false });
  viewportEl.addEventListener('pointerup', onPointerUp);
  viewportEl.addEventListener('pointercancel', onPointerCancel);

  return {
    destroy() {
      reset();
      viewportEl.removeEventListener('pointerdown', onPointerDown);
      viewportEl.removeEventListener('pointermove', onPointerMove);
      viewportEl.removeEventListener('pointerup', onPointerUp);
      viewportEl.removeEventListener('pointercancel', onPointerCancel);
    },
  };
}

export async function renderHome(app) {
  appRef = app;
  let pair;
  try {
    pair = await loadHomePair();
  } catch (err) {
    app.root.innerHTML = `<div class="page"><div class="empty-state"><div class="empty-title">读取失败</div><div class="empty-sub">${esc(err.message || '')}</div></div></div>`;
    return;
  }

  latestHomePair = { word: pair.word, sentence: pair.sentence };
  activeHomeKind = pair.kind;

  let shellEl = app.root.querySelector('[data-home-shell]');
  let isFreshShell = false;
  if (!shellEl) {
    isFreshShell = true;
    app.root.innerHTML = `
      <div class="page home-page has-tabbar" data-home-shell>
        <div class="home-body home-pager-viewport" data-home-body>
          <div class="home-pager-track" data-home-pager-track>
            <section class="home-pane" data-home-pane="word"></section>
            <section class="home-pane" data-home-pane="sentence"></section>
          </div>
        </div>
        ${tabbarHtml(pair.kind)}
      </div>
    `;
    shellEl = app.root.querySelector('[data-home-shell]');
  }

  const navEl = shellEl.querySelector('[data-home-tabs]');
  if (!tabController && navEl) {
    if (!pagerMotion) {
      pagerMotion = createHomePagerMotion(shellEl, pair.kind);
    }
    tabController = mountLiquidTabBar(navEl, {
      kind: pair.kind,
      onProgress: (progress, view) => {
        pagerMotion?.syncFromDock(progress, view);
      },
      onSwitch: (nextKind) => {
        setActivePaneClass(shellEl, nextKind);
        persistActiveKindSwitch(nextKind);
      },
    });
  } else {
    if (!pagerMotion) {
      pagerMotion = createHomePagerMotion(shellEl, pair.kind);
    }
    tabController?.setKind(pair.kind, { animate: false });
  }

  const wordPane = shellEl.querySelector('[data-home-pane="word"]');
  const sentencePane = shellEl.querySelector('[data-home-pane="sentence"]');
  renderHomePane(wordPane, pair.word, { animateNum: isFreshShell && pair.kind === 'word' });
  renderHomePane(sentencePane, pair.sentence, { animateNum: isFreshShell && pair.kind === 'sentence' });
  setActivePaneClass(shellEl, pair.kind);
  pagerMotion.snap(pair.kind);

  if (!pagerSwipeCtrl) {
    pagerSwipeCtrl = attachHomePagerSwipe(shellEl.querySelector('[data-home-body]'), shellEl);
  }

  app.setCleanup(() => {
    if (homeAutoBackupTimer) {
      clearTimeout(homeAutoBackupTimer);
      homeAutoBackupTimer = 0;
    }
    pagerSwipeCtrl?.destroy?.();
    pagerSwipeCtrl = null;
    pagerMotion?.destroy?.();
    pagerMotion = null;
    tabController?.destroy?.();
    tabController = null;
  });

  if (homeAutoBackupTimer) clearTimeout(homeAutoBackupTimer);
  homeAutoBackupTimer = setTimeout(() => {
    homeAutoBackupTimer = 0;
    maybeAutoCloudBackup({ reason: 'home' }).catch(() => {});
  }, 5000);
}

function wireHome(bodyEl, data) {
  const app = appRef;
  const $ = (sel) => bodyEl.querySelector(sel);

  $('[data-action="settings"]')?.addEventListener('click', () => app.navigate('settings'));
  $('[data-action="import"]')?.addEventListener('click', () => app.navigate('import'));
  $('[data-action="banks"]')?.addEventListener('click', () => openBankSwitcher(data));
  $('[data-action="due-banks"]')?.addEventListener('click', () => openDueBanksSheet(data));
  $('[data-action="main"]')?.addEventListener('click', () => handleMain(data));
  $('[data-action="plan"]')?.addEventListener('click', () => openPlanSheet(data));
  $('[data-action="quickbrush"]')?.addEventListener('click', () => app.navigate('quickbrush'));
  $('[data-action="wordlist"]')?.addEventListener('click', () => app.navigate('wordlist'));
  $('[data-action="selftest"]')?.addEventListener('click', () => app.navigate('self-test'));
  $('[data-action="memory-check"]')?.addEventListener('click', () => app.navigate('memory-check'));
  $('[data-action="due"]')?.addEventListener('click', () => {
    if (!data.groups.length && !data.markedCount && !data.freeCount) {
      toast('还没有需要复习的词或难词');
      return;
    }
    app.navigate('review-list');
  });

  bodyEl.querySelectorAll('[data-track]').forEach((el) => {
    el.addEventListener('click', () => handleTrack(data, el.dataset.track));
  });

  wireTrend(bodyEl, data, data.kind || 'word');
}

function wireTrend(paneEl, data, paneKind = 'word') {
  const pk = paneKind === 'sentence' ? 'sentence' : 'word';
  const renderCard = () => {
    const card = paneEl.querySelector('[data-trend-card]');
    if (!card) return;
    card.outerHTML = trendCardHtml(data, pk);
    wireTrend(paneEl, data, pk);
  };

  paneEl.querySelectorAll('[data-trend-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.trendKind === 'sentence' ? 'sentence' : 'word';
      if (next === (trendViewByKind[pk] || data.kind || pk)) return;
      trendViewByKind[pk] = next;
      trendSelectedByKind[pk] = null;
      renderCard();
    });
  });

  paneEl.querySelectorAll('[data-trend]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = Number(btn.dataset.trend) === 30 ? 30 : 7;
      if (next === (trendRangeByKind[pk] || 7)) return;
      trendRangeByKind[pk] = next;
      trendSelectedByKind[pk] = null;
      data.trends = await getTrendPair(next, now());
      renderCard();
    });
  });

  paneEl.querySelectorAll('[data-trend-day]').forEach((col) => {
    col.addEventListener('click', (e) => {
      e.stopPropagation();
      const day = col.dataset.trendDay;
      const sel = trendSelectedByKind[pk];
      const currentSelected = sel == null ? dateKey(now()) : sel;
      trendSelectedByKind[pk] = currentSelected === day ? '' : day;
      renderCard();
    });
  });

  paneEl.querySelector('[data-trend-card]')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-trend-day]') || e.target.closest('[data-trend]') || e.target.closest('[data-trend-kind]')) return;
    const sel = trendSelectedByKind[pk];
    const currentSelected = sel == null ? dateKey(now()) : sel;
    if (!currentSelected) return;
    trendSelectedByKind[pk] = '';
    renderCard();
  });
}

async function handleMain(data) {
  const app = appRef;
  const sentence = (data.kind || 'word') === 'sentence';
  const unit = sentence ? '句' : '词';
  const itemName = sentence ? '句子' : '单词';
  if (!data.stats.totalWords) {
    toast(`${sentence ? '句库' : '词库'}还是空的，可直接添加${itemName}或删除`);
    app.navigate('wordlist');
    return;
  }
  if (!data.plan) {
    await openSplitDialog({
      bank: data.bank,
      total: data.stats.totalWords,
      words: data.current?.words || [],
      sentence,
      title: '分几份？',
      subtitle: `共 ${data.stats.totalWords} 个${itemName}待学，你想分成几份？`,
      confirmText: '开始学习',
      unit,
      perPart: sentence ? 15 : 60,
      onConfirm: async ({ partCount, mode }) => {
        const { plan } = await createPlan(data.bank.id, { partCount, mode });
        toast(`已分为 ${plan.partCount} 份`);
        app.navigate('study');
      },
    });
    return;
  }
  if (isBankCompleted(data.plan)) {
    await openFreeReviewPicker(data);
    return;
  }
  app.navigate('study');
}

function openFreeReviewPicker(data) {
  const app = appRef;
  const track = data.current;
  const counts = new Map();
  for (const w of track?.words || []) {
    const p = track.progress[w.id];
    if (!p || Number(p.stage) < 7 || !p.firstStudyAt) continue;
    const part = Number(w.part) || 0;
    counts.set(part, (counts.get(part) || 0) + 1);
  }
  const parts = Array.from(counts.entries())
    .map(([part, count]) => ({ part, count }))
    .sort((a, b) => a.part - b.part);
  if (!parts.length) {
    toast(`还没有学满七遍的${(data.kind || 'word') === 'sentence' ? '句子' : '单词'}`);
    return;
  }
  const body = document.createElement('div');
  body.innerHTML = parts.map((p) => `
    <button class="action-row" type="button" data-part="${p.part}">
      <span>第 ${p.part} 份 · ${p.count} ${(data.kind || 'word') === 'sentence' ? '句' : '词'}</span>
      <span class="chev">›</span>
    </button>
  `).join('');
  const sheet = openSheet({
    title: '自主复习',
    subtitle: '选择一份开始巩固',
    body,
  });
  body.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-part]');
    if (!btn) return;
    sheet.close();
    app.navigate(`review-session?free=1&part=${btn.dataset.part}`);
  });
}

async function handleTrack(data, mode) {
  const app = appRef;
  if (mode === data.mode) return;
  try {
    const res = await switchTrack(data.bank.id, mode);
    if (mode === 'rnd') toast(res.created ? '已创建并切到乱序轨' : '已切到乱序轨');
    else toast('已切回顺序轨');
    await app.refresh();
  } catch (err) {
    toast(err.message || '切换失败');
  }
}

async function openDueBanksSheet(data) {
  const app = appRef;
  const sentence = (data.kind || 'word') === 'sentence';
  const unit = sentence ? '句' : '词';
  const bankWord = sentence ? '句库' : '词库';
  const dueBanks = data.dueBanks || [];
  if (!dueBanks.length) {
    toast(`暂无待复习的${bankWord}`);
    return;
  }

  const body = document.createElement('div');
  body.className = 'bank-list due-bank-list';
  body.innerHTML = dueBanks.map(({ bank, dueCount, dueGroups, firstDue }) => {
    const isCurrent = bank.id === data.bank.id;
    const partHint = firstDue
      ? `第 ${firstDue.part} 份 · ${firstDue.label}${dueGroups.length > 1 ? ` 等 ${dueGroups.length} 份` : ''}`
      : '';
    return `
      <div class="bank-item-row due-bank-row ${isCurrent ? 'is-current' : ''}">
        <button class="bank-item" type="button" data-due-switch="${bank.id}">
          <span class="bank-item-main">
            <span class="bank-item-name">${esc(bank.name)}${isCurrent ? ' <span class="tiny-tag">当前</span>' : ''}</span>
            <span class="bank-item-sub amber">${dueCount} ${unit}待复习${partHint ? ` · ${esc(partHint)}` : ''}</span>
          </span>
        </button>
        <button class="pill-btn amber due-go-btn" type="button" data-due-go-review="${bank.id}">去复习 →</button>
      </div>
    `;
  }).join('');

  const sheet = openSheet({
    title: `待复习${bankWord}`,
    subtitle: `共 ${dueBanks.length} 个${bankWord} · ${data.totalDueAll} ${unit}待复习，点击直接切换`,
    body,
    footer: '<button class="ghost-btn wide" type="button" data-cancel>关闭</button>',
  });

  body.addEventListener('click', async (e) => {
    const goBtn = e.target.closest('[data-due-go-review]');
    if (goBtn) {
      e.stopPropagation();
      await app.setCurrentBankId(goBtn.dataset.dueGoReview);
      sheet.close();
      app.navigate('review-list');
      return;
    }
    const switchBtn = e.target.closest('[data-due-switch]');
    if (!switchBtn) return;
    await app.setCurrentBankId(switchBtn.dataset.dueSwitch);
    sheet.close();
    await app.refresh();
  });
  sheet.footer.querySelector('[data-cancel]')?.addEventListener('click', () => sheet.close());
}

async function openBankSwitcher(data) {
  const app = appRef;
  const sentence = (data.kind || 'word') === 'sentence';
  const unit = sentence ? '句' : '词';
  const bankWord = sentence ? '句库' : '词库';
  const rows = await Promise.all(data.banks.map(async (bank) => {
    const track = await getCurrentTrack(bank.id);
    const count = track?.words?.length || 0;
    const due = track ? totalDueCount(track.progress) : 0;
    return { bank, count, due };
  }));

  const wrap = document.createElement('div');
  wrap.className = 'bank-switcher-wrap';
  const listEl = document.createElement('div');
  listEl.className = 'bank-list';
  const statusEl = document.createElement('div');
  statusEl.className = 'drag-status-bar';
  statusEl.hidden = true;
  wrap.appendChild(listEl);
  wrap.appendChild(statusEl);

  const canReorder = rows.length >= 2;
  const renderRows = () => {
    listEl.innerHTML = rows.map(({ bank, count, due }) => {
      const subText = count === 0
        ? `空${bankWord}（0 ${unit}）`
        : due
          ? `${count} ${unit} · ${due} ${unit}待复习`
          : `${count} ${unit} · 暂无待复习`;
      return `
        <div class="bank-item-row" data-drag-item data-drag-id="${bank.id}">
          <button class="bank-item ${bank.id === data.bank.id ? 'current' : ''}" type="button" data-bank="${bank.id}">
            <span class="bank-item-main">
              <span class="bank-item-name">${esc(bank.name)}${isUnifiedHardBank(bank) ? ' <span class="tiny-tag">难词汇总</span>' : ''}</span>
              <span class="bank-item-sub ${due ? 'amber' : ''}">${subText}</span>
            </span>
            ${bank.id === data.bank.id ? '<span class="check">✓</span>' : ''}
          </button>
          <button class="bank-export-btn" type="button" data-export-bank="${bank.id}" ${count === 0 ? 'disabled' : ''} aria-label="导出${esc(bank.name)}">导出</button>
          <button class="bank-del-btn" type="button" data-delete-bank="${bank.id}" aria-label="删除${esc(bank.name)}">删除</button>
        </div>
      `;
    }).join('');
  };
  renderRows();

  let dragCtrl = null;
  const sheet = openSheet({
    title: `切换${bankWord}`,
    subtitle: canReorder ? '长按任意词库卡片即可上下拖动排序' : '',
    body: wrap,
    footer: canReorder
      ? `<button class="btn-primary" type="button" data-merge>合并${bankWord}</button><button class="btn-ghost" type="button" data-cancel>取消</button>`
      : '<button class="ghost-btn wide" type="button" data-cancel>取消</button>',
    onClose: () => {
      dragCtrl?.destroy();
      dragCtrl = null;
    },
  });

  if (canReorder) {
    dragCtrl = attachDragReorder({
      listEl,
      scrollEl: sheet.content,
      statusEl,
      handleSelector: null,
      longPressMs: 260,
      excludeSelector: '[data-delete-bank], [data-export-bank]',
      onCommit: async (orderedIds) => {
        const res = await reorderBanks(orderedIds, data.kind || 'word');
        const rowMap = new Map(rows.map((r) => [r.bank.id, r]));
        const nextRows = res.banks.map((b) => {
          const existing = rowMap.get(b.id);
          return existing ? { ...existing, bank: b } : null;
        }).filter(Boolean);
        if (nextRows.length === rows.length) {
          rows.splice(0, rows.length, ...nextRows);
          data.banks = rows.map((r) => r.bank);
        }
        toast('顺序已更新');
      },
      onCancel: ({ reason }) => {
        if (reason === 'outside') toast('已回弹到原位，顺序未变化');
      },
    });
  }

  listEl.addEventListener('click', async (e) => {
    if (dragCtrl?.wasRecentlyDragging() || dragCtrl?.isDragging()) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const exportBtn = e.target.closest('[data-export-bank]');
    if (exportBtn) {
      e.stopPropagation();
      if (exportBtn.disabled) return;
      const targetId = exportBtn.dataset.exportBank;
      exportBtn.disabled = true;
      try {
        const res = await exportBankToTxt(targetId);
        toast(`已导出 ${res.fileName}（${res.count} ${unit}）`);
      } catch (err) {
        toast(err?.message || '导出失败');
      } finally {
        exportBtn.disabled = false;
      }
      return;
    }
    const delBtn = e.target.closest('[data-delete-bank]');
    if (delBtn) {
      e.stopPropagation();
      const targetBank = data.banks.find((b) => b.id === delBtn.dataset.deleteBank);
      if (!targetBank) return;
      const ok = await confirmDialog({
        title: `删除${bankWord}？`,
        message: `「${targetBank.name}」的两条轨道和全部进度都会被删除。`,
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      await deleteBank(targetBank.id);
      if (targetBank.id === data.bank.id) {
        await app.setCurrentBankId('');
      }
      sheet.close();
      toast(`已删除「${targetBank.name}」`);
      await app.refresh();
      return;
    }
    const el = e.target.closest('[data-bank]');
    if (!el) return;
    await app.setCurrentBankId(el.dataset.bank);
    sheet.close();
    await app.refresh();
  });
  sheet.footer.querySelector('[data-cancel]').addEventListener('click', () => sheet.close());
  sheet.footer.querySelector('[data-merge]')?.addEventListener('click', () => {
    sheet.close();
    openMergeBanksSheet(data);
  });
}

async function openMergeBanksSheet(data) {
  const app = appRef;
  const sentence = (data.kind || 'word') === 'sentence';
  const bankWord = sentence ? '句库' : '词库';
  const unit = sentence ? '句' : '词';

  const bankInfos = await Promise.all(data.banks.map(async (bank) => {
    const track = await getCurrentTrack(bank.id);
    return { bank, count: track?.words?.length || 0 };
  }));

  const selected = new Set(data.banks.slice(0, 2).map((b) => b.id));
  const body = document.createElement('div');
  body.className = 'merge-sheet-body';

  const defaultName = () => {
    const picked = bankInfos.filter((x) => selected.has(x.bank.id)).map((x) => x.bank.name);
    if (picked.length === 2) return `${picked[0]} + ${picked[1]}`;
    return `合并${bankWord}（${picked.length}合1）`;
  };

  let nameTouched = false;
  body.innerHTML = `
    <label class="field-label">新${bankWord}名称</label>
    <input class="text-input merge-name-input" type="text" value="${esc(defaultName())}" placeholder="输入合并后的新${bankWord}名称" />
    <div class="merge-sub-tip">原${bankWord}与原学习进度会完整保留，可后续自行删除或保留。</div>
    <div class="mc-unit-list merge-bank-list">
      ${bankInfos.map(({ bank, count }) => {
        const checked = selected.has(bank.id);
        return `
          <button class="mc-unit-item ${checked ? 'selected' : ''}" type="button" data-merge-bank="${esc(bank.id)}">
            <span class="mc-unit-check">${checked ? checkSvgHtml() : ''}</span>
            <span class="mc-unit-name">${esc(bank.name)}${isUnifiedHardBank(bank) ? '（难词本）' : ''}</span>
            <span class="mc-unit-count">${count} ${unit}</span>
          </button>
        `;
      }).join('')}
    </div>
  `;

  const sheet = openSheet({
    title: `合并多个${bankWord}`,
    subtitle: '选择至少 2 个，自动去重生成全新词表',
    body,
    footer: `
      <button class="btn-ghost" type="button" data-cancel>取消</button>
      <button class="btn-primary" type="button" data-confirm-merge>生成新${bankWord}</button>
    `,
  });

  const nameInput = body.querySelector('.merge-name-input');
  nameInput?.addEventListener('input', () => { nameTouched = true; });

  body.querySelectorAll('[data-merge-bank]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.mergeBank;
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      const on = selected.has(id);
      btn.classList.toggle('selected', on);
      btn.querySelector('.mc-unit-check').innerHTML = on ? checkSvgHtml() : '';
      if (!nameTouched && nameInput) nameInput.value = defaultName();
    });
  });

  sheet.footer.querySelector('[data-cancel]')?.addEventListener('click', () => sheet.close());
  sheet.footer.querySelector('[data-confirm-merge]')?.addEventListener('click', async (e) => {
    const ids = [...selected];
    const targetName = String(nameInput?.value || '').trim();
    const confirmBtn = e.currentTarget;
    if (ids.length < 2) {
      toast(`请至少选择 2 个${bankWord}`);
      return;
    }
    if (!targetName) {
      toast(`请输入新${bankWord}名称`);
      return;
    }
    confirmBtn.disabled = true;
    try {
      const res = await mergeBanksToNewBank(ids, targetName);
      await app.setCurrentBankId(res.bank.id);
      sheet.close();
      toast(`已生成「${res.bank.name}」（${res.totalWords} ${unit}${res.duplicateCount ? `，去重 ${res.duplicateCount}` : ''}）`);
      await app.refresh();
    } catch (err) {
      confirmBtn.disabled = false;
      toast(err?.message || '合并失败');
    }
  });
}

async function openPlanSheet(data) {
  const app = appRef;
  const plan = data.plan;
  const sentence = (data.kind || 'word') === 'sentence';
  const unit = sentence ? '句' : '词';
  const bankWord = sentence ? '句库' : '词库';
  const itemName = sentence ? '句子' : '单词';
  const totalWords = data.stats?.totalWords || 0;
  const statusText = totalWords === 0
    ? `空${bankWord}（0 ${unit}）`
    : !plan
      ? `尚未分份 · 共 ${totalWords} ${unit}`
      : `第 ${Math.min(plan.currentPart, plan.partCount)}/${plan.partCount} 份 · 共 ${totalWords} ${unit}`;

  const body = document.createElement('div');
  body.innerHTML = `
    <div class="sheet-info">
      <div class="sheet-kv"><span>${bankWord}</span><b>${esc(data.bank.name)}</b></div>
      <div class="sheet-kv"><span>当前状态</span><b>${statusText}</b></div>
    </div>
    ${!plan && totalWords > 0
      ? '<button class="action-row" type="button" data-action="create-plan"><span>创建学习计划（选择份数）</span><span class="chev">›</span></button>'
      : ''}
    ${plan && !data.hasProgress && totalWords > 0
      ? '<button class="action-row" type="button" data-action="resplit"><span>重新分份</span><span class="chev">›</span></button>'
      : ''}
    ${plan && data.hasProgress
      ? '<div class="note-line">已有学习进度，重新分份将在后续版本提供。</div>'
      : ''}
    <button class="action-row" type="button" data-action="open-wordlist"><span>${totalWords === 0 ? `添加${itemName} / 查看${sentence ? '句表' : '词表'}` : `管理${sentence ? '句表' : '词表'}`}</span><span class="chev">›</span></button>
    ${totalWords > 0 ? `<button class="action-row" type="button" data-action="export-txt"><span>导出本${bankWord}（TXT）</span><span class="chev">›</span></button>` : ''}
    ${!sentence && totalWords > 0 ? '<button class="action-row" type="button" data-action="fill-dict"><span>用词典补全音标和释义</span><span class="chev">›</span></button>' : ''}
    ${data.overview.hasShuffle ? '<button class="action-row" type="button" data-action="remove-rnd"><span>删除乱序轨</span><span class="chev">›</span></button>' : ''}
    ${totalWords > 0 ? '<button class="action-row danger" type="button" data-action="reset-progress"><span>清空学习记录</span><span class="chev">›</span></button>' : ''}
    <button class="action-row danger" type="button" data-action="delete"><span>删除${bankWord}</span><span class="chev">›</span></button>
  `;

  const sheet = openSheet({
    title: plan ? `本${bankWord}学习计划` : `本${bankWord}管理`,
    subtitle: plan?.bankName || data.bank.name,
    body,
  });

  body.querySelector('[data-action="create-plan"]')?.addEventListener('click', async () => {
    sheet.close();
    await handleMain(data);
  });

  body.querySelector('[data-action="open-wordlist"]')?.addEventListener('click', () => {
    sheet.close();
    app.navigate('wordlist');
  });

  body.querySelector('[data-action="export-txt"]')?.addEventListener('click', async () => {
    try {
      const res = await exportBankToTxt(data.bank.id);
      toast(`已导出 ${res.fileName}（${res.count} ${unit}）`);
    } catch (err) {
      toast(err?.message || '导出失败');
    }
  });

  body.querySelector('[data-action="resplit"]')?.addEventListener('click', async () => {
    sheet.close();
    await openSplitDialog({
      bank: data.bank,
      total: data.stats.totalWords,
      words: data.current?.words || [],
      sentence,
      title: '重新分份？',
      subtitle: `共 ${data.stats.totalWords} 个${itemName}，重新选择份数`,
      confirmText: '确认分份',
      unit,
      perPart: sentence ? 15 : 60,
      onConfirm: async ({ partCount, mode }) => {
        const { plan: next } = await resplitPlan(data.current.trackId, { partCount, mode });
        toast(`已重新分为 ${next.partCount} 份`);
        await app.refresh();
      },
    });
  });

  body.querySelector('[data-action="fill-dict"]')?.addEventListener('click', async () => {
    try {
      const n = await fillTrackFromDict(data.current.trackId);
      toast(n ? `已用词典补全 ${n} 个词` : '没有需要补全的词，或词典里没有这些词');
      sheet.close();
      await app.refresh();
    } catch (err) {
      toast(err.message || '补全失败');
    }
  });

  body.querySelector('[data-action="remove-rnd"]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '删除乱序轨？',
      message: '乱序轨的全部进度会被删除，顺序轨不受影响。',
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;
    await removeShuffleTrack(data.bank.id);
    sheet.close();
    toast('乱序轨已删除');
    await app.refresh();
  });

  body.querySelector('[data-action="reset-progress"]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: `清空「${data.bank.name}」的学习记录？`,
      message: '会清空顺序轨与乱序轨的全部学习进度、复习排期、本库难词标记与学习草稿，并恢复为 0% 未开始。词条本身会完整保留，其他词库与总难词本不受影响。',
      confirmText: '清空记录',
      danger: true,
    });
    if (!ok) return;
    await resetBankProgress(data.bank.id);
    sheet.close();
    toast('学习记录已清空');
    await app.refresh();
  });

  body.querySelector('[data-action="delete"]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: `删除${bankWord}？`,
      message: `「${data.bank.name}」的两条轨道和全部进度都会被删除。`,
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;
    await deleteBank(data.bank.id);
    await app.setCurrentBankId('');
    sheet.close();
    toast(`${bankWord}已删除`);
    await app.refresh();
  });
}
