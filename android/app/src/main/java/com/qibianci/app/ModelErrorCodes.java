package com.qibianci.app;

/**
 * Java / C++ / JS 共用的错误码。
 *
 * 约定：
 * - 原生层只返回稳定的整数码（见 NATIVE_*），由 {@link #fromNative(int)} 统一映射为字符串。
 * - Java 与 JS 都使用这里的字符串码，禁止各自定义含义不同的值。
 * - 旧 R10 的错误码保留为别名，仅用于兼容旧前端，不新增语义。
 */
public final class ModelErrorCodes {
    private ModelErrorCodes() {}

    // ---------- 通用 ----------
    public static final String OK = "OK";
    public static final String CANCELLED = "CANCELLED";
    public static final String BUSY = "BUSY";
    public static final String INVALID_STATE = "INVALID_STATE";
    public static final String INTERNAL = "INTERNAL";
    public static final String NOT_SUPPORTED = "NOT_SUPPORTED";

    // ---------- 模型文件 ----------
    public static final String MODEL_NOT_FOUND = "MODEL_NOT_FOUND";
    public static final String MODEL_PATH_INVALID = "MODEL_PATH_INVALID";
    public static final String MODEL_SIZE_MISMATCH = "MODEL_SIZE_MISMATCH";
    public static final String MODEL_HASH_MISMATCH = "MODEL_HASH_MISMATCH";
    public static final String MODEL_NOT_VERIFIED = "MODEL_NOT_VERIFIED";
    public static final String MODEL_IN_USE = "MODEL_IN_USE";
    public static final String MODEL_LOAD_FAILED = "MODEL_LOAD_FAILED";
    public static final String MODEL_UNLOAD_FAILED = "MODEL_UNLOAD_FAILED";
    public static final String MODEL_DELETE_FAILED = "MODEL_DELETE_FAILED";
    public static final String MODEL_IMPORT_FAILED = "MODEL_IMPORT_FAILED";
    public static final String MODEL_VERIFY_FAILED = "MODEL_VERIFY_FAILED";
    public static final String MODEL_CORRUPT = "MODEL_CORRUPT";
    public static final String MODEL_LOW_MEMORY = "MODEL_LOW_MEMORY";
    public static final String MODEL_NOT_LOADED = "MODEL_NOT_LOADED";
    public static final String MODEL_UNKNOWN_ID = "MODEL_UNKNOWN_ID";
    public static final String MODEL_SPLIT_IMPORT_UNSUPPORTED = "MODEL_SPLIT_IMPORT_UNSUPPORTED";

    // ---------- 生成 ----------
    public static final String GEN_BUSY = "GEN_BUSY";
    public static final String GEN_PROMPT_EMPTY = "GEN_PROMPT_EMPTY";
    public static final String GEN_PROMPT_TOO_LONG = "GEN_PROMPT_TOO_LONG";
    public static final String GEN_TOKENIZE_FAILED = "GEN_TOKENIZE_FAILED";
    public static final String GEN_DECODE_FAILED = "GEN_DECODE_FAILED";
    public static final String GEN_FAILED = "GEN_FAILED";
    public static final String GEN_CANCELLED = "GEN_CANCELLED";
    public static final String GEN_TIMEOUT = "GEN_TIMEOUT";

    // ---------- R11.2.2 细分错误 ----------
    public static final String OUT_OF_MEMORY = "OUT_OF_MEMORY";
    public static final String VULKAN_INIT_FAILED = "VULKAN_INIT_FAILED";
    public static final String VULKAN_DEVICE_FAILED = "VULKAN_DEVICE_FAILED";
    public static final String VULKAN_BUFFER_FAILED = "VULKAN_BUFFER_FAILED";
    public static final String GPU_OFFLOAD_FAILED = "GPU_OFFLOAD_FAILED";
    public static final String PREFILL_DECODE_FAILED = "PREFILL_DECODE_FAILED";
    public static final String GENERATION_DECODE_FAILED = "GENERATION_DECODE_FAILED";
    public static final String SAMPLER_INIT_FAILED = "SAMPLER_INIT_FAILED";
    public static final String JNI_EXCEPTION = "JNI_EXCEPTION";
    public static final String INVALID_ARGUMENT = "INVALID_ARGUMENT";
    public static final String INTERNAL_UNKNOWN = "INTERNAL_UNKNOWN";

