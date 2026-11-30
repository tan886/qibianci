import { CapacitorHttp } from '@capacitor/core';
import { kvGet, kvSet, kvDelete } from '../data/db.js';
import { getSettings, saveSettings } from '../data/settings.js';
import {
  ttsParams,
  ttsKey,
  normalizeTtsText,
  getTtsEntry,
  putTtsEntry,
} from '../data/ttsCache.js';

const KEYS_KEY = 'baiduKeys';
const TOKEN_KEY = 'baiduToken';
const CUID_KEY = 'ttsCuid';
const TOKEN_URL = 'https://aip.baidubce.com/oauth/2.0/token';
const TTS_URL = 'https://tsn.baidu.com/text2audio';
const MAX_SEGMENT_BYTES = 900;

export class TtsError extends Error {
  constructor(code, message, extra = {}) {
    super(message || code);
    this.code = code;
    Object.assign(this, extra);
  }
}

export function isQuotaCode(code) {
  return [17, 18, 19].includes(Number(code));
}

export function isTokenCode(code) {
  return [110, 111, 502].includes(Number(code));
}

export async function getBaiduKeys() {
  const value = await kvGet(KEYS_KEY, {});
  return {
    apiKey: String(value?.apiKey || ''),
    secretKey: String(value?.secretKey || ''),
  };
}

export async function saveBaiduKeys(apiKey, secretKey) {
  await kvSet(KEYS_KEY, {
    apiKey: String(apiKey || '').trim(),
    secretKey: String(secretKey || '').trim(),
  });
  await kvDelete(TOKEN_KEY);
}

export async function hasBaiduKeys() {
  const keys = await getBaiduKeys();
  return !!(keys.apiKey && keys.secretKey);
}

