#include <jni.h>
#include <android/log.h>
#include <llama.h>
#include "ggml-backend.h"
#include "gguf.h"

#ifdef QIBIANCI_VULKAN_ENABLED
#include <vulkan/vulkan.h>
#endif

#include <atomic>
#include <chrono>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <deque>
#include <dlfcn.h>
#include <exception>
#include <mutex>
#include <new>
#include <string>
#include <sys/stat.h>
#include <vector>

#define TAG "QibianciLlama"

// ---------------- 诊断日志环形缓冲（供 APP 内日志中心导出） ----------------
struct NativeLogLine {
    long seq;
    int64_t ms;
    int level;  // 2=DEBUG 3=INFO 4=WARN 5=ERROR 6=FATAL
    std::string tag;
    std::string msg;
};

static std::mutex g_log_mutex;
static std::deque<NativeLogLine> g_log_lines;
static long g_log_seq = 0;
static const size_t kMaxNativeLogs = 500;

static void native_log(int level, const char * fmt, ...) {
    char buf[1024];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    __android_log_print(level == 2 ? ANDROID_LOG_DEBUG
                        : level == 3 ? ANDROID_LOG_INFO
                        : level == 4 ? ANDROID_LOG_WARN
                        : level == 5 ? ANDROID_LOG_ERROR
                                     : ANDROID_LOG_FATAL,
                        TAG, "%s", buf);
    std::lock_guard<std::mutex> lock(g_log_mutex);
    g_log_seq += 1;
    NativeLogLine line;
    line.seq = g_log_seq;
    line.ms = 0;
    {
        using namespace std::chrono;
        line.ms = (int64_t) duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count();
    }
    line.level = level;
    line.tag = TAG;
    line.msg = buf;
    g_log_lines.push_back(std::move(line));
    while (g_log_lines.size() > kMaxNativeLogs) g_log_lines.pop_front();
}

#define LOGD(...) native_log(2, __VA_ARGS__)
#define LOGI(...) native_log(3, __VA_ARGS__)
#define LOGW(...) native_log(4, __VA_ARGS__)
#define LOGE(...) native_log(5, __VA_ARGS__)

// 与 Java ModelErrorCodes.NATIVE_* 保持一致，禁止单方面改值。
enum NativeCode {
    N_OK = 0,
    N_INTERNAL = -1,
    N_MODEL_NOT_FOUND = -2,
    N_MODEL_LOAD_FAILED = -3,
    N_CONTEXT_INIT_FAILED = -4,
    N_PROMPT_EMPTY = -5,
    N_TOKENIZE_FAILED = -6,
    N_PROMPT_TOO_LONG = -7,
    N_PROMPT_DECODE_FAILED = -8,
    N_DECODE_FAILED = -9,
    N_CANCELLED = -10,
    N_NOT_LOADED = -11,
    N_BUSY = -12,
    N_OUT_OF_MEMORY = -13,
    N_VULKAN_INIT_FAILED = -14,
    N_GPU_OFFLOAD_FAILED = -15,
    N_SAMPLER_INIT_FAILED = -16,
    N_JNI_EXCEPTION = -17,
    N_INVALID_ARGUMENT = -18,
    N_INTERNAL_UNKNOWN = -19,
};

static llama_model * g_model = nullptr;
static llama_context * g_context = nullptr;
static const llama_vocab * g_vocab = nullptr;
static llama_sampler * g_sampler = nullptr;
static int g_n_ctx = 2048;
static int g_n_past = 0;
static int g_max_tokens = 256;
static int g_generated = 0;
static int g_prompt_tokens = 0;
static long g_prefill_ms = 0;
static long g_eval_ms = 0;
static long g_load_ms = 0;
static std::atomic<bool> g_active(false);
static std::atomic<bool> g_backend_ready(false);
static std::mutex g_backend_mutex;
static std::atomic<bool> g_load_in_progress(false);
static std::atomic<bool> g_cancel(false);
static std::atomic<int> g_last_error(N_OK);

// R11.2：真实 GPU 状态，供 JNI 原样上报，禁止 UI 猜测。
static int g_requested_gpu_layers = 0;
static int g_effective_gpu_layers = 0;
static int g_model_layers = 0;
static bool g_gpu_fallback = false;
static bool g_gpu_decode_failed = false;
static std::string g_gpu_fallback_reason;
static std::string g_gpu_device_name;
static std::string g_gpu_device_description;

// R11.2.2：显式设备列表。CPU 模式只传 CPU 设备，避免 Vulkan 设备初始化失败拖垮 CPU 推理。
static ggml_backend_dev_t g_cpu_device = nullptr;
static ggml_backend_dev_t g_gpu_device = nullptr;
static int g_n_batch = 512;
static int g_threads = 4;
static std::string g_last_stage;
static std::string g_last_error_detail;
static std::mutex g_detail_mutex;

static int set_error_at(const char * stage, int code, const std::string & detail) {
    g_last_error.store(code);
    std::lock_guard<std::mutex> lock(g_detail_mutex);
    g_last_stage = stage == nullptr ? "" : stage;
    g_last_error_detail = detail;
    return code;
}

static long now_ms() {
    using namespace std::chrono;
    return (long) duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count();
}

static int set_error(int code) {
    g_last_error.store(code);
    return code;
}

/** 后端初始化只执行一次；多线程调用时用互斥锁保护，避免并发初始化 ggml/Vulkan。 */
static void ensure_backend() {
    if (g_backend_ready.load()) return;
    std::lock_guard<std::mutex> lock(g_backend_mutex);
    if (!g_backend_ready.load()) {
        llama_backend_init();
        g_backend_ready.store(true);
    }
}

static uint64_t file_size_bytes(const std::string & path) {
    struct stat st{};
    if (stat(path.c_str(), &st) != 0) return 0;
    return (uint64_t) st.st_size;
}

