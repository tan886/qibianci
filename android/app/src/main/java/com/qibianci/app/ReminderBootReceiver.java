package com.qibianci.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 系统重启、覆盖升级、时区/时间变更或精确闹钟权限变更后自动恢复每日提醒。
 */
public class ReminderBootReceiver extends BroadcastReceiver {

    private static final String ACTION_EXACT_ALARM_CHANGED =
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || ACTION_EXACT_ALARM_CHANGED.equals(action)) {
            try {
                ReminderScheduler.rescheduleIfEnabled(context);
            } catch (Exception ignored) {
            }
        }
    }
}
