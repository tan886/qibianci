import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { getSettings } from '../data/settings.js';

let lastAt = 0;

function fallbackVibrate(pattern) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  try {
    navigator.vibrate(pattern);
    return true;
  } catch (err) {
    return false;
  }
}

/**
 * 评价按钮触感：不熟=轻触，模糊=中等，记住了=成功确认。
 * 90ms 去重，防止同一次点击或连点产生多次反馈。
 */
export async function triggerRatingHaptic(rating) {
  const settings = await getSettings();
  if (!settings.haptics) return false;
  const now = Date.now();
  if (now - lastAt < 90) return false;
  lastAt = now;

  try {
    if (Capacitor.isNativePlatform()) {
      if (rating === 'remember') {
        await Haptics.notification({ type: NotificationType.Success });
      } else if (rating === 'fuzzy') {
        await Haptics.impact({ style: ImpactStyle.Medium });
      } else {
        await Haptics.impact({ style: ImpactStyle.Light });
      }
      return true;
    }
    const pattern = rating === 'remember' ? 28 : (rating === 'fuzzy' ? 16 : 10);
    return fallbackVibrate(pattern);
  } catch (err) {
    const pattern = rating === 'remember' ? 28 : (rating === 'fuzzy' ? 16 : 10);
    return fallbackVibrate(pattern);
  }
}

/** 仅测试用：重置去重时间 */
export function resetHapticGuard() {
  lastAt = 0;
}