/** 从 GGUF 头部读取真实层数，用于 GPU offload 前估算显存需求；失败返回 0。 */
static int read_model_layers(const std::string & path) {
    gguf_init_params params;
    params.no_alloc = true;
    params.ctx = nullptr;
    gguf_context * g = gguf_init_from_file(path.c_str(), params);
    if (!g) return 0;
    int layers = 0;
    const int64_t id = gguf_find_key(g, "llama.block_count");
    if (id >= 0) {
        switch (gguf_get_kv_type(g, id)) {
            case GGUF_TYPE_UINT32: layers = (int) gguf_get_val_u32(g, id); break;
            case GGUF_TYPE_INT32: layers = (int) gguf_get_val_i32(g, id); break;
            case GGUF_TYPE_UINT64: layers = (int) gguf_get_val_u64(g, id); break;
            case GGUF_TYPE_INT64: layers = (int) gguf_get_val_i64(g, id); break;
            default: break;
        }
    }
    gguf_free(g);
    return layers > 0 ? layers : 0;
}

struct GpuMemory {
    bool found = false;
    uint64_t free_bytes = 0;
    uint64_t total_bytes = 0;
};

/** 读取 ggml 枚举到的 GPU 设备真实显存余量（IGPU 为共享内存）。 */
static GpuMemory query_gpu_memory() {
    GpuMemory mem;
    size_t count = ggml_backend_dev_count();
    for (size_t i = 0; i < count; ++i) {
        ggml_backend_dev_t dev = ggml_backend_dev_get(i);
        if (!dev) continue;
        ggml_backend_dev_props props{};
        ggml_backend_dev_get_props(dev, &props);
        if (props.type == GGML_BACKEND_DEVICE_TYPE_GPU || props.type == GGML_BACKEND_DEVICE_TYPE_IGPU) {
            mem.found = true;
            mem.free_bytes = props.memory_free;
            mem.total_bytes = props.memory_total;
            break;
        }
    }
    return mem;
}

/**
 * 释放顺序固定：sampler -> context -> model -> vocab。
 * 只允许在 nativeExecutor 单线程内调用（Java 侧已串行化），避免并发释放。
 */
static void release_model() {
    g_active = false;
    g_cancel.store(true);
    if (g_sampler) {
        llama_sampler_free(g_sampler);
        g_sampler = nullptr;
    }
    if (g_context) {
        llama_free(g_context);
        g_context = nullptr;
    }
    if (g_model) {
        llama_model_free(g_model);
        g_model = nullptr;
    }
    g_vocab = nullptr;
    g_n_past = 0;
    g_generated = 0;
    g_prompt_tokens = 0;
    g_prefill_ms = 0;
    g_eval_ms = 0;
    g_effective_gpu_layers = 0;
    g_model_layers = 0;
    g_gpu_fallback = false;
    g_gpu_decode_failed = false;
    g_gpu_fallback_reason.clear();
}

static std::string json_escape(const std::string & in) {
    std::string out;
    out.reserve(in.size() + 8);
    for (char c : in) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default: out += c;
        }
    }
    return out;
}

static const char * device_type_name(enum ggml_backend_dev_type type) {
    switch (type) {
        case GGML_BACKEND_DEVICE_TYPE_CPU: return "CPU";
        case GGML_BACKEND_DEVICE_TYPE_GPU: return "GPU";
        case GGML_BACKEND_DEVICE_TYPE_IGPU: return "IGPU";
        case GGML_BACKEND_DEVICE_TYPE_ACCEL: return "ACCEL";
        case GGML_BACKEND_DEVICE_TYPE_META: return "META";
        default: return "UNKNOWN";
    }
}

/**
 * 后端/设备 JSON。所有字段都来自 ggml 运行时枚举结果，
 * 编译进 Vulkan 不等于设备可用，必须同时看 gpuDeviceFound。
 */
