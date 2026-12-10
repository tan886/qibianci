package com.qibianci.app;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 模型完整性校验：流式 SHA-256、进度回调、可取消、校验记录读写。
 *
 * 边界：
 * - size / mtime 只能用于判断“校验记录是否过期”，不能当作真实性证明。
 * - 任何实际加载都必须重新完整计算 SHA-256（由 LocalLlmPlugin 调用本类）。
 * - 校验记录里的 source 只是“文件从哪来”的说明，用户导入永远不会被当成官方认证。
 */
public final class ModelVerifier {
    private static final String TAG = "ModelVerifier";
    private static final int BUFFER = 1024 * 1024;

    private ModelVerifier() {}

    public interface ProgressListener {
        void onProgress(String fileName, long doneBytes, long totalBytes, int percent);
    }

    public interface CancelSignal {
        boolean isCancelled();
    }

    public static final class FileResult {
        public String name = "";
        public long size = 0;
        public long mtime = 0;
        public String expectedSha256 = "";
        public String actualSha256 = "";
        public boolean match = false;
    }

    public static final class Result {
        public boolean ok = false;
        public boolean cancelled = false;
        public boolean match = false;
        public long durationMs = 0;
        public long totalSize = 0;
        public String expectedSha256 = "";
        public String actualSha256 = "";
        public String code = ModelErrorCodes.OK;
        public String message = "";
        public final List<FileResult> files = new ArrayList<>();

        public FileResult primary() {
            return files.isEmpty() ? null : files.get(0);
        }
    }

    public static Result verify(Context context, ModelRegistry.Spec spec,
                                ProgressListener listener, CancelSignal cancel) {
        Result result = new Result();
        long start = System.currentTimeMillis();
        result.totalSize = spec.totalSize;
        result.expectedSha256 = spec.primarySha256();
        long completed = 0;
        try {
            for (ModelRegistry.FileSpec f : spec.files) {
                if (cancel != null && cancel.isCancelled()) {
                    result.cancelled = true;
                    result.code = ModelErrorCodes.CANCELLED;
                    result.message = "校验已取消";
                    return result;
                }
                File file = ModelRegistry.file(context, spec, f);
                File safe = ModelRegistry.safeModelPath(context, file);
                if (safe == null) {
                    result.code = ModelErrorCodes.MODEL_PATH_INVALID;
                    result.message = "模型路径越界：" + f.name;
                    return result;
                }
                if (!safe.isFile()) {
                    result.code = ModelErrorCodes.MODEL_NOT_FOUND;
                    result.message = "缺少模型文件：" + f.name;
                    return result;
                }
                if (safe.length() != f.size) {
                    result.code = ModelErrorCodes.MODEL_SIZE_MISMATCH;
                    result.message = "文件大小不匹配：" + f.name + "（" + safe.length() + " / " + f.size + "）";
                    return result;
                }
                final long base = completed;
                String actual = sha256(safe, (done, total) -> {
                    if (listener != null) {
                        long overallDone = base + done;
                        int percent = spec.totalSize > 0
                                ? (int) Math.min(100, Math.round(overallDone * 100.0 / spec.totalSize))
                                : 0;
                        listener.onProgress(f.name, overallDone, spec.totalSize, percent);
                    }
                }, cancel);
                if (actual == null) {
                    result.cancelled = true;
                    result.code = ModelErrorCodes.CANCELLED;
                    result.message = "校验已取消";
                    return result;
                }
                FileResult fr = new FileResult();
                fr.name = f.name;
                fr.size = safe.length();
                fr.mtime = safe.lastModified();
                fr.expectedSha256 = f.sha256;
                fr.actualSha256 = actual;
                fr.match = f.sha256.equalsIgnoreCase(actual);
                result.files.add(fr);
                if (!fr.match) {
                    result.match = false;
                    result.ok = false;
                    result.code = ModelErrorCodes.MODEL_HASH_MISMATCH;
                    result.message = "SHA-256 不匹配：" + f.name;
                    result.durationMs = System.currentTimeMillis() - start;
                    FileResult first = result.primary();
                    if (first != null) {
                        result.actualSha256 = first.actualSha256;
                    }
                    return result;
                }
                completed += f.size;
            }
            result.ok = true;
            result.match = true;
            result.code = ModelErrorCodes.OK;
            result.message = "校验通过";
            FileResult first = result.primary();
            if (first != null) result.actualSha256 = first.actualSha256;
        } catch (Exception e) {
            Log.e(TAG, "verify failed", e);
            result.ok = false;
            result.code = ModelErrorCodes.MODEL_VERIFY_FAILED;
            result.message = e.getMessage() == null ? "校验失败" : e.getMessage();
        }
        result.durationMs = System.currentTimeMillis() - start;
        return result;
    }

