import { CapacitorHttp } from '@capacitor/core';
import { normalizeTtsText } from '../../data/ttsCache.js';

export const FREE_PROVIDER_ID = 'free';
export const FREE_PROVIDER_LABEL = '免配置在线语音';
export const MAX_FREE_SEGMENT_CHARS = 180;

const DICT_CACHE_MAX = 500;
const dictApiAudioCache = new Map();

const FREE_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const SINGLE_WORD_RE = /^[a-zA-Z\u00C0-\u024F'’-]+$/;

export function normalizeFreeAccent(accent) {
  return String(accent || '').toLowerCase() === 'uk' ? 'uk' : 'us';
}

export function normalizeFreeRate(rate) {
  const n = Number(rate);
  if (!Number.isFinite(n)) return 1;
  const clamped = Math.max(0.75, Math.min(1.35, n));
  return Math.round(clamped * 100) / 100;
}

export function stripDiacritics(str) {
  try {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  } catch (err) {
    return String(str || '');
  }
}

function mapRateToBaiduWebSpd(rate) {
  const r = normalizeFreeRate(rate);
  if (r <= 0.85) return 2;
  if (r <= 1.05) return 3;
  if (r <= 1.2) return 4;
  return 5;
}

function hardSplitChunk(chunk, maxChars) {
  const out = [];
  const words = chunk.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    let cur = '';
    for (const w of words) {
      const wChars = [...w];
      if (wChars.length > maxChars) {
        if (cur) {
          out.push(cur);
          cur = '';
        }
        for (let i = 0; i < wChars.length; i += maxChars) {
          out.push(wChars.slice(i, i + maxChars).join(''));
        }
        continue;
      }
      const candidate = cur ? `${cur} ${w}` : w;
      if ([...candidate].length > maxChars) {
        if (cur) out.push(cur);
        cur = w;
      } else {
        cur = candidate;
      }
    }
    if (cur) out.push(cur);
    return out;
  }
  const chars = [...chunk];
  for (let i = 0; i < chars.length; i += maxChars) {
    out.push(chars.slice(i, i + maxChars).join(''));
  }
  return out;
}

/**
 * 将长英文文本按句号/逗号等标点安全分段，避免免费 TTS 接口因长度超限返回错误。
 */
export function splitTextForFreeTts(text, maxChars = MAX_FREE_SEGMENT_CHARS) {
  const normalized = normalizeTtsText(text);
  if (!normalized) return [];
  const limit = Math.max(20, Math.floor(Number(maxChars) || MAX_FREE_SEGMENT_CHARS));
  if ([...normalized].length <= limit) return [normalized];

  const pieces = normalized
    .split(/(?<=[.!?。！？;；,，:：\n])\s*/u)
    .map((p) => p.trim())
    .filter(Boolean);
  const segments = [];
  let buf = '';

  const pushBuf = () => {
    const t = buf.trim();
    if (t) segments.push(t);
    buf = '';
  };

  for (const piece of pieces) {
    if ([...piece].length > limit) {
      pushBuf();
      for (const part of hardSplitChunk(piece, limit)) {
        if (part.trim()) segments.push(part.trim());
      }
      continue;
    }
    const candidate = buf ? `${buf} ${piece}` : piece;
    if ([...candidate].length > limit) {
      pushBuf();
      buf = piece;
    } else {
      buf = candidate;
    }
  }
  pushBuf();
  return segments.length ? segments : [normalized];
}

/**
 * 构建免密钥 4 源自动接力列表（移植并升级自 vocab_digest_413-v3.html）：
 * 1. 有道词典语音  2. 百度翻译网页语音  3. DictionaryAPI 真人录音（单词级）  4. Google TTS
 */