static std::string backend_info_json() {
    ensure_backend();
    bool vulkan_compiled = false;
#ifdef QIBIANCI_VULKAN_ENABLED
    vulkan_compiled = true;
#endif
    bool gpu_offload = llama_supports_gpu_offload();
    bool gpu_device_found = false;
    std::string first_gpu_name;
    std::string first_gpu_desc;
    std::string devices = "[";
    size_t count = ggml_backend_dev_count();
    for (size_t i = 0; i < count; ++i) {
        ggml_backend_dev_t dev = ggml_backend_dev_get(i);
        if (!dev) continue;
        ggml_backend_dev_props props{};
        ggml_backend_dev_get_props(dev, &props);
        ggml_backend_reg_t reg = ggml_backend_dev_backend_reg(dev);
        std::string backend = reg ? (ggml_backend_reg_name(reg) ? ggml_backend_reg_name(reg) : "") : "";
        std::string name = props.name ? props.name : (ggml_backend_dev_name(dev) ? ggml_backend_dev_name(dev) : "");
        std::string desc = props.description ? props.description : "";
        if (props.type == GGML_BACKEND_DEVICE_TYPE_CPU) {
            g_cpu_device = dev;
        }
        if (props.type == GGML_BACKEND_DEVICE_TYPE_GPU || props.type == GGML_BACKEND_DEVICE_TYPE_IGPU) {
            gpu_device_found = true;
            // 优先选择独显，其次 IGPU（Adreno 属于 IGPU）。
            if (!g_gpu_device || props.type == GGML_BACKEND_DEVICE_TYPE_GPU) {
                g_gpu_device = dev;
            }
            if (first_gpu_name.empty()) {
                first_gpu_name = name;
                first_gpu_desc = desc;
            }
        }
        if (i > 0) devices += ",";
        devices += "{\"name\":\"";
        devices += json_escape(name);
        devices += "\",\"description\":\"";
        devices += json_escape(desc);
        devices += "\",\"type\":\"";
        devices += device_type_name(props.type);
        devices += "\",\"backend\":\"";
        devices += json_escape(backend);
        devices += "\",\"memoryFree\":";
        devices += std::to_string((unsigned long long) props.memory_free);
        devices += ",\"memoryTotal\":";
        devices += std::to_string((unsigned long long) props.memory_total);
        devices += "}";
    }
    devices += "]";
    if (!first_gpu_name.empty()) {
        g_gpu_device_name = first_gpu_name;
        g_gpu_device_description = first_gpu_desc;
    }

    unsigned int vulkan_api = 0;
#ifdef QIBIANCI_VULKAN_ENABLED
    // 用 dlopen/dlsym 探测，避免直接依赖 1.1 才导出的符号导致整个 .so 加载失败。
    {
        void * loader = dlopen("libvulkan.so", RTLD_NOW | RTLD_LOCAL);
        if (loader) {
            typedef VkResult (*pfn_enumerate_version)(uint32_t *);
            auto fn = reinterpret_cast<pfn_enumerate_version>(dlsym(loader, "vkEnumerateInstanceVersion"));
            uint32_t version = VK_API_VERSION_1_0;
            if (fn && fn(&version) == VK_SUCCESS) {
                vulkan_api = version;
            } else {
                vulkan_api = VK_API_VERSION_1_0;
            }
            dlclose(loader);
        }
    }
#endif

    unsigned int ver_major = 0;
    unsigned int ver_minor = 0;
    unsigned int ver_patch = 0;
#ifdef QIBIANCI_VULKAN_ENABLED
    ver_major = VK_VERSION_MAJOR(vulkan_api);
    ver_minor = VK_VERSION_MINOR(vulkan_api);
    ver_patch = VK_VERSION_PATCH(vulkan_api);
#endif
    std::string out = "{\"vulkanCompiled\":";
    out += vulkan_compiled ? "true" : "false";
    out += ",\"vulkanApiVersion\":\"";
    out += std::to_string(ver_major) + "." + std::to_string(ver_minor) + "." + std::to_string(ver_patch);
    out += "\",\"gpuOffloadSupported\":";
    out += gpu_offload ? "true" : "false";
    out += ",\"gpuDeviceFound\":";
    out += gpu_device_found ? "true" : "false";
    out += ",\"gpuDevice\":\"";
    out += json_escape(first_gpu_name);
    out += "\",\"gpuDeviceDescription\":\"";
    out += json_escape(first_gpu_desc);
    out += "\",\"loadedGpuLayers\":";
    out += std::to_string(g_effective_gpu_layers);
    out += ",\"requestedGpuLayers\":";
    out += std::to_string(g_requested_gpu_layers);
    out += ",\"modelLayers\":";
    out += std::to_string(g_model_layers);
    out += ",\"gpuFallback\":";
    out += g_gpu_fallback ? "true" : "false";
    out += ",\"gpuFallbackReason\":\"";
    out += json_escape(g_gpu_fallback_reason);
    out += "\",\"gpuDecodeFailed\":";
    out += g_gpu_decode_failed ? "true" : "false";
    out += ",\"loadMs\":";
    out += std::to_string(g_load_ms);
    out += ",\"devices\":";
    out += devices;
    out += "}";
    return out;
}

static std::string build_info() {
    std::string s = "qibianci_backend=";
#ifdef QIBIANCI_VULKAN_ENABLED
    s += "cpu+vulkan";
#else
    s += "cpu";
#endif
    if (!g_gpu_device_name.empty()) {
        s += " gpu_device=" + g_gpu_device_name;
    }
    s += g_gpu_fallback ? " gpu_fallback=1" : " gpu_fallback=0";
#ifdef QIBIANCI_FLASH_ATTN_ENABLED
    s += " flash_attn=1";
#else
    s += " flash_attn=0";
#endif
    s += std::string(" | ") + (llama_print_system_info() == nullptr ? "unknown" : llama_print_system_info());
    return s;
}

extern "C"
JNIEXPORT void JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeInit(JNIEnv *, jobject) {
    ensure_backend();
    LOGI("llama backend initialized");
}

static int decode_batch(llama_context * ctx, const llama_token * tokens, int n_tokens, int pos_start);

static void refresh_gpu_device() {
    g_gpu_device_name.clear();
    g_gpu_device_description.clear();
    size_t count = ggml_backend_dev_count();
    for (size_t i = 0; i < count; ++i) {
        ggml_backend_dev_t dev = ggml_backend_dev_get(i);
        if (!dev) continue;
        ggml_backend_dev_props props{};
        ggml_backend_dev_get_props(dev, &props);
        if (props.type == GGML_BACKEND_DEVICE_TYPE_CPU) {
            g_cpu_device = dev;
        }
        if (props.type == GGML_BACKEND_DEVICE_TYPE_GPU || props.type == GGML_BACKEND_DEVICE_TYPE_IGPU) {
            g_gpu_device = dev;
            g_gpu_device_name = props.name ? props.name : (ggml_backend_dev_name(dev) ? ggml_backend_dev_name(dev) : "");
            g_gpu_device_description = props.description ? props.description : "";
        }
    }
}

static bool has_gpu_device() {
    size_t count = ggml_backend_dev_count();
    for (size_t i = 0; i < count; ++i) {
        ggml_backend_dev_t dev = ggml_backend_dev_get(i);
        if (!dev) continue;
        ggml_backend_dev_props props{};
        ggml_backend_dev_get_props(dev, &props);
        if (props.type == GGML_BACKEND_DEVICE_TYPE_GPU || props.type == GGML_BACKEND_DEVICE_TYPE_IGPU) {
            return true;
        }
    }
    return false;
}

/**
 * 尝试用指定 offload 层数构建模型和上下文，并做一次真实 warmup decode。
 * 失败时把已分配的资源释放干净，由调用方决定是否回退 CPU。
 *
 * ggml-vulkan 在显存不足/设备丢失时会抛 vk::SystemError。若不在此处捕获，
 * 异常会穿过 JNI 边界触发 std::terminate（SIGABRT 闪退）。这里统一捕获并转为
 * 加载失败，让 Java 侧可以真实回退 CPU。
 */
