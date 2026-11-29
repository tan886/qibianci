package com.qibianci.app;

import android.app.ActivityManager;
import android.content.Context;
import android.os.SystemClock;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Capacitor 桥接层：Java 只负责线程、状态和事件，7B 推理全部在 llama.cpp 原生层完成。
 */
@CapacitorPlugin(name = "LocalLlm")
public class LocalLlmPlugin extends Plugin {
    private static final String TAG = "LocalLlm";
    private static final int DEFAULT_CTX = 2048;
    private static final int MAX_TOKENS = 512;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean generating = new AtomicBoolean(false);
    private volatile boolean loaded = false;
    private volatile String modelPath = "";
    private volatile int nCtx = DEFAULT_CTX;
    private volatile int nGpuLayers = 0;
    private volatile int nThreads = 4;

    private native void nativeInit();

    private native int nativeLoad(String modelPath, int nCtx, int nGpuLayers, int nThreads);

    private native int nativeStart(String prompt, int maxTokens);

    private native byte[] nativeNext();

    private native void nativeStop();

    private native void nativeClearContext();

    private native void nativeUnload();

    private native void nativeShutdown();

    private native String nativeSystemInfo();

    private native int nativeGenerated();

    @Override
    public void load() {
        try {
            System.loadLibrary("qibianci_llm");
            nativeInit();
            Log.i(TAG, "native llama library loaded");
        } catch (Throwable e) {
            Log.e(TAG, "native llama library load failed", e);
        }
    }

