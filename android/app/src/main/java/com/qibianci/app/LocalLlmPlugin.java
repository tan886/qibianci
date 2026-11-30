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
    private volatile int threads = 4;
    private volatile int batchSize = 512;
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

    private native int nativeGenerated();

    private native int nativeLastError();

    private native String nativeStats();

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
        String info = "";
        try {
            info = nativeSystemInfo();
        } catch (Throwable ignored) {
        }
        if (info == null) info = "";
        String lower = info.toLowerCase();
        if (lower.contains("vulkan") && !lower.contains("vulkan=0")) return "Vulkan/CPU";
        return "CPU";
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
        out.put("threads", threads);
        out.put("batchSize", batchSize);
        out.put("backend", backendName());
        out.put("loadStage", loadStage);
        out.put("loadPercent", loadPercent);
        out.put("lastErrorCode", snap.lastErrorCode);
        out.put("lastErrorMessage", snap.lastErrorMessage);
        out.put("lastEndReason", snap.lastEndReason);
        out.put("lastVerifiedModelId", lastVerifiedModelId);
        out.put("lastVerifiedAt", lastVerifiedAt);
        String info = "";
        try {
            info = nativeSystemInfo();
        } catch (Throwable e) {
            info = "native library unavailable";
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
            call.resolve(statusObject());
        } catch (Throwable e) {
            call.reject("原生推理库不可用：" + e.getMessage(), ModelErrorCodes.NOT_SUPPORTED);
        }
    }

    @PluginMethod
    public void loadModel(PluginCall call) {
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
        ctx = Math.max(512, Math.min(spec.contextLength, ctx));
        gpu = Math.max(0, Math.min(99, gpu));
        th = Math.max(1, Math.min(8, th));
        batch = Math.max(64, Math.min(1024, batch));

        ModelOperationCoordinator.Grant grant = ModelOperationCoordinator.get().beginLoad(spec.id);
        if (!grant.ok) {
            call.reject(grant.message, grant.code);
            return;
        }
        loadOperationId = grant.operationId;
        loadingModelId = spec.id;
        loadCancelRequested = false;
        stopRequested = false;
        loadPercent = 0;
        loadStage = "checking";

        File primary = ModelRegistry.safeModelPath(getContext(), ModelRegistry.primaryFile(getContext(), spec));
        if (primary == null || !primary.isFile()) {
            ModelOperationCoordinator.get().failOperation(grant.operationId,
                    ModelErrorCodes.MODEL_NOT_FOUND, "缺少模型文件：" + spec.primaryFileName());
            call.reject("模型文件不存在，请先下载或导入", ModelErrorCodes.MODEL_NOT_FOUND);
            return;
        }
        try {
            ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mem = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mem);
            if (mem.availMem > 0 && spec.minFreeBytes > 0 && mem.availMem < spec.minFreeBytes) {
                // 内存不足时不强行放行：7B 权重约 4.4GB，加上 KV Cache、推理缓冲和系统占用，
                // 实际需要明显高于文件体积；强行加载容易触发 LMK 被杀或整机卡死。
                String msg = "可用内存不足：当前可用约 " + (mem.availMem / 1024 / 1024)
                        + " MB，加载 " + spec.name + " 建议至少 " + (spec.minFreeBytes / 1024 / 1024) + " MB。"
                        + "模型文件约 " + (spec.totalSize / 1024 / 1024)
                        + " MB，运行时还需要上下文 KV Cache 与推理缓冲。"
                        + "可以尝试：关闭后台应用释放内存、把上下文长度降到 1024 或 512、关闭 GPU 加速；"
                        + "如果仍然不足，建议改用 3B 模型。";
                ModelOperationCoordinator.get().failOperation(grant.operationId,
                        ModelErrorCodes.MODEL_LOW_MEMORY, msg);
                call.reject(msg, ModelErrorCodes.MODEL_LOW_MEMORY);
                return;
            }
        } catch (Exception ignored) {
        }

        final int finalCtx = ctx;
        final int finalGpu = gpu;
        final int finalThreads = th;
        final int finalBatch = batch;
        // 阶段 1：完整 SHA-256（可取消）
        ModelTaskExecutors.io().execute(() -> {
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
            // 阶段 2：native load（不可安全中断，只设取消标记，返回后同线程释放）
            boolean advanced = ModelOperationCoordinator.get()
                    .advance(grant.operationId, ModelOperationState.VERIFYING, ModelOperationState.LOADING);
            if (!advanced) {
                call.reject("加载状态已失效", ModelErrorCodes.INVALID_STATE);
                return;
            }
            loadStage = "loading";
            loadPercent = 100;
            emitLoadProgress(finalSpec, "loading", finalSpec.totalSize, finalSpec.totalSize, 100, source, level);
            nativeExecutor.execute(() -> {
                long start = SystemClock.elapsedRealtime();
                int rc;
                try {
                    rc = nativeLoad(primary.getAbsolutePath(), finalCtx, finalGpu, finalThreads, finalBatch);
                } catch (Throwable e) {
                    Log.e(TAG, "native load failed", e);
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
                    String msg = "模型加载失败（" + code + "）";
                    ModelOperationCoordinator.get().abortLoad(grant.operationId, code, msg);
                    call.reject(msg, code);
                    return;
                }
                loadedPath = primary.getAbsolutePath();
                contextSize = finalCtx;
                gpuLayers = finalGpu;
                threads = finalThreads;
                batchSize = finalBatch;
                ModelOperationCoordinator.get().completeLoad(grant.operationId, finalSpec.id);
                JSObject out = statusObject();
                out.put("loadMs", SystemClock.elapsedRealtime() - start);
                out.put("verifyMs", result.durationMs);
                out.put("verificationSource", source);
                out.put("verificationLevel", level);
                out.put("authenticityProven", "official_download".equals(source));
                call.resolve(out);
                emit("llmStatus", statusObject());
            });
        });
    }

    @PluginMethod
    public void cancelLoad(PluginCall call) {
        ModelOperationCoordinator.Snapshot snap = ModelOperationCoordinator.get().snapshot();
        if (snap.state != ModelOperationState.VERIFYING
                && snap.state != ModelOperationState.LOADING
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
                          int promptTokens, long start, long firstTokenAt, boolean cancelled) {
        long end = SystemClock.elapsedRealtime();
        JSObject done = new JSObject();
        done.put("requestId", rid);
        done.put("modelId", modelId);
        done.put("modelName", spec == null ? "" : spec.name);
        done.put("tokens", count);
        done.put("promptTokens", promptTokens);
        done.put("elapsedMs", end - start);
        done.put("firstTokenMs", firstTokenAt == 0 ? -1 : firstTokenAt - start);
        done.put("tokensPerSecond", end > start ? (count * 1000.0 / (end - start)) : 0);
        try {
            done.put("generated", nativeGenerated());
        } catch (Throwable ignored) {
        }
        done.put("cancelled", cancelled);
        done.put("contextSize", contextSize);
        done.put("backend", backendName());
        done.put("gpuLayers", gpuLayers);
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
            int count = 0;
            int promptTokens = 0;
            try {
                // 极端竞态：任务排队期间用户已点停止，此时 nativeStart 还没执行。
                if (stopRequested) {
                    emitDone(rid, loadedModelId, spec, 0, 0, start, 0, true);
                    ModelOperationCoordinator.get().completeGenerate(grant.operationId, "cancelled");
                    return;
                }
                int rc = nativeStart(prompt, limit, temperature, topP, topK, repeatPenalty);
                if (rc == ModelErrorCodes.NATIVE_CANCELLED) {
                    emitDone(rid, loadedModelId, spec, 0, 0, start, 0, true);
                    ModelOperationCoordinator.get().completeGenerate(grant.operationId, "cancelled");
                    return;
                }
                if (rc != 0) {
                    String code = ModelErrorCodes.fromNative(rc);
                    JSObject err = new JSObject();
                    err.put("code", code);
                    err.put("message", ModelErrorCodes.messageZh(code));
                    err.put("requestId", rid);
                    err.put("modelId", loadedModelId);
                    emit("llmError", err);
                    ModelOperationCoordinator.get().completeGenerate(grant.operationId, "start-failed");
                    return;
                }
                try {
                    String statsRaw = nativeStats();
                    if (statsRaw != null && !statsRaw.isEmpty()) {
                        JSONObject st = new JSONObject(statsRaw);
                        promptTokens = st.optInt("promptTokens", 0);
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
                if (endCode != 0 && endCode != ModelErrorCodes.NATIVE_CANCELLED) {
                    String code = ModelErrorCodes.fromNative(endCode);
                    JSObject err = new JSObject();
                    err.put("code", code);
                    err.put("message", ModelErrorCodes.messageZh(code));
                    err.put("requestId", rid);
                    err.put("modelId", loadedModelId);
                    err.put("tokens", count);
                    emit("llmError", err);
                    Log.w(TAG, "generate end error: " + code + " tokens=" + count);
                    ModelOperationCoordinator.get().completeGenerate(grant.operationId, "error");
                    return;
                }
                emitDone(rid, loadedModelId, spec, count, promptTokens, start, firstTokenAt, cancelled);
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
}
