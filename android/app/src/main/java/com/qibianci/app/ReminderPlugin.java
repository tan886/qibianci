package com.qibianci.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * 原生每日复习提醒 Capacitor 插件，直接桥接 ReminderScheduler（AlarmClock）。
 */
@CapacitorPlugin(
        name = "Reminder",
        permissions = {
                @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications")
        }
)
public class ReminderPlugin extends Plugin {

    @PluginMethod
    public void scheduleDaily(PluginCall call) {
        Context ctx = getContext();
        int hour = call.getInt("hour", 20);
        int minute = call.getInt("minute", 0);
        String title = call.getString("title", ReminderScheduler.DEFAULT_TITLE);
        String body = call.getString("body", ReminderScheduler.DEFAULT_BODY);

        ReminderScheduler.ScheduleResult res = ReminderScheduler.scheduleDaily(ctx, hour, minute, title, body);
        boolean enabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("nextTriggerAt", res.triggerAtMillis);
        ret.put("mode", res.mode);
        ret.put("exactAlarm", res.exactAlarm);
        ret.put("notificationsEnabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelDaily(PluginCall call) {
        ReminderScheduler.cancelDaily(getContext());
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void sendTest(PluginCall call) {
        Context ctx = getContext();
        int delaySec = call.getInt("delaySec", 5);
        String title = call.getString("title", "七遍词 · 测试通知成功");
        String body = call.getString("body", "如果你看到了这条消息，说明原生闹钟提醒通道已正常打通！");

        ReminderScheduler.ScheduleResult res = ReminderScheduler.scheduleTest(ctx, delaySec, title, body);
        boolean enabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("delaySec", Math.max(2, Math.min(3600, delaySec)));
        ret.put("nextTriggerAt", res.triggerAtMillis);
        ret.put("mode", res.mode);
        ret.put("exactAlarm", res.exactAlarm);
        ret.put("notificationsEnabled", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        Context ctx = getContext();
        ReminderScheduler.ensureChannel(ctx);
        SharedPreferences prefs = ReminderScheduler.getPrefs(ctx);
        boolean notificationsEnabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
        boolean exactAlarm = ReminderScheduler.canScheduleExactAlarms(ctx);

        int channelImportance = -1;
        boolean channelBlocked = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                NotificationChannel ch = nm.getNotificationChannel(ReminderScheduler.CHANNEL_ID);
                if (ch != null) {
                    channelImportance = ch.getImportance();
                    channelBlocked = channelImportance == NotificationManager.IMPORTANCE_NONE;
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("enabled", prefs.getBoolean(ReminderScheduler.KEY_ENABLED, false));
        ret.put("hour", prefs.getInt(ReminderScheduler.KEY_HOUR, 20));
        ret.put("minute", prefs.getInt(ReminderScheduler.KEY_MINUTE, 0));
        ret.put("nextTriggerAt", prefs.getLong(ReminderScheduler.KEY_NEXT_TRIGGER_AT, 0L));
        ret.put("lastFiredAt", prefs.getLong(ReminderScheduler.KEY_LAST_FIRED_AT, 0L));
        ret.put("mode", prefs.getString(ReminderScheduler.KEY_MODE, ""));
        ret.put("notificationsEnabled", notificationsEnabled);
        ret.put("exactAlarm", exactAlarm);
        ret.put("channelImportance", channelImportance);
        ret.put("channelBlocked", channelBlocked);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "permCallback");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("granted", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(ret);
    }

    @PermissionCallback
    private void permCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(ret);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                fallback.setData(Uri.parse("package:" + ctx.getPackageName()));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(fallback);
                JSObject ret = new JSObject();
                ret.put("ok", true);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("无法打开精确闹钟设置：" + ex.getMessage());
            }
        }
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context ctx = getContext();
        ReminderScheduler.ensureChannel(ctx);
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
                intent.putExtra(Settings.EXTRA_CHANNEL_ID, ReminderScheduler.CHANNEL_ID);
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                fallback.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(fallback);
                JSObject ret = new JSObject();
                ret.put("ok", true);
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("无法打开通知渠道设置：" + ex.getMessage());
            }
        }
    }
}
