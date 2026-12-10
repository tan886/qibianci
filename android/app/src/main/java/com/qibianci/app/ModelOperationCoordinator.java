package com.qibianci.app;

/**
 * 跨插件共享的模型操作协调器（单例）。
 *
 * 设计要点：
 * - 只有一个状态字段，所有加载/生成/停止/卸载/删除/下载/导入/校验都必须先取得许可。
 * - 每个操作有唯一 operationId；旧任务完成时 token 不匹配会被忽略，不会覆盖新状态。
 * - 状态转换全部在 synchronized 内完成，避免“两个布尔值同时为真”的非法组合。
 * - 下载暂停不算活动操作：暂停时回到 IDLE，断点信息由 ModelDownloadManager 单独保存。
 */
public final class ModelOperationCoordinator {
    private static final ModelOperationCoordinator INSTANCE = new ModelOperationCoordinator();

    public static ModelOperationCoordinator get() {
        return INSTANCE;
    }

    public static final class Grant {
        public final boolean ok;
        public final long operationId;
        public final ModelOperationState state;
        public final String code;
        public final String message;
        /** 本次加载前是否需要先停止生成并卸载旧模型（热切换）。 */
        public final boolean needsUnload;

        Grant(boolean ok, long operationId, ModelOperationState state, String code, String message) {
            this(ok, operationId, state, code, message, false);
        }

        Grant(boolean ok, long operationId, ModelOperationState state, String code, String message,
              boolean needsUnload) {
            this.ok = ok;
            this.operationId = operationId;
            this.state = state;
            this.code = code;
            this.message = message;
            this.needsUnload = needsUnload;
        }
    }

    public static final class Snapshot {
        public final ModelOperationState state;
        public final String loadedModelId;
        public final String activeModelId;
        public final String activeOperation;
        public final long operationId;
        public final long stateSince;
        public final String lastErrorCode;
        public final String lastErrorMessage;
        public final String lastEndReason;

        Snapshot(ModelOperationState state, String loadedModelId, String activeModelId,
                 String activeOperation, long operationId, long stateSince,
                 String lastErrorCode, String lastErrorMessage, String lastEndReason) {
            this.state = state;
            this.loadedModelId = loadedModelId;
            this.activeModelId = activeModelId;
            this.activeOperation = activeOperation;
            this.operationId = operationId;
            this.stateSince = stateSince;
            this.lastErrorCode = lastErrorCode;
            this.lastErrorMessage = lastErrorMessage;
            this.lastEndReason = lastEndReason;
        }
    }

    private final Object lock = new Object();
    private ModelOperationState state = ModelOperationState.IDLE;
    private String loadedModelId = "";
    private String activeModelId = "";
    private String activeOperation = "";
    private long activeOperationId = 0;
    private long sequence = 0;
    private long stateSince = System.currentTimeMillis();
    private String lastErrorCode = "";
    private String lastErrorMessage = "";
    private String lastEndReason = "";

    private ModelOperationCoordinator() {}

    // ------------------------------------------------------------------
    // 取得操作许可
    // ------------------------------------------------------------------

    public Grant beginLoad(String modelId) {
        return beginLoadOrSwitch(modelId);
    }

