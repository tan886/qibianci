import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export const REMINDER_ID = 1001;
export const TEST_REMINDER_ID = 1002;
export const REMINDER_CHANNEL_ID = 'qibianci_reminder';

const ReminderNative = registerPlugin('Reminder');

export function isNativeApp() {
  return Capacitor.isNativePlatform();
}

export function hasNativeReminder() {
  return isNativeApp() && Capacitor.isPluginAvailable('Reminder');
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

/** 格式化下次触发时间戳：今天 HH:mm / 明天 HH:mm / M月D日 HH:mm */
export function formatNextTrigger(ts, nowMs = Date.now()) {
  const num = Number(ts);
  if (!Number.isFinite(num) || num <= 0) return '';
  const target = new Date(num);
  const now = new Date(nowMs);
  const hhmm = `${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`;
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(target) - startOfDay(now)) / 86_400_000);
  if (diffDays === 0) return `今天 ${hhmm}`;
  if (diffDays === 1) return `明天 ${hhmm}`;
  return `${target.getMonth() + 1}月${target.getDate()}日 ${hhmm}`;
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
  if (hasNativeReminder()) {
    try {
      const s = await ReminderNative.getStatus();
      return {
        native: true,
        notifications: s?.notificationsEnabled ? 'granted' : 'denied',
        exactAlarm: s?.exactAlarm ? 'granted' : 'denied',
      };
    } catch (err) {
      // 兜底走旧插件检测
    }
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

export async function getReminderStatus() {
  if (!isNativeApp()) {
    return {
      native: false,
      enabled: false,
      nextTriggerAt: 0,
      lastFiredAt: 0,
      mode: '',
      exactAlarm: false,
      notificationsEnabled: false,
      channelBlocked: false,
    };
  }
  if (hasNativeReminder()) {
    try {
      const s = await ReminderNative.getStatus();
      return {
        native: true,
        enabled: !!s?.enabled,
        nextTriggerAt: Number(s?.nextTriggerAt) || 0,
        lastFiredAt: Number(s?.lastFiredAt) || 0,
        mode: String(s?.mode || ''),
        exactAlarm: !!s?.exactAlarm,
        notificationsEnabled: !!s?.notificationsEnabled,
        channelBlocked: !!s?.channelBlocked,
      };
    } catch (err) {
      return {
        native: true,
        enabled: false,
        nextTriggerAt: 0,
        lastFiredAt: 0,
        mode: '',
        exactAlarm: false,
        notificationsEnabled: false,
        channelBlocked: false,
        error: err?.message || '无法读取提醒状态',
      };
    }
  }
  const perm = await getReminderPermissionStatus();
  return {
    native: true,
    enabled: false,
    nextTriggerAt: 0,
    lastFiredAt: 0,
    mode: '',
    exactAlarm: perm.exactAlarm === 'granted',
    notificationsEnabled: perm.notifications === 'granted',
    channelBlocked: false,
  };
}

export async function openExactAlarmSettings() {
  if (!isNativeApp()) return { native: false, ok: false };
  if (hasNativeReminder()) {
    try {
      await ReminderNative.openExactAlarmSettings();
      return { native: true, ok: true };
    } catch (err) {
      return { native: true, ok: false, reason: err?.message || '无法打开精确闹钟设置' };
    }
  }
  try {
    const res = await LocalNotifications.changeExactNotificationSetting();
    return { native: true, ok: true, exactAlarm: res?.exact_alarm || 'unknown' };
  } catch (err) {
    return { native: true, ok: false, reason: err?.message || '无法打开精确闹钟设置' };
  }
}

export async function openNotificationChannelSettings() {
  if (!isNativeApp()) return { native: false, ok: false };
  if (hasNativeReminder()) {
    try {
      await ReminderNative.openNotificationSettings();
      return { native: true, ok: true };
    } catch (err) {
      return { native: true, ok: false, reason: err?.message || '无法打开通知渠道设置' };
    }
  }
  return { native: true, ok: false, reason: '请在系统设置 → 应用 → 七遍词 → 通知中查看' };
}

/**
 * 每天自定义时间的复习提醒（默认 20:00）。
 * Android 原生端优先使用 Reminder 插件（AlarmManager.setAlarmClock），彻底绕过
 * @capacitor/local-notifications 在 Android 12–16 / ColorOS 上被 Doze/冻结吞掉的问题。
 */
export async function syncReminder(enabled, reminderTime = '20:00') {
  const { hour, minute, formatted } = parseReminderTime(reminderTime);
  if (!isNativeApp()) {
    return { native: false, ok: false, time: formatted };
  }
  // 清理旧版 Capacitor LocalNotifications 遗留排程，避免双发或旧排程干扰
  await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] }).catch(() => {});

  if (hasNativeReminder()) {
    try {
      if (!enabled) {
        await ReminderNative.cancelDaily();
        return { native: true, ok: true, time: formatted };
      }
      const perm = await ReminderNative.requestPermission();
      if (!perm?.granted) {
        return { native: true, ok: false, reason: 'permission', time: formatted };
      }
      const res = await ReminderNative.scheduleDaily({
        hour,
        minute,
        title: '七遍词 · 复习时间到',
        body: '今天还有单词或句子等你巩固一下哦',
      });
      return {
        native: true,
        ok: true,
        time: formatted,
        exactAlarm: !!res?.exactAlarm,
        mode: String(res?.mode || 'alarmClock'),
        nextTriggerAt: Number(res?.nextTriggerAt) || 0,
      };
    } catch (err) {
      return { native: true, ok: false, reason: err?.message || 'schedule failed', time: formatted };
    }
  }

  try {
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
        foreground: true,
        isExactNotification: exactGranted,
        schedule: {
          on: { hour, minute, second: 0 },
          repeats: true,
          allowWhileIdle: true,
        },
      }],
    });
    return { native: true, ok: true, time: formatted, exactAlarm: exactGranted };
  } catch (err) {
    return { native: true, ok: false, reason: err?.message || 'schedule failed', time: formatted };
  }
}

