package com.qibianci.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 自定义桌面图标插件：
 * 1. 通过 <activity-alias> 切换 6 套预设主桌面图标
 * 2. 通过 Android 8+ ShortcutManager.requestPinShortcut 支持上传相册任意图片与自定义名称创建桌面快捷图标
 */
@CapacitorPlugin(name = "AppIcon")
public class AppIconPlugin extends Plugin {

    private static final Map<String, String> ALIAS_MAP = new LinkedHashMap<>();
    static {
        ALIAS_MAP.put("default", "com.qibianci.app.LauncherDefault");
        ALIAS_MAP.put("purple", "com.qibianci.app.LauncherPurple");
        ALIAS_MAP.put("claude", "com.qibianci.app.LauncherClaude");
        ALIAS_MAP.put("forest", "com.qibianci.app.LauncherForest");
        ALIAS_MAP.put("glass", "com.qibianci.app.LauncherGlass");
        ALIAS_MAP.put("obsidian", "com.qibianci.app.LauncherObsidian");
    }

    @PluginMethod
    public void getIconState(PluginCall call) {
        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        String current = "default";
        for (Map.Entry<String, String> entry : ALIAS_MAP.entrySet()) {
            ComponentName cn = new ComponentName(ctx, entry.getValue());
            int state = pm.getComponentEnabledSetting(cn);
            if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                current = entry.getKey();
                break;
            }
            if ("default".equals(entry.getKey()) && state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) {
                current = "default";
            }
        }

        boolean canPin = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ShortcutManager sm = ctx.getSystemService(ShortcutManager.class);
            canPin = sm != null && sm.isRequestPinShortcutSupported();
        }

        JSObject ret = new JSObject();
        ret.put("iconId", current);
        ret.put("canPinShortcut", canPin);
        call.resolve(ret);
    }

    @PluginMethod
    public void setPresetIcon(PluginCall call) {
        String iconId = call.getString("iconId", "default");
        String targetClass = ALIAS_MAP.get(iconId);
        if (targetClass == null) {
            call.reject("不支持的图标预设：" + iconId);
            return;
        }
        try {
            Context ctx = getContext();
            PackageManager pm = ctx.getPackageManager();
            // 先启用目标 alias，再禁用其余 5 个，确保任意时刻都有唯一主入口
            pm.setComponentEnabledSetting(
                    new ComponentName(ctx, targetClass),
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP
            );
            for (Map.Entry<String, String> entry : ALIAS_MAP.entrySet()) {
                if (entry.getValue().equals(targetClass)) continue;
                pm.setComponentEnabledSetting(
                        new ComponentName(ctx, entry.getValue()),
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP
                );
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("iconId", iconId);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("切换桌面图标失败：" + e.getMessage());
        }
    }

    @PluginMethod
    public void pinCustomShortcut(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            call.reject("当前系统版本低于 Android 8.0，不支持自定义桌面快捷图标");
            return;
        }
        String label = call.getString("label", "七遍词");
        String imageBase64 = call.getString("imageBase64", "");
        if (label == null || label.trim().isEmpty()) {
            label = "七遍词";
        } else {
            label = label.trim();
        }
        if (imageBase64 == null || imageBase64.trim().isEmpty()) {
            call.reject("请先选择一张图片");
            return;
        }

        try {
            String cleanB64 = imageBase64;
            int comma = cleanB64.indexOf(',');
            if (comma >= 0) {
                cleanB64 = cleanB64.substring(comma + 1);
            }
            byte[] decoded = Base64.decode(cleanB64, Base64.DEFAULT);
            Bitmap raw = BitmapFactory.decodeByteArray(decoded, 0, decoded.length);
            if (raw == null) {
                call.reject("图片解析失败，请换一张 PNG/JPG 图片");
                return;
            }
            Bitmap scaled = Bitmap.createScaledBitmap(raw, 256, 256, true);
            if (scaled != raw) {
                raw.recycle();
            }

            Context ctx = getContext();
            ShortcutManager sm = ctx.getSystemService(ShortcutManager.class);
            if (sm == null || !sm.isRequestPinShortcutSupported()) {
                call.reject("当前桌面不支持添加自定义快捷图标，请在系统设置开启「创建桌面快捷方式」权限");
                return;
            }

            Intent launch = new Intent(Intent.ACTION_MAIN);
            launch.addCategory(Intent.CATEGORY_LAUNCHER);
            launch.setClassName(ctx, MainActivity.class.getName());
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);

            String shortcutId = "qibianci_custom_" + System.currentTimeMillis();
            ShortcutInfo info = new ShortcutInfo.Builder(ctx, shortcutId)
                    .setShortLabel(label)
                    .setLongLabel(label)
                    .setIcon(Icon.createWithAdaptiveBitmap(scaled))
                    .setIntent(launch)
                    .build();

            boolean requested = sm.requestPinShortcut(info, null);
            JSObject ret = new JSObject();
            ret.put("ok", requested);
            ret.put("label", label);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("创建自定义图标失败：" + e.getMessage());
        }
    }
}