    // ---------- 下载 / 导入 ----------
    public static final String DL_BUSY = "DL_BUSY";
    public static final String DL_NOT_DOWNLOADING = "DL_NOT_DOWNLOADING";
    public static final String DL_NO_SPACE = "DL_NO_SPACE";
    public static final String DL_NETWORK = "DL_NETWORK";
    public static final String DL_HTTP = "DL_HTTP";
    public static final String DL_RANGE_INVALID = "DL_RANGE_INVALID";
    public static final String DL_SIZE_MISMATCH = "DL_SIZE_MISMATCH";
    public static final String DL_HASH_MISMATCH = "DL_HASH_MISMATCH";
    public static final String DL_IO_ERROR = "DL_IO_ERROR";
    public static final String DL_SERVER_CHANGED = "DL_SERVER_CHANGED";

    // ---------- 旧 R10 别名（兼容旧前端，不新增语义） ----------
    public static final String LEGACY_MODEL_PATH_EMPTY = MODEL_PATH_INVALID;
    public static final String LEGACY_NOT_DOWNLOADING = DL_NOT_DOWNLOADING;
    public static final String LEGACY_NO_SPACE = DL_NO_SPACE;
    public static final String LEGACY_VERIFY_FAILED = MODEL_VERIFY_FAILED;
    public static final String LEGACY_IMPORT_FAILED = MODEL_IMPORT_FAILED;
    public static final String LEGACY_PROMPT_TOO_LONG = GEN_PROMPT_TOO_LONG;

    // ---------- 原生整数码（C++ 侧同值） ----------
    public static final int NATIVE_OK = 0;
    public static final int NATIVE_INTERNAL = -1;
    public static final int NATIVE_MODEL_NOT_FOUND = -2;
    public static final int NATIVE_MODEL_LOAD_FAILED = -3;
    public static final int NATIVE_CONTEXT_INIT_FAILED = -4;
    public static final int NATIVE_PROMPT_EMPTY = -5;
    public static final int NATIVE_TOKENIZE_FAILED = -6;
    public static final int NATIVE_PROMPT_TOO_LONG = -7;
    public static final int NATIVE_PROMPT_DECODE_FAILED = -8;
    public static final int NATIVE_DECODE_FAILED = -9;
    public static final int NATIVE_CANCELLED = -10;
    public static final int NATIVE_NOT_LOADED = -11;
    public static final int NATIVE_BUSY = -12;
    public static final int NATIVE_OUT_OF_MEMORY = -13;
    public static final int NATIVE_VULKAN_INIT_FAILED = -14;
    public static final int NATIVE_GPU_OFFLOAD_FAILED = -15;
    public static final int NATIVE_SAMPLER_INIT_FAILED = -16;
    public static final int NATIVE_JNI_EXCEPTION = -17;
    public static final int NATIVE_INVALID_ARGUMENT = -18;
    public static final int NATIVE_INTERNAL_UNKNOWN = -19;

    public static boolean isOk(int nativeCode) {
        return nativeCode == NATIVE_OK;
    }

    public static String fromNative(int nativeCode) {
        switch (nativeCode) {
            case NATIVE_OK:
                return OK;
            case NATIVE_CANCELLED:
                return GEN_CANCELLED;
            case NATIVE_MODEL_NOT_FOUND:
                return MODEL_NOT_FOUND;
            case NATIVE_MODEL_LOAD_FAILED:
                return MODEL_LOAD_FAILED;
            case NATIVE_CONTEXT_INIT_FAILED:
                return MODEL_LOAD_FAILED;
            case NATIVE_PROMPT_EMPTY:
                return GEN_PROMPT_EMPTY;
            case NATIVE_TOKENIZE_FAILED:
                return GEN_TOKENIZE_FAILED;
            case NATIVE_PROMPT_TOO_LONG:
                return GEN_PROMPT_TOO_LONG;
            case NATIVE_PROMPT_DECODE_FAILED:
                return PREFILL_DECODE_FAILED;
            case NATIVE_DECODE_FAILED:
                return GENERATION_DECODE_FAILED;
            case NATIVE_NOT_LOADED:
                return MODEL_NOT_LOADED;
            case NATIVE_BUSY:
                return GEN_BUSY;
            case NATIVE_OUT_OF_MEMORY:
                return OUT_OF_MEMORY;
            case NATIVE_VULKAN_INIT_FAILED:
                return VULKAN_INIT_FAILED;
            case NATIVE_GPU_OFFLOAD_FAILED:
                return GPU_OFFLOAD_FAILED;
            case NATIVE_SAMPLER_INIT_FAILED:
                return SAMPLER_INIT_FAILED;
            case NATIVE_JNI_EXCEPTION:
                return JNI_EXCEPTION;
            case NATIVE_INVALID_ARGUMENT:
                return INVALID_ARGUMENT;
            case NATIVE_INTERNAL_UNKNOWN:
                return INTERNAL_UNKNOWN;
            case NATIVE_INTERNAL:
            default:
                return INTERNAL;
        }
    }

