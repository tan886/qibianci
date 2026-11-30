package com.qibianci.app;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.StatFs;
import android.provider.OpenableColumns;
import android.util.Log;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 多模型管理桥接层：列表、下载、暂停、继续、取消、导入、校验、删除。
 * 所有会改动模型状态的操作都要先经过 ModelOperationCoordinator。
 */
@CapacitorPlugin(name = "ModelManager")
public class ModelManagerPlugin extends Plugin {
    private static final String TAG = "ModelManager";

    private ModelDownloadManager manager;
    private final AtomicBoolean importCancel = new AtomicBoolean(false);
    private volatile boolean importing = false;

    @Override
    public void load() {
        ModelRegistry.ensureLoaded(getContext());
        manager = ModelDownloadManager.get(getContext());
        manager.setListener(this::emitEvent);
    }

    @Override
    protected void handleOnDestroy() {
        importCancel.set(true);
        if (manager != null) manager.setListener(null);
        super.handleOnDestroy();
    }

    private void emitEvent(String event, JSONObject payload) {
        JSObject out = new JSObject();
        if (payload != null) {
            java.util.Iterator<String> keys = payload.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                out.put(key, payload.opt(key));
            }
        }
        try {
            if (getActivity() != null) {
                getActivity().runOnUiThread(() -> notifyListeners(event, out));
            } else {
                notifyListeners(event, out);
            }
        } catch (Exception e) {
            Log.w(TAG, "emit " + event + " failed", e);
        }
    }

    private ModelRegistry.Spec requireSpec(PluginCall call) {
        String id = call.getString("modelId", "");
        if (id == null || id.isEmpty()) id = ModelRegistry.defaultModelId(getContext());
        ModelRegistry.Spec spec = ModelRegistry.get(getContext(), id);
        if (spec == null) {
            call.reject(ModelErrorCodes.messageZh(ModelErrorCodes.MODEL_UNKNOWN_ID),
                    ModelErrorCodes.MODEL_UNKNOWN_ID);
        }
        return spec;
    }

    // ------------------------------------------------------------------
    // 查询
    // ------------------------------------------------------------------

    @PluginMethod
    public void listModels(PluginCall call) {
        ModelRegistry.ensureLoaded(getContext());
        JSONArray arr = new JSONArray();
        for (ModelRegistry.Spec spec : ModelRegistry.all(getContext())) {
            arr.put(ModelStateReader.status(getContext(), spec));
        }
        JSObject out = new JSObject();
        out.put("models", arr);
        out.put("defaultModelId", ModelRegistry.defaultModelId(getContext()));
        out.put("freeBytes", ModelStateReader.freeBytes(getContext()));
        ModelOperationCoordinator.Snapshot snap = ModelOperationCoordinator.get().snapshot();
        out.put("state", snap.state.name());
        out.put("stateLabel", snap.state.labelZh());
        out.put("loadedModelId", snap.loadedModelId);
        call.resolve(out);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        ModelRegistry.Spec spec = requireSpec(call);
        if (spec == null) return;
        call.resolve(ModelStateReader.status(getContext(), spec));
    }

    @PluginMethod
    public void getStorage(PluginCall call) {
        JSObject out = new JSObject();
        out.put("freeBytes", ModelStateReader.freeBytes(getContext()));
        long total = -1;
        try {
            StatFs stat = new StatFs(ModelRegistry.rootDir(getContext()).getAbsolutePath());
            total = stat.getTotalBytes();
        } catch (Exception ignored) {
        }
        out.put("totalBytes", total);
        call.resolve(out);
    }

    // ------------------------------------------------------------------
    // 下载
    // ------------------------------------------------------------------

    @PluginMethod
    public void download(PluginCall call) {
        ModelRegistry.Spec spec = requireSpec(call);
        if (spec == null) return;
        boolean started = manager.enqueue(spec.id);
        if (!started) {
            call.reject("无法开始下载，请检查当前状态或存储空间", ModelErrorCodes.DL_BUSY);
            return;
        }
        JSObject out = new JSObject();
        out.put("started", true);
        out.put("modelId", spec.id);
        call.resolve(out);
    }

    @PluginMethod
    public void pause(PluginCall call) {
        ModelRegistry.Spec spec = requireSpec(call);
        if (spec == null) return;
        manager.pause(spec.id);
        call.resolve(ModelStateReader.status(getContext(), spec));
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        ModelRegistry.Spec spec = requireSpec(call);
        if (spec == null) return;
        manager.cancel(spec.id);
        call.resolve(ModelStateReader.status(getContext(), spec));
    }

    @PluginMethod
    public void cancelImport(PluginCall call) {
        importCancel.set(true);
        call.resolve();
    }

    @PluginMethod
    public void delete(PluginCall call) {
        ModelRegistry.Spec spec = requireSpec(call);
        if (spec == null) return;
        ModelOperationCoordinator.Grant grant = ModelOperationCoordinator.get().beginDelete(spec.id);
        if (!grant.ok) {
            call.reject(grant.message, grant.code);
            return;
        }
        ModelTaskExecutors.io().execute(() -> {
            try {
                manager.discard(spec.id);
                deleteModelFiles(spec);
                ModelOperationCoordinator.get().completeSimple(grant.operationId, "deleted");
                JSObject out = ModelStateReader.status(getContext(), spec);
                out.put("deleted", true);
                call.resolve(out);
                emitEvent("modelDeleted", new JSONObject().put("modelId", spec.id));
            } catch (Exception e) {
                ModelOperationCoordinator.get().failOperation(grant.operationId,
                        ModelErrorCodes.MODEL_DELETE_FAILED, e.getMessage());
                call.reject(e.getMessage() == null ? "删除失败" : e.getMessage(),
                        ModelErrorCodes.MODEL_DELETE_FAILED);
            }
        });
    }

    private void deleteModelFiles(ModelRegistry.Spec spec) throws Exception {
        File dir = ModelRegistry.modelDir(getContext(), spec);
        for (ModelRegistry.FileSpec f : spec.files) {
            deleteQuietly(new File(dir, f.name));
            deleteQuietly(new File(dir, f.name + ".part"));
            deleteQuietly(new File(dir, f.name + ".importing"));
            deleteQuietly(new File(dir, f.name + ".old"));
        }
        deleteQuietly(ModelRegistry.verifyRecord(getContext(), spec));
        deleteQuietly(ModelRegistry.downloadMeta(getContext(), spec));
        deleteQuietly(new File(dir, "download.json.tmp"));
        if (!spec.legacyRoot) {
            File[] rest = dir.listFiles();
            if (rest != null) for (File f : rest) deleteQuietly(f);
            //noinspection ResultOfMethodCallIgnored
            dir.delete();
        }
    }

    private static void deleteQuietly(File file) {
        if (file != null && file.exists()) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }

    // ------------------------------------------------------------------
    // 校验
    // ------------------------------------------------------------------

    @PluginMethod
    public void verify(PluginCall call) {
        ModelRegistry.Spec spec = requireSpec(call);
        if (spec == null) return;
        ModelOperationCoordinator.Grant grant = ModelOperationCoordinator.get().beginVerify(spec.id);
        if (!grant.ok) {
            call.reject(grant.message, grant.code);
            return;
        }
        ModelTaskExecutors.io().execute(() -> {
            ModelVerifier.Result result = ModelVerifier.verify(getContext(), spec,
                    (name, done, total, percent) -> emitVerifyProgress(spec, name, done, total, percent),
                    () -> false);
            if (!result.ok) {
                ModelOperationCoordinator.get().failOperation(grant.operationId, result.code, result.message);
                call.reject(result.message, result.code);
                return;
            }
            try {
                JSONObject record = ModelVerifier.readRecord(getContext(), spec);
                String source = record == null ? "unknown"
                        : record.optString("verificationSource", "unknown");
                String level = "official_download".equals(source) ? "official_hash_verified"
                        : "user_import".equals(source) ? "official_hash_match_from_user_file"
                        : "local_integrity_only";
                ModelVerifier.writeRecord(getContext(), spec, result, source, level);
                ModelOperationCoordinator.get().completeSimple(grant.operationId, "verified");
                call.resolve(ModelStateReader.status(getContext(), spec));
            } catch (Exception e) {
                ModelOperationCoordinator.get().failOperation(grant.operationId,
                        ModelErrorCodes.MODEL_VERIFY_FAILED, e.getMessage());
                call.reject(e.getMessage() == null ? "校验失败" : e.getMessage(),
                        ModelErrorCodes.MODEL_VERIFY_FAILED);
            }
        });
    }

    private void emitVerifyProgress(ModelRegistry.Spec spec, String fileName,
                                    long done, long total, int percent) {
        try {
            JSONObject payload = new JSONObject();
            payload.put("modelId", spec.id);
            payload.put("stage", "verifying");
            payload.put("state", "VERIFYING");
            payload.put("fileName", fileName);
            payload.put("downloadedBytes", done);
            payload.put("totalBytes", total);
            payload.put("percent", percent);
            emitEvent("modelProgress", payload);
        } catch (Exception ignored) {
        }
    }

    // ------------------------------------------------------------------
    // 导入（SAF）
    // ------------------------------------------------------------------

    @PluginMethod
    public void importModel(PluginCall call) {
        ModelRegistry.Spec spec = requireSpec(call);
        if (spec == null) return;
        if (spec.isSplit()) {
            call.reject(ModelErrorCodes.messageZh(ModelErrorCodes.MODEL_SPLIT_IMPORT_UNSUPPORTED),
                    ModelErrorCodes.MODEL_SPLIT_IMPORT_UNSUPPORTED);
            return;
        }
        call.setKeepAlive(true);
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "importModelResult");
    }

    @ActivityCallback
    public void importModelResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("已取消导入", ModelErrorCodes.CANCELLED);
            return;
        }
        Uri uri = result.getData().getData();
        if (uri == null) {
            call.reject("没有选择文件", ModelErrorCodes.MODEL_IMPORT_FAILED);
            return;
        }
        String modelId = call.getString("modelId", "");
        if (modelId == null || modelId.isEmpty()) modelId = ModelRegistry.defaultModelId(getContext());
        ModelRegistry.Spec spec = ModelRegistry.get(getContext(), modelId);
        if (spec == null) {
            call.reject(ModelErrorCodes.messageZh(ModelErrorCodes.MODEL_UNKNOWN_ID),
                    ModelErrorCodes.MODEL_UNKNOWN_ID);
            return;
        }
        if (spec.isSplit()) {
            call.reject(ModelErrorCodes.messageZh(ModelErrorCodes.MODEL_SPLIT_IMPORT_UNSUPPORTED),
                    ModelErrorCodes.MODEL_SPLIT_IMPORT_UNSUPPORTED);
            return;
        }
        final ModelRegistry.Spec finalSpec = spec;
        ModelOperationCoordinator.Grant grant = ModelOperationCoordinator.get().beginImport(spec.id);
        if (!grant.ok) {
            call.reject(grant.message, grant.code);
            return;
        }
        importing = true;
        importCancel.set(false);
        final Uri finalUri = uri;
        ModelTaskExecutors.io().execute(() -> copyImported(finalSpec, finalUri, call, grant));
    }

    private void copyImported(ModelRegistry.Spec spec, Uri uri, PluginCall call,
                              ModelOperationCoordinator.Grant grant) {
        ModelRegistry.FileSpec f = spec.files.get(0);
        File dir = ModelRegistry.modelDir(getContext(), spec);
        File temp = new File(dir, f.name + ".importing");
        try {
            long size = querySize(uri);
            if (size > 0 && size != f.size) {
                throw new ImportException(ModelErrorCodes.MODEL_SIZE_MISMATCH,
                        "文件大小不匹配：期望 " + f.size + " 字节，实际 " + size);
            }
            long free = ModelStateReader.freeBytes(getContext());
            if (free > 0 && free < f.size + 256L * 1024 * 1024) {
                throw new ImportException(ModelErrorCodes.DL_NO_SPACE,
                        ModelErrorCodes.messageZh(ModelErrorCodes.DL_NO_SPACE));
            }
            long copied = 0;
            long lastEmit = 0;
            try (InputStream in = new BufferedInputStream(
                    getContext().getContentResolver().openInputStream(uri), 256 * 1024);
                 OutputStream out = new BufferedOutputStream(new FileOutputStream(temp), 256 * 1024)) {
                if (in == null) throw new ImportException(ModelErrorCodes.MODEL_IMPORT_FAILED, "无法读取选择的文件");
                byte[] buffer = new byte[256 * 1024];
                int n;
                while ((n = in.read(buffer)) >= 0) {
                    if (importCancel.get()) throw new ImportException(ModelErrorCodes.CANCELLED, "导入已取消");
                    out.write(buffer, 0, n);
                    copied += n;
                    long now = System.currentTimeMillis();
                    if (now - lastEmit > 500) {
                        lastEmit = now;
                        emitImportProgress(spec, copied, f.size, "importing");
                    }
                }
            }
            if (copied != f.size) {
                throw new ImportException(ModelErrorCodes.MODEL_SIZE_MISMATCH,
                        "文件不完整：" + copied + " / " + f.size);
            }
            emitImportProgress(spec, copied, f.size, "verifying");
            String actual = ModelVerifier.sha256(temp);
            if (!f.sha256.equalsIgnoreCase(actual)) {
                throw new ImportException(ModelErrorCodes.MODEL_HASH_MISMATCH,
                        "SHA-256 与官方清单不一致，已拒绝导入");
            }
            File target = ModelRegistry.file(getContext(), spec, f);
            if (target.exists()) {
                //noinspection ResultOfMethodCallIgnored
                target.delete();
            }
            if (!temp.renameTo(target)) {
                throw new ImportException(ModelErrorCodes.MODEL_IMPORT_FAILED, "无法保存模型文件");
            }
            ModelVerifier.Result result = new ModelVerifier.Result();
            result.ok = true;
            result.match = true;
            result.totalSize = spec.totalSize;
            result.expectedSha256 = f.sha256;
            result.actualSha256 = actual;
            ModelVerifier.FileResult fr = new ModelVerifier.FileResult();
            fr.name = f.name;
            fr.size = target.length();
            fr.mtime = target.lastModified();
            fr.expectedSha256 = f.sha256;
            fr.actualSha256 = actual;
            fr.match = true;
            result.files.add(fr);
            ModelVerifier.writeRecord(getContext(), spec, result,
                    "user_import", "official_hash_match_from_user_file");
            ModelOperationCoordinator.get().completeSimple(grant.operationId, "imported");
            JSObject status = ModelStateReader.status(getContext(), spec);
            emitEvent("modelDone", new JSONObject().put("modelId", spec.id).put("stage", "done"));
            call.resolve(status);
        } catch (ImportException e) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            ModelOperationCoordinator.get().failOperation(grant.operationId, e.code, e.getMessage());
            call.reject(e.getMessage(), e.code);
        } catch (Exception e) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            ModelOperationCoordinator.get().failOperation(grant.operationId,
                    ModelErrorCodes.MODEL_IMPORT_FAILED, e.getMessage());
            call.reject(e.getMessage() == null ? "导入失败" : e.getMessage(),
                    ModelErrorCodes.MODEL_IMPORT_FAILED);
        } finally {
            importing = false;
        }
    }

    private void emitImportProgress(ModelRegistry.Spec spec, long done, long total, String stage) {
        try {
            JSONObject payload = new JSONObject();
            payload.put("modelId", spec.id);
            payload.put("stage", stage);
            payload.put("state", stage.equals("verifying") ? "VERIFYING" : "IMPORTING");
            payload.put("downloadedBytes", done);
            payload.put("totalBytes", total);
            payload.put("percent", total > 0 ? (int) Math.min(100, done * 100 / total) : 0);
            emitEvent("modelProgress", payload);
        } catch (Exception ignored) {
        }
    }

    private long querySize(Uri uri) {
        try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (idx >= 0 && !cursor.isNull(idx)) return cursor.getLong(idx);
            }
        } catch (Exception ignored) {
        }
        return -1;
    }

    /** 下载任务详情（调试/下载管理页使用）。 */
    @PluginMethod
    public void getDownloadInfo(PluginCall call) {
        ModelRegistry.Spec spec = requireSpec(call);
        if (spec == null) return;
        JSObject out = new JSObject();
        out.put("modelId", spec.id);
        out.put("state", manager.statusFor(spec.id).state);
        List<String> parts = new ArrayList<>();
        File dir = ModelRegistry.modelDir(getContext(), spec);
        for (ModelRegistry.FileSpec f : spec.files) {
            File part = new File(dir, f.name + ".part");
            if (part.isFile()) parts.add(f.name + " · " + part.length() + " / " + f.size);
        }
        JSONArray arr = new JSONArray();
        for (String p : parts) arr.put(p);
        out.put("parts", arr);
        out.put("status", ModelStateReader.status(getContext(), spec));
        call.resolve(out);
    }

    private static final class ImportException extends Exception {
        final String code;

        ImportException(String code, String message) {
            super(message);
            this.code = code;
        }
    }
}
