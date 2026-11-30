#include <jni.h>
#include <android/log.h>
#include <llama.h>

#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#define TAG "QibianciLlama"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, TAG, __VA_ARGS__)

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
static bool g_active = false;
static bool g_backend_ready = false;
static std::atomic<bool> g_cancel(false);
static std::atomic<int> g_last_error(N_OK);

static long now_ms() {
    using namespace std::chrono;
    return (long) duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count();
}

static int set_error(int code) {
    g_last_error.store(code);
    return code;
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
}

static std::string build_info() {
    std::string s = "qibianci_backend=";
#ifdef QIBIANCI_VULKAN_ENABLED
    s += "cpu+vulkan";
#else
    s += "cpu";
#endif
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
    if (!g_backend_ready) {
        llama_backend_init();
        g_backend_ready = true;
        LOGI("llama backend initialized");
    }
}

static int decode_batch(llama_context * ctx, const llama_token * tokens, int n_tokens, int pos_start);

extern "C"
JNIEXPORT jint JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeLoad(
        JNIEnv * env, jobject, jstring jpath, jint n_ctx, jint n_gpu_layers, jint n_threads, jint n_batch) {
    if (!jpath) return set_error(N_MODEL_NOT_FOUND);
    if (!g_backend_ready) {
        llama_backend_init();
        g_backend_ready = true;
    }
    // 加载前释放旧资源。模型加载本身不可安全中断，取消由 Java 侧在返回后处理。
    release_model();
    g_last_error.store(N_OK);

    const char * path = env->GetStringUTFChars(jpath, nullptr);
    if (!path) return set_error(N_INTERNAL);
    std::string path_copy(path);
    env->ReleaseStringUTFChars(jpath, path);
    if (path_copy.empty()) return set_error(N_MODEL_NOT_FOUND);

    LOGI("loading model: %s (ctx=%d, gpu_layers=%d, threads=%d)",
         path_copy.c_str(), n_ctx, n_gpu_layers, n_threads);

    llama_model_params model_params = llama_model_default_params();
    model_params.n_gpu_layers = n_gpu_layers;
    // Android 大模型按需读页，MMAP 比整体读入内存更稳。
    model_params.load_mode = LLAMA_LOAD_MODE_MMAP;
    llama_model * model = llama_model_load_from_file(path_copy.c_str(), model_params);
    if (!model) {
        LOGE("llama_model_load_from_file failed");
        return set_error(N_MODEL_LOAD_FAILED);
    }

    g_n_ctx = n_ctx > 0 ? n_ctx : 2048;
    llama_context_params ctx_params = llama_context_default_params();
    ctx_params.n_ctx = (uint32_t) g_n_ctx;
    int batch = n_batch > 0 ? n_batch : 512;
    if (batch > g_n_ctx) batch = g_n_ctx;
    ctx_params.n_batch = (uint32_t) batch;
    ctx_params.n_ubatch = (uint32_t) batch;
    ctx_params.n_threads = n_threads > 0 ? n_threads : 4;
    ctx_params.n_threads_batch = n_threads > 0 ? n_threads : 4;
    // 关键修复：让 prompt 预处理阶段也能被 nativeStop 中断。
    // 旧实现只在逐 token 阶段检查取消标记，prompt 很长时 stop 后仍会继续跑，
    // Java 侧状态会长期停在 STOPPING，下一次提问直接被拒绝。
    ctx_params.abort_callback = [](void *) -> bool {
        return g_cancel.load();
    };
    ctx_params.abort_callback_data = nullptr;
    llama_context * context = llama_init_from_model(model, ctx_params);
    if (!context) {
        llama_model_free(model);
        LOGE("llama_init_from_model failed");
        return set_error(N_CONTEXT_INIT_FAILED);
    }

    g_model = model;
    g_context = context;
    g_vocab = llama_model_get_vocab(model);
    g_sampler = nullptr;
    g_active = false;
    g_cancel.store(false);
    g_n_past = 0;
    g_generated = 0;

    // 预热：真实执行一次极小 decode。
    // 目的有两个：
    // 1) “已加载”不再只代表模型文件能打开，而是证明该模型真的可以推理；
    // 2) 把权重页提前带入内存，显著降低第一条真实提问的首 token 延迟。
    {
        llama_token warm[8];
        int n_warm = llama_tokenize(g_vocab, "Hello", 5, warm, 8, true, true);
        if (n_warm > 0) {
            long warm_start = now_ms();
            int warm_rc = decode_batch(g_context, warm, n_warm, 0);
            llama_memory_clear(llama_get_memory(g_context), true);
            g_n_past = 0;
            if (warm_rc != 0) {
                LOGE("warmup decode failed: %d", warm_rc);
                release_model();
                return set_error(N_PROMPT_DECODE_FAILED);
            }
            LOGI("warmup ok: tokens=%d in %ld ms", n_warm, now_ms() - warm_start);
        } else {
            LOGI("warmup tokenize skipped");
        }
    }

    LOGI("model loaded");
    return N_OK;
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
    g_last_error.store(N_OK);
    g_cancel.store(false);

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
        return set_error(N_PROMPT_TOO_LONG);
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
    if (!sampler) return set_error(N_OUT_OF_MEMORY);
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
    while (consumed < n_tokens) {
        if (g_cancel.load()) {
            LOGI("prompt prefill cancelled at %d/%d", consumed, n_tokens);
            llama_sampler_free(sampler);
            return set_error(N_CANCELLED);
        }
        int chunk = n_tokens - consumed;
        if (chunk > 512) chunk = 512;
        int rc = decode_batch(g_context, tokens.data() + consumed, chunk, consumed);
        if (rc != 0) {
            if (rc == 2 || g_cancel.load()) {
                LOGI("prompt prefill aborted by stop");
                llama_sampler_free(sampler);
                return set_error(N_CANCELLED);
            }
            LOGE("prompt llama_decode failed: %d", rc);
            llama_sampler_free(sampler);
            return set_error(N_PROMPT_DECODE_FAILED);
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
    g_active = true;
    LOGI("prompt ready: tokens=%d max=%d prefill=%ldms", n_tokens, g_max_tokens, g_prefill_ms);
    return N_OK;
}

/**
 * 返回原始 UTF-8 字节：单个 token 可能截断多字节字符，由 JS 侧 TextDecoder 流式拼接。
 * 返回 nullptr 时，调用方必须再读 nativeLastError() 区分“正常结束”和“解码失败/取消”。
 */
extern "C"
JNIEXPORT jbyteArray JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeNext(JNIEnv * env, jobject) {
    if (!g_active || !g_context || !g_sampler || !g_vocab) {
        if (g_last_error.load() == N_OK) g_last_error.store(N_OK);
        return nullptr;
    }
    if (g_cancel.load()) {
        g_active = false;
        set_error(N_CANCELLED);
        return nullptr;
    }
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
        LOGE("token llama_decode failed: %d", rc);
        // 关键修复：解码失败必须上报，不能返回 nullptr 让 Java 当正常结束。
        set_error(N_DECODE_FAILED);
        return nullptr;
    }
    g_n_past += 1;
    g_generated += 1;

    jbyteArray out = env->NewByteArray((jsize) piece.size());
    if (out != nullptr && !piece.empty()) {
        env->SetByteArrayRegion(out, 0, (jsize) piece.size(),
                                reinterpret_cast<const jbyte *>(piece.data()));
    }
    return out;
}

extern "C"
JNIEXPORT void JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeStop(JNIEnv *, jobject) {
    bool was_active = g_active;
    g_cancel.store(true);
    g_active = false;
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
    release_model();
    g_last_error.store(N_OK);
    LOGI("model unloaded");
}

extern "C"
JNIEXPORT void JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeShutdown(JNIEnv *, jobject) {
    release_model();
    if (g_backend_ready) {
        llama_backend_free();
        g_backend_ready = false;
    }
    g_last_error.store(N_OK);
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

extern "C"
JNIEXPORT jstring JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeStats(JNIEnv * env, jobject) {
    char buffer[256];
    snprintf(buffer, sizeof(buffer),
             "{\"promptTokens\":%d,\"generated\":%d,\"prefillMs\":%ld,\"nCtx\":%d,\"maxTokens\":%d}",
             g_prompt_tokens, g_generated, g_prefill_ms, g_n_ctx, g_max_tokens);
    return env->NewStringUTF(buffer);
}
