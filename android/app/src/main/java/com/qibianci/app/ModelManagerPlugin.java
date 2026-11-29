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

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * GGUF 模型管理：下载、断点续传、暂停、取消、文件导入、SHA-256 校验、删除。
 * 模型只保存在应用私有目录，不进入 IndexedDB，也不进入学习数据备份。
 */
@CapacitorPlugin(name = "ModelManager")
public class ModelManagerPlugin extends Plugin {
    private static final String TAG = "ModelManager";
    public static final String MODEL_FILENAME = "Qwen2.5-7B-Instruct-Q4_K_M.gguf";
    public static final String MODEL_URL = "https://hf-mirror.com/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/8911e8a47f92bac19d6f5c64a2e2095bd2f7d031/Qwen2.5-7B-Instruct-Q4_K_M.gguf";
    public static final long MODEL_SIZE = 4683074240L;
    public static final String MODEL_SHA256 = "65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423";

    private volatile boolean downloading = false;
    private volatile boolean pauseRequested = false;
    private volatile boolean cancelRequested = false;
    private volatile long downloadedBytes = 0;
    private volatile String lastError = "";
    private volatile HttpURLConnection connection;
    private Thread worker;

    private File modelDir() {
        File dir = new File(getContext().getFilesDir(), "models");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private File modelFile() {
        return new File(modelDir(), MODEL_FILENAME);
    }

    private File partFile() {
        return new File(modelDir(), MODEL_FILENAME + ".part");
    }

    private File shaFile() {
        return new File(modelDir(), MODEL_FILENAME + ".sha256");
    }

    private long dirFreeBytes() {
        try {
            StatFs stat = new StatFs(modelDir().getAbsolutePath());
            return stat.getAvailableBytes();
        } catch (Exception e) {
            return -1;
        }
    }

    private long dirTotalBytes() {
        try {
            StatFs stat = new StatFs(modelDir().getAbsolutePath());
            return stat.getTotalBytes();
        } catch (Exception e) {
            return -1;
        }
    }

    private boolean isVerified() {
        File model = modelFile();
        File sha = shaFile();
        if (!model.isFile() || !sha.isFile()) return false;
        try {
            String stored = new String(readAll(sha), "UTF-8").trim().toLowerCase(Locale.US);
            return MODEL_SHA256.equals(stored) && model.length() == MODEL_SIZE;
        } catch (Exception e) {
            return false;
        }
    }

    private static byte[] readAll(File file) throws Exception {
        try (InputStream in = new FileInputStream(file)) {
            byte[] data = new byte[(int) file.length()];
            int offset = 0;
            while (offset < data.length) {
                int n = in.read(data, offset, data.length - offset);
                if (n < 0) break;
                offset += n;
            }
            return data;
        }
    }

    private JSObject statusObject() {
        File model = modelFile();
        File part = partFile();
        JSObject out = new JSObject();
        out.put("modelName", MODEL_FILENAME);
        out.put("expectedSize", MODEL_SIZE);
        out.put("sha256", MODEL_SHA256);
        out.put("url", MODEL_URL);
        out.put("path", model.getAbsolutePath());
        out.put("exists", model.isFile());
        out.put("verified", isVerified());
        out.put("downloading", downloading);
        out.put("downloadedBytes", downloadedBytes);
        out.put("partBytes", part.isFile() ? part.length() : 0);
        out.put("freeBytes", dirFreeBytes());
        out.put("totalBytes", dirTotalBytes());
        out.put("lastError", lastError);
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
            Log.w(TAG, "emit failed", e);
        }
    }

    private void emitProgress(String stage) {
        JSObject out = statusObject();
        out.put("stage", stage);
        emit("modelProgress", out);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(statusObject());
    }

    @PluginMethod
    public void getStorage(PluginCall call) {
        JSObject out = new JSObject();
        out.put("freeBytes", dirFreeBytes());
        out.put("totalBytes", dirTotalBytes());
        call.resolve(out);
    }

