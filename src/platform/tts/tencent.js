import { CapacitorHttp } from '@capacitor/core';
import { kvGet, kvSet } from '../../data/db.js';
import { normalizeTtsText } from '../../data/ttsCache.js';

export const TENCENT_TTS_HOST = 'tts.tencentcloudapi.com';
export const TENCENT_TTS_SERVICE = 'tts';
export const TENCENT_TTS_ACTION = 'TextToVoice';
export const TENCENT_TTS_VERSION = '2019-08-23';
export const TENCENT_KEYS_KEY = 'tencentTtsKeys';

export const TENCENT_VOICE_PRESETS = [
  { value: 101050, label: 'WeJack · 英文男声（精品音色，英文）', language: 2 },
  { value: 501009, label: 'WeWinny · 英文女声（大模型音色，英文）', language: 2 },
  { value: 501008, label: 'WeJames · 英文男声（大模型音色，英文）', language: 2 },
  { value: 101001, label: '智瑜 · 情感女声（精品音色，中文）', language: 1 },
  { value: 101004, label: '智云 · 通用男声（精品音色，中文）', language: 1 },
];

export class TencentTtsError extends Error {
  constructor(code, message, extra = {}) {
    super(message || code);
    this.code = code;
    Object.assign(this, extra);
  }
}

export async function getTencentKeys() {
  const value = await kvGet(TENCENT_KEYS_KEY, {});
  return {
    appId: String(value?.appId || '').trim(),
    secretId: String(value?.secretId || '').trim(),
    secretKey: String(value?.secretKey || '').trim(),
  };
}

export async function saveTencentKeys({ appId = '', secretId = '', secretKey = '' } = {}) {
  await kvSet(TENCENT_KEYS_KEY, {
    appId: String(appId || '').trim(),
    secretId: String(secretId || '').trim(),
    secretKey: String(secretKey || '').trim(),
  });
}

export function tencentParams(settings = {}) {
  const num = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const language = Number(settings.tencentLanguage) === 1 ? 1 : 2;
  return {
    voiceType: Math.round(num(settings.tencentVoiceType, 101050)),
    speed: Math.max(-2, Math.min(6, num(settings.tencentSpeed, 0))),
    volume: Math.max(-10, Math.min(10, num(settings.tencentVolume, 0))),
    language,
    sampleRate: [8000, 16000, 24000].includes(Number(settings.tencentSampleRate))
      ? Number(settings.tencentSampleRate) : 16000,
    codec: String(settings.tencentCodec || 'mp3').toLowerCase() === 'wav' ? 'wav' : 'mp3',
  };
}

export async function getTencentConfig(settings = {}) {
  const keys = await getTencentKeys();
  return { ...keys, ...tencentParams(settings) };
}

export function isTencentConfigured(config) {
  return !!(config?.secretId && config?.secretKey);
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const bin = atob(String(base64));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacSha256(key, message) {
  const keyBytes = typeof key === 'string' ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(message));
  return new Uint8Array(sig);
}

function hex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * TC3-HMAC-SHA256 签名（腾讯云 API v3）。
 * 返回请求头；payload 必须是最终发送的 JSON 字符串。
 */
