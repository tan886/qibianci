import { getSettings, saveSettings } from '../data/settings.js';
import { esc, toast, openSheet } from './dom.js';
import {
  getFreeConfig,
  normalizeFreeAccent,
  normalizeFreeRate,
} from '../platform/tts/freeOnline.js';
import {
  speakText,
  downloadTtsTexts,
  testProviderConnection,
  getProviderRuntime,
  normalizeProviderId,
} from '../platform/tts/engine.js';
import {
  getSystemTtsStatus,
  openSystemTtsSettings,
} from '../platform/tts/system.js';
import { collectAllTexts, collectBankTexts } from '../platform/ttsBulk.js';
import { getTtsStats, clearTtsCache } from '../data/ttsCache.js';

let cachedSystemTts = null;

function formatSystemStatusText(status, voices) {
  if (!status) return '展开「发音」或切换到手机本地语音时自动检测音色';
  const available = !!status?.available;
  const hasVoice = !!status?.hasEnglishVoice || voices.length > 0;
  const offlineCount = Number(status?.offlineVoiceCount ?? voices.filter((v) => !v.networkRequired).length);
  return available
    ? `可用 · ${status.engine || '系统 TTS'} · ${voices.length} 个英语音色${offlineCount ? `（其中 ${offlineCount} 个可离线）` : '（均需联网）'}`
    : (status?.error || (hasVoice ? '等待系统 TTS 初始化' : '缺少英语语音数据，请前往系统设置安装'));
}

function systemVoiceOptionsHtml(voices, selectedVoice) {
  const base = `<option value="" ${!selectedVoice ? 'selected' : ''}>系统默认英语音色</option>`;
  return base + (voices || []).map((v) => (
    `<option value="${esc(v.name)}" ${selectedVoice === v.name ? 'selected' : ''}>${esc(v.name)}（${esc(v.locale || v.language || 'en')}${v.networkRequired ? ' · 需联网' : ''}）</option>`
  )).join('');
}

async function fetchSystemTtsOnce({ force = false } = {}) {
  if (!force && cachedSystemTts) return cachedSystemTts;
  const status = await getSystemTtsStatus().catch(() => null);
  const voices = Array.isArray(status?.voices) ? status.voices : [];
  if (status) cachedSystemTts = { status, voices };
  return { status, voices };
}

function formatMb(bytes) {
  return (Number(bytes || 0) / 1024 / 1024).toFixed(1);
}

function resolveUiProvider(raw) {
  return normalizeProviderId(raw);
}

function providerDisplayName(provider) {
  return provider === 'system' ? '手机本地语音' : '在线语音';
}

function freeAccentShortLabel(settings = {}) {
  return normalizeFreeAccent(settings.freeAccent) === 'uk' ? '英音' : '美音';
}

function providerDrawerSummary(provider, settings = {}, countText = '') {
  if (provider === 'system') return '手机本地语音';
  const base = `在线语音（${freeAccentShortLabel(settings)}）`;
  const validCount = countText != null && countText !== '' && countText !== '—';
  return validCount ? `${base} · 已缓存 ${countText} 条` : base;
}

function sliderRow({ key, label, value, min, max, step = 1, attr = 'data-tts-range', suffix = '' }) {
  const numVal = Number(value);
  return `
    <div class="tts-slider-row">
      <span>${label}</span>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${numVal}" ${attr}="${key}" />
      <b data-tts-value="${key}">${numVal}${suffix}</b>
    </div>
  `;
}

function providerSwitch(provider) {
  return `
    <div class="tts-provider-switch">
      <button class="tts-provider-btn ${provider === 'free' ? 'active' : ''}" type="button" data-tts-provider="free">在线语音</button>
      <button class="tts-provider-btn ${provider === 'system' ? 'active' : ''}" type="button" data-tts-provider="system">手机本地语音</button>
    </div>
  `;
}

