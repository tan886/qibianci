package com.qibianci.app;

import android.content.Intent;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Android 原生 TextToSpeech 插件。
 * 只使用手机系统语音，不发起网络请求，不需要任何云端密钥。
 */
@CapacitorPlugin(name = "SystemTts")
public class SystemTtsPlugin extends Plugin implements TextToSpeech.OnInitListener {
    private static final String TAG = "SystemTts";
    private static final AtomicInteger UTTERANCE_ID = new AtomicInteger(1);

    private TextToSpeech tts;
    private volatile boolean initialized;
    private volatile String initError = "";
    private volatile String engineName = "";
    private volatile float rate = 0.9f;
    private volatile float pitch = 1.0f;
    private volatile String language = "en-US";

    @Override
    public void load() {
        try {
            tts = new TextToSpeech(getContext(), this);
        } catch (Exception e) {
            initError = e.getMessage() == null ? "TextToSpeech 初始化失败" : e.getMessage();
            Log.e(TAG, "init failed", e);
        }
    }

    @Override
    protected void handleOnDestroy() {
        try {
            if (tts != null) {
                tts.stop();
                tts.shutdown();
                tts = null;
            }
        } catch (Exception ignored) {
        }
        initialized = false;
        super.handleOnDestroy();
    }

    @Override
    public void onInit(int status) {
        if (status != TextToSpeech.SUCCESS) {
            initError = "系统 TTS 初始化失败，状态码 " + status;
            initialized = false;
            notifyStatus();
            return;
        }
        initialized = true;
        initError = "";
        try {
            engineName = tts.getDefaultEngine() == null ? "" : tts.getDefaultEngine();
            tts.setLanguage(Locale.US);
            tts.setSpeechRate(rate);
            tts.setPitch(pitch);
        } catch (Exception e) {
            Log.w(TAG, "apply defaults failed", e);
        }
        notifyStatus();
    }

    private boolean ensureReady(PluginCall call) {
        if (!initialized) {
            call.reject(initError.isEmpty() ? "系统 TTS 尚未初始化完成，请稍后重试" : initError, "TTS_NOT_READY");
            return false;
        }
        return true;
    }

    private List<Voice> englishVoices() {
        List<Voice> out = new ArrayList<>();
        if (!initialized || tts == null) return out;
        try {
            Set<Voice> all = tts.getVoices();
            if (all == null) return out;
            for (Voice voice : all) {
                Locale locale = voice.getLocale();
                // 保留系统真实存在的英语音色，并标记是否需要联网，不虚构离线音色。
                if (locale != null && "en".equals(locale.getLanguage())) {
                    out.add(voice);
                }
            }
            out.sort(Comparator.comparing(Voice::getName));
        } catch (Exception e) {
            Log.w(TAG, "getVoices failed", e);
        }
        return out;
    }

    private boolean hasEnglishData() {
        if (!initialized || tts == null) return false;
        try {
            int available = tts.isLanguageAvailable(Locale.US);
            return available >= TextToSpeech.LANG_AVAILABLE;
        } catch (Exception e) {
            return false;
        }
    }

    private JSObject statusObject() {
        List<Voice> voices = englishVoices();
        int offlineVoices = 0;
        for (Voice voice : voices) {
            if (!voice.isNetworkConnectionRequired()) offlineVoices += 1;
        }
        JSObject result = new JSObject();
        result.put("initialized", initialized);
        result.put("available", initialized && (hasEnglishData() || !voices.isEmpty()));
        result.put("hasEnglishVoice", !voices.isEmpty());
        result.put("offlineVoiceCount", offlineVoices);
        result.put("engine", engineName);
        result.put("voiceCount", voices.size());
        result.put("language", language);
        result.put("rate", rate);
        result.put("pitch", pitch);
        result.put("error", initError);
        result.put("voices", voicesArray(voices));
        return result;
    }

    private JSArray voicesArray(List<Voice> voices) {
        JSArray array = new JSArray();
        for (Voice voice : voices) {
            JSObject item = new JSObject();
            item.put("name", voice.getName());
            item.put("locale", voice.getLocale() == null ? "" : voice.getLocale().toLanguageTag());
            item.put("language", voice.getLocale() == null ? "" : voice.getLocale().getLanguage());
            item.put("quality", voice.getQuality());
            item.put("latency", voice.getLatency());
            item.put("networkRequired", voice.isNetworkConnectionRequired());
            array.put(item);
        }
        return array;
    }

