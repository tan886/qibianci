import { getModelSpec, recommendedSettings } from '../core/modelCatalog.js';

const KEY = 'qibianci.ai.modelSettings.v1';

function readAll() {
  try {
    const raw = localStorage.getItem(KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch (err) {
    return {};
  }
}

function writeAll(obj) {
  try {
    localStorage.setItem(KEY, JSON.stringify(obj));
  } catch (err) {
    // 忽略配额错误
  }
}

export function clampModelSettings(modelId, input = {}) {
  const spec = getModelSpec(modelId);
  const base = recommendedSettings(spec);
  const maxCtx = Math.max(512, Math.min(8192, spec?.contextLength || 8192));
  const num = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    contextSize: Math.round(Math.max(512, Math.min(maxCtx, num(input.contextSize, base.contextSize)))),
    threads: Math.round(Math.max(1, Math.min(8, num(input.threads, base.threads)))),
    maxTokens: Math.round(Math.max(64, Math.min(1024, num(input.maxTokens, base.maxTokens)))),
    gpuLayers: Math.round(Math.max(0, Math.min(99, num(input.gpuLayers, base.gpuLayers)))),
    batchSize: Math.round(Math.max(128, Math.min(1024, num(input.batchSize, base.batchSize)))),
    temperature: Math.max(0, Math.min(2, num(input.temperature, base.temperature))),
    topP: Math.max(0.1, Math.min(1, num(input.topP, base.topP))),
    topK: Math.round(Math.max(1, Math.min(100, num(input.topK, base.topK)))),
    repeatPenalty: Math.max(1, Math.min(2, num(input.repeatPenalty, base.repeatPenalty))),
  };
}

export function getModelRuntimeSettings(modelId) {
  const all = readAll();
  return clampModelSettings(modelId, all[modelId] || {});
}

export function saveModelRuntimeSettings(modelId, patch = {}) {
  const all = readAll();
  const next = clampModelSettings(modelId, { ...(all[modelId] || {}), ...patch });
  all[modelId] = next;
  writeAll(all);
  return next;
}

export function resetModelRuntimeSettings(modelId) {
  const all = readAll();
  delete all[modelId];
  writeAll(all);
  return getModelRuntimeSettings(modelId);
}

/** 切换模型时使用对应模型的推荐值，避免上一个模型的激进参数拖垮新模型。 */
export function effectiveLoadParams(modelId) {
  const spec = getModelSpec(modelId);
  const s = getModelRuntimeSettings(modelId);
  return {
    spec,
    nCtx: s.contextSize,
    nThreads: s.threads,
    nGpuLayers: spec?.supportsGpu ? s.gpuLayers : 0,
    nBatch: s.batchSize,
    maxTokens: s.maxTokens,
    temperature: s.temperature,
    topP: s.topP,
    topK: s.topK,
    repeatPenalty: s.repeatPenalty,
  };
}
