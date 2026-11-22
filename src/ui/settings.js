import { listBanks, getTrack, shuffleTrackId } from '../data/db.js';
import { getSettings, saveSettings } from '../data/settings.js';
import { setTimeOffset, formatOffset } from '../core/clock.js';
import { MINUTE, HOUR, DAY } from '../core/constants.js';
import { esc, toast } from './dom.js';

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
}

function switchRow(key, title, sub, checked) {
  return `
    <div class="setting-row">
      <div class="setting-text"><b>${title}</b><small>${sub}</small></div>
      <label class="switch">
        <input type="checkbox" data-setting="${key}" ${checked ? 'checked' : ''} />
        <span class="switch-track"></span>
      </label>
    </div>
  `;
}

export async function renderSettings(app) {
  const settings = await getSettings();
  const bankId = await app.getCurrentBankId();
  const banks = await listBanks();
  const bank = banks.find((b) => b.id === bankId) || null;
  const rndTrack = bank ? await getTrack(shuffleTrackId(bank.id)) : null;

  const offsetChips = rndTrack
    ? rndTrack.words.slice(0, 10).map((w, i) => `
        <span class="order-chip"><em>${i + 1}</em>${esc(w.word)}<small>第${w.part}份</small></span>
      `).join('')
    : '<div class="muted">还没有乱序轨</div>';

  app.root.innerHTML = `
    <div class="page settings-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">设置</div>
        <div class="topbar-spacer"></div>
      </header>

      <div class="settings-group">
        <div class="settings-title">外观</div>
        <div class="card settings-card">
          ${switchRow('theme', '夜间模式', '关闭后使用日间配色', settings.theme !== 'light')}
        </div>
      </div>

      <div class="settings-group">
        <div class="settings-title">学习</div>
        <div class="card settings-card">
          ${switchRow('smartRepeat', '智能加练', '卡壳的词自动加练，每词最多 3 次', settings.smartRepeat)}
          ${switchRow('studyTimer', '学习计时', '每组 5 分钟学习，整份 30 分钟上限', settings.studyTimer)}
          <div class="setting-row">
            <div class="setting-text"><b>每日目标</b><small>当天新学词数达到目标即打卡</small></div>
            <input class="goal-input" type="number" inputmode="numeric" min="1" max="999" data-setting="dailyGoal" value="${settings.dailyGoal}" />
          </div>
        </div>
      </div>

      <details class="card dev-card">
        <summary>开发选项</summary>
        <div class="dev-body">
          <div class="dev-label">时间偏移</div>
          <div class="dev-current">当前：${formatOffset(settings.timeOffsetMs || 0)}</div>
          <div class="dev-buttons">
            <button class="btn-small" type="button" data-offset="${5 * MINUTE}">+5 分钟</button>
            <button class="btn-small" type="button" data-offset="${30 * MINUTE}">+30 分钟</button>
            <button class="btn-small" type="button" data-offset="${12 * HOUR}">+12 小时</button>
            <button class="btn-small" type="button" data-offset="${DAY}">+1 天</button>
            <button class="btn-small" type="button" data-offset="0">重置</button>
          </div>

          <div class="dev-label">乱序顺序</div>
          <div class="order-list">${offsetChips}</div>
          <div class="muted">${bank ? esc(bank.name) : '还没有词库'} · 杀掉 App 再打开顺序应保持不变</div>
        </div>
      </details>
    </div>
  `;

  app.root.querySelector('[data-action="back"]').addEventListener('click', () => app.navigate('home'));

  app.root.querySelectorAll('[data-offset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const delta = Number(btn.dataset.offset) || 0;
      const current = await getSettings();
      const next = delta === 0 ? 0 : (current.timeOffsetMs || 0) + delta;
      await saveSettings({ timeOffsetMs: next });
      setTimeOffset(next);
      toast(`时间偏移：${formatOffset(next)}`);
      await app.refresh();
    });
  });

  app.root.querySelector('[data-setting="theme"]').addEventListener('change', async (e) => {
    const theme = e.target.checked ? 'dark' : 'light';
    await saveSettings({ theme });
    applyTheme(theme);
  });

  app.root.querySelector('[data-setting="smartRepeat"]').addEventListener('change', async (e) => {
    await saveSettings({ smartRepeat: e.target.checked });
  });

  app.root.querySelector('[data-setting="studyTimer"]').addEventListener('change', async (e) => {
    await saveSettings({ studyTimer: e.target.checked });
  });

  app.root.querySelector('[data-setting="dailyGoal"]').addEventListener('change', async (e) => {
    const n = Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 20)));
    e.target.value = n;
    await saveSettings({ dailyGoal: n });
    toast(`每日目标：${n} 词`);
  });
}
