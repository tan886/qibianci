import { listBanks, getTrack, shuffleTrackId } from '../data/db.js';
import {
  getSettings,
  saveSettings,
  FRONT_COLLOCATION_SCENES,
  normalizeFrontCollocationScenes,
} from '../data/settings.js';
import { setTimeOffset, formatOffset } from '../core/clock.js';
import { MINUTE, HOUR, DAY } from '../core/constants.js';
import { esc, toast, confirmDialog, openSheet } from './dom.js';
import {
  syncReminder,
  sendTestReminder,
  getReminderStatus,
  formatNextTrigger,
  openExactAlarmSettings,
  openNotificationChannelSettings,
  parseReminderTime,
} from '../platform/notifications.js';
import {
  PRESET_ICONS,
  normalizePresetIconId,
  getAppIconState,
  setPresetAppIcon,
  pinCustomAppShortcut,
  cropImageFileToSquareBase64,
} from '../platform/appIcon.js';
import { exportBackup, restoreBackupFromFile, estimateBackupSize } from '../platform/backup.js';
import { ttsSettingsSkeleton, hydrateTtsSettings, ensureSystemTtsLoaded, wireTtsSettings } from './ttsSettings.js';
import { updateAiFabAppearance } from './aiFab.js';
import { getModelSpec } from '../core/modelCatalog.js';
import { wireDictImport } from './dictSettings.js';
import { openDictHelp } from './dictHelp.js';
import { countDict } from '../data/dict.js';
import { THEMES, normalizeTheme, applyTheme, applyMotionPreference } from './themes.js';
import { checkSvgHtml, enhanceLiquidSliders } from './motion.js';
import { SOUND_PACKS, normalizeSoundPack, playFeedbackSound } from '../platform/soundEffects.js';
import { getCloudBackupConfig, getCloudBackupState } from '../platform/cloudBackup.js';
import { dateKey } from '../core/dates.js';
import { now } from '../core/clock.js';

export { applyTheme, applyMotionPreference };

