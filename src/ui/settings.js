import { listBanks, getTrack, shuffleTrackId } from '../data/db.js';
import { getSettings, saveSettings } from '../data/settings.js';
import { setTimeOffset, formatOffset } from '../core/clock.js';
import { MINUTE, HOUR, DAY } from '../core/constants.js';
import { esc, toast, confirmDialog, openSheet } from './dom.js';
import { syncReminder } from '../platform/notifications.js';
import { exportBackup, restoreBackupFromFile, estimateBackupSize } from '../platform/backup.js';
import { ttsSettingsHtml, wireTtsSettings } from './ttsSettings.js';
import { modelSettingsHtml, wireModelSettings } from './modelSettings.js';
import { wireDictImport } from './dictSettings.js';
import { openDictHelp } from './dictHelp.js';
import { countDict } from '../data/dict.js';

function formatMb(bytes) {
  return (Number(bytes || 0) / 1024 / 1024).toFixed(1);
}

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
  const ttsHtml = await ttsSettingsHtml(settings);
  const modelHtml = await modelSettingsHtml();
  const dictCount = await countDict();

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
          ${switchRow('autoSpeakWord', '单词/句子自动发音', '进入新的学习或复习卡片时自动朗读一次，可在发音设置里切换服务', settings.autoSpeakWord)}
          ${switchRow('studyTimer', '学习计时', '每组 5 分钟学习，整份 30 分钟上限', settings.studyTimer)}
          ${switchRow('haptics', '按键震动反馈', '点击不熟 / 模糊 / 记住了时轻触反馈', settings.haptics)}
          <div class="setting-row">
            <div class="setting-text"><b>每日目标</b><small>当天新学词数达到目标即打卡</small></div>
            <input class="goal-input" type="number" inputmode="numeric" min="1" max="999" data-setting="dailyGoal" value="${settings.dailyGoal}" />
          </div>
        </div>
      </div>

      <div class="settings-group">
        <div class="settings-title">提醒</div>
        <div class="card settings-card">
          ${switchRow('reminder', '复习提醒', '每天 20:00 本地通知，需系统通知权限', settings.reminder)}
        </div>
        <div class="muted settings-note">通知由 Android 本地通知发送，浏览器预览不会定时提醒。</div>
      </div>

      ${ttsHtml}
      ${modelHtml}

      <div class="settings-group">
        <div class="settings-title">我的数据</div>
        <div class="card settings-card">
          <button class="action-row" type="button" data-export><span>导出备份</span><span class="chev">›</span></button>
          <button class="action-row" type="button" data-import><span>导入备份</span><span class="chev">›</span></button>
          <button class="action-row" type="button" data-dict-import><span>导入词典</span><span class="chev">›</span></button>
          <button class="action-row" type="button" data-dict-help><span>词典文件格式说明</span><span class="chev">›</span></button>
        </div>
        <div class="muted settings-note">数据只存在本机，卸载或清数据会丢失，请定期导出备份。${dictCount ? ` 已导入词典 ${dictCount} 条。` : ''}</div>
      </div>

      <input type="file" id="backup-file" accept=".json,.zip,application/json,application/zip" hidden />
      <input type="file" id="dict-file" accept=".csv,.tsv,.json,.txt,text/plain,text/csv,application/json" hidden />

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
  await wireTtsSettings(app);
  await wireModelSettings(app);
  wireDictImport(app);
  app.root.querySelector('[data-dict-help]')?.addEventListener('click', () => openDictHelp());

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

  app.root.querySelector('[data-setting="autoSpeakWord"]').addEventListener('change', async (e) => {
    await saveSettings({ autoSpeakWord: e.target.checked });
    toast(e.target.checked ? '已开启单词自动发音' : '已关闭单词自动发音');
  });

  app.root.querySelector('[data-setting="studyTimer"]').addEventListener('change', async (e) => {
    await saveSettings({ studyTimer: e.target.checked });
  });

  app.root.querySelector('[data-setting="haptics"]').addEventListener('change', async (e) => {
    await saveSettings({ haptics: e.target.checked });
    toast(e.target.checked ? '已开启按键震动反馈' : '已关闭按键震动反馈');
  });

  app.root.querySelector('[data-setting="dailyGoal"]').addEventListener('change', async (e) => {
    const n = Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 20)));
    e.target.value = n;
    await saveSettings({ dailyGoal: n });
    toast(`每日目标：${n} 词`);
  });

  app.root.querySelector('[data-setting="reminder"]').addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    await saveSettings({ reminder: enabled });
    const res = await syncReminder(enabled);
    if (!res.native) {
      toast(enabled ? '已保存，APK 内会在每天 20:00 提醒' : '已关闭复习提醒');
      return;
    }
    if (enabled && !res.ok) {
      e.target.checked = false;
      await saveSettings({ reminder: false });
      toast('通知权限未开启，请到系统设置里允许');
      return;
    }
    toast(enabled ? '已开启复习提醒（每天 20:00）' : '已关闭复习提醒');
  });

  app.root.querySelector('[data-export]').addEventListener('click', () => {
    openExportSheet(app);
  });

  const fileInput = app.root.querySelector('#backup-file');
  app.root.querySelector('[data-import]').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const ok = await confirmDialog({
      title: '导入备份？',
      message: '导入会用备份里的词库、进度和设置覆盖当前全部数据，且不可撤销。zip 备份里的发音缓存会按缓存键合并，已存在的跳过。',
      confirmText: '覆盖导入',
      danger: true,
    });
    if (!ok) return;
    try {
      let lastShown = 0;
      const res = await restoreBackupFromFile(file, {
        onProgress: ({ done, total }) => {
          if (done - lastShown >= 50 || done === total) {
            lastShown = done;
            toast(`音频 ${done} / ${total}`);
          }
        },
      });
      const next = await getSettings();
      setTimeOffset(next.timeOffsetMs || 0);
      applyTheme(next.theme);
      if (next.reminder) syncReminder(true).catch(() => {});
      if (res.kind === 'zip') {
        toast(`备份已导入 · 音频新增 ${res.audio.imported} / 跳过 ${res.audio.skipped}`);
      } else {
        toast('备份已导入');
      }
      app.navigate('home');
    } catch (err) {
      toast(err.message || '导入失败');
    }
  });
}

