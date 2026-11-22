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
