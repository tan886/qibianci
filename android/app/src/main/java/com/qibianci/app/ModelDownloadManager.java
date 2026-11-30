package com.qibianci.app;

import android.content.Context;
import android.os.StatFs;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 多模型下载管理器：单任务串行下载、排队、断点续传、事务式替换、校验记录。
 *
 * 安全约束：
 * - 下载只写 .part；只有大小 + SHA-256 全部通过后才原子替换正式文件。
 * - 断点续传必须校验 Content-Range 起始偏移与总大小、ETag/Last-Modified、实际字节数和磁盘空间。
 * - 失败/暂停/取消不会破坏已经安装好的旧文件。
 * - 暂停时协调器回到 IDLE，断点信息单独保存在 download.json。
 */
public final class ModelDownloadManager {
    private static final String TAG = "ModelDownload";
    private static final int BUFFER = 256 * 1024;
    private static final long MIN_FREE_MARGIN = 192L * 1024 * 1024;
    private static final double SMOOTH = 0.3;

    public interface Listener {
        void onModelEvent(String event, JSONObject payload);
    }

    public static final class Status {
        public String state = "IDLE";
        public long downloadedBytes = 0;
        public long totalBytes = 0;
        public double speedBps = 0;
        public long etaMs = -1;
        public String error = "";
        public boolean queued = false;
    }

    private static ModelDownloadManager instance;

    public static synchronized ModelDownloadManager get(Context context) {
        if (instance == null) instance = new ModelDownloadManager(context.getApplicationContext());
        return instance;
    }

    private static final class Job {
        final String modelId;
        volatile String state = "IDLE";
        volatile long downloaded = 0;
        volatile long total = 0;
        volatile double speed = 0;
        volatile long eta = -1;
        volatile boolean pauseRequested = false;
        volatile boolean cancelRequested = false;
        volatile String error = "";
        volatile String stage = "";
        volatile long opId = 0;
        volatile HttpURLConnection connection;
        long lastSampleAt = 0;
        long lastSampleBytes = 0;
        long lastEmitAt = 0;

        Job(String modelId) {
            this.modelId = modelId;
        }
    }