export function buildFreeOnlineSources(rawText, accent = 'us', rate = 1) {
  const clean = normalizeTtsText(rawText);
  if (!clean) return [];
  const ascii = stripDiacritics(clean);
  const variants = ascii && ascii !== clean ? [clean, ascii] : [clean];
  const normAccent = normalizeFreeAccent(accent);
  const baiduWebSpd = mapRateToBaiduWebSpd(rate);
  const sources = [];

  for (const v of variants) {
    const enc = encodeURIComponent(v);
    sources.push({
      id: 'youdao',
      label: '有道词典',
      type: 'audio',
      url: `https://dict.youdao.com/dictvoice?audio=${enc}&type=${normAccent === 'uk' ? 1 : 2}`,
    });
  }
  for (const v of variants) {
    const enc = encodeURIComponent(v);
    sources.push({
      id: 'baidu-web',
      label: '百度翻译',
      type: 'audio',
      url: `https://fanyi.baidu.com/gettts?lan=${normAccent === 'uk' ? 'uk' : 'en'}&text=${enc}&spd=${baiduWebSpd}&source=web`,
    });
  }
  if (!clean.includes(' ') && SINGLE_WORD_RE.test(clean)) {
    sources.push({
      id: 'dictapi',
      label: '词典真人音源',
      type: 'dictapi',
      word: (ascii || clean).toLowerCase(),
      accent: normAccent,
    });
  }
  for (const v of variants) {
    const enc = encodeURIComponent(v);
    sources.push({
      id: 'google',
      label: 'Google 语音',
      type: 'audio',
      url: `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${normAccent === 'uk' ? 'en-GB' : 'en-US'}&q=${enc}`,
    });
  }
  return sources;
}

function getHeaderCaseInsensitive(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (String(k).toLowerCase() === target) return String(v ?? '');
  }
  return '';
}

function base64ToBytes(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, '');
  if (!cleaned) return new Uint8Array(0);
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/**
 * 兼容 CapacitorHttp Android Base64（含换行）、ArrayBuffer、Uint8Array 和 Blob。
 */
export async function decodeHttpBinary(data) {
  if (!data) return new Uint8Array(0);
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return new Uint8Array(await data.arrayBuffer());
  }
  if (typeof data === 'string') {
    try {
      return base64ToBytes(data);
    } catch (err) {
      return new Uint8Array(0);
    }
  }
  return new Uint8Array(0);
}

/**
 * 严格校验音频魔数与 Content-Type，防止弱网错误页/JSON 污染离线缓存。
 */
export function isValidAudioBytes(bytes, contentType = '') {
  if (!(bytes instanceof Uint8Array) || bytes.length < 256) return false;
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
    return false;
  }

  // 跳过前导空白，拦截 <html / <?xml / {"error" 等文本错误体
  let first = 0;
  while (first < Math.min(bytes.length, 64) && (bytes[first] === 0x20 || bytes[first] === 0x09 || bytes[first] === 0x0A || bytes[first] === 0x0D)) {
    first += 1;
  }
  if (first < bytes.length && (bytes[first] === 0x3C || bytes[first] === 0x7B)) {
    return false;
  }

  // WAV (RIFF) / OGG (OggS) / FLAC (fLaC)
  if (bytes.length >= 4) {
    const b0 = bytes[0];
    const b1 = bytes[1];
    const b2 = bytes[2];
    const b3 = bytes[3];
    if (b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46) return true; // RIFF
    if (b0 === 0x4F && b1 === 0x67 && b2 === 0x67 && b3 === 0x53) return true; // OggS
    if (b0 === 0x66 && b1 === 0x4C && b2 === 0x61 && b3 === 0x43) return true; // fLaC
  }

  // MP3: 扫描前 512 字节查找 ID3 标签或 MPEG 音频帧同步头 (0xFF 0xE0..0xFF)
  const scanLimit = Math.min(bytes.length - 1, 512);
  for (let i = 0; i < scanLimit; i += 1) {
    if (i + 2 < bytes.length && bytes[i] === 0x49 && bytes[i + 1] === 0x44 && bytes[i + 2] === 0x33) {
      return true; // ID3
    }
    if (bytes[i] === 0xFF && (bytes[i + 1] & 0xE0) === 0xE0) {
      return true; // MPEG frame sync
    }
  }

  return false;
}

function setDictCache(key, urls) {
  if (dictApiAudioCache.size >= DICT_CACHE_MAX) {
    const oldest = dictApiAudioCache.keys().next().value;
    if (oldest !== undefined) dictApiAudioCache.delete(oldest);
  }
  dictApiAudioCache.set(key, urls);
}

export function clearDictApiAudioCache() {
  dictApiAudioCache.clear();
}