    @PluginMethod
    public void verify(PluginCall call) {
        executor(call, () -> {
            try {
                String actual = sha256(modelFile());
                boolean ok = MODEL_SHA256.equalsIgnoreCase(actual) && modelFile().length() == MODEL_SIZE;
                JSObject out = statusObject();
                out.put("actualSha256", actual);
                out.put("verified", ok);
                if (ok) writeSha(MODEL_SHA256);
                call.resolve(out);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "校验失败" : e.getMessage(), "VERIFY_FAILED");
            }
        });
    }

    private void writeSha(String sha) throws Exception {
        try (FileOutputStream out = new FileOutputStream(shaFile())) {
            out.write(sha.getBytes("UTF-8"));
        }
    }

    @PluginMethod
    public void download(PluginCall call) {
        if (downloading) {
            call.reject("已有下载任务", "BUSY");
            return;
        }
        String url = call.getString("url", MODEL_URL);
        if (isVerified()) {
            JSObject out = statusObject();
            out.put("alreadyDownloaded", true);
            call.resolve(out);
            return;
        }
        long free = dirFreeBytes();
        long existingPart = partFile().isFile() ? partFile().length() : 0;
        long needed = Math.max(0, MODEL_SIZE - existingPart) + 512L * 1024 * 1024;
        if (free > 0 && free < needed) {
            call.reject("存储空间不足，至少需要 " + (needed / 1024 / 1024) + " MB", "NO_SPACE");
            return;
        }
        if (modelFile().isFile() && !isVerified()) {
            modelFile().delete();
        }
        downloadedBytes = partFile().isFile() ? partFile().length() : 0;
        lastError = "";
        pauseRequested = false;
        cancelRequested = false;
        downloading = true;
        worker = new Thread(() -> runDownload(url), "qibianci-model-download");
        worker.start();
        JSObject out = statusObject();
        out.put("started", true);
        call.resolve(out);
    }

    private void runDownload(String urlText) {
        emitProgress("connecting");
        try {
            File part = partFile();
            long existing = part.isFile() ? part.length() : 0;
            if (existing > MODEL_SIZE) {
                part.delete();
                existing = 0;
            }
            downloadedBytes = existing;
            HttpURLConnection conn = (HttpURLConnection) new URL(urlText).openConnection();
            connection = conn;
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("Accept-Encoding", "identity");
            if (existing > 0) conn.setRequestProperty("Range", "bytes=" + existing + "-");
            int code = conn.getResponseCode();
            if (code != 200 && code != 206) {
                throw new Exception("下载服务器返回 HTTP " + code);
            }
            if (code == 200 && existing > 0) {
                if (part.exists()) part.delete();
                existing = 0;
                downloadedBytes = 0;
            }
            long total = MODEL_SIZE;
            try (InputStream in = new BufferedInputStream(conn.getInputStream());
                 OutputStream out = new BufferedOutputStream(new FileOutputStream(part, existing > 0))) {
                byte[] buffer = new byte[262144];
                int n;
                long lastEmit = 0;
                while ((n = in.read(buffer)) >= 0) {
                    if (cancelRequested) {
                        throw new InterruptedException("cancelled");
                    }
                    if (pauseRequested) {
                        throw new InterruptedException("paused");
                    }
                    out.write(buffer, 0, n);
                    downloadedBytes += n;
                    long now = System.currentTimeMillis();
                    if (now - lastEmit > 800) {
                        lastEmit = now;
                        emitProgress("downloading");
                    }
                }
                out.flush();
            } finally {
                conn.disconnect();
                connection = null;
            }
            if (downloadedBytes != total && part.length() != total) {
                throw new Exception("下载不完整：" + part.length() + " / " + total);
            }
            emitProgress("verifying");
            String actual = sha256(part);
            if (!MODEL_SHA256.equalsIgnoreCase(actual)) {
                part.delete();
                throw new Exception("SHA-256 校验失败，已删除损坏文件");
            }
            if (modelFile().exists()) modelFile().delete();
            if (!part.renameTo(modelFile())) {
                throw new Exception("无法保存模型文件");
            }
            writeSha(MODEL_SHA256);
            downloading = false;
            JSObject done = statusObject();
            done.put("stage", "done");
            emit("modelDone", done);
        } catch (InterruptedException e) {
            downloading = false;
            JSObject out = statusObject();
            out.put("stage", cancelRequested ? "cancelled" : "paused");
            if (cancelRequested) partFile().delete();
            emit("modelPaused", out);
        } catch (Exception e) {
            downloading = false;
            if (pauseRequested && !cancelRequested) {
                JSObject out = statusObject();
                out.put("stage", "paused");
                emit("modelPaused", out);
                return;
            }
            if (cancelRequested) {
                partFile().delete();
                JSObject out = statusObject();
                out.put("stage", "cancelled");
                emit("modelPaused", out);
                return;
            }
            lastError = e.getMessage() == null ? "下载失败" : e.getMessage();
            JSObject out = statusObject();
            out.put("stage", "error");
            out.put("message", lastError);
            emit("modelError", out);
        }
    }

    @PluginMethod
    public void pause(PluginCall call) {
        if (!downloading) {
            call.reject("当前没有下载任务", "NOT_DOWNLOADING");
            return;
        }
        pauseRequested = true;
        try {
            if (connection != null) connection.disconnect();
        } catch (Exception ignored) {
        }
        call.resolve(statusObject());
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        if (!downloading) {
            partFile().delete();
            call.resolve(statusObject());
            return;
        }
        cancelRequested = true;
        try {
            if (connection != null) connection.disconnect();
        } catch (Exception ignored) {
        }
        call.resolve(statusObject());
    }

    @PluginMethod
    public void delete(PluginCall call) {
        if (downloading) {
            call.reject("正在下载，先取消下载", "BUSY");
            return;
        }
        modelFile().delete();
        partFile().delete();
        shaFile().delete();
        call.resolve(statusObject());
    }

    @PluginMethod
    public void importModel(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        startActivityForResult(call, intent, "importModelResult");
    }

    @ActivityCallback
    public void importModelResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("已取消导入", "CANCELLED");
            return;
        }
        Uri uri = result.getData().getData();
        if (uri == null) {
            call.reject("没有选择文件", "NO_FILE");
            return;
        }
        executor(call, () -> copyImported(uri, call));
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

    private void copyImported(Uri uri, PluginCall call) {
        File temp = new File(modelDir(), MODEL_FILENAME + ".importing");
        try {
            long size = querySize(uri);
            if (size > 0 && size != MODEL_SIZE) {
                throw new Exception("文件大小不匹配：期望 " + MODEL_SIZE + "，实际 " + size);
            }
            long free = dirFreeBytes();
            if (free > 0 && free < MODEL_SIZE + 256L * 1024 * 1024) {
                throw new Exception("存储空间不足");
            }
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream in = new BufferedInputStream(getContext().getContentResolver().openInputStream(uri));
                 OutputStream out = new BufferedOutputStream(new FileOutputStream(temp))) {
                if (in == null) throw new Exception("无法读取选择的文件");
                byte[] buffer = new byte[262144];
                int n;
                long copied = 0;
                long lastEmit = 0;
                while ((n = in.read(buffer)) >= 0) {
                    out.write(buffer, 0, n);
                    digest.update(buffer, 0, n);
                    copied += n;
                    downloadedBytes = copied;
                    long now = System.currentTimeMillis();
                    if (now - lastEmit > 800) {
                        lastEmit = now;
                        emitProgress("importing");
                    }
                }
            }
            String actual = toHex(digest.digest());
            if (!MODEL_SHA256.equalsIgnoreCase(actual)) {
                temp.delete();
                throw new Exception("SHA-256 校验失败，模型文件不完整或版本不匹配");
            }
            if (modelFile().exists()) modelFile().delete();
            if (!temp.renameTo(modelFile())) throw new Exception("无法保存模型文件");
            writeSha(MODEL_SHA256);
            JSObject out = statusObject();
            out.put("stage", "done");
            emit("modelDone", out);
            call.resolve(out);
        } catch (Exception e) {
            temp.delete();
            call.reject(e.getMessage() == null ? "导入失败" : e.getMessage(), "IMPORT_FAILED");
        }
    }

    private void executor(PluginCall call, Runnable task) {
        new Thread(() -> {
            try {
                task.run();
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "操作失败" : e.getMessage());
            }
        }, "qibianci-model-task").start();
    }

    private static String sha256(File file) throws Exception {
        if (!file.isFile()) throw new Exception("模型文件不存在");
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new BufferedInputStream(new FileInputStream(file))) {
            byte[] buffer = new byte[262144];
            int n;
            while ((n = in.read(buffer)) >= 0) digest.update(buffer, 0, n);
        }
        return toHex(digest.digest());
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format(Locale.US, "%02x", b));
        return sb.toString();
    }
}