    /**
     * 加载模型；如果已有模型或正在生成，则原子地转成“先停止、卸载、再加载”的热切换操作。
     * 这是修复“切换模型必须退出 APP”的关键：旧流程要求 UI 先 stop 再 unload 再 load，
     * 而 unload 会被 STOPPING 状态拒绝，导致流程永久卡死。
     */
    public Grant beginLoadOrSwitch(String modelId) {
        synchronized (lock) {
            if (state == ModelOperationState.VERIFYING
                    || state == ModelOperationState.LOADING
                    || state == ModelOperationState.INITIALIZING_BACKEND
                    || state == ModelOperationState.CREATING_CONTEXT
                    || state == ModelOperationState.CANCELLING_LOAD
                    || state == ModelOperationState.UNLOADING) {
                return reject(state, ModelErrorCodes.BUSY, "模型正在加载或卸载，请稍候");
            }
            if (state == ModelOperationState.DOWNLOADING || state == ModelOperationState.PAUSED
                    || state == ModelOperationState.VERIFYING_DOWNLOAD
                    || state == ModelOperationState.IMPORTING || state == ModelOperationState.DELETING) {
                return reject(state, ModelErrorCodes.BUSY, "有下载/导入任务进行中，暂不能加载");
            }
            boolean hasModel = !loadedModelId.isEmpty();
            boolean switching = hasModel || state == ModelOperationState.READY
                    || state == ModelOperationState.FAILED
                    || state == ModelOperationState.GENERATING
                    || state == ModelOperationState.STOPPING;
            if (!switching) {
                return grant("LOAD", modelId, ModelOperationState.VERIFYING);
            }
            sequence += 1;
            activeOperationId = sequence;
            activeOperation = "SWITCH";
            activeModelId = modelId == null ? "" : modelId;
            state = ModelOperationState.UNLOADING;
            stateSince = System.currentTimeMillis();
            return new Grant(true, activeOperationId, state, ModelErrorCodes.OK, "", true);
        }
    }

    private boolean canStartFileOpLocked() {
        return state == ModelOperationState.IDLE || state == ModelOperationState.READY;
    }

    private ModelOperationState restStateLocked() {
        return loadedModelId.isEmpty() ? ModelOperationState.IDLE : ModelOperationState.READY;
    }

    public Grant beginVerify(String modelId) {
        synchronized (lock) {
            if (!canStartFileOpLocked()) {
                return reject(state, ModelErrorCodes.BUSY, "当前已有模型操作，请稍候");
            }
            return grant("VERIFY", modelId, ModelOperationState.VERIFYING_DOWNLOAD);
        }
    }

    public Grant beginGenerate(String modelId) {
        synchronized (lock) {
            if (state == ModelOperationState.GENERATING) {
                return reject(ModelOperationState.GENERATING, ModelErrorCodes.GEN_BUSY, "已有生成任务");
            }
            if (state != ModelOperationState.READY) {
                return reject(ModelOperationState.READY, ModelErrorCodes.MODEL_NOT_LOADED,
                        "模型尚未就绪，当前状态：" + state.labelZh());
            }
            if (modelId != null && !modelId.isEmpty() && !modelId.equals(loadedModelId)) {
                return reject(state, ModelErrorCodes.INVALID_STATE, "请求的模型与当前已加载模型不一致");
            }
            return grant("GENERATE", loadedModelId, ModelOperationState.GENERATING);
        }
    }

    /** 停止生成；重复调用安全，返回当前生成操作的 operationId。 */
    public Grant beginStop() {
        synchronized (lock) {
            if (state == ModelOperationState.STOPPING) {
                return new Grant(true, activeOperationId, state, ModelErrorCodes.OK, "正在停止");
            }
            if (state != ModelOperationState.GENERATING) {
                return reject(state, ModelErrorCodes.INVALID_STATE, "当前没有生成任务");
            }
            activeOperation = "STOP";
            state = ModelOperationState.STOPPING;
            stateSince = System.currentTimeMillis();
            return new Grant(true, activeOperationId, state, ModelErrorCodes.OK, "");
        }
    }

    public Grant beginUnload() {
        synchronized (lock) {
            if (state == ModelOperationState.DOWNLOADING || state == ModelOperationState.PAUSED
                    || state == ModelOperationState.VERIFYING_DOWNLOAD
                    || state == ModelOperationState.IMPORTING || state == ModelOperationState.DELETING) {
                return reject(state, ModelErrorCodes.BUSY, "有下载/导入/删除任务进行中，请稍候再卸载");
            }
            if (state == ModelOperationState.READY || state == ModelOperationState.FAILED
                    || state == ModelOperationState.GENERATING || state == ModelOperationState.STOPPING
                    || !loadedModelId.isEmpty()) {
                // 允许从生成/停止/异常状态直接卸载：卸载任务排在 native 单线程队列里，
                // 会等当前生成循环退出后再释放，UI 不需要先手动 stop。
                return grant("UNLOAD", loadedModelId, ModelOperationState.UNLOADING);
            }
            if (state == ModelOperationState.LOADING || state == ModelOperationState.VERIFYING
                    || state == ModelOperationState.INITIALIZING_BACKEND
                    || state == ModelOperationState.CREATING_CONTEXT
                    || state == ModelOperationState.CANCELLING_LOAD) {
                return reject(state, ModelErrorCodes.BUSY, "模型正在加载，请先取消加载");
            }
            return reject(state, ModelErrorCodes.INVALID_STATE, "当前没有已加载的模型");
        }
    }

