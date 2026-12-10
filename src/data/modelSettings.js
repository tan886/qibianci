import { getModelSpec, recommendedSettings } from '../core/modelCatalog.js';
import { decideBackend, normalizeMode, BACKEND_MODES } from '../platform/llm/backendPolicy.js';

const KEY = 'qibianci.ai.modelSettings.v2';
const LEGACY_KEY = 'qibianci.ai.modelSettings.v1';

function readAllFrom(key) {
  try {
    const raw = localStorage.getItem(key);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch (err) {
    return {};
  }
}

function readAll() {
  const all = readAllFrom(KEY);
  if (Object.keys(all).length > 0) return all;
  // R11/R11.1 -> R11.2 迁移：保留上下文/线程等参数，默认后端改为自动。
  const legacy = readAllFrom(LEGACY_KEY);
  if (Object.keys(legacy).length > 0) {
    const migrated = {};
    for (const [modelId, value] of Object.entries(legacy)) {
      migrated[modelId] = { ...(value || {}), backendMode: 'auto' };
    }
    writeAll(migrated);
    return migrated;
  }
  return {};
}

function writeAll(obj) {
  try {
    localStorage.setItem(KEY, JSON.stringify(obj));
  } catch (err) {
    // 忽略配额错误
  }
}

function cleanPerf(input) {
  if (!input || typeof input !== 'object') return {};
  const out = {};
  for (const mode of ['cpu', 'gpu', 'auto', 'hybrid']) {
    const r = input[mode];
    if (!r || typeof r !== 'object') continue;
    out[mode] = {
      ok: r.ok !== false,
      loadMs: Number(r.loadMs) || 0,
      firstTokenMs: Number(r.firstTokenMs) || 0,
      prefillMs: Number(r.prefillMs) || 0,
      evalMs: Number(r.evalMs) || 0,
      promptTokens: Number(r.promptTokens) || 0,
      tokens: Number(r.tokens) || 0,
      tps: Number(r.tps) || 0,
      promptTps: Number(r.promptTps) || 0,
      backend: String(r.backend || ''),
      gpuLayers: Number(r.gpuLayers) || 0,
      at: Number(r.at) || 0,
      error: r.error ? String(r.error) : '',
    };
  }
  return out;
}

function cleanLastGood(input) {
  if (!input || typeof input !== 'object') return null;
  return {
    mode: normalizeMode(input.mode),
    gpuLayers: Number.isFinite(Number(input.gpuLayers)) ? Math.round(Number(input.gpuLayers)) : 0,
    threads: Number(input.threads) || 0,
    contextSize: Number(input.contextSize) || 0,
    at: Number(input.at) || 0,
  };
}

export function clampModelSettings(modelId, input = {}) {
  const spec = getModelSpec(modelId);
  const base = recommendedSettings(spec);
  const maxCtx = Math.max(512, Math.min(8192, spec?.contextLength || 8192));
  const num = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const gpuRaw = Number(input.gpuLayers);
  const gpuLayers = Number.isFinite(gpuRaw)
    ? (gpuRaw < 0 ? -1 : Math.round(Math.max(0, Math.min(99, gpuRaw))))
    : base.gpuLayers;
  return {
    contextSize: Math.round(Math.max(512, Math.min(maxCtx, num(input.contextSize, base.contextSize)))),
    threads: Math.round(Math.max(1, Math.min(8, num(input.threads, base.threads)))),
    maxTokens: Math.round(Math.max(64, Math.min(1024, num(input.maxTokens, base.maxTokens)))),
    // -1 = 全部层交给 GPU；0 = 不卸载；1..99 = 指定层数。
    gpuLayers,
    batchSize: Math.round(Math.max(128, Math.min(1024, num(input.batchSize, base.batchSize)))),
    temperature: Math.max(0, Math.min(2, num(input.temperature, base.temperature))),
    topP: Math.max(0.1, Math.min(1, num(input.topP, base.topP))),
    topK: Math.round(Math.max(1, Math.min(100, num(input.topK, base.topK)))),
    repeatPenalty: Math.max(1, Math.min(2, num(input.repeatPenalty, base.repeatPenalty))),
    backendMode: normalizeMode(input.backendMode || 'auto'),
    lastGood: cleanLastGood(input.lastGood),
    perf: cleanPerf(input.perf),
    perfHistory: Array.isArray(input.perfHistory)
      ? input.perfHistory.filter((r) => r && typeof r === 'object').slice(0, 20)
      : [],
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

/** 记录一次真机性能测试（每种模式保留最新一条 + 历史最多 20 条）。 */
export function recordModelPerf(modelId, mode, record) {
  const all = readAll();
  const current = clampModelSettings(modelId, all[modelId] || {});
  const perf = { ...current.perf, [normalizeMode(mode)]: { ...record, at: record?.at || Date.now() } };
  const history = Array.isArray(current.perfHistory) ? current.perfHistory : [];
  history.unshift({ mode: normalizeMode(mode), ...record, at: record?.at || Date.now() });
  current.perf = cleanPerf(perf);
  current.perfHistory = history.slice(0, 20);
  all[modelId] = current;
  writeAll(all);
  return current;
}

/** 记录最近一次成功加载的配置，供自动模式和“恢复上次可用配置”使用。 */
export function setLastGoodConfig(modelId, config = {}) {
  const all = readAll();
  const current = clampModelSettings(modelId, all[modelId] || {});
  current.lastGood = cleanLastGood({ ...config, at: Date.now() });
  all[modelId] = current;
  writeAll(all);
  return current;
}

/**
 * 结合真实后端信息、可用内存与该模型历史数据，解析出实际要执行的加载计划。
 * 这是 UI 与 native 之间唯一的模式决策入口。
 */
export function resolveLoadPlan(modelId, backendInfo, availMem) {
  const spec = getModelSpec(modelId);
  const settings = getModelRuntimeSettings(modelId);
  const decision = decideBackend({
    requestedMode: settings.backendMode,
    spec,
    settings,
    backendInfo,
    availMem,
    perf: settings.perf,
  });
  return {
    spec,
    settings,
    decision,
    // native 参数
    nCtx: settings.contextSize,
    nThreads: settings.threads,
    nGpuLayers: decision.gpuLayers,
    nBatch: settings.batchSize,
    maxTokens: settings.maxTokens,
    temperature: settings.temperature,
    topP: settings.topP,
    topK: settings.topK,
    repeatPenalty: settings.repeatPenalty,
    backendMode: decision.mode,
    requestedMode: decision.requestedMode,
  };
}

/** 兼容旧调用：返回原始存储参数，不做自动决策。 */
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

export { BACKEND_MODES };
