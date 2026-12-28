import { kvGet, kvSet } from '../../data/db.js';
import { getSettings, saveSettings, SETTINGS_KEY } from '../../data/settings.js';
import {
  normalizeTtsText,
  cacheKeysFor,
  getTtsEntry,
  putTtsEntry,
} from '../../data/ttsCache.js';
import {
  FREE_PROVIDER_ID,
  FREE_PROVIDER_LABEL,
  getFreeConfig,
  isFreeConfigured,
  splitTextForFreeTts,
  synthesizeFreeOnlineSegment,
  testFreeConnection,
  freeCacheParams,
  freeSummary,
  normalizeFreeRate,
} from './freeOnline.js';
import {
  BAIDU_PROVIDER_ID,
  BAIDU_PROVIDER_LABEL,
  getBaiduConfig,
  getBaiduKeys,
  isBaiduConfigured,
  splitBaiduText,
  synthesizeBaidu,
  testBaiduConnection,
  baiduCacheParams,
  baiduSummary,
} from './baidu.js';
import {
  getTencentConfig,
  getTencentKeys,
  isTencentConfigured,
  splitTextForTencent,
  synthesizeTencentSegment,
  testTencentConnection,
} from './tencent.js';
import {
  getSystemTtsStatus,
  isSystemTtsSupported,
  speakSystem,
  stopSystemTts,
} from './system.js';

export const TTS_PROVIDER_FREE = FREE_PROVIDER_ID;
export const TTS_PROVIDER_BAIDU = BAIDU_PROVIDER_ID;
export const TTS_PROVIDER_TENCENT = 'tencent';
export const TTS_PROVIDER_SYSTEM = 'system';

const TTS_FREE_MIGRATION_KEY = 'ttsFreeMigratedV1';

const PROVIDERS = {
  [FREE_PROVIDER_ID]: {
    id: FREE_PROVIDER_ID,
    label: FREE_PROVIDER_LABEL,
    getConfig: getFreeConfig,
    isConfigured: isFreeConfigured,
    splitText: splitTextForFreeTts,
    synthesize: synthesizeFreeOnlineSegment,
    test: testFreeConnection,
    cacheParams: freeCacheParams,
    summary: freeSummary,
  },
  [BAIDU_PROVIDER_ID]: {
    id: BAIDU_PROVIDER_ID,
    label: BAIDU_PROVIDER_LABEL,
    getConfig: getBaiduConfig,
    isConfigured: isBaiduConfigured,
    splitText: splitBaiduText,
    synthesize: synthesizeBaidu,
    test: testBaiduConnection,
    cacheParams: baiduCacheParams,
    summary: baiduSummary,
  },
  [TTS_PROVIDER_TENCENT]: {
    id: TTS_PROVIDER_TENCENT,
    label: '腾讯云语音',
    getConfig: getTencentConfig,
    isConfigured: isTencentConfigured,
    splitText: splitTextForTencent,
    synthesize: synthesizeTencentSegment,
    test: testTencentConnection,
    cacheParams: (config) => ({
      voiceId: String(config.voiceType),
      speed: config.speed,
      volume: config.volume,
      pitch: null,
      language: String(config.language),
      format: config.codec || 'mp3',
    }),
    summary: (config) => `VoiceType ${config.voiceType} · Speed ${config.speed} · Volume ${config.volume} · ${config.language === 1 ? '中文' : '英文'}`,
  },
  [TTS_PROVIDER_SYSTEM]: {
    id: TTS_PROVIDER_SYSTEM,
    label: '手机本地语音',
    getConfig: async (settings) => ({
      voice: String(settings.systemVoice || ''),
      rate: Number(settings.systemRate) || 0.9,
      pitch: Number.isFinite(Number(settings.systemPitch)) ? Number(settings.systemPitch) : 1,
      language: String(settings.systemLanguage || 'en-US'),
    }),
    isConfigured: () => isSystemTtsSupported(),
    splitText: (text) => [text],
    synthesize: async () => {
      throw new Error('手机本地语音不生成音频缓存');
    },
    test: async () => {
      const status = await getSystemTtsStatus();
      if (!status.available) throw new Error(status.error || '系统 TTS 不可用');
      if (!status.hasEnglishVoice) throw new Error('系统缺少英语语音数据，请前往系统设置安装');
    },
    cacheParams: (config) => ({
      voiceId: config.voice || 'system-default',
      speed: config.rate,
      volume: null,
      pitch: config.pitch,
      language: config.language,
      format: 'system',
    }),
    summary: (config) => `${config.voice || '系统默认英语音色'} · 语速 ${config.rate} · 音调 ${config.pitch}`,
  },
};

