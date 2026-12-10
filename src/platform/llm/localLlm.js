import { Capacitor, registerPlugin } from '@capacitor/core';
import { getModelSpec } from '../../core/modelCatalog.js';
import { logEvent } from '../../data/diagnosticLog.js';

const NativeLocalLlm = registerPlugin('LocalLlm');

export function isLocalLlmSupported() {
  return Capacitor.isNativePlatform();
}

export function createRequestId(prefix = 'gen') {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export async function getLlmStatus() {
  if (!isLocalLlmSupported()) {
    return {
      loaded: false,
      generating: false,
      supported: false,
      state: 'IDLE',
      backend: 'unavailable',
      systemInfo: '本地模型推理仅在 Android 原生环境可用',
    };
  }
  try {
    return { supported: true, ...(await NativeLocalLlm.status()) };
  } catch (err) {
    return {
      loaded: false,
      generating: false,
      supported: true,
      state: 'IDLE',
      error: err?.message || '本地推理插件不可用',
    };
  }
}

/**
 * 加载模型：先完整 SHA-256（可取消），再 native load。
 * onProgress 收到 {stage:'verifying'|'loading'|'cancelling', percent, bytes, total}
 */
export async function loadLocalModel({
  modelId,
  path,
  nCtx,
  nGpuLayers = 0,
  nThreads = 4,
  nBatch = 512,
  backendMode = 'cpu',
  onProgress,
} = {}) {
  if (!isLocalLlmSupported()) {
    return { ok: false, code: 'NOT_SUPPORTED', message: '本地模型仅在 Android 原生环境可用' };
  }
  const spec = getModelSpec(modelId);
  let progressHandle = null;
  const cleanup = async () => {
    try { await progressHandle?.remove(); } catch (err) { /* ignore */ }
    progressHandle = null;
  };
  try {
    if (onProgress) {
      progressHandle = await NativeLocalLlm.addListener('llmLoadProgress', (event) => {
        if (spec && event?.modelId && event.modelId !== spec.id) return;
        onProgress(event || {});
      });
    }
    const payload = { nCtx, nGpuLayers, nThreads, nBatch, backendMode };
    if (modelId) payload.modelId = modelId;
    if (path) payload.path = path;
    const res = await NativeLocalLlm.loadModel(payload);
    await cleanup();
    return { ok: true, status: res };
  } catch (err) {
    await cleanup();
    return {
      ok: false,
      cancelled: err?.code === 'CANCELLED',
      code: err?.code || 'MODEL_LOAD_FAILED',
      message: err?.message || '模型加载失败',
    };
  }
}

/**
 * 热切换模型：原生层会在同一个进程内完成停止生成、卸载旧模型、校验、加载新模型。
 * 调用方不要再自己先 stop + unload（旧流程会因 STOPPING 状态被拒绝而卡死）。
 */
export async function switchLocalModel(options = {}) {
  if (!isLocalLlmSupported()) {
    return { ok: false, code: 'NOT_SUPPORTED', message: '本地模型仅在 Android 原生环境可用' };
  }
  return loadLocalModel(options);
}

/** 读取原生后端真实状态（设备列表、Vulkan 编译/运行、实际 GPU 层数）。 */
export async function getLlmBackendInfo() {
  if (!isLocalLlmSupported()) {
    return { backendInfo: {}, backend: 'unavailable', memory: {} };
  }
  try {
    return await NativeLocalLlm.backendInfo();
  } catch (err) {
    return { backendInfo: {}, backend: 'unavailable', error: err?.message || '后端探测失败', memory: {} };
  }
}

/**
 * R11.2.2 诊断数据：原生状态、设备、内存、最近错误、Java/Native 日志。
 * 失败时返回错误，不伪造日志。
 */
export async function getLlmDiagnostics() {
  if (!isLocalLlmSupported()) {
    return { supported: false, error: '本地模型仅在 Android 原生环境可用' };
  }
  try {
    return { supported: true, ...(await NativeLocalLlm.diagnostics()) };
  } catch (err) {
    logEvent({
      level: 'ERROR',
      tag: 'Diagnostics',
      stage: 'DIAGNOSTICS_FAILED',
      code: err?.code || 'DIAGNOSTICS_FAILED',
      message: err?.message || '读取诊断信息失败',
    });
    return { supported: true, error: err?.message || '读取诊断信息失败' };
  }
}

export async function cancelLocalModelLoad() {
  if (!isLocalLlmSupported()) return { ok: false };
  try {
    return { ok: true, status: await NativeLocalLlm.cancelLoad() };
  } catch (err) {
    return { ok: false, code: err?.code, message: err?.message || '取消加载失败' };
  }
}

export async function unloadLocalModel() {
  if (!isLocalLlmSupported()) return { ok: false, message: '本地模型仅在 Android 原生环境可用' };
  try {
    return { ok: true, status: await NativeLocalLlm.unload() };
  } catch (err) {
    return { ok: false, code: err?.code, message: err?.message || '模型卸载失败' };
  }
}

export async function stopLocalGeneration() {
  if (!isLocalLlmSupported()) return { ok: false };
  try {
    return { ok: true, status: await NativeLocalLlm.stop() };
  } catch (err) {
    return { ok: false, message: err?.message };
  }
}

export async function clearLocalContext() {
  if (!isLocalLlmSupported()) return { ok: false };
  try {
    return { ok: true, status: await NativeLocalLlm.clearContext() };
  } catch (err) {
    return { ok: false, message: err?.message || '清理上下文失败' };
  }
}

export async function getLlmSystemInfo() {
  if (!isLocalLlmSupported()) return { systemInfo: 'unavailable', memory: {} };
  try {
    return await NativeLocalLlm.systemInfo();
  } catch (err) {
    return { systemInfo: err?.message || 'unavailable', memory: {} };
  }
}

/**
 * 流式生成。
 *
 * 生命周期保证：
 * - requestId 过滤旧事件，旧任务不会污染新会话；
 * - 首 token 超时 / 长时间无输出会自动 nativeStop 并返回 GEN_TIMEOUT；
 * - 用户停止后，迟到的 token 事件会被忽略；
 * - 监听器在结束/异常时全部移除。
 */
export async function generateWithLocalModel({
  prompt,
  modelId,
  maxTokens = 512,
  temperature = 0.7,
  topP = 0.9,
  topK = 40,
  repeatPenalty = 1.1,
  requestId,
  onToken,
  onDone,
  onError,
  firstTokenTimeoutMs = 120000,
  idleTimeoutMs = 120000,
} = {}) {
  if (!isLocalLlmSupported()) {
    onError?.({ code: 'NOT_SUPPORTED', message: '本地模型仅在 Android 原生环境可用' });
    return { ok: false, code: 'NOT_SUPPORTED', text: '', message: '本地模型仅在 Android 原生环境可用' };
  }
  const rid = requestId || createRequestId('gen');
  let text = '';
  let settled = false;
  let stopped = false;
  let firstTokenAt = 0;
  const startedAt = Date.now();
  const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
  let firstTimer = null;
  let idleTimer = null;
  let tokenListener = null;
  let doneListener = null;
  let errorListener = null;
  let resolveResult = null;

  const resultPromise = new Promise((resolve) => { resolveResult = resolve; });

  const clearTimers = () => {
    if (firstTimer) clearTimeout(firstTimer);
    if (idleTimer) clearTimeout(idleTimer);
    firstTimer = null;
    idleTimer = null;
  };

  const cleanup = async () => {
    clearTimers();
    try { await tokenListener?.remove(); } catch (err) { /* ignore */ }
    try { await doneListener?.remove(); } catch (err) { /* ignore */ }
    try { await errorListener?.remove(); } catch (err) { /* ignore */ }
    tokenListener = null;
    doneListener = null;
    errorListener = null;
  };

  const finish = (result) => {
    if (settled) return;
    settled = true;
    clearTimers();
    cleanup();
    resolveResult(result);
  };

  const armIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(async () => {
      if (settled) return;
      stopped = true;
      try { await NativeLocalLlm.stop(); } catch (err) { /* ignore */ }
      const message = '生成超时：模型长时间没有输出，已自动停止';
      onError?.({ code: 'GEN_TIMEOUT', message });
      finish({ ok: false, code: 'GEN_TIMEOUT', text, message, stats: { requestId: rid } });
    }, idleTimeoutMs);
  };

  const matches = (event) => !event?.requestId || event.requestId === rid;

  const appendPiece = (piece) => {
    if (!piece || settled || stopped) return;
    text += piece;
    onToken?.(piece, text);
  };

  try {
    // 先注册监听，再启动生成，避免丢掉开头 token。
    tokenListener = await NativeLocalLlm.addListener('llmToken', (event) => {
      if (!matches(event)) return;
      if (stopped || settled) return;
      if (firstTokenAt === 0) {
        firstTokenAt = Date.now();
        if (firstTimer) clearTimeout(firstTimer);
        firstTimer = null;
      }
      armIdleTimer();
      if (typeof event?.token === 'string' && event.token) {
        appendPiece(event.token);
        return;
      }
      if (!event?.tokenBase64) return;
      try {
        const raw = atob(event.tokenBase64);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
        appendPiece(decoder ? decoder.decode(bytes, { stream: true }) : '');
      } catch (err) {
        // 单个 token 解码失败不终止整体生成
      }
    });

    doneListener = await NativeLocalLlm.addListener('llmDone', (event) => {
      if (!matches(event)) return;
      if (decoder && !settled) appendPiece(decoder.decode());
      const stats = {
        ...(event || {}),
        requestId: rid,
        modelId: event?.modelId || modelId || '',
        textLength: text.length,
        wallMs: Date.now() - startedAt,
      };
      if (settled) return;
      logEvent({
        level: 'INFO',
        tag: 'Chat',
        stage: 'GENERATION_COMPLETE',
        message: event?.cancelled ? '生成已停止' : '生成完成',
        details: {
          tokens: event?.tokens || 0,
          promptTokens: event?.promptTokens || 0,
          decodeTps: event?.decodeTokensPerSecond || 0,
          firstTokenMs: event?.firstTokenMs || -1,
          backend: event?.backend || '',
          gpuLayers: event?.gpuLayers ?? null,
          textChars: text.length,
          promptChars: prompt?.length || 0,
        },
        requestId: rid,
        modelId: event?.modelId || modelId || '',
        actualBackend: event?.backend || '',
      });
      onDone?.(stats, text);
      finish({ ok: true, text, stats, cancelled: !!event?.cancelled, code: event?.cancelled ? 'GEN_CANCELLED' : 'OK' });
    });

    errorListener = await NativeLocalLlm.addListener('llmError', (event) => {
      if (!matches(event)) return;
      if (settled) return;
      const message = event?.message || '本地模型生成失败';
      logEvent({
        level: 'ERROR',
        tag: 'Chat',
        stage: event?.stage || 'GENERATION_ERROR',
        code: event?.code || 'GEN_FAILED',
        message,
        details: event?.detail || '',
        requestId: rid,
        modelId,
        backendMode: '',
        actualBackend: '',
      });
      onError?.(event || { message });
      finish({
        ok: false,
        code: event?.code || 'GEN_FAILED',
        text,
        message,
        stage: event?.stage || '',
        details: event?.detail || '',
        stats: event,
      });
    });

    firstTimer = setTimeout(async () => {
      if (settled || firstTokenAt > 0) return;
      stopped = true;
      try { await NativeLocalLlm.stop(); } catch (err) { /* ignore */ }
      const message = '等待首个 token 超时，已停止本次生成';
      onError?.({ code: 'GEN_TIMEOUT', message });
      finish({ ok: false, code: 'GEN_TIMEOUT', text, message, stats: { requestId: rid } });
    }, firstTokenTimeoutMs);

    logEvent({
      level: 'INFO',
      tag: 'Chat',
      stage: 'CHAT_REQUEST_CREATED',
      message: '开始生成',
      details: {
        promptChars: prompt?.length || 0,
        maxTokens,
        temperature,
        topP,
        topK,
        repeatPenalty,
      },
      requestId: rid,
      modelId,
    });
    await NativeLocalLlm.generate({
      prompt,
      maxTokens,
      requestId: rid,
      ...(modelId ? { modelId } : {}),
      temperature,
      topP,
      topK,
      repeatPenalty,
    });
  } catch (err) {
    await cleanup();
    const message = err?.message || '本地模型生成失败';
    onError?.({ code: err?.code || 'GEN_FAILED', message });
    finish({ ok: false, code: err?.code || 'GEN_FAILED', text, message });
    return resultPromise;
  }

  const result = await resultPromise;
  if (result.ok && !result.text) {
    return { ...result, message: '模型没有返回内容' };
  }
  return result;
}