function freePanel(settings) {
  const accent = normalizeFreeAccent(settings.freeAccent);
  const rate = normalizeFreeRate(settings.freeRate);
  return `
    <div class="tts-provider-panel" data-tts-panel="free">
      <div class="tts-hint free-tts-hint">
        装上即用 · 无需填写任何密钥，自动从有道 / 百度词典等多源获取真人发音，播过一次即存入本机离线缓存；完全断网且未缓存时自动回退手机本地语音。
      </div>
      <div class="tts-field">
        <span>发音口音</span>
        <div class="free-accent-switch">
          <button class="free-accent-btn ${accent === 'us' ? 'active' : ''}" type="button" data-free-accent="us">美音 (US)</button>
          <button class="free-accent-btn ${accent === 'uk' ? 'active' : ''}" type="button" data-free-accent="uk">英音 (UK)</button>
        </div>
      </div>
      ${sliderRow({ key: 'freeRate', label: '播放语速', value: rate, min: 0.75, max: 1.35, step: 0.05, attr: 'data-free-range', suffix: 'x' })}
      <div class="tts-key-hint">调整语速实时生效，无需重新下载已缓存的离线音频。切换美音/英音会分别缓存，互不覆盖。</div>
      <div class="tts-inline-btns">
        <button class="mini-chip" type="button" data-free-audition>试听 apple</button>
        <button class="mini-chip" type="button" data-free-test>检测在线音源</button>
      </div>
    </div>
  `;
}

function systemPanel(settings, status, voices) {
  const stateText = formatSystemStatusText(status, voices || []);
  const options = systemVoiceOptionsHtml(voices || [], settings.systemVoice || '');
  return `
    <div class="tts-provider-panel" data-tts-panel="system">
      <div class="tts-hint">
        直接使用手机系统 TextToSpeech，不需要联网请求，也不占用本地发音缓存。
        是否能离线朗读取决于手机是否已安装对应英语语音数据。
      </div>
      <div class="key-warn" data-system-status>${esc(stateText)}</div>
      <label class="tts-label">英语音色</label>
      <select class="tts-select" data-system-voice>
        ${options}
      </select>
      ${sliderRow({ key: 'systemRate', label: '语速 Rate', value: settings.systemRate ?? 0.9, min: 0.5, max: 1.5, step: 0.05, attr: 'data-system-range' })}
      ${sliderRow({ key: 'systemPitch', label: '音调 Pitch', value: settings.systemPitch ?? 1, min: 0.5, max: 1.5, step: 0.05, attr: 'data-system-range' })}
      <div class="tts-inline-btns">
        <button class="mini-chip" type="button" data-system-test>检测系统语音</button>
        <button class="mini-chip" type="button" data-system-audition>试听 apple</button>
        <button class="mini-chip" type="button" data-system-refresh>刷新音色</button>
        <button class="mini-chip" type="button" data-system-settings>打开系统语音设置</button>
      </div>
      <div class="key-warn">
        如果显示缺少英语语音数据，请点“打开系统语音设置”，安装英语（美国/英国）语音包。
      </div>
    </div>
  `;
}

