import {
  listBanks,
  getCurrentTrack,
  getTrackOverview,
  createBankFromItems,
  createPlan,
  kvGet,
} from '../data/db.js';
import { calcUpcomingReviews } from '../core/scheduler.js';
import { now } from '../core/clock.js';
import { esc, toast, openSheet, formatRemaining } from './dom.js';
import { openSplitDialog } from './splitDialog.js';

function cardHtml(group, ts, due, unit = '词') {
  const percent = Math.min(100, Math.round((group.stage / 7) * 100));
  const sub = due
    ? `已完成前 ${group.stage} 遍 · 现在就可以复习`
    : `已完成前 ${group.stage} 遍 · ${formatRemaining(group.nextReviewAt - ts)}后可开始`;
  return `
    <div class="review-card">
      <div class="rc-head">
        <div class="rc-title">第 ${group.part} 份 · ${group.label}</div>
        <div class="rc-count">${group.count} ${unit}</div>
      </div>
      <div class="rc-sub">${esc(sub)}</div>
      <div class="thin-track"><div class="thin-fill" style="width:${percent}%"></div></div>
      <div class="rc-foot">
        <button class="pill-btn ${due ? 'primary' : 'amber'}" type="button" data-review="${group.part}" data-stage="${group.stage}" data-due="${due ? '1' : '0'}">
          ${due ? '去复习 →' : '提前复习'}
        </button>
      </div>
    </div>
  `;
}