    private void notifyStatus() {
        try {
            notifyListeners("statusChanged", statusObject(), true);
        } catch (Exception e) {
            Log.w(TAG, "notify status failed", e);
        }
    }

    @PluginMethod
    public void initialize(PluginCall call) {
        if (tts == null) {
            load();
        }
        JSObject result = new JSObject();
        result.put("initializing", !initialized && tts != null);
        result.put("status", statusObject());
        call.resolve(result);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(statusObject());
    }

    @PluginMethod
    public void getVoices(PluginCall call) {
        JSObject result = new JSObject();
        result.put("voices", voicesArray(englishVoices()));
        call.resolve(result);
    }

    @PluginMethod
    public void speak(PluginCall call) {
        if (!ensureReady(call)) return;
        String text = call.getString("text", "");
        text = text == null ? "" : text.trim();
        if (text.isEmpty()) {
            call.reject("没有可朗读的文本", "EMPTY_TEXT");
            return;
        }
        String voiceName = call.getString("voice", "");
        String lang = call.getString("language", language);
        double requestedRate = call.getDouble("rate", (double) rate);
        double requestedPitch = call.getDouble("pitch", (double) pitch);

        try {
            Locale locale = Locale.forLanguageTag(lang == null || lang.isEmpty() ? "en-US" : lang);
            tts.setLanguage(locale);
            // 关键修复：把用户语速写回插件状态。
            // 旧实现只 setSpeechRate 不保存；TTS 服务重新初始化（onInit）时会用字段里的 0.9 覆盖用户设置，
            // 表现就是“语速偶尔突然变快、设置像被重置”。
            rate = (float) Math.max(0.1, Math.min(3.0, requestedRate));
            pitch = (float) Math.max(0.0, Math.min(2.0, requestedPitch));
            language = lang == null || lang.isEmpty() ? language : lang;
            tts.setSpeechRate(rate);
            tts.setPitch(pitch);
            if (voiceName != null && !voiceName.isEmpty()) {
                for (Voice voice : englishVoices()) {
                    if (voice.getName().equals(voiceName)) {
                        tts.setVoice(voice);
                        break;
                    }
                }
            }
            tts.stop();
            String utteranceId = "qibianci-" + UTTERANCE_ID.getAndIncrement();
            int ret = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId);
            if (ret == TextToSpeech.ERROR) {
                call.reject("系统语音朗读失败", "TTS_SPEAK_FAILED");
                return;
            }
            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("engine", engineName);
            result.put("voice", voiceName == null ? "" : voiceName);
            call.resolve(result);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "系统语音朗读失败" : e.getMessage(), "TTS_SPEAK_FAILED");
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            if (tts != null) tts.stop();
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "停止朗读失败" : e.getMessage());
        }
    }

    @PluginMethod
    public void setLanguage(PluginCall call) {
        if (!ensureReady(call)) return;
        String lang = call.getString("language", "en-US");
        try {
            Locale locale = Locale.forLanguageTag(lang == null || lang.isEmpty() ? "en-US" : lang);
            int result = tts.setLanguage(locale);
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                call.reject("系统缺少该语言的语音数据", "TTS_LANG_MISSING");
                return;
            }
            language = lang;
            JSObject out = new JSObject();
            out.put("language", language);
            call.resolve(out);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "设置语言失败" : e.getMessage());
        }
    }

    @PluginMethod
    public void setRate(PluginCall call) {
        if (!ensureReady(call)) return;
        double value = call.getDouble("rate", (double) rate);
        rate = (float) Math.max(0.1, Math.min(3.0, value));
        try {
            tts.setSpeechRate(rate);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "设置语速失败" : e.getMessage());
            return;
        }
        JSObject out = new JSObject();
        out.put("rate", rate);
        call.resolve(out);
    }

    @PluginMethod
    public void setPitch(PluginCall call) {
        if (!ensureReady(call)) return;
        double value = call.getDouble("pitch", (double) pitch);
        pitch = (float) Math.max(0.0, Math.min(2.0, value));
        try {
            tts.setPitch(pitch);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "设置音调失败" : e.getMessage());
            return;
        }
        JSObject out = new JSObject();
        out.put("pitch", pitch);
        call.resolve(out);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent intent = new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception first) {
            try {
                Intent intent = new Intent("com.android.settings.TTS_SETTINGS");
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                call.resolve();
            } catch (Exception second) {
                call.reject("无法打开系统语音设置，请手动进入系统设置安装英语语音数据");
            }
        }
    }
}
