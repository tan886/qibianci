import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

const REMINDER_ID = 1001;

export function isNativeApp() {
  return Capacitor.isNativePlatform();
}

/**
 * 每天 20:00 的复习提醒。
 * 返回 { native, ok, reason }；浏览器预览不调原生接口。
 */
export async function syncReminder(enabled) {
  if (!isNativeApp()) {
    return { native: false, ok: false };
  }
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] }).catch(() => {});
    if (!enabled) return { native: true, ok: true };

    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') {
      return { native: true, ok: false, reason: 'permission' };
    }
    await LocalNotifications.schedule({
      notifications: [{
        id: REMINDER_ID,
        title: '七遍词',
        body: '今天还有复习任务，来巩固一下',
        schedule: {
          on: { hour: 20, minute: 0 },
          repeats: true,
          allowWhileIdle: true,
          isExactNotification: false,
        },
      }],
    });
    return { native: true, ok: true };
  } catch (err) {
    return { native: true, ok: false, reason: err?.message || 'schedule failed' };
  }
}