function openExportSheet(app) {
  const body = document.createElement('div');
  body.innerHTML = `
    <label class="check-row">
      <input type="checkbox" data-include-tts checked />
      <span><b>包含发音缓存</b><small>默认开；换手机后不用重新消耗百度额度</small></span>
    </label>
    <label class="check-row">
      <input type="checkbox" data-include-keys />
      <span><b>包含语音密钥</b><small>默认关；打开后密钥会明文保存在备份里</small></span>
    </label>
    <div class="key-warn" data-key-warn hidden>密钥会以明文保存在备份里，不要把备份发给别人。</div>
    <div class="tts-size-line" data-size>正在计算备份大小…</div>
    <div class="key-warn" data-large hidden>文件较大，分享可能较慢，但可以继续。</div>
  `;
  const sheet = openSheet({
    title: '导出备份',
    subtitle: '选择要包含的内容',
    body,
    footer: `
      <button class="btn-ghost" type="button" data-cancel>取消</button>
      <button class="btn-primary" type="button" data-ok>导出</button>
    `,
  });

  const ttsBox = body.querySelector('[data-include-tts]');
  const keyBox = body.querySelector('[data-include-keys]');
  const warn = body.querySelector('[data-key-warn]');
  const large = body.querySelector('[data-large]');
  const sizeEl = body.querySelector('[data-size]');
  let bytes = 0;

  const refresh = async () => {
    warn.hidden = !keyBox.checked;
    sizeEl.textContent = '正在计算备份大小…';
    try {
      bytes = await estimateBackupSize({ includeTts: ttsBox.checked });
      sizeEl.textContent = `预计文件大小：${formatMb(bytes)} MB${ttsBox.checked ? '（zip，含音频）' : '（纯 JSON）'}`;
      large.hidden = !(ttsBox.checked && bytes > 150 * 1024 * 1024);
    } catch (err) {
      sizeEl.textContent = '无法计算大小，仍可继续导出';
    }
  };
  ttsBox.addEventListener('change', refresh);
  keyBox.addEventListener('change', refresh);
  refresh();

  sheet.footer.querySelector('[data-cancel]').addEventListener('click', () => sheet.close());
  sheet.footer.querySelector('[data-ok]').addEventListener('click', async () => {
    const includeTts = ttsBox.checked;
    const includeKeys = keyBox.checked;
    sheet.close();
    toast('正在生成备份…');
    try {
      const res = await exportBackup({
        includeTts,
        includeKeys,
        onProgress: ({ phase, done, total }) => {
          if (phase === 'pack' && (done % 50 === 0 || done === total)) {
            toast(`正在打包音频 ${done} / ${total}`);
          }
        },
      });
      toast(res.native ? `备份已生成：${res.fileName}` : `备份已下载：${res.fileName}`);
    } catch (err) {
      toast(err.message || '导出失败');
    }
  });
}