    public Grant beginDelete(String modelId) {
        synchronized (lock) {
            if (modelId != null && !modelId.isEmpty() && modelId.equals(loadedModelId)) {
                return reject(state, ModelErrorCodes.MODEL_IN_USE, "模型已加载，请先卸载再删除");
            }
            if (!canStartFileOpLocked()) {
                return reject(state, ModelErrorCodes.MODEL_IN_USE, "模型正在使用或下载，不能删除");
            }
            return grant("DELETE", modelId, ModelOperationState.DELETING);
        }
    }

    public Grant beginDownload(String modelId) {
        synchronized (lock) {
            if (modelId != null && !modelId.isEmpty() && modelId.equals(loadedModelId)) {
                return reject(state, ModelErrorCodes.MODEL_IN_USE, "模型已加载，请先卸载再重新下载");
            }
            if (!canStartFileOpLocked()) {
                return reject(state, ModelErrorCodes.BUSY, "有其他模型操作进行中，暂不能下载");
            }
            return grant("DOWNLOAD", modelId, ModelOperationState.DOWNLOADING);
        }
    }

    public Grant beginImport(String modelId) {
        synchronized (lock) {
            if (modelId != null && !modelId.isEmpty() && modelId.equals(loadedModelId)) {
                return reject(state, ModelErrorCodes.MODEL_IN_USE, "模型已加载，请先卸载再重新导入");
            }
            if (!canStartFileOpLocked()) {
                return reject(state, ModelErrorCodes.BUSY, "有其他模型操作进行中，暂不能导入");
            }
            return grant("IMPORT", modelId, ModelOperationState.IMPORTING);
        }
    }

    // ------------------------------------------------------------------
    // 状态推进与结束
    // ------------------------------------------------------------------

    public boolean advance(long operationId, ModelOperationState expected, ModelOperationState next) {
        synchronized (lock) {
            if (!isCurrentLocked(operationId) || state != expected) return false;
            state = next;
            stateSince = System.currentTimeMillis();
            return true;
        }
    }

    public boolean completeLoad(long operationId, String modelId) {
        synchronized (lock) {
            if (!isCurrentLocked(operationId)) return false;
            state = ModelOperationState.READY;
            loadedModelId = modelId == null ? "" : modelId;
            clearActiveLocked("load-complete");
            lastErrorCode = "";
            lastErrorMessage = "";
            return true;
        }
    }

    public boolean completeGenerate(long operationId, String reason) {
        synchronized (lock) {
            if (!isCurrentLocked(operationId)) return false;
            state = ModelOperationState.READY;
            clearActiveLocked(reason == null ? "done" : reason);
            return true;
        }
    }

    public boolean completeUnload(long operationId) {
        synchronized (lock) {
            if (!isCurrentLocked(operationId)) return false;
            state = ModelOperationState.IDLE;
            loadedModelId = "";
            clearActiveLocked("unloaded");
            return true;
        }
    }

    public boolean completeSimple(long operationId, String reason) {
        synchronized (lock) {
            if (!isCurrentLocked(operationId)) return false;
            state = restStateLocked();
            clearActiveLocked(reason == null ? "done" : reason);
            return true;
        }
    }