    private final Context context;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "qibianci-model-download");
        t.setDaemon(true);
        return t;
    });
    private final ArrayDeque<String> queue = new ArrayDeque<>();
    private final Map<String, Job> jobs = new HashMap<>();
    private volatile String currentId = null;
    private volatile Listener listener;

    private ModelDownloadManager(Context context) {
        this.context = context;
    }

    public void setListener(Listener listener) {
        this.listener = listener;
    }

    private void emit(String event, JSONObject payload) {
        Listener l = listener;
        if (l != null) {
            try {
                l.onModelEvent(event, payload);
            } catch (Exception e) {
                Log.w(TAG, "listener failed", e);
            }
        }
    }

    // ------------------------------------------------------------------
    // 对外操作
    // ------------------------------------------------------------------

    public synchronized boolean isActive() {
        String id = currentId;
        if (id == null) return false;
        Job job = jobs.get(id);
        return job != null && ("DOWNLOADING".equals(job.state) || "VERIFYING".equals(job.state));
    }

    public synchronized Status statusFor(String modelId) {
        Status s = new Status();
        ModelRegistry.Spec spec = ModelRegistry.get(context, modelId);
        if (spec == null) return s;
        s.totalBytes = spec.totalSize;
        Job job = jobs.get(modelId);
        if (job != null) {
            s.state = job.state;
            s.downloadedBytes = job.downloaded;
            s.speedBps = job.speed;
            s.etaMs = job.eta;
            s.error = job.error;
            s.queued = queue.contains(modelId) || "WAITING".equals(job.state);
            return s;
        }
        long parts = partialBytes(spec);
        if (parts > 0) {
            s.state = "PAUSED";
            s.downloadedBytes = Math.min(parts, spec.totalSize);
            s.etaMs = -1;
        } else if (ModelVerifier.filesPresent(context, spec)) {
            s.state = "COMPLETED";
            s.downloadedBytes = spec.totalSize;
        }
        return s;
    }

    public synchronized boolean enqueue(String modelId) {
        ModelRegistry.Spec spec = ModelRegistry.get(context, modelId);
        if (spec == null) {
            emitError(modelId, ModelErrorCodes.MODEL_UNKNOWN_ID, "未知模型");
            return false;
        }
        Job job = jobs.get(modelId);
        if (job != null && ("DOWNLOADING".equals(job.state) || "VERIFYING".equals(job.state))) {
            return false;
        }
        if (queue.contains(modelId)) return false;

        if (job == null) {
            job = new Job(modelId);
            jobs.put(modelId, job);
        }
        job.pauseRequested = false;
        job.cancelRequested = false;
        job.error = "";
        job.state = "WAITING";
        job.stage = "waiting";
        job.total = spec.totalSize;
        job.downloaded = partialBytes(spec);
        emitStatus("modelProgress", job);

        if (currentId == null) {
            if (!startNow(modelId)) return false;
        } else {
            queue.add(modelId);
        }
        return true;
    }

    private synchronized boolean startNow(String modelId) {
        ModelRegistry.Spec spec = ModelRegistry.get(context, modelId);
        if (spec == null) return false;
        ModelOperationCoordinator.Grant grant = ModelOperationCoordinator.get().beginDownload(modelId);
        if (!grant.ok) {
            Job job = jobs.get(modelId);
            if (job != null) {
                job.state = "FAILED";
                job.error = grant.message;
                job.stage = "error";
                emitStatus("modelError", job);
            }
            return false;
        }
        if (!hasEnoughSpace(spec, partialBytes(spec))) {
            ModelOperationCoordinator.get().failOperation(grant.operationId,
                    ModelErrorCodes.DL_NO_SPACE, ModelErrorCodes.messageZh(ModelErrorCodes.DL_NO_SPACE));
            Job job = jobs.get(modelId);
            if (job != null) {
                job.state = "FAILED";
                job.error = ModelErrorCodes.messageZh(ModelErrorCodes.DL_NO_SPACE);
                job.stage = "error";
                emitStatus("modelError", job);
            }
            return false;
        }
        Job job = jobs.get(modelId);
        if (job == null) {
            job = new Job(modelId);
            jobs.put(modelId, job);
        }
        job.opId = grant.operationId;
        job.state = "DOWNLOADING";
        job.stage = "connecting";
        job.pauseRequested = false;
        job.cancelRequested = false;
        job.downloaded = partialBytes(spec);
        job.total = spec.totalSize;
        job.error = "";
        job.lastSampleAt = System.currentTimeMillis();
        job.lastSampleBytes = job.downloaded;
        currentId = modelId;
        emitStatus("modelProgress", job);
        final String id = modelId;
        worker.execute(() -> runJob(id));
        return true;
    }

    public synchronized void pause(String modelId) {
        Job job = jobs.get(modelId);
        if (job == null) {
            // 没有活动任务，但可能存在 .part：标记为暂停即可
            ModelRegistry.Spec spec = ModelRegistry.get(context, modelId);
            if (spec != null && partialBytes(spec) > 0) {
                Status s = statusFor(modelId);
                JSONObject p = new JSONObject();
                try {
                    p.put("modelId", modelId);
                    p.put("state", "PAUSED");
                    p.put("stage", "paused");
                    p.put("downloadedBytes", s.downloadedBytes);
                    p.put("totalBytes", s.totalBytes);
                } catch (Exception ignored) {
                }
                emit("modelPaused", p);
            }
            return;
        }
        if (queue.remove(modelId)) {
            job.state = "PAUSED";
            job.stage = "paused";
            emitStatus("modelPaused", job);
            return;
        }
        if ("DOWNLOADING".equals(job.state) || "VERIFYING".equals(job.state)) {
            job.pauseRequested = true;
            disconnect(job);
        }
    }

    public synchronized void cancel(String modelId) {
        ModelRegistry.Spec spec = ModelRegistry.get(context, modelId);
        Job job = jobs.get(modelId);
        if (job == null || (!"DOWNLOADING".equals(job.state) && !"VERIFYING".equals(job.state)
                && !queue.contains(modelId) && !"WAITING".equals(job.state) && !"PAUSED".equals(job.state))) {
            if (spec != null) cleanupParts(spec);
            if (job != null) {
                job.state = "CANCELLED";
                job.stage = "cancelled";
                emitStatus("modelPaused", job);
            }
            return;
        }
        if (queue.remove(modelId) || "WAITING".equals(job.state)) {
            job.state = "CANCELLED";
            job.stage = "cancelled";
            if (spec != null) cleanupParts(spec);
            emitStatus("modelPaused", job);
            return;
        }
        if ("PAUSED".equals(job.state)) {
            job.state = "CANCELLED";
            job.stage = "cancelled";
            if (spec != null) cleanupParts(spec);
            emitStatus("modelPaused", job);
            return;
        }
        job.cancelRequested = true;
        disconnect(job);
    }

    /** 删除模型前调用：如果该模型在排队/暂停，先清掉任务和临时文件。 */
    public synchronized void discard(String modelId) {
        queue.remove(modelId);
        Job job = jobs.remove(modelId);
        if (job != null) {
            job.cancelRequested = true;
            disconnect(job);
        }
        ModelRegistry.Spec spec = ModelRegistry.get(context, modelId);
        if (spec != null) cleanupParts(spec);
    }

    public void shutdown() {
        synchronized (this) {
            queue.clear();
            for (Job job : jobs.values()) {
                job.cancelRequested = true;
                disconnect(job);
            }
        }
        worker.shutdownNow();
    }

    // ------------------------------------------------------------------
    // 下载执行
    // ------------------------------------------------------------------

    private void runJob(String modelId) {
        ModelRegistry.Spec spec = ModelRegistry.get(context, modelId);
        Job job = jobs.get(modelId);
        if (spec == null || job == null) {
            finish(modelId, null);
            return;
        }
        try {
            downloadAll(spec, job);
            job.state = "COMPLETED";
            job.stage = "done";
            job.downloaded = spec.totalSize;
            job.speed = 0;
            job.eta = 0;
            deleteMeta(spec);
            emitStatus("modelDone", job);
        } catch (PausedException pe) {
            job.state = "PAUSED";
            job.stage = "paused";
            job.speed = 0;
            job.eta = -1;
            emitStatus("modelPaused", job);
        } catch (CancelledException ce) {
            cleanupParts(spec);
            deleteMeta(spec);
            job.state = "CANCELLED";
            job.stage = "cancelled";
            job.speed = 0;
            job.eta = -1;
            emitStatus("modelPaused", job);
        } catch (DownloadException de) {
            job.state = "FAILED";
            job.stage = "error";
            job.error = de.getMessage();
            job.speed = 0;
            job.eta = -1;
            emitStatus("modelError", job);
        } catch (Throwable t) {
            Log.e(TAG, "download crashed", t);
            job.state = "FAILED";
            job.stage = "error";
            job.error = t.getMessage() == null ? "下载失败" : t.getMessage();
            job.speed = 0;
            job.eta = -1;
            emitStatus("modelError", job);
        } finally {
            finish(modelId, job);
        }
    }

    private synchronized void finish(String modelId, Job job) {
        if (job != null && job.opId != 0) {
            ModelOperationCoordinator.get().completeSimple(job.opId, "download-" + job.state.toLowerCase(Locale.US));
        }
        if (modelId.equals(currentId)) currentId = null;
        if (job != null) {
            job.connection = null;
            job.pauseRequested = false;
            job.cancelRequested = false;
        }
        // 继续队列中的下一个任务
        while (currentId == null && !queue.isEmpty()) {
            String next = queue.poll();
            if (next == null) break;
            Job nextJob = jobs.get(next);
            if (nextJob == null || "CANCELLED".equals(nextJob.state)) continue;
            if (startNow(next)) break;
        }
    }

    private void downloadAll(ModelRegistry.Spec spec, Job job) throws Exception {
        File dir = ModelRegistry.modelDir(context, spec);
        JSONObject meta = readMeta(spec);
        long completedBytes = 0;
        Map<String, String> actualSha = new LinkedHashMap<>();
        long total = spec.totalSize;
        job.total = total;

        for (ModelRegistry.FileSpec f : spec.files) {
            checkFlags(job);
            File part = new File(dir, f.name + ".part");
            long base = completedBytes;
            job.stage = "downloading";
            job.downloaded = base + Math.min(part.isFile() ? part.length() : 0, f.size);
            emitStatus("modelProgress", job);

            String sha = downloadFile(spec, f, part, job, base, meta);
            actualSha.put(f.name, sha);
            completedBytes += f.size;
            job.downloaded = completedBytes;
            emitStatus("modelProgress", job);
        }

        checkFlags(job);
        // 多文件模型必须先全部下载并校验，再统一替换，避免第二个分片失败破坏旧模型。
        commitAll(spec);
        // 提交是不可回退点：此后即使收到暂停/取消，也按“已完成”收尾，避免已提交文件没有校验记录。

        // 全部文件通过后写校验记录并清理断点元数据
        ModelVerifier.Result result = new ModelVerifier.Result();
        result.ok = true;
        result.match = true;
        result.totalSize = spec.totalSize;
        result.expectedSha256 = spec.primarySha256();
        for (ModelRegistry.FileSpec f : spec.files) {
            ModelVerifier.FileResult fr = new ModelVerifier.FileResult();
            File finalFile = new File(dir, f.name);
            fr.name = f.name;
            fr.size = finalFile.length();
            fr.mtime = finalFile.lastModified();
            fr.expectedSha256 = f.sha256;
            fr.actualSha256 = actualSha.get(f.name);
            fr.match = f.sha256.equalsIgnoreCase(fr.actualSha256);
            result.files.add(fr);
        }
        ModelVerifier.FileResult first = result.primary();
        if (first != null) result.actualSha256 = first.actualSha256;
        ModelVerifier.writeRecord(context, spec, result,
                "official_download", "official_hash_verified");
    }

    private String downloadFile(ModelRegistry.Spec spec, ModelRegistry.FileSpec f,
                                File part, Job job, long base,
                                JSONObject meta) throws Exception {
        if (part.isFile() && part.length() > f.size) {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
        }
        int attempt = 0;
        while (true) {
            attempt++;
            checkFlags(job);
            long existing = part.isFile() ? part.length() : 0;
            if (existing == f.size) {
                return verifyPart(part, f, job, base);
            }
            HttpURLConnection conn = null;
            try {
                conn = openConnection(spec, f, existing, meta);
                job.connection = conn;
                int code = conn.getResponseCode();
                if (code == 416) {
                    conn.disconnect();
                    job.connection = null;
                    // 已有字节与服务器不一致：删除后重来一次
                    //noinspection ResultOfMethodCallIgnored
                    part.delete();
                    if (attempt >= 2) throw new DownloadException(ModelErrorCodes.DL_RANGE_INVALID,
                            "服务器拒绝断点续传（416）");
                    continue;
                }
                if (code != 200 && code != 206) {
                    throw new DownloadException(ModelErrorCodes.DL_HTTP,
                            "下载服务器返回 HTTP " + code);
                }
                if (code == 206) {
                    String cr = conn.getHeaderField("Content-Range");
                    RangeInfo range = RangeInfo.parse(cr);
                    if (range == null || range.start != existing || range.total != f.size) {
                        //noinspection ResultOfMethodCallIgnored
                        part.delete();
                        if (attempt >= 2) {
                            throw new DownloadException(ModelErrorCodes.DL_RANGE_INVALID,
                                    "断点续传范围不匹配：" + (cr == null ? "无 Content-Range" : cr));
                        }
                        continue;
                    }
                } else if (existing > 0) {
                    // 服务器忽略 Range 返回完整文件：截断重下
                    //noinspection ResultOfMethodCallIgnored
                    part.delete();
                    existing = 0;
                }
                // 服务器文件变化检测：ETag / Last-Modified 与上次断点不一致时必须重下。
                JSONObject validators = meta.optJSONObject("files") == null
                        ? null : meta.optJSONObject("files").optJSONObject(f.name);
                if (existing > 0 && validators != null) {
                    String prevEtag = validators.optString("etag", "");
                    String prevModified = validators.optString("lastModified", "");
                    String newEtag = conn.getHeaderField("ETag");
                    String newModified = conn.getHeaderField("Last-Modified");
                    boolean etagChanged = !prevEtag.isEmpty() && newEtag != null && !prevEtag.equals(newEtag);
                    boolean modifiedChanged = prevEtag.isEmpty() && !prevModified.isEmpty()
                            && newModified != null && !prevModified.equals(newModified);
                    if (etagChanged || modifiedChanged) {
                        //noinspection ResultOfMethodCallIgnored
                        part.delete();
                        if (attempt >= 2) {
                            throw new DownloadException(ModelErrorCodes.DL_SERVER_CHANGED,
                                    ModelErrorCodes.messageZh(ModelErrorCodes.DL_SERVER_CHANGED));
                        }
                        continue;
                    }
                }
                // Content-Length 必须与“剩余应下载字节”一致，防止服务器悄悄换文件。
                long declaredLength = parseLong(conn.getHeaderField("Content-Length"));
                long expectedLength = code == 206 ? f.size - existing : f.size;
                if (declaredLength >= 0 && declaredLength != expectedLength) {
                    throw new DownloadException(ModelErrorCodes.DL_SIZE_MISMATCH,
                            "Content-Length 不匹配：声明 " + declaredLength + "，期望 " + expectedLength);
                }
                saveMeta(spec, meta, f, conn);

                long written = existing;
                long lastFreeCheck = written;
                try (InputStream in = new BufferedInputStream(conn.getInputStream(), BUFFER);
                     OutputStream out = new BufferedOutputStream(new FileOutputStream(part, existing > 0), BUFFER)) {
                    byte[] buffer = new byte[BUFFER];
                    int n;
                    while ((n = in.read(buffer)) >= 0) {
                        checkFlags(job);
                        out.write(buffer, 0, n);
                        written += n;
                        if (written > f.size) {
                            throw new DownloadException(ModelErrorCodes.DL_SIZE_MISMATCH,
                                    "服务器返回字节数超过预期");
                        }
                        job.downloaded = base + written;
                        updateSpeed(job);
                        maybeEmitProgress(job);
                        if (written - lastFreeCheck > 64L * 1024 * 1024) {
                            lastFreeCheck = written;
                            if (freeBytes() >= 0 && freeBytes() < MIN_FREE_MARGIN) {
                                throw new DownloadException(ModelErrorCodes.DL_NO_SPACE,
                                        ModelErrorCodes.messageZh(ModelErrorCodes.DL_NO_SPACE));
                            }
                        }
                    }
                    out.flush();
                }
                if (written != f.size) {
                    throw new DownloadException(ModelErrorCodes.DL_SIZE_MISMATCH,
                            "下载不完整：" + written + " / " + f.size);
                }
                String sha = verifyPart(part, f, job, base);
                saveMeta(spec, meta, f, conn);
                return sha;
            } catch (PausedException | CancelledException | DownloadException e) {
                throw e;
            } catch (UnknownHostException | SocketTimeoutException e) {
                if (job.pauseRequested) throw new PausedException();
                if (job.cancelRequested) throw new CancelledException();
                throw new DownloadException(ModelErrorCodes.DL_NETWORK,
                        "网络连接失败：" + e.getMessage());
            } catch (IOException e) {
                if (job.pauseRequested) throw new PausedException();
                if (job.cancelRequested) throw new CancelledException();
                throw new DownloadException(ModelErrorCodes.DL_NETWORK,
                        e.getMessage() == null ? "网络中断" : e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
                job.connection = null;
            }
        }
    }

    private String verifyPart(File part, ModelRegistry.FileSpec f, Job job, long base) throws Exception {
        job.stage = "verifying";
        job.downloaded = base + part.length();
        emitStatus("modelProgress", job);
        String sha = ModelVerifier.sha256(part, (done, total) -> {
            job.downloaded = base + done;
            maybeEmitProgress(job);
        }, () -> job.cancelRequested);
        if (sha == null) throw new CancelledException();
        if (!f.sha256.equalsIgnoreCase(sha)) {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
            throw new DownloadException(ModelErrorCodes.DL_HASH_MISMATCH,
                    "SHA-256 校验失败：" + f.name + "，已删除损坏的临时文件");
        }
        job.stage = "downloading";
        return sha;
    }

    private HttpURLConnection openConnection(ModelRegistry.Spec spec, ModelRegistry.FileSpec f,
                                             long existing, JSONObject meta) throws Exception {
        String url = "https://hf-mirror.com/" + spec.repo + "/resolve/" + spec.revision + "/" + f.name;
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(20000);
        conn.setReadTimeout(45000);
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("Accept-Encoding", "identity");
        conn.setRequestProperty("User-Agent", "qibianci-android/0.18.0");
        if (existing > 0) {
            conn.setRequestProperty("Range", "bytes=" + existing + "-");
            JSONObject validators = meta.optJSONObject("files") == null
                    ? null : meta.optJSONObject("files").optJSONObject(f.name);
            if (validators != null) {
                String etag = validators.optString("etag", "");
                String lastModified = validators.optString("lastModified", "");
                if (!etag.isEmpty()) conn.setRequestProperty("If-Range", etag);
                else if (!lastModified.isEmpty()) conn.setRequestProperty("If-Range", lastModified);
            }
        }
        return conn;
    }

    private static final class CommitEntry {
        File target;
        File backup;
        boolean hadOld;
    }

    /** 全部文件校验通过后统一提交；任一步失败按逆序回滚，旧模型不受影响。 */
    private void commitAll(ModelRegistry.Spec spec) throws Exception {
        File dir = ModelRegistry.modelDir(context, spec);
        List<CommitEntry> entries = new ArrayList<>();
        try {
            for (ModelRegistry.FileSpec f : spec.files) {
                File part = new File(dir, f.name + ".part");
                File target = new File(dir, f.name);
                if (!part.isFile() || part.length() != f.size) {
                    throw new DownloadException(ModelErrorCodes.DL_SIZE_MISMATCH,
                            "临时文件不完整：" + f.name);
                }
                CommitEntry entry = new CommitEntry();
                entry.target = target;
                if (target.exists()) {
                    File backup = new File(dir, f.name + ".old");
                    //noinspection ResultOfMethodCallIgnored
                    backup.delete();
                    if (!target.renameTo(backup)) {
                        throw new DownloadException(ModelErrorCodes.DL_IO_ERROR, "无法备份旧模型文件");
                    }
                    entry.backup = backup;
                    entry.hadOld = true;
                }
                if (!part.renameTo(target)) {
                    if (entry.hadOld) {
                        //noinspection ResultOfMethodCallIgnored
                        entry.backup.renameTo(target);
                    }
                    throw new DownloadException(ModelErrorCodes.DL_IO_ERROR, "无法保存模型文件");
                }
                entries.add(entry);
            }
            for (CommitEntry entry : entries) {
                if (entry.backup != null) {
                    //noinspection ResultOfMethodCallIgnored
                    entry.backup.delete();
                }
            }
        } catch (Exception e) {
            for (int i = entries.size() - 1; i >= 0; i -= 1) {
                CommitEntry entry = entries.get(i);
                //noinspection ResultOfMethodCallIgnored
                entry.target.delete();
                if (entry.hadOld && entry.backup != null) {
                    //noinspection ResultOfMethodCallIgnored
                    entry.backup.renameTo(entry.target);
                }
            }
            throw e;
        }
    }

    private void saveMeta(ModelRegistry.Spec spec, JSONObject meta, ModelRegistry.FileSpec f,
                          HttpURLConnection conn) {
        try {
            JSONObject files = meta.optJSONObject("files");
            if (files == null) {
                files = new JSONObject();
                meta.put("files", files);
            }
            JSONObject item = new JSONObject();
            item.put("etag", conn.getHeaderField("ETag") == null ? "" : conn.getHeaderField("ETag"));
            item.put("lastModified", conn.getHeaderField("Last-Modified") == null
                    ? "" : conn.getHeaderField("Last-Modified"));
            item.put("size", f.size);
            files.put(f.name, item);
            meta.put("modelId", spec.id);
            meta.put("updatedAt", System.currentTimeMillis());
            File target = ModelRegistry.downloadMeta(context, spec);
            File tmp = new File(target.getParentFile(), "download.json.tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(meta.toString().getBytes("UTF-8"));
            }
            try {
                Files.move(tmp.toPath(), target.toPath(),
                        StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (Exception e) {
                //noinspection ResultOfMethodCallIgnored
                tmp.renameTo(target);
            }
        } catch (Exception e) {
            Log.w(TAG, "save download meta failed", e);
        }
    }

    private JSONObject readMeta(ModelRegistry.Spec spec) {
        File file = ModelRegistry.downloadMeta(context, spec);
        if (!file.isFile()) return new JSONObject();
        try (InputStream in = new FileInputStream(file)) {
            byte[] data = new byte[(int) Math.min(file.length(), 128 * 1024)];
            int offset = 0;
            while (offset < data.length) {
                int n = in.read(data, offset, data.length - offset);
                if (n < 0) break;
                offset += n;
            }
            return new JSONObject(new String(data, 0, offset, "UTF-8"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private void deleteMeta(ModelRegistry.Spec spec) {
        File file = ModelRegistry.downloadMeta(context, spec);
        if (file.isFile()) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }

    private void checkFlags(Job job) throws PausedException, CancelledException {
        if (job.cancelRequested) throw new CancelledException();
        if (job.pauseRequested) throw new PausedException();
    }

    private void updateSpeed(Job job) {
        long now = System.currentTimeMillis();
        long elapsed = now - job.lastSampleAt;
        if (elapsed >= 1000) {
            long delta = job.downloaded - job.lastSampleBytes;
            double instant = delta * 1000.0 / elapsed;
            job.speed = job.speed <= 0 ? instant : (job.speed * (1 - SMOOTH) + instant * SMOOTH);
            job.lastSampleAt = now;
            job.lastSampleBytes = job.downloaded;
            long remaining = Math.max(0, job.total - job.downloaded);
            job.eta = job.speed > 1 ? (long) (remaining / job.speed * 1000) : -1;
        }
    }

    private void maybeEmitProgress(Job job) {
        long now = System.currentTimeMillis();
        if (now - job.lastEmitAt >= 500) {
            job.lastEmitAt = now;
            emitStatus("modelProgress", job);
        }
    }

    private void emitStatus(String event, Job job) {
        JSONObject out = new JSONObject();
        try {
            out.put("modelId", job.modelId);
            out.put("state", job.state);
            out.put("stage", job.stage);
            out.put("downloadedBytes", job.downloaded);
            out.put("totalBytes", job.total);
            out.put("speedBps", job.speed);
            out.put("etaMs", job.eta);
            out.put("error", job.error);
            out.put("operationId", job.opId);
        } catch (Exception ignored) {
        }
        emit(event, out);
    }

    private void emitError(String modelId, String code, String message) {
        JSONObject out = new JSONObject();
        try {
            out.put("modelId", modelId);
            out.put("state", "FAILED");
            out.put("stage", "error");
            out.put("error", message);
            out.put("code", code);
        } catch (Exception ignored) {
        }
        emit("modelError", out);
    }

    private void disconnect(Job job) {
        HttpURLConnection conn = job.connection;
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {
            }
        }
    }

    private long partialBytes(ModelRegistry.Spec spec) {
        long sum = 0;
        File dir = ModelRegistry.modelDir(context, spec);
        for (ModelRegistry.FileSpec f : spec.files) {
            File part = new File(dir, f.name + ".part");
            if (part.isFile()) sum += Math.min(part.length(), f.size);
            File done = new File(dir, f.name);
            if (done.isFile() && done.length() == f.size) sum += f.size;
        }
        return sum;
    }

    private void cleanupParts(ModelRegistry.Spec spec) {
        File dir = ModelRegistry.modelDir(context, spec);
        for (ModelRegistry.FileSpec f : spec.files) {
            File part = new File(dir, f.name + ".part");
            if (part.isFile()) {
                //noinspection ResultOfMethodCallIgnored
                part.delete();
            }
        }
        deleteMeta(spec);
    }

    private boolean hasEnoughSpace(ModelRegistry.Spec spec, long partial) {
        long free = freeBytes();
        if (free < 0) return true;
        long needed = Math.max(0, spec.totalSize - partial) + MIN_FREE_MARGIN;
        return free >= needed;
    }

    private long freeBytes() {
        try {
            StatFs stat = new StatFs(ModelRegistry.rootDir(context).getAbsolutePath());
            return stat.getAvailableBytes();
        } catch (Exception e) {
            return -1;
        }
    }

    private static long parseLong(String text) {
        if (text == null) return -1;
        try {
            return Long.parseLong(text.trim());
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static final class RangeInfo {
        final long start;
        final long end;
        final long total;

        RangeInfo(long start, long end, long total) {
            this.start = start;
            this.end = end;
            this.total = total;
        }

        static RangeInfo parse(String header) {
            if (header == null) return null;
            // 例：bytes 123-456/789
            String h = header.trim();
            if (!h.startsWith("bytes ")) return null;
            h = h.substring(6).trim();
            int slash = h.indexOf('/');
            if (slash < 0) return null;
            String range = h.substring(0, slash);
            String totalText = h.substring(slash + 1);
            int dash = range.indexOf('-');
            if (dash < 0) return null;
            try {
                long start = Long.parseLong(range.substring(0, dash).trim());
                long end = Long.parseLong(range.substring(dash + 1).trim());
                if ("*".equals(totalText)) return null;
                long total = Long.parseLong(totalText.trim());
                return new RangeInfo(start, end, total);
            } catch (NumberFormatException e) {
                return null;
            }
        }
    }

    private static final class PausedException extends Exception {}

    private static final class CancelledException extends Exception {}

    private static final class DownloadException extends Exception {
        final String code;

        DownloadException(String code, String message) {
            super(message);
            this.code = code;
        }
    }
}