static bool try_build_model(const std::string & path, int n_ctx, int gpu_layers, int threads, int batch,
                            llama_model ** out_model, llama_context ** out_ctx, int * out_err,
                            bool * out_threw) {
    *out_model = nullptr;
    *out_ctx = nullptr;
    *out_threw = false;
    llama_model * model = nullptr;
    llama_context * context = nullptr;
    try {
        llama_model_params model_params = llama_model_default_params();
        model_params.n_gpu_layers = gpu_layers;
        // Android 大模型按需读页，MMAP 比整体读入内存更稳。
        model_params.load_mode = LLAMA_LOAD_MODE_MMAP;
        // R11.2.2 关键修复：显式指定设备列表。
        // 传 nullptr 时 llama.cpp 会使用“所有可用设备”，即使 n_gpu_layers=0，
        // 上下文调度器仍会初始化 Vulkan 设备；一旦 Vulkan 设备/缓冲初始化失败，
        // CPU 模式也会一起失败。CPU 回退只传 CPU 设备，彻底隔离 Vulkan。
        ggml_backend_dev_t devs[3] = {nullptr, nullptr, nullptr};
        if (gpu_layers != 0 && g_gpu_device) {
            devs[0] = g_gpu_device;
            if (g_cpu_device && g_cpu_device != g_gpu_device) devs[1] = g_cpu_device;
            model_params.devices = devs;
            LOGI("device list: GPU=%s + CPU fallback", g_gpu_device_name.c_str());
        } else if (g_cpu_device) {
            devs[0] = g_cpu_device;
            model_params.devices = devs;
            LOGI("device list: CPU only (%s)", ggml_backend_dev_name(g_cpu_device));
        } else {
            LOGW("no explicit CPU device found, using llama.cpp default device list");
        }
        model = llama_model_load_from_file(path.c_str(), model_params);
        if (!model) {
            LOGE("llama_model_load_from_file failed (gpu_layers=%d)", gpu_layers);
            g_last_error_detail = "llama_model_load_from_file 返回空指针";
            *out_err = gpu_layers != 0 ? N_GPU_OFFLOAD_FAILED : N_MODEL_LOAD_FAILED;
            return false;
        }

        llama_context_params ctx_params = llama_context_default_params();
        ctx_params.n_ctx = (uint32_t) n_ctx;
        int clamped_batch = batch > 0 ? batch : 512;
        if (clamped_batch > n_ctx) clamped_batch = n_ctx;
        // GPU 模式下把 ubatch 限制在 128：Vulkan 计算缓冲区按 ubatch 预分配，
        // 降低峰值可显著减少 Adreno 上因显存不足触发的 ggml 原生中止。
        int ubatch = clamped_batch;
        if (gpu_layers != 0 && ubatch > 128) ubatch = 128;
        ctx_params.n_batch = (uint32_t) clamped_batch;
        ctx_params.n_ubatch = (uint32_t) ubatch;
        ctx_params.n_threads = threads > 0 ? threads : 4;
        ctx_params.n_threads_batch = threads > 0 ? threads : 4;
        // 让 prompt 预处理阶段也能被 nativeStop 中断，避免 STOPPING 卡死。
        ctx_params.abort_callback = [](void *) -> bool {
            return g_cancel.load();
        };
        ctx_params.abort_callback_data = nullptr;
        context = llama_init_from_model(model, ctx_params);
        if (!context) {
            LOGE("llama_init_from_model failed (gpu_layers=%d)", gpu_layers);
            g_last_error_detail = "llama_init_from_model 返回空指针（n_ctx=" + std::to_string(n_ctx)
                    + ", gpu_layers=" + std::to_string(gpu_layers) + "）";
            *out_err = gpu_layers != 0 ? N_VULKAN_INIT_FAILED : N_CONTEXT_INIT_FAILED;
            llama_model_free(model);
            model = nullptr;
            return false;
        }

        const llama_vocab * vocab = llama_model_get_vocab(model);
        llama_token warm[8];
        int n_warm = vocab ? llama_tokenize(vocab, "Hello", 5, warm, 8, true, true) : 0;
        if (n_warm > 0) {
            long warm_start = now_ms();
            int warm_rc = decode_batch(context, warm, n_warm, 0);
            llama_memory_clear(llama_get_memory(context), true);
            if (warm_rc != 0) {
                LOGE("warmup decode failed: %d (gpu_layers=%d)", warm_rc, gpu_layers);
                g_last_error_detail = "warmup llama_decode 返回 " + std::to_string(warm_rc);
                *out_err = gpu_layers != 0 ? N_VULKAN_INIT_FAILED : N_PROMPT_DECODE_FAILED;
                return false;
            }
            LOGI("warmup ok: tokens=%d in %ld ms (gpu_layers=%d)", n_warm, now_ms() - warm_start, gpu_layers);
        } else {
            LOGI("warmup tokenize skipped");
        }

        *out_model = model;
        *out_ctx = context;
        return true;
    } catch (const std::bad_alloc & e) {
        LOGE("std::bad_alloc during load: %s (gpu_layers=%d)", e.what(), gpu_layers);
        g_last_error_detail = std::string("内存分配失败：") + e.what();
        *out_threw = true;
        *out_err = N_OUT_OF_MEMORY;
    } catch (const std::exception & e) {
        LOGE("native exception during load: %s (gpu_layers=%d)", e.what(), gpu_layers);
        g_last_error_detail = std::string("C++ 异常：") + e.what();
        *out_threw = true;
        *out_err = gpu_layers != 0 ? N_VULKAN_INIT_FAILED : N_JNI_EXCEPTION;
    } catch (...) {
        LOGE("unknown native exception during load (gpu_layers=%d)", gpu_layers);
        g_last_error_detail = "未知 C++ 异常";
        *out_threw = true;
        *out_err = gpu_layers != 0 ? N_VULKAN_INIT_FAILED : N_INTERNAL_UNKNOWN;
    }
    // 任意异常路径都只释放一次，且先释放 context 再释放 model。
    if (context) {
        llama_free(context);
        context = nullptr;
    }
    if (model) {
        llama_model_free(model);
        model = nullptr;
    }
    return false;
}