async function getCuid() {
  const saved = await kvGet(CUID_KEY, '');
  if (saved) return saved;
  const cuid = `qbc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  await kvSet(CUID_KEY, cuid);
  return cuid;
}

function base64ToBytes(base64) {
  const bin = atob(String(base64));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function headerValue(headers, name) {
  if (!headers) return '';
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return String(value);
  }
  return '';
}

function textFromBase64(value) {
  try {
    return new TextDecoder().decode(base64ToBytes(value));
  } catch (err) {
    return '';
  }
}

async function httpRequest(options) {
  try {
    return await CapacitorHttp.request(options);
  } catch (err) {
    throw new TtsError('network', '网络请求失败', { cause: err });
  }
}

function readErrorPayload(data, contentType) {
  if (data && typeof data === 'object') {
    if (data.err_no != null) return data;
    if (data.error || data.error_description) return data;
    return null;
  }
  if (typeof data === 'string') {
    let text = data;
    if (contentType.includes('json') && !text.trim().startsWith('{')) {
      text = textFromBase64(data);
    }
    const trimmed = text.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && (parsed.err_no != null || parsed.error)) return parsed;
      } catch (err) {
        return null;
      }
    }
  }
  return null;
}

let tokenMemory = null;

export async function getAccessToken({ force = false } = {}) {
  const keys = await getBaiduKeys();
  if (!keys.apiKey || !keys.secretKey) {
    throw new TtsError('no-key', '请先在设置里填写百度语音的密钥');
  }
  if (!force) {
    if (tokenMemory && tokenMemory.expiresAt > Date.now() + 60_000) return tokenMemory.token;
    const saved = await kvGet(TOKEN_KEY, null);
    if (saved?.token && Number(saved.expiresAt) > Date.now() + 60_000) {
      tokenMemory = saved;
      return saved.token;
    }
  }
  const res = await httpRequest({
    url: TOKEN_URL,
    method: 'GET',
    params: {
      grant_type: 'client_credentials',
      client_id: keys.apiKey,
      client_secret: keys.secretKey,
    },
    responseType: 'json',
    connectTimeout: 15_000,
    readTimeout: 20_000,
  });
  const data = res.data;
  if (!data || !data.access_token) {
    const msg = data?.error_description || data?.error_msg || data?.error || `获取 token 失败（HTTP ${res.status}）`;
    throw new TtsError('token', msg, { errNo: data?.error_code });
  }
  const expiresAt = Date.now() + (Number(data.expires_in) || 2_592_000) * 1000 - 60_000;
  tokenMemory = { token: data.access_token, expiresAt };
  await kvSet(TOKEN_KEY, tokenMemory);
  return tokenMemory.token;
}

export function invalidateToken() {
  tokenMemory = null;
  return kvDelete(TOKEN_KEY);
}

/** UTF-8 字节数 */
export function byteLength(text) {
  return new TextEncoder().encode(String(text || '')).length;
}

/**
 * 超长文本按标点拆段，保证每段 <= 900 字节；单段仍超长时按字符硬切。
 */
export function splitTextForTts(text, maxBytes = MAX_SEGMENT_BYTES) {
  const normalized = normalizeTtsText(text);
  if (!normalized) return [];
  const pieces = normalized.split(/(?<=[。！？!?;；,，.、:：\n])/u).filter((p) => p.trim());
  const segments = [];
  let buf = '';
  const push = (value) => {
    const trimmed = value.trim();
    if (trimmed) segments.push(trimmed);
  };
  for (const piece of pieces) {
    if (byteLength(piece) > maxBytes) {
      if (buf) {
        push(buf);
        buf = '';
      }
      let chunk = '';
      for (const ch of piece) {
        if (byteLength(chunk + ch) > maxBytes) {
          push(chunk);
          chunk = '';
        }
        chunk += ch;
      }
      if (chunk) push(chunk);
      continue;
    }
    if (byteLength(buf + piece) > maxBytes) {
      push(buf);
      buf = '';
    }
    buf += piece;
  }
  if (buf) push(buf);
  return segments.length ? segments : [normalized];
}

async function requestTts(text, params, token, cuid) {
  const form = new URLSearchParams({
    tex: text,
    tok: token,
    cuid,
    ctp: '1',
    lan: 'zh',
    spd: String(params.spd),
    pit: String(params.pit),
    vol: String(params.vol),
    per: String(params.per),
    aue: '3',
  });
  const res = await httpRequest({
    url: TTS_URL,
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    data: form.toString(),
    responseType: 'arraybuffer',
    connectTimeout: 15_000,
    readTimeout: 30_000,
  });
  const contentType = headerValue(res.headers, 'content-type');
  const errorPayload = readErrorPayload(res.data, contentType);
  if (errorPayload) {
    const errNo = Number(errorPayload.err_no || errorPayload.error_code || 0);
    const msg = String(errorPayload.err_msg || errorPayload.error_description || errorPayload.error || '语音合成失败');
    const hint = isQuotaCode(errNo)
      ? '该音色可能需要在百度控制台开通，或改用基础音库；也可能是今日额度/频率已用完'
      : (isTokenCode(errNo) ? '语音密钥可能无效，请到设置里重新保存' : '');
    throw new TtsError(
      isQuotaCode(errNo) ? 'quota' : (isTokenCode(errNo) ? 'token' : 'tts'),
      hint ? `${msg}（${hint}）` : msg,
      { errNo },
    );
  }
  if (!res.data || typeof res.data !== 'string') {
    if (res.status >= 400) throw new TtsError('network', `语音合成失败（HTTP ${res.status}）`);
    throw new TtsError('tts', '语音合成返回了空数据');
  }
  const bytes = base64ToBytes(res.data);
  if (!bytes.length) throw new TtsError('tts', '语音合成返回了空音频');
  return bytes;
}

/**
 * 供统一语音引擎调用的百度单段合成：只负责 token/请求/重试，缓存与播放由上层负责。
 */
export async function synthesizeBaiduSegment(text, paramsInput) {
  const params = ttsParams(paramsInput);
  const keys = await getBaiduKeys();
  if (!keys.apiKey || !keys.secretKey) {
    throw new TtsError('no-key', '请先在设置里填写百度语音的密钥');
  }
  const cuid = await getCuid();
  let token = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      token = await getAccessToken({ force: attempt > 0 });
      return await requestTts(text, params, token, cuid);
    } catch (err) {
      if (err instanceof TtsError && err.code === 'token' && attempt === 0) {
        await invalidateToken();
        token = null;
        continue;
      }
      throw err;
    }
  }
  throw new TtsError('tts', '语音合成失败');
}

/**
 * 保证一段文本（可能拆成多段）已缓存。返回 {ok, keys, downloaded}。
 */
export async function ensureTtsCached(text, paramsInput, { allowNetwork = true } = {}) {
  const params = ttsParams(paramsInput);
  const segments = splitTextForTts(text);
  if (!segments.length) return { ok: false, code: 'empty', message: '没有可朗读的文本' };
  const keys = await getBaiduKeys();
  const records = [];
  let downloaded = 0;
  const cuid = await getCuid();
  let token = null;

  for (const segment of segments) {
    const key = ttsKey(segment, params);
    const hit = await getTtsEntry(key);
    if (hit) {
      records.push(hit);
      continue;
    }
    if (!keys.apiKey || !keys.secretKey) {
      return { ok: false, code: 'no-key', message: '请先在设置里填写百度语音的密钥' };
    }
    if (!allowNetwork) {
      return { ok: false, code: 'offline', message: '这个词的发音还没下载，联网后再试' };
    }
    let bytes;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        if (!token) token = await getAccessToken({ force: attempt > 0 });
        bytes = await requestTts(segment, params, token, cuid);
        break;
      } catch (err) {
        if (err instanceof TtsError && err.code === 'token' && attempt === 0) {
          await invalidateToken();
          token = null;
          continue;
        }
        if (err instanceof TtsError && err.code === 'network') {
          return { ok: false, code: 'offline', message: '这个词的发音还没下载，联网后再试', cause: err };
        }
        return { ok: false, code: err.code || 'tts', message: err.message || '语音合成失败', errNo: err.errNo };
      }
    }
    if (!bytes) return { ok: false, code: 'tts', message: '语音合成失败' };
    const blob = new Blob([bytes], { type: 'audio/mp3' });
    const createdAt = Date.now();
    const row = await putTtsEntry({
      key,
      blob,
      meta: { text: segment, ...params, createdAt },
    });
    downloaded += 1;
    records.push(row);
  }
  return { ok: true, keys: records.map((r) => r.key), downloaded, records };
}

export async function getCachedTtsRecords(text, paramsInput) {
  const params = ttsParams(paramsInput);
  const segments = splitTextForTts(text);
  const records = [];
  for (const segment of segments) {
    const hit = await getTtsEntry(ttsKey(segment, params));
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
}

function playRecords(records) {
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

function systemSpeak(text) {
  if (typeof window === 'undefined' || !window.speechSynthesis) return false;
  try {
    const clean = String(text || '')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return false;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = 'en-US';
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch (err) {
    return false;
  }
}

let speakGeneration = 0;

/**
 * 朗读主流程：缓存 → 百度合成 → 系统 TTS。
 * 返回 {ok, message}，调用方可以 toast。
 */
export async function speakText(text, { params = null } = {}) {
  const normalized = normalizeTtsText(text);
  if (!normalized) return { ok: false, message: '没有可朗读的文本' };
  const gen = ++speakGeneration;
  stopPlaying();
  const settings = params ? { ...(await getSettings()), ...params } : await getSettings();
  const p = ttsParams(settings);
  const keys = await getBaiduKeys();
  const configured = !!(keys.apiKey && keys.secretKey);

  const cached = await getCachedTtsRecords(normalized, p);
  if (gen !== speakGeneration) return { ok: true, superseded: true };
  if (cached) {
    try {
      await playRecords(cached);
      return { ok: true, fromCache: true };
    } catch (err) {
      return { ok: false, message: '音频播放失败' };
    }
  }

  if (!configured) {
    if (systemSpeak(normalized)) return { ok: true, system: true };
    return { ok: false, message: '请先在设置里填写百度语音的密钥' };
  }

  const res = await ensureTtsCached(normalized, p, { allowNetwork: true });
  if (gen !== speakGeneration) return { ok: true, superseded: true };
  if (!res.ok) {
    return { ok: false, message: res.message || '发音下载失败', code: res.code };
  }
  try {
    await playRecords(res.records);
    return { ok: true, downloaded: res.downloaded > 0 };
  } catch (err) {
    return { ok: false, message: '音频播放失败' };
  }
}

/** 后台预取，失败静默 */
export async function prefetchTts(texts, paramsInput = null) {
  const keys = await getBaiduKeys();
  if (!keys.apiKey || !keys.secretKey) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const settings = paramsInput ? { ...(await getSettings()), ...paramsInput } : await getSettings();
  const unique = [...new Set((texts || []).map(normalizeTtsText).filter(Boolean))];
  for (const text of unique) {
    try {
      await ensureTtsCached(text, settings, { allowNetwork: true });
    } catch (err) {
      return;
    }
  }
}

/**
 * 批量下载：并发 2，失败重试 3 次（指数退避），额度错误立即停止。
 * state.cancelled 由 UI 的暂停/取消按钮置 true。
 */
export async function downloadTtsTexts(texts, {
  params = null,
  onProgress,
  state = {},
} = {}) {
  const settings = params ? { ...(await getSettings()), ...params } : await getSettings();
  const unique = [...new Set((texts || []).map(normalizeTtsText).filter(Boolean))];
  const total = unique.length;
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
        const res = await ensureTtsCached(text, settings, { allowNetwork: true });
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