export function normalizeProviderId(value) {
  if (value === TTS_PROVIDER_TENCENT) return TTS_PROVIDER_TENCENT;
  if (value === TTS_PROVIDER_SYSTEM) return TTS_PROVIDER_SYSTEM;
  if (value === BAIDU_PROVIDER_ID) return BAIDU_PROVIDER_ID;
  return FREE_PROVIDER_ID;
}

/**
 * 覆盖升级一次性迁移：仅当旧版停留在未配置密钥的云端 TTS 时，自动切到「免配置在线语音」。
 * 已填写百度/腾讯密钥或已主动选择手机本地语音的用户配置保持不变。
 */
export async function migrateUnconfiguredCloudTtsToFree() {
  const migrated = await kvGet(TTS_FREE_MIGRATION_KEY, false);
  if (migrated) return false;
  const saved = await kvGet(SETTINGS_KEY, null);
  let shouldSwitch = false;
  const current = saved?.ttsProvider;
  if (!saved || !current || current === BAIDU_PROVIDER_ID) {
    const baiduKeys = await getBaiduKeys();
    if (!(baiduKeys.apiKey && baiduKeys.secretKey)) shouldSwitch = true;
  } else if (current === TTS_PROVIDER_TENCENT) {
    const tencentKeys = await getTencentKeys();
    if (!(tencentKeys.secretId && tencentKeys.secretKey)) shouldSwitch = true;
  }
  if (shouldSwitch) {
    await saveSettings({ ttsProvider: FREE_PROVIDER_ID });
  }
  await kvSet(TTS_FREE_MIGRATION_KEY, true);
  return shouldSwitch;
}

export function getActiveProviderId(settings = {}) {
  return normalizeProviderId(settings.ttsProvider);
}

export function getProviderMeta(provider) {
  return PROVIDERS[normalizeProviderId(provider)];
}

export async function getProviderRuntime(settingsInput = null) {
  const settings = settingsInput || await getSettings();
  const provider = getProviderMeta(settings.ttsProvider);
  const config = await provider.getConfig(settings);
  return { settings, provider, config, configured: provider.isConfigured(config) };
}

export async function testProviderConnection(settingsInput = null) {
  const { provider, config, configured } = await getProviderRuntime(settingsInput);
  if (!configured) {
    return {
      ok: false,
      message: provider.id === TTS_PROVIDER_SYSTEM
        ? '手机本地语音仅在 Android 应用中可用'
        : `请先填写${provider.label}的密钥`,
    };
  }
  try {
    if (provider.id === TTS_PROVIDER_SYSTEM) await provider.test();
    else if (provider.id === TTS_PROVIDER_TENCENT || provider.id === FREE_PROVIDER_ID) await provider.test(config);
    else await provider.test();
    return { ok: true, message: '连接成功' };
  } catch (err) {
    return { ok: false, message: err.message || '连接失败', code: err.code };
  }
}

async function findCached(provider, segment, cacheParams) {
  const { primary, legacy } = cacheKeysFor(provider.id, segment, cacheParams);
  const hit = await getTtsEntry(primary);
  if (hit) return hit;
  if (legacy) return getTtsEntry(legacy);
  return null;
}

export async function ensureTtsCached(text, {
  settings: settingsOverride = null,
  allowNetwork = true,
} = {}) {
  const normalized = normalizeTtsText(text);
  if (!normalized) return { ok: false, code: 'empty', message: '没有可朗读的文本' };
  const { provider, config, configured } = await getProviderRuntime(settingsOverride);
  if (provider.id === TTS_PROVIDER_SYSTEM) {
    return { ok: false, code: 'system', message: '手机本地语音直接朗读，不写入音频缓存' };
  }
  const segments = provider.splitText(normalized);
  if (!segments.length) return { ok: false, code: 'empty', message: '没有可朗读的文本' };
  const cacheParams = provider.cacheParams(config);
  const records = [];
  let downloaded = 0;

  for (const segment of segments) {
    const hit = await findCached(provider, segment, cacheParams);
    if (hit) {
      records.push(hit);
      continue;
    }
    if (!configured) {
      return { ok: false, code: 'no-key', message: `请先在设置里填写${provider.label}的密钥` };
    }
    if (!allowNetwork) {
      return { ok: false, code: 'offline', message: '这个词的发音还没下载，联网后再试' };
    }
    let bytes;
    try {
      bytes = await provider.synthesize(segment, config);
    } catch (err) {
      if (err?.code === 'network') {
        return { ok: false, code: 'offline', message: '这个词的发音还没下载，联网后再试', cause: err };
      }
      return {
        ok: false,
        code: err?.code || 'tts',
        message: err?.message || '语音合成失败',
      };
    }
    if (!bytes?.length) return { ok: false, code: 'tts', message: '语音合成返回了空音频' };
    const { primary } = cacheKeysFor(provider.id, segment, cacheParams);
    const blob = new Blob([bytes], { type: config.codec === 'wav' ? 'audio/wav' : 'audio/mp3' });
    const createdAt = Date.now();
    const row = await putTtsEntry({
      key: primary,
      blob,
      meta: {
        text: segment,
        provider: provider.id,
        ...cacheParams,
        createdAt,
      },
    });
    downloaded += 1;
    records.push(row);
  }
  return { ok: true, keys: records.map((r) => r.key), downloaded, records, provider: provider.id };
}