extern "C"
JNIEXPORT jint JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeLoad(
        JNIEnv * env, jobject, jstring jpath, jint n_ctx, jint n_gpu_layers, jint n_threads, jint n_batch) {
    if (!jpath) return set_error(N_MODEL_NOT_FOUND);
    // 同一时刻只允许一个加载；重复进入直接报忙，避免并发释放同一份资源。
    if (g_load_in_progress.exchange(true)) {
        return set_error(N_BUSY);
    }
    auto finish = [](int code) {
        g_load_in_progress.store(false);
        return code;
    };
    try {
        ensure_backend();
        // 加载前释放旧资源。模型加载本身不可安全中断，取消由 Java 侧在返回后处理。
        release_model();
        // release_model 会把取消标记置为 true 以打断旧生成；必须在本次构建/预热前清除，
        // 否则 abort_callback 会让 warmup decode 直接返回取消，导致每次加载都失败。
        g_cancel.store(false);
        g_last_error.store(N_OK);
        long load_start = now_ms();

        const char * path = env->GetStringUTFChars(jpath, nullptr);
        if (!path) return finish(set_error(N_INTERNAL));
        std::string path_copy(path);
        env->ReleaseStringUTFChars(jpath, path);
        if (path_copy.empty()) return finish(set_error(N_MODEL_NOT_FOUND));

        refresh_gpu_device();
        int ctx_size = n_ctx > 0 ? n_ctx : 2048;
        int batch = n_batch > 0 ? n_batch : 512;
        int threads = n_threads > 0 ? n_threads : 4;
        g_requested_gpu_layers = n_gpu_layers;

        // 读 GGUF 头拿到真实层数，用于层数上限与显存估算；失败不影响后续加载。
        const uint64_t model_bytes = file_size_bytes(path_copy);
        const int declared_layers = read_model_layers(path_copy);
        if (declared_layers > 0) g_model_layers = declared_layers;

        int used_layers = n_gpu_layers;
        if (used_layers < -1) used_layers = -1;
        if (used_layers > 0 && declared_layers > 0 && used_layers > declared_layers) {
            used_layers = declared_layers;
        }
        if (used_layers != 0) {
            if (!llama_supports_gpu_offload()) {
                g_gpu_fallback = true;
                g_gpu_fallback_reason = "当前原生库没有可用的 GPU 后端";
                used_layers = 0;
            } else if (!has_gpu_device()) {
                g_gpu_fallback = true;
                g_gpu_fallback_reason = "Vulkan 已编译，但运行时没有枚举到 GPU 设备";
                used_layers = 0;
            } else {
                // 显存预检：显存明显不足时不发起 GPU 尝试，直接 CPU 回退。
                // 这样避免 ggml-vulkan 在分配失败时抛异常或 GGML_ABORT 导致进程退出。
                const GpuMemory gm = query_gpu_memory();
                const int total_layers = declared_layers > 0 ? declared_layers : g_model_layers;
                if (gm.found && gm.free_bytes > 0 && model_bytes > 0 && total_layers > 0) {
                    double ratio = 1.0;
                    if (used_layers > 0) {
                        ratio = (double) used_layers / (double) total_layers;
                        if (ratio > 1.0) ratio = 1.0;
                    }
                    const uint64_t need = (uint64_t) ((double) model_bytes * ratio * 1.25)
                            + 128ull * 1024ull * 1024ull;
                    LOGI("gpu preflight: free=%llu need=%llu model=%llu layers=%d/%d",
                         (unsigned long long) gm.free_bytes, (unsigned long long) need,
                         (unsigned long long) model_bytes, used_layers, total_layers);
                    if (gm.free_bytes < need) {
                        char buf[192];
                        snprintf(buf, sizeof(buf),
                                 "GPU 显存余量不足（可用 %llu MB，估算需要 %llu MB），已回退 CPU",
                                 (unsigned long long) (gm.free_bytes / (1024ull * 1024ull)),
                                 (unsigned long long) (need / (1024ull * 1024ull)));
                        g_gpu_fallback = true;
                        g_gpu_fallback_reason = buf;
                        used_layers = 0;
                    }
                }
            }
        }

        LOGI("loading model: %s (ctx=%d, gpu_layers=%d->%d, threads=%d, batch=%d)",
             path_copy.c_str(), ctx_size, n_gpu_layers, used_layers, threads, batch);
        g_n_batch = batch;
        g_threads = threads;

        llama_model * model = nullptr;
        llama_context * context = nullptr;
        int err = N_MODEL_LOAD_FAILED;
        bool threw = false;
        bool ok = try_build_model(path_copy, ctx_size, used_layers, threads, batch,
                                  &model, &context, &err, &threw);
        if (!ok && used_layers != 0) {
            // GPU 初始化/预热失败不能拖垮整个 APP：记录真实异常文本后回退 CPU 重试。
            std::string gpu_detail = g_last_error_detail.empty() ? "无详细异常信息" : g_last_error_detail;
            g_gpu_fallback = true;
            g_gpu_fallback_reason = "Vulkan 初始化失败（错误码 " + std::to_string(err) + "）：" + gpu_detail
                    + "；已回退 CPU";
            LOGE("gpu attempt failed, falling back to CPU: code=%d detail=%s", err, gpu_detail.c_str());
            used_layers = 0;
            g_cancel.store(false);
            g_last_error_detail.clear();
            ok = try_build_model(path_copy, ctx_size, used_layers, threads, batch,
                                 &model, &context, &err, &threw);
        }
        if (!ok) {
            std::string detail = g_last_error_detail.empty() ? "模型加载失败" : g_last_error_detail;
            LOGE("load failed: code=%d detail=%s", err, detail.c_str());
            return finish(set_error_at("NATIVE_LOAD", err, detail));
        }

        g_model = model;
        g_context = context;
        g_vocab = llama_model_get_vocab(model);
        g_sampler = nullptr;
        g_active.store(false);
        g_cancel.store(false);
        g_n_past = 0;
        g_generated = 0;
        g_n_ctx = ctx_size;
        g_model_layers = llama_model_n_layer(model);
        g_effective_gpu_layers = used_layers < 0
                ? g_model_layers
                : (used_layers > g_model_layers ? g_model_layers : used_layers);
        if (g_effective_gpu_layers < 0) g_effective_gpu_layers = 0;
        g_load_ms = now_ms() - load_start;
        set_error_at("READY", N_OK, "");

        LOGI("model loaded: layers=%d gpu_effective=%d fallback=%d ctx=%d batch=%d in %ld ms",
             g_model_layers, g_effective_gpu_layers, g_gpu_fallback ? 1 : 0, ctx_size, batch, g_load_ms);
        return finish(N_OK);
    } catch (const std::bad_alloc & e) {
        LOGE("nativeLoad std::bad_alloc: %s", e.what());
        release_model();
        return finish(set_error_at("NATIVE_LOAD", N_OUT_OF_MEMORY, std::string("内存分配失败：") + e.what()));
    } catch (const std::exception & e) {
        LOGE("nativeLoad exception: %s", e.what());
        release_model();
        return finish(set_error_at("NATIVE_LOAD", N_JNI_EXCEPTION, std::string("C++ 异常：") + e.what()));
    } catch (...) {
        LOGE("nativeLoad unknown exception");
        release_model();
        return finish(set_error_at("NATIVE_LOAD", N_INTERNAL_UNKNOWN, "未知 C++ 异常"));
    }
}

