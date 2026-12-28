import { kvGet, kvSet } from './db.js';

export const SETTINGS_KEY = 'settings';

export const FRONT_COLLOCATION_SCENES = [
  { id: 'study', label: '新词学习' },
  { id: 'review', label: '复习卡片' },
  { id: 'quickbrush', label: '速刷' },
  { id: 'memoryCheck', label: '记忆检测' },
  { id: 'selfTest', label: '极速自测' },
];

export const DEFAULT_FRONT_COLLOCATION_SCENES = {
  study: true,
  review: true,
  quickbrush: true,
  memoryCheck: true,
  selfTest: true,
};

export function normalizeFrontCollocationScenes(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const scene of FRONT_COLLOCATION_SCENES) {
    out[scene.id] = src[scene.id] !== false;
  }
  return out;
}

export function isFrontCollocationEnabled(settings, scene) {
  if (!scene || !Object.prototype.hasOwnProperty.call(DEFAULT_FRONT_COLLOCATION_SCENES, scene)) {
    return false;
  }
  const map = normalizeFrontCollocationScenes(settings?.frontCollocationScenes);
  return map[scene] !== false;
}

export const DEFAULT_SETTINGS = {
  theme: 'dark',
  smartRepeat: false,
  studyTimer: true,
  dailyGoal: 20,
  reminder: false,
  reminderTime: '20:00',
  timeOffsetMs: 0,
  ttsPer: 0,
  ttsSpd: 5,
  ttsPit: 5,
  ttsVol: 5,
  ttsCustomPer: false,
  ttsProvider: 'free',
  freeAccent: 'us',
  freeRate: 1,
  systemVoice: '',
  systemRate: 0.9,
  systemPitch: 1,
  systemLanguage: 'en-US',
  autoSpeakWord: true,
  autoSpeakSentence: true,
  frontCollocationScenes: { ...DEFAULT_FRONT_COLLOCATION_SCENES },
  animationsEnabled: true,
  quickBrushDir: 'en-cn',
  tencentVoiceType: 101050,
  tencentSpeed: 0,
  tencentVolume: 0,
  tencentLanguage: 2,
  tencentSampleRate: 16000,
  tencentCodec: 'mp3',
  haptics: true,
  soundEffectsEnabled: true,
  soundEffectPack: 'vocab-classic',
  selfTestCount: 5,
  // 记忆强度检测
  memoryCheckMode: 'en-cn',
  memoryCheckSec: 3,
  hardMemoryCheckSec: 5,
  memoryCheckOrder: 'seq',
  // R11：AI 助手
  aiModelId: '',
  aiMode: 'beginner',
  aiShowPerf: false,
  aiFab: {
    enabled: true,
    size: 'medium',
    opacity: 0.9,
    showText: true,
    xRatio: 0.92,
    yRatio: 0.72,
    edge: 'right',
  },
};

export async function getSettings() {
  const saved = await kvGet(SETTINGS_KEY, {});
  const merged = { ...DEFAULT_SETTINGS, ...(saved || {}) };
  merged.frontCollocationScenes = normalizeFrontCollocationScenes(saved?.frontCollocationScenes);
  return merged;
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...(patch || {}) };
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'frontCollocationScenes')) {
    next.frontCollocationScenes = normalizeFrontCollocationScenes({
      ...current.frontCollocationScenes,
      ...(patch.frontCollocationScenes || {}),
    });
  }
  await kvSet(SETTINGS_KEY, next);
  return next;
}