    @Override
    protected void handleOnDestroy() {
        generating.set(false);
        try {
            nativeStop();
            nativeShutdown();
        } catch (Throwable ignored) {
            // native library may be unavailable
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private JSObject memoryInfo() {
        JSObject out = new JSObject();
        try {
            ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(info);
            out.put("availMem", info.availMem);
            out.put("totalMem", info.totalMem);
            out.put("threshold", info.threshold);
            out.put("lowMemory", info.lowMemory);
        } catch (Exception e) {
            out.put("error", e.getMessage());
        }
        Runtime runtime = Runtime.getRuntime();
        out.put("javaMaxMemory", runtime.maxMemory());
        out.put("javaTotalMemory", runtime.totalMemory());
        out.put("javaFreeMemory", runtime.freeMemory());
        return out;
    }

    private JSObject statusObject() {
        JSObject out = new JSObject();
        out.put("loaded", loaded);
        out.put("generating", generating.get());
        out.put("modelPath", modelPath);
        out.put("contextSize", nCtx);
        out.put("gpuLayers", nGpuLayers);
        out.put("threads", nThreads);
        String info = "";
        try {
            info = nativeSystemInfo();
        } catch (Throwable e) {
            info = e.getMessage() == null ? "native library unavailable" : e.getMessage();
        }
        out.put("systemInfo", info);
        out.put("backend", info != null && info.toLowerCase().contains("vulkan") ? "Vulkan/CPU" : "CPU");
        out.put("memory", memoryInfo());
        return out;
    }

    private void emit(String event, JSObject payload) {
        try {
            if (getActivity() != null) {
                getActivity().runOnUiThread(() -> notifyListeners(event, payload));
            } else {
                notifyListeners(event, payload);
            }
        } catch (Exception e) {
            Log.w(TAG, "emit " + event + " failed", e);
        }
    }

    @PluginMethod
    public void initialize(PluginCall call) {
        try {
            nativeInit();
            call.resolve(statusObject());
        } catch (Throwable e) {
            call.reject("原生推理库不可用：" + e.getMessage(), "NATIVE_UNAVAILABLE");
        }
    }

    @PluginMethod
    public void loadModel(PluginCall call) {
        String path = call.getString("path", "");
        int ctx = call.getInt("nCtx", DEFAULT_CTX);
        int gpuLayers = call.getInt("nGpuLayers", 0);
        int threads = call.getInt("nThreads", 4);
        if (path == null || path.isEmpty()) {
            call.reject("模型路径为空", "MODEL_PATH_EMPTY");
            return;
        }
        File file = new File(path);
        if (!file.isFile() || !file.canRead()) {
            call.reject("模型文件不存在或不可读：" + path, "MODEL_NOT_FOUND");
            return;
        }
        if (file.length() != ModelManagerPlugin.MODEL_SIZE) {
            call.reject("模型文件大小不匹配，请重新下载或导入", "MODEL_SIZE_MISMATCH");
            return;
        }
        File shaFile = new File(file.getParentFile(), file.getName() + ".sha256");
        if (!shaFile.isFile()) {
            call.reject("模型尚未通过 SHA-256 校验，请先在设置中校验", "MODEL_NOT_VERIFIED");
            return;
        }
        try (java.io.FileInputStream in = new java.io.FileInputStream(shaFile)) {
            byte[] buffer = new byte[128];
            int n = in.read(buffer);
            String stored = n <= 0 ? "" : new String(buffer, 0, n, "UTF-8").trim();
            if (!ModelManagerPlugin.MODEL_SHA256.equalsIgnoreCase(stored)) {
                call.reject("模型校验记录不匹配，请重新校验模型", "MODEL_NOT_VERIFIED");
                return;
            }
        } catch (Exception e) {
            call.reject("读取模型校验记录失败", "MODEL_NOT_VERIFIED");
            return;
        }
        if (generating.get()) {
            call.reject("正在生成，先停止再加载模型", "BUSY");
            return;
        }
        try {
            ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mem = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mem);
            long required = 4L * 1024 * 1024 * 1024;
            if (mem.availMem > 0 && mem.availMem < required) {
                call.reject("可用内存不足（约 " + (mem.availMem / 1024 / 1024) + " MB），加载 7B 模型至少需要约 4GB 可用内存", "LOW_MEMORY");
                return;
            }
        } catch (Exception ignored) {
        }
        executor.execute(() -> {
            try {
                nativeStop();
                nativeUnload();
                loaded = false;
                long start = SystemClock.elapsedRealtime();
                int rc = nativeLoad(path, Math.max(512, Math.min(4096, ctx)),
                        Math.max(0, gpuLayers), Math.max(1, Math.min(8, threads)));
                if (rc != 0) {
                    call.reject("模型加载失败，错误码 " + rc, "MODEL_LOAD_FAILED");
                    return;
                }
                loaded = true;
                modelPath = path;
                nCtx = Math.max(512, Math.min(4096, ctx));
                nGpuLayers = Math.max(0, gpuLayers);
                nThreads = Math.max(1, Math.min(8, threads));
                JSObject out = statusObject();
                out.put("loadMs", SystemClock.elapsedRealtime() - start);
                call.resolve(out);
                emit("llmStatus", statusObject());
            } catch (Throwable e) {
                Log.e(TAG, "load model failed", e);
                call.reject(e.getMessage() == null ? "模型加载失败" : e.getMessage(), "MODEL_LOAD_FAILED");
            }
        });
    }

    @PluginMethod
    public void generate(PluginCall call) {
        if (!loaded) {
            call.reject("尚未加载本地模型", "MODEL_NOT_LOADED");
            return;
        }
        if (!generating.compareAndSet(false, true)) {
            call.reject("已有生成任务", "BUSY");
            return;
        }
        String prompt = call.getString("prompt", "");
        int maxTokens = call.getInt("maxTokens", MAX_TOKENS);
        if (prompt == null || prompt.isEmpty()) {
            generating.set(false);
            call.reject("prompt 为空", "PROMPT_EMPTY");
            return;
        }
        maxTokens = Math.max(1, Math.min(MAX_TOKENS, maxTokens));
        final int limit = maxTokens;
        executor.execute(() -> {
            long start = SystemClock.elapsedRealtime();
            long firstTokenAt = 0;
            int count = 0;
            try {
                int rc = nativeStart(prompt, limit);
                if (rc != 0) {
                    JSObject err = new JSObject();
                    err.put("code", "PROMPT_TOO_LONG");
                    err.put("message", rc == -3 ? "上下文超出限制，请清空会话或缩短输入" : "推理启动失败：" + rc);
                    emit("llmError", err);
                    generating.set(false);
                    return;
                }
                for (;;) {
                    byte[] bytes = nativeNext();
                    if (bytes == null) break;
                    if (bytes.length == 0) continue;
                    if (firstTokenAt == 0) firstTokenAt = SystemClock.elapsedRealtime();
                    count += 1;
                    JSObject token = new JSObject();
                    token.put("tokenBase64", android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP));
                    token.put("index", count);
                    emit("llmToken", token);
                }
                long end = SystemClock.elapsedRealtime();
                JSObject done = new JSObject();
                done.put("tokens", count);
                done.put("elapsedMs", end - start);
                done.put("firstTokenMs", firstTokenAt == 0 ? -1 : firstTokenAt - start);
                done.put("tokensPerSecond", end > start ? (count * 1000.0 / (end - start)) : 0);
                done.put("generated", nativeGenerated());
                emit("llmDone", done);
            } catch (Throwable e) {
                Log.e(TAG, "generate failed", e);
                JSObject err = new JSObject();
                err.put("message", e.getMessage() == null ? "生成失败" : e.getMessage());
                emit("llmError", err);
            } finally {
                generating.set(false);
            }
        });
        JSObject out = new JSObject();
        out.put("started", true);
        out.put("maxTokens", limit);
        call.resolve(out);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            nativeStop();
            generating.set(false);
            call.resolve();
        } catch (Throwable e) {
            call.reject(e.getMessage() == null ? "停止失败" : e.getMessage());
        }
    }

    @PluginMethod
    public void clearContext(PluginCall call) {
        try {
            nativeClearContext();
            call.resolve(statusObject());
        } catch (Throwable e) {
            call.reject(e.getMessage() == null ? "清理上下文失败" : e.getMessage());
        }
    }

    @PluginMethod
    public void unload(PluginCall call) {
        if (generating.get()) {
            call.reject("正在生成，先停止再卸载", "BUSY");
            return;
        }
        executor.execute(() -> {
            try {
                nativeStop();
                nativeUnload();
                loaded = false;
                modelPath = "";
                JSObject out = statusObject();
                call.resolve(out);
                emit("llmStatus", out);
            } catch (Throwable e) {
                call.reject(e.getMessage() == null ? "卸载失败" : e.getMessage());
            }
        });
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject());
    }

    @PluginMethod
    public void systemInfo(PluginCall call) {
        JSObject out = new JSObject();
        try {
            out.put("systemInfo", nativeSystemInfo());
        } catch (Throwable e) {
            out.put("systemInfo", "native library unavailable");
        }
        out.put("memory", memoryInfo());
        call.resolve(out);
    }
}
