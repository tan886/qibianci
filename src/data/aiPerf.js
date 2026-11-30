const KEY = 'qibianci.ai.perf.v1';
const MAX_RECORDS = 50;

export function listGenerations() {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch (err) {
    return [];
  }
}

export function recordGeneration(stats = {}) {
  if (!stats || !stats.tokens) return null;
  const entry = {
    at: Date.now(),
    modelId: stats.modelId || '',
    modelName: stats.modelName || '',
    tokens: Number(stats.tokens) || 0,
    promptTokens: Number(stats.promptTokens) || 0,
    elapsedMs: Number(stats.elapsedMs) || 0,
    firstTokenMs: Number(stats.firstTokenMs) || -1,
    tokensPerSecond: Number(stats.tokensPerSecond) || 0,
    decodeTokensPerSecond: Number(stats.decodeTokensPerSecond) || 0,
    promptTokensPerSecond: Number(stats.promptTokensPerSecond) || 0,
    prefillMs: Number(stats.prefillMs) || 0,
    evalMs: Number(stats.evalMs) || 0,
    cancelled: !!stats.cancelled,
    contextSize: Number(stats.contextSize) || 0,
    backend: stats.backend || '',
    backendMode: stats.backendMode || '',
    gpuLayers: Number(stats.gpuLayers) || 0,
    gpuLayersRequested: Number(stats.gpuLayersRequested) || 0,
    threads: Number(stats.threads) || 0,
  };
  const list = listGenerations();
  list.push(entry);
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_RECORDS)));
  } catch (err) {
    // 忽略配额错误
  }
  return entry;
}

export function clearGenerations() {
  try {
    localStorage.removeItem(KEY);
  } catch (err) {
    // ignore
  }
}

export function summarizeGenerations() {
  const list = listGenerations();
  if (!list.length) {
    return { count: 0, avgTps: 0, avgFirstTokenMs: 0, avgTokens: 0 };
  }
  const valid = list.filter((x) => x.tokens > 0);
  const sum = (fn) => valid.reduce((acc, x) => acc + fn(x), 0);
  const count = valid.length || 1;
  return {
    count: list.length,
    avgTps: sum((x) => x.tokensPerSecond) / count,
    avgFirstTokenMs: sum((x) => (x.firstTokenMs >= 0 ? x.firstTokenMs : 0)) / count,
    avgTokens: sum((x) => x.tokens) / count,
  };
}
