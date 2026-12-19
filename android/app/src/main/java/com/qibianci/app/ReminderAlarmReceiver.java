package com.qibianci.app;

import android.Manifest;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * 原生闹钟提醒广播接收器：短暂持有 WakeLock 防止锁屏休眠中断，
 * 弹出高优先级通知并在非测试模式下立即重排次日同一时刻。
 */
public class ReminderAlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wakeLock = null;
        if (pm != null) {
            try {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "qibianci:reminder_wake");
                wakeLock.acquire(10_000L);
            } catch (Exception ignored) {
                wakeLock = null;
            }
        }

        try {
            ReminderScheduler.ensureChannel(context);

            boolean isTest = intent != null && intent.getBooleanExtra(ReminderScheduler.EXTRA_IS_TEST, false);
            String title = intent != null ? intent.getStringExtra(ReminderScheduler.EXTRA_TITLE) : null;
            String body = intent != null ? intent.getStringExtra(ReminderScheduler.EXTRA_BODY) : null;
            if (title == null || title.trim().isEmpty()) {
                title = isTest ? "七遍词 · 测试通知成功" : ReminderScheduler.DEFAULT_TITLE;
            }
            if (body == null || body.trim().isEmpty()) {
                body = isTest ? "如果你看到了这条消息，说明原生闹钟提醒通道已正常打通！" : ReminderScheduler.DEFAULT_BODY;
            }

            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                piFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent openPi = PendingIntent.getActivity(context, isTest ? 2002 : 2001, openIntent, piFlags);

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, ReminderScheduler.CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_stat_reminder)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_REMINDER)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setDefaults(NotificationCompat.DEFAULT_ALL)
                    .setAutoCancel(true)
                    .setContentIntent(openPi)
                    .setWhen(System.currentTimeMillis());

            NotificationManagerCompat nm = NotificationManagerCompat.from(context);
            boolean canPost = nm.areNotificationsEnabled();
            if (canPost && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                canPost = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                        == PackageManager.PERMISSION_GRANTED;
            }
            if (canPost) {
                try {
                    nm.notify(
                            isTest ? ReminderScheduler.TEST_REQUEST_CODE : ReminderScheduler.DAILY_REQUEST_CODE,
                            builder.build()
                    );
                } catch (SecurityException ignored) {
                }
            }

            if (!isTest) {
                ReminderScheduler.recordLastFired(context, System.currentTimeMillis());
                ReminderScheduler.rescheduleIfEnabled(context);
            }
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try {
                    wakeLock.release();
                } catch (Exception ignored) {
                }
            }
        }
    }
}