function buildTtsSection(settings, {
  stats = null,
  systemStatus = null,
  systemVoices = [],
  options = {},
} = {}) {
  const provider = resolveUiProvider(settings.ttsProvider);
  const providerName = providerDisplayName(provider);
  const providerLabel = `当前：${providerName}`;
  const countStr = stats ? String(stats.count) : '—';
  const sizeStr = stats ? formatMb(stats.bytes) : '—';
  const summary = providerDrawerSummary(provider, settings, stats ? String(stats.count) : '');
  const innerHtml = `
      <div class="card settings-card tts-card">
        <div class="tts-key-head">
          <b>语音服务</b>
          <span class="tts-current-provider" data-tts-current>${providerLabel}</span>
        </div>
        ${providerSwitch(provider)}
        ${freePanel(settings)}
        ${systemPanel(settings, systemStatus, systemVoices)}

        ${provider === 'system' ? '' : `
        <div class="tts-divider"></div>
        <div class="tts-cache-line">
          <span>已缓存发音 <b data-tts-count>${countStr}</b> 个 · 占用 <b data-tts-size>${sizeStr}</b> MB</span>
        </div>
        <div class="tts-inline-btns">
          <button class="mini-chip" type="button" data-tts-clear>清理发音缓存</button>
          <button class="mini-chip" type="button" data-tts-download-current>下载当前词库的全部发音</button>
          <button class="mini-chip" type="button" data-tts-download-all>下载所有词库的发音</button>
        </div>
        <div class="tts-progress" data-tts-progress hidden>
          <div class="tts-progress-text" data-tts-progress-text></div>
          <div class="tts-inline-btns">
            <button class="mini-chip" type="button" data-tts-pause>暂停</button>
            <button class="mini-chip" type="button" data-tts-cancel>取消</button>
          </div>
        </div>
        `}
      </div>`;
  const note = '默认使用免配置在线语音，安装即用并自动离线缓存真人 MP3；纯离线且未缓存时会自动回退手机本地语音。导出备份与坚果云每日备份默认包含全部发音缓存。';
  if (options?.embedded) {
    return { html: innerHtml, note, summary };
  }
  return `
    <div class="settings-group">
      <div class="settings-title">发音</div>
      ${innerHtml}
      <div class="muted settings-note">${note}</div>
    </div>
  `;
}

/** 同步骨架渲染：不等待音频缓存或原生 TTS IPC，用于设置页首帧秒开 */
export function ttsSettingsSkeleton(settings, options = {}) {
  return buildTtsSection(settings, {
    systemStatus: cachedSystemTts?.status || null,
    systemVoices: cachedSystemTts?.voices || [],
    options,
  });
}

export async function ttsSettingsHtml(settings, options = {}) {
  const [stats, sys] = await Promise.all([
    getTtsStats(),
    fetchSystemTtsOnce(),
  ]);
  return buildTtsSection(settings, {
    stats,
    systemStatus: sys.status,
    systemVoices: sys.voices,
    options,
  });
}

export async function ensureSystemTtsLoaded(app, settings = null, { force = false, isDisposed = () => false } = {}) {
  const statusEl = app.root.querySelector('[data-system-status]');
  const selectEl = app.root.querySelector('[data-system-voice]');
  if (force && statusEl) statusEl.textContent = '正在刷新系统语音…';
  const { status, voices } = await fetchSystemTtsOnce({ force });
  if (isDisposed()) return;
  if (statusEl) statusEl.textContent = formatSystemStatusText(status, voices);
  if (selectEl) {
    const latestVoice = settings?.systemVoice ?? selectEl.value ?? '';
    selectEl.innerHTML = systemVoiceOptionsHtml(voices, latestVoice);
  }
}

export async function hydrateTtsSettings(app, settings, { isDisposed = () => false } = {}) {
  const stats = await getTtsStats().catch(() => null);
  if (isDisposed() || !stats) return;
  const count = app.root.querySelector('[data-tts-count]');
  const size = app.root.querySelector('[data-tts-size]');
  if (count) count.textContent = String(stats.count);
  if (size) size.textContent = formatMb(stats.bytes);
  const provider = resolveUiProvider(settings.ttsProvider);
  if (provider !== 'system') {
    const drawerSummary = app.root.querySelector('[data-drawer-summary="tts"]');
    if (drawerSummary) drawerSummary.textContent = providerDrawerSummary(provider, settings, String(stats.count));
  }
}

