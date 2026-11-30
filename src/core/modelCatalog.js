import catalog from '../../android/app/src/main/assets/model-catalog.json';

export const MODEL_CATALOG = catalog;
export const MODEL_LIST = catalog.models;
export const DEFAULT_MODEL_ID = catalog.defaultModelId;
export const CATALOG_VERSION = catalog.catalogVersion;

export function getModelSpec(modelId) {
  return MODEL_LIST.find((m) => m.id === modelId) || null;
}

export function defaultModelSpec() {
  return getModelSpec(DEFAULT_MODEL_ID) || MODEL_LIST[0] || null;
}

export function modelDisplayName(spec) {
  if (!spec) return '未选择模型';
  return spec.shortName ? `${spec.shortName} · ${spec.name}` : spec.name;
}

export function buildModelUrl(spec, fileName) {
  if (!spec?.repo || !spec?.revision) return '';
  const file = fileName || spec.files?.[0]?.name || '';
  return `https://hf-mirror.com/${spec.repo}/resolve/${spec.revision}/${file}`;
}

export function formatBytes(bytes, digits = 0) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '未知';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = n / 1024;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(value >= 100 || digits === 0 ? 0 : digits)} ${units[idx]}`;
}

export function formatSpeed(bytesPerSecond) {
  const n = Number(bytesPerSecond);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `${(n / 1024 / 1024).toFixed(1)} MB/s`;
}

export function formatEta(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return '—';
  const totalSeconds = Math.round(n / 1000);
  if (totalSeconds < 60) return `${totalSeconds} 秒`;
  const minutes = Math.round(totalSeconds / 60);
  if (minutes < 60) return `约 ${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  return `约 ${hours} 小时 ${minutes % 60} 分`;
}

export const VERIFICATION_LABELS = {
  official_hash_verified: {
    text: '官方下载 · 已校验',
    tone: 'ok',
    detail: '文件由官方清单地址下载，加载时会再次完整计算 SHA-256。',
  },
  official_hash_match_from_user_file: {
    text: '用户导入 · 与官方清单哈希一致',
    tone: 'warn',
    detail: '文件由你自行导入，哈希与官方清单一致，但这不代表官方分发链认证。',
  },
  local_integrity_only: {
    text: '仅本地完整性校验',
    tone: 'warn',
    detail: '仅证明文件未被改动，不能证明来源。',
  },
  record_stale: {
    text: '校验记录已过期',
    tone: 'warn',
    detail: '文件大小或修改时间已变化，下次加载会重新计算完整 SHA-256。',
  },
  corrupt: {
    text: '文件损坏或大小不符',
    tone: 'bad',
    detail: '请删除后重新下载或导入。',
  },
  unverified: {
    text: '未校验',
    tone: 'muted',
    detail: '尚未安装或尚未校验。',
  },
};

export function verificationLabel(level) {
  return VERIFICATION_LABELS[level] || {
    text: level || '未知状态',
    tone: 'muted',
    detail: '',
  };
}

export const DOWNLOAD_STATE_LABELS = {
  IDLE: '未下载',
  WAITING: '排队中',
  DOWNLOADING: '下载中',
  PAUSED: '已暂停',
  VERIFYING: '校验中',
  COMPLETED: '已下载',
  FAILED: '下载失败',
  CANCELLED: '已取消',
};

export function downloadStateLabel(state) {
  return DOWNLOAD_STATE_LABELS[state] || state || '未下载';
}

export function recommendedSettings(spec) {
  const rec = spec?.recommended || {};
  return {
    contextSize: rec.contextSize || 2048,
    threads: rec.threads || 4,
    maxTokens: rec.maxTokens || 512,
    gpuLayers: rec.gpuLayers || 0,
    batchSize: rec.batchSize || 512,
    temperature: 0.7,
    topP: 0.9,
    topK: 40,
    repeatPenalty: 1.1,
  };
}

/** 给 UI 用的一句话内存建议。 */
export function memoryAdvice(spec) {
  if (!spec) return '';
  const min = Number(spec.minFreeBytes || 0);
  if (!min) return '';
  return `建议可用内存 ≥ ${formatBytes(min)}`;
}
