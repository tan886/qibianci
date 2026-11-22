import { listBanks, getCurrentTrack, getTrackOverview } from '../data/db.js';
import { calcUpcomingReviews } from '../core/scheduler.js';
import { now } from '../core/clock.js';
import { esc, toast, formatRemaining } from './dom.js';

function cardHtml(group, now, due) {
  const percent = Math.min(100, Math.round((group.stage / 7) * 100));
  const sub = due
    ? `已完成前 ${group.stage} 遍 · 现在就可以复习`
    : `已完成前 ${group.stage} 遍 · ${formatRemaining(group.nextReviewAt - now)}后可开始`;
  return `
    <div class="review-card">
      <div class="rc-head">
        <div class="rc-title">第 ${group.part} 份 · ${group.label}</div>
        <div class="rc-count">${group.count} 词</div>
      </div>
      <div class="rc-sub">${esc(sub)}</div>
      <div class="thin-track"><div class="thin-fill" style="width:${percent}%"></div></div>
      <div class="rc-foot">
        <button class="pill-btn ${due ? 'primary' : 'amber'}" type="button" data-review="${group.part}" data-stage="${group.stage}">
          ${due ? '去复习 →' : '提前复习'}
        </button>
      </div>
    </div>
  `;
}

export async function renderReviewList(app) {
  const banks = await listBanks();
  const bankId = await app.getCurrentBankId();
  const bank = banks.find((b) => b.id === bankId) || banks[0];

  if (!bank) {
    app.root.innerHTML = `
      <div class="page">
        <header class="topbar">
          <button class="icon-btn" type="button" data-action="back">‹</button>
          <div class="topbar-title">复习</div>
          <div class="topbar-spacer"></div>
        </header>
        <div class="empty-state">
          <div class="empty-title">还没有词库</div>
          <div class="empty-sub">先去导入一个词库再来复习</div>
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

  const summary = dueGroups.length
    ? `${dueGroups.length} 份待复习 · 共 ${dueWords} 词`
    : '暂无到期 · 下面是要等的';

  let content = '';
  if (!plan || !hasStarted) {
    content = `
      <div class="empty-state small">
        <div class="empty-title">这份词本还没开始学</div>
        <div class="empty-sub">学完一份后，这里会出现要复习的单词</div>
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
      ? `<div class="section-title">选一份开始复习</div>${dueGroups.map((g) => cardHtml(g, now, true)).join('')}`
      : '';
    const waitHtml = waitingGroups.length
      ? `<div class="section-title">${dueGroups.length ? '下面是要等的' : '暂无到期 · 下面是要等的'}</div>${waitingGroups.map((g) => cardHtml(g, now, false)).join('')}`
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

      ${content}
    </div>
  `;

  app.root.querySelectorAll('[data-action="back"]').forEach((el) => {
    el.addEventListener('click', () => app.navigate('home'));
  });

  app.root.querySelectorAll('[data-review]').forEach((el) => {
    el.addEventListener('click', () => {
      toast('复习页将在阶段 4 开放');
    });
  });
}