export async function getCachedTtsRecords(text, settingsInput = null) {
  const { provider, config } = await getProviderRuntime(settingsInput);
  if (provider.id === TTS_PROVIDER_SYSTEM) return null;
  const segments = provider.splitText(normalizeTtsText(text));
  const cacheParams = provider.cacheParams(config);
  const records = [];
  for (const segment of segments) {
    const hit = await findCached(provider, segment, cacheParams);
    if (!hit) return null;
    records.push(hit);
  }
  return records.length ? records : null;
}

/* ---------------- 播放 ---------------- */

let currentAudio = null;
let currentUrl = null;
let currentPlayId = 0;

export function stopPlaying() {
  currentPlayId += 1;
  if (currentAudio) {
    try {
      currentAudio.pause();
    } catch (err) {
      // ignore
    }
    currentAudio = null;
  }
  if (currentUrl) {
    URL.revokeObjectURL(currentUrl);
    currentUrl = null;
  }
  stopSystemTts().catch(() => {});
}

function playRecords(records, { playbackRate = 1 } = {}) {
  if (typeof Audio === 'undefined' || !records?.length) {
    return Promise.reject(new Error('当前环境不支持音频播放'));
  }
  stopPlaying();
  const playId = currentPlayId;
  return records.reduce((chain, record) => chain.then(() => new Promise((resolve, reject) => {
    if (playId !== currentPlayId) {
      resolve();
      return;
    }
    const blob = record.blob;
    if (!blob) {
      resolve();
      return;
    }
    const url = URL.createObjectURL(blob);
    currentUrl = url;
    const audio = new Audio(url);
    if (Number.isFinite(playbackRate) && Math.abs(playbackRate - 1) > 0.001) {
      try {
        if ('preservesPitch' in audio) audio.preservesPitch = true;
        audio.playbackRate = playbackRate;
      } catch (err) {
        // 忽略旧 WebView 语速设置异常
      }
    }
    currentAudio = audio;
    const cleanup = () => {
      if (currentUrl === url) {
        URL.revokeObjectURL(url);
        currentUrl = null;
      }
      if (currentAudio === audio) currentAudio = null;
    };
    audio.onended = () => {
      cleanup();
      resolve();
    };
    audio.onerror = () => {
      cleanup();
      reject(new Error('音频播放失败'));
    };
    audio.play().catch((err) => {
      cleanup();
      reject(err);
    });
  })), Promise.resolve());
}

/**
 * 未配置云端密钥时的系统语音回退参数。
 * 必须使用用户保存的 systemRate/systemPitch，禁止写死默认值，
 * 否则会出现“语速突然恢复默认”的错觉。
 */
function systemConfigFromSettings(settings = {}) {
  return {
    voice: String(settings.systemVoice || ''),
    rate: Number(settings.systemRate) || 0.9,
    pitch: Number.isFinite(Number(settings.systemPitch)) ? Number(settings.systemPitch) : 1,
    language: String(settings.systemLanguage || 'en-US'),
  };
}

let speakGeneration = 0;

/**
 * 统一朗读入口：按当前设置选择百度/腾讯云，先查缓存，再合成，再播放。
 * 未配置密钥时回退系统 TTS。
 */