    public interface ByteProgress {
        void onBytes(long done, long total);
    }

    /** 流式 SHA-256；取消时返回 null。 */
    public static String sha256(File file, ByteProgress progress, CancelSignal cancel) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        long total = file.length();
        long done = 0;
        long lastEmit = 0;
        try (InputStream in = new BufferedInputStream(new FileInputStream(file), BUFFER)) {
            byte[] buffer = new byte[BUFFER];
            int n;
            while ((n = in.read(buffer)) >= 0) {
                if (cancel != null && cancel.isCancelled()) return null;
                digest.update(buffer, 0, n);
                done += n;
                long now = System.currentTimeMillis();
                if (progress != null && (now - lastEmit > 250 || done == total)) {
                    lastEmit = now;
                    progress.onBytes(done, total);
                }
            }
        }
        return toHex(digest.digest());
    }

    public static String sha256(File file) throws Exception {
        return sha256(file, null, null);
    }

    /** 写入 .verify.json；source 由调用方明确给出（official_download / user_import）。 */
    public static void writeRecord(Context context, ModelRegistry.Spec spec, Result result,
                                   String source, String level) throws Exception {
        JSONObject root = new JSONObject();
        root.put("modelId", spec.id);
        root.put("verificationSource", source);
        root.put("verificationLevel", level);
        root.put("catalogRevision", spec.revision);
        root.put("verifiedAt", System.currentTimeMillis());
        root.put("expectedSha256", result.expectedSha256);
        root.put("actualSha256", result.actualSha256);
        root.put("totalSize", result.totalSize);
        JSONArray files = new JSONArray();
        for (FileResult fr : result.files) {
            JSONObject f = new JSONObject();
            f.put("name", fr.name);
            f.put("size", fr.size);
            f.put("mtime", fr.mtime);
            f.put("sha256", fr.actualSha256);
            files.put(f);
        }
        root.put("files", files);
        File record = ModelRegistry.verifyRecord(context, spec);
        try (FileOutputStream out = new FileOutputStream(record)) {
            out.write(root.toString().getBytes("UTF-8"));
        }
    }

    public static JSONObject readRecord(Context context, ModelRegistry.Spec spec) {
        File file = ModelRegistry.verifyRecord(context, spec);
        if (!file.isFile()) return null;
        try (InputStream in = new FileInputStream(file)) {
            byte[] data = new byte[(int) Math.min(file.length(), 64 * 1024)];
            int offset = 0;
            while (offset < data.length) {
                int n = in.read(data, offset, data.length - offset);
                if (n < 0) break;
                offset += n;
            }
            return new JSONObject(new String(data, 0, offset, "UTF-8"));
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * 记录是否仍然对应当前文件：份数、大小、mtime、catalog revision 全部一致才算新鲜。
     * 注意：这只说明“记录没过期”，不代表本次加载已经校验过。
     */
    public static boolean recordIsFresh(Context context, ModelRegistry.Spec spec, JSONObject record) {
        if (record == null) return false;
        try {
            if (!spec.revision.equals(record.optString("catalogRevision", ""))) return false;
            JSONArray files = record.optJSONArray("files");
            if (files == null || files.length() != spec.files.size()) return false;
            for (int i = 0; i < spec.files.size(); i++) {
                ModelRegistry.FileSpec expected = spec.files.get(i);
                JSONObject rec = files.optJSONObject(i);
                if (rec == null) return false;
                if (!expected.name.equals(rec.optString("name", ""))) return false;
                File actual = ModelRegistry.file(context, spec, expected);
                if (!actual.isFile()) return false;
                if (actual.length() != rec.optLong("size", -1)) return false;
                if (actual.lastModified() != rec.optLong("mtime", -1)) return false;
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean filesPresent(Context context, ModelRegistry.Spec spec) {
        for (ModelRegistry.FileSpec f : spec.files) {
            File file = ModelRegistry.file(context, spec, f);
            if (!file.isFile() || file.length() != f.size) return false;
        }
        return true;
    }

    public static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format(Locale.US, "%02x", b));
        return sb.toString();
    }
}
