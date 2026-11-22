import {
  listBanks,
  getCurrentTrack,
  getTrackOverview,
  switchTrack,
  createPlan,
  resplitPlan,
  deleteBank,
  removeShuffleTrack,
} from '../data/db.js';
import { isBankCompleted, bankCompleteHint } from '../core/stats.js';
import { calcUpcomingReviews, totalDueCount } from '../core/scheduler.js';
import { averagePartSize, defaultPartsSelection } from '../core/split.js';
import { now, getTimeOffset, formatOffset } from '../core/clock.js';
import { esc, toast, openSheet, confirmDialog, formatRemaining } from './dom.js';

let appRef = null;

async function loadHome() {
  const banks = await listBanks();
  if (!banks.length) return { banks: [] };
  const bankId = await appRef.getCurrentBankId();
  const bank = banks.find((b) => b.id === bankId) || banks[0];
  const overview = await getTrackOverview(bank.id);
  const current = await getCurrentTrack(bank.id);
  const mode = overview.mode;
  const stats = (mode === 'rnd' ? overview.rnd : overview.seq) || overview.seq;
  const plan = mode === 'rnd' ? overview.rndPlan : overview.seqPlan;
  const progress = current?.progress || {};
  const ts = now();
  const groups = calcUpcomingReviews(progress, ts);
  return {
    banks,
    bank,
    overview,
    current,
    mode,
    stats,
    plan,
    progress,
    now: ts,
    due: totalDueCount(progress, ts),
    groups,
    dueGroups: groups.filter((g) => g.due),
    hasProgress: Object.values(progress).some((p) => p && Number(p.stage) >= 2),
  };
}

function statusChip(data) {
  if (!data.plan) return { text: '未分份', cls: '' };
  if (isBankCompleted(data.plan)) return { text: '已学完', cls: 'green' };
  if (data.hasProgress) return { text: '待继续', cls: 'indigo' };
  return { text: '未开始', cls: '' };
}

