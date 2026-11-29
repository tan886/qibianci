import { Capacitor, registerPlugin } from '@capacitor/core';

const NativeLocalLlm = registerPlugin('LocalLlm');

export function isLocalLlmSupported() {
  return Capacitor.isNativePlatform();
}

export async function getLlmStatus() {
  if (!isLocalLlmSupported()) {
    return {
      loaded: false,
      generating: false,
      supported: false,
      backend: 'unavailable',
      systemInfo: '本地 7B 推理仅在 Android 原生环境可用',
    };
  }
  try {
    return await NativeLocalLlm.status();
  } catch (err) {
    return {
      loaded: false,
      generating: false,
      supported: true,
      error: err?.message || '本地推理插件不可用',
    };
  }
}

export async function loadLocalModel({ path, nCtx = 2048, nGpuLayers = 0, nThreads = 4 }) {
  if (!isLocalLlmSupported()) return { ok: false, message: '本地模型仅在 Android 原生环境可用' };
  try {
    const res = await NativeLocalLlm.loadModel({ path, nCtx, nGpuLayers, nThreads });
    return { ok: true, status: res };
  } catch (err) {
    return { ok: false, message: err?.message || '模型加载失败' };
  }
}

export async function unloadLocalModel() {
  if (!isLocalLlmSupported()) return { ok: false, message: '本地模型仅在 Android 原生环境可用' };
  try {
    return { ok: true, status: await NativeLocalLlm.unload() };
  } catch (err) {
    return { ok: false, message: err?.message || '模型卸载失败' };
  }
}

export async function stopLocalGeneration() {
  if (!isLocalLlmSupported()) return;
  try {
    await NativeLocalLlm.stop();
  } catch (err) {
    // ignore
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
 * 流式生成：监听原生 token 事件，返回完整文本。
 * 只允许一个任务；调用方负责上下文和提示词。
 */
export async function generateWithLocalModel({ prompt, maxTokens = 512, onToken, onDone, onError }) {
  if (!isLocalLlmSupported()) {
    onError?.('本地 7B 模型仅在 Android 原生环境可用');
    return { ok: false, text: '', message: '本地 7B 模型仅在 Android 原生环境可用' };
  }
  let text = '';
  let tokenListener;
  let doneListener;
  let errorListener;
  // 原生逐个 token 返回 UTF-8 字节，中文可能被切分，必须流式解码。
  const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
  const appendPiece = (piece) => {
    if (!piece) return;
    text += piece;
    onToken?.(piece, text);
  };
  const cleanup = async () => {
    try { await tokenListener?.remove(); } catch (err) { /* ignore */ }
    try { await doneListener?.remove(); } catch (err) { /* ignore */ }
    try { await errorListener?.remove(); } catch (err) { /* ignore */ }
  };
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  try {
    // 必须先完成监听注册，再启动原生生成，避免丢掉开头 token。
    tokenListener = await NativeLocalLlm.addListener('llmToken', (event) => {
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
    doneListener = await NativeLocalLlm.addListener('llmDone', async (event) => {
      await cleanup();
      if (decoder) appendPiece(decoder.decode());
      onDone?.(event, text);
      resolveDone({ ok: true, text, stats: event });
    });
    errorListener = await NativeLocalLlm.addListener('llmError', async (event) => {
      await cleanup();
      const message = event?.message || '本地模型生成失败';
      onError?.(message);
      resolveDone({ ok: false, text, message });
    });
    await NativeLocalLlm.generate({ prompt, maxTokens });
  } catch (err) {
    await cleanup();
    const message = err?.message || '本地模型生成失败';
    onError?.(message);
    return { ok: false, text, message };
  }
  const result = await done;
  if (result.ok && !result.text) {
    return { ...result, message: '模型没有返回内容' };
  }
  return result;
}
