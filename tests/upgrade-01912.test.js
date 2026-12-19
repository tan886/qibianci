import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { formatNextTrigger, REMINDER_CHANNEL_ID } from '../src/platform/notifications.js';

describe('0.19.12 native AlarmClock reminder & collapsible settings drawers', () => {
  it('formats next trigger timestamps cleanly for today, tomorrow, future date, and invalid inputs', () => {
    const base = new Date(2026, 11, 19, 16, 0, 0).getTime(); // 2026-12-19 16:00
    const todayEvening = new Date(2026, 11, 19, 20, 5, 0).getTime();
    const tomorrowMorning = new Date(2026, 11, 20, 8, 30, 0).getTime();
    const futureDate = new Date(2026, 11, 22, 9, 0, 0).getTime();

    expect(formatNextTrigger(todayEvening, base)).toBe('今天 20:05');
    expect(formatNextTrigger(tomorrowMorning, base)).toBe('明天 08:30');
    expect(formatNextTrigger(futureDate, base)).toBe('12月22日 09:00');
    expect(formatNextTrigger(0, base)).toBe('');
    expect(formatNextTrigger(NaN, base)).toBe('');
    expect(formatNextTrigger(null, base)).toBe('');
  });

  it('implements native AlarmManager.setAlarmClock reminder engine and manifest receivers', () => {
    const scheduler = readFileSync(
      resolve('android/app/src/main/java/com/qibianci/app/ReminderScheduler.java'),
      'utf8',
    );
    const receiver = readFileSync(
      resolve('android/app/src/main/java/com/qibianci/app/ReminderAlarmReceiver.java'),
      'utf8',
    );
    const bootReceiver = readFileSync(
      resolve('android/app/src/main/java/com/qibianci/app/ReminderBootReceiver.java'),
      'utf8',
    );
    const plugin = readFileSync(
      resolve('android/app/src/main/java/com/qibianci/app/ReminderPlugin.java'),
      'utf8',
    );
    const mainActivity = readFileSync(
      resolve('android/app/src/main/java/com/qibianci/app/MainActivity.java'),
      'utf8',
    );
    const manifest = readFileSync(
      resolve('android/app/src/main/AndroidManifest.xml'),
      'utf8',
    );
    const iconXml = readFileSync(
      resolve('android/app/src/main/res/drawable/ic_stat_reminder.xml'),
      'utf8',
    );

    expect(scheduler).toContain(`CHANNEL_ID = "${REMINDER_CHANNEL_ID}"`);
    expect(scheduler).toContain('setAlarmClock');
    expect(scheduler).toContain('Calendar.SECOND, 0');
    expect(scheduler).toContain('Calendar.MILLISECOND, 0');
    expect(scheduler).toContain('IMPORTANCE_HIGH');

    expect(receiver).toContain('PARTIAL_WAKE_LOCK');
    expect(receiver).toContain('rescheduleIfEnabled');
    expect(receiver).toContain('ic_stat_reminder');
    expect(receiver).toContain('recordLastFired');

    expect(bootReceiver).toContain('ACTION_BOOT_COMPLETED');
    expect(bootReceiver).toContain('ACTION_MY_PACKAGE_REPLACED');
    expect(bootReceiver).toContain('SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED');
    expect(bootReceiver).toContain('rescheduleIfEnabled');

    expect(plugin).toContain('@CapacitorPlugin');
    expect(plugin).toContain('name = "Reminder"');
    expect(plugin).toContain('scheduleDaily');
    expect(plugin).toContain('cancelDaily');
    expect(plugin).toContain('sendTest');
    expect(plugin).toContain('getStatus');
    expect(plugin).toContain('openNotificationSettings');
    expect(plugin).toContain('openExactAlarmSettings');

    expect(mainActivity).toContain('registerPlugin(ReminderPlugin.class);');

    expect(manifest).toContain('android.permission.POST_NOTIFICATIONS');
    expect(manifest).toContain('android.permission.SCHEDULE_EXACT_ALARM');
    expect(manifest).toContain('android.permission.RECEIVE_BOOT_COMPLETED');
    expect(manifest).toContain('android.permission.WAKE_LOCK');
    expect(manifest).toContain('android:name=".ReminderAlarmReceiver"');
    expect(manifest).toContain('android:name=".ReminderBootReceiver"');
    expect(manifest).toContain('android:directBootAware="false"');

    expect(iconXml).toContain('#FFFFFF');
  });

  it('bridges notifications.js to native Reminder plugin with safe fallback and resume sync', () => {
    const notifJs = readFileSync(resolve('src/platform/notifications.js'), 'utf8');
    const mainJs = readFileSync(resolve('src/main.js'), 'utf8');

    expect(notifJs).toContain("registerPlugin('Reminder')");
    expect(notifJs).toContain('ReminderNative.scheduleDaily');
    expect(notifJs).toContain('ReminderNative.cancelDaily');
    expect(notifJs).toContain('ReminderNative.sendTest');
    expect(notifJs).toContain('getReminderStatus');
    expect(notifJs).toContain('openNotificationChannelSettings');
    expect(notifJs).toContain('second: 0');
    expect(notifJs).toContain('foreground: true');

    expect(mainJs).toContain('syncReminder(true, s.reminderTime)');
  });

  it('wraps all 9 settings sections in collapsible single-open accordion drawers', () => {
    const settingsJs = readFileSync(resolve('src/ui/settings.js'), 'utf8');
    const ttsJs = readFileSync(resolve('src/ui/ttsSettings.js'), 'utf8');
    const css = readFileSync(resolve('src/styles.css'), 'utf8');

    expect(settingsJs).toContain('let activeDrawerId = null;');
    expect(settingsJs).toContain('settings-drawer-list');
    expect(settingsJs).toContain('data-drawer-toggle=');
    expect(settingsJs).toContain('data-reminder-status');
    expect(settingsJs).toContain('data-test-reminder-60');
    expect(settingsJs).toContain('data-notif-channel');
    expect(settingsJs).toContain('syncReminder(true, next.reminderTime)');

    for (const id of ['appearance', 'app-icon', 'study', 'reminder', 'tts', 'ai', 'ai-fab', 'data', 'dev']) {
      expect(settingsJs).toContain(`id: '${id}'`);
    }

    expect(ttsJs).toContain('options?.embedded');
    expect(ttsJs).toContain('data-drawer-summary="tts"');

    expect(css).toContain('.settings-drawer-list');
    expect(css).toContain('.settings-drawer.open');
    expect(css).toContain('grid-template-rows: 0fr');
    expect(css).toContain('grid-template-rows: 1fr');
    expect(css).toContain('.reminder-status-banner');
  });

  it('keeps version synced across package.json, build.gradle, and diagnosticsPage.js', () => {
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'));
    const gradle = readFileSync(resolve('android/app/build.gradle'), 'utf8');
    const diag = readFileSync(resolve('src/ui/diagnosticsPage.js'), 'utf8');

    const gradleVer = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const diagVer = diag.match(/const\s+APP_VERSION\s*=\s*'([^']+)'/)?.[1];

    expect(pkg.version).toBeTruthy();
    expect(gradleVer).toBe(pkg.version);
    expect(diagVer).toBe(pkg.version);
    expect(gradle).toMatch(/versionCode\s+\d+/);
  });
});