export async function speakText(text, { settings: settingsOverride = null } = {}) {
  const normalized = normalizeTtsText(text);
  if (!normalized) return { ok: false, message: '没有可朗读的文本' };
  const gen = ++speakGeneration;
  stopPlaying();
  const settings = settingsOverride ? { ...(await getSettings()), ...settingsOverride } : await getSettings();
  const { provider, config, configured } = await getProviderRuntime(settings);

  if (provider.id === TTS_PROVIDER_SYSTEM) {
    const res = await speakSystem(normalized, config);
    if (gen !== speakGeneration) return { ok: true, superseded: true, provider: provider.id };
    return res.ok
      ? { ok: true, provider: provider.id, system: true }
      : { ok: false, message: res.message || '手机本地语音朗读失败', provider: provider.id };
  }

  const cached = await getCachedTtsRecords(normalized, settings);
  if (gen !== speakGeneration) return { ok: true, superseded: true };
  const playbackRate = provider.id === FREE_PROVIDER_ID ? normalizeFreeRate(config.rate) : 1;
  if (cached) {
    try {
      await playRecords(cached, { playbackRate });
      return { ok: true, fromCache: true, provider: provider.id };
    } catch (err) {
      return { ok: false, message: '音频播放失败' };
    }
  }

  if (!configured) {
    // 回退系统语音时同样走用户保存的语速/音调，不再使用写死的 0.9。
    const sys = await speakSystem(normalized, systemConfigFromSettings(settings));
    if (gen !== speakGeneration) return { ok: true, superseded: true, provider: provider.id };
    if (sys.ok) return { ok: true, system: true, provider: provider.id };
    return { ok: false, message: `请先在设置里填写${provider.label}的密钥`, provider: provider.id };
  }

  const res = await ensureTtsCached(normalized, { settings, allowNetwork: true });
  if (gen !== speakGeneration) return { ok: true, superseded: true };
  if (!res.ok) {
    if (provider.id === FREE_PROVIDER_ID) {
      const sys = await speakSystem(normalized, {
        ...systemConfigFromSettings(settings),
        language: config.accent === 'uk' ? 'en-GB' : 'en-US',
        rate: normalizeFreeRate(config.rate),
      });
      if (gen !== speakGeneration) return { ok: true, superseded: true, provider: provider.id };
      if (sys.ok) return { ok: true, system: true, offlineFallback: true, provider: provider.id };
    }
    return { ok: false, message: res.message || '发音下载失败', code: res.code, provider: provider.id };
  }
  try {
    await playRecords(res.records, { playbackRate });
    return { ok: true, downloaded: res.downloaded > 0, provider: provider.id };
  } catch (err) {
    return { ok: false, message: '音频播放失败' };
  }
}

/** 后台预取，失败静默 */
export async function prefetchTts(texts, settingsOverride = null) {
  const settings = settingsOverride ? { ...(await getSettings()), ...settingsOverride } : await getSettings();
  const { provider, configured } = await getProviderRuntime(settings);
  if (provider.id === TTS_PROVIDER_SYSTEM) return;
  if (!configured) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const unique = [...new Set((texts || []).map(normalizeTtsText).filter(Boolean))];
  for (const text of unique) {
    try {
      await ensureTtsCached(text, { settings, allowNetwork: true });
    } catch (err) {
      return;
    }
  }
}

/**
 * 批量下载：并发 2，失败重试 3 次，额度/密钥错误立即停止。
 */
export async function downloadTtsTexts(texts, {
  settings: settingsOverride = null,
  onProgress,
  state = {},
} = {}) {
  const settings = settingsOverride ? { ...(await getSettings()), ...settingsOverride } : await getSettings();
  const { provider } = await getProviderRuntime(settings);
  const unique = [...new Set((texts || []).map(normalizeTtsText).filter(Boolean))];
  const total = unique.length;
  if (provider.id === TTS_PROVIDER_SYSTEM) {
    return { total, done: 0, failed: 0, downloaded: 0, already: 0, stopped: 'system', message: '手机本地语音不需要下载发音' };
  }
  let cursor = 0;
  let done = 0;
  let failed = 0;
  let downloaded = 0;
  let already = 0;
  let stopped = '';
  let lastMessage = '';

  async function worker() {
    for (;;) {
      if (state.cancelled || stopped) return;
      const index = cursor;
      cursor += 1;
      if (index >= unique.length) return;
      const text = unique[index];
      let ok = false;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (state.cancelled) return;
        const res = await ensureTtsCached(text, { settings, allowNetwork: true });
        if (res.ok) {
          ok = true;
          if (res.downloaded > 0) downloaded += 1;
          else already += 1;
          break;
        }
        lastMessage = res.message || lastMessage;
        if (res.code === 'quota' || res.code === 'no-key') {
          stopped = res.code;
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 500 * (2 ** attempt)));
      }
      if (!ok) failed += 1;
      done += 1;
      onProgress?.({
        done,
        total,
        failed,
        downloaded,
        already,
        stopped,
        message: lastMessage,
      });
    }
  }

  await Promise.all([worker(), worker()]);
  if (state.cancelled) stopped = 'cancelled';
  return { total, done, failed, downloaded, already, stopped, message: lastMessage };
}

export function providerSummary(provider, config) {
  return getProviderMeta(provider).summary(config);
}
