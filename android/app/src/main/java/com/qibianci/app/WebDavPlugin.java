package com.qibianci.app;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.Credentials;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;

/**
 * 原生 WebDAV 客户端插件：
 * - 基于 OkHttp3 完整支持 PROPFIND / MKCOL / COPY / PUT / GET / DELETE
 * - ZIP 备份直接与 Cache 目录流式读写，避免大 Base64 跨桥接 OOM
 * - 严禁将账号、密码、Authorization Header 写入任何日志或错误信息
 */
@CapacitorPlugin(name = "WebDav")
public class WebDavPlugin extends Plugin {

    private static final MediaType XML_MEDIA_TYPE = MediaType.parse("application/xml; charset=utf-8");
    private static final MediaType JSON_MEDIA_TYPE = MediaType.parse("application/json; charset=utf-8");
    private static final MediaType ZIP_MEDIA_TYPE = MediaType.parse("application/zip");
    private static final String PROPFIND_BODY =
            "<?xml version=\"1.0\" encoding=\"utf-8\"?>"
                    + "<d:propfind xmlns:d=\"DAV:\">"
                    + "<d:prop>"
                    + "<d:resourcetype/>"
                    + "<d:getcontentlength/>"
                    + "<d:getlastmodified/>"
                    + "</d:prop>"
                    + "</d:propfind>";

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final OkHttpClient client = new OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .writeTimeout(120, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(true)
            .build();

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void getNetworkStatus(PluginCall call) {
        JSObject ret = new JSObject();
        boolean connected = false;
        boolean isWifi = false;
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null) {
                Network network = cm.getActiveNetwork();
                if (network != null) {
                    NetworkCapabilities caps = cm.getNetworkCapabilities(network);
                    if (caps != null) {
                        connected = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
                        isWifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                                || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET);
                    }
                }
            }
        } catch (Exception ignored) {
            // 保持默认 false
        }
        ret.put("connected", connected);
        ret.put("isWifi", isWifi);
        call.resolve(ret);
    }

    @PluginMethod
    public void ensureDir(PluginCall call) {
        String baseUrl = call.getString("baseUrl", "");
        String remoteDir = call.getString("remoteDir", "");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        executor.execute(() -> {
            try {
                String auth = buildAuth(username, password);
                String finalUrl = ensureDirectoryInternal(baseUrl, remoteDir, auth);
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("url", finalUrl);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(friendlyError(e));
            }
        });
    }

    @PluginMethod
    public void testConnection(PluginCall call) {
        String baseUrl = call.getString("baseUrl", "");
        String remoteDir = call.getString("remoteDir", "");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        executor.execute(() -> {
            try {
                String auth = buildAuth(username, password);
                String normalizedBase = ensureTrailingSlash(requireValidUrl(baseUrl));
                // 1. 先探测根目录认证是否有效
                Request rootReq = new Request.Builder()
                        .url(normalizedBase)
                        .header("Authorization", auth)
                        .header("Depth", "0")
                        .method("PROPFIND", RequestBody.create(PROPFIND_BODY, XML_MEDIA_TYPE))
                        .build();
                try (Response resp = client.newCall(rootReq).execute()) {
                    if (!resp.isSuccessful() && resp.code() != 207) {
                        throw new IOException(httpErrorMessage(resp.code(), "连接根目录失败"));
                    }
                }
                // 2. 确保目标子目录存在并验证列目录权限
                String dirUrl = ensureDirectoryInternal(normalizedBase, remoteDir, auth);
                Request listReq = new Request.Builder()
                        .url(dirUrl)
                        .header("Authorization", auth)
                        .header("Depth", "1")
                        .method("PROPFIND", RequestBody.create(PROPFIND_BODY, XML_MEDIA_TYPE))
                        .build();
                try (Response resp = client.newCall(listReq).execute()) {
                    if (!resp.isSuccessful() && resp.code() != 207) {
                        throw new IOException(httpErrorMessage(resp.code(), "读取备份目录失败"));
                    }
                }
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("dirUrl", dirUrl);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(friendlyError(e));
            }
        });
    }

    @PluginMethod
    public void listFiles(PluginCall call) {
        String baseUrl = call.getString("baseUrl", "");
        String remoteDir = call.getString("remoteDir", "");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        executor.execute(() -> {
            try {
                String auth = buildAuth(username, password);
                String dirUrl = ensureDirectoryInternal(baseUrl, remoteDir, auth);
                Request req = new Request.Builder()
                        .url(dirUrl)
                        .header("Authorization", auth)
                        .header("Depth", "1")
                        .method("PROPFIND", RequestBody.create(PROPFIND_BODY, XML_MEDIA_TYPE))
                        .build();
                try (Response resp = client.newCall(req).execute()) {
                    if (!resp.isSuccessful() && resp.code() != 207) {
                        throw new IOException(httpErrorMessage(resp.code(), "列出云端备份失败"));
                    }
                    String xml = resp.body() != null ? resp.body().string() : "";
                    JSObject ret = new JSObject();
                    ret.put("status", resp.code());
                    ret.put("xml", xml);
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject(friendlyError(e));
            }
        });
    }

    @PluginMethod
    public void uploadText(PluginCall call) {
        String url = call.getString("url", "");
        String text = call.getString("text", "");
        String contentType = call.getString("contentType", "application/json; charset=utf-8");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        executor.execute(() -> {
            try {
                String auth = buildAuth(username, password);
                String validUrl = requireValidUrl(url);
                MediaType mt = MediaType.parse(contentType);
                if (mt == null) mt = JSON_MEDIA_TYPE;
                RequestBody body = RequestBody.create(text.getBytes(StandardCharsets.UTF_8), mt);
                Request req = new Request.Builder()
                        .url(validUrl)
                        .header("Authorization", auth)
                        .put(body)
                        .build();
                try (Response resp = client.newCall(req).execute()) {
                    if (!resp.isSuccessful()) {
                        throw new IOException(httpErrorMessage(resp.code(), "上传索引失败"));
                    }
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    ret.put("status", resp.code());
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject(friendlyError(e));
            }
        });
    }

    @PluginMethod
    public void downloadText(PluginCall call) {
        String url = call.getString("url", "");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        executor.execute(() -> {
            try {
                String auth = buildAuth(username, password);
                String validUrl = requireValidUrl(url);
                Request req = new Request.Builder()
                        .url(validUrl)
                        .header("Authorization", auth)
                        .get()
                        .build();
                try (Response resp = client.newCall(req).execute()) {
                    if (resp.code() == 404) {
                        JSObject ret = new JSObject();
                        ret.put("exists", false);
                        ret.put("status", 404);
                        ret.put("text", "");
                        call.resolve(ret);
                        return;
                    }
                    if (!resp.isSuccessful()) {
                        throw new IOException(httpErrorMessage(resp.code(), "读取索引失败"));
                    }
                    String text = resp.body() != null ? resp.body().string() : "";
                    JSObject ret = new JSObject();
                    ret.put("exists", true);
                    ret.put("status", resp.code());
                    ret.put("text", text);
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject(friendlyError(e));
            }
        });
    }

    @PluginMethod
    public void uploadCacheFile(PluginCall call) {
        String url = call.getString("url", "");
        String cachePath = call.getString("cachePath", "");
        String contentType = call.getString("contentType", "application/zip");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        executor.execute(() -> {
            try {
                String auth = buildAuth(username, password);
                String validUrl = requireValidUrl(url);
                File src = resolveSafeCacheFile(cachePath);
                if (!src.exists() || !src.isFile()) {
                    throw new IOException("本地临时备份文件不存在");
                }
                MediaType mt = MediaType.parse(contentType);
                if (mt == null) mt = ZIP_MEDIA_TYPE;
                RequestBody body = RequestBody.create(src, mt);
                Request req = new Request.Builder()
                        .url(validUrl)
                        .header("Authorization", auth)
                        .put(body)
                        .build();
                try (Response resp = client.newCall(req).execute()) {
                    if (!resp.isSuccessful()) {
                        throw new IOException(httpErrorMessage(resp.code(), "上传备份包失败"));
                    }
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    ret.put("status", resp.code());
                    ret.put("size", src.length());
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject(friendlyError(e));
            }
        });
    }

    @PluginMethod
    public void downloadToCacheFile(PluginCall call) {
        String url = call.getString("url", "");
        String cachePath = call.getString("cachePath", "");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        executor.execute(() -> {
            File tmp = null;
            try {
                String auth = buildAuth(username, password);
                String validUrl = requireValidUrl(url);
                File dest = resolveSafeCacheFile(cachePath);
                File parent = dest.getParentFile();
                if (parent != null && !parent.exists() && !parent.mkdirs()) {
                    throw new IOException("创建本地缓存目录失败");
                }
                tmp = new File(parent, dest.getName() + ".part");
                if (tmp.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmp.delete();
                }

                Request req = new Request.Builder()
                        .url(validUrl)
                        .header("Authorization", auth)
                        .get()
                        .build();
                long total = 0;
                int status;
                try (Response resp = client.newCall(req).execute()) {
                    status = resp.code();
                    if (!resp.isSuccessful()) {
                        throw new IOException(httpErrorMessage(status, "下载备份包失败"));
                    }
                    ResponseBody body = resp.body();
                    if (body == null) {
                        throw new IOException("云端返回的备份包为空");
                    }
                    try (InputStream in = body.byteStream();
                         FileOutputStream out = new FileOutputStream(tmp)) {
                        byte[] buf = new byte[16 * 1024];
                        int n;
                        while ((n = in.read(buf)) >= 0) {
                            if (n > 0) {
                                out.write(buf, 0, n);
                                total += n;
                            }
                        }
                        out.flush();
                    }
                }
                if (dest.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    dest.delete();
                }
                if (!tmp.renameTo(dest)) {
                    throw new IOException("写入本地临时备份文件失败");
                }
                tmp = null;
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("status", status);
                ret.put("size", total);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(friendlyError(e));
            } finally {
                if (tmp != null && tmp.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmp.delete();
                }
            }
        });
    }

    @PluginMethod
    public void deleteFile(PluginCall call) {
        String url = call.getString("url", "");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        executor.execute(() -> {
            try {
                String auth = buildAuth(username, password);
                String validUrl = requireValidUrl(url);
                Request req = new Request.Builder()
                        .url(validUrl)
                        .header("Authorization", auth)
                        .delete()
                        .build();
                try (Response resp = client.newCall(req).execute()) {
                    int code = resp.code();
                    if (!resp.isSuccessful() && code != 404) {
                        throw new IOException(httpErrorMessage(code, "删除云端文件失败"));
                    }
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    ret.put("status", code);
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject(friendlyError(e));
            }
        });
    }

    @PluginMethod
    public void copyFile(PluginCall call) {
        String sourceUrl = call.getString("sourceUrl", "");
        String destUrl = call.getString("destUrl", "");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        executor.execute(() -> {
            try {
                String auth = buildAuth(username, password);
                String src = requireValidUrl(sourceUrl);
                String dst = requireValidUrl(destUrl);
                Request req = new Request.Builder()
                        .url(src)
                        .header("Authorization", auth)
                        .header("Destination", dst)
                        .header("Overwrite", "T")
                        .method("COPY", null)
                        .build();
                try (Response resp = client.newCall(req).execute()) {
                    int code = resp.code();
                    JSObject ret = new JSObject();
                    ret.put("ok", resp.isSuccessful());
                    ret.put("status", code);
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject(friendlyError(e));
            }
        });
    }

    private String ensureDirectoryInternal(String baseUrl, String remoteDir, String auth) throws IOException {
        String current = ensureTrailingSlash(requireValidUrl(baseUrl));
        String cleaned = remoteDir == null ? "" : remoteDir.trim().replace('\\', '/');
        if (cleaned.isEmpty()) return current;

        String[] parts = cleaned.split("/");
        for (String rawPart : parts) {
            String part = rawPart.trim();
            if (part.isEmpty() || ".".equals(part) || "..".equals(part)) continue;
            current = ensureTrailingSlash(current + part);
            Request mkcol = new Request.Builder()
                    .url(current)
                    .header("Authorization", auth)
                    .method("MKCOL", null)
                    .build();
            try (Response resp = client.newCall(mkcol).execute()) {
                int code = resp.code();
                // 200/201/204: 创建成功；405: 目录已存在；301/302: 重定向
                if (resp.isSuccessful() || code == 405 || code == 301 || code == 302) {
                    continue;
                }
                throw new IOException(httpErrorMessage(code, "创建备份目录失败"));
            }
        }
        return current;
    }

    private File resolveSafeCacheFile(String relPath) throws IOException {
        if (relPath == null || relPath.trim().isEmpty()) {
            throw new IOException("缓存路径为空");
        }
        File cacheRoot = getContext().getCacheDir().getCanonicalFile();
        String clean = relPath.trim().replace('\\', '/');
        while (clean.startsWith("/")) clean = clean.substring(1);
        File target = new File(cacheRoot, clean).getCanonicalFile();
        String rootPrefix = cacheRoot.getPath() + File.separator;
        if (!target.getPath().startsWith(rootPrefix)) {
            throw new IOException("非法的缓存路径");
        }
        return target;
    }

    private String buildAuth(String username, String password) throws IOException {
        if (username == null || username.trim().isEmpty() || password == null || password.isEmpty()) {
            throw new IOException("请先填写网盘账号和应用专用密码");
        }
        return Credentials.basic(username.trim(), password, StandardCharsets.UTF_8);
    }

    private String requireValidUrl(String url) throws IOException {
        String trimmed = url == null ? "" : url.trim();
        if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
            throw new IOException("WebDAV 地址必须以 https:// 或 http:// 开头");
        }
        return trimmed;
    }

    private String ensureTrailingSlash(String url) {
        return url.endsWith("/") ? url : url + "/";
    }

    private String httpErrorMessage(int code, String action) {
        if (code == 401) {
            return "认证失败（401）：坚果云请使用「第三方应用管理」生成的应用专用密码，不要填登录密码";
        }
        if (code == 403) {
            return "无权限访问（403）：请检查账号权限或备份目录名";
        }
        if (code == 404) {
            return "地址或文件不存在（404）：请检查 WebDAV 服务器地址";
        }
        if (code == 507) {
            return "云端空间或月流量不足（507）";
        }
        return action + "（HTTP " + code + "）";
    }

    private String friendlyError(Exception e) {
        if (e instanceof SocketTimeoutException) {
            return "连接超时，请检查网络后重试";
        }
        if (e instanceof UnknownHostException) {
            return "无法解析服务器地址，请检查网络或 WebDAV URL";
        }
        String msg = e.getMessage();
        return (msg == null || msg.trim().isEmpty()) ? "WebDAV 请求失败" : msg.trim();
    }
}