export async function buildTencentHeaders({
  secretId,
  secretKey,
  payload,
  timestamp = Math.floor(Date.now() / 1000),
  host = TENCENT_TTS_HOST,
  service = TENCENT_TTS_SERVICE,
  action = TENCENT_TTS_ACTION,
  version = TENCENT_TTS_VERSION,
}) {
  if (!secretId || !secretKey) {
    throw new TencentTtsError('no-key', '请先在设置里填写腾讯云 SecretId 和 SecretKey');
  }
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const canonicalHeaders = `content-type:application/json; charset=utf-8\nhost:${host}\nx-tc-action:${action.toLowerCase()}\n`;
  const signedHeaders = 'content-type;host;x-tc-action';
  const canonicalRequest = `POST\n/\n\n${canonicalHeaders}\n${signedHeaders}\n${await sha256Hex(payload)}`;
  const credentialScope = `${date}/${service}/tc3_request`;
  const stringToSign = `TC3-HMAC-SHA256\n${timestamp}\n${credentialScope}\n${await sha256Hex(canonicalRequest)}`;

  const secretDate = await hmacSha256(`TC3${secretKey}`, date);
  const secretService = await hmacSha256(secretDate, service);
  const secretSigning = await hmacSha256(secretService, 'tc3_request');
  const signature = hex(await hmacSha256(secretSigning, stringToSign));

  return {
    Authorization: `TC3-HMAC-SHA256 Credential=${secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    'Content-Type': 'application/json; charset=utf-8',
    Host: host,
    'X-TC-Action': action,
    'X-TC-Version': version,
    'X-TC-Timestamp': String(timestamp),
  };
}

/** 腾讯云基础合成文本上限保守拆段：中文 150 字、英文 500 字母，这里统一按 140 个字符拆。 */
export function splitTextForTencent(text, maxChars = 140) {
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
    const chars = [...piece];
    if (chars.length > maxChars) {
      if (buf) {
        push(buf);
        buf = '';
      }
      for (let i = 0; i < chars.length; i += maxChars) {
        push(chars.slice(i, i + maxChars).join(''));
      }
      continue;
    }
    if ([...buf].length + chars.length > maxChars) {
      push(buf);
      buf = '';
    }
    buf += piece;
  }
  if (buf) push(buf);
  return segments.length ? segments : [normalized];
}

function sessionId() {
  return `qbc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function mapTencentError(code, message, requestId) {
  const value = String(code || 'FailedOperation');
  const lower = value.toLowerCase();
  const quota = lower.includes('limit')
    || lower.includes('resourceunavailable')
    || lower.includes('requestlimit');
  const auth = lower.includes('authfailure')
    || lower.includes('secretid')
    || lower.includes('signature');
  const hint = quota
    ? '腾讯云额度/频率不足，或该音色需要先在控制台开通'
    : (auth ? 'SecretId/SecretKey 可能无效，请到设置里重新保存' : '');
  const full = hint ? `${message || value}（${hint}）` : (message || value);
  return new TencentTtsError(
    quota ? 'quota' : (auth ? 'token' : 'tts'),
    requestId ? `${full} · RequestId: ${requestId}` : full,
    { tencentCode: value },
  );
}

async function requestTencentSegment(text, config) {
  const payloadObject = {
    Text: text,
    SessionId: sessionId(),
    VoiceType: config.voiceType,
    Speed: config.speed,
    Volume: config.volume,
    PrimaryLanguage: config.language,
    SampleRate: config.sampleRate,
    Codec: config.codec,
  };
  // AppId 在 TC3 基础合成请求体里不是必填项，但保留在本地配置中供控制台核对；
  // 仅在用户填写时附带，便于部分旧账号/音色排查。
  if (config.appId) payloadObject.AppId = Number(config.appId) || config.appId;
  const payload = JSON.stringify(payloadObject);
  const headers = await buildTencentHeaders({
    secretId: config.secretId,
    secretKey: config.secretKey,
    payload,
  });

  let res;
  try {
    res = await CapacitorHttp.request({
      url: `https://${TENCENT_TTS_HOST}`,
      method: 'POST',
      headers,
      data: payload,
      responseType: 'json',
      connectTimeout: 15_000,
      readTimeout: 30_000,
    });
  } catch (err) {
    throw new TencentTtsError('network', '腾讯云语音合成网络请求失败', { cause: err });
  }

  const body = res.data && typeof res.data === 'object'
    ? res.data
    : (() => {
      try { return JSON.parse(String(res.data || '')); } catch (err) { return null; }
    })();
  const response = body?.Response;
  if (!response) {
    throw new TencentTtsError('network', `腾讯云语音合成失败（HTTP ${res.status}）`);
  }
  if (response.Error) {
    throw mapTencentError(response.Error.Code, response.Error.Message, response.RequestId);
  }
  if (!response.Audio) {
    throw new TencentTtsError('tts', '腾讯云语音合成返回了空音频', { requestId: response.RequestId });
  }
  const bytes = base64ToBytes(response.Audio);
  if (!bytes.length) throw new TencentTtsError('tts', '腾讯云语音合成返回了空音频');
  return bytes;
}

export async function synthesizeTencentSegment(text, config) {
  return requestTencentSegment(text, config);
}

export async function testTencentConnection(config) {
  const text = config.language === 1 ? '你好' : 'hello';
  const bytes = await requestTencentSegment(text, config);
  return bytes.length;
}

export { bytesToBase64 };