function setPanelVisibility(app, provider, settings = null) {
  app.root.querySelectorAll('[data-tts-panel]').forEach((el) => {
    el.hidden = el.dataset.ttsPanel !== provider;
  });
  app.root.querySelectorAll('[data-tts-provider]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.ttsProvider === provider);
  });
  const providerName = providerDisplayName(provider);
  const current = app.root.querySelector('[data-tts-current]');
  if (current) {
    current.textContent = `当前：${providerName}`;
  }
  const drawerSummary = app.root.querySelector('[data-drawer-summary="tts"]');
  if (drawerSummary) {
    const countText = app.root.querySelector('[data-tts-count]')?.textContent;
    drawerSummary.textContent = providerDrawerSummary(provider, settings || app.__ttsSettings || {}, countText);
  }
}

function syncFreeAccentButtons(app, accent) {
  const norm = normalizeFreeAccent(accent);
  app.root.querySelectorAll('[data-free-accent]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.freeAccent === norm);
  });
}

async function refreshStats(app) {
  const stats = await getTtsStats();
  const count = app.root.querySelector('[data-tts-count]');
  const size = app.root.querySelector('[data-tts-size]');
  if (count) count.textContent = String(stats.count);
  if (size) size.textContent = formatMb(stats.bytes);
  const currentSettings = app.__ttsSettings || {};
  const current = resolveUiProvider(currentSettings.ttsProvider);
  if (current !== 'system') {
    const drawerSummary = app.root.querySelector('[data-drawer-summary="tts"]');
    if (drawerSummary) drawerSummary.textContent = providerDrawerSummary(current, currentSettings, String(stats.count));
  }
}

