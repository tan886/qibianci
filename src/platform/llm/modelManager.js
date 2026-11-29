import { Capacitor, registerPlugin } from '@capacitor/core';

const NativeModelManager = registerPlugin('ModelManager');

export const MODEL_INFO = {
  name: 'Qwen2.5-7B-Instruct Q4_K_M',
  fileName: 'Qwen2.5-7B-Instruct-Q4_K_M.gguf',
  size: 4683074240,
  sha256: '65b8fcd92af6b4fefa935c625d1ac27ea29dcb6ee14589c55a8f115ceaaa1423',
  license: 'Apache-2.0',
  repo: 'bartowski/Qwen2.5-7B-Instruct-GGUF',
  revision: '8911e8a47f92bac19d6f5c64a2e2095bd2f7d031',
  url: 'https://hf-mirror.com/bartowski/Qwen2.5-7B-Instruct-GGUF/resolve/8911e8a47f92bac19d6f5c64a2e2095bd2f7d031/Qwen2.5-7B-Instruct-Q4_K_M.gguf',
};

export function isModelManagerSupported() {
  return Capacitor.isNativePlatform();
}

export async function getModelStatus() {
  if (!isModelManagerSupported()) {
    return { supported: false, exists: false, verified: false, ...MODEL_INFO };
  }
  try {
    return { supported: true, ...(await NativeModelManager.getStatus()) };
  } catch (err) {
    return { supported: true, exists: false, verified: false, error: err?.message || '模型管理不可用', ...MODEL_INFO };
  }
}

export async function downloadModel(url = MODEL_INFO.url) {
  if (!isModelManagerSupported()) return { ok: false, message: '模型下载仅在 Android APP 内可用' };
  try {
    return { ok: true, status: await NativeModelManager.download({ url }) };
  } catch (err) {
    return { ok: false, message: err?.message || '下载启动失败' };
  }
}

export async function pauseModelDownload() {
  if (!isModelManagerSupported()) return { ok: false };
  try { return { ok: true, status: await NativeModelManager.pause() }; } catch (err) { return { ok: false, message: err.message }; }
}

export async function cancelModelDownload() {
  if (!isModelManagerSupported()) return { ok: false };
  try { return { ok: true, status: await NativeModelManager.cancel() }; } catch (err) { return { ok: false, message: err.message }; }
}

export async function deleteModel() {
  if (!isModelManagerSupported()) return { ok: false, message: '仅 Android APP 可删除模型' };
  try { return { ok: true, status: await NativeModelManager.delete() }; } catch (err) { return { ok: false, message: err.message }; }
}

export async function importModelFile() {
  if (!isModelManagerSupported()) return { ok: false, message: '模型导入仅在 Android APP 内可用' };
  try { return { ok: true, status: await NativeModelManager.importModel() }; } catch (err) { return { ok: false, message: err?.message || '导入失败' }; }
}

export async function verifyModel() {
  if (!isModelManagerSupported()) return { ok: false, message: '仅 Android APP 可校验模型' };
  try { return { ok: true, status: await NativeModelManager.verify() }; } catch (err) { return { ok: false, message: err?.message || '校验失败' }; }
}

export async function getModelStorage() {
  if (!isModelManagerSupported()) return { freeBytes: -1, totalBytes: -1 };
  try { return await NativeModelManager.getStorage(); } catch (err) { return { freeBytes: -1, totalBytes: -1 }; }
}

export async function addModelListeners({ onProgress, onDone, onPaused, onError }) {
  if (!isModelManagerSupported()) return { remove: async () => {} };
  const handles = [];
  if (onProgress) handles.push(await NativeModelManager.addListener('modelProgress', onProgress));
  if (onDone) handles.push(await NativeModelManager.addListener('modelDone', onDone));
  if (onPaused) handles.push(await NativeModelManager.addListener('modelPaused', onPaused));
  if (onError) handles.push(await NativeModelManager.addListener('modelError', onError));
  return {
    remove: async () => {
      for (const handle of handles) {
        try { await handle.remove(); } catch (err) { /* ignore */ }
      }
    },
  };
}