    /** 取消加载：进入 CANCELLING_LOAD，等 native 返回后由同一线程释放。 */
    public boolean beginCancelLoad(long operationId) {
        synchronized (lock) {
            if (!isCurrentLocked(operationId)) return false;
            if (state == ModelOperationState.VERIFYING || state == ModelOperationState.LOADING
                    || state == ModelOperationState.INITIALIZING_BACKEND
                    || state == ModelOperationState.CREATING_CONTEXT) {
                state = ModelOperationState.CANCELLING_LOAD;
                stateSince = System.currentTimeMillis();
                return true;
            }
            return state == ModelOperationState.CANCELLING_LOAD;
        }
    }

    public boolean abortLoad(long operationId, String code, String message) {
        synchronized (lock) {
            if (!isCurrentLocked(operationId)) return false;
            state = ModelOperationState.IDLE;
            loadedModelId = "";
            lastErrorCode = code == null ? ModelErrorCodes.INTERNAL : code;
            lastErrorMessage = message == null ? "" : message;
            clearActiveLocked(ModelErrorCodes.CANCELLED.equals(code) ? "cancelled" : "load-failed");
            return true;
        }
    }

    public boolean failUnload(long operationId, String code, String message) {
        synchronized (lock) {
            if (!isCurrentLocked(operationId)) return false;
            state = ModelOperationState.FAILED;
            lastErrorCode = code == null ? ModelErrorCodes.MODEL_UNLOAD_FAILED : code;
            lastErrorMessage = message == null ? "" : message;
            clearActiveLocked("unload-failed");
            return true;
        }
    }

    public boolean failOperation(long operationId, String code, String message) {
        synchronized (lock) {
            if (!isCurrentLocked(operationId)) return false;
            state = restStateLocked();
            lastErrorCode = code == null ? ModelErrorCodes.INTERNAL : code;
            lastErrorMessage = message == null ? "" : message;
            clearActiveLocked("failed");
            return true;
        }
    }

    public boolean isCurrent(long operationId) {
        synchronized (lock) {
            return isCurrentLocked(operationId);
        }
    }

    public void noteError(String code, String message) {
        synchronized (lock) {
            lastErrorCode = code == null ? "" : code;
            lastErrorMessage = message == null ? "" : message;
        }
    }

    public void setLastEndReason(String reason) {
        synchronized (lock) {
            lastEndReason = reason == null ? "" : reason;
        }
    }

    /** APP 销毁时强制回到干净状态；仅在没有活动操作时使用。 */
    public void forceIdle() {
        synchronized (lock) {
            state = ModelOperationState.IDLE;
            loadedModelId = "";
            activeOperation = "";
            activeModelId = "";
            activeOperationId = 0;
            stateSince = System.currentTimeMillis();
        }
    }

    public String loadedModelId() {
        synchronized (lock) {
            return loadedModelId;
        }
    }

    public ModelOperationState state() {
        synchronized (lock) {
            return state;
        }
    }

    public Snapshot snapshot() {
        synchronized (lock) {
            return new Snapshot(state, loadedModelId, activeModelId, activeOperation,
                    activeOperationId, stateSince, lastErrorCode, lastErrorMessage, lastEndReason);
        }
    }

    // ------------------------------------------------------------------
    // 内部
    // ------------------------------------------------------------------

    private Grant grant(String op, String modelId, ModelOperationState next) {
        sequence += 1;
        activeOperationId = sequence;
        activeOperation = op;
        activeModelId = modelId == null ? "" : modelId;
        state = next;
        stateSince = System.currentTimeMillis();
        return new Grant(true, activeOperationId, state, ModelErrorCodes.OK, "");
    }

    private Grant reject(ModelOperationState current, String code, String message) {
        return new Grant(false, activeOperationId, current, code, message);
    }

    private boolean isCurrentLocked(long operationId) {
        return operationId != 0 && operationId == activeOperationId;
    }

    private void clearActiveLocked(String reason) {
        activeOperation = "";
        activeModelId = "";
        activeOperationId = 0;
        stateSince = System.currentTimeMillis();
        lastEndReason = reason == null ? "" : reason;
    }
}
