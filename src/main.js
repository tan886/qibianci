import './styles.css';
import { installFlushHooks, listBanks, kvGet, kvSet } from './data/db.js';
import { getSettings } from './data/settings.js';
import { setTimeOffset } from './core/clock.js';
import { renderHome } from './ui/home.js';
import { renderImport } from './ui/importPage.js';
import { renderReviewList } from './ui/reviewList.js';
import { renderSettings, applyTheme } from './ui/settings.js';
import { renderStudy } from './ui/study.js';

const root = document.querySelector('#app');

const app = {
  root,
  cleanup: null,
  setCleanup(fn) {
    this.cleanup = fn;
  },
  getRoute() {
    return location.hash.replace(/^#\/?/, '') || 'home';
  },
  navigate(route) {
    const next = `#/${route}`;
    if (location.hash === next) scheduleRender();
    else location.hash = next;
  },
  async getCurrentBankId() {
    const banks = await listBanks();
    if (!banks.length) return null;
    const saved = await kvGet('currentBankId');
    if (saved && banks.some((b) => b.id === saved)) return saved;
    await kvSet('currentBankId', banks[0].id);
    return banks[0].id;
  },
  async setCurrentBankId(bankId) {
    await kvSet('currentBankId', bankId || '');
  },
  refresh() {
    return scheduleRender();
  },
};

let queue = Promise.resolve();

function scheduleRender() {
  queue = queue.then(render).catch((err) => {
    console.error('页面渲染失败', err);
    root.innerHTML = `<div class="page"><div class="empty-state"><div class="empty-title">页面出错了</div><div class="empty-sub">${String(err.message || err)}</div></div></div>`;
  });
  return queue;
}

async function render() {
  if (app.cleanup) {
    const fn = app.cleanup;
    app.cleanup = null;
    try {
      await fn();
    } catch (err) {
      console.error('页面清理失败', err);
    }
  }
  const route = app.getRoute();
  if (route === 'import') {
    await renderImport(app);
  } else if (route === 'review') {
    await renderReviewList(app);
  } else if (route === 'settings') {
    await renderSettings(app);
  } else if (route === 'study') {
    await renderStudy(app);
  } else {
    await renderHome(app);
  }
}

installFlushHooks(window);

async function boot() {
  const settings = await getSettings();
  setTimeOffset(settings.timeOffsetMs || 0);
  applyTheme(settings.theme);

  window.addEventListener('hashchange', () => scheduleRender());
  if (!location.hash) history.replaceState(null, '', '#/home');
  scheduleRender();
}

boot();