/**
 * 显式构造 batch：
 * - 位置显式从 pos_start 递增，分段 prefill 不会把位置重置回 0；
 * - 只有最后一个 token 打开 logits，llama_sampler_sample(ctx, -1) 才能拿到有效输出。
 *
 * 旧实现使用 llama_batch_get_one（logits/pos/seq_id 全为 nullptr，且在新版 llama.cpp 中已标记废弃），
 * 在分段 prefill 与采样输出上行为依赖版本实现，是“模型已加载但生成无输出/卡住”的高风险来源。
 */
static int decode_batch(llama_context * ctx, const llama_token * tokens, int n_tokens, int pos_start) {
    llama_batch batch = llama_batch_init(n_tokens, 0, 1);
    for (int i = 0; i < n_tokens; ++i) {
        batch.token[i] = tokens[i];
        batch.pos[i] = pos_start + i;
        batch.n_seq_id[i] = 1;
        batch.seq_id[i][0] = 0;
        batch.logits[i] = (i == n_tokens - 1) ? 1 : 0;
    }
    batch.n_tokens = n_tokens;
    int rc = llama_decode(ctx, batch);
    llama_batch_free(batch);
    return rc;
}

extern "C"
JNIEXPORT jint JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeStart(
        JNIEnv * env, jobject, jstring jprompt, jint max_tokens,
        jfloat temperature, jfloat top_p, jint top_k, jfloat repeat_penalty) {
    if (!g_model || !g_context || !g_vocab) return set_error(N_NOT_LOADED);
    if (!jprompt) return set_error(N_PROMPT_EMPTY);
    try {
    g_last_error.store(N_OK);
    g_cancel.store(false);
    set_error_at("TOKENIZE", N_OK, "");

    const char * prompt = env->GetStringUTFChars(jprompt, nullptr);
    if (!prompt) return set_error(N_INTERNAL);
    size_t prompt_len = strlen(prompt);
    if (prompt_len == 0) {
        env->ReleaseStringUTFChars(jprompt, prompt);
        return set_error(N_PROMPT_EMPTY);
    }
    int32_t needed = llama_tokenize(g_vocab, prompt, (int32_t) prompt_len, nullptr, 0, true, true);
    if (needed < 0) needed = -needed;
    if (needed <= 0) {
        env->ReleaseStringUTFChars(jprompt, prompt);
        return set_error(N_TOKENIZE_FAILED);
    }

    g_max_tokens = max_tokens > 0 ? max_tokens : 256;
    if (needed + g_max_tokens + 8 > g_n_ctx) {
        LOGE("prompt too long: tokens=%d ctx=%d max=%d", needed, g_n_ctx, g_max_tokens);
        env->ReleaseStringUTFChars(jprompt, prompt);
        char buf[192];
        snprintf(buf, sizeof(buf), "Prompt %d tokens + 最多生成 %d tokens 超过上下文 %d",
                 needed, g_max_tokens, g_n_ctx);
        return set_error_at("TOKENIZE", N_PROMPT_TOO_LONG, buf);
    }

    std::vector<llama_token> tokens((size_t) needed);
    int32_t n_tokens = llama_tokenize(g_vocab, prompt, (int32_t) prompt_len,
                                      tokens.data(), needed, true, true);
    env->ReleaseStringUTFChars(jprompt, prompt);
    if (n_tokens <= 0) return set_error(N_TOKENIZE_FAILED);
    tokens.resize((size_t) n_tokens);

    // 采样器每次生成重建，保证 temperature/top_p/top_k/重复惩罚按请求生效。
    if (g_sampler) {
        llama_sampler_free(g_sampler);
        g_sampler = nullptr;
    }
    llama_sampler_chain_params sampler_params = llama_sampler_chain_default_params();
    llama_sampler * sampler = llama_sampler_chain_init(sampler_params);
    if (!sampler) {
        return set_error_at("SAMPLER_INIT", N_SAMPLER_INIT_FAILED, "llama_sampler_chain_init 返回空指针");
    }
    if (repeat_penalty > 1.0f) {
        llama_sampler_chain_add(sampler,
                llama_sampler_init_penalties(llama_vocab_n_tokens(g_vocab), 64, repeat_penalty, 0.0f, 0.0f));
    }
    llama_sampler_chain_add(sampler, llama_sampler_init_top_k(top_k > 0 ? top_k : 40));
    float p = top_p > 0.0f && top_p <= 1.0f ? top_p : 0.9f;
    llama_sampler_chain_add(sampler, llama_sampler_init_top_p(p, 1));
    float t = temperature > 0.0f ? temperature : 0.7f;
    llama_sampler_chain_add(sampler, llama_sampler_init_temp(t));
    llama_sampler_chain_add(sampler, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));

    llama_memory_clear(llama_get_memory(g_context), true);
    llama_sampler_reset(sampler);

    long prefill_start = now_ms();
    int consumed = 0;
    // 必须按 context 的真实 n_batch 分块；旧代码写死 512，当 n_batch<512 时
    // llama_decode 会直接返回错误，表现为“所有模式都无法聊天”。
    int chunk_limit = g_n_batch > 0 ? g_n_batch : 512;
    if (chunk_limit > 512) chunk_limit = 512;
    while (consumed < n_tokens) {
        if (g_cancel.load()) {
            LOGI("prompt prefill cancelled at %d/%d", consumed, n_tokens);
            llama_sampler_free(sampler);
            return set_error(N_CANCELLED);
        }
        int chunk = n_tokens - consumed;
        if (chunk > chunk_limit) chunk = chunk_limit;
        int rc = decode_batch(g_context, tokens.data() + consumed, chunk, consumed);
        if (rc != 0) {
            if (rc == 2 || g_cancel.load()) {
                LOGI("prompt prefill aborted by stop");
                llama_sampler_free(sampler);
                return set_error(N_CANCELLED);
            }
            LOGE("prompt llama_decode failed: %d (chunk=%d batch=%d)", rc, chunk, g_n_batch);
            llama_sampler_free(sampler);
            char buf[192];
            snprintf(buf, sizeof(buf),
                     "llama_decode 返回 %d（prefill 第 %d~%d tokens，n_batch=%d，ctx=%d）",
                     rc, consumed, consumed + chunk, g_n_batch, g_n_ctx);
            return set_error_at("PREFILL", N_PROMPT_DECODE_FAILED, buf);
        }
        consumed += chunk;
    }
    if (g_cancel.load()) {
        llama_sampler_free(sampler);
        return set_error(N_CANCELLED);
    }
    g_prefill_ms = now_ms() - prefill_start;
    g_prompt_tokens = n_tokens;
    g_n_past = n_tokens;
    g_generated = 0;
    g_sampler = sampler;
    // 注意：这里不能再次清空 g_cancel，否则预处理期间的停止请求会被吞掉。
    g_active.store(true);
    set_error_at("DECODE", N_OK, "");
    LOGI("prompt ready: tokens=%d max=%d prefill=%ldms", n_tokens, g_max_tokens, g_prefill_ms);
    return N_OK;
    } catch (const std::bad_alloc & e) {
        LOGE("nativeStart std::bad_alloc: %s", e.what());
        if (g_sampler) {
            llama_sampler_free(g_sampler);
            g_sampler = nullptr;
        }
        g_active.store(false);
        return set_error_at("TOKENIZE", N_OUT_OF_MEMORY, std::string("内存分配失败：") + e.what());
    } catch (const std::exception & e) {
        LOGE("nativeStart exception: %s", e.what());
        if (g_sampler) {
            llama_sampler_free(g_sampler);
            g_sampler = nullptr;
        }
        g_active.store(false);
        return set_error_at("NATIVE_START", N_JNI_EXCEPTION, std::string("C++ 异常：") + e.what());
    } catch (...) {
        LOGE("nativeStart unknown exception");
        if (g_sampler) {
            llama_sampler_free(g_sampler);
            g_sampler = nullptr;
        }
        g_active.store(false);
        return set_error_at("NATIVE_START", N_INTERNAL_UNKNOWN, "未知 C++ 异常");
    }
}