    /** 原生错误码对应的中文提示，避免 Java/JS 两处文案不一致。 */
    public static String messageZh(String code) {
        if (code == null) return "未知错误";
        switch (code) {
            case OK: return "成功";
            case CANCELLED: return "已取消";
            case BUSY: return "模型正忙，请稍后再试";
            case INVALID_STATE: return "当前状态不允许该操作";
            case NOT_SUPPORTED: return "当前环境不支持该功能";
            case MODEL_NOT_FOUND: return "模型文件不存在";
            case MODEL_PATH_INVALID: return "模型路径不合法";
            case MODEL_SIZE_MISMATCH: return "模型文件大小不匹配";
            case MODEL_HASH_MISMATCH: return "模型 SHA-256 校验失败";
            case MODEL_NOT_VERIFIED: return "模型尚未通过完整性校验";
            case MODEL_IN_USE: return "模型正在使用，请先停止生成并卸载";
            case MODEL_LOAD_FAILED: return "模型加载失败";
            case MODEL_UNLOAD_FAILED: return "模型卸载失败";
            case MODEL_DELETE_FAILED: return "模型删除失败";
            case MODEL_IMPORT_FAILED: return "模型导入失败";
            case MODEL_VERIFY_FAILED: return "模型校验失败";
            case MODEL_CORRUPT: return "模型文件损坏";
            case MODEL_LOW_MEMORY: return "可用内存不足";
            case MODEL_NOT_LOADED: return "尚未加载模型";
            case MODEL_UNKNOWN_ID: return "未知模型";
            case MODEL_SPLIT_IMPORT_UNSUPPORTED: return "该模型由多个文件组成，请使用下载功能";
            case GEN_BUSY: return "已有生成任务";
            case GEN_PROMPT_EMPTY: return "提问内容为空";
            case GEN_PROMPT_TOO_LONG: return "上下文超出限制，请新建对话或缩短输入";
            case GEN_TOKENIZE_FAILED: return "提示词分词失败";
            case GEN_DECODE_FAILED: return "推理解码失败";
            case GEN_FAILED: return "生成失败";
            case GEN_CANCELLED: return "已停止生成";
            case GEN_TIMEOUT: return "生成超时";
            case OUT_OF_MEMORY: return "内存不足";
            case VULKAN_INIT_FAILED: return "Vulkan 初始化失败";
            case VULKAN_DEVICE_FAILED: return "Vulkan 设备不可用";
            case VULKAN_BUFFER_FAILED: return "Vulkan 缓冲区分配失败";
            case GPU_OFFLOAD_FAILED: return "GPU 卸载失败";
            case PREFILL_DECODE_FAILED: return "Prompt 预处理解码失败";
            case GENERATION_DECODE_FAILED: return "生成阶段解码失败";
            case SAMPLER_INIT_FAILED: return "采样器初始化失败";
            case JNI_EXCEPTION: return "原生层异常";
            case INVALID_ARGUMENT: return "参数不合法";
            case INTERNAL_UNKNOWN: return "未知原生错误";
            case DL_BUSY: return "已有下载任务";
            case DL_NOT_DOWNLOADING: return "当前没有下载任务";
            case DL_NO_SPACE: return "存储空间不足";
            case DL_NETWORK: return "网络连接失败";
            case DL_HTTP: return "下载服务器返回异常";
            case DL_RANGE_INVALID: return "服务器断点续传信息不匹配";
            case DL_SIZE_MISMATCH: return "下载文件大小不匹配";
            case DL_HASH_MISMATCH: return "下载文件 SHA-256 校验失败";
            case DL_IO_ERROR: return "读写模型文件失败";
            case DL_SERVER_CHANGED: return "服务器上的模型文件已变化，请重新下载";
            case INTERNAL:
            default:
                return "内部错误";
        }
    }
}