function formatMb(bytes) {
  return (Number(bytes || 0) / 1024 / 1024).toFixed(1);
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

let activeDrawerId = null;

function setDrawerSummary(root, id, text) {
  const el = root.querySelector(`[data-drawer-summary="${id}"]`);
  if (el) el.textContent = text;
}

function settingsDrawer({ id, icon, title, summary, open, bodyHtml, noteHtml = '' }) {
  return `
    <section class="settings-drawer ${open ? 'open' : ''}" data-drawer="${id}">
      <button class="settings-drawer-head" type="button" data-drawer-toggle="${id}" aria-expanded="${open ? 'true' : 'false'}">
        <span class="settings-drawer-icon" aria-hidden="true">${icon}</span>
        <span class="settings-drawer-meta">
          <b class="settings-drawer-title">${title}</b>
          <small class="settings-drawer-summary" data-drawer-summary="${id}">${summary}</small>
        </span>
        <span class="settings-drawer-chev" aria-hidden="true">›</span>
      </button>
      <div class="settings-drawer-body">
        <div class="settings-drawer-inner">
          ${bodyHtml}
          ${noteHtml ? `<div class="muted settings-note">${noteHtml}</div>` : ''}
        </div>
      </div>
    </section>
  `;
}

function formatReminderBanner(status, enabled, reminderTime) {
  if (!enabled) return { text: '已关闭每日复习提醒', warn: false };
  if (!status?.native) return { text: `浏览器预览模式，APK 内将在每天 ${reminderTime} 通过原生闹钟提醒`, warn: false };
  if (!status.notificationsEnabled) {
    return { text: '系统通知总开关未开启，请在下方打开通知设置', warn: true };
  }
  if (status.channelBlocked) {
    return { text: '「每日复习提醒」通知渠道被静音/关闭，请点下方打开渠道设置', warn: true };
  }
  const nextLabel = formatNextTrigger(status.nextTriggerAt);
  if (status.mode === 'alarmClock' || status.exactAlarm) {
    return {
      text: `闹钟级精准排程 · ${nextLabel ? `下次提醒 ${nextLabel}` : `每天 ${reminderTime}`}`,
      warn: false,
    };
  }
  return {
    text: `普通排程（可能延迟）· 建议点下方开启精确闹钟${nextLabel ? ` · 下次 ${nextLabel}` : ''}`,
    warn: true,
  };
}

export async function renderSettings(app) {
  let disposed = false;
  const settings = await getSettings();
  const ttsSection = ttsSettingsSkeleton(settings, { embedded: true });
  const aiSpec = settings.aiModelId ? getModelSpec(settings.aiModelId) : null;
  const aiModelName = aiSpec ? `${aiSpec.shortName} · ${aiSpec.name}` : '未选择（模型中心可选择）';
  const fab = { enabled: true, size: 'medium', opacity: 0.9, showText: true, ...(settings.aiFab || {}) };
  const fabSizeLabel = fab.size === 'small' ? '小号' : (fab.size === 'large' ? '大号' : '中号');

  const activeTheme = normalizeTheme(settings.theme);
  const activeThemeMeta = THEMES.find((t) => t.id === activeTheme) || THEMES[0];
  const activeSoundPack = normalizeSoundPack(settings.soundEffectPack);
  const frontCollocScenes = normalizeFrontCollocationScenes(settings.frontCollocationScenes);
  const anyFrontColloc = Object.values(frontCollocScenes).some(Boolean);
  const reminderTime = parseReminderTime(settings.reminderTime).formatted;
  const reminderBanner = settings.reminder
    ? { text: `每天 ${reminderTime} · 正在检测排程状态…`, warn: false }
    : { text: '已关闭每日复习提醒', warn: false };
  let currentIconId = 'default';
  const currentIconMeta = PRESET_ICONS[0];
  let customIconDataUrl = '';
  let devLoaded = false;

  const appearanceSummary = () => `${activeThemeMeta.name} · ${settings.animationsEnabled !== false ? '动效开' : '动效关'}`;
  const studySummary = (goal, soundOn) => `每日 ${goal} 词 · ${soundOn ? '音效开' : '音效关'}`;

  app.root.innerHTML = `
    <div class="page settings-page">
      <header class="topbar">
        <button class="icon-btn" type="button" data-action="back" aria-label="返回">‹</button>
        <div class="topbar-title">设置</div>
        <div class="topbar-spacer"></div>
      </header>

      <div class="settings-drawer-list">
        ${settingsDrawer({
          id: 'appearance',
          icon: '🎨',
          title: '外观与主题',
          summary: esc(appearanceSummary()),
          open: activeDrawerId === 'appearance',
          bodyHtml: `
            <div class="card settings-card theme-settings-card">
              <div class="theme-grid">
                ${THEMES.map((t) => {
                  const active = t.id === activeTheme;
                  return `
                    <button class="theme-card ${active ? 'active' : ''}" type="button" data-theme-pick="${t.id}">
                      <div class="theme-card-top">
                        <span class="theme-swatches">
                          <i style="background:${t.swatches[0]}"></i>
                          <i style="background:${t.swatches[1]}"></i>
                        </span>
                        <span class="theme-check">${active ? checkSvgHtml() : ''}</span>
                      </div>
                      <div class="theme-card-name">${esc(t.name)}</div>
                      <div class="theme-card-desc">${esc(t.desc)}</div>
                    </button>
                  `;
                }).join('')}
              </div>
              ${switchRow('animationsEnabled', '界面流畅动效', '按钮按压回弹、跟手波纹、3D 翻卡、液态滑块与数字滚动', settings.animationsEnabled !== false)}
            </div>
          `,
        })}

        ${settingsDrawer({
          id: 'app-icon',
          icon: '🧩',
          title: '自定义桌面图标',
          summary: esc(`主图标：${currentIconMeta.name}`),
          open: activeDrawerId === 'app-icon',
          bodyHtml: `
            <div class="card settings-card icon-settings-card">
              <div class="muted icon-sub-label">切换主桌面图标（预设 6 套，切换后桌面 1–3 秒刷新）</div>
              <div class="preset-icon-grid">
                ${PRESET_ICONS.map((ic) => {
                  const on = ic.id === currentIconId;
                  return `
                    <button class="preset-icon-card ${on ? 'active' : ''}" type="button" data-icon-pick="${ic.id}">
                      <span class="preset-icon-preview" style="background:${ic.bg};color:${ic.fg};">
                        <b>7</b>
                        <i style="background:${ic.dot};"></i>
                      </span>
                      <span class="preset-icon-name">${esc(ic.name)}</span>
                      <span class="preset-icon-desc">${esc(ic.desc)}</span>
                    </button>
                  `;
                }).join('')}
              </div>

              <div class="custom-icon-box">
                <div class="custom-icon-head">
                  <b>上传任意图片做桌面图标</b>
                  <span class="muted">支持相册自选图片与自定义名称</span>
                </div>
                <div class="custom-icon-row">
                  <div class="custom-icon-thumb" id="custom-icon-preview"><span>预览</span></div>
                  <div class="custom-icon-fields">
                    <input class="text-input" id="custom-icon-label" value="七遍词" maxlength="12" placeholder="图标显示名称" />
                    <div class="custom-icon-btns">
                      <button class="mini-chip" type="button" data-custom-icon-pick>选择图片</button>
                      <button class="mini-chip cb-act-restore" type="button" data-custom-icon-pin>生成桌面图标</button>
                    </div>
                  </div>
                </div>
                <input type="file" id="custom-icon-file" accept="image/*" hidden />
              </div>
            </div>
          `,
          noteHtml: 'Android 限制主图标不可运行时替换为相册图；这里会通过系统「固定到桌面」创建带任意图片与自定义名称的快捷图标，点开秒进七遍词（一加桌面请在系统权限里允许「创建桌面快捷方式」）。',
        })}

        ${settingsDrawer({
          id: 'study',
          icon: '📚',
          title: '学习',
          summary: esc(studySummary(settings.dailyGoal, settings.soundEffectsEnabled !== false)),
          open: activeDrawerId === 'study',
          bodyHtml: `
            <div class="card settings-card">
              ${switchRow('smartRepeat', '智能加练', '卡壳的词自动加练，每词最多 3 次', settings.smartRepeat)}
              ${switchRow('autoSpeakWord', '单词自动发音', '学习/复习/速刷英→中/自测时自动读，中→英展开后再读', settings.autoSpeakWord)}
              ${switchRow('autoSpeakSentence', '句子自动发音', '句子学习/复习与中→英速刷在点开英文答案后自动读，英→中速刷出句即读', settings.autoSpeakSentence !== false)}
              ${switchRow('frontCollocationMaster', '翻牌前显示主考英文搭配', '英→中正面显示 1 条纯英文常考用法（隐藏中文），可按下方场景独立开关', anyFrontColloc)}
              <div class="front-colloc-scene-box" data-front-colloc-scenes>
                <div class="front-colloc-scene-grid">
                  ${FRONT_COLLOCATION_SCENES.map((sc) => {
                    const on = frontCollocScenes[sc.id] !== false;
                    return `<button class="mini-chip front-colloc-pill ${on ? 'active' : ''}" type="button" data-front-colloc-scene="${sc.id}" aria-pressed="${on ? 'true' : 'false'}">${on ? '✓ ' : ''}${esc(sc.label)}</button>`;
                  }).join('')}
                </div>
              </div>
              ${switchRow('studyTimer', '学习计时', '每组 5 分钟学习，整份 30 分钟上限', settings.studyTimer)}
              ${switchRow('haptics', '按键震动反馈', '学习、复习、速刷、自测、记忆检测按键轻触反馈', settings.haptics)}
              ${switchRow('soundEffectsEnabled', '答对 / 答错提示音效', '离线本地合成，不抢单词发音，随时可开关', settings.soundEffectsEnabled !== false)}
              <div class="sound-pack-box" data-sound-box ${settings.soundEffectsEnabled === false ? 'hidden' : ''}>
                <div class="sound-pack-head">
                  <span class="sound-pack-label">选择反馈音效风格</span>
                  <div class="sound-preview-row">
                    <button class="mini-chip sound-preview-btn" type="button" data-sound-preview="correct">▶ 试听答对</button>
                    <button class="mini-chip sound-preview-btn" type="button" data-sound-preview="wrong">▶ 试听答错</button>
                  </div>
                </div>
                <div class="sound-pack-grid">
                  ${SOUND_PACKS.map((p) => {
                    const picked = p.id === activeSoundPack;
                    return `
                      <button class="sound-pack-card ${picked ? 'active' : ''}" type="button" data-sound-pack="${p.id}">
                        <div class="sound-pack-top">
                          <b>${esc(p.name)}</b>
                          <span>${esc(p.badge)}</span>
                        </div>
                        <small>${esc(p.desc)}</small>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
              <div class="setting-row">
                <div class="setting-text"><b>每日目标</b><small>当天新学词数达到目标即打卡</small></div>
                <input class="goal-input" type="number" inputmode="numeric" min="1" max="999" data-setting="dailyGoal" value="${settings.dailyGoal}" />
              </div>
            </div>
          `,
        })}

        ${settingsDrawer({
          id: 'reminder',
          icon: '⏰',
          title: '提醒',
          summary: esc(settings.reminder ? `已开启 · 每天 ${reminderTime}` : '已关闭'),
          open: activeDrawerId === 'reminder',
          bodyHtml: `
            <div class="card settings-card">
              ${switchRow('reminder', '复习提醒', `每天 <span data-reminder-time-label>${esc(reminderTime)}</span> 原生闹钟级通知`, settings.reminder)}
              <div class="setting-row">
                <div class="setting-text"><b>提醒时间</b><small>点击选择每天定时提醒的几点几分</small></div>
                <input class="goal-input reminder-time-input" type="time" data-setting="reminderTime" value="${esc(reminderTime)}" />
              </div>
              <div class="reminder-status-banner ${reminderBanner.warn ? 'warn' : ''}" data-reminder-status>${esc(reminderBanner.text)}</div>
              <div class="reminder-actions-row">
                <button class="mini-chip" type="button" data-test-reminder>🔔 5 秒测试</button>
                <button class="mini-chip" type="button" data-test-reminder-60>⏱ 1 分钟锁屏测试</button>
                <button class="mini-chip" type="button" data-exact-alarm>精确闹钟权限</button>
                <button class="mini-chip" type="button" data-notif-channel>通知渠道设置</button>
              </div>
            </div>
          `,
          noteHtml: '已切换为原生 AlarmManager.setAlarmClock 闹钟级排程，秒数清零准点唤醒，不依赖 App 常驻后台。建议先点「1 分钟锁屏测试」，立刻锁屏等待 1 分钟验证是否正常弹出。',
        })}

        ${settingsDrawer({
          id: 'tts',
          icon: '🔊',
          title: '发音',
          summary: esc(ttsSection.summary),
          open: activeDrawerId === 'tts',
          bodyHtml: ttsSection.html,
          noteHtml: ttsSection.note,
        })}

        ${settingsDrawer({
          id: 'ai',
          icon: '✨',
          title: 'AI 英语助手',
          summary: esc(aiSpec ? aiSpec.shortName : '未选择模型'),
          open: activeDrawerId === 'ai',
          bodyHtml: `
            <div class="card settings-card">
              <button class="action-row" type="button" data-ai-models><span>AI 模型中心</span><span class="chev">›</span></button>
              <button class="action-row" type="button" data-ai-history><span>聊天历史</span><span class="chev">›</span></button>
              <button class="action-row" type="button" data-ai-perf><span>性能统计</span><span class="chev">›</span></button>
              <button class="action-row" type="button" data-ai-diagnostics><span>诊断与错误日志</span><span class="chev">›</span></button>
              <div class="setting-row">
                <div class="setting-text"><b>当前模型</b><small data-ai-model-name>${esc(aiModelName)}</small></div>
                <button class="mini-chip" type="button" data-ai-models>管理</button>
              </div>
              <div class="setting-row">
                <div class="setting-text"><b>回答模式</b><small>默认初学者模式，可在 AI 面板随时切换</small></div>
                <select class="goal-input" data-setting="aiMode">
                  <option value="beginner" ${settings.aiMode === 'beginner' ? 'selected' : ''}>初学者</option>
                  <option value="detailed" ${settings.aiMode === 'detailed' ? 'selected' : ''}>详细讲解</option>
                  <option value="concise" ${settings.aiMode === 'concise' ? 'selected' : ''}>简洁回答</option>
                  <option value="english" ${settings.aiMode === 'english' ? 'selected' : ''}>英语交流</option>
                </select>
              </div>
            </div>
          `,
          noteHtml: '模型文件不打包进 APK，只保存在应用私有目录；同一时间只加载一个模型。',
        })}

        ${settingsDrawer({
          id: 'ai-fab',
          icon: '🫧',
          title: 'AI 悬浮球',
          summary: esc(fab.enabled !== false ? `已显示 · ${fabSizeLabel}` : '已隐藏'),
          open: activeDrawerId === 'ai-fab',
          bodyHtml: `
            <div class="card settings-card">
              ${switchRow('aiFabEnabled', '显示悬浮球', '可拖动、自动吸附边缘；关闭后可在这里重新开启', fab.enabled !== false)}
              <div class="setting-row">
                <div class="setting-text"><b>大小</b><small>小号 44 / 中号 56 / 大号 68</small></div>
                <div class="segmented" data-fab-size>
                  ${[['small', '小'], ['medium', '中'], ['large', '大']].map(([id, label]) => `
                    <button type="button" class="${fab.size === id ? 'active' : ''}" data-fab-size-btn="${id}">${label}</button>
                  `).join('')}
                </div>
              </div>
              <div class="setting-row">
                <div class="setting-text"><b>透明度</b><small>最低 30%，避免完全看不见</small></div>
                <input class="range-input" type="range" min="0.3" max="1" step="0.05" value="${fab.opacity}" data-fab-opacity />
              </div>
              ${switchRow('aiFabText', '显示文字', '关闭后悬浮球显示为符号', fab.showText !== false)}
              <div class="reminder-actions-row">
                <button class="mini-chip" type="button" data-fab-reset>恢复默认位置和大小</button>
              </div>
            </div>
          `,
          noteHtml: '悬浮球位置、大小和透明度会保存在本机，下次打开自动恢复。',
        })}

        ${settingsDrawer({
          id: 'data',
          icon: '☁️',
          title: '我的数据',
          summary: '云备份与词典',
          open: activeDrawerId === 'data',
          bodyHtml: `
            <div class="card settings-card">
              <button class="action-row" type="button" data-cloud-backup><span>云端自动备份（坚果云 / WebDAV）</span><span class="chev" data-cloud-chev>›</span></button>
              <button class="action-row" type="button" data-export><span>导出备份</span><span class="chev">›</span></button>
              <button class="action-row" type="button" data-import><span>导入备份</span><span class="chev">›</span></button>
              <button class="action-row" type="button" data-dict-import><span>导入词典</span><span class="chev">›</span></button>
              <button class="action-row" type="button" data-dict-help><span>词典文件格式说明</span><span class="chev">›</span></button>
            </div>
          `,
          noteHtml: '<span data-data-note>学习数据只存在本机，卸载或清数据会丢失，请定期导出备份。备份包含词库、句库、学习进度、复习记录、打卡、设置和可选发音缓存；不包含 AI 聊天记录、词典库和模型文件。</span>',
        })}

        ${settingsDrawer({
          id: 'dev',
          icon: '🛠',
          title: '开发选项',
          summary: esc(`时间偏移：${formatOffset(settings.timeOffsetMs || 0)}`),
          open: activeDrawerId === 'dev',
          bodyHtml: `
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
              <div class="order-list" data-dev-order><div class="muted">展开时加载…</div></div>
              <div class="muted" data-dev-bank>杀掉 App 再打开顺序应保持不变</div>
            </div>
          `,
        })}
      </div>

      <input type="file" id="backup-file" accept=".json,.zip,application/json,application/zip" hidden />
      <input type="file" id="dict-file" accept=".csv,.tsv,.json,.txt,text/plain,text/csv,application/json" hidden />
    </div>
  `;

  app.root.querySelector('[data-action="back"]').addEventListener('click', () => {
    activeDrawerId = null;
    app.navigate('home');
  });

  const loadDevPreview = async () => {
    if (devLoaded || disposed) return;
    devLoaded = true;
    const [bankId, banks] = await Promise.all([app.getCurrentBankId(), listBanks()]);
    const bank = banks.find((b) => b.id === bankId) || null;
    const rndTrack = bank ? await getTrack(shuffleTrackId(bank.id)) : null;
    if (disposed) return;
    const orderEl = app.root.querySelector('[data-dev-order]');
    const bankEl = app.root.querySelector('[data-dev-bank]');
    if (orderEl) {
      orderEl.innerHTML = rndTrack
        ? rndTrack.words.slice(0, 10).map((w, i) => `
            <span class="order-chip"><em>${i + 1}</em>${esc(w.word)}<small>第${w.part}份</small></span>
          `).join('')
        : '<div class="muted">还没有乱序轨</div>';
    }
    if (bankEl) {
      bankEl.textContent = `${bank ? bank.name : '还没有词库'} · 杀掉 App 再打开顺序应保持不变`;
    }
  };

  app.root.querySelectorAll('[data-drawer-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.drawerToggle;
      const willOpen = activeDrawerId !== id;
      activeDrawerId = willOpen ? id : null;
      app.root.querySelectorAll('.settings-drawer').forEach((sec) => {
        const isOpen = sec.dataset.drawer === activeDrawerId;
        sec.classList.toggle('open', isOpen);
        const head = sec.querySelector('[data-drawer-toggle]');
        if (head) head.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });
      if (activeDrawerId === 'tts') {
        ensureSystemTtsLoaded(app, app.__ttsSettings || settings, { isDisposed: () => disposed }).catch(() => {});
      } else if (activeDrawerId === 'dev') {
        loadDevPreview().catch(() => {});
      }
    });
  });

  await wireTtsSettings(app);
  const prevCleanup = app.cleanup;
  app.setCleanup?.(async () => {
    disposed = true;
    if (app.getRoute() !== 'settings') activeDrawerId = null;
    await prevCleanup?.();
  });
  wireAiSettings(app);
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      if (!disposed) enhanceLiquidSliders(app.root);
    });
  } else {
    enhanceLiquidSliders(app.root);
  }
  wireDictImport(app);
  app.root.querySelector('[data-dict-help]')?.addEventListener('click', () => openDictHelp());

  // 首帧渲染完毕后并行异步补齐非关键状态，保证进设置页零阻塞
  Promise.all([
    getReminderStatus().catch(() => null),
    getAppIconState().catch(() => ({ iconId: 'default' })),
    countDict().catch(() => 0),
    getCloudBackupConfig().catch(() => ({})),
    getCloudBackupState().catch(() => ({})),
    hydrateTtsSettings(app, settings, { isDisposed: () => disposed }).catch(() => {}),
  ]).then(([rStatus, iconSt, dCount, cCfg, cState]) => {
    if (disposed) return;
    const banner = formatReminderBanner(rStatus, !!settings.reminder, reminderTime);
    const statusEl = app.root.querySelector('[data-reminder-status]');
    if (statusEl) {
      statusEl.textContent = banner.text;
      statusEl.classList.toggle('warn', !!banner.warn);
    }
    currentIconId = normalizePresetIconId(iconSt?.iconId);
    const iconMeta = PRESET_ICONS.find((ic) => ic.id === currentIconId) || PRESET_ICONS[0];
    setDrawerSummary(app.root, 'app-icon', `主图标：${iconMeta.name}`);
    app.root.querySelectorAll('[data-icon-pick]').forEach((el) => {
      el.classList.toggle('active', el.dataset.iconPick === currentIconId);
    });
    const cSummary = !cCfg?.username || !cCfg?.password
      ? '未配置'
      : !cCfg.enabled
        ? '已关闭'
        : cState?.lastSuccessDate === dateKey(now())
          ? '今日已备'
          : '待自动备';
    setDrawerSummary(app.root, 'data', `云备份：${cSummary}${dCount ? ` · 词典 ${dCount} 条` : ''}`);
    const chev = app.root.querySelector('[data-cloud-chev]');
    if (chev) chev.textContent = `${cSummary} ›`;
    const noteEl = app.root.querySelector('[data-data-note]');
    if (noteEl && dCount) {
      noteEl.textContent = `学习数据只存在本机，卸载或清数据会丢失，请定期导出备份。备份包含词库、句库、学习进度、复习记录、打卡、设置和可选发音缓存；不包含 AI 聊天记录、词典库和模型文件。 已导入词典 ${dCount} 条。`;
    }
  }).catch(() => {});

  if (activeDrawerId === 'tts') {
    ensureSystemTtsLoaded(app, settings, { isDisposed: () => disposed }).catch(() => {});
  } else if (activeDrawerId === 'dev') {
    loadDevPreview().catch(() => {});
  }

  const refreshReminderBanner = async (enabledOverride, timeOverride) => {
    const latest = await getSettings();
    const en = typeof enabledOverride === 'boolean' ? enabledOverride : !!latest.reminder;
    const t = parseReminderTime(timeOverride || latest.reminderTime).formatted;
    const st = await getReminderStatus();
    const info = formatReminderBanner(st, en, t);
    const el = app.root.querySelector('[data-reminder-status]');
    if (el) {
      el.textContent = info.text;
      el.classList.toggle('warn', !!info.warn);
    }
    setDrawerSummary(app.root, 'reminder', en ? `已开启 · 每天 ${t}` : '已关闭');
  };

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

  app.root.querySelectorAll('[data-theme-pick]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextTheme = normalizeTheme(btn.dataset.themePick);
      const meta = applyTheme(nextTheme);
      await saveSettings({ theme: nextTheme });
      app.root.querySelectorAll('[data-theme-pick]').forEach((cardBtn) => {
        const on = cardBtn.dataset.themePick === nextTheme;
        cardBtn.classList.toggle('active', on);
        cardBtn.querySelector('.theme-check').innerHTML = on ? checkSvgHtml() : '';
      });
      toast(`已切换「${meta.name}」主题`);
      const latest = await getSettings();
      setDrawerSummary(app.root, 'appearance', `${meta.name} · ${latest.animationsEnabled !== false ? '动效开' : '动效关'}`);
    });
  });

  app.root.querySelector('[data-setting="animationsEnabled"]')?.addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    applyMotionPreference(enabled);
    const latest = await saveSettings({ animationsEnabled: enabled });
    const tm = THEMES.find((t) => t.id === normalizeTheme(latest.theme)) || THEMES[0];
    setDrawerSummary(app.root, 'appearance', `${tm.name} · ${enabled ? '动效开' : '动效关'}`);
    toast(enabled ? '已开启流畅动效' : '已切换简洁无动效模式');
  });

  app.root.querySelector('[data-setting="smartRepeat"]').addEventListener('change', async (e) => {
    await saveSettings({ smartRepeat: e.target.checked });
  });

  app.root.querySelector('[data-setting="autoSpeakWord"]').addEventListener('change', async (e) => {
    await saveSettings({ autoSpeakWord: e.target.checked });
    toast(e.target.checked ? '已开启单词自动发音' : '已关闭单词自动发音');
  });

  app.root.querySelector('[data-setting="autoSpeakSentence"]')?.addEventListener('change', async (e) => {
    await saveSettings({ autoSpeakSentence: e.target.checked });
    toast(e.target.checked ? '已开启句子自动发音' : '已关闭句子自动发音');
  });

  const syncFrontCollocUi = (nextMap) => {
    const anyOn = Object.values(nextMap).some(Boolean);
    const masterBox = app.root.querySelector('[data-setting="frontCollocationMaster"]');
    if (masterBox) masterBox.checked = anyOn;
    app.root.querySelectorAll('[data-front-colloc-scene]').forEach((btn) => {
      const id = btn.dataset.frontCollocScene;
      const meta = FRONT_COLLOCATION_SCENES.find((s) => s.id === id);
      const on = nextMap[id] !== false;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (meta) btn.textContent = `${on ? '✓ ' : ''}${meta.label}`;
    });
  };

  app.root.querySelector('[data-setting="frontCollocationMaster"]')?.addEventListener('change', async (e) => {
    const on = e.target.checked;
    const nextMap = {};
    for (const sc of FRONT_COLLOCATION_SCENES) nextMap[sc.id] = on;
    await saveSettings({ frontCollocationScenes: nextMap });
    syncFrontCollocUi(nextMap);
    toast(on ? '已在所有英→中场景开启翻牌前英文搭配' : '已在所有场景关闭翻牌前英文搭配');
  });

  app.root.querySelectorAll('[data-front-colloc-scene]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.frontCollocScene;
      const latest = await getSettings();
      const cur = normalizeFrontCollocationScenes(latest.frontCollocationScenes);
      const nextMap = { ...cur, [id]: !(cur[id] !== false) };
      await saveSettings({ frontCollocationScenes: nextMap });
      syncFrontCollocUi(nextMap);
      const meta = FRONT_COLLOCATION_SCENES.find((s) => s.id === id);
      toast(`${meta?.label || id}：${nextMap[id] ? '翻牌前显示英文搭配' : '已关闭翻牌前搭配'}`);
    });
  });

  app.root.querySelector('[data-setting="studyTimer"]').addEventListener('change', async (e) => {
    await saveSettings({ studyTimer: e.target.checked });
  });

  app.root.querySelector('[data-setting="haptics"]').addEventListener('change', async (e) => {
    await saveSettings({ haptics: e.target.checked });
    toast(e.target.checked ? '已开启按键震动反馈' : '已关闭按键震动反馈');
  });

  app.root.querySelector('[data-setting="soundEffectsEnabled"]')?.addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    const box = app.root.querySelector('[data-sound-box]');
    if (box) box.hidden = !enabled;
    const latest = await saveSettings({ soundEffectsEnabled: enabled });
    setDrawerSummary(app.root, 'study', studySummary(latest.dailyGoal, enabled));
    if (enabled) playFeedbackSound('correct', { force: true }).catch(() => {});
    toast(enabled ? '已开启答对 / 答错提示音效' : '已关闭提示音效');
  });

  app.root.querySelectorAll('[data-sound-pack]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const packId = normalizeSoundPack(btn.dataset.soundPack);
      app.root.querySelectorAll('[data-sound-pack]').forEach((b) => b.classList.toggle('active', b === btn));
      await saveSettings({ soundEffectPack: packId });
      await playFeedbackSound('correct', { previewPack: packId, force: true });
    });
  });

  app.root.querySelectorAll('[data-sound-preview]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const kind = btn.dataset.soundPreview === 'wrong' ? 'wrong' : 'correct';
      const current = await getSettings();
      await playFeedbackSound(kind, { previewPack: current.soundEffectPack, force: true });
    });
  });

  app.root.querySelector('[data-setting="dailyGoal"]').addEventListener('change', async (e) => {
    const n = Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 20)));
    e.target.value = n;
    const latest = await saveSettings({ dailyGoal: n });
    setDrawerSummary(app.root, 'study', studySummary(n, latest.soundEffectsEnabled !== false));
    toast(`每日目标：${n} 词`);
  });

  app.root.querySelectorAll('[data-icon-pick]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextId = normalizePresetIconId(btn.dataset.iconPick);
      if (nextId === currentIconId) return;
      try {
        const res = await setPresetAppIcon(nextId);
        if (!res.native) {
          toast('请在 Android 客户端内切换桌面主图标');
          return;
        }
        currentIconId = nextId;
        const iconMeta = PRESET_ICONS.find((ic) => ic.id === nextId) || PRESET_ICONS[0];
        setDrawerSummary(app.root, 'app-icon', `主图标：${iconMeta.name}`);
        app.root.querySelectorAll('[data-icon-pick]').forEach((el) => {
          el.classList.toggle('active', el.dataset.iconPick === nextId);
        });
        toast('已切换桌面主图标，返回桌面 1–3 秒刷新');
      } catch (err) {
        toast(err?.message || '切换桌面图标失败');
      }
    });
  });

  const customIconInput = app.root.querySelector('#custom-icon-file');
  const customIconThumb = app.root.querySelector('#custom-icon-preview');
  const customIconLabel = app.root.querySelector('#custom-icon-label');
  app.root.querySelector('[data-custom-icon-pick]')?.addEventListener('click', () => customIconInput?.click());
  customIconInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      customIconDataUrl = await cropImageFileToSquareBase64(file, 256);
      if (customIconThumb) {
        customIconThumb.innerHTML = `<img src="${customIconDataUrl}" alt="预览" />`;
      }
      toast('图片已裁切预览，点击「生成桌面图标」添加到桌面');
    } catch (err) {
      toast(err?.message || '图片读取失败');
    }
  });
  app.root.querySelector('[data-custom-icon-pin]')?.addEventListener('click', async () => {
    if (!customIconDataUrl) {
      toast('请先选择一张图片');
      return;
    }
    const label = String(customIconLabel?.value || '').trim() || '七遍词';
    try {
      await pinCustomAppShortcut({ label, imageBase64: customIconDataUrl });
      toast('已向系统发起添加桌面图标，请确认弹窗');
    } catch (err) {
      toast(err?.message || '添加自定义桌面图标失败');
    }
  });

  app.root.querySelector('[data-setting="reminder"]').addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    const latest = await getSettings();
    const t = parseReminderTime(latest.reminderTime).formatted;
    await saveSettings({ reminder: enabled, reminderTime: t });
    const res = await syncReminder(enabled, t);
    if (!res.native) {
      await refreshReminderBanner(enabled, t);
      toast(enabled ? `已保存，APK 内会在每天 ${t} 提醒` : '已关闭复习提醒');
      return;
    }
    if (enabled && !res.ok) {
      e.target.checked = false;
      await saveSettings({ reminder: false });
      await refreshReminderBanner(false, t);
      toast('通知权限未开启，请到系统设置里允许');
      return;
    }
    await refreshReminderBanner(enabled, t);
    if (enabled) {
      const nextText = formatNextTrigger(res.nextTriggerAt);
      toast(res.exactAlarm
        ? `已开启闹钟级提醒（${nextText || `每天 ${t}`}）`
        : `已开启（每天 ${t}），建议点下方开启精确闹钟更准时`);
    } else {
      toast('已关闭复习提醒');
    }
  });

  app.root.querySelector('[data-setting="reminderTime"]')?.addEventListener('change', async (e) => {
    const parsed = parseReminderTime(e.target.value);
    e.target.value = parsed.formatted;
    const labelEl = app.root.querySelector('[data-reminder-time-label]');
    if (labelEl) labelEl.textContent = parsed.formatted;
    const latest = await saveSettings({ reminderTime: parsed.formatted });
    if (latest.reminder) {
      const res = await syncReminder(true, parsed.formatted);
      await refreshReminderBanner(true, parsed.formatted);
      if (res.native && res.ok) {
        const nextText = formatNextTrigger(res.nextTriggerAt);
        toast(`已更新为每天 ${parsed.formatted}（下次 ${nextText || parsed.formatted}）`);
      } else {
        toast(`时间已设为 ${parsed.formatted}`);
      }
    } else {
      await refreshReminderBanner(false, parsed.formatted);
      toast(`提醒时间已设为 ${parsed.formatted}（打开开关后生效）`);
    }
  });

  const runTestReminder = async (delaySec, okMsg) => {
    const res = await sendTestReminder(delaySec);
    if (!res.native) {
      toast('测试通知需在 Android 客户端内发送');
      return;
    }
    if (!res.ok) {
      toast('发送失败：请检查系统通知权限是否已开启');
      return;
    }
    toast(okMsg);
  };

  app.root.querySelector('[data-test-reminder]')?.addEventListener('click', () => {
    runTestReminder(5, '已通过原生闹钟通道安排测试通知，请切到桌面等待 5 秒查看');
  });

  app.root.querySelector('[data-test-reminder-60]')?.addEventListener('click', () => {
    runTestReminder(60, '已安排 1 分钟锁屏测试！请现在按电源键锁屏等待 1 分钟验证');
  });

  app.root.querySelector('[data-exact-alarm]')?.addEventListener('click', async () => {
    const res = await openExactAlarmSettings();
    if (!res.native) {
      toast('需在 Android 客户端内打开精确闹钟设置');
      return;
    }
    if (!res.ok) {
      toast(res.reason || '请在系统设置 → 应用 → 七遍词 中开启闹钟权限');
    }
  });

  app.root.querySelector('[data-notif-channel]')?.addEventListener('click', async () => {
    const res = await openNotificationChannelSettings();
    if (!res.native) {
      toast('需在 Android 客户端内打开通知渠道设置');
      return;
    }
    if (!res.ok) {
      toast(res.reason || '请在系统设置 → 应用 → 七遍词 → 通知中查看');
    }
  });

  app.root.querySelector('[data-cloud-backup]')?.addEventListener('click', () => {
    app.navigate('cloud-backup');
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
      applyMotionPreference(next.animationsEnabled);
      if (next.reminder) syncReminder(true, next.reminderTime).catch(() => {});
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

function wireAiSettings(app) {
  app.root.querySelectorAll('[data-ai-models]').forEach((el) => {
    el.addEventListener('click', () => app.navigate('models'));
  });
  app.root.querySelector('[data-ai-history]')?.addEventListener('click', () => app.navigate('ai-history'));
  app.root.querySelector('[data-ai-perf]')?.addEventListener('click', () => app.navigate('ai-performance'));
  app.root.querySelector('[data-ai-diagnostics]')?.addEventListener('click', () => app.navigate('diagnostics'));

  app.root.querySelector('[data-setting="aiMode"]')?.addEventListener('change', async (e) => {
    await saveSettings({ aiMode: e.target.value });
    toast('回答模式已保存');
  });

  const saveFab = async (patch) => {
    const current = await getSettings();
    const next = { ...(current.aiFab || {}), ...patch };
    await saveSettings({ aiFab: next });
    await updateAiFabAppearance();
    const sizeText = next.size === 'small' ? '小号' : (next.size === 'large' ? '大号' : '中号');
    setDrawerSummary(app.root, 'ai-fab', next.enabled !== false ? `已显示 · ${sizeText}` : '已隐藏');
    return next;
  };

  app.root.querySelector('[data-setting="aiFabEnabled"]')?.addEventListener('change', async (e) => {
    await saveFab({ enabled: e.target.checked });
    toast(e.target.checked ? '已显示 AI 悬浮球' : '已隐藏 AI 悬浮球');
  });

  app.root.querySelectorAll('[data-fab-size-btn]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const size = btn.dataset.fabSizeBtn;
      await saveFab({ size });
      app.root.querySelectorAll('[data-fab-size-btn]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      toast(`悬浮球大小：${btn.textContent}号`);
    });
  });

  const opacity = app.root.querySelector('[data-fab-opacity]');
  opacity?.addEventListener('input', () => {
    updateAiFabAppearance();
  });
  opacity?.addEventListener('change', async () => {
    await saveFab({ opacity: Number(opacity.value) });
  });

  app.root.querySelector('[data-setting="aiFabText"]')?.addEventListener('change', async (e) => {
    await saveFab({ showText: e.target.checked });
  });

  app.root.querySelector('[data-fab-reset]')?.addEventListener('click', async () => {
    await saveFab({
      enabled: true,
      size: 'medium',
      opacity: 0.9,
      showText: true,
      xRatio: 0.92,
      yRatio: 0.72,
      edge: 'right',
    });
    const enableBox = app.root.querySelector('[data-setting="aiFabEnabled"]');
    if (enableBox) enableBox.checked = true;
    const textBox = app.root.querySelector('[data-setting="aiFabText"]');
    if (textBox) textBox.checked = true;
    if (opacity) opacity.value = '0.9';
    app.root.querySelectorAll('[data-fab-size-btn]').forEach((b) => {
      b.classList.toggle('active', b.dataset.fabSizeBtn === 'medium');
    });
    toast('已恢复悬浮球默认位置和大小');
  });
}

function openExportSheet(app) {
  const body = document.createElement('div');
  body.innerHTML = `
    <label class="check-row">
      <input type="checkbox" data-include-tts checked />
      <span><b>包含发音缓存</b><small>默认开；换手机后可直接离线播放已缓存的真人发音</small></span>
    </label>
    <label class="check-row">
      <input type="checkbox" data-include-keys />
      <span><b>包含语音密钥</b><small>默认关；打开后密钥会明文保存在备份里</small></span>
    </label>
    <div class="key-warn" data-key-warn hidden>密钥会以明文保存在备份里，不要把备份发给别人。</div>
    <div class="muted settings-note">备份包含：词库、句库、学习进度、复习进度、打卡、设置，以及可选的发音缓存。不包含：AI 聊天记录、离线词典库（换机请在「云端自动备份」单独上传/恢复词典或重新导入）、模型文件、模型校验记录。语音密钥默认不包含。</div>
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