function confirmDownload(app, { title, texts, label }) {
  const settings = app.__ttsSettings || {};
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="sheet-info">
      <div class="sheet-kv"><span>范围</span><b>${esc(label)}</b></div>
      <div class="sheet-kv"><span>数量</span><b>${texts.length} 条</b></div>
      <div class="sheet-kv"><span>服务</span><b data-dl-provider>正在读取…</b></div>
      <div class="sheet-kv"><span>口音/参数</span><b data-dl-summary></b></div>
    </div>
    <p class="dialog-message">将自动预下载词库真人发音到本机离线缓存（免密钥、不扣费），下载后飞行模式也能离线播放；已有缓存会自动跳过。</p>
  `;
  const sheet = openSheet({
    title,
    body,
    footer: `
      <button class="btn-ghost" type="button" data-close>取消</button>
      <button class="btn-primary" type="button" data-start>开始下载</button>
    `,
  });
  const audition = document.createElement('button');
  audition.className = 'ghost-btn wide';
  audition.type = 'button';
  audition.textContent = '先试听';
  audition.style.marginTop = '10px';
  audition.addEventListener('click', async () => {
    const res = await speakText('apple', { settings });
    toast(res.ok ? '正在试听 apple' : (res.message || '试听失败'));
  });
  body.appendChild(audition);
  getProviderRuntime(settings).then(({ provider, config }) => {
    const p = body.querySelector('[data-dl-provider]');
    const s = body.querySelector('[data-dl-summary]');
    if (p) p.textContent = provider.label;
    if (s) s.textContent = provider.summary(config);
  }).catch(() => {});
  sheet.footer.querySelector('[data-close]').addEventListener('click', () => sheet.close());
  sheet.footer.querySelector('[data-start]').addEventListener('click', () => {
    sheet.close();
    startDownload(app, texts, label);
  });
}

let bulkState = null;

async function startDownload(app, texts, label) {
  if (bulkState) {
    toast('已有下载任务在进行');
    return;
  }
  bulkState = { cancelled: false };
  const progress = app.root.querySelector('[data-tts-progress]');
  const textEl = app.root.querySelector('[data-tts-progress-text]');
  const pause = app.root.querySelector('[data-tts-pause]');
  const cancel = app.root.querySelector('[data-tts-cancel]');
  if (progress) progress.hidden = false;
  const stop = () => {
    if (bulkState) bulkState.cancelled = true;
    toast('已暂停，已下载的发音会保留');
  };
  pause?.addEventListener('click', stop);
  cancel?.addEventListener('click', stop);
  app.setCleanup(() => {
    if (bulkState) bulkState.cancelled = true;
    bulkState = null;
  });

  const settings = app.__ttsSettings || await getSettings();
  const res = await downloadTtsTexts(texts, {
    settings,
    state: bulkState,
    onProgress: ({ done, total, failed, downloaded, already }) => {
      if (textEl) {
        textEl.textContent = `${label}：${done} / ${total} · 新下载 ${downloaded} · 已有 ${already} · 失败 ${failed}`;
      }
    },
  });
  bulkState = null;
  if (textEl) {
    const stoppedText = res.stopped === 'cancelled' ? '（已暂停）' : '';
    textEl.textContent = `完成：${res.done} / ${res.total} · 新下载 ${res.downloaded} · 已有 ${res.already} · 失败 ${res.failed} ${stoppedText}`;
  }
  await refreshStats(app);
  if (res.failed) {
    toast(`下载结束，${res.failed} 条失败`);
  } else if (!res.stopped) {
    toast('发音下载完成');
  }
}

export async function wireTtsSettings(app) {
  let settings = await getSettings();
  app.__ttsSettings = settings;
  const initialProvider = resolveUiProvider(settings.ttsProvider);
  setPanelVisibility(app, initialProvider, settings);
  syncFreeAccentButtons(app, settings.freeAccent);

  app.root.querySelectorAll('[data-tts-provider]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const provider = resolveUiProvider(btn.dataset.ttsProvider);
      await saveSettings({ ttsProvider: provider });
      settings = await getSettings();
      app.__ttsSettings = settings;
      setPanelVisibility(app, provider, settings);
      if (provider === 'system') {
        ensureSystemTtsLoaded(app, settings).catch(() => {});
      }
      toast(`已切换到${providerDisplayName(provider)}`);
    });
  });

  app.root.querySelectorAll('[data-free-accent]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const accent = normalizeFreeAccent(btn.dataset.freeAccent);
      await saveSettings({ ttsProvider: 'free', freeAccent: accent });
      settings = await getSettings();
      app.__ttsSettings = settings;
      syncFreeAccentButtons(app, accent);
      setPanelVisibility(app, 'free', settings);
      toast(`已切换为${accent === 'uk' ? '英音 (UK)' : '美音 (US)'}`);
    });
  });

  app.root.querySelectorAll('[data-free-range]').forEach((input) => {
    const key = input.dataset.freeRange;
    const valueEl = app.root.querySelector(`[data-tts-value="${key}"]`);
    input.addEventListener('input', () => {
      if (valueEl) valueEl.textContent = `${normalizeFreeRate(input.value)}x`;
    });
    input.addEventListener('change', async () => {
      await saveSettings({ [key]: normalizeFreeRate(input.value) });
      settings = await getSettings();
      app.__ttsSettings = settings;
    });
  });

  app.root.querySelector('[data-free-audition]')?.addEventListener('click', async () => {
    const cfg = await getFreeConfig(settings);
    await saveSettings({ ttsProvider: 'free', freeAccent: cfg.accent, freeRate: cfg.rate });
    settings = await getSettings();
    app.__ttsSettings = settings;
    const res = await speakText('apple', { settings });
    if (res.offlineFallback) {
      toast('当前离线或音源不可用，已回退手机本地语音');
    } else {
      toast(res.ok ? `正在试听 apple（${cfg.accent === 'uk' ? '英音' : '美音'}）` : (res.message || '试听失败'));
    }
    await refreshStats(app);
  });

  app.root.querySelector('[data-free-test]')?.addEventListener('click', async () => {
    const cfg = await getFreeConfig(settings);
    await saveSettings({ ttsProvider: 'free', freeAccent: cfg.accent, freeRate: cfg.rate });
    settings = await getSettings();
    app.__ttsSettings = settings;
    toast('正在检测在线音源…');
    const res = await testProviderConnection(settings);
    toast(res.ok ? '在线音源连接正常，可直接使用并离线缓存' : (res.message || '在线音源暂不可用'));
  });

  app.root.querySelector('[data-system-voice]')?.addEventListener('change', async (e) => {
    await saveSettings({ systemVoice: e.target.value || '' });
    app.__ttsSettings = await getSettings();
  });

  app.root.querySelectorAll('[data-system-range]').forEach((input) => {
    const key = input.dataset.systemRange;
    const valueEl = app.root.querySelector(`[data-tts-value="${key}"]`);
    input.addEventListener('input', () => {
      if (valueEl) valueEl.textContent = input.value;
    });
    input.addEventListener('change', async () => {
      await saveSettings({ [key]: Number(input.value) });
      app.__ttsSettings = await getSettings();
    });
  });

  app.root.querySelector('[data-system-test]')?.addEventListener('click', async () => {
    await saveSettings({ ttsProvider: 'system' });
    settings = await getSettings();
    app.__ttsSettings = settings;
    const res = await testProviderConnection(settings);
    toast(res.ok ? '手机本地语音可用' : (res.message || '系统语音不可用'));
  });

  app.root.querySelector('[data-system-audition]')?.addEventListener('click', async () => {
    await saveSettings({ ttsProvider: 'system' });
    settings = await getSettings();
    app.__ttsSettings = settings;
    const res = await speakText('apple', { settings });
    toast(res.ok ? '正在用手机本地语音播放 apple' : (res.message || '试听失败'));
  });

  app.root.querySelector('[data-system-refresh]')?.addEventListener('click', async () => {
    settings = await getSettings();
    app.__ttsSettings = settings;
    await ensureSystemTtsLoaded(app, settings, { force: true });
    toast('系统语音已刷新');
  });

  app.root.querySelector('[data-system-settings]')?.addEventListener('click', async () => {
    const res = await openSystemTtsSettings();
    if (!res.ok) toast(res.message || '无法打开系统语音设置');
  });

  app.root.querySelector('[data-tts-clear]')?.addEventListener('click', async () => {
    const current = await getSettings();
    const { provider, config } = await getProviderRuntime(current);
    const voiceId = String(provider.cacheParams(config).voiceId ?? '');
    const body = document.createElement('div');
    body.innerHTML = `
      <p class="dialog-message">清理后下次播放会重新联网免费缓存（已下载的其它口音缓存可按需保留）。</p>
      <button class="action-row" type="button" data-kind="other"><span>只清理非当前口音的缓存</span><span class="chev">›</span></button>
      <button class="action-row danger" type="button" data-kind="all"><span>清理全部发音缓存</span><span class="chev">›</span></button>
    `;
    const sheet = openSheet({ title: '清理发音缓存', body });
    body.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-kind]');
      if (!btn) return;
      const all = btn.dataset.kind === 'all';
      const n = all
        ? await clearTtsCache()
        : await clearTtsCache({ provider: provider.id, voiceId });
      sheet.close();
      toast(`已清理 ${n} 个发音缓存`);
      await refreshStats(app);
    });
  });

  app.root.querySelector('[data-tts-download-current]')?.addEventListener('click', async () => {
    settings = await getSettings();
    app.__ttsSettings = settings;
    const bankId = await app.getCurrentBankId();
    if (!bankId) {
      toast('还没有词库');
      return;
    }
    const texts = await collectBankTexts(bankId);
    if (!texts.length) {
      toast('当前词库没有可下载的词');
      return;
    }
    confirmDownload(app, { title: '下载当前词库发音', texts, label: '当前词库' });
  });

  app.root.querySelector('[data-tts-download-all]')?.addEventListener('click', async () => {
    settings = await getSettings();
    app.__ttsSettings = settings;
    const texts = await collectAllTexts();
    if (!texts.length) {
      toast('还没有可下载的词');
      return;
    }
    confirmDownload(app, { title: '下载所有词库发音', texts, label: '所有词库' });
  });
}