function dueBarText(data) {
  if (data.dueGroups.length) {
    const first = data.dueGroups[0];
    return {
      title: `${data.dueGroups.length} 份待复习`,
      sub: `第${first.part}份 · ${first.label} · ${first.count}词${data.dueGroups.length > 1 ? ' 等' : ''}`,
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
  return {
    title: '暂无到期复习',
    sub: data.plan && data.hasProgress ? '记忆正在巩固中，明天再见' : '这份词本还没开始学',
    cta: '',
    cls: 'muted',
  };
}

function homeHtml(data) {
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
    ? (total ? `共 ${total} 词 · 还没有学习计划` : '词库还是空的，先去导入单词')
    : isBankCompleted(plan)
      ? bankCompleteHint(data.stats)
      : `共 ${plan.partCount} 份 · 本份约 ${averagePartSize(total, plan.partCount)} 词`;

  let mainLabel = '开始学习 →';
  if (!total) mainLabel = '词库为空';
  else if (plan && isBankCompleted(plan)) mainLabel = '自主复习 →';
  else if (plan && data.hasProgress) mainLabel = '继续学习 →';

  const due = dueBarText(data);
  const seqPct = data.overview.seq?.totalPercent ?? 0;
  const rndPct = data.overview.rnd ? data.overview.rnd.totalPercent : null;

  return `
    <div class="page home-page">
      ${banner}
      <div class="home-head">
        <div class="home-title-row">
          <h1 class="home-title">七遍词</h1>
          <button class="icon-btn" type="button" data-action="settings" aria-label="设置">⚙</button>
        </div>
        <div class="bank-row">
          <button class="bank-picker" type="button" data-action="banks">
            <span class="bank-book">📖</span>
            <span class="bank-name">${esc(data.bank.name)}</span>
            <span class="chev">▾</span>
          </button>
          ${data.due > 0 ? `<span class="due-badge">${data.due}</span>` : ''}
          <button class="add-btn" type="button" data-action="import" aria-label="导入词库">+</button>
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
        <div class="mc-percent">${pct}%</div>
        <div class="mc-percent-label">掌握度</div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%"></div>
          <span class="progress-dot" style="left:${pct}%"></span>
          <span class="progress-text">${mastered} / ${total} 词</span>
        </div>
        <div class="mc-foot">${plan ? `已掌握 ${mastered} 词 · 第 ${currentPart}/${plan.partCount} 份` : `已掌握 ${mastered} 词 · 尚未分份`}</div>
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
    </div>
  `;
}

function emptyHtml() {
  const banner = getTimeOffset() !== 0
    ? `<div class="time-banner">时间偏移中：${formatOffset(getTimeOffset())}</div>`
    : '';
  return `
    <div class="page home-page">
      ${banner}
      <div class="home-head">
        <div class="home-title-row">
          <h1 class="home-title">七遍词</h1>
          <button class="icon-btn" type="button" data-action="settings" aria-label="设置">⚙</button>
        </div>
      </div>
      <div class="empty-state">
        <div class="empty-emoji">📚</div>
        <div class="empty-title">还没有选择词库</div>
        <div class="empty-sub">挑选一个词库，开始你的七遍学习之旅</div>
        <button class="primary-btn" type="button" data-action="import">导入词库</button>
      </div>
    </div>
  `;
}

export async function renderHome(app) {
  appRef = app;
  let data;
  try {
    data = await loadHome();
  } catch (err) {
    app.root.innerHTML = `<div class="page"><div class="empty-state"><div class="empty-title">读取失败</div><div class="empty-sub">${esc(err.message || '')}</div></div></div>`;
    return;
  }

  if (!data.banks.length) {
    app.root.innerHTML = emptyHtml();
    app.root.querySelector('[data-action="settings"]').addEventListener('click', () => app.navigate('settings'));
    app.root.querySelector('[data-action="import"]').addEventListener('click', () => app.navigate('import'));
    return;
  }

  app.root.innerHTML = homeHtml(data);
  wireHome(data);
}

function wireHome(data) {
  const app = appRef;
  const $ = (sel) => app.root.querySelector(sel);

  $('[data-action="settings"]')?.addEventListener('click', () => app.navigate('settings'));
  $('[data-action="import"]')?.addEventListener('click', () => app.navigate('import'));
  $('[data-action="banks"]')?.addEventListener('click', () => openBankSwitcher(data));
  $('[data-action="main"]')?.addEventListener('click', () => handleMain(data));
  $('[data-action="plan"]')?.addEventListener('click', () => openPlanSheet(data));
  $('[data-action="due"]')?.addEventListener('click', () => {
    if (!data.groups.length) {
      toast('还没有需要复习的词');
      return;
    }
    app.navigate('review');
  });

  app.root.querySelectorAll('[data-track]').forEach((el) => {
    el.addEventListener('click', () => handleTrack(data, el.dataset.track));
  });
}

async function handleMain(data) {
  const app = appRef;
  if (!data.stats.totalWords) {
    toast('词库还是空的，先导入单词');
    return;
  }
  if (!data.plan) {
    await openSplitDialog({
      bank: data.bank,
      total: data.stats.totalWords,
      title: '分几份？',
      subtitle: `共 ${data.stats.totalWords} 个单词待学，你想分成几份？`,
      confirmText: '开始学习',
      onConfirm: async ({ partCount, mode }) => {
        const { plan } = await createPlan(data.bank.id, { partCount, mode });
        toast(`已分为 ${plan.partCount} 份`);
        app.navigate('study');
      },
    });
    return;
  }
  if (isBankCompleted(data.plan)) {
    toast('自主复习将在阶段 5 开放');
    return;
  }
  app.navigate('study');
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

async function openBankSwitcher(data) {
  const app = appRef;
  const rows = await Promise.all(data.banks.map(async (bank) => {
    const track = await getCurrentTrack(bank.id);
    return { bank, due: track ? totalDueCount(track.progress) : 0 };
  }));

  const body = document.createElement('div');
  body.className = 'bank-list';
  body.innerHTML = rows.map(({ bank, due }) => `
    <button class="bank-item ${bank.id === data.bank.id ? 'current' : ''}" type="button" data-bank="${bank.id}">
      <span class="bank-item-main">
        <span class="bank-item-name">${esc(bank.name)}</span>
        <span class="bank-item-sub ${due ? 'amber' : ''}">${due ? `${due} 词待复习` : '暂无待复习'}</span>
      </span>
      ${bank.id === data.bank.id ? '<span class="check">✓</span>' : ''}
    </button>
  `).join('');

  const sheet = openSheet({
    title: '切换词库',
    body,
    footer: '<button class="ghost-btn wide" type="button" data-cancel>取消</button>',
  });

  body.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-bank]');
    if (!el) return;
    await app.setCurrentBankId(el.dataset.bank);
    sheet.close();
    await app.refresh();
  });
  sheet.footer.querySelector('[data-cancel]').addEventListener('click', () => sheet.close());
}

