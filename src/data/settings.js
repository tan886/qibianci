import { kvGet, kvSet } from './db.js';

export const SETTINGS_KEY = 'settings';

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
  ttsProvider: 'baidu',
  systemVoice: '',
  systemRate: 0.9,
  systemPitch: 1,
  systemLanguage: 'en-US',
  autoSpeakWord: true,
  autoSpeakSentence: true,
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
  return { ...DEFAULT_SETTINGS, ...(saved || {}) };
}

export async function saveSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await kvSet(SETTINGS_KEY, next);
  return next;
}
