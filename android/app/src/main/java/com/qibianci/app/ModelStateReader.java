package com.qibianci.app;

import android.content.Context;
import android.os.StatFs;

import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;

/**
 * 把“文件系统 + 校验记录 + 协调器状态 + 下载状态”合并成前端可用的模型状态。
 *
 * 重要语义：
 * - verified 只表示“校验记录与当前文件元数据一致”，不表示本次加载已通过；
 * - authenticityProven 仅在官方下载且记录新鲜时为 true；
 * - actualSha256 来自记录，不是本次实测值，因此额外返回 actualSha256Fresh=false。
 */
public final class ModelStateReader {
    private ModelStateReader() {}

    public static JSObject status(Context context, ModelRegistry.Spec spec) {
        JSObject out = new JSObject();
        ModelOperationCoordinator.Snapshot snap = ModelOperationCoordinator.get().snapshot();
        ModelDownloadManager.Status dl = ModelDownloadManager.get(context).statusFor(spec.id);
        JSONObject record = ModelVerifier.readRecord(context, spec);
        boolean installed = ModelVerifier.filesPresent(context, spec);
        boolean fresh = ModelVerifier.recordIsFresh(context, spec, record);

        String source = record == null ? "unknown" : record.optString("verificationSource", "unknown");
        String level;
        if (!installed) {
            boolean any = anyFileExists(context, spec);
            level = any ? "corrupt" : "unverified";
        } else if (fresh) {
            if ("official_download".equals(source)) level = "official_hash_verified";
            else if ("user_import".equals(source)) level = "official_hash_match_from_user_file";
            else level = "local_integrity_only";
        } else {
            level = "record_stale";
        }
        boolean authenticity = installed && fresh && "official_download".equals(source);

        boolean loaded = spec.id.equals(snap.loadedModelId)
                && (snap.state == ModelOperationState.READY
                || snap.state == ModelOperationState.GENERATING
                || snap.state == ModelOperationState.STOPPING);
        boolean active = spec.id.equals(snap.activeModelId) && snap.state != ModelOperationState.IDLE;
        boolean inUse = loaded || (active && snap.state.holdsNativeModel());

        out.put("modelId", spec.id);
        out.put("name", spec.name);
        out.put("shortName", spec.shortName);
        out.put("params", spec.params);
        out.put("quantization", spec.quantization);
        out.put("architecture", spec.architecture);
        out.put("license", spec.license);
        out.put("repo", spec.repo);
        out.put("revision", spec.revision);
        out.put("officialRepoUrl", spec.officialRepoUrl);
        out.put("description", spec.description);
        out.put("legacy", spec.legacyRoot);
        out.put("split", spec.isSplit());
        out.put("totalSize", spec.totalSize);
        out.put("contextLength", spec.contextLength);
        out.put("minFreeBytes", spec.minFreeBytes);
        out.put("supportsGpu", spec.supportsGpu);
        JSObject rec = new JSObject();
        rec.put("contextSize", spec.recContextSize);
        rec.put("threads", spec.recThreads);
        rec.put("maxTokens", spec.recMaxTokens);
        rec.put("gpuLayers", spec.recGpuLayers);
        out.put("recommended", rec);
        JSONArray useCases = new JSONArray();
        for (String uc : spec.useCases) useCases.put(uc);
        out.put("useCases", useCases);
        JSONArray files = new JSONArray();
        for (ModelRegistry.FileSpec f : spec.files) {
            JSObject item = new JSObject();
            item.put("name", f.name);
            item.put("size", f.size);
            item.put("sha256", f.sha256);
            files.put(item);
        }
        out.put("files", files);
        out.put("fileCount", spec.files.size());
        out.put("path", ModelRegistry.primaryFile(context, spec).getAbsolutePath());
        out.put("dir", ModelRegistry.modelDir(context, spec).getAbsolutePath());
        out.put("installed", installed);
        out.put("verified", installed && fresh);
        out.put("needsVerify", installed && !fresh);
        out.put("verificationSource", source);
        out.put("verificationLevel", level);
        out.put("authenticityProven", authenticity);
        out.put("expectedSha256", spec.primarySha256());
        out.put("actualSha256", record == null ? "" : record.optString("actualSha256", ""));
        out.put("actualSha256Fresh", false);
        out.put("verifiedAt", record == null ? 0 : record.optLong("verifiedAt", 0));
        out.put("recordFresh", fresh);
        out.put("downloadedBytes", dl.downloadedBytes);
        out.put("downloadState", dl.state);
        out.put("downloadSpeedBps", dl.speedBps);
        out.put("downloadEtaMs", dl.etaMs);
        out.put("downloadError", dl.error);
        out.put("queued", dl.queued);
        out.put("percent", spec.totalSize > 0
                ? (int) Math.min(100, Math.round(dl.downloadedBytes * 100.0 / spec.totalSize)) : 0);
        out.put("partBytes", dirSizeOfParts(context, spec));
        out.put("inUse", inUse);
        out.put("loaded", loaded);
        out.put("state", snap.state.name());
        out.put("stateLabel", snap.state.labelZh());
        out.put("operationActiveForModel", active);
        out.put("freeBytes", freeBytes(context));
        return out;
    }

    private static boolean anyFileExists(Context context, ModelRegistry.Spec spec) {
        for (ModelRegistry.FileSpec f : spec.files) {
            if (ModelRegistry.file(context, spec, f).exists()) return true;
        }
        return false;
    }

    private static long dirSizeOfParts(Context context, ModelRegistry.Spec spec) {
        long sum = 0;
        File dir = ModelRegistry.modelDir(context, spec);
        for (ModelRegistry.FileSpec f : spec.files) {
            File part = new File(dir, f.name + ".part");
            if (part.isFile()) sum += part.length();
        }
        return sum;
    }

    public static long freeBytes(Context context) {
        try {
            StatFs stat = new StatFs(ModelRegistry.rootDir(context).getAbsolutePath());
            return stat.getAvailableBytes();
        } catch (Exception e) {
            return -1;
        }
    }
}