/**
 * 返回原始 UTF-8 字节：单个 token 可能截断多字节字符，由 JS 侧 TextDecoder 流式拼接。
 * 返回 nullptr 时，调用方必须再读 nativeLastError() 区分“正常结束”和“解码失败/取消”。
 */
extern "C"
JNIEXPORT jbyteArray JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeNext(JNIEnv * env, jobject) {
    try {
    if (!g_active || !g_context || !g_sampler || !g_vocab) {
        if (g_last_error.load() == N_OK) g_last_error.store(N_OK);
        return nullptr;
    }
    if (g_cancel.load()) {
        g_active = false;
        set_error(N_CANCELLED);
        return nullptr;
    }
    long token_start = now_ms();
    if (g_generated >= g_max_tokens) {
        g_active = false;
        return nullptr;
    }
    if (g_n_past >= g_n_ctx - 1) {
        // 上下文写满属于自然终止，不作为解码错误。
        g_active = false;
        return nullptr;
    }

    llama_token token = llama_sampler_sample(g_sampler, g_context, -1);
    if (token == LLAMA_TOKEN_NULL || llama_vocab_is_eog(g_vocab, token)) {
        g_active = false;
        return nullptr;
    }
    llama_sampler_accept(g_sampler, token);

    char stack_buf[512];
    int32_t n_piece = llama_token_to_piece(
            g_vocab, token, stack_buf, (int32_t) sizeof(stack_buf), 0, true);
    std::string piece;
    if (n_piece >= 0) {
        piece.assign(stack_buf, (size_t) n_piece);
    } else {
        std::vector<char> buffer((size_t) (-n_piece));
        n_piece = llama_token_to_piece(
                g_vocab, token, buffer.data(), (int32_t) buffer.size(), 0, true);
        if (n_piece > 0) piece.assign(buffer.data(), (size_t) n_piece);
    }

    int rc = decode_batch(g_context, &token, 1, g_n_past);
    if (rc != 0) {
        g_active = false;
        if (g_cancel.load() || rc == 2) {
            set_error(N_CANCELLED);
            return nullptr;
        }
        if (g_effective_gpu_layers > 0) {
            g_gpu_decode_failed = true;
        }
        LOGE("token llama_decode failed: %d", rc);
        // 关键修复：解码失败必须上报，不能返回 nullptr 让 Java 当正常结束。
        set_error_at("DECODE", N_DECODE_FAILED,
                     "生成阶段 llama_decode 返回 " + std::to_string(rc)
                     + "（已生成 " + std::to_string(g_generated) + " tokens）");
        return nullptr;
    }
    g_n_past += 1;
    g_generated += 1;
    g_eval_ms += now_ms() - token_start;

    jbyteArray out = env->NewByteArray((jsize) piece.size());
    if (out != nullptr && !piece.empty()) {
        env->SetByteArrayRegion(out, 0, (jsize) piece.size(),
                                reinterpret_cast<const jbyte *>(piece.data()));
    }
    return out;
    } catch (const std::exception & e) {
        LOGE("nativeNext exception: %s", e.what());
        g_active.store(false);
        set_error_at("DECODE", N_JNI_EXCEPTION, std::string("C++ 异常：") + e.what());
        return nullptr;
    } catch (...) {
        LOGE("nativeNext unknown exception");
        g_active.store(false);
        set_error_at("DECODE", N_INTERNAL_UNKNOWN, "未知 C++ 异常");
        return nullptr;
    }
}

