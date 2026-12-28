import { getSettings, saveSettings } from '../data/settings.js';
import { esc, toast, openSheet } from './dom.js';
import {
  getFreeConfig,
  normalizeFreeAccent,
  normalizeFreeRate,
} from '../platform/tts/freeOnline.js';
import {
  getBaiduKeys,
  saveBaiduKeys,
} from '../platform/tts/baidu.js';
import {
  getTencentKeys,
  saveTencentKeys,
  TENCENT_VOICE_PRESETS,
  TENCENT_TTS_VERSION,
} from '../platform/tts/tencent.js';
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

const BAIDU_PER_OPTIONS = [
  { value: 0, label: '度小美（女声，per=0）' },
  { value: 1, label: '度小宇（男声，per=1）' },
  { value: 3, label: '度逍遥基础（per=3）' },
  { value: 4, label: '度丫丫（童声，per=4）' },
];

const TENCENT_VOICE_LIST_URL = 'https://cloud.tencent.com/document/product/1073/92668';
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

function baiduPerLabel(per) {
  return BAIDU_PER_OPTIONS.find((o) => Number(o.value) === Number(per))?.label || `自定义 per=${per}`;
}

function tencentVoiceLabel(voiceType) {
  return TENCENT_VOICE_PRESETS.find((o) => Number(o.value) === Number(voiceType))?.label
    || `自定义 VoiceType=${voiceType}`;
}

function resolveUiProvider(raw) {
  return normalizeProviderId(raw);
}

function providerDisplayName(provider) {
  if (provider === 'free') return '免配置在线语音';
  if (provider === 'tencent') return '腾讯云语音';
  if (provider === 'system') return '手机本地语音';
  return '百度语音';
}

function freeAccentShortLabel(settings = {}) {
  return normalizeFreeAccent(settings.freeAccent) === 'uk' ? '英音' : '美音';
}