function hardPanel(app, { bank, track, markedWords, sentence = false }) {
  let sort = 'markedAt';
  const unit = sentence ? '句' : '词';
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="sort-row">
      <button class="wl-tab active" type="button" data-sort="markedAt">标记时间倒序</button>
      <button class="wl-tab" type="button" data-sort="part">按份分开</button>
    </div>
    <div class="muted sort-note">标记时间倒序：最新标记的优先；按份分开：第 1 份 → 第 2 份，份内最新优先。</div>
    <button class="action-row" type="button" data-view-hard-list><span>查看本单元难词列表（${markedWords.length} ${unit}）</span><span class="chev">›</span></button>
  `;
  const sheet = openSheet({
    title: '难词本',
    subtitle: `${markedWords.length} 个标记${unit}`,
    body,
    footer: `
      <button class="ghost-btn" type="button" data-generate>${sentence ? '生成句本' : '生成词本'}</button>
      <button class="primary-btn" type="button" data-start>直接复习</button>
    `,
  });

  body.querySelectorAll('[data-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sort = btn.dataset.sort;
      body.querySelectorAll('[data-sort]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  body.querySelector('[data-view-hard-list]')?.addEventListener('click', () => {
    sheet.close();
    app.navigate('wordlist?tab=marked');
  });

  sheet.footer.querySelector('[data-start]').addEventListener('click', () => {
    sheet.close();
    app.navigate(`review-session?marked=1&sort=${sort}`);
  });

  sheet.footer.querySelector('[data-generate]').addEventListener('click', async () => {
    sheet.close();
    await openSplitDialog({
      bank,
      total: markedWords.length,
      words: markedWords,
      sentence,
      title: sentence ? '难句本组成句本' : '难词本组成词本',
      subtitle: `将难词本组成独立${sentence ? '句本' : '词本'}，从第 1 遍重新开始完整 7 遍复习`,
      confirmText: sentence ? '生成句本' : '生成词本',
      unit: sentence ? '句' : '词',
      perPart: sentence ? 15 : 60,
      onConfirm: async ({ partCount, mode }) => {
        const items = markedWords.map((w) => ({
          word: w.word,
          meaning: w.meaning,
          phonetic: w.phonetic,
          syllables: w.syllables,
        }));
        const name = `${sentence ? '难句本' : '难词本'}·${track.name || bank.name}`;
        const { bank: newBank } = await createBankFromItems(name, items, {
          sourceBankId: bank.id,
          kind: sentence ? 'sentence' : 'word',
        });
        await createPlan(newBank.id, { partCount, mode });
        await app.setCurrentBankId(newBank.id);
        toast(`已生成「${newBank.name}」`);
        app.navigate('hard-created');
      },
    });
  });
}

function freePanel(app, { freeParts, unit = '词' }) {
  const body = document.createElement('div');
  body.innerHTML = freeParts.map((p) => `
    <button class="action-row" type="button" data-part="${p.part}">
      <span>第 ${p.part} 份 · ${p.count} ${unit}</span>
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

export async function renderReviewList(app) {
  const banks = await listBanks();
  const bankId = await app.getCurrentBankId();
  const homeKind = (await kvGet('homeKind', 'word')) === 'sentence' ? 'sentence' : 'word';
  const bank = banks.find((b) => b.id === bankId && (b.kind || 'word') === homeKind)
    || banks.find((b) => (b.kind || 'word') === homeKind)
    || banks.find((b) => b.id === bankId);
  const sentence = (bank?.kind || 'word') === 'sentence';
  const unit = sentence ? '句' : '词';
  const itemName = sentence ? '句子' : '单词';

  if (!bank) {
    app.root.innerHTML = `
      <div class="page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="back">‹</button>
          <div class="topbar-title">复习</div>
          <div class="topbar-spacer"></div>
        </header>
        <div class="empty-state">
          <div class="empty-title">还没有${sentence ? '句库' : '词库'}</div>
          <div class="empty-sub">先去导入一个${sentence ? '句库' : '词库'}再来复习</div>
          <button class="primary-btn" type="button" data-action="back">返回首页</button>
        </div>
      </div>
    `;
    app.root.querySelectorAll('[data-action="back"]').forEach((el) => {
      el.addEventListener('click', () => app.navigate('home'));
    });
    return;
  }

  const overview = await getTrackOverview(bank.id);
  const current = await getCurrentTrack(bank.id);
  const mode = overview.mode;
  const plan = mode === 'rnd' ? overview.rndPlan : overview.seqPlan;
  const progress = current?.progress || {};
  const ts = now();
  const groups = calcUpcomingReviews(progress, ts);
  const dueGroups = groups.filter((g) => g.due);
  const waitingGroups = groups.filter((g) => !g.due);
  const dueWords = dueGroups.reduce((n, g) => n + g.count, 0);
  const hasStarted = Object.values(progress).some((p) => p && Number(p.stage) >= 2);

  const markedWords = (current?.words || [])
    .filter((w) => progress[w.id]?.marked)
    .sort((a, b) => (progress[b.id]?.markedAt || 0) - (progress[a.id]?.markedAt || 0));

  const freePartMap = new Map();
  for (const w of current?.words || []) {
    const p = progress[w.id];
    if (!p || Number(p.stage) < 7 || !p.firstStudyAt) continue;
    const part = Number(w.part) || 0;
    freePartMap.set(part, (freePartMap.get(part) || 0) + 1);
  }
  const freeParts = Array.from(freePartMap.entries())
    .map(([part, count]) => ({ part, count }))
    .sort((a, b) => a.part - b.part);
  const freeCount = freeParts.reduce((n, p) => n + p.count, 0);

  const summary = dueGroups.length
    ? `${dueGroups.length} 份待复习 · 共 ${dueWords} ${unit}`
    : waitingGroups.length
      ? '暂无到期 · 下面是要等的'
      : markedWords.length
        ? `本单元难词本有 ${markedWords.length} ${unit} · 可直接查看或复习`
        : '暂无到期复习';
  const autoOpenMore = !groups.length && (markedWords.length > 0 || freeCount > 0);

  let content = '';
  if (!plan || !hasStarted) {
    content = `
      <div class="empty-state small">
        <div class="empty-title">这份${sentence ? '句库' : '词本'}还没开始学</div>
        <div class="empty-sub">学完一份后，这里会出现要复习的${itemName}</div>
        <button class="primary-btn" type="button" data-action="back">返回首页</button>
      </div>
    `;
  } else if (!groups.length) {
    content = `
      <div class="empty-state small">
        <div class="empty-title">记忆正在巩固中，明天再见</div>
        <div class="empty-sub">当前没有到期的复习任务</div>
        <button class="primary-btn" type="button" data-action="back">返回首页</button>
      </div>
    `;
  } else {
    const dueHtml = dueGroups.length
      ? `<div class="section-title">选一份开始复习</div>${dueGroups.map((g) => cardHtml(g, ts, true, unit)).join('')}`
      : '';
    const waitHtml = waitingGroups.length
      ? `<div class="section-title">${dueGroups.length ? '下面是要等的' : '暂无到期 · 下面是要等的'}</div>${waitingGroups.map((g) => cardHtml(g, ts, false, unit)).join('')}`
      : '';
    content = dueHtml + waitHtml;
  }

  app.root.innerHTML = `
    <div class="page review-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">复习</div>
        <div class="topbar-spacer"></div>
      </header>

      <div class="review-head">
        <div class="review-summary">${summary}</div>
        <div class="review-bank">${esc(bank.name)}${mode === 'rnd' ? ' · 乱序轨' : ''}</div>
      </div>

      <div class="more-wrap">
        <button class="more-toggle" type="button" data-more>
          <span>更多复习方式</span>
          <span class="more-nums">难词本 ${markedWords.length} · 自主复习 ${freeCount}</span>
          <span class="chev" data-more-chev>${autoOpenMore ? '▴' : '▾'}</span>
        </button>
        <div class="more-panel" ${autoOpenMore ? '' : 'hidden'}>
          <button class="action-row" type="button" data-hard><span>难词本 · ${markedWords.length} ${unit}</span><span class="chev">›</span></button>
          <button class="action-row" type="button" data-free><span>自主复习 · ${freeCount} ${unit}</span><span class="chev">›</span></button>
        </div>
      </div>

      ${content}
    </div>
  `;

  app.root.querySelectorAll('[data-action="back"]').forEach((el) => {
    el.addEventListener('click', () => app.navigate('home'));
  });

  app.root.querySelectorAll('[data-review]').forEach((el) => {
    el.addEventListener('click', () => {
      const due = el.dataset.due === '1';
      app.navigate(`review-session?part=${el.dataset.review}&stage=${el.dataset.stage}${due ? '' : '&early=1'}`);
    });
  });

  const panel = app.root.querySelector('.more-panel');
  const chev = app.root.querySelector('[data-more-chev]');
  app.root.querySelector('[data-more]').addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    chev.textContent = open ? '▴' : '▾';
  });

  app.root.querySelector('[data-hard]').addEventListener('click', () => {
    if (!markedWords.length) {
      toast('难词本还是空的');
      return;
    }
    hardPanel(app, { bank, track: current, markedWords, sentence });
  });

  app.root.querySelector('[data-free]').addEventListener('click', () => {
    if (!freeParts.length) {
      toast(`还没有学满七遍的${itemName}`);
      return;
    }
    freePanel(app, { freeParts, unit });
  });

  app.setCleanup(null);
}
