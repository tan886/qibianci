import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export const REMINDER_ID = 1001;
export const TEST_REMINDER_ID = 1002;
export const REMINDER_CHANNEL_ID = 'qibianci_reminder';

export function isNativeApp() {
  return Capacitor.isNativePlatform();
}

/** 解析 HH:mm 提醒时间，非法值安全回退为 20:00 */
export function parseReminderTime(timeStr = '20:00') {
  const m = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!m) return { hour: 20, minute: 0, formatted: '20:00' };
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    return { hour: 20, minute: 0, formatted: '20:00' };
  }
  const formatted = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return { hour, minute, formatted };
}

async function ensureReminderChannel() {
  if (!isNativeApp()) return;
  try {
    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: '每日复习提醒',
      description: '七遍词每日定时背词与复习提醒（建议开启通知横幅与声音）',
      importance: 4, // IMPORTANCE_HIGH：弹窗横幅 + 声音 + 震动
      visibility: 1, // VISIBILITY_PUBLIC
      vibration: true,
      lights: true,
    });
  } catch (err) {
    // 部分 Android 版本或旧通道已存在时忽略
  }
}

export async function getReminderPermissionStatus() {
  if (!isNativeApp()) {
    return { native: false, notifications: 'web', exactAlarm: 'web' };
  }
  let notifications = 'prompt';
  let exactAlarm = 'unknown';
  try {
    const p = await LocalNotifications.checkPermissions();
    notifications = p?.display || 'prompt';
  } catch (err) {
    notifications = 'unknown';
  }
  try {
    const e = await LocalNotifications.checkExactNotificationSetting();
    exactAlarm = e?.exact_alarm || 'unknown';
  } catch (err) {
    exactAlarm = 'unknown';
  }
  return { native: true, notifications, exactAlarm };
}

export async function openExactAlarmSettings() {
  if (!isNativeApp()) return { native: false, ok: false };
  try {
    const res = await LocalNotifications.changeExactNotificationSetting();
    return { native: true, ok: true, exactAlarm: res?.exact_alarm || 'unknown' };
  } catch (err) {
    return { native: true, ok: false, reason: err?.message || '无法打开精确闹钟设置' };
  }
}

/**
 * 每天自定义时间的复习提醒（默认 20:00）。
 * 显式创建高重要性通道并检查 Android 12+ 精确闹钟权限。
 */
export async function syncReminder(enabled, reminderTime = '20:00') {
  const { hour, minute, formatted } = parseReminderTime(reminderTime);
  if (!isNativeApp()) {
    return { native: false, ok: false, time: formatted };
  }
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] }).catch(() => {});
    if (!enabled) return { native: true, ok: true, time: formatted };

    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') {
      return { native: true, ok: false, reason: 'permission', time: formatted };
    }
    await ensureReminderChannel();

    let exactGranted = false;
    try {
      const exactRes = await LocalNotifications.checkExactNotificationSetting();
      exactGranted = exactRes?.exact_alarm === 'granted';
    } catch (err) {
      exactGranted = false;
    }

    await LocalNotifications.schedule({
      notifications: [{
        id: REMINDER_ID,
        title: '七遍词 · 复习时间到',
        body: '今天还有单词或句子等你巩固一下哦',
        channelId: REMINDER_CHANNEL_ID,
        schedule: {
          on: { hour, minute },
          repeats: true,
          allowWhileIdle: true,
          isExactNotification: exactGranted,
        },
      }],
    });
    return { native: true, ok: true, time: formatted, exactAlarm: exactGranted };
  } catch (err) {
    return { native: true, ok: false, reason: err?.message || 'schedule failed', time: formatted };
  }
}

/** 安排 5 秒后的一次性测试通知，方便在手机上立刻验证通知权限、横幅与声音是否正常 */
export async function sendTestReminder(delaySec = 5) {
  if (!isNativeApp()) {
    return { native: false, ok: false };
  }
  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') {
      return { native: true, ok: false, reason: 'permission' };
    }
    await ensureReminderChannel();
    await LocalNotifications.cancel({ notifications: [{ id: TEST_REMINDER_ID }] }).catch(() => {});
    const fireAt = new Date(Date.now() + Math.max(2, Number(delaySec) || 5) * 1000);
    await LocalNotifications.schedule({
      notifications: [{
        id: TEST_REMINDER_ID,
        title: '七遍词 · 测试通知成功',
        body: '如果你看到了这条消息，说明定时复习提醒通道已正常打通！',
        channelId: REMINDER_CHANNEL_ID,
        schedule: {
          at: fireAt,
          allowWhileIdle: true,
          isExactNotification: false,
        },
      }],
    });
    return { native: true, ok: true, delaySec: Math.max(2, Number(delaySec) || 5) };
  } catch (err) {
    return { native: true, ok: false, reason: err?.message || 'test failed' };
  }
}