async function resolveDictApiAudioUrl(word, accent, { requestImpl, timeoutMs }) {
  const key = String(word || '').trim().toLowerCase();
  if (!key) return null;
  let urls = dictApiAudioCache.get(key);
  if (!urls) {
    const res = await requestImpl({
      url: `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`,
      method: 'GET',
      shouldEncodeUrlParams: false,
      responseType: 'json',
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      headers: {
        Accept: 'application/json',
        'User-Agent': FREE_UA,
      },
    });
    if (!res || Number(res.status) < 200 || Number(res.status) >= 300) {
      setDictCache(key, []);
      return null;
    }
    let payload = res.data;
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
      } catch (err) {
        payload = null;
      }
    }
    const found = [];
    if (Array.isArray(payload)) {
      for (const entry of payload) {
        if (!Array.isArray(entry?.phonetics)) continue;
        for (const ph of entry.phonetics) {
          if (!ph?.audio || typeof ph.audio !== 'string') continue;
          const u = ph.audio.startsWith('//') ? `https:${ph.audio}` : ph.audio;
          if (/^https?:\/\//i.test(u) && !found.includes(u)) found.push(u);
        }
      }
    }
    setDictCache(key, found);
    urls = found;
  }
  if (!urls.length) return null;
  const pref = normalizeFreeAccent(accent) === 'uk' ? '-uk' : '-us';
  return urls.find((u) => u.toLowerCase().includes(pref)) || urls[0];
}

async function fetchAudioBytesWithRedirects(initialUrl, { requestImpl, timeoutMs }) {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= 3; hop += 1) {
    const res = await requestImpl({
      url: currentUrl,
      method: 'GET',
      shouldEncodeUrlParams: false,
      responseType: 'arraybuffer',
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      headers: {
        Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.5',
        'User-Agent': FREE_UA,
      },
    });
    const status = Number(res?.status || 0);
    if ([301, 302, 303, 307, 308].includes(status)) {
      const location = getHeaderCaseInsensitive(res?.headers, 'location');
      if (!location || hop === 3) return null;
      try {
        currentUrl = new URL(location, currentUrl).toString();
      } catch (err) {
        return null;
      }
      continue;
    }
    if (status < 200 || status >= 300) return null;
    const contentType = getHeaderCaseInsensitive(res?.headers, 'content-type');
    const bytes = await decodeHttpBinary(res?.data);
    if (!isValidAudioBytes(bytes, contentType)) return null;
    return bytes;
  }
  return null;
}

/**
 * 依次尝试多源免密钥接口获取合法 MP3 字节。
 * 全部失败时抛出带 code='network' 的错误，供 engine.js 自动回退本地系统 TTS。
 */
export async function synthesizeFreeOnlineSegment(text, config = {}, options = {}) {
  const accent = normalizeFreeAccent(config.accent);
  const rate = normalizeFreeRate(config.rate);
  const requestImpl = options.requestImpl || ((req) => CapacitorHttp.request(req));
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 5500;
  const sources = buildFreeOnlineSources(text, accent, rate);

  for (const src of sources) {
    try {
      let audioUrl = src.url;
      if (src.type === 'dictapi') {
        audioUrl = await resolveDictApiAudioUrl(src.word, src.accent, { requestImpl, timeoutMs });
        if (!audioUrl) continue;
      }
      const bytes = await fetchAudioBytesWithRedirects(audioUrl, { requestImpl, timeoutMs });
      if (bytes) return bytes;
    } catch (err) {
      // 单个音源失败时静默切换下一源
    }
  }

  const err = new Error('在线发音暂不可用，请检查网络');
  err.code = 'network';
  throw err;
}

export async function getFreeConfig(settings = {}) {
  return {
    accent: normalizeFreeAccent(settings.freeAccent),
    rate: normalizeFreeRate(settings.freeRate),
  };
}

export function isFreeConfigured() {
  return true;
}

/**
 * 缓存键保持 speed='1' 恒定：切换播放语速时直接复用已下载的 MP3（通过 playbackRate 实时变速），
 * 而美音(us)/英音(uk)彼此隔离缓存键，互不覆盖。
 */
export function freeCacheParams(config = {}) {
  const accent = normalizeFreeAccent(config.accent);
  return {
    voiceId: accent,
    speed: '1',
    volume: null,
    pitch: null,
    language: accent === 'uk' ? 'en-GB' : 'en-US',
    format: 'mp3',
  };
}

export function freeSummary(config = {}) {
  const accent = normalizeFreeAccent(config.accent);
  const rate = normalizeFreeRate(config.rate);
  return `${accent === 'uk' ? '英式发音 (UK)' : '美式发音 (US)'} · 语速 ${rate}x · 多源自动缓存`;
}

export async function testFreeConnection(config = {}, options = {}) {
  const bytes = await synthesizeFreeOnlineSegment('apple', config, options);
  return bytes.length;
}
