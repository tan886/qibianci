import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  MODEL_LIST,
  DEFAULT_MODEL_ID,
  getModelSpec,
  defaultModelSpec,
  buildModelUrl,
} from '../../core/modelCatalog.js';

const NativeModelManager = registerPlugin('ModelManager');

function legacySpec() {
  return getModelSpec('qwen2.5-7b-instruct-legacy');
}

/** 兼容 R10 的导出；新代码请使用 listModels() / getModelStatus()。 */
export const MODEL_INFO = (() => {
  const spec = legacySpec();
  return {
    name: 'Qwen2.5-7B-Instruct Q4_K_M',
    fileName: spec.files[0].name,
    size: spec.files[0].size,
    sha256: spec.files[0].sha256,
    license: spec.license,
    repo: spec.repo,
    revision: spec.revision,
    url: buildModelUrl(spec),
  };
})();

export function isModelManagerSupported() {
  return Capacitor.isNativePlatform();
}

function fallbackStatus(spec) {
  return {
    supported: false,
    modelId: spec.id,
    name: spec.name,
    shortName: spec.shortName,
    params: spec.params,
    quantization: spec.quantization,
    license: spec.license,
    repo: spec.repo,
    revision: spec.revision,
    officialRepoUrl: spec.officialRepoUrl,
    description: spec.description,
    legacy: !!spec.legacyRoot,
    split: spec.files.length > 1,
    totalSize: spec.totalSize,
    contextLength: spec.contextLength,
    minFreeBytes: spec.minFreeBytes,
    supportsGpu: spec.supportsGpu,
    recommended: spec.recommended,
    useCases: spec.useCases,
    files: spec.files,
    fileCount: spec.files.length,
    path: spec.files[0].name,
    installed: false,
    verified: false,
    needsVerify: false,
    verificationSource: 'unknown',
    verificationLevel: 'unverified',
    authenticityProven: false,
    expectedSha256: spec.files[0].sha256,
    actualSha256: '',
    actualSha256Fresh: false,
    downloadState: 'IDLE',
    downloadedBytes: 0,
    percent: 0,
    partBytes: 0,
    queued: false,
    inUse: false,
    loaded: false,
    state: 'IDLE',
    stateLabel: '空闲',
    freeBytes: -1,
  };
}

function normalize(status, spec) {
  const base = spec ? fallbackStatus(spec) : {};
  return { supported: true, ...base, ...(status || {}) };
}

export async function listModels() {
  if (!isModelManagerSupported()) {
    return {
      supported: false,
      models: MODEL_LIST.map(fallbackStatus),
      defaultModelId: DEFAULT_MODEL_ID,
      freeBytes: -1,
    };
  }
  try {
    const res = await NativeModelManager.listModels();
    const models = Array.isArray(res?.models)
      ? res.models.map((m) => ({
        ...fallbackStatus(getModelSpec(m.modelId) || defaultModelSpec()),
        ...m,
        supported: true,
        recommended: m.recommended || getModelSpec(m.modelId)?.recommended,
      }))
      : MODEL_LIST.map(fallbackStatus);
    return {
      supported: true,
      models,
      defaultModelId: res?.defaultModelId || DEFAULT_MODEL_ID,
      freeBytes: Number(res?.freeBytes ?? -1),
      state: res?.state || 'IDLE',
      stateLabel: res?.stateLabel || '空闲',
      loadedModelId: res?.loadedModelId || '',
    };
  } catch (err) {
    return {
      supported: true,
      models: MODEL_LIST.map(fallbackStatus),
      defaultModelId: DEFAULT_MODEL_ID,
      freeBytes: -1,
      error: err?.message || '模型管理不可用',
    };
  }
}

export async function getModelStatus(modelId = DEFAULT_MODEL_ID) {
  const spec = getModelSpec(modelId);
  if (!isModelManagerSupported()) return fallbackStatus(spec || defaultModelSpec());
  try {
    return normalize(await NativeModelManager.getStatus({ modelId }), spec);
  } catch (err) {
    return { ...fallbackStatus(spec || defaultModelSpec()), supported: true, error: err?.message };
  }
}