async function openSplitDialog({ bank, total, title, subtitle, confirmText = '开始学习', onConfirm }) {
  const def = defaultPartsSelection(total);
  let parts = def.preset || def.custom || 1;
  let isPreset = !!def.preset;
  let sequential = false;

  const body = document.createElement('div');
  body.className = 'split-dialog';
  body.innerHTML = `
    <div class="preset-row">
      ${[10, 15, 20].map((n) => `
        <button class="preset-btn" type="button" data-preset="${n}" ${n > total ? 'disabled' : ''}>${n}</button>
      `).join('')}
    </div>
    <div class="custom-row">
      <span class="custom-label">自定义</span>
      <input class="custom-input" type="number" inputmode="numeric" min="1" max="${Math.max(1, total)}" value="${def.custom ?? ''}" placeholder="份数" />
      <button class="btn-small" type="button" data-apply>应用</button>
    </div>
    <div class="split-hint" data-hint></div>

    <button class="option-card" type="button" data-even>
      <span class="option-radio"></span>
      <span class="option-text"><b>均匀分配到每份</b><small>按原顺序轮询分发，每份数量相近</small></span>
    </button>

    <div class="switch-row">
      <span class="option-text"><b>不打乱单词顺序</b><small>从最前面开始，一段一段往后切</small></span>
      <label class="switch">
        <input type="checkbox" data-seq />
        <span class="switch-track"></span>
      </label>
    </div>
    <div class="split-note" data-seq-note hidden>已按原顺序切块分份 —— 上面的分配不再生效</div>
  `;

  const sheet = openSheet({
    title,
    subtitle,
    body,
    footer: `<button class="primary-btn wide" type="button" data-confirm>${esc(confirmText)}</button>`,
  });

  const hint = body.querySelector('[data-hint]');
  const customInput = body.querySelector('.custom-input');
  const evenCard = body.querySelector('[data-even]');
  const seqSwitch = body.querySelector('[data-seq]');
  const seqNote = body.querySelector('[data-seq-note]');
  const clamp = (n) => Math.max(1, Math.min(Math.max(1, total), Math.floor(Number(n) || 1)));

  const paint = () => {
    body.querySelectorAll('[data-preset]').forEach((btn) => {
      const n = Number(btn.dataset.preset);
      btn.classList.toggle('selected', isPreset && !sequential && n === parts);
    });
    evenCard.classList.toggle('selected', !sequential);
    seqSwitch.checked = sequential;
    seqNote.hidden = !sequential;
    hint.textContent = `分为 ${parts} 份，每份约 ${averagePartSize(total, parts)} 个单词`;
  };

  body.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      isPreset = true;
      parts = Number(btn.dataset.preset);
      customInput.value = '';
      paint();
    });
  });

  body.querySelector('[data-apply]').addEventListener('click', () => {
    parts = clamp(customInput.value);
    isPreset = false;
    customInput.value = parts;
    paint();
  });

  evenCard.addEventListener('click', () => {
    sequential = false;
    paint();
  });

  seqSwitch.addEventListener('change', () => {
    sequential = seqSwitch.checked;
    paint();
  });

  sheet.footer.querySelector('[data-confirm]').addEventListener('click', async () => {
    try {
      await onConfirm({ partCount: parts, mode: sequential ? 'sequential' : 'even' });
      sheet.close();
    } catch (err) {
      toast(err.message || '操作失败');
    }
  });

  paint();
}

async function openPlanSheet(data) {
  const app = appRef;
  if (!data.plan) {
    await handleMain(data);
    return;
  }

  const plan = data.plan;
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="sheet-info">
      <div class="sheet-kv"><span>词库</span><b>${esc(data.bank.name)}</b></div>
      <div class="sheet-kv"><span>学习计划</span><b>第 ${Math.min(plan.currentPart, plan.partCount)}/${plan.partCount} 份 · 共 ${data.stats.totalWords} 词</b></div>
    </div>
    ${data.hasProgress
      ? '<div class="note-line">已有学习进度，重新分份将在后续版本提供。</div>'
      : '<button class="action-row" type="button" data-action="resplit"><span>重新分份</span><span class="chev">›</span></button>'}
    ${data.overview.hasShuffle ? '<button class="action-row" type="button" data-action="remove-rnd"><span>删除乱序轨</span><span class="chev">›</span></button>' : ''}
    <button class="action-row danger" type="button" data-action="delete"><span>删除词库</span><span class="chev">›</span></button>
  `;

  const sheet = openSheet({
    title: '本词库学习计划',
    subtitle: plan.bankName || data.bank.name,
    body,
  });

  body.querySelector('[data-action="resplit"]')?.addEventListener('click', async () => {
    sheet.close();
    await openSplitDialog({
      bank: data.bank,
      total: data.stats.totalWords,
      title: '重新分份？',
      subtitle: `共 ${data.stats.totalWords} 个单词，重新选择份数`,
      confirmText: '确认分份',
      onConfirm: async ({ partCount, mode }) => {
        const { plan: next } = await resplitPlan(data.current.trackId, { partCount, mode });
        toast(`已重新分为 ${next.partCount} 份`);
        await app.refresh();
      },
    });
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

  body.querySelector('[data-action="delete"]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '删除词库？',
      message: `「${data.bank.name}」的两条轨道和全部进度都会被删除。`,
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;
    await deleteBank(data.bank.id);
    sheet.close();
    toast('词库已删除');
    await app.refresh();
  });
}
