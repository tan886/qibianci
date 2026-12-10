import { Capacitor, registerPlugin } from '@capacitor/core';

const NativeSystemTts = registerPlugin('SystemTts');

export function isSystemTtsSupported() {
  if (Capacitor.isNativePlatform()) return true;
  return typeof window !== 'undefined' && !!window.speechSynthesis;
}

export function isNativeSystemTts() {
  return Capacitor.isNativePlatform();
}

function webVoices() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return [];
  return window.speechSynthesis.getVoices()
    .filter((v) => /^en([-_]|$)/i.test(v.lang || ''))
    .map((v) => ({
      name: v.name,
      locale: v.lang,
      language: v.lang,
      quality: 0,
      latency: 0,
      networkRequired: v.localService === false,
      default: v.default,
    }));
}

export async function getSystemTtsStatus() {
  if (isNativeSystemTts()) {
    try {
      return await NativeSystemTts.getStatus();
    } catch (err) {
      return { available: false, initialized: false, error: err?.message || '原生 TTS 不可用' };
    }
  }
  const supported = isSystemTtsSupported();
  const voices = webVoices();
  return {
    available: supported,
    initialized: supported,
    hasEnglishVoice: voices.length > 0,
    engine: supported ? 'Web Speech API' : '',
    voiceCount: voices.length,
    voices,
  };
}

export async function getSystemTtsVoices() {
  if (isNativeSystemTts()) {
    try {
      const res = await NativeSystemTts.getVoices();
      return res?.voices || [];
    } catch (err) {
      return [];
    }
  }
  return webVoices();
}

export async function speakSystem(text, {
  voice = '',
  rate = 0.9,
  pitch = 1.0,
  language = 'en-US',
} = {}) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return { ok: false, message: '没有可朗读的文本' };
  if (isNativeSystemTts()) {
    try {
      await NativeSystemTts.speak({ text: clean, voice, rate, pitch, language });
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err?.message || '手机本地语音朗读失败' };
    }
  }
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    return { ok: false, message: '当前环境不支持系统语音' };
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    const voices = window.speechSynthesis.getVoices();
    const chosen = voice ? voices.find((v) => v.name === voice) : null;
    if (chosen) utterance.voice = chosen;
    utterance.lang = language || (/[\u4e00-\u9fa5]/.test(clean) ? 'zh-CN' : 'en-US');
    utterance.rate = Math.max(0.1, Math.min(3, Number(rate) || 0.9));
    utterance.pitch = Math.max(0, Math.min(2, Number(pitch) || 1));
    window.speechSynthesis.speak(utterance);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err?.message || '系统语音朗读失败' };
  }
}

export async function stopSystemTts() {
  if (isNativeSystemTts()) {
    try {
      await NativeSystemTts.stop();
    } catch (err) {
      // ignore
    }
    return;
  }
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch (err) {
      // ignore
    }
  }
}

export async function openSystemTtsSettings() {
  if (!isNativeSystemTts()) return { ok: false, message: '请在手机系统设置中安装英语语音数据' };
  try {
    await NativeSystemTts.openSettings();
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err?.message || '无法打开系统语音设置' };
  }
}
