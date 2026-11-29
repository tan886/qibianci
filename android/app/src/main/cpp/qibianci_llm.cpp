#include <jni.h>
#include <android/log.h>
#include <llama.h>

#include <atomic>
#include <cstring>
#include <string>
#include <vector>

#define TAG "QibianciLlama"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, TAG, __VA_ARGS__)

static llama_model * g_model = nullptr;
static llama_context * g_context = nullptr;
static const llama_vocab * g_vocab = nullptr;
static llama_sampler * g_sampler = nullptr;
static int g_n_ctx = 2048;
static int g_n_past = 0;
static int g_max_tokens = 256;
static int g_generated = 0;
static bool g_active = false;
static std::atomic<bool> g_cancel(false);
static bool g_backend_ready = false;

static void release_model() {
    g_active = false;
    g_cancel = true;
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

extern "C"
JNIEXPORT jint JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeLoad(
        JNIEnv * env, jobject, jstring jpath, jint n_ctx, jint n_gpu_layers, jint n_threads) {
    if (!g_backend_ready) {
        llama_backend_init();
        g_backend_ready = true;
    }
    release_model();

    const char * path = env->GetStringUTFChars(jpath, nullptr);
    if (!path) return -1;
    LOGI("loading model: %s (ctx=%d, gpu_layers=%d, threads=%d)", path, n_ctx, n_gpu_layers, n_threads);

    llama_model_params model_params = llama_model_default_params();
    model_params.n_gpu_layers = n_gpu_layers;
    // llama.cpp 新版将 use_mmap/use_mlock 合并为 load_mode；MMAP 适合 Android 大模型按需读页。
    model_params.load_mode = LLAMA_LOAD_MODE_MMAP;
    llama_model * model = llama_model_load_from_file(path, model_params);
    env->ReleaseStringUTFChars(jpath, path);
    if (!model) {
        LOGE("llama_model_load_from_file failed");
        return -2;
    }

    g_n_ctx = n_ctx > 0 ? n_ctx : 2048;
    llama_context_params ctx_params = llama_context_default_params();
    ctx_params.n_ctx = g_n_ctx;
    ctx_params.n_batch = 512;
    ctx_params.n_ubatch = 512;
    ctx_params.n_threads = n_threads > 0 ? n_threads : 4;
    ctx_params.n_threads_batch = n_threads > 0 ? n_threads : 4;
    llama_context * context = llama_init_from_model(model, ctx_params);
    if (!context) {
        llama_model_free(model);
        LOGE("llama_init_from_model failed");
        return -3;
    }

    llama_sampler_chain_params sampler_params = llama_sampler_chain_default_params();
    llama_sampler * sampler = llama_sampler_chain_init(sampler_params);
    llama_sampler_chain_add(sampler, llama_sampler_init_top_k(40));
    llama_sampler_chain_add(sampler, llama_sampler_init_top_p(0.9f, 1));
    llama_sampler_chain_add(sampler, llama_sampler_init_temp(0.7f));
    llama_sampler_chain_add(sampler, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));

    g_model = model;
    g_context = context;
    g_vocab = llama_model_get_vocab(model);
    g_sampler = sampler;
    g_active = false;
    g_cancel = false;
    LOGI("model loaded, system=%s", llama_print_system_info());
    return 0;
}

extern "C"
JNIEXPORT jint JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeStart(
        JNIEnv * env, jobject, jstring jprompt, jint max_tokens) {
    if (!g_model || !g_context || !g_vocab || !g_sampler) return -1;
    const char * prompt = env->GetStringUTFChars(jprompt, nullptr);
    if (!prompt) return -1;

    int32_t needed = llama_tokenize(
            g_vocab, prompt, (int32_t) strlen(prompt), nullptr, 0, true, true);
    env->ReleaseStringUTFChars(jprompt, prompt);
    if (needed < 0) needed = -needed;
    if (needed <= 0) return -2;

    g_max_tokens = max_tokens > 0 ? max_tokens : 256;
    if (needed + g_max_tokens + 8 > g_n_ctx) {
        LOGE("prompt too long: tokens=%d ctx=%d max=%d", needed, g_n_ctx, g_max_tokens);
        return -3;
    }

    std::vector<llama_token> tokens((size_t) needed);
    const char * prompt2 = env->GetStringUTFChars(jprompt, nullptr);
    int32_t n_tokens = llama_tokenize(
            g_vocab, prompt2, (int32_t) strlen(prompt2), tokens.data(), needed, true, true);
    env->ReleaseStringUTFChars(jprompt, prompt2);
    if (n_tokens < 0) return -2;
    tokens.resize((size_t) n_tokens);

    llama_memory_clear(llama_get_memory(g_context), true);
    llama_sampler_reset(g_sampler);

    int consumed = 0;
    while (consumed < n_tokens) {
        int chunk = n_tokens - consumed;
        if (chunk > 512) chunk = 512;
        llama_batch batch = llama_batch_get_one(tokens.data() + consumed, chunk);
        int rc = llama_decode(g_context, batch);
        if (rc != 0) {
            LOGE("prompt llama_decode failed: %d", rc);
            return -4;
        }
        consumed += chunk;
    }

    g_n_past = n_tokens;
    g_generated = 0;
    g_cancel = false;
    g_active = true;
    LOGI("prompt ready: tokens=%d max=%d", n_tokens, g_max_tokens);
    return 0;
}

// 返回原始 UTF-8 字节：单个 token 可能把中文等多字节字符截断，
// 交给 JS 侧 TextDecoder({stream:true}) 拼接解码，避免乱码。
extern "C"
JNIEXPORT jbyteArray JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeNext(JNIEnv * env, jobject) {
    if (!g_active || !g_context || !g_sampler || !g_vocab) return nullptr;
    if (g_cancel || g_generated >= g_max_tokens || g_n_past >= g_n_ctx - 1) {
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

    llama_batch batch = llama_batch_get_one(&token, 1);
    int rc = llama_decode(g_context, batch);
    if (rc != 0) {
        LOGE("token llama_decode failed: %d", rc);
        g_active = false;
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
    g_cancel = true;
    g_active = false;
}

extern "C"
JNIEXPORT void JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeClearContext(JNIEnv *, jobject) {
    if (g_context) {
        llama_memory_clear(llama_get_memory(g_context), true);
    }
    g_n_past = 0;
    g_generated = 0;
    g_active = false;
}

extern "C"
JNIEXPORT void JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeUnload(JNIEnv *, jobject) {
    release_model();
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
}

extern "C"
JNIEXPORT jstring JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeSystemInfo(JNIEnv * env, jobject) {
    const char * info = llama_print_system_info();
    return env->NewStringUTF(info == nullptr ? "unknown" : info);
}

extern "C"
JNIEXPORT jint JNICALL
Java_com_qibianci_app_LocalLlmPlugin_nativeGenerated(JNIEnv *, jobject) {
    return g_generated;
}
