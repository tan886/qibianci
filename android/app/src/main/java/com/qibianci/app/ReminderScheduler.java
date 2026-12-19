package com.qibianci.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import java.util.Calendar;

/**
 * 原生每日复习提醒调度器（0.19.12）。
 *
 * 使用 AlarmManager.setAlarmClock()（闹钟级唤醒）替代 @capacitor/local-notifications 的
 * Notification Parcelable + setExact(RTC)，避免 Android 12–16 / ColorOS Doze 与进程冻结吞掉提醒，
 * 并显式将秒与毫秒清零以保证在目标 HH:mm:00 准点触发。
 */
public final class ReminderScheduler {

    public static final String PREFS_NAME = "qibianci_reminder_prefs";
    public static final String CHANNEL_ID = "qibianci_reminder";
    public static final int DAILY_REQUEST_CODE = 1001;
    public static final int TEST_REQUEST_CODE = 1002;

    public static final String EXTRA_IS_TEST = "is_test";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";

    public static final String DEFAULT_TITLE = "七遍词 · 复习时间到";
    public static final String DEFAULT_BODY = "今天还有单词或句子等你巩固一下哦";

    public static final String KEY_ENABLED = "enabled";
    public static final String KEY_HOUR = "hour";
    public static final String KEY_MINUTE = "minute";
    public static final String KEY_TITLE = "title";
    public static final String KEY_BODY = "body";
    public static final String KEY_NEXT_TRIGGER_AT = "nextTriggerAt";
    public static final String KEY_LAST_FIRED_AT = "lastFiredAt";
    public static final String KEY_MODE = "mode";

    public static final class ScheduleResult {
        public final long triggerAtMillis;
        public final String mode;
        public final boolean exactAlarm;

        public ScheduleResult(long triggerAtMillis, String mode, boolean exactAlarm) {
            this.triggerAtMillis = triggerAtMillis;
            this.mode = mode;
            this.exactAlarm = exactAlarm;
        }
    }

    private ReminderScheduler() {}

    public static SharedPreferences getPrefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
        if (existing != null) return;

        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "每日复习提醒",
                NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("七遍词每日定时背词与复习提醒（建议开启通知横幅与声音）");
        channel.enableVibration(true);
        channel.enableLights(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);

        Uri soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        if (soundUri != null) {
            AudioAttributes audioAttrs = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .build();
            channel.setSound(soundUri, audioAttrs);
        }
        nm.createNotificationChannel(channel);
    }

    public static long computeNextTriggerMillis(int hour, int minute, long nowMillis) {
        int h = Math.max(0, Math.min(23, hour));
        int m = Math.max(0, Math.min(59, minute));
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(nowMillis);
        cal.set(Calendar.HOUR_OF_DAY, h);
        cal.set(Calendar.MINUTE, m);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= nowMillis + 1000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }
        return cal.getTimeInMillis();
    }

    public static boolean canScheduleExactAlarms(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    private static int immutableFlags(int baseFlags) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return baseFlags | PendingIntent.FLAG_IMMUTABLE;
        }
        return baseFlags;
    }

    private static String scheduleAlarm(
            Context ctx,
            int requestCode,
            long triggerAtMillis,
            boolean isTest,
            String title,
            String body
    ) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return "unavailable";

        Intent intent = new Intent(ctx, ReminderAlarmReceiver.class);
        intent.putExtra(EXTRA_IS_TEST, isTest);
        intent.putExtra(EXTRA_TITLE, title);
        intent.putExtra(EXTRA_BODY, body);

        int flags = immutableFlags(PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, requestCode, intent, flags);
        am.cancel(pi);

        if (canScheduleExactAlarms(ctx)) {
            Intent showIntent = new Intent(ctx, MainActivity.class);
            showIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent showPi = PendingIntent.getActivity(ctx, requestCode + 100, showIntent, flags);
            AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(triggerAtMillis, showPi);
            am.setAlarmClock(info, pi);
            return "alarmClock";
        } else {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            }
            return "inexact";
        }
    }

    public static ScheduleResult scheduleDaily(Context ctx, int hour, int minute, String title, String body) {
        int safeHour = Math.max(0, Math.min(23, hour));
        int safeMinute = Math.max(0, Math.min(59, minute));
        String safeTitle = (title == null || title.trim().isEmpty()) ? DEFAULT_TITLE : title.trim();
        String safeBody = (body == null || body.trim().isEmpty()) ? DEFAULT_BODY : body.trim();

        Context appCtx = ctx.getApplicationContext();
        ensureChannel(appCtx);

        long triggerAt = computeNextTriggerMillis(safeHour, safeMinute, System.currentTimeMillis());
        String mode = scheduleAlarm(appCtx, DAILY_REQUEST_CODE, triggerAt, false, safeTitle, safeBody);
        boolean exact = canScheduleExactAlarms(appCtx);

        getPrefs(appCtx).edit()
                .putBoolean(KEY_ENABLED, true)
                .putInt(KEY_HOUR, safeHour)
                .putInt(KEY_MINUTE, safeMinute)
                .putString(KEY_TITLE, safeTitle)
                .putString(KEY_BODY, safeBody)
                .putLong(KEY_NEXT_TRIGGER_AT, triggerAt)
                .putString(KEY_MODE, mode)
                .apply();

        return new ScheduleResult(triggerAt, mode, exact);
    }

    public static ScheduleResult rescheduleIfEnabled(Context ctx) {
        Context appCtx = ctx.getApplicationContext();
        SharedPreferences prefs = getPrefs(appCtx);
        if (!prefs.getBoolean(KEY_ENABLED, false)) {
            return null;
        }
        int hour = prefs.getInt(KEY_HOUR, 20);
        int minute = prefs.getInt(KEY_MINUTE, 0);
        String title = prefs.getString(KEY_TITLE, DEFAULT_TITLE);
        String body = prefs.getString(KEY_BODY, DEFAULT_BODY);
        return scheduleDaily(appCtx, hour, minute, title, body);
    }

    public static void cancelDaily(Context ctx) {
        Context appCtx = ctx.getApplicationContext();
        getPrefs(appCtx).edit()
                .putBoolean(KEY_ENABLED, false)
                .putLong(KEY_NEXT_TRIGGER_AT, 0L)
                .putString(KEY_MODE, "")
                .apply();

        AlarmManager am = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(appCtx, ReminderAlarmReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(
                appCtx,
                DAILY_REQUEST_CODE,
                intent,
                immutableFlags(PendingIntent.FLAG_NO_CREATE)
        );
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }

    public static ScheduleResult scheduleTest(Context ctx, int delaySec, String title, String body) {
        int safeDelay = Math.max(2, Math.min(3600, delaySec));
        String safeTitle = (title == null || title.trim().isEmpty()) ? "七遍词 · 测试通知成功" : title.trim();
        String safeBody = (body == null || body.trim().isEmpty())
                ? "如果你看到了这条消息，说明原生闹钟提醒通道已正常打通！"
                : body.trim();

        Context appCtx = ctx.getApplicationContext();
        ensureChannel(appCtx);

        long triggerAt = System.currentTimeMillis() + safeDelay * 1000L;
        String mode = scheduleAlarm(appCtx, TEST_REQUEST_CODE, triggerAt, true, safeTitle, safeBody);
        boolean exact = canScheduleExactAlarms(appCtx);
        return new ScheduleResult(triggerAt, mode, exact);
    }

    public static void recordLastFired(Context ctx, long timestampMillis) {
        getPrefs(ctx).edit().putLong(KEY_LAST_FIRED_AT, timestampMillis).apply();
    }
}
