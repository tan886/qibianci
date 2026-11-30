package com.qibianci.app;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 统一模型清单（唯一事实来源）。
 *
 * catalog 文件位于 assets/model-catalog.json，前端通过 Vite 直接导入同一个文件，
 * 因此不会出现“设置页/下载页/AI 面板各自硬编码模型名”的问题。
 */
public final class ModelRegistry {
    private static final String TAG = "ModelRegistry";
    public static final String CATALOG_ASSET = "model-catalog.json";

    public static final class FileSpec {
        public final String name;
        public final long size;
        public final String sha256;

        FileSpec(String name, long size, String sha256) {
            this.name = name;
            this.size = size;
            this.sha256 = sha256;
        }
    }

    public static final class Spec {
        public final String id;
        public final String name;
        public final String shortName;
        public final String params;
        public final String quantization;
        public final String architecture;
        public final String repo;
        public final String revision;
        public final String license;
        public final List<FileSpec> files;
        public final long totalSize;
        public final int contextLength;
        public final int recContextSize;
        public final int recThreads;
        public final int recMaxTokens;
        public final int recGpuLayers;
        public final long minFreeBytes;
        public final boolean supportsGpu;
        public final boolean legacyRoot;
        public final String officialRepoUrl;
        public final String description;
        public final List<String> useCases;

        Spec(JSONObject o) {
            id = o.optString("id");
            name = o.optString("name", id);
            shortName = o.optString("shortName", name);
            params = o.optString("params", "");
            quantization = o.optString("quantization", "");
            architecture = o.optString("architecture", "");
            repo = o.optString("repo", "");
            revision = o.optString("revision", "");
            license = o.optString("license", "");
            JSONArray arr = o.optJSONArray("files");
            List<FileSpec> list = new ArrayList<>();
            long sum = 0;
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject f = arr.optJSONObject(i);
                    if (f == null) continue;
                    FileSpec spec = new FileSpec(
                            f.optString("name"),
                            f.optLong("size", 0),
                            f.optString("sha256", ""));
                    list.add(spec);
                    sum += spec.size;
                }
            }
            files = Collections.unmodifiableList(list);
            totalSize = sum;
            contextLength = o.optInt("contextLength", 2048);
            JSONObject rec = o.optJSONObject("recommended");
            recContextSize = rec == null ? 2048 : rec.optInt("contextSize", 2048);
            recThreads = rec == null ? 4 : rec.optInt("threads", 4);
            recMaxTokens = rec == null ? 512 : rec.optInt("maxTokens", 512);
            recGpuLayers = rec == null ? 0 : rec.optInt("gpuLayers", 0);
            minFreeBytes = o.optLong("minFreeBytes", 0);
            supportsGpu = o.optBoolean("supportsGpu", false);
            legacyRoot = o.optBoolean("legacyRoot", false);
            officialRepoUrl = o.optString("officialRepoUrl", "");
            description = o.optString("description", "");
            JSONArray cases = o.optJSONArray("useCases");
            List<String> uc = new ArrayList<>();
            if (cases != null) {
                for (int i = 0; i < cases.length(); i++) uc.add(cases.optString(i));
            }
            useCases = Collections.unmodifiableList(uc);
        }

        public boolean isSplit() {
            return files.size() > 1;
        }

        public String primaryFileName() {
            return files.isEmpty() ? "" : files.get(0).name;
        }

        public String primarySha256() {
            return files.isEmpty() ? "" : files.get(0).sha256;
        }
    }

    private static List<Spec> specs = null;
    private static String defaultModelId = "";

    private ModelRegistry() {}

    public static synchronized void ensureLoaded(Context context) {
        if (specs != null) return;
        List<Spec> list = new ArrayList<>();
        String def = "";
        try {
            String json = readAsset(context, CATALOG_ASSET);
            JSONObject root = new JSONObject(json);
            def = root.optString("defaultModelId", "");
            JSONArray arr = root.optJSONArray("models");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject o = arr.optJSONObject(i);
                    if (o == null) continue;
                    Spec spec = new Spec(o);
                    if (!spec.id.isEmpty() && !spec.files.isEmpty()) list.add(spec);
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "read model catalog failed", e);
        }
        specs = Collections.unmodifiableList(list);
        defaultModelId = def.isEmpty() && !list.isEmpty() ? list.get(0).id : def;
    }

    public static List<Spec> all(Context context) {
        ensureLoaded(context);
        return specs;
    }

    public static String defaultModelId(Context context) {
        ensureLoaded(context);
        return defaultModelId;
    }

    public static Spec get(Context context, String modelId) {
        ensureLoaded(context);
        if (modelId == null || modelId.isEmpty()) return null;
        for (Spec s : specs) if (s.id.equals(modelId)) return s;
        return null;
    }

    public static Spec findByStoredFile(Context context, String absolutePath) {
        ensureLoaded(context);
        if (absolutePath == null || absolutePath.isEmpty()) return null;
        File target = safeCanonical(new File(absolutePath));
        if (target == null) return null;
        for (Spec s : specs) {
            for (FileSpec f : s.files) {
                File candidate = safeCanonical(file(context, s, f));
                if (candidate != null && candidate.equals(target)) return s;
            }
        }
        return null;
    }

    public static File rootDir(Context context) {
        File dir = new File(context.getFilesDir(), "models");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    public static File modelDir(Context context, Spec spec) {
        if (spec.legacyRoot) return rootDir(context);
        File dir = new File(rootDir(context), spec.id);
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    public static File file(Context context, Spec spec, FileSpec f) {
        return new File(modelDir(context, spec), f.name);
    }

    public static File primaryFile(Context context, Spec spec) {
        if (spec.files.isEmpty()) return new File(modelDir(context, spec), "missing.gguf");
        return file(context, spec, spec.files.get(0));
    }

    public static File verifyRecord(Context context, Spec spec) {
        return new File(modelDir(context, spec), ".verify.json");
    }

    public static File downloadMeta(Context context, Spec spec) {
        return new File(modelDir(context, spec), "download.json");
    }

    /** 校验模型路径必须位于应用私有 models 目录内，拒绝路径穿越与软链接逃逸。 */
    public static File safeModelPath(Context context, File file) {
        if (file == null) return null;
        File canonical = safeCanonical(file);
        File root = safeCanonical(rootDir(context));
        if (canonical == null || root == null) return null;
        String rootPath = root.getAbsolutePath();
        String path = canonical.getAbsolutePath();
        if (path.equals(rootPath) || path.startsWith(rootPath + File.separator)) return canonical;
        return null;
    }

    private static File safeCanonical(File file) {
        try {
            return file.getCanonicalFile();
        } catch (Exception e) {
            return null;
        }
    }

    private static String readAsset(Context context, String name) throws Exception {
        try (InputStream in = context.getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int n;
            while ((n = in.read(buffer)) >= 0) out.write(buffer, 0, n);
            return out.toString("UTF-8");
        }
    }
}