function providerDrawerSummary(provider, settings = {}, countText = '') {
  if (provider === 'system') return '手机本地语音';
  const base = provider === 'free'
    ? `免配置在线（${freeAccentShortLabel(settings)}）`
    : providerDisplayName(provider);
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
      <button class="tts-provider-btn ${provider === 'free' ? 'active' : ''}" type="button" data-tts-provider="free">免配置在线</button>
      <button class="tts-provider-btn ${provider === 'system' ? 'active' : ''}" type="button" data-tts-provider="system">手机本地</button>
      <button class="tts-provider-btn ${provider === 'baidu' ? 'active' : ''}" type="button" data-tts-provider="baidu">百度密钥</button>
      <button class="tts-provider-btn ${provider === 'tencent' ? 'active' : ''}" type="button" data-tts-provider="tencent">腾讯密钥</button>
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
        直接使用手机系统 TextToSpeech，不需要百度/腾讯密钥，不发起网络请求。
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
        系统 TTS 不写入百度/腾讯云缓存，也不消耗云端额度。
      </div>
    </div>
  `;
}

function baiduPanel(settings, keys) {
  const per = Number(settings.ttsPer) || 0;
  const isPreset = BAIDU_PER_OPTIONS.some((o) => o.value === per);
  const custom = !!settings.ttsCustomPer || !isPreset;
  return `
    <div class="tts-provider-panel" data-tts-panel="baidu">
      <div class="tts-key-head">
        <b>百度语音合成</b>
        <button class="tts-show-keys" type="button" data-show-baidu-keys>显示密钥</button>
      </div>
      <div class="tts-key-hint">百度智能云 → 语音合成应用 → API Key / Secret Key。密钥只保存在本机，不写入源码。</div>
      <input class="text-input tts-input" type="password" data-baidu-key="apiKey" placeholder="API Key" value="${esc(keys.apiKey)}" autocomplete="off" />
      <input class="text-input tts-input" type="password" data-baidu-key="secretKey" placeholder="Secret Key" value="${esc(keys.secretKey)}" autocomplete="off" />
      <div class="tts-inline-btns">
        <button class="mini-chip" type="button" data-baidu-test>保存并测试连接</button>
        <button class="mini-chip" type="button" data-baidu-audition>试听 apple</button>
      </div>

      <div class="tts-field">
        <span>发音人</span>
        <select class="tts-select" data-tts-per>
          ${BAIDU_PER_OPTIONS.map((o) => `<option value="${o.value}" ${per === o.value && !custom ? 'selected' : ''}>${o.label}</option>`).join('')}
          <option value="custom" ${custom ? 'selected' : ''}>自定义 per 值</option>
        </select>
      </div>
      <div class="tts-field ${custom ? '' : 'hidden'}" data-tts-custom-wrap>
        <span>自定义 per</span>
        <input class="tts-number" type="number" min="0" max="9" step="1" data-tts-custom value="${per}" />
      </div>
      ${sliderRow({ key: 'ttsSpd', label: '语速 spd', value: settings.ttsSpd, min: 0, max: 15 })}
      ${sliderRow({ key: 'ttsPit', label: '音调 pit', value: settings.ttsPit, min: 0, max: 15 })}
      ${sliderRow({ key: 'ttsVol', label: '音量 vol', value: settings.ttsVol, min: 0, max: 15 })}
      <div class="tts-key-hint">换发音人或参数后相当于换一套缓存，旧音色缓存会保留。</div>
    </div>
  `;
}

function tencentPanel(settings, keys) {
  const voiceType = Number(settings.tencentVoiceType) || 101050;
  const preset = TENCENT_VOICE_PRESETS.some((o) => Number(o.value) === voiceType);
  return `
    <div class="tts-provider-panel" data-tts-panel="tencent">
      <div class="tts-key-head">
        <b>腾讯云语音合成</b>
        <button class="tts-show-keys" type="button" data-show-tencent-keys>显示密钥</button>
      </div>
      <div class="tts-key-hint">腾讯云控制台 → 访问管理 → API 密钥；语音合成需在控制台开通。接口：TextToVoice（${TENCENT_TTS_VERSION}，TC3-HMAC-SHA256）。</div>
      <input class="text-input tts-input" type="text" data-tencent-key="appId" placeholder="AppID（控制台账号 ID，可选）" value="${esc(keys.appId)}" autocomplete="off" />
      <input class="text-input tts-input" type="password" data-tencent-key="secretId" placeholder="SecretId" value="${esc(keys.secretId)}" autocomplete="off" />
      <input class="text-input tts-input" type="password" data-tencent-key="secretKey" placeholder="SecretKey" value="${esc(keys.secretKey)}" autocomplete="off" />
      <div class="tts-inline-btns">
        <button class="mini-chip" type="button" data-tencent-test>保存并测试连接</button>
        <button class="mini-chip" type="button" data-tencent-audition>试听当前音色</button>
        <a class="mini-chip" href="${TENCENT_VOICE_LIST_URL}" target="_blank" rel="noopener">腾讯云官方音色列表</a>
      </div>

      <div class="tts-field">
        <span>常用音色</span>
        <select class="tts-select" data-tencent-preset>
          ${TENCENT_VOICE_PRESETS.map((o) => `<option value="${o.value}" ${Number(o.value) === voiceType ? 'selected' : ''}>${o.label}</option>`).join('')}
          <option value="custom" ${preset ? '' : 'selected'}>自定义 VoiceType</option>
        </select>
      </div>
      <div class="tts-field">
        <span>VoiceType</span>
        <input class="tts-number" type="number" min="1" max="999999999" step="1" data-tencent-voice value="${voiceType}" />
      </div>
      <div class="tts-field">
        <span>语言</span>
        <select class="tts-select" data-tencent-language>
          <option value="2" ${Number(settings.tencentLanguage) !== 1 ? 'selected' : ''}>英文（PrimaryLanguage=2）</option>
          <option value="1" ${Number(settings.tencentLanguage) === 1 ? 'selected' : ''}>中文（PrimaryLanguage=1）</option>
        </select>
      </div>
      ${sliderRow({ key: 'tencentSpeed', label: '语速 Speed', value: settings.tencentSpeed, min: -2, max: 6, step: 0.1, attr: 'data-tencent-range' })}
      ${sliderRow({ key: 'tencentVolume', label: '音量 Volume', value: settings.tencentVolume, min: -10, max: 10, attr: 'data-tencent-range' })}
      <div class="tts-field">
        <span>采样率</span>
        <select class="tts-select" data-tencent-sample>
          <option value="16000" ${Number(settings.tencentSampleRate) !== 8000 && Number(settings.tencentSampleRate) !== 24000 ? 'selected' : ''}>16000（默认）</option>
          <option value="8000" ${Number(settings.tencentSampleRate) === 8000 ? 'selected' : ''}>8000</option>
          <option value="24000" ${Number(settings.tencentSampleRate) === 24000 ? 'selected' : ''}>24000（部分音色）</option>
        </select>
      </div>
      <div class="tts-field">
        <span>音频格式</span>
        <select class="tts-select" data-tencent-codec>
          <option value="mp3" ${String(settings.tencentCodec) !== 'wav' ? 'selected' : ''}>mp3（推荐）</option>
          <option value="wav" ${String(settings.tencentCodec) === 'wav' ? 'selected' : ''}>wav</option>
        </select>
      </div>
      <div class="key-warn">
        腾讯云不同音色计费不同：英文可选 VoiceType 101050（精品音色，相对低）、501008/501009（大模型音色，单价更高）。
        默认 101050 是英文音色；请在腾讯云控制台确认音色权限与计费规则，试听和测试连接会消耗少量额度。
      </div>
    </div>
  `;
}

function buildTtsSection(settings, {
  baiduKeys = { apiKey: '', secretKey: '' },
  tencentKeys = { appId: '', secretId: '', secretKey: '' },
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
        ${baiduPanel(settings, baiduKeys)}
        ${tencentPanel(settings, tencentKeys)}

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
  const note = '默认使用免配置在线语音，安装即用并自动离线缓存真人 MP3；百度/腾讯云自定义密钥与音色参数分别保存，切换服务不会清空既有配置。导出备份与坚果云每日备份默认包含全部发音缓存、不包含任何密钥。';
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

/** 同步骨架渲染：不等待任何密钥、音频缓存或原生 TTS IPC，用于设置页首帧秒开 */
export function ttsSettingsSkeleton(settings, options = {}) {
  return buildTtsSection(settings, {
    systemStatus: cachedSystemTts?.status || null,
    systemVoices: cachedSystemTts?.voices || [],
    options,
  });
}

export async function ttsSettingsHtml(settings, options = {}) {
  const [baiduKeys, tencentKeys, stats, sys] = await Promise.all([
    getBaiduKeys(),
    getTencentKeys(),
    getTtsStats(),
    fetchSystemTtsOnce(),
  ]);
  return buildTtsSection(settings, {
    baiduKeys,
    tencentKeys,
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
  const [baiduKeys, tencentKeys, stats] = await Promise.all([
    getBaiduKeys().catch(() => ({ apiKey: '', secretKey: '' })),
    getTencentKeys().catch(() => ({ appId: '', secretId: '', secretKey: '' })),
    getTtsStats().catch(() => null),
  ]);
  if (isDisposed()) return;
  const setVal = (sel, val) => {
    const el = app.root.querySelector(sel);
    if (el && document.activeElement !== el) el.value = val || '';
  };
  setVal('[data-baidu-key="apiKey"]', baiduKeys.apiKey);
  setVal('[data-baidu-key="secretKey"]', baiduKeys.secretKey);
  setVal('[data-tencent-key="appId"]', tencentKeys.appId);
  setVal('[data-tencent-key="secretId"]', tencentKeys.secretId);
  setVal('[data-tencent-key="secretKey"]', tencentKeys.secretKey);
  if (stats) {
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

function readBaiduForm(app) {
  const apiKey = app.root.querySelector('[data-baidu-key="apiKey"]')?.value?.trim() || '';
  const secretKey = app.root.querySelector('[data-baidu-key="secretKey"]')?.value?.trim() || '';
  const perSelect = app.root.querySelector('[data-tts-per]')?.value || '0';
  const customPer = Number(app.root.querySelector('[data-tts-custom]')?.value);
  const per = perSelect === 'custom' ? (Number.isFinite(customPer) ? customPer : 0) : Number(perSelect);
  const spd = Number(app.root.querySelector('[data-tts-range="ttsSpd"]')?.value ?? 5);
  const pit = Number(app.root.querySelector('[data-tts-range="ttsPit"]')?.value ?? 5);
  const vol = Number(app.root.querySelector('[data-tts-range="ttsVol"]')?.value ?? 5);
  return {
    apiKey, secretKey, per, spd, pit, vol,
    ttsCustomPer: perSelect === 'custom',
  };
}

function readTencentForm(app) {
  return {
    appId: app.root.querySelector('[data-tencent-key="appId"]')?.value?.trim() || '',
    secretId: app.root.querySelector('[data-tencent-key="secretId"]')?.value?.trim() || '',
    secretKey: app.root.querySelector('[data-tencent-key="secretKey"]')?.value?.trim() || '',
    voiceType: Math.max(1, Math.floor(Number(app.root.querySelector('[data-tencent-voice]')?.value) || 101050)),
    language: Number(app.root.querySelector('[data-tencent-language]')?.value) === 1 ? 1 : 2,
    speed: Number(app.root.querySelector('[data-tencent-range="tencentSpeed"]')?.value ?? 0),
    volume: Number(app.root.querySelector('[data-tencent-range="tencentVolume"]')?.value ?? 0),
    sampleRate: Number(app.root.querySelector('[data-tencent-sample]')?.value) || 16000,
    codec: app.root.querySelector('[data-tencent-codec]')?.value || 'mp3',
  };
}

function confirmDownload(app, { title, texts, label }) {
  const settings = app.__ttsSettings || {};
  const providerId = resolveUiProvider(settings.ttsProvider);
  const tipMsg = providerId === 'free'
    ? '将自动预下载词库真人发音到本机离线缓存（免密钥、不扣费），下载后飞行模式也能离线播放；已有缓存会自动跳过。'
    : '换服务商或音色后需要重新下载；旧缓存仍会保留。建议先试听再批量下载，避免白白消耗额度。';
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="sheet-info">
      <div class="sheet-kv"><span>范围</span><b>${esc(label)}</b></div>
      <div class="sheet-kv"><span>数量</span><b>${texts.length} 条</b></div>
      <div class="sheet-kv"><span>服务</span><b data-dl-provider>正在读取…</b></div>
      <div class="sheet-kv"><span>音色/参数</span><b data-dl-summary></b></div>
    </div>
    <p class="dialog-message">${tipMsg}</p>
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
    const text = Number(settings.tencentLanguage) === 1 && settings.ttsProvider === 'tencent' ? '你好' : 'apple';
    const res = await speakText(text, { settings });
    toast(res.ok ? `正在试听 ${text}` : (res.message || '试听失败'));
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
    const stoppedText = res.stopped === 'quota'
      ? '（额度/权限错误已停止）'
      : (res.stopped === 'cancelled' ? '（已暂停）' : '');
    textEl.textContent = `完成：${res.done} / ${res.total} · 新下载 ${res.downloaded} · 已有 ${res.already} · 失败 ${res.failed} ${stoppedText}`;
  }
  await refreshStats(app);
  if (res.stopped === 'quota') {
    toast(res.message || '额度或权限错误，下载已停止');
  } else if (res.failed) {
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
    toast('正在检测免配置在线音源…');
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

  app.root.querySelector('[data-show-baidu-keys]')?.addEventListener('click', (e) => {
    const inputs = app.root.querySelectorAll('[data-baidu-key]');
    const show = inputs[0]?.type === 'password';
    inputs.forEach((input) => { input.type = show ? 'text' : 'password'; });
    e.currentTarget.textContent = show ? '隐藏密钥' : '显示密钥';
  });

  app.root.querySelector('[data-show-tencent-keys]')?.addEventListener('click', (e) => {
    const inputs = app.root.querySelectorAll('[data-tencent-key="secretId"], [data-tencent-key="secretKey"]');
    const show = inputs[0]?.type === 'password';
    inputs.forEach((input) => { input.type = show ? 'text' : 'password'; });
    e.currentTarget.textContent = show ? '隐藏密钥' : '显示密钥';
  });

  app.root.querySelectorAll('[data-tts-range]').forEach((input) => {
    const key = input.dataset.ttsRange;
    const valueEl = app.root.querySelector(`[data-tts-value="${key}"]`);
    input.addEventListener('input', () => {
      if (valueEl) valueEl.textContent = input.value;
    });
    input.addEventListener('change', async () => {
      await saveSettings({ [key]: Number(input.value) });
      app.__ttsSettings = await getSettings();
    });
  });

  app.root.querySelectorAll('[data-tencent-range]').forEach((input) => {
    const key = input.dataset.tencentRange;
    const valueEl = app.root.querySelector(`[data-tts-value="${key}"]`);
    input.addEventListener('input', () => {
      if (valueEl) valueEl.textContent = input.value;
    });
    input.addEventListener('change', async () => {
      await saveSettings({ [key]: Number(input.value) });
      app.__ttsSettings = await getSettings();
    });
  });

  app.root.querySelector('[data-tts-per]')?.addEventListener('change', async (e) => {
    const custom = e.target.value === 'custom';
    const patch = custom
      ? { ttsCustomPer: true }
      : { ttsCustomPer: false, ttsPer: Number(e.target.value) };
    await saveSettings(patch);
    app.__ttsSettings = await getSettings();
    const wrap = app.root.querySelector('[data-tts-custom-wrap]');
    if (wrap) wrap.classList.toggle('hidden', !custom);
  });

  app.root.querySelector('[data-tts-custom]')?.addEventListener('change', async (e) => {
    const value = Math.max(0, Math.min(9, Math.floor(Number(e.target.value) || 0)));
    e.target.value = value;
    await saveSettings({ ttsPer: value, ttsCustomPer: true });
    app.__ttsSettings = await getSettings();
  });

  app.root.querySelector('[data-tencent-preset]')?.addEventListener('change', async (e) => {
    if (e.target.value === 'custom') return;
    const voiceType = Number(e.target.value);
    await saveSettings({ tencentVoiceType: voiceType });
    app.__ttsSettings = await getSettings();
    const input = app.root.querySelector('[data-tencent-voice]');
    if (input) input.value = voiceType;
  });

  app.root.querySelector('[data-tencent-voice]')?.addEventListener('change', async (e) => {
    const value = Math.max(1, Math.floor(Number(e.target.value) || 101050));
    e.target.value = value;
    await saveSettings({ tencentVoiceType: value });
    app.__ttsSettings = await getSettings();
    const preset = app.root.querySelector('[data-tencent-preset]');
    if (preset) preset.value = TENCENT_VOICE_PRESETS.some((o) => Number(o.value) === value) ? String(value) : 'custom';
  });

  app.root.querySelector('[data-tencent-language]')?.addEventListener('change', async (e) => {
    await saveSettings({ tencentLanguage: Number(e.target.value) === 1 ? 1 : 2 });
    app.__ttsSettings = await getSettings();
  });

  app.root.querySelector('[data-tencent-sample]')?.addEventListener('change', async (e) => {
    await saveSettings({ tencentSampleRate: Number(e.target.value) || 16000 });
    app.__ttsSettings = await getSettings();
  });

  app.root.querySelector('[data-tencent-codec]')?.addEventListener('change', async (e) => {
    await saveSettings({ tencentCodec: e.target.value === 'wav' ? 'wav' : 'mp3' });
    app.__ttsSettings = await getSettings();
  });

  app.root.querySelector('[data-baidu-test]')?.addEventListener('click', async () => {
    const form = readBaiduForm(app);
    await saveBaiduKeys(form.apiKey, form.secretKey);
    await saveSettings({
      ttsPer: form.per,
      ttsSpd: form.spd,
      ttsPit: form.pit,
      ttsVol: form.vol,
      ttsCustomPer: form.ttsCustomPer,
    });
    settings = await getSettings();
    app.__ttsSettings = settings;
    if (!form.apiKey || !form.secretKey) {
      toast('请先填写百度 API Key 和 Secret Key');
      return;
    }
    const res = await testProviderConnection(settings);
    toast(res.ok ? '百度语音连接成功' : (res.message || '连接失败'));
  });

  app.root.querySelector('[data-tencent-test]')?.addEventListener('click', async () => {
    const form = readTencentForm(app);
    await saveTencentKeys(form);
    await saveSettings({
      tencentVoiceType: form.voiceType,
      tencentLanguage: form.language,
      tencentSpeed: form.speed,
      tencentVolume: form.volume,
      tencentSampleRate: form.sampleRate,
      tencentCodec: form.codec,
    });
    settings = await getSettings();
    app.__ttsSettings = settings;
    if (!form.secretId || !form.secretKey) {
      toast('请先填写腾讯云 SecretId 和 SecretKey');
      return;
    }
    toast('正在测试腾讯云连接，会合成一小段音频…');
    const res = await testProviderConnection(settings);
    toast(res.ok ? '腾讯云语音连接成功' : (res.message || '连接失败'));
  });

  app.root.querySelector('[data-baidu-audition]')?.addEventListener('click', async () => {
    const form = readBaiduForm(app);
    await saveBaiduKeys(form.apiKey, form.secretKey);
    await saveSettings({
      ttsPer: form.per,
      ttsSpd: form.spd,
      ttsPit: form.pit,
      ttsVol: form.vol,
      ttsCustomPer: form.ttsCustomPer,
      ttsProvider: 'baidu',
    });
    settings = await getSettings();
    app.__ttsSettings = settings;
    const res = await speakText('apple', { settings });
    toast(res.ok ? '正在播放 apple' : (res.message || '试听失败'));
    await refreshStats(app);
  });

  app.root.querySelector('[data-tencent-audition]')?.addEventListener('click', async () => {
    const form = readTencentForm(app);
    await saveTencentKeys(form);
    await saveSettings({
      tencentVoiceType: form.voiceType,
      tencentLanguage: form.language,
      tencentSpeed: form.speed,
      tencentVolume: form.volume,
      tencentSampleRate: form.sampleRate,
      tencentCodec: form.codec,
      ttsProvider: 'tencent',
    });
    settings = await getSettings();
    app.__ttsSettings = settings;
    const text = form.language === 1 ? '你好' : 'apple';
    const res = await speakText(text, { settings });
    toast(res.ok ? `正在试听 ${text}` : (res.message || '试听失败'));
    await refreshStats(app);
  });

  app.root.querySelector('[data-tts-clear]')?.addEventListener('click', async () => {
    const current = await getSettings();
    const { provider, config } = await getProviderRuntime(current);
    const voiceId = String(provider.cacheParams(config).voiceId ?? '');
    const hintText = provider.id === 'free'
      ? '清理后下次播放会重新联网免费缓存（已下载的其它口音或服务商缓存可按需保留）。'
      : '清理后播放会重新联网下载并消耗额度。';
    const body = document.createElement('div');
    body.innerHTML = `
      <p class="dialog-message">${hintText}</p>
      <button class="action-row" type="button" data-kind="other"><span>只清理当前服务商非当前音色/口音的缓存</span><span class="chev">›</span></button>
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