/** 安排 delaySec 秒后的测试通知（与每日提醒走同一原生 AlarmClock + BroadcastReceiver 通道） */
export async function sendTestReminder(delaySec = 5) {
  const safeDelay = Math.max(2, Math.min(3600, Math.floor(Number(delaySec) || 5)));
  if (!isNativeApp()) {
    return { native: false, ok: false };
  }
  const title = safeDelay >= 30 ? '七遍词 · 锁屏测试通知成功' : '七遍词 · 测试通知成功';
  const body = safeDelay >= 30
    ? '锁屏后台唤醒成功！说明每天定时复习提醒已可稳定准时弹出。'
    : '如果你看到了这条消息，说明原生闹钟提醒通道已正常打通！';

  if (hasNativeReminder()) {
    try {
      const perm = await ReminderNative.requestPermission();
      if (!perm?.granted) {
        return { native: true, ok: false, reason: 'permission' };
      }
      const res = await ReminderNative.sendTest({ delaySec: safeDelay, title, body });
      return {
        native: true,
        ok: true,
        delaySec: safeDelay,
        mode: String(res?.mode || 'alarmClock'),
        exactAlarm: !!res?.exactAlarm,
        nextTriggerAt: Number(res?.nextTriggerAt) || 0,
      };
    } catch (err) {
      return { native: true, ok: false, reason: err?.message || 'test failed' };
    }
  }

  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') {
      return { native: true, ok: false, reason: 'permission' };
    }
    await ensureReminderChannel();
    await LocalNotifications.cancel({ notifications: [{ id: TEST_REMINDER_ID }] }).catch(() => {});
    const fireAt = new Date(Date.now() + safeDelay * 1000);
    await LocalNotifications.schedule({
      notifications: [{
        id: TEST_REMINDER_ID,
        title,
        body,
        channelId: REMINDER_CHANNEL_ID,
        foreground: true,
        isExactNotification: false,
        schedule: {
          at: fireAt,
          allowWhileIdle: true,
        },
      }],
    });
    return { native: true, ok: true, delaySec: safeDelay };
  } catch (err) {
    return { native: true, ok: false, reason: err?.message || 'test failed' };
  }
}
