package com.qibianci.app;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * 本地推理桥接层。
 *
 * 线程模型：
 * - nativeExecutor：单线程，独占 load / unload / shutdown / 生成循环；
 * - ModelTaskExecutors.io()：单线程，执行加载前 SHA-256；
 * - 协调器保证同一时刻只有一个模型操作，旧任务完成不会覆盖新状态。
 */
@CapacitorPlugin(name = "LocalLlm")
public class LocalLlmPlugin extends Plugin {
    private static final String TAG = "LocalLlm";
    private static final int MAX_TOKENS_LIMIT = 2048;

    private final ExecutorService nativeExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "qibianci-native-model");
        t.setDaemon(true);
        return t;
    });

    private volatile boolean loadCancelRequested = false;
    private volatile long loadOperationId = 0;
    private volatile String loadingModelId = "";
    private volatile String lastVerifiedModelId = "";
    private volatile long lastVerifiedAt = 0;
    private volatile int contextSize = 2048;
    private volatile int gpuLayers = 0;
    private volatile int effectiveGpuLayers = 0;
    private volatile int modelLayers = 0;
    private volatile int threads = 4;
    private volatile int batchSize = 512;
    private volatile long loadMs = 0;
    private volatile String backendMode = "cpu";
    private volatile boolean gpuFallback = false;
    private volatile String gpuFallbackReason = "";
    private volatile String backendInfoJson = "{}";
    private volatile String systemInfoCache = "";
    private volatile String loadedPath = "";
    private volatile int loadPercent = 0;
    private volatile String loadStage = "";
    /**
     * 本次生成是否已被请求停止。
     * 与 native 的 g_cancel 配合：解决“nativeStart 还没开始就调用 stop”被重置标记吞掉的竞态。
     */
    private volatile boolean stopRequested = false;

    private native void nativeInit();

    private native int nativeLoad(String modelPath, int nCtx, int nGpuLayers, int nThreads, int nBatch);

    private native int nativeStart(String prompt, int maxTokens, float temperature,
                                   float topP, int topK, float repeatPenalty);

    private native byte[] nativeNext();

    private native void nativeStop();

    private native void nativeClearContext();

    private native void nativeUnload();

    private native void nativeShutdown();

    private native String nativeSystemInfo();

    private native String nativeBackendInfo();

    private native int nativeGenerated();

    private native int nativeLastError();

    private native String nativeStats();

    /** R11.2.2：原生最近错误详情（code/stage/detail）。 */
    private native String nativeLastErrorDetail();

    /** R11.2.2：取走原生环形日志（JSON 数组）。 */
    private native String nativeDrainLogs();

    // ---------------- R11.2.2 诊断日志 ----------------
    private static final int MAX_JAVA_LOGS = 300;
    private static final java.util.ArrayDeque<String> JAVA_LOGS = new java.util.ArrayDeque<>();
    private static volatile String lastErrorDetailJson = "{}";

    private static synchronized void jlog(String level, String tag, String message) {
        String safe = message == null ? "" : message.replace("\\", "\\\\")
                .replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "\\r");
        String line = "{\"ms\":" + System.currentTimeMillis() + ",\"level\":\"" + level
                + "\",\"tag\":\"" + tag + "\",\"msg\":\"" + safe + "\"}";
        JAVA_LOGS.addLast(line);
        while (JAVA_LOGS.size() > MAX_JAVA_LOGS) JAVA_LOGS.removeFirst();
    }

    private String drainJavaLogs() {
        StringBuilder sb = new StringBuilder("[");
        synchronized (LocalLlmPlugin.class) {
            boolean first = true;
            while (!JAVA_LOGS.isEmpty()) {
                if (!first) sb.append(',');
                first = false;
                sb.append(JAVA_LOGS.removeFirst());
            }
        }
        sb.append(']');
        return sb.toString();
    }

    /** 在 nativeExecutor 线程调用，读取并缓存最近一次原生错误的阶段与详情。 */
    private void refreshNativeErrorDetail() {
        try {
            String raw = nativeLastErrorDetail();
            if (raw != null && !raw.isEmpty()) lastErrorDetailJson = raw;
        } catch (Throwable e) {
            jlog("WARN", "LocalLlm", "nativeLastErrorDetail failed: " + e.getMessage());
        }
    }

    @Override
    public void load() {
        ModelRegistry.ensureLoaded(getContext());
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
        loadCancelRequested = true;
        try {
            ModelOperationCoordinator.Snapshot snap = ModelOperationCoordinator.get().snapshot();
            if (snap.state == ModelOperationState.GENERATING
                    || snap.state == ModelOperationState.STOPPING) {
                nativeStop();
            }
            nativeExecutor.execute(() -> {
                try {
                    nativeStop();
                    nativeShutdown();
                } catch (Throwable ignored) {
                }
            });
            nativeExecutor.shutdown();
            // 给 native 释放留出有限时间，但绝不无限阻塞主线程。
            nativeExecutor.awaitTermination(2, TimeUnit.SECONDS);
        } catch (Throwable ignored) {
        }
        ModelOperationCoordinator.get().forceIdle();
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
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
                if (pm != null) out.put("thermalStatus", pm.getCurrentThermalStatus());
            }
        } catch (Exception ignored) {
        }
        Runtime runtime = Runtime.getRuntime();
        out.put("javaMaxMemory", runtime.maxMemory());
        out.put("javaTotalMemory", runtime.totalMemory());
        out.put("javaFreeMemory", runtime.freeMemory());
        return out;
    }

    private String backendName() {
        JSONObject info = cachedBackendInfo();
        boolean vulkan = info.optBoolean("vulkanCompiled", false);
        boolean gpuFound = info.optBoolean("gpuDeviceFound", false);
        if (effectiveGpuLayers > 0) return "Vulkan GPU + CPU 混合";
        if (gpuFallback) return "CPU（Vulkan 回退）";
        if (vulkan && gpuFound) return "CPU（Vulkan 设备可用）";
        if (vulkan) return "CPU（未检测到 Vulkan 设备）";
        return "CPU";
    }

    /** 只读缓存，不调用 native；用于状态查询等高频路径，避免与推理线程并发枚举 Vulkan。 */
    private JSONObject cachedBackendInfo() {
        try {
            return new JSONObject(backendInfoJson);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    /** 刷新后端/系统信息缓存；只允许在 nativeExecutor 或初始化阶段调用。 */
    private void refreshBackendCache() {
        try {
            String raw = nativeBackendInfo();
            if (raw != null && !raw.isEmpty()) backendInfoJson = raw;
        } catch (Throwable e) {
            Log.w(TAG, "nativeBackendInfo failed", e);
        }
        try {
            String info = nativeSystemInfo();
            if (info != null) systemInfoCache = info;
        } catch (Throwable e) {
            Log.w(TAG, "nativeSystemInfo failed", e);
        }
    }

    /** 读取原生后端信息；失败时退回上一次成功结果，不伪造字段。 */
    private JSONObject readBackendInfo() {
        try {
            String raw = nativeBackendInfo();
            if (raw != null && !raw.isEmpty()) {
                backendInfoJson = raw;
                return new JSONObject(raw);
            }
        } catch (Throwable e) {
            Log.w(TAG, "nativeBackendInfo failed", e);
        }
        try {
            return new JSONObject(backendInfoJson);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private String checkMemory(ModelRegistry.Spec spec) {
        try {
            ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mem = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mem);
            if (mem.availMem > 0 && spec.minFreeBytes > 0 && mem.availMem < spec.minFreeBytes) {
                // 内存不足时不强行放行：7B 权重约 4.4GB，加上 KV Cache、推理缓冲和系统占用，
                // 实际需要明显高于文件体积；强行加载容易触发 LMK 被杀或整机卡死。
                return "可用内存不足：当前可用约 " + (mem.availMem / 1024 / 1024)
                        + " MB，加载 " + spec.name + " 建议至少 " + (spec.minFreeBytes / 1024 / 1024) + " MB。"
                        + "模型文件约 " + (spec.totalSize / 1024 / 1024)
                        + " MB，运行时还需要上下文 KV Cache 与推理缓冲。"
                        + "可以尝试：关闭后台应用释放内存、把上下文长度降到 1024 或 512、关闭 GPU 加速；"
                        + "如果仍然不足，建议改用 3B 模型。";
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private JSObject statusObject() {
        ModelOperationCoordinator.Snapshot snap = ModelOperationCoordinator.get().snapshot();
        JSObject out = new JSObject();
        out.put("state", snap.state.name());
        out.put("stateLabel", snap.state.labelZh());
        out.put("operationId", snap.operationId);
        out.put("loaded", snap.state == ModelOperationState.READY
                || snap.state == ModelOperationState.GENERATING
                || snap.state == ModelOperationState.STOPPING);
        out.put("generating", snap.state == ModelOperationState.GENERATING
                || snap.state == ModelOperationState.STOPPING);
        out.put("loading", snap.state == ModelOperationState.VERIFYING
                || snap.state == ModelOperationState.LOADING
                || snap.state == ModelOperationState.CANCELLING_LOAD);
        out.put("verifying", snap.state == ModelOperationState.VERIFYING);
        out.put("modelId", snap.loadedModelId.isEmpty() ? loadingModelId : snap.loadedModelId);
        out.put("modelPath", loadedPath);
        out.put("contextSize", contextSize);
        out.put("gpuLayers", gpuLayers);
        out.put("gpuLayersEffective", effectiveGpuLayers);
        out.put("modelLayers", modelLayers);
        out.put("threads", threads);
        out.put("batchSize", batchSize);
        out.put("backend", backendName());
        out.put("backendMode", backendMode);
        out.put("gpuFallback", gpuFallback);
        out.put("gpuFallbackReason", gpuFallbackReason);
        out.put("loadMs", loadMs);
        JSONObject backendInfo = cachedBackendInfo();
        out.put("backendInfo", backendInfo);
        out.put("vulkanCompiled", backendInfo.optBoolean("vulkanCompiled", false));
        out.put("vulkanApiVersion", backendInfo.optString("vulkanApiVersion", ""));
        out.put("gpuOffloadSupported", backendInfo.optBoolean("gpuOffloadSupported", false));
        out.put("gpuDeviceFound", backendInfo.optBoolean("gpuDeviceFound", false));
        out.put("gpuDevice", backendInfo.optString("gpuDevice", ""));
        out.put("gpuDecodeFailed", backendInfo.optBoolean("gpuDecodeFailed", false));
        out.put("loadStage", loadStage);
        out.put("loadPercent", loadPercent);
        out.put("lastErrorCode", snap.lastErrorCode);
        out.put("lastErrorMessage", snap.lastErrorMessage);
        out.put("lastErrorDetail", lastErrorDetailJson);
        out.put("lastEndReason", snap.lastEndReason);
        out.put("lastVerifiedModelId", lastVerifiedModelId);
        out.put("lastVerifiedAt", lastVerifiedAt);
        String info = systemInfoCache;
        if (info == null || info.isEmpty()) {
            try {
                info = nativeSystemInfo();
            } catch (Throwable e) {
                info = "native library unavailable";
            }
        }
        out.put("systemInfo", info == null ? "" : info);
        out.put("memory", memoryInfo());
        ModelRegistry.Spec spec = ModelRegistry.get(getContext(), snap.loadedModelId);
        if (spec != null) {
            JSObject st = ModelStateReader.status(getContext(), spec);
            out.put("verificationSource", st.optString("verificationSource", "unknown"));
            out.put("verificationLevel", st.optString("verificationLevel", "unverified"));
            out.put("expectedSha256", st.optString("expectedSha256", ""));
            out.put("actualSha256", st.optString("actualSha256", ""));
            out.put("authenticityProven", st.optBoolean("authenticityProven", false));
            out.put("modelName", st.optString("name", ""));
        }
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

    private void emitLoadProgress(ModelRegistry.Spec spec, String stage, long done, long total, int percent,
                                  String source, String level) {
        loadStage = stage;
        loadPercent = percent;
        JSObject out = new JSObject();
        out.put("modelId", spec.id);
        out.put("modelName", spec.name);
        out.put("operationId", loadOperationId);
        out.put("stage", stage);
        out.put("percent", percent);
        out.put("bytes", done);
        out.put("total", total);
        out.put("verificationSource", source);
        out.put("verificationLevel", level);
        emit("llmLoadProgress", out);
    }

    @PluginMethod
    public void initialize(PluginCall call) {
        try {
            nativeInit();
            // 初始化阶段还没有模型，探测一次真实后端并缓存，后续状态查询不再反复枚举设备。
            refreshBackendCache();
            call.resolve(statusObject());
        } catch (Throwable e) {
            call.reject("原生推理库不可用：" + e.getMessage(), ModelErrorCodes.NOT_SUPPORTED);
        }
    }

    @PluginMethod
    public void loadModel(PluginCall call) {
        doLoadModel(call);
    }

    /** 显式热切换入口；与 loadModel 共用同一条串行流程。 */
    @PluginMethod
    public void switchModel(PluginCall call) {
        doLoadModel(call);
    }

    /**
     * 加载/热切换模型的唯一实现。
     *
     * 全部 native 操作（停止生成 -> 卸载旧模型 -> 校验 -> 初始化后端 -> 加载新模型）
     * 都排进 nativeExecutor 单线程队列，保证：
     * - 旧生成循环一定先退出；
     * - 旧 model/context/sampler 一定先释放；
     * - 不会出现两个模型同时驻留或 UI/Native 状态错位；
     * - 切换不再需要退出 APP。
     */
    private void doLoadModel(PluginCall call) {
        String modelId = call.getString("modelId", "");
        String path = call.getString("path", "");
        ModelRegistry.Spec spec = ModelRegistry.get(getContext(), modelId);
        if (spec == null && path != null && !path.isEmpty()) {
            spec = ModelRegistry.findByStoredFile(getContext(), path);
        }
        if (spec == null) {
            call.reject(ModelErrorCodes.messageZh(ModelErrorCodes.MODEL_UNKNOWN_ID),
                    ModelErrorCodes.MODEL_UNKNOWN_ID);
            return;
        }
        final ModelRegistry.Spec finalSpec = spec;
        int ctx = call.getInt("nCtx", spec.recContextSize);
        int gpu = call.getInt("nGpuLayers", spec.recGpuLayers);
        int th = call.getInt("nThreads", spec.recThreads);
        int batch = call.getInt("nBatch", 512);
        String mode = call.getString("backendMode", "cpu");
        if (mode == null || mode.isEmpty()) mode = "cpu";
        if ("cpu".equals(mode)) gpu = 0;
        ctx = Math.max(512, Math.min(spec.contextLength, ctx));
        gpu = Math.max(-1, Math.min(99, gpu));
        th = Math.max(1, Math.min(8, th));
        batch = Math.max(64, Math.min(1024, batch));

        File primary = ModelRegistry.safeModelPath(getContext(), ModelRegistry.primaryFile(getContext(), spec));
        if (primary == null || !primary.isFile()) {
            call.reject("模型文件不存在，请先下载或导入", ModelErrorCodes.MODEL_NOT_FOUND);
            return;
        }

        ModelOperationCoordinator.Grant grant = ModelOperationCoordinator.get().beginLoadOrSwitch(spec.id);
        if (!grant.ok) {
            call.reject(grant.message, grant.code);
            return;
        }
        loadOperationId = grant.operationId;
        loadingModelId = spec.id;
        loadCancelRequested = false;
        stopRequested = false;
        loadPercent = 0;
        backendMode = mode;
        loadStage = grant.needsUnload ? "stopping" : "checking";

        if (grant.needsUnload) {
            // 立即打断当前生成；卸载任务排在它后面，native 单线程保证顺序。
            stopRequested = true;
            try {
                nativeStop();
            } catch (Throwable ignored) {
            }
            emitLoadProgress(spec, "stopping", 0, 0, 0, "", "");
        }

        final int finalCtx = ctx;
        final int finalGpu = gpu;
        final int finalThreads = th;
        final int finalBatch = batch;
        final boolean needsUnload = grant.needsUnload;
        final String finalMode = mode;

        nativeExecutor.execute(() -> {
            long switchStart = SystemClock.elapsedRealtime();
            // 阶段 0：释放旧模型（若存在）。若当前有生成任务，它会先于此任务结束。
            if (needsUnload) {
                try {
                    nativeUnload();
                } catch (Throwable e) {
                    Log.e(TAG, "unload before switch failed", e);
                    ModelOperationCoordinator.get().failUnload(grant.operationId,
                            ModelErrorCodes.MODEL_UNLOAD_FAILED,
                            e.getMessage() == null ? "卸载旧模型失败" : e.getMessage());
                    call.reject("卸载旧模型失败：" + e.getMessage(), ModelErrorCodes.MODEL_UNLOAD_FAILED);
                    return;
                }
                loadedPath = "";
                gpuLayers = 0;
                effectiveGpuLayers = 0;
                modelLayers = 0;
                loadStage = "unloaded";
                if (loadCancelRequested) {
                    ModelOperationCoordinator.get().abortLoad(grant.operationId,
                            ModelErrorCodes.CANCELLED, "已取消加载");
                    call.reject("已取消加载", ModelErrorCodes.CANCELLED);
                    return;
                }
                boolean advanced = ModelOperationCoordinator.get()
                        .advance(grant.operationId, ModelOperationState.UNLOADING, ModelOperationState.VERIFYING);
                if (!advanced) {
                    call.reject("加载状态已失效", ModelErrorCodes.INVALID_STATE);
                    return;
                }
                emitLoadProgress(finalSpec, "unloaded", 0, 0, 0, "", "");
            }

            // 旧模型释放后再检查内存，否则切换小模型会被旧模型占用误判。
            String memError = checkMemory(finalSpec);
            if (memError != null) {
                ModelOperationCoordinator.get().abortLoad(grant.operationId,
                        ModelErrorCodes.MODEL_LOW_MEMORY, memError);
                call.reject(memError, ModelErrorCodes.MODEL_LOW_MEMORY);
                return;
            }

            // 阶段 1：完整 SHA-256（可取消）
            JSONObject oldRecord = ModelVerifier.readRecord(getContext(), finalSpec);
            String source = oldRecord == null ? "unknown"
                    : oldRecord.optString("verificationSource", "unknown");
            String level = "official_download".equals(source) ? "official_hash_verified"
                    : "user_import".equals(source) ? "official_hash_match_from_user_file"
                    : "local_integrity_only";
            ModelVerifier.Result result = ModelVerifier.verify(getContext(), finalSpec,
                    (name, done, total, percent) -> emitLoadProgress(finalSpec, "verifying",
                            done, total, percent, source, level),
                    () -> loadCancelRequested);
            if (result.cancelled) {
                ModelOperationCoordinator.get().abortLoad(grant.operationId,
                        ModelErrorCodes.CANCELLED, "已取消加载");
                call.reject("已取消加载", ModelErrorCodes.CANCELLED);
                return;
            }
            if (!result.ok) {
                ModelOperationCoordinator.get().abortLoad(grant.operationId, result.code, result.message);
                call.reject(result.message, result.code);
                return;
            }
            try {
                ModelVerifier.writeRecord(getContext(), finalSpec, result, source, level);
                lastVerifiedModelId = finalSpec.id;
                lastVerifiedAt = System.currentTimeMillis();
            } catch (Exception e) {
                Log.w(TAG, "write verify record failed", e);
            }
            if (loadCancelRequested) {
                ModelOperationCoordinator.get().abortLoad(grant.operationId,
                        ModelErrorCodes.CANCELLED, "已取消加载");
                call.reject("已取消加载", ModelErrorCodes.CANCELLED);
                return;
            }

            // 阶段 2：初始化后端。GPU 模式下先进入 INITIALIZING_BACKEND，便于 UI 显示真实阶段。
            boolean advanced = ModelOperationCoordinator.get()
                    .advance(grant.operationId, ModelOperationState.VERIFYING, ModelOperationState.LOADING);
            if (!advanced) {
                call.reject("加载状态已失效", ModelErrorCodes.INVALID_STATE);
                return;
            }
            if (finalGpu != 0) {
                ModelOperationCoordinator.get()
                        .advance(grant.operationId, ModelOperationState.LOADING,
                                ModelOperationState.INITIALIZING_BACKEND);
                emitLoadProgress(finalSpec, "initializing-backend",
                        0, 0, 0, source, level);
            }
            loadStage = "loading";
            loadPercent = 100;
            emitLoadProgress(finalSpec, "loading", finalSpec.totalSize, finalSpec.totalSize, 100, source, level);

            int rc;
            try {
                jlog("INFO", "Load", "nativeLoad start: mode=" + backendMode + " gpu=" + finalGpu
                        + " ctx=" + finalCtx + " threads=" + finalThreads + " batch=" + finalBatch);
                rc = nativeLoad(primary.getAbsolutePath(), finalCtx, finalGpu, finalThreads, finalBatch);
            } catch (Throwable e) {
                Log.e(TAG, "native load failed", e);
                jlog("ERROR", "Load", "nativeLoad threw: " + e.getMessage());
                ModelOperationCoordinator.get().abortLoad(grant.operationId,
                        ModelErrorCodes.MODEL_LOAD_FAILED, e.getMessage());
                call.reject("模型加载失败：" + e.getMessage(), ModelErrorCodes.MODEL_LOAD_FAILED);
                return;
            }
            if (loadCancelRequested) {
                if (rc == 0) {
                    try {
                        nativeUnload();
                    } catch (Throwable ignored) {
                    }
                }
                ModelOperationCoordinator.get().abortLoad(grant.operationId,
                        ModelErrorCodes.CANCELLED, "已取消加载");
                call.reject("已取消加载", ModelErrorCodes.CANCELLED);
                return;
            }
            if (rc != 0) {
                String code = ModelErrorCodes.fromNative(rc);
                refreshNativeErrorDetail();
                String msg = "模型加载失败（" + code + "）：" + lastErrorDetailJson;
                jlog("ERROR", "Load", "nativeLoad failed code=" + code + " native=" + rc
                        + " detail=" + lastErrorDetailJson);
                ModelOperationCoordinator.get().abortLoad(grant.operationId, code, msg);
                call.reject(msg, code);
                return;
            }

            // 阶段 3：读取 native 的真实运行参数，禁止用请求值冒充实际值。
            loadedPath = primary.getAbsolutePath();
            contextSize = finalCtx;
            gpuLayers = finalGpu;
            threads = finalThreads;
            batchSize = finalBatch;
            try {
                JSONObject st = new JSONObject(nativeStats());
                effectiveGpuLayers = st.optInt("gpuLayers", 0);
                modelLayers = st.optInt("modelLayers", 0);
                gpuFallback = st.optBoolean("gpuFallback", false);
                // 仍在 nativeExecutor 线程内刷新缓存，保证设备枚举不与加载/推理并发。
                refreshBackendCache();
                JSONObject bi = cachedBackendInfo();
                gpuFallbackReason = bi.optString("gpuFallbackReason", "");
                loadMs = st.optLong("loadMs", SystemClock.elapsedRealtime() - switchStart);
            } catch (Exception e) {
                effectiveGpuLayers = Math.max(0, finalGpu);
                loadMs = SystemClock.elapsedRealtime() - switchStart;
            }
            ModelOperationCoordinator.get().completeLoad(grant.operationId, finalSpec.id);
            lastErrorDetailJson = "{}";
            jlog("INFO", "Load", "model ready: " + finalSpec.id + " backend=" + backendName()
                    + " gpuEffective=" + effectiveGpuLayers + " fallback=" + gpuFallback
                    + " loadMs=" + loadMs);
            JSObject out = statusObject();
            out.put("loadMs", loadMs);
            out.put("verifyMs", result.durationMs);
            out.put("verificationSource", source);
            out.put("verificationLevel", level);
            out.put("authenticityProven", "official_download".equals(source));
            out.put("switched", needsUnload);
            out.put("backendMode", finalMode);
            call.resolve(out);
            emit("llmStatus", statusObject());
        });
    }

    @PluginMethod
    public void cancelLoad(PluginCall call) {
        ModelOperationCoordinator.Snapshot snap = ModelOperationCoordinator.get().snapshot();
        if (snap.state != ModelOperationState.VERIFYING
                && snap.state != ModelOperationState.LOADING
                && snap.state != ModelOperationState.INITIALIZING_BACKEND
                && snap.state != ModelOperationState.CREATING_CONTEXT
                && snap.state != ModelOperationState.CANCELLING_LOAD) {
            call.reject("当前没有进行中的加载任务", ModelErrorCodes.INVALID_STATE);
            return;
        }
        loadCancelRequested = true;
        ModelOperationCoordinator.get().beginCancelLoad(snap.operationId);
        loadStage = "cancelling";
        JSObject out = new JSObject();
        out.put("cancelling", true);
        out.put("modelId", loadingModelId);
        call.resolve(out);
    }

    /** 统一发送生成结束事件，保证“停止/自然结束/空输出”三条路径字段一致。 */
    private void emitDone(String rid, String modelId, ModelRegistry.Spec spec, int count,
                          int promptTokens, long start, long firstTokenAt, boolean cancelled,
                          long prefillMs, long evalMs) {
        long end = SystemClock.elapsedRealtime();
        JSObject done = new JSObject();
        done.put("requestId", rid);
        done.put("modelId", modelId);
        done.put("modelName", spec == null ? "" : spec.name);
        done.put("tokens", count);
        done.put("promptTokens", promptTokens);
        done.put("elapsedMs", end - start);
        done.put("firstTokenMs", firstTokenAt == 0 ? -1 : firstTokenAt - start);
        done.put("prefillMs", prefillMs);
        done.put("evalMs", evalMs);
        done.put("tokensPerSecond", end > start ? (count * 1000.0 / (end - start)) : 0);
        done.put("decodeTokensPerSecond",
                evalMs > 0 ? (count * 1000.0 / evalMs) : 0);
        done.put("promptTokensPerSecond",
                prefillMs > 0 ? (promptTokens * 1000.0 / prefillMs) : 0);
        try {
            done.put("generated", nativeGenerated());
        } catch (Throwable ignored) {
        }
        done.put("cancelled", cancelled);
        done.put("contextSize", contextSize);
        done.put("backend", backendName());
        done.put("backendMode", backendMode);
        done.put("gpuLayers", effectiveGpuLayers);
        done.put("gpuLayersRequested", gpuLayers);
        done.put("gpuFallback", gpuFallback);
        done.put("loadMs", loadMs);
        done.put("threads", threads);
        emit("llmDone", done);
    }

    @PluginMethod
    public void generate(PluginCall call) {
        ModelOperationCoordinator.Snapshot snap = ModelOperationCoordinator.get().snapshot();
        String modelId = call.getString("modelId", snap.loadedModelId);
        String requestId = call.getString("requestId", "");
        if (requestId == null || requestId.isEmpty()) {
            requestId = "req-" + SystemClock.elapsedRealtime();
        }
        String prompt = call.getString("prompt", "");
        int maxTokens = call.getInt("maxTokens", 512);
        Double temperatureValue = call.getDouble("temperature");
        Double topPValue = call.getDouble("topP");
        Double repeatValue = call.getDouble("repeatPenalty");
        float temperature = temperatureValue == null ? 0.7f : temperatureValue.floatValue();
        float topP = topPValue == null ? 0.9f : topPValue.floatValue();
        int topK = call.getInt("topK", 40);
        float repeatPenalty = repeatValue == null ? 1.1f : repeatValue.floatValue();
        if (prompt == null || prompt.trim().isEmpty()) {
            call.reject(ModelErrorCodes.messageZh(ModelErrorCodes.GEN_PROMPT_EMPTY),
                    ModelErrorCodes.GEN_PROMPT_EMPTY);
            return;
        }
        // 先清除上一轮的停止标记，再进入 GENERATING；
        // 这样 beginGenerate 之后到达的 stop 一定能保留下来，不会在任务提交前被重置。
        stopRequested = false;
        ModelOperationCoordinator.Grant grant = ModelOperationCoordinator.get().beginGenerate(modelId);
        if (!grant.ok) {
            call.reject(grant.message, grant.code);
            return;
        }
        final String rid = requestId;
        final int limit = Math.max(1, Math.min(MAX_TOKENS_LIMIT, maxTokens));
        final ModelRegistry.Spec spec = ModelRegistry.get(getContext(), snap.loadedModelId);
        final String loadedModelId = snap.loadedModelId;
        nativeExecutor.execute(() -> {
            long start = SystemClock.elapsedRealtime();
            long firstTokenAt = 0;
            long prefillMs = 0;
            long evalMs = 0;
            int count = 0;
            int promptTokens = 0;
            try {
                // 极端竞态：任务排队期间用户已点停止，此时 nativeStart 还没执行。
                if (stopRequested) {
                    emitDone(rid, loadedModelId, spec, 0, 0, start, 0, true, 0, 0);
                    ModelOperationCoordinator.get().completeGenerate(grant.operationId, "cancelled");
                    return;
                }
                int rc = nativeStart(prompt, limit, temperature, topP, topK, repeatPenalty);
                if (rc == ModelErrorCodes.NATIVE_CANCELLED) {
                    emitDone(rid, loadedModelId, spec, 0, 0, start, 0, true, 0, 0);
                    ModelOperationCoordinator.get().completeGenerate(grant.operationId, "cancelled");
                    return;
                }
                if (rc != 0) {
                    String code = ModelErrorCodes.fromNative(rc);
                    refreshNativeErrorDetail();
                    JSObject err = new JSObject();
                    err.put("code", code);
                    err.put("message", ModelErrorCodes.messageZh(code));
                    err.put("nativeCode", rc);
                    err.put("stage", "NATIVE_START");
                    err.put("detail", lastErrorDetailJson);
                    err.put("requestId", rid);
                    err.put("modelId", loadedModelId);
                    emit("llmError", err);
                    jlog("ERROR", "Generate", "nativeStart failed code=" + code + " native=" + rc);
                    ModelOperationCoordinator.get().completeGenerate(grant.operationId, "start-failed");
                    return;
                }
                try {
                    String statsRaw = nativeStats();
                    if (statsRaw != null && !statsRaw.isEmpty()) {
                        JSONObject st = new JSONObject(statsRaw);
                        promptTokens = st.optInt("promptTokens", 0);
                        prefillMs = st.optLong("prefillMs", 0);
                    }
                } catch (Exception ignored) {
                }
                for (;;) {
                    if (stopRequested) break;
                    byte[] bytes = nativeNext();
                    if (bytes == null) break;
                    if (bytes.length == 0) continue;
                    if (firstTokenAt == 0) firstTokenAt = SystemClock.elapsedRealtime();
                    count += 1;
                    JSObject token = new JSObject();
                    token.put("tokenBase64", android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP));
                    token.put("index", count);
                    token.put("requestId", rid);
                    token.put("modelId", loadedModelId);
                    emit("llmToken", token);
                }
                int endCode = nativeLastError();
                boolean cancelled = endCode == ModelErrorCodes.NATIVE_CANCELLED || stopRequested;
                try {
                    JSONObject st = new JSONObject(nativeStats());
                    evalMs = st.optLong("evalMs", 0);
                    if (prefillMs == 0) prefillMs = st.optLong("prefillMs", 0);
                } catch (Exception ignored) {
                }
                if (endCode != 0 && endCode != ModelErrorCodes.NATIVE_CANCELLED) {
                    String code = ModelErrorCodes.fromNative(endCode);
                    refreshNativeErrorDetail();
                    JSObject err = new JSObject();
                    err.put("code", code);
                    err.put("message", ModelErrorCodes.messageZh(code));
                    err.put("nativeCode", endCode);
                    err.put("stage", "DECODE");
                    err.put("detail", lastErrorDetailJson);
                    err.put("requestId", rid);
                    err.put("modelId", loadedModelId);
                    err.put("tokens", count);
                    emit("llmError", err);
                    jlog("ERROR", "Generate", "decode failed code=" + code + " native=" + endCode
                            + " tokens=" + count);
                    Log.w(TAG, "generate end error: " + code + " tokens=" + count);
                    ModelOperationCoordinator.get().completeGenerate(grant.operationId, "error");
                    return;
                }
                emitDone(rid, loadedModelId, spec, count, promptTokens, start, firstTokenAt,
                        cancelled, prefillMs, evalMs);
                if (firstTokenAt > 0) {
                    long total = Math.max(1, SystemClock.elapsedRealtime() - start);
                    Log.i(TAG, "generate " + (cancelled ? "cancelled" : "done")
                            + ": tokens=" + count + ", firstToken=" + (firstTokenAt - start) + "ms"
                            + ", tps=" + (count * 1000.0 / total));
                } else {
                    Log.w(TAG, "generate finished without tokens, code=" + ModelErrorCodes.fromNative(endCode));
                }
                ModelOperationCoordinator.get().completeGenerate(grant.operationId,
                        cancelled ? "cancelled" : "done");
            } catch (Throwable e) {
                Log.e(TAG, "generate failed", e);
                JSObject err = new JSObject();
                err.put("code", ModelErrorCodes.GEN_FAILED);
                err.put("message", e.getMessage() == null ? "生成失败" : e.getMessage());
                err.put("requestId", rid);
                err.put("modelId", loadedModelId);
                emit("llmError", err);
                ModelOperationCoordinator.get().completeGenerate(grant.operationId, "error");
            }
        });
        JSObject out = new JSObject();
        out.put("started", true);
        out.put("requestId", rid);
        out.put("maxTokens", limit);
        out.put("operationId", grant.operationId);
        call.resolve(out);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        ModelOperationCoordinator.Grant grant = ModelOperationCoordinator.get().beginStop();
        // 只有确实处于 GENERATING/STOPPING 时才通知 native。
        // 否则空闲状态调用 stop 会留下取消标记，可能误伤下一次生成。
        if (grant.ok) {
            stopRequested = true;
            try {
                nativeStop();
            } catch (Throwable ignored) {
            }
        }
        JSObject out = new JSObject();
        out.put("stopped", grant.ok);
        out.put("state", ModelOperationCoordinator.get().state().name());
        out.put("operationId", grant.operationId);
        call.resolve(out);
    }

    @PluginMethod
    public void clearContext(PluginCall call) {
        nativeExecutor.execute(() -> {
            try {
                nativeClearContext();
                call.resolve(statusObject());
            } catch (Throwable e) {
                call.reject(e.getMessage() == null ? "清理上下文失败" : e.getMessage(),
                        ModelErrorCodes.INTERNAL);
            }
        });
    }

    @PluginMethod
    public void unload(PluginCall call) {
        ModelOperationCoordinator.Grant grant = ModelOperationCoordinator.get().beginUnload();
        if (!grant.ok) {
            call.reject(grant.message, grant.code);
            return;
        }
        stopRequested = true;
        // 先打断生成，再排队卸载；避免长时间等待当前生成自然结束。
        try {
            nativeStop();
        } catch (Throwable ignored) {
        }
        nativeExecutor.execute(() -> {
            try {
                nativeStop();
                nativeUnload();
                loadedPath = "";
                stopRequested = false;
                loadingModelId = "";
                ModelOperationCoordinator.get().completeUnload(grant.operationId);
                JSObject out = statusObject();
                call.resolve(out);
                emit("llmStatus", statusObject());
            } catch (Throwable e) {
                ModelOperationCoordinator.get().failUnload(grant.operationId,
                        ModelErrorCodes.MODEL_UNLOAD_FAILED, e.getMessage());
                call.reject(e.getMessage() == null ? "卸载失败" : e.getMessage(),
                        ModelErrorCodes.MODEL_UNLOAD_FAILED);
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
        out.put("backend", backendName());
        call.resolve(out);
    }

    /**
     * 真实后端探测。返回 ggml 运行时枚举到的设备列表、Vulkan 编译/运行状态、
     * 实际 GPU 层数与回退原因，供设置页显示；不包含任何推测值。
     */
    @PluginMethod
    public void backendInfo(PluginCall call) {
        ModelOperationCoordinator.Snapshot snap = ModelOperationCoordinator.get().snapshot();
        boolean busy = snap.state == ModelOperationState.GENERATING
                || snap.state == ModelOperationState.STOPPING
                || snap.state == ModelOperationState.VERIFYING
                || snap.state == ModelOperationState.LOADING
                || snap.state == ModelOperationState.INITIALIZING_BACKEND
                || snap.state == ModelOperationState.CREATING_CONTEXT
                || snap.state == ModelOperationState.CANCELLING_LOAD
                || snap.state == ModelOperationState.UNLOADING;
        if (busy) {
            // 推理/加载期间禁止跨线程枚举 Vulkan 设备，直接返回最近一次真实探测结果。
            resolveBackendInfo(call, true);
            return;
        }
        // 与 load/unload/generate 共用同一条 native 单线程，彻底消除并发访问。
        nativeExecutor.execute(() -> {
            try {
                refreshBackendCache();
            } catch (Throwable e) {
                Log.w(TAG, "refresh backend info failed", e);
            }
            resolveBackendInfo(call, false);
        });
    }

    private void resolveBackendInfo(PluginCall call, boolean probeSkipped) {
        JSObject out = new JSObject();
        JSONObject info = cachedBackendInfo();
        out.put("backendInfo", info);
        out.put("backend", backendName());
        out.put("backendMode", backendMode);
        out.put("memory", memoryInfo());
        out.put("loadedModelId", ModelOperationCoordinator.get().loadedModelId());
        out.put("gpuLayersEffective", effectiveGpuLayers);
        out.put("modelLayers", modelLayers);
        out.put("gpuFallback", gpuFallback);
        out.put("gpuFallbackReason", gpuFallbackReason);
        out.put("loadMs", loadMs);
        out.put("probeSkipped", probeSkipped);
        call.resolve(out);
    }

    /**
     * R11.2.2 诊断数据：状态、设备、内存、最近错误、Java/Native 日志。
     * 推理/加载期间直接返回缓存，避免跨线程访问 ggml/Vulkan。
     */
    @PluginMethod
    public void diagnostics(PluginCall call) {
        ModelOperationCoordinator.Snapshot snap = ModelOperationCoordinator.get().snapshot();
        boolean busy = snap.state == ModelOperationState.GENERATING
                || snap.state == ModelOperationState.STOPPING
                || snap.state == ModelOperationState.VERIFYING
                || snap.state == ModelOperationState.LOADING
                || snap.state == ModelOperationState.INITIALIZING_BACKEND
                || snap.state == ModelOperationState.CREATING_CONTEXT
                || snap.state == ModelOperationState.CANCELLING_LOAD
                || snap.state == ModelOperationState.UNLOADING;
        if (busy) {
            resolveDiagnostics(call, false);
            return;
        }
        nativeExecutor.execute(() -> {
            try {
                refreshBackendCache();
                refreshNativeErrorDetail();
            } catch (Throwable e) {
                jlog("WARN", "Diagnostics", "refresh failed: " + e.getMessage());
            }
            resolveDiagnostics(call, true);
        });
    }

    private void resolveDiagnostics(PluginCall call, boolean drained) {
        JSObject out = new JSObject();
        try {
            out.put("status", statusObject());
        } catch (Throwable e) {
            out.put("status", new JSObject());
        }
        out.put("backendInfo", cachedBackendInfo());
        out.put("memory", memoryInfo());
        out.put("lastErrorDetail", lastErrorDetailJson);
        out.put("nativeLogs", drained ? safeDrainNative() : "[]");
        out.put("javaLogs", drainJavaLogs());
        JSObject device = new JSObject();
        device.put("manufacturer", android.os.Build.MANUFACTURER);
        device.put("model", android.os.Build.MODEL);
        device.put("androidVersion", android.os.Build.VERSION.RELEASE);
        device.put("sdkInt", android.os.Build.VERSION.SDK_INT);
        String abi = "";
        if (android.os.Build.SUPPORTED_ABIS != null && android.os.Build.SUPPORTED_ABIS.length > 0) {
            abi = android.os.Build.SUPPORTED_ABIS[0];
        }
        device.put("abi", abi);
        out.put("device", device);
        call.resolve(out);
    }

    private String safeDrainNative() {
        try {
            String raw = nativeDrainLogs();
            return raw == null ? "[]" : raw;
        } catch (Throwable e) {
            jlog("WARN", "Diagnostics", "nativeDrainLogs failed: " + e.getMessage());
            return "[]";
        }
    }
}