export async function downloadModel(modelId = DEFAULT_MODEL_ID) {
  if (!isModelManagerSupported()) return { ok: false, code: 'NOT_SUPPORTED', message: '模型下载仅在 Android APP 内可用' };
  try {
    return { ok: true, status: await NativeModelManager.download({ modelId }) };
  } catch (err) {
    return { ok: false, code: err?.code, message: err?.message || '下载启动失败' };
  }
}

export async function pauseModelDownload(modelId = DEFAULT_MODEL_ID) {
  if (!isModelManagerSupported()) return { ok: false, message: '仅 Android APP 可暂停下载' };
  try {
    return { ok: true, status: await NativeModelManager.pause({ modelId }) };
  } catch (err) {
    return { ok: false, code: err?.code, message: err?.message || '暂停失败' };
  }
}

export async function cancelModelDownload(modelId = DEFAULT_MODEL_ID) {
  if (!isModelManagerSupported()) return { ok: false, message: '仅 Android APP 可取消下载' };
  try {
    return { ok: true, status: await NativeModelManager.cancel({ modelId }) };
  } catch (err) {
    return { ok: false, code: err?.code, message: err?.message || '取消失败' };
  }
}

export async function cancelModelImport() {
  if (!isModelManagerSupported()) return { ok: false };
  try {
    await NativeModelManager.cancelImport();
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err?.message };
  }
}

export async function deleteModel(modelId = DEFAULT_MODEL_ID) {
  if (!isModelManagerSupported()) return { ok: false, message: '仅 Android APP 可删除模型' };
  try {
    return { ok: true, status: await NativeModelManager.delete({ modelId }) };
  } catch (err) {
    return { ok: false, code: err?.code, message: err?.message || '删除失败' };
  }
}

export async function importModelFile(modelId = DEFAULT_MODEL_ID) {
  if (!isModelManagerSupported()) return { ok: false, message: '模型导入仅在 Android APP 内可用' };
  try {
    return { ok: true, status: await NativeModelManager.importModel({ modelId }) };
  } catch (err) {
    return { ok: false, code: err?.code, message: err?.message || '导入失败' };
  }
}

export async function verifyModel(modelId = DEFAULT_MODEL_ID) {
  if (!isModelManagerSupported()) return { ok: false, message: '仅 Android APP 可校验模型' };
  try {
    return { ok: true, status: await NativeModelManager.verify({ modelId }) };
  } catch (err) {
    return { ok: false, code: err?.code, message: err?.message || '校验失败' };
  }
}

export async function getModelStorage() {
  if (!isModelManagerSupported()) return { freeBytes: -1, totalBytes: -1 };
  try {
    return await NativeModelManager.getStorage();
  } catch (err) {
    return { freeBytes: -1, totalBytes: -1 };
  }
}

export async function getDownloadInfo(modelId = DEFAULT_MODEL_ID) {
  if (!isModelManagerSupported()) return null;
  try {
    return await NativeModelManager.getDownloadInfo({ modelId });
  } catch (err) {
    return null;
  }
}

export async function addModelListeners({ onProgress, onDone, onPaused, onError, onDeleted } = {}) {
  if (!isModelManagerSupported()) return { remove: async () => {} };
  const handles = [];
  if (onProgress) handles.push(await NativeModelManager.addListener('modelProgress', onProgress));
  if (onDone) handles.push(await NativeModelManager.addListener('modelDone', onDone));
  if (onPaused) handles.push(await NativeModelManager.addListener('modelPaused', onPaused));
  if (onError) handles.push(await NativeModelManager.addListener('modelError', onError));
  if (onDeleted) handles.push(await NativeModelManager.addListener('modelDeleted', onDeleted));
  return {
    remove: async () => {
      for (const handle of handles) {
        try { await handle.remove(); } catch (err) { /* ignore */ }
      }
    },
  };
}