extern "C"
JNIEXPORT void JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeStop(JNIEnv *, jobject) {
    bool was_active = g_active.load();
    g_cancel.store(true);
    g_active.store(false);
    if (was_active) set_error(N_CANCELLED);
    LOGI("nativeStop (active=%d)", was_active ? 1 : 0);
}

extern "C"
JNIEXPORT void JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeClearContext(JNIEnv *, jobject) {
    if (g_context) {
        llama_memory_clear(llama_get_memory(g_context), true);
    }
    g_n_past = 0;
    g_generated = 0;
    g_prompt_tokens = 0;
    g_prefill_ms = 0;
    g_active = false;
    g_last_error.store(N_OK);
}

extern "C"
JNIEXPORT void JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeUnload(JNIEnv *, jobject) {
    try {
        release_model();
        g_last_error.store(N_OK);
        LOGI("model unloaded");
    } catch (const std::exception & e) {
        LOGE("nativeUnload exception: %s", e.what());
    } catch (...) {
        LOGE("nativeUnload unknown exception");
    }
}

extern "C"
JNIEXPORT void JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeShutdown(JNIEnv *, jobject) {
    try {
        release_model();
        std::lock_guard<std::mutex> lock(g_backend_mutex);
        if (g_backend_ready.load()) {
            llama_backend_free();
            g_backend_ready.store(false);
        }
        g_last_error.store(N_OK);
    } catch (const std::exception & e) {
        LOGE("nativeShutdown exception: %s", e.what());
    } catch (...) {
        LOGE("nativeShutdown unknown exception");
    }
}

extern "C"
JNIEXPORT jstring JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeSystemInfo(JNIEnv * env, jobject) {
    std::string info = build_info();
    return env->NewStringUTF(info.c_str());
}

extern "C"
JNIEXPORT jint JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeGenerated(JNIEnv *, jobject) {
    return g_generated;
}

extern "C"
JNIEXPORT jint JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeLastError(JNIEnv *, jobject) {
    return g_last_error.load();
}

/** R11.2.2：最近一次错误的阶段 + 详情（JSON），供日志中心和聊天错误面板使用。 */
extern "C"
JNIEXPORT jstring JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeLastErrorDetail(JNIEnv * env, jobject) {
    std::string stage;
    std::string detail;
    {
        std::lock_guard<std::mutex> lock(g_detail_mutex);
        stage = g_last_stage;
        detail = g_last_error_detail;
    }
    std::string out = "{\"code\":";
    out += std::to_string(g_last_error.load());
    out += ",\"stage\":\"";
    out += json_escape(stage);
    out += "\",\"detail\":\"";
    out += json_escape(detail);
    out += "\"}";
    return env->NewStringUTF(out.c_str());
}

/** R11.2.2：清空并返回 native 环形日志（最新 500 条），JSON 数组字符串。 */
extern "C"
JNIEXPORT jstring JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeDrainLogs(JNIEnv * env, jobject) {
    std::deque<NativeLogLine> lines;
    {
        std::lock_guard<std::mutex> lock(g_log_mutex);
        lines.swap(g_log_lines);
    }
    std::string out = "[";
    bool first = true;
    for (const auto & line : lines) {
        if (!first) out += ",";
        first = false;
        char head[128];
        snprintf(head, sizeof(head),
                 "{\"seq\":%ld,\"ms\":%lld,\"level\":%d,\"tag\":\"%s\",\"msg\":\"",
                 line.seq, (long long) line.ms, line.level, json_escape(line.tag).c_str());
        out += head;
        out += json_escape(line.msg);
        out += "\"}";
    }
    out += "]";
    return env->NewStringUTF(out.c_str());
}

extern "C"
JNIEXPORT jstring JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeBackendInfo(JNIEnv * env, jobject) {
    try {
        std::string info = backend_info_json();
        return env->NewStringUTF(info.c_str());
    } catch (const std::exception & e) {
        LOGE("nativeBackendInfo exception: %s", e.what());
    } catch (...) {
        LOGE("nativeBackendInfo unknown exception");
    }
    return env->NewStringUTF("{}");
}

extern "C"
JNIEXPORT jstring JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeStats(JNIEnv * env, jobject) {
    char buffer[512];
    snprintf(buffer, sizeof(buffer),
             "{\"promptTokens\":%d,\"generated\":%d,\"prefillMs\":%ld,\"evalMs\":%ld,"
             "\"nCtx\":%d,\"maxTokens\":%d,\"gpuLayers\":%d,\"modelLayers\":%d,"
             "\"gpuFallback\":%s,\"gpuDecodeFailed\":%s,\"loadMs\":%ld}",
             g_prompt_tokens, g_generated, g_prefill_ms, g_eval_ms,
             g_n_ctx, g_max_tokens, g_effective_gpu_layers, g_model_layers,
             g_gpu_fallback ? "true" : "false", g_gpu_decode_failed ? "true" : "false", g_load_ms);
    return env->NewStringUTF(buffer);
}
