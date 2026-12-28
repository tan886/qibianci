import './styles.css';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { installFlushHooks, listBanks, getBank, kvGet, kvSet, repairBrokenAccentedWords } from './data/db.js';
import { getDictEntry } from './data/dict.js';
import { getSettings } from './data/settings.js';
import { setTimeOffset } from './core/clock.js';
import { renderHome } from './ui/home.js';
import { renderImport } from './ui/importPage.js';
import { renderReviewList } from './ui/reviewList.js';
import { renderReviewPage } from './ui/reviewPage.js';
import { renderSettings } from './ui/settings.js';
import { applyTheme, applyMotionPreference } from './ui/themes.js';
import { installGlobalMotion } from './ui/motion.js';
import { renderStudy } from './ui/study.js';
import { renderWordList } from './ui/wordlist.js';
import { renderQuickBrush } from './ui/quickbrush.js';
import { renderHardCreated } from './ui/hardCreated.js';
import { renderSelfTest } from './ui/selfTest.js';
import { renderMemoryCheck } from './ui/memoryCheck.js';
import { renderModelCenter } from './ui/modelCenter.js';
import { renderAiHistory } from './ui/aiHistoryPage.js';
import { renderAiPerformance } from './ui/aiPerfPage.js';
import { renderDiagnostics } from './ui/diagnosticsPage.js';
import { renderCloudBackup } from './ui/cloudBackupPage.js';
import { maybeAutoCloudBackup } from './platform/cloudBackup.js';
import { migrateUnconfiguredCloudTtsToFree } from './platform/tts/engine.js';
import { syncReminder } from './platform/notifications.js';
import { popBackHandler, closeAllBackHandlers, resolveParentRoute } from './ui/backStack.js';
import { toast, esc } from './ui/dom.js';

const root = document.querySelector('#app');

const app = {
  root,
  cleanup: null,
  backHandler: null,
  setCleanup(fn) {
    this.cleanup = fn;
  },
  setBackHandler(fn) {
    this.backHandler = typeof fn === 'function' ? fn : null;
  },
  getRoute() {
    const raw = location.hash.replace(/^#\/?/, '');
    return raw.split('?')[0] || 'home';
  },
  getQuery() {
    const raw = location.hash.replace(/^#\/?/, '');
    const qs = raw.includes('?') ? raw.slice(raw.indexOf('?') + 1) : '';
    return new URLSearchParams(qs);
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
    const id = bankId || '';
    await kvSet('currentBankId', id);
    if (id) {
      const bank = await getBank(id).catch(() => null);
      if (bank) {
        const kindKey = (bank.kind || 'word') === 'sentence' ? 'currentBankId:sentence' : 'currentBankId:word';
        await kvSet(kindKey, bank.id);
      }
    }
  },
  refresh() {
    return scheduleRender();
  },
};

let queue = Promise.resolve();
let lastRenderedRoute = '';
let lastHomeBackAt = 0;

function scheduleRender() {
  queue = queue.then(render).catch((err) => {
    console.error('页面渲染失败', err);
    root.innerHTML = `<div class="page"><div class="empty-state"><div class="empty-title">页面出错了</div><div class="empty-sub">${esc(String(err?.message || err || ''))}</div></div></div>`;
  });
  return queue;
}

async function handleSystemBack() {
  if (popBackHandler()) return;
  if (typeof app.backHandler === 'function') {
    const handled = await app.backHandler();
    if (handled !== false) return;
  }
  const route = app.getRoute();
  const parent = resolveParentRoute(route, app.getQuery());
  if (parent) {
    app.navigate(parent);
    return;
  }
  const nowMs = Date.now();
  if (nowMs - lastHomeBackAt < 2000) {
    lastHomeBackAt = 0;
    if (Capacitor.isNativePlatform()) {
      CapApp.minimizeApp().catch(() => {});
    }
    return;
  }
  lastHomeBackAt = nowMs;
  toast('再滑一次返回桌面', 1800);
}

async function render() {
  const route = app.getRoute();
  if (lastRenderedRoute && route !== lastRenderedRoute) {
    closeAllBackHandlers();
  }
  app.backHandler = null;
  if (app.cleanup) {
    const fn = app.cleanup;
    app.cleanup = null;
    try {
      await fn();
    } catch (err) {
      console.error('页面清理失败', err);
    }
  }
  lastRenderedRoute = route;
  if (route === 'import') {
    await renderImport(app);
  } else if (route === 'review-list') {
    await renderReviewList(app);
  } else if (route === 'review-session') {
    await renderReviewPage(app);
  } else if (route === 'settings') {
    await renderSettings(app);
  } else if (route === 'study') {
    await renderStudy(app);
  } else if (route === 'wordlist') {
    await renderWordList(app);
  } else if (route === 'quickbrush') {
    await renderQuickBrush(app);
  } else if (route === 'hard-created') {
    await renderHardCreated(app);
  } else if (route === 'self-test') {
    await renderSelfTest(app);
  } else if (route === 'memory-check') {
    await renderMemoryCheck(app);
  } else if (route === 'models') {
    await renderModelCenter(app);
  } else if (route === 'ai-history') {
    await renderAiHistory(app);
  } else if (route === 'ai-performance') {
    await renderAiPerformance(app);
  } else if (route === 'diagnostics') {
    await renderDiagnostics(app);
  } else if (route === 'cloud-backup') {
    await renderCloudBackup(app);
  } else {
    await renderHome(app);
  }
}

installFlushHooks(window);

async function boot() {
  await migrateUnconfiguredCloudTtsToFree().catch(() => {});
  const settings = await getSettings();
  setTimeOffset(settings.timeOffsetMs || 0);
  applyTheme(settings.theme);
  applyMotionPreference(settings.animationsEnabled);
  installGlobalMotion(document);
  if (settings.reminder) syncReminder(true, settings.reminderTime).catch(() => {});

  window.addEventListener('hashchange', () => scheduleRender());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') popBackHandler();
  });
  await repairBrokenAccentedWords({ lookupDict: getDictEntry }).catch(() => {});
  if (!location.hash) history.replaceState(null, '', '#/home');
  scheduleRender();

  // 启动 3 秒后静默检查当日云备份（不阻塞首屏）；回前台跨天时再次检查
  setTimeout(() => {
    maybeAutoCloudBackup({ reason: 'boot' }).catch(() => {});
  }, 3000);
  if (Capacitor.isNativePlatform()) {
    CapApp.addListener('backButton', () => {
      handleSystemBack().catch(() => {});
    }).catch(() => {});
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        maybeAutoCloudBackup({ reason: 'resume' }).catch(() => {});
        getSettings().then((s) => {
          if (s.reminder) return syncReminder(true, s.reminderTime);
        }).catch(() => {});
      }
    }).catch(() => {});
  }
}

boot();
