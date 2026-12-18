import { getSettings } from '../data/settings.js';

export const SOUND_PACKS = [
  {
    id: 'vocab-classic',
    name: '背词经典',
    badge: '默认 · 录屏同款',
    desc: '答对清脆双音叮咚，答错柔和木叩双响',
  },
  {
    id: 'crystal',
    name: '水晶清铃',
    badge: '通透风铃',
    desc: '答对三音玻璃风铃，答错磨砂轻闷叩',
  },
  {
    id: 'marimba',
    name: '温润木琴',
    badge: '护耳木质',
    desc: '答对温暖马林巴上扬，答错轻短木块',
  },
  {
    id: 'arcade-soft',
    name: '轻快气泡',
    badge: '灵动水滴',
    desc: '答对清爽上升气泡，答错软弹下行提示',
  },
];

const PACK_MAP = new Map(SOUND_PACKS.map((p) => [p.id, p]));
let sharedCtx = null;
let lastPlayedAt = 0;

export function normalizeSoundPack(packId) {
  return PACK_MAP.has(packId) ? packId : 'vocab-classic';
}

export function getSoundPackMeta(packId) {
  return PACK_MAP.get(normalizeSoundPack(packId));
}

function getAudioContext() {
  if (typeof globalThis === 'undefined') return null;
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (typeof Ctx !== 'function') return null;
  try {
    if (!sharedCtx || sharedCtx.state === 'closed') {
      sharedCtx = new Ctx();
    }
    if (sharedCtx.state === 'suspended' && typeof sharedCtx.resume === 'function') {
      sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch (err) {
    return null;
  }
}

export function unlockAudio() {
  return Boolean(getAudioContext());
}

function playTone(ctx, startAt, {
  type = 'sine',
  freq = 440,
  freqEnd = null,
  gain = 0.14,
  attack = 0.008,
  duration = 0.16,
  lpFreq = 0,
}) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  if (freqEnd && freqEnd !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), startAt + duration);
  }

  amp.gain.setValueAtTime(0.0001, startAt);
  amp.gain.linearRampToValueAtTime(gain, startAt + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  if (lpFreq > 0 && typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lpFreq, startAt);
    osc.connect(filter);
    filter.connect(amp);
  } else {
    osc.connect(amp);
  }
  amp.connect(ctx.destination);

  osc.start(startAt);
  osc.stop(startAt + duration + 0.02);
}

function renderSoundPattern(ctx, packId, kind) {
  const t = ctx.currentTime + 0.01;
  const ok = kind !== 'wrong';

  if (packId === 'crystal') {
    if (ok) {
      playTone(ctx, t, { type: 'sine', freq: 1046.5, gain: 0.1, duration: 0.13 });
      playTone(ctx, t + 0.055, { type: 'sine', freq: 1318.5, gain: 0.11, duration: 0.15 });
      playTone(ctx, t + 0.115, { type: 'sine', freq: 1568, gain: 0.12, duration: 0.22 });
    } else {
      playTone(ctx, t, { type: 'triangle', freq: 310, freqEnd: 240, gain: 0.13, duration: 0.11, lpFreq: 950 });
      playTone(ctx, t + 0.075, { type: 'triangle', freq: 235, freqEnd: 185, gain: 0.1, duration: 0.12, lpFreq: 800 });
    }
    return;
  }

  if (packId === 'marimba') {
    if (ok) {
      playTone(ctx, t, { type: 'triangle', freq: 784, gain: 0.16, duration: 0.14, lpFreq: 2400 });
      playTone(ctx, t + 0.075, { type: 'triangle', freq: 1174.7, gain: 0.14, duration: 0.21, lpFreq: 2800 });
    } else {
      playTone(ctx, t, { type: 'triangle', freq: 196, freqEnd: 146, gain: 0.18, duration: 0.11, lpFreq: 720 });
      playTone(ctx, t + 0.085, { type: 'triangle', freq: 164, freqEnd: 130, gain: 0.13, duration: 0.12, lpFreq: 640 });
    }
    return;
  }

  if (packId === 'arcade-soft') {
    if (ok) {
      playTone(ctx, t, { type: 'sine', freq: 520, freqEnd: 780, gain: 0.13, duration: 0.11 });
      playTone(ctx, t + 0.07, { type: 'sine', freq: 780, freqEnd: 1180, gain: 0.13, duration: 0.16 });
    } else {
      playTone(ctx, t, { type: 'sine', freq: 380, freqEnd: 230, gain: 0.13, duration: 0.13 });
      playTone(ctx, t + 0.085, { type: 'sine', freq: 240, freqEnd: 165, gain: 0.1, duration: 0.13 });
    }
    return;
  }

  // 默认 vocab-classic（复刻参考视频：清脆双音叮咚 / 低沉短促木质双叩）
  if (ok) {
    playTone(ctx, t, { type: 'sine', freq: 659.25, gain: 0.14, duration: 0.13 });
    playTone(ctx, t, { type: 'triangle', freq: 1318.5, gain: 0.035, duration: 0.1 });
    playTone(ctx, t + 0.068, { type: 'sine', freq: 987.77, gain: 0.15, duration: 0.22 });
    playTone(ctx, t + 0.068, { type: 'triangle', freq: 1975.5, gain: 0.035, duration: 0.16 });
  } else {
    playTone(ctx, t, { type: 'triangle', freq: 225, freqEnd: 165, gain: 0.16, duration: 0.09, lpFreq: 760 });
    playTone(ctx, t + 0.078, { type: 'triangle', freq: 185, freqEnd: 138, gain: 0.12, duration: 0.11, lpFreq: 680 });
  }
}

/**
 * 播放答对/答错提示音效；若关闭音效或缺少 Web Audio 能力则安全返回 false。
 * @param {'correct'|'wrong'} kind
 */
export async function playFeedbackSound(kind = 'correct', { previewPack = '', force = false } = {}) {
  try {
    const nowMs = Date.now();
    if (!force && nowMs - lastPlayedAt < 55) return false;
    const settings = previewPack && force ? null : await getSettings();
    if (!force && settings?.soundEffectsEnabled === false) return false;
    const ctx = getAudioContext();
    if (!ctx) return false;
    const packId = normalizeSoundPack(previewPack || settings?.soundEffectPack);
    lastPlayedAt = nowMs;
    renderSoundPattern(ctx, packId, kind === 'wrong' ? 'wrong' : 'correct');
    return true;
  } catch (err) {
    return false;
  }
}
